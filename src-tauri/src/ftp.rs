//! MAVLink FTP client for FMT-Firmware onboard log download.
//!
//! Speaks the FILE_TRANSFER_PROTOCOL (110) dialect implemented by
//! `FMT-Firmware/src/module/ftp/ftp_manager.c`, which has a few quirks the
//! client must respect:
//!
//! - Single session only: `session` must always be 0 and a previous read
//!   session must be terminated (or complete) before a new open succeeds.
//! - Plain `ReadFile` NAKs with `kErrFailErrno` on the final partial chunk
//!   (it requires a full 239-byte read), so downloads MUST use
//!   `BurstReadFile`, which clamps the tail correctly and finishes with a
//!   `burst_complete=1` data packet followed by a NAK(`kErrEOF`).
//! - `ListDirectory.offset` counts raw dirents (including `S` skip markers),
//!   not surfaced entries.

use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use serde::Serialize;

pub const MAVLINK_MSG_ID_FILE_TRANSFER_PROTOCOL: u32 = 110;
/// FILE_TRANSFER_PROTOCOL message payload: target_network u8, target_system
/// u8, target_component u8, payload u8[251].
pub const FTP_MESSAGE_LEN: usize = 254;
pub const FTP_PAYLOAD_LEN: usize = 251;
const FTP_HEADER_LEN: usize = 12;
pub const MAX_FTP_DATA_LEN: usize = 239;

const OP_TERMINATE_SESSION: u8 = 1;
const OP_RESET_SESSIONS: u8 = 2;
const OP_LIST_DIRECTORY: u8 = 3;
const OP_OPEN_FILE_RO: u8 = 4;
const OP_BURST_READ_FILE: u8 = 15;
const OP_ACK: u8 = 128;
const OP_NAK: u8 = 129;

const ERR_FAIL: u8 = 1;
const ERR_FAIL_ERRNO: u8 = 2;
const ERR_INVALID_DATA_SIZE: u8 = 3;
const ERR_INVALID_SESSION: u8 = 4;
const ERR_NO_SESSIONS_AVAILABLE: u8 = 5;
const ERR_EOF: u8 = 6;
const ERR_UNKNOWN_COMMAND: u8 = 7;

const REQUEST_ATTEMPTS: u32 = 3;
const RESPONSE_TIMEOUT: Duration = Duration::from_millis(1500);
/// Number of consecutive stalled/incomplete bursts tolerated before the
/// download is abandoned.
const MAX_BURST_RESTARTS: u32 = 5;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FtpPacket {
    pub seq_number: u16,
    pub session: u8,
    pub opcode: u8,
    pub req_opcode: u8,
    pub burst_complete: u8,
    pub offset: u32,
    pub data: Vec<u8>,
}

impl FtpPacket {
    fn request(opcode: u8, offset: u32, data: &[u8]) -> Self {
        Self {
            seq_number: 0,
            session: 0,
            opcode,
            req_opcode: 0,
            burst_complete: 0,
            offset,
            data: data.to_vec(),
        }
    }

    pub fn encode(&self) -> [u8; FTP_PAYLOAD_LEN] {
        let mut payload = [0u8; FTP_PAYLOAD_LEN];
        payload[0..2].copy_from_slice(&self.seq_number.to_le_bytes());
        payload[2] = self.session;
        payload[3] = self.opcode;
        payload[4] = self.data.len().min(MAX_FTP_DATA_LEN) as u8;
        payload[5] = self.req_opcode;
        payload[6] = self.burst_complete;
        payload[7] = 0; // padding
        payload[8..12].copy_from_slice(&self.offset.to_le_bytes());

        let copy_len = self.data.len().min(MAX_FTP_DATA_LEN);
        payload[FTP_HEADER_LEN..FTP_HEADER_LEN + copy_len]
            .copy_from_slice(&self.data[..copy_len]);

        payload
    }

    /// Decode an FTP payload (the 251-byte tail of FILE_TRANSFER_PROTOCOL).
    /// MAVLink v2 trims trailing zero bytes, so short buffers are zero-padded.
    pub fn decode(payload: &[u8]) -> Option<Self> {
        let mut padded = [0u8; FTP_PAYLOAD_LEN];
        let len = payload.len().min(FTP_PAYLOAD_LEN);
        padded[..len].copy_from_slice(&payload[..len]);

        let size = padded[4] as usize;
        if size > MAX_FTP_DATA_LEN {
            return None;
        }

        Some(Self {
            seq_number: u16::from_le_bytes([padded[0], padded[1]]),
            session: padded[2],
            opcode: padded[3],
            req_opcode: padded[5],
            burst_complete: padded[6],
            offset: u32::from_le_bytes([padded[8], padded[9], padded[10], padded[11]]),
            data: padded[FTP_HEADER_LEN..FTP_HEADER_LEN + size].to_vec(),
        })
    }

    fn nak_error(&self) -> Option<u8> {
        if self.opcode == OP_NAK {
            Some(self.data.first().copied().unwrap_or(ERR_FAIL))
        } else {
            None
        }
    }
}

fn describe_nak_error(code: u8) -> String {
    match code {
        ERR_FAIL => "unknown failure".into(),
        ERR_FAIL_ERRNO => "filesystem error".into(),
        ERR_INVALID_DATA_SIZE => "invalid data size".into(),
        ERR_INVALID_SESSION => "session is not open".into(),
        ERR_NO_SESSIONS_AVAILABLE => "no FTP session available (another transfer active?)".into(),
        ERR_EOF => "end of file/listing".into(),
        ERR_UNKNOWN_COMMAND => "unknown FTP command".into(),
        other => format!("FTP NAK error {other}"),
    }
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FtpEntry {
    pub name: String,
    pub is_directory: bool,
    pub size_bytes: Option<u64>,
}

/// Parse a ListDirectory ACK data block.
///
/// Entries are NUL-terminated: `F<name>\t<size>`, `D<name>` or `S` (skipped).
/// Returns the surfaced entries plus the raw dirent count consumed, which is
/// what the next request's `offset` must advance by.
pub fn parse_list_entries(data: &[u8]) -> (Vec<FtpEntry>, u32) {
    let mut entries = Vec::new();
    let mut consumed = 0u32;

    for raw in data.split(|byte| *byte == 0) {
        if raw.is_empty() {
            continue;
        }

        consumed += 1;

        let kind = raw[0];
        let body = String::from_utf8_lossy(&raw[1..]).to_string();

        match kind {
            b'D' => entries.push(FtpEntry {
                name: body,
                is_directory: true,
                size_bytes: None,
            }),
            b'F' => {
                let (name, size) = match body.split_once('\t') {
                    Some((name, size_text)) => (name.to_string(), size_text.trim().parse().ok()),
                    None => (body, None),
                };
                entries.push(FtpEntry {
                    name,
                    is_directory: false,
                    size_bytes: size,
                });
            }
            _ => {} // 'S' skip markers and unknown kinds only advance the offset
        }
    }

    (entries, consumed)
}

/* ------------------------------------------------------------------ */
/* Response inbox shared with the telemetry receive loops              */
/* ------------------------------------------------------------------ */

static FTP_INBOX: Mutex<Option<Sender<FtpPacket>>> = Mutex::new(None);
static FTP_OP_LOCK: Mutex<()> = Mutex::new(());

/// Serialize FTP operations: the firmware supports a single session.
pub fn acquire_op_lock() -> Result<MutexGuard<'static, ()>, String> {
    FTP_OP_LOCK
        .try_lock()
        .map_err(|_| "another FTP transfer is already in progress".to_string())
}

pub struct InboxGuard {
    pub receiver: Receiver<FtpPacket>,
}

impl Drop for InboxGuard {
    fn drop(&mut self) {
        if let Ok(mut slot) = FTP_INBOX.lock() {
            *slot = None;
        }
    }
}

pub fn register_inbox() -> Result<InboxGuard, String> {
    let (sender, receiver) = channel();
    let mut slot = FTP_INBOX
        .lock()
        .map_err(|_| "failed to lock FTP inbox".to_string())?;
    *slot = Some(sender);
    Ok(InboxGuard { receiver })
}

/// Called by the telemetry receive loops for every FILE_TRANSFER_PROTOCOL
/// frame. `message_payload` is the full message payload including the 3-byte
/// target header.
pub fn deliver_ftp_message(message_payload: &[u8]) {
    if message_payload.len() <= 3 {
        return;
    }

    let Some(packet) = FtpPacket::decode(&message_payload[3..]) else {
        return;
    };

    if let Ok(slot) = FTP_INBOX.lock() {
        if let Some(sender) = slot.as_ref() {
            let _ = sender.send(packet);
        }
    }
}

/* ------------------------------------------------------------------ */
/* Protocol operations (transport-agnostic, unit-testable)             */
/* ------------------------------------------------------------------ */

type SendFn<'a> = &'a (dyn Fn(&[u8; FTP_PAYLOAD_LEN]) -> Result<(), String> + 'a);

fn request_with_retry(
    send: SendFn,
    receiver: &Receiver<FtpPacket>,
    request: &FtpPacket,
) -> Result<FtpPacket, String> {
    for _attempt in 0..REQUEST_ATTEMPTS {
        send(&request.encode())?;

        loop {
            match receiver.recv_timeout(RESPONSE_TIMEOUT) {
                Ok(response) if response.req_opcode == request.opcode => return Ok(response),
                Ok(_stale) => continue, // late packet from a previous request
                Err(_) => break,        // timeout, resend
            }
        }
    }

    Err(format!(
        "FTP request (opcode {}) timed out after {REQUEST_ATTEMPTS} attempts",
        request.opcode
    ))
}

pub fn list_directory(
    send: SendFn,
    receiver: &Receiver<FtpPacket>,
    path: &str,
) -> Result<Vec<FtpEntry>, String> {
    let mut entries = Vec::new();
    let mut offset = 0u32;

    loop {
        let request = FtpPacket::request(OP_LIST_DIRECTORY, offset, path.as_bytes());
        let response = request_with_retry(send, receiver, &request)?;

        if let Some(error) = response.nak_error() {
            if error == ERR_EOF {
                break; // end of listing (also returned for empty/missing dirs)
            }
            return Err(format!(
                "FTP list '{path}' failed: {}",
                describe_nak_error(error)
            ));
        }

        let (mut chunk, consumed) = parse_list_entries(&response.data);
        if consumed == 0 {
            break;
        }

        entries.append(&mut chunk);
        offset += consumed;
    }

    Ok(entries)
}

pub fn download_file(
    send: SendFn,
    receiver: &Receiver<FtpPacket>,
    path: &str,
    mut on_progress: impl FnMut(u64, u64),
) -> Result<Vec<u8>, String> {
    /* terminate any stale session left over from an aborted transfer */
    let reset = FtpPacket::request(OP_RESET_SESSIONS, 0, &[]);
    let _ = request_with_retry(send, receiver, &reset)?;

    let open = FtpPacket::request(OP_OPEN_FILE_RO, 0, path.as_bytes());
    let response = request_with_retry(send, receiver, &open)?;

    if let Some(error) = response.nak_error() {
        return Err(format!(
            "FTP open '{path}' failed: {}",
            describe_nak_error(error)
        ));
    }

    if response.data.len() < 4 {
        return Err("FTP open response did not include a file size".into());
    }

    let file_size = u32::from_le_bytes([
        response.data[0],
        response.data[1],
        response.data[2],
        response.data[3],
    ]) as u64;

    let mut content = vec![0u8; file_size as usize];
    let mut next_offset = 0u64;
    let mut restarts = 0u32;

    on_progress(0, file_size);

    'download: while next_offset < file_size {
        let burst = FtpPacket::request(OP_BURST_READ_FILE, next_offset as u32, &[]);
        send(&burst.encode())?;

        let burst_start_offset = next_offset;

        // a receive timeout means the burst stalled; restart from next_offset
        while let Ok(packet) = receiver.recv_timeout(RESPONSE_TIMEOUT) {
            if packet.req_opcode != OP_BURST_READ_FILE {
                continue;
            }

            if let Some(error) = packet.nak_error() {
                if error == ERR_EOF {
                    break; // firmware signals end of stream after the last chunk
                }
                return Err(format!(
                    "FTP burst read '{path}' failed: {}",
                    describe_nak_error(error)
                ));
            }

            /* accept only the chunk we expect; a UDP drop desynchronizes the
             * stream and the remainder of the burst is discarded, then the
             * next burst restarts from the first missing offset */
            if packet.opcode == OP_ACK
                && packet.offset as u64 == next_offset
                && !packet.data.is_empty()
            {
                let end = (next_offset as usize + packet.data.len()).min(content.len());
                let len = end - next_offset as usize;
                content[next_offset as usize..end].copy_from_slice(&packet.data[..len]);
                next_offset += len as u64;

                if next_offset % (64 * MAX_FTP_DATA_LEN as u64) < MAX_FTP_DATA_LEN as u64 {
                    on_progress(next_offset, file_size);
                }
            }

            if next_offset >= file_size {
                break 'download;
            }

            if packet.burst_complete == 1 {
                break;
            }
        }

        if next_offset == burst_start_offset {
            restarts += 1;
            if restarts >= MAX_BURST_RESTARTS {
                return Err(format!(
                    "FTP download '{path}' stalled at offset {next_offset} of {file_size}"
                ));
            }
        } else {
            restarts = 0;
        }
    }

    on_progress(file_size, file_size);

    /* close the firmware-side session; best effort, the next open resets it */
    let terminate = FtpPacket::request(OP_TERMINATE_SESSION, 0, &[]);
    let _ = request_with_retry(send, receiver, &terminate);

    Ok(content)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::sync::mpsc::channel;

    /// Minimal mock of the FMT-Firmware single-session FTP server.
    struct MockFirmware {
        sender: Sender<FtpPacket>,
        files: Vec<(&'static str, Vec<u8>)>,
        listing: Vec<(&'static str, &'static [u8])>,
        drop_burst_chunk: RefCell<Option<u64>>,
    }

    impl MockFirmware {
        fn handle(&self, payload: &[u8; FTP_PAYLOAD_LEN]) -> Result<(), String> {
            let request = FtpPacket::decode(payload).expect("decodable request");
            match request.opcode {
                OP_RESET_SESSIONS | OP_TERMINATE_SESSION => {
                    self.reply_ack(&request, &[]);
                }
                OP_LIST_DIRECTORY => {
                    let path = String::from_utf8_lossy(&request.data).to_string();
                    let entries: Vec<&[u8]> = self
                        .listing
                        .iter()
                        .filter(|(dir, _)| *dir == path)
                        .map(|(_, blob)| *blob)
                        .collect();

                    let index = request.offset as usize;
                    if index >= entries.len() {
                        self.reply_nak(&request, ERR_EOF);
                    } else {
                        self.reply_ack(&request, entries[index]);
                    }
                }
                OP_OPEN_FILE_RO => {
                    let path = String::from_utf8_lossy(&request.data).to_string();
                    match self.files.iter().find(|(name, _)| *name == path) {
                        Some((_, content)) => {
                            let size = (content.len() as u32).to_le_bytes();
                            self.reply_ack(&request, &size);
                        }
                        None => self.reply_nak(&request, ERR_FAIL_ERRNO),
                    }
                }
                OP_BURST_READ_FILE => {
                    let (_, content) = &self.files[0];
                    let mut offset = request.offset as u64;
                    let total = content.len() as u64;
                    let mut seq = request.seq_number.wrapping_add(1);

                    while offset < total {
                        let end = (offset + MAX_FTP_DATA_LEN as u64).min(total);
                        let dropped = *self.drop_burst_chunk.borrow() == Some(offset);

                        if !dropped {
                            let packet = FtpPacket {
                                seq_number: seq,
                                session: 0,
                                opcode: OP_ACK,
                                req_opcode: OP_BURST_READ_FILE,
                                burst_complete: u8::from(end >= total),
                                offset: offset as u32,
                                data: content[offset as usize..end as usize].to_vec(),
                            };
                            let _ = self.sender.send(packet);
                        } else {
                            self.drop_burst_chunk.replace(None);
                        }

                        offset = end;
                        seq = seq.wrapping_add(1);
                    }

                    /* the firmware stream ends with NAK(kErrEOF) */
                    let mut eof = FtpPacket::request(OP_NAK, 0, &[ERR_EOF]);
                    eof.opcode = OP_NAK;
                    eof.req_opcode = OP_BURST_READ_FILE;
                    let _ = self.sender.send(eof);
                }
                other => panic!("unexpected opcode {other}"),
            }
            Ok(())
        }

        fn reply_ack(&self, request: &FtpPacket, data: &[u8]) {
            let _ = self.sender.send(FtpPacket {
                seq_number: request.seq_number.wrapping_add(1),
                session: 0,
                opcode: OP_ACK,
                req_opcode: request.opcode,
                burst_complete: 0,
                offset: request.offset,
                data: data.to_vec(),
            });
        }

        fn reply_nak(&self, request: &FtpPacket, error: u8) {
            let _ = self.sender.send(FtpPacket {
                seq_number: request.seq_number.wrapping_add(1),
                session: 0,
                opcode: OP_NAK,
                req_opcode: request.opcode,
                burst_complete: 0,
                offset: request.offset,
                data: vec![error],
            });
        }
    }

    #[test]
    fn encodes_and_decodes_round_trip() {
        let packet = FtpPacket {
            seq_number: 513,
            session: 0,
            opcode: OP_OPEN_FILE_RO,
            req_opcode: 0,
            burst_complete: 0,
            offset: 0x01020304,
            data: b"/log/session_1/fms.bin".to_vec(),
        };

        let decoded = FtpPacket::decode(&packet.encode()).expect("decode");
        assert_eq!(decoded, packet);
    }

    #[test]
    fn decodes_v2_trimmed_payload() {
        let packet = FtpPacket::request(OP_RESET_SESSIONS, 0, &[]);
        let encoded = packet.encode();
        // MAVLink v2 trims trailing zeros; opcode byte is the last non-zero
        let decoded = FtpPacket::decode(&encoded[..4]).expect("decode");
        assert_eq!(decoded.opcode, OP_RESET_SESSIONS);
        assert_eq!(decoded.data, Vec::<u8>::new());
    }

    #[test]
    fn parses_fmt_list_entries_and_counts_skips() {
        let data = b"Fboot.log\t1024\0Dsession_1\0S\0Ffms.bin\t40960\0";
        let (entries, consumed) = parse_list_entries(data);

        assert_eq!(consumed, 4); // skip markers advance the dirent offset
        assert_eq!(entries.len(), 3);
        assert_eq!(entries[0].name, "boot.log");
        assert_eq!(entries[0].size_bytes, Some(1024));
        assert!(!entries[0].is_directory);
        assert_eq!(entries[1].name, "session_1");
        assert!(entries[1].is_directory);
        assert_eq!(entries[2].size_bytes, Some(40960));
    }

    #[test]
    fn lists_directory_until_eof() {
        let (sender, receiver) = channel();
        let firmware = MockFirmware {
            sender,
            files: vec![],
            listing: vec![
                ("/log", b"Dsession_1\0S\0".as_slice()),
                ("/log", b"Fboot.log\t77\0".as_slice()),
            ],
            drop_burst_chunk: RefCell::new(None),
        };

        // the mock serves one listing blob per request; map the client's
        // dirent offset to a simple call index so each blob is served once
        let calls = RefCell::new(0u32);
        let send = |payload: &[u8; FTP_PAYLOAD_LEN]| {
            let request = FtpPacket::decode(payload).unwrap();
            let mut adjusted = request.clone();
            adjusted.offset = *calls.borrow();
            *calls.borrow_mut() += 1;
            firmware.handle(&adjusted.encode())
        };

        let entries = list_directory(&send, &receiver, "/log").expect("list");
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].name, "session_1");
        assert_eq!(entries[1].name, "boot.log");
    }

    #[test]
    fn downloads_file_with_partial_tail_chunk() {
        let content: Vec<u8> = (0..1000u32).map(|value| (value % 251) as u8).collect();
        let (sender, receiver) = channel();
        let firmware = MockFirmware {
            sender,
            files: vec![("/log/session_1/fms.bin", content.clone())],
            listing: vec![],
            drop_burst_chunk: RefCell::new(None),
        };

        let send = |payload: &[u8; FTP_PAYLOAD_LEN]| firmware.handle(payload);
        let mut last_progress = (0u64, 0u64);
        let downloaded = download_file(&send, &receiver, "/log/session_1/fms.bin", |done, total| {
            last_progress = (done, total);
        })
        .expect("download");

        assert_eq!(downloaded, content);
        assert_eq!(last_progress, (1000, 1000));
    }

    #[test]
    fn restarts_burst_after_dropped_chunk() {
        let content: Vec<u8> = (0..2000u32).map(|value| (value % 13) as u8).collect();
        let (sender, receiver) = channel();
        let firmware = MockFirmware {
            sender,
            files: vec![("/log/big.bin", content.clone())],
            listing: vec![],
            drop_burst_chunk: RefCell::new(Some(MAX_FTP_DATA_LEN as u64)),
        };

        let send = |payload: &[u8; FTP_PAYLOAD_LEN]| firmware.handle(payload);
        let downloaded =
            download_file(&send, &receiver, "/log/big.bin", |_done, _total| {}).expect("download");

        assert_eq!(downloaded, content);
    }

    #[test]
    fn surfaces_open_failure() {
        let (sender, receiver) = channel();
        let firmware = MockFirmware {
            sender,
            files: vec![],
            listing: vec![],
            drop_burst_chunk: RefCell::new(None),
        };

        let send = |payload: &[u8; FTP_PAYLOAD_LEN]| firmware.handle(payload);
        let error = download_file(&send, &receiver, "/log/missing.bin", |_done, _total| {})
            .expect_err("must fail");

        assert!(error.contains("filesystem error"), "{error}");
    }

    #[test]
    fn empty_file_downloads_without_burst() {
        let (sender, receiver) = channel();
        let firmware = MockFirmware {
            sender,
            files: vec![("/log/empty.bin", vec![])],
            listing: vec![],
            drop_burst_chunk: RefCell::new(None),
        };

        let send = |payload: &[u8; FTP_PAYLOAD_LEN]| firmware.handle(payload);
        let downloaded =
            download_file(&send, &receiver, "/log/empty.bin", |_done, _total| {}).expect("download");

        assert!(downloaded.is_empty());
    }
}
