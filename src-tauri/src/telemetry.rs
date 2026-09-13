use crate::mavlink::{parse_semantic_event, MavlinkFrame, MavlinkFrameBuffer, MavlinkSemanticEvent};
use serde::{Deserialize, Serialize};
use serialport::SerialPort;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream, ToSocketAddrs, UdpSocket};
use std::sync::{
    atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering},
    Arc, Mutex,
};
use std::thread::{self, JoinHandle};
use std::time::Duration;

/// Encode a MAVLink v1 GCS heartbeat frame.
/// Advertise GCS presence at 1 Hz while the transport session is active.
fn gcs_heartbeat_frame(sequence: u8) -> Vec<u8> {
    const MAVLINK_V1_MAGIC: u8 = 0xfe;
    const GCS_SYSID: u8 = 255;
    const GCS_COMPID: u8 = 190;
    const MSG_ID_HEARTBEAT: u8 = 0;
    const CRC_EXTRA_HEARTBEAT: u8 = 50;
    const MAV_TYPE_GCS: u8 = 6;
    const MAV_AUTOPILOT_INVALID: u8 = 8;
    const MAV_STATE_ACTIVE: u8 = 4;

    // HEARTBEAT payload (9 bytes): custom_mode u32-LE, type, autopilot, base_mode, system_status, mavlink_version
    let payload: [u8; 9] = [
        0, 0, 0, 0,           // custom_mode = 0
        MAV_TYPE_GCS,
        MAV_AUTOPILOT_INVALID,
        0,                    // base_mode = 0
        MAV_STATE_ACTIVE,
        3,                    // mavlink_version
    ];

    let mut frame: Vec<u8> = vec![
        MAVLINK_V1_MAGIC,
        payload.len() as u8,
        sequence,
        GCS_SYSID,
        GCS_COMPID,
        MSG_ID_HEARTBEAT,
    ];
    frame.extend_from_slice(&payload);

    let crc = crate::commands::mavlink_x25_checksum(&frame[1..], CRC_EXTRA_HEARTBEAT);
    frame.extend_from_slice(&crc.to_le_bytes());
    frame
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UdpMavlinkConfig {
    pub label: String,
    pub protocol: String,
    pub endpoint: String,
    pub baud_rate: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UdpMavlinkPacketEvent {
    pub size: usize,
    pub payload_hex: String,
    pub peer: String,
}

type PacketSink = Arc<dyn Fn(UdpMavlinkPacketEvent) + Send + Sync + 'static>;
type SemanticSink = Arc<dyn Fn(MavlinkSemanticEvent) + Send + Sync + 'static>;

// One flight controller owns a link until it is closed. Other components may
// supply telemetry, but cannot replace its heartbeat or acknowledge its commands.
fn accept_vehicle_frame(frame: &MavlinkFrame, target: &Mutex<Option<(u8, u8)>>) -> bool {
    let Ok(mut target) = target.lock() else { return false; };
    let autopilot_heartbeat = frame.message_id == 0 && frame.payload.len() >= 9
        && frame.payload[5] != 8 && frame.payload[4] != 6 && frame.system_id != 0;
    if frame.message_id == 0 && !autopilot_heartbeat { return false; }
    if target.is_none() && autopilot_heartbeat { *target = Some((frame.system_id, frame.component_id)); }
    let Some((system, component)) = *target else { return false; };
    if frame.system_id != system { return false; }
    if matches!(frame.message_id, 0 | 22 | 44 | 47 | 51 | 73 | 77) && frame.component_id != component { return false; }
    // Transaction replies addressed to a different GCS or mission type are not ours.
    let address = match frame.message_id {
        47 => Some((0, 1, Some(3))),
        44 | 51 => Some((2, 3, Some(4))),
        73 => Some((32, 33, Some(37))),
        77 => Some((8, 9, None)),
        _ => None,
    };
    if let Some((sys, comp, mission_type)) = address {
        if !matches!(frame.payload.get(sys).copied().unwrap_or(0), 0 | 255)
            || !matches!(frame.payload.get(comp).copied().unwrap_or(0), 0 | 190)
            || mission_type.is_some_and(|offset| frame.payload.get(offset).copied().unwrap_or(0) != 0) { return false; }
    }
    true
}

pub struct SerialMavlinkRuntime {
    session: Mutex<Option<SerialMavlinkSession>>,
    stats: Arc<UdpMavlinkStats>,
    packet_sink: Mutex<PacketSink>,
    semantic_sink: Mutex<SemanticSink>,
    endpoint: Arc<Mutex<Option<String>>>,
    last_target: Arc<Mutex<Option<(u8, u8)>>>,
    tx_sequence: Arc<AtomicU8>,
}

pub struct TcpMavlinkRuntime {
    session: Mutex<Option<TcpMavlinkSession>>,
    stats: Arc<UdpMavlinkStats>,
    packet_sink: Mutex<PacketSink>,
    semantic_sink: Mutex<SemanticSink>,
    endpoint: Arc<Mutex<Option<String>>>,
    last_target: Arc<Mutex<Option<(u8, u8)>>>,
    tx_sequence: Arc<AtomicU8>,
}

pub struct UdpMavlinkRuntime {
    session: Mutex<Option<UdpMavlinkSession>>,
    stats: Arc<UdpMavlinkStats>,
    packet_sink: Mutex<PacketSink>,
    semantic_sink: Mutex<SemanticSink>,
    last_peer: Arc<Mutex<Option<SocketAddr>>>,
    last_target: Arc<Mutex<Option<(u8, u8)>>>,
    tx_sequence: Arc<AtomicU8>,
}

struct UdpMavlinkSession {
    shutdown: Arc<AtomicBool>,
    worker: JoinHandle<()>,
    heartbeat_worker: JoinHandle<()>,
    socket: Arc<UdpSocket>,
}

struct SerialMavlinkSession {
    shutdown: Arc<AtomicBool>,
    worker: JoinHandle<()>,
    heartbeat_worker: JoinHandle<()>,
    port: Arc<Mutex<Box<dyn SerialPort>>>,
}

struct TcpMavlinkSession {
    shutdown: Arc<AtomicBool>,
    worker: JoinHandle<()>,
    heartbeat_worker: JoinHandle<()>,
    stream: Arc<Mutex<TcpStream>>,
}

#[derive(Default)]
struct UdpMavlinkStats {
    packet_count: AtomicU64,
    last_packet_size: Mutex<Option<usize>>,
}

impl Default for UdpMavlinkRuntime {
    fn default() -> Self {
        Self {
            session: Mutex::new(None),
            stats: Arc::new(UdpMavlinkStats::default()),
            packet_sink: Mutex::new(Arc::new(|_event| {})),
            semantic_sink: Mutex::new(Arc::new(|_event| {})),
            last_peer: Arc::new(Mutex::new(None)),
            last_target: Arc::new(Mutex::new(None)),
            tx_sequence: Arc::new(AtomicU8::new(0)),
        }
    }
}

impl Default for SerialMavlinkRuntime {
    fn default() -> Self {
        Self {
            session: Mutex::new(None),
            stats: Arc::new(UdpMavlinkStats::default()),
            packet_sink: Mutex::new(Arc::new(|_event| {})),
            semantic_sink: Mutex::new(Arc::new(|_event| {})),
            endpoint: Arc::new(Mutex::new(None)),
            last_target: Arc::new(Mutex::new(None)),
            tx_sequence: Arc::new(AtomicU8::new(0)),
        }
    }
}

impl Default for TcpMavlinkRuntime {
    fn default() -> Self {
        Self {
            session: Mutex::new(None),
            stats: Arc::new(UdpMavlinkStats::default()),
            packet_sink: Mutex::new(Arc::new(|_event| {})),
            semantic_sink: Mutex::new(Arc::new(|_event| {})),
            endpoint: Arc::new(Mutex::new(None)),
            last_target: Arc::new(Mutex::new(None)),
            tx_sequence: Arc::new(AtomicU8::new(0)),
        }
    }
}

impl UdpMavlinkRuntime {
    #[cfg(test)]
    fn with_packet_sink<F>(packet_sink: F) -> Self
    where
        F: Fn(UdpMavlinkPacketEvent) + Send + Sync + 'static,
    {
        Self {
            session: Mutex::new(None),
            stats: Arc::new(UdpMavlinkStats::default()),
            packet_sink: Mutex::new(Arc::new(packet_sink)),
            semantic_sink: Mutex::new(Arc::new(|_event| {})),
            last_peer: Arc::new(Mutex::new(None)),
            last_target: Arc::new(Mutex::new(None)),
            tx_sequence: Arc::new(AtomicU8::new(0)),
        }
    }

    fn install_packet_sink<F>(&self, packet_sink: F) -> Result<(), String>
    where
        F: Fn(UdpMavlinkPacketEvent) + Send + Sync + 'static,
    {
        let mut sink = self
            .packet_sink
            .lock()
            .map_err(|_| "failed to lock UDP MAVLink packet sink".to_string())?;

        *sink = Arc::new(packet_sink);

        Ok(())
    }

    fn install_semantic_sink<F>(&self, semantic_sink: F) -> Result<(), String>
    where
        F: Fn(MavlinkSemanticEvent) + Send + Sync + 'static,
    {
        let mut sink = self
            .semantic_sink
            .lock()
            .map_err(|_| "failed to lock UDP MAVLink semantic sink".to_string())?;

        *sink = Arc::new(semantic_sink);

        Ok(())
    }

    fn spawn_receiver(
        socket: Arc<UdpSocket>,
        shutdown: Arc<AtomicBool>,
        stats: Arc<UdpMavlinkStats>,
        packet_sink: PacketSink,
        semantic_sink: SemanticSink,
        last_peer: Arc<Mutex<Option<SocketAddr>>>,
        last_target: Arc<Mutex<Option<(u8, u8)>>>,
    ) -> Result<JoinHandle<()>, String> {
        socket
            .set_read_timeout(Some(Duration::from_millis(50)))
            .map_err(|error| format!("failed to configure UDP socket timeout: {error}"))?;

        let worker = thread::spawn(move || {
            let mut buffer = [0u8; 2048];
            let mut decoders: std::collections::HashMap<SocketAddr, (MavlinkFrameBuffer, std::time::Instant)> = std::collections::HashMap::new();

            while !shutdown.load(Ordering::Relaxed) {
                match socket.recv_from(&mut buffer) {
                    Ok((size, peer_addr)) => {
                        if last_peer.lock().ok().and_then(|slot| *slot).is_some_and(|peer| peer != peer_addr) { continue; }
                        let peer = peer_addr.to_string();
                        let packet_index = stats.packet_count.fetch_add(1, Ordering::Relaxed) + 1;

                        if packet_index <= 5 || packet_index % 200 == 0 {
                            eprintln!(
                                "[telemetry][udp] packet #{packet_index} size={size} peer={peer}"
                            );
                        }

                        if let Ok(mut last_packet_size) = stats.last_packet_size.lock() {
                            *last_packet_size = Some(size);
                        }

                        let now = std::time::Instant::now();
                        decoders.retain(|_, (_, seen)| now.duration_since(*seen) < Duration::from_secs(5));
                        if decoders.len() >= 8 && !decoders.contains_key(&peer_addr) {
                            if let Some(oldest) = decoders.iter().min_by_key(|(_, (_, seen))| *seen).map(|(peer, _)| *peer) { decoders.remove(&oldest); }
                        }
                        let (decoder, seen) = decoders.entry(peer_addr).or_insert_with(|| (MavlinkFrameBuffer::default(), now));
                        *seen = now;
                        let frames = decoder.push_bytes(&buffer[..size]);

                        for frame in &frames {
                            if !accept_vehicle_frame(frame, &last_target) { continue; }
                            if let Ok(mut peer_slot) = last_peer.lock() { *peer_slot = Some(peer_addr); }
                            if let Some(event) = parse_semantic_event(frame) {
                                if matches!(
                                    event,
                                    MavlinkSemanticEvent::Heartbeat { .. }
                                        | MavlinkSemanticEvent::CommandAck { .. }
                                        | MavlinkSemanticEvent::Text { .. }
                                ) {
                                    eprintln!("[telemetry][udp] semantic={event:?}");
                                }
                                semantic_sink(event);
                            }
                        }

                        let payload_hex = buffer[..size]
                            .iter()
                            .map(|byte| format!("{byte:02x}"))
                            .collect::<String>();

                        packet_sink(UdpMavlinkPacketEvent {
                            size,
                            payload_hex,
                            peer,
                        });
                    }
                    Err(error)
                        if matches!(
                            error.kind(),
                            std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut | std::io::ErrorKind::Interrupted
                        ) => {}
                    Err(_) => break,
                }
            }
            shutdown.store(true, Ordering::Relaxed);
        });

        Ok(worker)
    }

    pub(crate) fn open(&self, config: UdpMavlinkConfig) -> Result<(), String> {
        if config.protocol != "udp" {
            return Err("udp_mavlink_open only accepts udp transport config".into());
        }

        if config.endpoint.trim().is_empty() {
            return Err("udp_mavlink_open requires a non-empty endpoint".into());
        }

        self.close()?;

        eprintln!(
            "[telemetry][udp] opening label={} endpoint={}",
            config.label, config.endpoint
        );

        self.stats.packet_count.store(0, Ordering::Relaxed);
        if let Ok(mut last_packet_size) = self.stats.last_packet_size.lock() {
            *last_packet_size = None;
        }
        if let Ok(mut last_peer) = self.last_peer.lock() {
            *last_peer = None;
        }
        if let Ok(mut last_target) = self.last_target.lock() {
            *last_target = None;
        }

        let socket = Arc::new(
            UdpSocket::bind(&config.endpoint)
                .map_err(|error| format!("failed to bind UDP MAVLink socket: {error}"))?,
        );
        let shutdown = Arc::new(AtomicBool::new(false));
        let packet_sink = self
            .packet_sink
            .lock()
            .map_err(|_| "failed to lock UDP MAVLink packet sink".to_string())?
            .clone();
        let worker = Self::spawn_receiver(
            Arc::clone(&socket),
            shutdown.clone(),
            Arc::clone(&self.stats),
            packet_sink,
            self.semantic_sink
                .lock()
                .map_err(|_| "failed to lock UDP MAVLink semantic sink".to_string())?
                .clone(),
            Arc::clone(&self.last_peer),
            Arc::clone(&self.last_target),
        )?;

        // Spawn heartbeat sender: sends GCS heartbeat at 1 Hz to prevent firmware lost-link RTL.
        let hb_socket = Arc::clone(&socket);
        let hb_peer = Arc::clone(&self.last_peer);
        let hb_shutdown = Arc::clone(&shutdown);
        let hb_sequence = Arc::clone(&self.tx_sequence);
        let heartbeat_worker = thread::spawn(move || {
            while !hb_shutdown.load(Ordering::Relaxed) {
                if let Some(peer) = hb_peer.lock().ok().and_then(|s| *s) {
                    let frame = gcs_heartbeat_frame(hb_sequence.fetch_add(1, Ordering::Relaxed));
                    let _ = hb_socket.send_to(&frame, peer);
                }
                for _ in 0..20 {
                    if hb_shutdown.load(Ordering::Relaxed) { break; }
                    thread::sleep(Duration::from_millis(50));
                }
            }
        });

        let mut session = self
            .session
            .lock()
            .map_err(|_| "failed to lock UDP MAVLink runtime state".to_string())?;

        *session = Some(UdpMavlinkSession {
            shutdown,
            worker,
            heartbeat_worker,
            socket,
        });

        Ok(())
    }

    pub(crate) fn close(&self) -> Result<(), String> {
        let mut session = self
            .session
            .lock()
            .map_err(|_| "failed to lock UDP MAVLink runtime state".to_string())?;

        if let Some(active_session) = session.take() {
            eprintln!("[telemetry][udp] closing active session");
            active_session.shutdown.store(true, Ordering::Relaxed);
            active_session
                .worker
                .join()
                .map_err(|_| "failed to join UDP MAVLink worker thread".to_string())?;
            let _ = active_session.heartbeat_worker.join();
        }

        if let Ok(mut last_peer) = self.last_peer.lock() {
            *last_peer = None;
        }

        if let Ok(mut last_target) = self.last_target.lock() {
            *last_target = None;
        }

        Ok(())
    }

    pub(crate) fn send_to_last_peer(&self, payload: &[u8]) -> Result<usize, String> {
        let peer = self
            .last_peer
            .lock()
            .map_err(|_| "failed to lock UDP MAVLink peer state".to_string())?
            .ok_or_else(|| "no UDP MAVLink peer available yet".to_string())?;

        let session = self
            .session
            .lock()
            .map_err(|_| "failed to lock UDP MAVLink runtime state".to_string())?;

        let active_session = session
            .as_ref()
            .ok_or_else(|| "UDP MAVLink runtime is not active".to_string())?;

        eprintln!(
            "[telemetry][udp] sending {} bytes to peer {}",
            payload.len(),
            peer
        );

        active_session
            .socket
            .send_to(payload, peer)
            .map_err(|error| format!("failed to send UDP MAVLink payload: {error}"))
    }

    pub(crate) fn is_active(&self) -> bool {
        self.session.lock().ok().is_some_and(|session| session.is_some())
    }

    pub(crate) fn has_vehicle(&self) -> bool {
        self.last_target.lock().ok().is_some_and(|target| target.is_some())
            && self.session.lock().ok().is_some_and(|session| session.as_ref().is_some_and(|s| !s.shutdown.load(Ordering::Relaxed)))
    }

    pub(crate) fn resolve_target_ids(&self) -> (u8, u8) {
        self.last_target
            .lock()
            .ok()
            .and_then(|slot| *slot)
            .unwrap_or((1, 1))
    }

    pub(crate) fn next_tx_sequence(&self) -> u8 {
        self.tx_sequence.fetch_add(1, Ordering::Relaxed)
    }

    #[cfg(test)]
    fn packet_count(&self) -> u64 {
        self.stats.packet_count.load(Ordering::Relaxed)
    }

    #[cfg(test)]
    fn last_packet_size(&self) -> Option<usize> {
        self.stats
            .last_packet_size
            .lock()
            .ok()
            .and_then(|size| *size)
    }
}

impl SerialMavlinkRuntime {
    fn install_packet_sink<F>(&self, packet_sink: F) -> Result<(), String>
    where
        F: Fn(UdpMavlinkPacketEvent) + Send + Sync + 'static,
    {
        let mut sink = self
            .packet_sink
            .lock()
            .map_err(|_| "failed to lock serial MAVLink packet sink".to_string())?;

        *sink = Arc::new(packet_sink);

        Ok(())
    }

    fn install_semantic_sink<F>(&self, semantic_sink: F) -> Result<(), String>
    where
        F: Fn(MavlinkSemanticEvent) + Send + Sync + 'static,
    {
        let mut sink = self
            .semantic_sink
            .lock()
            .map_err(|_| "failed to lock serial MAVLink semantic sink".to_string())?;

        *sink = Arc::new(semantic_sink);

        Ok(())
    }

    fn spawn_receiver(
        port: Arc<Mutex<Box<dyn SerialPort>>>,
        shutdown: Arc<AtomicBool>,
        stats: Arc<UdpMavlinkStats>,
        packet_sink: PacketSink,
        semantic_sink: SemanticSink,
        endpoint: String,
        last_target: Arc<Mutex<Option<(u8, u8)>>>,
    ) -> JoinHandle<()> {
        thread::spawn(move || {
            let mut buffer = [0u8; 2048];
            let mut decoder = MavlinkFrameBuffer::default();

            while !shutdown.load(Ordering::Relaxed) {
                let read_result = {
                    let mut active_port = match port.lock() {
                        Ok(guard) => guard,
                        Err(_) => break,
                    };
                    active_port.read(&mut buffer)
                };

                match read_result {
                    Ok(size) if size > 0 => {
                        stats.packet_count.fetch_add(1, Ordering::Relaxed);

                        if let Ok(mut last_packet_size) = stats.last_packet_size.lock() {
                            *last_packet_size = Some(size);
                        }

                        let frames = decoder.push_bytes(&buffer[..size]);

                        for frame in &frames {
                            if !accept_vehicle_frame(frame, &last_target) { continue; }
                            if let Some(event) = parse_semantic_event(frame) {
                                semantic_sink(event);
                            }
                        }

                        let payload_hex = buffer[..size]
                            .iter()
                            .map(|byte| format!("{byte:02x}"))
                            .collect::<String>();

                        packet_sink(UdpMavlinkPacketEvent {
                            size,
                            payload_hex,
                            peer: endpoint.clone(),
                        });
                    }
                    Ok(_) => {}
                    Err(error)
                        if matches!(
                            error.kind(),
                            std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut | std::io::ErrorKind::Interrupted
                        ) => {}
                    Err(_) => break,
                }
            }
            shutdown.store(true, Ordering::Relaxed);
        })
    }

    pub(crate) fn open(&self, config: UdpMavlinkConfig) -> Result<(), String> {
        if config.protocol != "serial" {
            return Err("serial_mavlink_open only accepts serial transport config".into());
        }

        if config.endpoint.trim().is_empty() {
            return Err("serial_mavlink_open requires a non-empty endpoint".into());
        }

        self.close()?;

        self.stats.packet_count.store(0, Ordering::Relaxed);
        if let Ok(mut last_packet_size) = self.stats.last_packet_size.lock() {
            *last_packet_size = None;
        }
        if let Ok(mut endpoint_slot) = self.endpoint.lock() {
            *endpoint_slot = Some(config.endpoint.clone());
        }
        if let Ok(mut last_target) = self.last_target.lock() {
            *last_target = None;
        }

        let baud_rate = config.baud_rate.unwrap_or(921_600);
        let port = serialport::new(&config.endpoint, baud_rate)
            .timeout(Duration::from_millis(50))
            .open()
            .map_err(|error| format!("failed to open serial MAVLink port: {error}"))?;
        let port = Arc::new(Mutex::new(port));
        let shutdown = Arc::new(AtomicBool::new(false));
        let packet_sink = self
            .packet_sink
            .lock()
            .map_err(|_| "failed to lock serial MAVLink packet sink".to_string())?
            .clone();
        let worker = Self::spawn_receiver(
            Arc::clone(&port),
            shutdown.clone(),
            Arc::clone(&self.stats),
            packet_sink,
            self.semantic_sink
                .lock()
                .map_err(|_| "failed to lock serial MAVLink semantic sink".to_string())?
                .clone(),
            config.endpoint,
            Arc::clone(&self.last_target),
        );

        // Spawn heartbeat sender: sends GCS heartbeat at 1 Hz to prevent firmware lost-link RTL.
        let hb_port = Arc::clone(&port);
        let hb_shutdown = Arc::clone(&shutdown);
        let hb_sequence = Arc::clone(&self.tx_sequence);
        let heartbeat_worker = thread::spawn(move || {
            while !hb_shutdown.load(Ordering::Relaxed) {
                let frame = gcs_heartbeat_frame(hb_sequence.fetch_add(1, Ordering::Relaxed));
                if let Ok(mut p) = hb_port.lock() {
                    let _ = p.write_all(&frame);
                    let _ = p.flush();
                }
                for _ in 0..20 {
                    if hb_shutdown.load(Ordering::Relaxed) { break; }
                    thread::sleep(Duration::from_millis(50));
                }
            }
        });

        let mut session = self
            .session
            .lock()
            .map_err(|_| "failed to lock serial MAVLink runtime state".to_string())?;

        *session = Some(SerialMavlinkSession {
            shutdown,
            worker,
            heartbeat_worker,
            port,
        });

        Ok(())
    }

    pub(crate) fn close(&self) -> Result<(), String> {
        let mut session = self
            .session
            .lock()
            .map_err(|_| "failed to lock serial MAVLink runtime state".to_string())?;

        if let Some(active_session) = session.take() {
            active_session.shutdown.store(true, Ordering::Relaxed);
            active_session
                .worker
                .join()
                .map_err(|_| "failed to join serial MAVLink worker thread".to_string())?;
            let _ = active_session.heartbeat_worker.join();
        }

        if let Ok(mut endpoint_slot) = self.endpoint.lock() {
            *endpoint_slot = None;
        }
        if let Ok(mut last_target) = self.last_target.lock() {
            *last_target = None;
        }

        Ok(())
    }

    pub(crate) fn send(&self, payload: &[u8]) -> Result<(), String> {
        let session = self
            .session
            .lock()
            .map_err(|_| "failed to lock serial MAVLink runtime state".to_string())?;

        let active_session = session
            .as_ref()
            .ok_or_else(|| "serial MAVLink runtime is not active".to_string())?;

        let mut port = active_session
            .port
            .lock()
            .map_err(|_| "failed to lock serial MAVLink port".to_string())?;

        port.write_all(payload)
            .map_err(|error| format!("failed to write serial MAVLink payload: {error}"))?;
        port.flush()
            .map_err(|error| format!("failed to flush serial MAVLink payload: {error}"))?;

        Ok(())
    }

    pub(crate) fn is_active(&self) -> bool {
        self.session.lock().ok().is_some_and(|session| session.is_some())
    }

    pub(crate) fn has_vehicle(&self) -> bool {
        self.last_target.lock().ok().is_some_and(|target| target.is_some())
            && self.session.lock().ok().is_some_and(|session| session.as_ref().is_some_and(|s| !s.shutdown.load(Ordering::Relaxed)))
    }

    pub(crate) fn resolve_target_ids(&self) -> (u8, u8) {
        self.last_target
            .lock()
            .ok()
            .and_then(|slot| *slot)
            .unwrap_or((1, 1))
    }

    pub(crate) fn next_tx_sequence(&self) -> u8 {
        self.tx_sequence.fetch_add(1, Ordering::Relaxed)
    }
}

impl TcpMavlinkRuntime {
    #[cfg(test)]
    fn with_packet_sink<F>(packet_sink: F) -> Self
    where
        F: Fn(UdpMavlinkPacketEvent) + Send + Sync + 'static,
    {
        Self {
            session: Mutex::new(None),
            stats: Arc::new(UdpMavlinkStats::default()),
            packet_sink: Mutex::new(Arc::new(packet_sink)),
            semantic_sink: Mutex::new(Arc::new(|_event| {})),
            endpoint: Arc::new(Mutex::new(None)),
            last_target: Arc::new(Mutex::new(None)),
            tx_sequence: Arc::new(AtomicU8::new(0)),
        }
    }

    fn install_packet_sink<F>(&self, packet_sink: F) -> Result<(), String>
    where
        F: Fn(UdpMavlinkPacketEvent) + Send + Sync + 'static,
    {
        let mut sink = self
            .packet_sink
            .lock()
            .map_err(|_| "failed to lock TCP MAVLink packet sink".to_string())?;

        *sink = Arc::new(packet_sink);

        Ok(())
    }

    fn install_semantic_sink<F>(&self, semantic_sink: F) -> Result<(), String>
    where
        F: Fn(MavlinkSemanticEvent) + Send + Sync + 'static,
    {
        let mut sink = self
            .semantic_sink
            .lock()
            .map_err(|_| "failed to lock TCP MAVLink semantic sink".to_string())?;

        *sink = Arc::new(semantic_sink);

        Ok(())
    }

    fn spawn_receiver(
        mut stream: TcpStream,
        shutdown: Arc<AtomicBool>,
        stats: Arc<UdpMavlinkStats>,
        packet_sink: PacketSink,
        semantic_sink: SemanticSink,
        endpoint: String,
        last_target: Arc<Mutex<Option<(u8, u8)>>>,
    ) -> Result<JoinHandle<()>, String> {
        stream.set_write_timeout(Some(Duration::from_millis(500)))
            .map_err(|error| format!("failed to configure TCP write timeout: {error}"))?;
        stream
            .set_read_timeout(Some(Duration::from_millis(50)))
            .map_err(|error| format!("failed to configure TCP stream timeout: {error}"))?;

        let worker = thread::spawn(move || {
            let mut buffer = [0u8; 2048];
            let mut decoder = MavlinkFrameBuffer::default();

            while !shutdown.load(Ordering::Relaxed) {
                match stream.read(&mut buffer) {
                    Ok(size) if size > 0 => {
                        let packet_index = stats.packet_count.fetch_add(1, Ordering::Relaxed) + 1;

                        if packet_index <= 5 || packet_index % 200 == 0 {
                            eprintln!(
                                "[telemetry][tcp] packet #{packet_index} size={size} peer={endpoint}"
                            );
                        }

                        if let Ok(mut last_packet_size) = stats.last_packet_size.lock() {
                            *last_packet_size = Some(size);
                        }

                        let frames = decoder.push_bytes(&buffer[..size]);

                        for frame in &frames {
                            if !accept_vehicle_frame(frame, &last_target) { continue; }
                            if let Some(event) = parse_semantic_event(frame) {
                                if matches!(
                                    event,
                                    MavlinkSemanticEvent::Heartbeat { .. }
                                        | MavlinkSemanticEvent::CommandAck { .. }
                                        | MavlinkSemanticEvent::Text { .. }
                                ) {
                                    eprintln!("[telemetry][tcp] semantic={event:?}");
                                }
                                semantic_sink(event);
                            }
                        }

                        let payload_hex = buffer[..size]
                            .iter()
                            .map(|byte| format!("{byte:02x}"))
                            .collect::<String>();

                        packet_sink(UdpMavlinkPacketEvent {
                            size,
                            payload_hex,
                            peer: endpoint.clone(),
                        });
                    }
                    Ok(_) => break,
                    Err(error)
                        if matches!(
                            error.kind(),
                            std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut | std::io::ErrorKind::Interrupted
                        ) => {}
                    Err(_) => break,
                }
            }
            shutdown.store(true, Ordering::Relaxed);
        });

        Ok(worker)
    }

    pub(crate) fn open(&self, config: UdpMavlinkConfig) -> Result<(), String> {
        if config.protocol != "tcp" {
            return Err("tcp_mavlink_open only accepts tcp transport config".into());
        }

        if config.endpoint.trim().is_empty() {
            return Err("tcp_mavlink_open requires a non-empty endpoint".into());
        }

        self.close()?;

        eprintln!(
            "[telemetry][tcp] opening label={} endpoint={}",
            config.label, config.endpoint
        );

        self.stats.packet_count.store(0, Ordering::Relaxed);
        if let Ok(mut last_packet_size) = self.stats.last_packet_size.lock() {
            *last_packet_size = None;
        }
        if let Ok(mut endpoint_slot) = self.endpoint.lock() {
            *endpoint_slot = Some(config.endpoint.clone());
        }
        if let Ok(mut last_target) = self.last_target.lock() {
            *last_target = None;
        }

        let addresses = config.endpoint.to_socket_addrs()
            .map_err(|error| format!("failed to resolve TCP endpoint: {error}"))?;
        let deadline = std::time::Instant::now() + Duration::from_secs(3);
        let mut connected = None;
        let mut last_error = "endpoint has no addresses".to_string();
        for address in addresses {
            let remaining = deadline.saturating_duration_since(std::time::Instant::now());
            if remaining.is_zero() { break; }
            match TcpStream::connect_timeout(&address, remaining) {
                Ok(stream) => { connected = Some(stream); break; }
                Err(error) => last_error = error.to_string(),
            }
        }
        let stream = connected.ok_or_else(|| format!("failed to connect TCP MAVLink stream: {last_error}"))?;
        let receiver_stream = stream
            .try_clone()
            .map_err(|error| format!("failed to clone TCP MAVLink stream: {error}"))?;
        let stream = Arc::new(Mutex::new(stream));
        let shutdown = Arc::new(AtomicBool::new(false));
        let packet_sink = self
            .packet_sink
            .lock()
            .map_err(|_| "failed to lock TCP MAVLink packet sink".to_string())?
            .clone();
        let worker = Self::spawn_receiver(
            receiver_stream,
            shutdown.clone(),
            Arc::clone(&self.stats),
            packet_sink,
            self.semantic_sink
                .lock()
                .map_err(|_| "failed to lock TCP MAVLink semantic sink".to_string())?
                .clone(),
            config.endpoint,
            Arc::clone(&self.last_target),
        )?;

        // Spawn heartbeat sender: sends GCS heartbeat at 1 Hz to prevent firmware lost-link RTL.
        let hb_stream = Arc::clone(&stream);
        let hb_shutdown = Arc::clone(&shutdown);
        let hb_sequence = Arc::clone(&self.tx_sequence);
        let heartbeat_worker = thread::spawn(move || {
            while !hb_shutdown.load(Ordering::Relaxed) {
                let frame = gcs_heartbeat_frame(hb_sequence.fetch_add(1, Ordering::Relaxed));
                if let Ok(mut s) = hb_stream.lock() {
                    let _ = s.write_all(&frame);
                    let _ = s.flush();
                }
                for _ in 0..20 {
                    if hb_shutdown.load(Ordering::Relaxed) { break; }
                    thread::sleep(Duration::from_millis(50));
                }
            }
        });

        let mut session = self
            .session
            .lock()
            .map_err(|_| "failed to lock TCP MAVLink runtime state".to_string())?;

        *session = Some(TcpMavlinkSession {
            shutdown,
            worker,
            heartbeat_worker,
            stream,
        });

        Ok(())
    }

    pub(crate) fn close(&self) -> Result<(), String> {
        let mut session = self
            .session
            .lock()
            .map_err(|_| "failed to lock TCP MAVLink runtime state".to_string())?;

        if let Some(active_session) = session.take() {
            active_session.shutdown.store(true, Ordering::Relaxed);
            active_session
                .worker
                .join()
                .map_err(|_| "failed to join TCP MAVLink worker thread".to_string())?;
            let _ = active_session.heartbeat_worker.join();
        }

        if let Ok(mut endpoint_slot) = self.endpoint.lock() {
            *endpoint_slot = None;
        }
        if let Ok(mut last_target) = self.last_target.lock() {
            *last_target = None;
        }

        Ok(())
    }

    pub(crate) fn send(&self, payload: &[u8]) -> Result<(), String> {
        let session = self
            .session
            .lock()
            .map_err(|_| "failed to lock TCP MAVLink runtime state".to_string())?;

        let active_session = session
            .as_ref()
            .ok_or_else(|| "TCP MAVLink runtime is not active".to_string())?;

        let mut stream = active_session
            .stream
            .lock()
            .map_err(|_| "failed to lock TCP MAVLink stream".to_string())?;

        stream
            .write_all(payload)
            .map_err(|error| format!("failed to write TCP MAVLink payload: {error}"))?;
        stream
            .flush()
            .map_err(|error| format!("failed to flush TCP MAVLink payload: {error}"))?;

        Ok(())
    }

    pub(crate) fn is_active(&self) -> bool {
        self.session.lock().ok().is_some_and(|session| session.is_some())
    }

    pub(crate) fn has_vehicle(&self) -> bool {
        self.last_target.lock().ok().is_some_and(|target| target.is_some())
            && self.session.lock().ok().is_some_and(|session| session.as_ref().is_some_and(|s| !s.shutdown.load(Ordering::Relaxed)))
    }

    pub(crate) fn resolve_target_ids(&self) -> (u8, u8) {
        self.last_target
            .lock()
            .ok()
            .and_then(|slot| *slot)
            .unwrap_or((1, 1))
    }

    pub(crate) fn next_tx_sequence(&self) -> u8 {
        self.tx_sequence.fetch_add(1, Ordering::Relaxed)
    }
}

#[tauri::command]
pub fn udp_mavlink_open(
    config: UdpMavlinkConfig,
    app_handle: tauri::AppHandle,
    runtime: tauri::State<'_, UdpMavlinkRuntime>,
) -> Result<(), String> {
    use tauri::Emitter;

    eprintln!(
        "[tauri] udp_mavlink_open invoked label={} endpoint={}",
        config.label, config.endpoint
    );

    let packet_handle = app_handle.clone();
    let semantic_handle = app_handle.clone();

    runtime.install_packet_sink(move |packet| {
        let _ = packet_handle.emit(crate::TAURI_UDP_MAVLINK_PACKET_EVENT, packet);
    })?;
    runtime.install_semantic_sink({
        move |event| {
            let _ = semantic_handle.emit(crate::TAURI_UDP_MAVLINK_SEMANTIC_EVENT, event);
        }
    })?;

    runtime.open(config)
}

#[tauri::command]
pub fn udp_mavlink_close(
    runtime: tauri::State<'_, UdpMavlinkRuntime>,
) -> Result<(), String> {
    runtime.close()
}

#[tauri::command]
pub fn serial_mavlink_open(
    config: UdpMavlinkConfig,
    app_handle: tauri::AppHandle,
    runtime: tauri::State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    use tauri::Emitter;

    let packet_handle = app_handle.clone();
    let semantic_handle = app_handle.clone();

    runtime.install_packet_sink(move |packet| {
        let _ = packet_handle.emit(crate::TAURI_SERIAL_MAVLINK_PACKET_EVENT, packet);
    })?;
    runtime.install_semantic_sink({
        move |event| {
            let _ = semantic_handle.emit(crate::TAURI_SERIAL_MAVLINK_SEMANTIC_EVENT, event);
        }
    })?;

    runtime.open(config)
}

#[tauri::command]
pub fn serial_mavlink_close(
    runtime: tauri::State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    runtime.close()
}

#[tauri::command]
pub fn tcp_mavlink_open(
    config: UdpMavlinkConfig,
    app_handle: tauri::AppHandle,
    runtime: tauri::State<'_, TcpMavlinkRuntime>,
) -> Result<(), String> {
    use tauri::Emitter;

    let packet_handle = app_handle.clone();
    let semantic_handle = app_handle.clone();

    runtime.install_packet_sink(move |packet| {
        let _ = packet_handle.emit(crate::TAURI_TCP_MAVLINK_PACKET_EVENT, packet);
    })?;
    runtime.install_semantic_sink({
        move |event| {
            let _ = semantic_handle.emit(crate::TAURI_TCP_MAVLINK_SEMANTIC_EVENT, event);
        }
    })?;

    runtime.open(config)
}

#[tauri::command]
pub fn tcp_mavlink_close(
    runtime: tauri::State<'_, TcpMavlinkRuntime>,
) -> Result<(), String> {
    runtime.close()
}

#[cfg(test)]
mod tests {
    use super::{
        SerialMavlinkRuntime, TcpMavlinkRuntime, UdpMavlinkConfig, UdpMavlinkPacketEvent,
        UdpMavlinkRuntime,
    };
    use std::io::Write;
    use std::net::{TcpListener, UdpSocket};
    use std::thread;
    use std::time::Duration;

    #[test]
    fn open_binds_udp_socket_and_close_releases_it() {
        let runtime = UdpMavlinkRuntime::default();
        let probe = UdpSocket::bind("127.0.0.1:0").expect("bind probe socket");
        let endpoint = probe
            .local_addr()
            .expect("probe local addr")
            .to_string();
        drop(probe);

        runtime
            .open(UdpMavlinkConfig {
                label: "UDP 14550".into(),
                protocol: "udp".into(),
                endpoint: endpoint.clone(),
                baud_rate: None,
            })
            .expect("open runtime");

        let second_bind = UdpSocket::bind(&endpoint);
        assert!(
            second_bind.is_err(),
            "socket should already be bound while runtime is active"
        );

        runtime.close().expect("close runtime");

        let rebound = UdpSocket::bind(&endpoint);
        assert!(
            rebound.is_ok(),
            "socket should be released after runtime closes"
        );
    }

    #[test]
    fn open_starts_receiving_raw_udp_packets() {
        let runtime = UdpMavlinkRuntime::default();
        let probe = UdpSocket::bind("127.0.0.1:0").expect("bind probe socket");
        let endpoint = probe
            .local_addr()
            .expect("probe local addr")
            .to_string();
        drop(probe);

        runtime
            .open(UdpMavlinkConfig {
                label: "UDP 14550".into(),
                protocol: "udp".into(),
                endpoint: endpoint.clone(),
                baud_rate: None,
            })
            .expect("open runtime");

        let sender = UdpSocket::bind("127.0.0.1:0").expect("bind sender");
        sender
            .send_to(&[0xFE, 0x09, 0x01, 0x02], &endpoint)
            .expect("send test payload");

        thread::sleep(Duration::from_millis(80));

        let packet_count = runtime.packet_count();
        let last_size = runtime.last_packet_size();

        runtime.close().expect("close runtime");

        assert_eq!(packet_count, 1, "receiver thread should record the packet");
        assert_eq!(last_size, Some(4), "receiver thread should record byte length");
    }

    #[test]
    fn open_emits_packet_events_to_the_runtime_sink() {
        let events = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let runtime = UdpMavlinkRuntime::with_packet_sink({
            let events = std::sync::Arc::clone(&events);
            move |event| {
                events.lock().expect("packet event lock").push(event);
            }
        });
        let probe = UdpSocket::bind("127.0.0.1:0").expect("bind probe socket");
        let endpoint = probe
            .local_addr()
            .expect("probe local addr")
            .to_string();
        drop(probe);

        runtime
            .open(UdpMavlinkConfig {
                label: "UDP 14550".into(),
                protocol: "udp".into(),
                endpoint: endpoint.clone(),
                baud_rate: None,
            })
            .expect("open runtime");

        let sender = UdpSocket::bind("127.0.0.1:0").expect("bind sender");
        sender
            .send_to(&[0xFE, 0x09, 0x01, 0x02], &endpoint)
            .expect("send test payload");

        thread::sleep(Duration::from_millis(80));
        runtime.close().expect("close runtime");

        let captured = events.lock().expect("events lock");
        assert_eq!(captured.len(), 1, "runtime should emit one packet event");
        assert_eq!(
            captured[0],
            UdpMavlinkPacketEvent {
                size: 4,
                payload_hex: "fe090102".into(),
                peer: sender.local_addr().expect("sender addr").to_string(),
            }
        );
    }

    #[test]
    fn serial_open_rejects_non_serial_config() {
        let runtime = SerialMavlinkRuntime::default();

        let error = runtime
            .open(UdpMavlinkConfig {
                label: "UDP 14550".into(),
                protocol: "udp".into(),
                endpoint: "127.0.0.1:14550".into(),
                baud_rate: None,
            })
            .expect_err("serial runtime should reject udp config");

        assert_eq!(error, "serial_mavlink_open only accepts serial transport config");
    }

    #[test]
    fn serial_send_requires_active_session() {
        let runtime = SerialMavlinkRuntime::default();

        let error = runtime
            .send(&[0xfe, 0x00, 0x00, 0x00])
            .expect_err("serial send should fail without active session");

        assert_eq!(error, "serial MAVLink runtime is not active");
    }

    #[test]
    fn tcp_open_rejects_non_tcp_config() {
        let runtime = TcpMavlinkRuntime::default();

        let error = runtime
            .open(UdpMavlinkConfig {
                label: "UDP 14550".into(),
                protocol: "udp".into(),
                endpoint: "127.0.0.1:14550".into(),
                baud_rate: None,
            })
            .expect_err("tcp runtime should reject udp config");

        assert_eq!(error, "tcp_mavlink_open only accepts tcp transport config");
    }

    #[test]
    fn tcp_send_requires_active_session() {
        let runtime = TcpMavlinkRuntime::default();

        let error = runtime
            .send(&[0xfe, 0x00, 0x00, 0x00])
            .expect_err("tcp send should fail without active session");

        assert_eq!(error, "TCP MAVLink runtime is not active");
    }

    #[test]
    fn tcp_open_connects_and_receives_packets() {
        let events = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let runtime = TcpMavlinkRuntime::with_packet_sink({
            let events = std::sync::Arc::clone(&events);
            move |event| {
                events.lock().expect("packet event lock").push(event);
            }
        });
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind tcp listener");
        let endpoint = listener.local_addr().expect("listener addr").to_string();

        let server = thread::spawn({
            let endpoint = endpoint.clone();
            move || {
                let _ = endpoint;
                let (mut stream, _) = listener.accept().expect("accept client");
                stream
                    .write_all(&[0xFE, 0x09, 0x01, 0x02])
                    .expect("write test payload");
                thread::sleep(Duration::from_millis(80));
            }
        });

        runtime
            .open(UdpMavlinkConfig {
                label: "TCP 5760".into(),
                protocol: "tcp".into(),
                endpoint: endpoint.clone(),
                baud_rate: None,
            })
            .expect("open runtime");

        thread::sleep(Duration::from_millis(120));
        runtime.close().expect("close runtime");
        server.join().expect("join server");

        let captured = events.lock().expect("events lock");
        assert_eq!(captured.len(), 1, "runtime should emit one tcp packet event");
        assert_eq!(
            captured[0],
            UdpMavlinkPacketEvent {
                size: 4,
                payload_hex: "fe090102".into(),
                peer: endpoint,
            }
        );
    }

    #[test]
    fn tcp_open_starts_sending_gcs_heartbeats() {
        let runtime = TcpMavlinkRuntime::default();
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind tcp listener");
        let endpoint = listener.local_addr().expect("listener addr").to_string();

        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().expect("accept client");
            stream
                .set_read_timeout(Some(Duration::from_millis(1500)))
                .expect("set read timeout");
            let mut buffer = [0u8; 32];
            let size = std::io::Read::read(&mut stream, &mut buffer).expect("read heartbeat frame");
            (size, buffer)
        });

        runtime
            .open(UdpMavlinkConfig {
                label: "TCP 5760".into(),
                protocol: "tcp".into(),
                endpoint: endpoint.clone(),
                baud_rate: None,
            })
            .expect("open runtime");

        let (size, buffer) = server.join().expect("join server");
        runtime.close().expect("close runtime");

        assert!(size >= 17, "heartbeat frame should be present on the TCP link");
        assert_eq!(buffer[0], 0xfe);
        assert_eq!(buffer[5], 0);
        assert_eq!(buffer[10], 6);
        assert_eq!(buffer[11], 8);
        assert_eq!(buffer[13], 4);
        assert_eq!(buffer[14], 3);
    }
}

#[cfg(test)]
mod reliability_tests {
    use super::*;
    fn heartbeat(system: u8, component: u8, autopilot: u8) -> Vec<u8> {
        let mut bytes = gcs_heartbeat_frame(0);
        bytes[3] = system; bytes[4] = component; bytes[10] = 2; bytes[11] = autopilot;
        let end = bytes.len() - 2;
        let crc = crate::commands::mavlink_x25_checksum(&bytes[1..end], 50);
        bytes[end..].copy_from_slice(&crc.to_le_bytes());
        bytes
    }
    #[test]
    fn udp_target_is_learned_from_valid_autopilot_heartbeat_and_pinned() {
        let runtime = UdpMavlinkRuntime::default();
        runtime.open(UdpMavlinkConfig { label: "test".into(), protocol: "udp".into(), endpoint: "127.0.0.1:0".into(), baud_rate: None }).unwrap();
        let endpoint = runtime.session.lock().unwrap().as_ref().unwrap().socket.local_addr().unwrap();
        let vehicle = UdpSocket::bind("127.0.0.1:0").unwrap();
        let other = UdpSocket::bind("127.0.0.1:0").unwrap();
        other.send_to(&[0xfe, 0, 0, 42, 7, 0, 0, 0], endpoint).unwrap();
        thread::sleep(Duration::from_millis(70));
        let garbage_target = *runtime.last_peer.lock().unwrap();
        vehicle.send_to(&heartbeat(17, 1, 20), endpoint).unwrap();
        thread::sleep(Duration::from_millis(70));
        other.send_to(&heartbeat(42, 7, 20), endpoint).unwrap();
        vehicle.send_to(&heartbeat(17, 100, 8), endpoint).unwrap();
        thread::sleep(Duration::from_millis(70));
        let peer = *runtime.last_peer.lock().unwrap();
        let target = runtime.resolve_target_ids();
        runtime.close().unwrap();
        assert_eq!(garbage_target, None, "noise must not learn a command destination");
        assert_eq!(peer, Some(vehicle.local_addr().unwrap()));
        assert_eq!(target, (17, 1));
    }
    #[test]
    fn tcp_eof_ends_receiver_and_heartbeat_workers() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let runtime = TcpMavlinkRuntime::default();
        runtime.open(UdpMavlinkConfig { label: "test".into(), protocol: "tcp".into(), endpoint: listener.local_addr().unwrap().to_string(), baud_rate: None }).unwrap();
        let (stream, _) = listener.accept().unwrap();
        stream.shutdown(std::net::Shutdown::Both).unwrap();
        thread::sleep(Duration::from_millis(150));
        let ended = runtime.session.lock().unwrap().as_ref().unwrap().worker.is_finished();
        runtime.close().unwrap();
        assert!(ended, "EOF must terminate, not busy-spin forever");
    }
}

#[cfg(test)]
mod udp_fragment_tests {
    use super::*;
    #[test]
    fn reassembles_udp_fragments_only_from_the_same_peer() {
        let runtime = UdpMavlinkRuntime::default();
        runtime.open(UdpMavlinkConfig { label: "test".into(), protocol: "udp".into(), endpoint: "127.0.0.1:0".into(), baud_rate: None }).unwrap();
        let endpoint = runtime.session.lock().unwrap().as_ref().unwrap().socket.local_addr().unwrap();
        let peer = UdpSocket::bind("127.0.0.1:0").unwrap();
        let other = UdpSocket::bind("127.0.0.1:0").unwrap();
        let hex = include_str!("../../tests/fixtures/mavlink-golden.txt").lines().next().unwrap().split_once(' ').unwrap().1;
        let bytes: Vec<u8> = (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i+2],16).unwrap()).collect();
        peer.send_to(&bytes[..8], endpoint).unwrap();
        other.send_to(&bytes[8..], endpoint).unwrap();
        thread::sleep(Duration::from_millis(70));
        let mixed = *runtime.last_target.lock().unwrap();
        peer.send_to(&bytes[8..], endpoint).unwrap();
        thread::sleep(Duration::from_millis(70));
        let assembled = *runtime.last_target.lock().unwrap();
        runtime.close().unwrap();
        assert_eq!(mixed, None);
        assert_eq!(assembled, Some((1,1)));
    }
}
