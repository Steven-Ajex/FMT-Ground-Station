use serde::Serialize;

const MAVLINK_V1_MAGIC: u8 = 0xfe;
const MAVLINK_V2_MAGIC: u8 = 0xfd;
const MAVLINK_V1_HEADER_LENGTH: usize = 6;
const MAVLINK_V2_HEADER_LENGTH: usize = 10;
const MAVLINK_CHECKSUM_LENGTH: usize = 2;
const MAVLINK_V2_SIGNATURE_LENGTH: usize = 13;

const MAVLINK_MSG_ID_HEARTBEAT: u32 = 0;
const MAVLINK_MSG_ID_SYS_STATUS: u32 = 1;
const MAVLINK_MSG_ID_SYSTEM_TIME: u32 = 2;
const MAVLINK_MSG_ID_PARAM_VALUE: u32 = 22;
const MAVLINK_MSG_ID_GPS_RAW_INT: u32 = 24;
const MAVLINK_MSG_ID_ATTITUDE: u32 = 30;
const MAVLINK_MSG_ID_LOCAL_POSITION_NED: u32 = 32;
const MAVLINK_MSG_ID_GLOBAL_POSITION_INT: u32 = 33;
const MAVLINK_MSG_ID_RC_CHANNELS: u32 = 65;
const MAVLINK_MSG_ID_RC_CHANNELS_RAW: u32 = 35;
const MAVLINK_MSG_ID_SERVO_OUTPUT_RAW: u32 = 36;
const MAVLINK_MSG_ID_MISSION_CURRENT: u32 = 42;
const MAVLINK_MSG_ID_MISSION_COUNT: u32 = 44;
const MAVLINK_MSG_ID_MISSION_ITEM_REACHED: u32 = 46;
const MAVLINK_MSG_ID_MISSION_ACK: u32 = 47;
const MAVLINK_MSG_ID_MISSION_REQUEST_INT: u32 = 51;
const MAVLINK_MSG_ID_NAV_CONTROLLER_OUTPUT: u32 = 62;
const MAVLINK_MSG_ID_MISSION_ITEM_INT: u32 = 73;
const MAVLINK_MSG_ID_VFR_HUD: u32 = 74;
const MAVLINK_MSG_ID_COMMAND_ACK: u32 = 77;
const MAVLINK_MSG_ID_RADIO_STATUS: u32 = 109;
const MAVLINK_MSG_ID_TIMESYNC: u32 = 111;
const MAVLINK_MSG_ID_POWER_STATUS: u32 = 125;
const MAVLINK_MSG_ID_SERIAL_CONTROL: u32 = 126;
const MAVLINK_MSG_ID_BATTERY_STATUS: u32 = 147;
const MAVLINK_MSG_ID_AUTOPILOT_VERSION: u32 = 148;
const MAVLINK_MSG_ID_EKF_STATUS_REPORT: u32 = 193;
const MAVLINK_MSG_ID_NAMED_VALUE_FLOAT: u32 = 251;
const MAVLINK_MSG_ID_NAMED_VALUE_INT: u32 = 252;
const MAVLINK_MSG_ID_HOME_POSITION: u32 = 242;
const MAVLINK_MSG_ID_EXTENDED_SYS_STATE: u32 = 245;
const MAVLINK_MSG_ID_STATUSTEXT: u32 = 253;

const RAD_TO_DEG: f32 = 180.0 / std::f32::consts::PI;

#[derive(Debug, Clone)]
pub struct MavlinkFrame {
    pub system_id: u8,
    pub component_id: u8,
    pub message_id: u32,
    pub payload: Vec<u8>,
}

#[derive(Debug, Default)]
pub struct MavlinkFrameBuffer {
    buffer: Vec<u8>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum MavlinkSemanticEvent {
    Heartbeat {
        mode: String,
        arm_state: String,
        mav_type: u8,
    },
    Text {
        severity: String,
        source: String,
        text: String,
    },
    SerialControl {
        device: u8,
        flags: u8,
        text: String,
    },
    SysStatus {
        load_percent: f32,
        voltage: f32,
        current: f32,
        remaining_percent: i8,
    },
    SystemTime {
        boot_time_ms: u32,
        unix_time_valid: bool,
        unix_time_iso: String,
    },
    ParamValue {
        param_id: String,
        value: f32,
        index: u16,
        count: u16,
        param_type: u8,
    },
    GpsRaw {
        fix_label: String,
        satellites: u8,
        lat: f64,
        lon: f64,
        alt: f32,
    },
    GlobalPosition {
        lat: f64,
        lon: f64,
        alt: f32,
        relative_alt: f32,
        ground_speed: f32,
        vertical_speed: f32,
        heading_deg: f32,
    },
    Attitude {
        roll_deg: f32,
        pitch_deg: f32,
        yaw_deg: f32,
    },
    RcChannelsRaw {
        port: u8,
        rssi: u8,
        channels: Vec<u16>,
    },
    ServoOutputRaw {
        port: u8,
        outputs: Vec<u16>,
    },
    LocalPositionNed {
        x: f32,
        y: f32,
        z: f32,
        vx: f32,
        vy: f32,
        vz: f32,
    },
    HomePosition {
        lat: f64,
        lon: f64,
        alt: f32,
    },
    NamedValueFloat {
        time_boot_ms: u32,
        name: String,
        value: f32,
    },
    NamedValueInt {
        time_boot_ms: u32,
        name: String,
        value: i32,
    },
    BatteryStatus {
        voltage: f32,
        current: f32,
        remaining_percent: i8,
        cells_label: String,
    },
    MissionCurrent {
        sequence: u16,
    },
    MissionCount {
        count: u16,
    },
    MissionRequestInt {
        sequence: u16,
    },
    MissionItemInt {
        sequence: u16,
        command: u16,
        frame: u8,
        current: bool,
        autocontinue: bool,
        lat: f64,
        lon: f64,
        alt: f32,
        param1: f32,
        param2: f32,
        param3: f32,
        param4: f32,
    },
    MissionItemReached {
        sequence: u16,
    },
    MissionAck {
        result: u8,
    },
    VfrHud {
        airspeed: f32,
        ground_speed: f32,
        heading_deg: i16,
        throttle_percent: u16,
        alt: f32,
        climb: f32,
    },
    EkfStatus {
        velocity_variance: f32,
        position_horizontal_variance: f32,
        position_vertical_variance: f32,
        compass_variance: f32,
        terrain_altitude_variance: f32,
        airspeed_variance: f32,
        flags: u16,
    },
    NavControllerOutput {
        nav_roll_deg: f32,
        nav_pitch_deg: f32,
        nav_bearing_deg: i16,
        target_bearing_deg: i16,
        waypoint_distance_m: u16,
        altitude_error_m: f32,
        airspeed_error_mps: f32,
        cross_track_error_m: f32,
    },
    CommandAck {
        command: u16,
        result: u8,
    },
    RadioStatus {
        rssi: u8,
        remote_rssi: u8,
        noise: u8,
        remote_noise: u8,
        tx_buffer: u8,
        rx_errors: u16,
        fixed_count: u16,
    },
    Timesync {
        sync_active: bool,
        skew_ms: i64,
    },
    PowerStatus {
        logic_rail_voltage: f32,
        servo_rail_voltage: f32,
        flags: u32,
        flags_label: String,
    },
    AutopilotVersion {
        firmware_label: String,
        board_label: String,
        vendor_id: u16,
        product_id: u16,
        capabilities_hex: String,
        flight_custom_version: String,
    },
    ExtendedSysState {
        vtol_state: String,
        landed_state: String,
    },
}

impl MavlinkFrameBuffer {
    pub fn push_bytes(&mut self, bytes: &[u8]) -> Vec<MavlinkFrame> {
        self.buffer.extend_from_slice(bytes);

        let mut frames = Vec::new();

        loop {
            let Some(start_offset) = self
                .buffer
                .iter()
                .position(|byte| *byte == MAVLINK_V1_MAGIC || *byte == MAVLINK_V2_MAGIC)
            else {
                self.buffer.clear();
                break;
            };

            if start_offset > 0 {
                self.buffer.drain(0..start_offset);
            }

            let Some(frame_length) = frame_length(&self.buffer) else {
                break;
            };

            if self.buffer.len() < frame_length {
                let recovery = (1..self.buffer.len()).find(|&offset| {
                    let candidate = &self.buffer[offset..];
                    matches!(candidate[0], MAVLINK_V1_MAGIC | MAVLINK_V2_MAGIC)
                        && self::frame_length(candidate).is_some_and(|len| candidate.len() >= len && decode_frame(&candidate[..len]).is_some())
                });
                if let Some(offset) = recovery { self.buffer.drain(..offset); continue; }
                break;
            }

            if let Some(frame) = decode_frame(&self.buffer[..frame_length]) {
                self.buffer.drain(..frame_length);
                frames.push(frame);
            } else {
                // A corrupt length/CRC must not consume the next frame.
                self.buffer.drain(..1);
            }
        }

        frames
    }
}

pub fn parse_semantic_event(frame: &MavlinkFrame) -> Option<MavlinkSemanticEvent> {
    match frame.message_id {
        MAVLINK_MSG_ID_HEARTBEAT => parse_heartbeat(&frame.payload),
        MAVLINK_MSG_ID_STATUSTEXT => parse_statustext(&frame.payload),
        MAVLINK_MSG_ID_SERIAL_CONTROL => parse_serial_control(&frame.payload),
        MAVLINK_MSG_ID_SYS_STATUS => parse_sys_status(&frame.payload),
        MAVLINK_MSG_ID_SYSTEM_TIME => parse_system_time(&frame.payload),
        MAVLINK_MSG_ID_PARAM_VALUE => parse_param_value(&frame.payload),
        MAVLINK_MSG_ID_GPS_RAW_INT => parse_gps_raw(&frame.payload),
        MAVLINK_MSG_ID_GLOBAL_POSITION_INT => parse_global_position(&frame.payload),
        MAVLINK_MSG_ID_ATTITUDE => parse_attitude(&frame.payload),
        MAVLINK_MSG_ID_RC_CHANNELS => parse_rc_channels(&frame.payload),
        MAVLINK_MSG_ID_RC_CHANNELS_RAW => parse_rc_channels_raw(&frame.payload),
        MAVLINK_MSG_ID_SERVO_OUTPUT_RAW => parse_servo_output_raw(&frame.payload),
        MAVLINK_MSG_ID_LOCAL_POSITION_NED => parse_local_position_ned(&frame.payload),
        MAVLINK_MSG_ID_HOME_POSITION => parse_home_position(&frame.payload),
        MAVLINK_MSG_ID_BATTERY_STATUS => parse_battery_status(&frame.payload),
        MAVLINK_MSG_ID_MISSION_CURRENT => parse_mission_current(&frame.payload),
        MAVLINK_MSG_ID_MISSION_COUNT => parse_mission_count(&frame.payload),
        MAVLINK_MSG_ID_MISSION_REQUEST_INT => parse_mission_request_int(&frame.payload),
        MAVLINK_MSG_ID_MISSION_ITEM_INT => parse_mission_item_int(&frame.payload),
        MAVLINK_MSG_ID_MISSION_ITEM_REACHED => parse_mission_item_reached(&frame.payload),
        MAVLINK_MSG_ID_MISSION_ACK => parse_mission_ack(&frame.payload),
        MAVLINK_MSG_ID_VFR_HUD => parse_vfr_hud(&frame.payload),
        MAVLINK_MSG_ID_RADIO_STATUS => parse_radio_status(&frame.payload),
        MAVLINK_MSG_ID_TIMESYNC => parse_timesync(&frame.payload),
        MAVLINK_MSG_ID_POWER_STATUS => parse_power_status(&frame.payload),
        MAVLINK_MSG_ID_AUTOPILOT_VERSION => parse_autopilot_version(&frame.payload),
        MAVLINK_MSG_ID_EKF_STATUS_REPORT => parse_ekf_status(&frame.payload),
        MAVLINK_MSG_ID_NAV_CONTROLLER_OUTPUT => parse_nav_controller_output(&frame.payload),
        MAVLINK_MSG_ID_EXTENDED_SYS_STATE => parse_extended_sys_state(&frame.payload),
        MAVLINK_MSG_ID_COMMAND_ACK => parse_command_ack(&frame.payload),
        MAVLINK_MSG_ID_NAMED_VALUE_FLOAT => parse_named_value_float(&frame.payload),
        MAVLINK_MSG_ID_NAMED_VALUE_INT => parse_named_value_int(&frame.payload),
        _ => None,
    }
}

fn frame_length(buffer: &[u8]) -> Option<usize> {
    let magic = *buffer.first()?;
    let payload_length = *buffer.get(1)? as usize;

    match magic {
        MAVLINK_V1_MAGIC => Some(MAVLINK_V1_HEADER_LENGTH + payload_length + MAVLINK_CHECKSUM_LENGTH),
        MAVLINK_V2_MAGIC => {
            if buffer.len() < MAVLINK_V2_HEADER_LENGTH {
                return None;
            }

            let incompat_flags = buffer[2];
            let signature_length = if (incompat_flags & 0x01) != 0 {
                MAVLINK_V2_SIGNATURE_LENGTH
            } else {
                0
            };

            Some(
                MAVLINK_V2_HEADER_LENGTH
                    + payload_length
                    + MAVLINK_CHECKSUM_LENGTH
                    + signature_length,
            )
        }
        _ => None,
    }
}

fn message_metadata(id: u32) -> Option<[usize; 3]> {
    static METADATA: std::sync::OnceLock<std::collections::HashMap<u32, [usize; 3]>> = std::sync::OnceLock::new();
    METADATA.get_or_init(|| serde_json::from_str(include_str!("../../src/protocol/mavlink-metadata.json")).expect("generated MAVLink metadata")).get(&id).copied()
}

fn decode_frame(bytes: &[u8]) -> Option<MavlinkFrame> {
    let v2 = *bytes.first()? == MAVLINK_V2_MAGIC;
    let header = if v2 { 10 } else { 6 };
    if bytes.len() < header + 2 || (v2 && bytes[2] & !1 != 0) { return None; }
    let id = if v2 { u32::from(bytes[7]) | (u32::from(bytes[8]) << 8) | (u32::from(bytes[9]) << 16) } else { u32::from(bytes[5]) };
    let [extra, min_len, max_len] = message_metadata(id)?;
    let len = usize::from(bytes[1]);
    if len == 0 || (!v2 && len != min_len) { return None; }
    let end = header + len;
    let checksum = read_u16_le(bytes, end)?;
    if crate::commands::mavlink_x25_checksum(&bytes[1..end], extra as u8) != checksum { return None; }
    let mut payload = bytes[header..end].to_vec();
    // MAVLink 2 omits trailing zero bytes, including mandatory fields.
    payload.resize(max_len.max(len), 0);
    Some(MavlinkFrame {
        system_id: bytes[if v2 { 5 } else { 3 }],
        component_id: bytes[if v2 { 6 } else { 4 }],
        message_id: id,
        payload,
    })
}

fn read_u16_le(payload: &[u8], offset: usize) -> Option<u16> {
    let bytes = payload.get(offset..offset + 2)?;
    Some(u16::from_le_bytes([bytes[0], bytes[1]]))
}

fn read_i16_le(payload: &[u8], offset: usize) -> Option<i16> {
    let bytes = payload.get(offset..offset + 2)?;
    Some(i16::from_le_bytes([bytes[0], bytes[1]]))
}

fn read_i32_le(payload: &[u8], offset: usize) -> Option<i32> {
    let bytes = payload.get(offset..offset + 4)?;
    Some(i32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]))
}

fn read_u32_le(payload: &[u8], offset: usize) -> Option<u32> {
    let bytes = payload.get(offset..offset + 4)?;
    Some(u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]))
}

fn read_u64_le(payload: &[u8], offset: usize) -> Option<u64> {
    let bytes = payload.get(offset..offset + 8)?;
    Some(u64::from_le_bytes([
        bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
    ]))
}

fn read_i64_le(payload: &[u8], offset: usize) -> Option<i64> {
    let bytes = payload.get(offset..offset + 8)?;
    Some(i64::from_le_bytes([
        bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
    ]))
}

fn read_f32_le(payload: &[u8], offset: usize) -> Option<f32> {
    let bytes = payload.get(offset..offset + 4)?;
    Some(f32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]))
}

fn decode_heartbeat_mode(base_mode: u8, custom_mode: u32) -> String {
    if (base_mode & 0x01) != 0 && custom_mode != 0 {
        let main_mode = ((custom_mode >> 16) & 0xff) as u8;
        let sub_mode = ((custom_mode >> 24) & 0xff) as u8;

        match main_mode {
            1 => return "MANUAL".into(),
            2 => return "ALTCTL".into(),
            3 => return "POSCTL".into(),
            4 => {
                return match sub_mode {
                    2 => "AUTO TAKEOFF".into(),
                    3 => "AUTO LOITER".into(),
                    4 => "AUTO MISSION".into(),
                    5 => "AUTO RTL".into(),
                    6 => "AUTO LAND".into(),
                    _ => "AUTO".into(),
                }
            }
            6 => return "OFFBOARD".into(),
            7 => return "STABILIZED".into(),
            _ => {}
        }
    }

    if (base_mode & 0x04) != 0 {
        return "AUTO".into();
    }

    if (base_mode & 0x08) != 0 {
        return "GUIDED".into();
    }

    if (base_mode & 0x10) != 0 {
        return "STABILIZED".into();
    }

    if (base_mode & 0x40) != 0 {
        return "MANUAL".into();
    }

    if custom_mode != 0 {
        return format!("CUSTOM 0x{custom_mode:08X}");
    }

    "UNKNOWN".into()
}

fn decode_status_text_severity(severity: u8) -> &'static str {
    if severity <= 3 {
        "error"
    } else if severity <= 5 {
        "warn"
    } else {
        "info"
    }
}

fn decode_utf8_text(bytes: &[u8]) -> String {
    let end = bytes.iter().position(|byte| *byte == 0).unwrap_or(bytes.len());
    String::from_utf8_lossy(&bytes[..end]).trim().to_string()
}

/// Variant of `decode_utf8_text` that preserves all interior whitespace,
/// including `\n`. SERIAL_CONTROL carries shell output where newlines are the
/// only reliable logical-line delimiter; stripping them with `.trim()` merges
/// unrelated lines in the frontend transcript.
fn decode_serial_control_text(bytes: &[u8]) -> String {
    let end = bytes.iter().position(|byte| *byte == 0).unwrap_or(bytes.len());
    String::from_utf8_lossy(&bytes[..end]).to_string()
}

fn normalize_angle_deg(angle_deg: f32) -> f32 {
    if angle_deg < 0.0 {
        angle_deg + 360.0
    } else if angle_deg >= 360.0 {
        angle_deg - 360.0
    } else {
        angle_deg
    }
}

fn parse_heartbeat(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 9 {
        return None;
    }

    let custom_mode = read_u32_le(payload, 0)?;
    let mav_type = payload[4];
    let base_mode = payload[6];
    Some(MavlinkSemanticEvent::Heartbeat {
        mode: decode_heartbeat_mode(base_mode, custom_mode),
        arm_state: if (base_mode & 0x80) != 0 {
            "ARMED".into()
        } else {
            "DISARMED".into()
        },
        mav_type,
    })
}

fn parse_statustext(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 2 {
        return None;
    }

    let text = decode_utf8_text(payload.get(1..51).unwrap_or(&[]));
    if text.is_empty() {
        return None;
    }

    Some(MavlinkSemanticEvent::Text {
        severity: decode_status_text_severity(payload[0]).into(),
        source: "mavlink".into(),
        text,
    })
}

fn parse_serial_control(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 79 {
        return None;
    }

    let count = usize::from(payload[8]).min(70);
    let text = decode_serial_control_text(payload.get(9..9 + count).unwrap_or(&[]));
    if text.is_empty() {
        return None;
    }

    Some(MavlinkSemanticEvent::SerialControl {
        device: payload[6],
        flags: payload[7],
        text,
    })
}

fn parse_sys_status(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 31 {
        return None;
    }

    let load_percent = f32::from(read_u16_le(payload, 12)?) / 10.0;
    let voltage = f32::from(read_u16_le(payload, 14)?) / 1000.0;
    let current_raw = read_i16_le(payload, 16)?;
    let remaining_raw = payload[30] as i8;

    Some(MavlinkSemanticEvent::SysStatus {
        load_percent,
        voltage,
        current: if current_raw < 0 {
            0.0
        } else {
            f32::from(current_raw) / 100.0
        },
        remaining_percent: remaining_raw,
    })
}

fn format_unix_time_iso(unix_usec: u64) -> String {
    if unix_usec == 0 {
        return "UTC unavailable".into();
    }

    let unix_seconds = unix_usec / 1_000_000;
    format!("unix {unix_seconds}")
}

fn parse_system_time(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 12 {
        return None;
    }

    let unix_time = read_u64_le(payload, 0)?;
    let boot_time_ms = read_u32_le(payload, 8)?;

    Some(MavlinkSemanticEvent::SystemTime {
        boot_time_ms,
        unix_time_valid: unix_time > 0,
        unix_time_iso: format_unix_time_iso(unix_time),
    })
}

fn parse_param_value(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 25 {
        return None;
    }

    let param_id = decode_utf8_text(payload.get(8..24).unwrap_or(&[]));
    if param_id.is_empty() {
        return None;
    }

    Some(MavlinkSemanticEvent::ParamValue {
        param_id,
        value: read_f32_le(payload, 0)?,
        count: read_u16_le(payload, 4)?,
        index: read_u16_le(payload, 6)?,
        param_type: payload[24],
    })
}

fn decode_gps_fix_label(fix_type: u8) -> String {
    match fix_type {
        6..=u8::MAX => "RTK FIX".into(),
        5 => "RTK FLOAT".into(),
        4 => "DGPS".into(),
        3 => "3D FIX".into(),
        2 => "2D FIX".into(),
        1 => "NO FIX".into(),
        _ => "GPS OFF".into(),
    }
}

fn parse_gps_raw(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 30 {
        return None;
    }

    Some(MavlinkSemanticEvent::GpsRaw {
        fix_label: decode_gps_fix_label(payload[28]),
        satellites: payload[29],
        lat: f64::from(read_i32_le(payload, 8)?) / 1e7,
        lon: f64::from(read_i32_le(payload, 12)?) / 1e7,
        alt: read_i32_le(payload, 16)? as f32 / 1000.0,
    })
}

fn parse_global_position(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 28 {
        return None;
    }

    let vx = f32::from(read_i16_le(payload, 20)?) / 100.0;
    let vy = f32::from(read_i16_le(payload, 22)?) / 100.0;
    let vz = f32::from(read_i16_le(payload, 24)?) / 100.0;
    let heading_raw = read_u16_le(payload, 26)?;

    Some(MavlinkSemanticEvent::GlobalPosition {
        lat: f64::from(read_i32_le(payload, 4)?) / 1e7,
        lon: f64::from(read_i32_le(payload, 8)?) / 1e7,
        alt: read_i32_le(payload, 12)? as f32 / 1000.0,
        relative_alt: read_i32_le(payload, 16)? as f32 / 1000.0,
        ground_speed: (vx.powi(2) + vy.powi(2)).sqrt(),
        vertical_speed: -vz,
        heading_deg: if heading_raw == u16::MAX {
            0.0
        } else {
            f32::from(heading_raw) / 100.0
        },
    })
}

fn parse_attitude(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 16 {
        return None;
    }

    Some(MavlinkSemanticEvent::Attitude {
        roll_deg: read_f32_le(payload, 4)? * RAD_TO_DEG,
        pitch_deg: read_f32_le(payload, 8)? * RAD_TO_DEG,
        yaw_deg: normalize_angle_deg(read_f32_le(payload, 12)? * RAD_TO_DEG),
    })
}

fn parse_rc_channels(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 42 {
        return None;
    }

    let channel_count = usize::from(*payload.get(40)?).min(16);
    let channels = (0..channel_count)
        .map(|index| read_u16_le(payload, 4 + index * 2))
        .collect::<Option<Vec<_>>>()?;

    Some(MavlinkSemanticEvent::RcChannelsRaw {
        port: 0,
        rssi: *payload.get(41)?,
        channels,
    })
}

fn parse_rc_channels_raw(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 22 {
        return None;
    }

    let mut channels = Vec::with_capacity(8);
    for index in 0..8 {
        channels.push(read_u16_le(payload, 4 + index * 2)?);
    }

    Some(MavlinkSemanticEvent::RcChannelsRaw {
        port: payload[20],
        rssi: payload[21],
        channels,
    })
}

fn parse_servo_output_raw(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 21 {
        return None;
    }

    let mut outputs = Vec::with_capacity(8);
    for index in 0..8 {
        outputs.push(read_u16_le(payload, 4 + index * 2)?);
    }

    Some(MavlinkSemanticEvent::ServoOutputRaw {
        port: payload[20],
        outputs,
    })
}

fn parse_local_position_ned(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 28 {
        return None;
    }

    Some(MavlinkSemanticEvent::LocalPositionNed {
        x: read_f32_le(payload, 4)?,
        y: read_f32_le(payload, 8)?,
        z: read_f32_le(payload, 12)?,
        vx: read_f32_le(payload, 16)?,
        vy: read_f32_le(payload, 20)?,
        vz: read_f32_le(payload, 24)?,
    })
}

fn parse_home_position(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 12 {
        return None;
    }

    Some(MavlinkSemanticEvent::HomePosition {
        lat: f64::from(read_i32_le(payload, 0)?) / 1e7,
        lon: f64::from(read_i32_le(payload, 4)?) / 1e7,
        alt: read_i32_le(payload, 8)? as f32 / 1000.0,
    })
}

fn parse_battery_status(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 36 {
        return None;
    }

    let mut cell_voltages = Vec::new();
    for offset in (10..30).step_by(2) {
        let cell_voltage = read_u16_le(payload, offset)?;
        if cell_voltage != u16::MAX && cell_voltage > 0 {
            cell_voltages.push(cell_voltage);
        }
    }

    let voltage = cell_voltages.iter().map(|&v| u32::from(v)).sum::<u32>() as f32 / 1000.0;
    let current_raw = read_i16_le(payload, 30)?;
    let remaining_raw = payload[35] as i8;

    Some(MavlinkSemanticEvent::BatteryStatus {
        voltage,
        current: if current_raw < 0 {
            0.0
        } else {
            f32::from(current_raw) / 100.0
        },
        remaining_percent: remaining_raw,
        cells_label: format!("{}S telemetry", cell_voltages.len()),
    })
}

fn parse_mission_current(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 2 {
        return None;
    }

    Some(MavlinkSemanticEvent::MissionCurrent {
        sequence: read_u16_le(payload, 0)?,
    })
}

fn parse_mission_count(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 2 {
        return None;
    }

    Some(MavlinkSemanticEvent::MissionCount {
        count: read_u16_le(payload, 0)?,
    })
}

fn parse_mission_request_int(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 4 {
        return None;
    }

    Some(MavlinkSemanticEvent::MissionRequestInt {
        sequence: read_u16_le(payload, 0)?,
    })
}

fn parse_mission_item_int(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 37 {
        return None;
    }

    Some(MavlinkSemanticEvent::MissionItemInt {
        sequence: read_u16_le(payload, 28)?,
        command: read_u16_le(payload, 30)?,
        frame: payload[34],
        current: payload[35] == 1,
        autocontinue: payload[36] == 1,
        lat: f64::from(read_i32_le(payload, 16)?) / 1e7,
        lon: f64::from(read_i32_le(payload, 20)?) / 1e7,
        alt: read_f32_le(payload, 24)?,
        param1: read_f32_le(payload, 0)?,
        param2: read_f32_le(payload, 4)?,
        param3: read_f32_le(payload, 8)?,
        param4: read_f32_le(payload, 12)?,
    })
}

fn parse_mission_item_reached(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 2 {
        return None;
    }

    Some(MavlinkSemanticEvent::MissionItemReached {
        sequence: read_u16_le(payload, 0)?,
    })
}

fn parse_mission_ack(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 3 {
        return None;
    }

    Some(MavlinkSemanticEvent::MissionAck {
        result: payload[2],
    })
}

fn parse_vfr_hud(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 20 {
        return None;
    }

    Some(MavlinkSemanticEvent::VfrHud {
        airspeed: read_f32_le(payload, 0)?,
        ground_speed: read_f32_le(payload, 4)?,
        heading_deg: read_i16_le(payload, 16)?,
        throttle_percent: read_u16_le(payload, 18)?,
        alt: read_f32_le(payload, 8)?,
        climb: read_f32_le(payload, 12)?,
    })
}

fn parse_ekf_status(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 26 {
        return None;
    }

    Some(MavlinkSemanticEvent::EkfStatus {
        velocity_variance: read_f32_le(payload, 0)?,
        position_horizontal_variance: read_f32_le(payload, 4)?,
        position_vertical_variance: read_f32_le(payload, 8)?,
        compass_variance: read_f32_le(payload, 12)?,
        terrain_altitude_variance: read_f32_le(payload, 16)?,
        flags: read_u16_le(payload, 20)?,
        airspeed_variance: read_f32_le(payload, 22)?,
    })
}

fn parse_nav_controller_output(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 26 {
        return None;
    }

    Some(MavlinkSemanticEvent::NavControllerOutput {
        nav_roll_deg: read_f32_le(payload, 0)?,
        nav_pitch_deg: read_f32_le(payload, 4)?,
        nav_bearing_deg: read_i16_le(payload, 20)?,
        target_bearing_deg: read_i16_le(payload, 22)?,
        waypoint_distance_m: read_u16_le(payload, 24)?,
        altitude_error_m: read_f32_le(payload, 8)?,
        airspeed_error_mps: read_f32_le(payload, 12)?,
        cross_track_error_m: read_f32_le(payload, 16)?,
    })
}

fn parse_command_ack(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 3 {
        return None;
    }

    Some(MavlinkSemanticEvent::CommandAck {
        command: read_u16_le(payload, 0)?,
        result: payload[2],
    })
}

/// NAMED_VALUE_INT wire layout (18 bytes):
///   u32 time_boot_ms @ 0, i32 value @ 4, char[10] name @ 8 (null padded).
fn parse_named_value_int(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 18 {
        return None;
    }

    Some(MavlinkSemanticEvent::NamedValueInt {
        time_boot_ms: read_u32_le(payload, 0)?,
        value: read_i32_le(payload, 4)?,
        name: read_null_padded_ascii(&payload[8..18]),
    })
}

/// NAMED_VALUE_FLOAT wire layout (18 bytes):
///   u32 time_boot_ms @ 0, f32 value @ 4, char[10] name @ 8 (null padded).
fn parse_named_value_float(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 18 {
        return None;
    }

    Some(MavlinkSemanticEvent::NamedValueFloat {
        time_boot_ms: read_u32_le(payload, 0)?,
        value: read_f32_le(payload, 4)?,
        name: read_null_padded_ascii(&payload[8..18]),
    })
}

fn read_null_padded_ascii(bytes: &[u8]) -> String {
    let end = bytes.iter().position(|&b| b == 0).unwrap_or(bytes.len());
    String::from_utf8_lossy(&bytes[..end]).trim_end().to_string()
}

fn format_semver(version: u32) -> String {
    let major = ((version >> 24) & 0xff) as u8;
    let minor = ((version >> 16) & 0xff) as u8;
    let patch = ((version >> 8) & 0xff) as u8;

    if major == 0 && minor == 0 && patch == 0 {
        format!("0x{version:08X}")
    } else {
        format!("{major}.{minor}.{patch}")
    }
}

fn parse_radio_status(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 9 {
        return None;
    }

    Some(MavlinkSemanticEvent::RadioStatus {
        rx_errors: read_u16_le(payload, 0)?,
        fixed_count: read_u16_le(payload, 2)?,
        rssi: payload[4],
        remote_rssi: payload[5],
        tx_buffer: payload[6],
        noise: payload[7],
        remote_noise: payload[8],
    })
}

fn decode_power_flags(flags: u32) -> String {
    let mut labels = Vec::new();

    if (flags & 0x01) != 0 {
        labels.push("brick-valid");
    }
    if (flags & 0x02) != 0 {
        labels.push("servo-valid");
    }
    if (flags & 0x04) != 0 {
        labels.push("usb-connected");
    }
    if (flags & 0x08) != 0 {
        labels.push("periph-overcurrent");
    }
    if (flags & 0x10) != 0 {
        labels.push("hipower-overcurrent");
    }
    if (flags & 0x20) != 0 {
        labels.push("state-changed");
    }

    if labels.is_empty() {
        "no power flags".into()
    } else {
        labels.join(", ")
    }
}

fn parse_timesync(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 16 {
        return None;
    }

    let tc1 = read_i64_le(payload, 0)?;
    let ts1 = read_i64_le(payload, 8)?;
    let sync_active = tc1 > 0 && ts1 > 0;
    let skew_ms = if sync_active {
        (tc1 - ts1) / 1_000_000
    } else {
        0
    };

    Some(MavlinkSemanticEvent::Timesync {
        sync_active,
        skew_ms,
    })
}

fn parse_power_status(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 6 {
        return None;
    }

    let flags = u32::from(read_u16_le(payload, 4)?);

    Some(MavlinkSemanticEvent::PowerStatus {
        logic_rail_voltage: f32::from(read_u16_le(payload, 0)?) / 1000.0,
        servo_rail_voltage: f32::from(read_u16_le(payload, 2)?) / 1000.0,
        flags,
        flags_label: decode_power_flags(flags),
    })
}

fn parse_autopilot_version(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 44 {
        return None;
    }

    let capabilities = read_u64_le(payload, 0)?;
    let flight_sw_version = u32::from_le_bytes([
        *payload.get(16)?,
        *payload.get(17)?,
        *payload.get(18)?,
        *payload.get(19)?,
    ]);
    let board_version = u32::from_le_bytes([
        *payload.get(28)?,
        *payload.get(29)?,
        *payload.get(30)?,
        *payload.get(31)?,
    ]);
    let vendor_id = read_u16_le(payload, 32)?;
    let product_id = read_u16_le(payload, 34)?;

    // MAVLink v2 wire layout places flight_custom_version[8] at offset 36 (after
    // capabilities/uid/4 u32 version fields/2 u16 id fields). Firmware populates
    // these 8 bytes with an ASCII build tag (e.g. "FMT-2026") per Wave 2 S8.
    // See FMT-Ground-Station/docs/protocol-contract.md AUTOPILOT_VERSION section.
    let flight_custom_version = payload
        .get(36..44)
        .map(read_null_padded_ascii)
        .unwrap_or_default();

    Some(MavlinkSemanticEvent::AutopilotVersion {
        firmware_label: format!("FW {}", format_semver(flight_sw_version)),
        board_label: format!("board 0x{board_version:08X} / {vendor_id:04X}:{product_id:04X}"),
        vendor_id,
        product_id,
        capabilities_hex: format!("0x{capabilities:016X}"),
        flight_custom_version,
    })
}

fn decode_vtol_state(value: u8) -> &'static str {
    match value {
        1 => "Transition Forward",
        2 => "Transition Backward",
        3 => "Multicopter",
        4 => "Fixwing",
        _ => "Unknown",
    }
}

fn decode_landed_state(value: u8) -> &'static str {
    match value {
        1 => "ON_GROUND",
        2 => "IN_AIR",
        3 => "TAKEOFF",
        4 => "LANDING",
        _ => "UNKNOWN",
    }
}

fn parse_extended_sys_state(payload: &[u8]) -> Option<MavlinkSemanticEvent> {
    if payload.len() < 2 {
        return None;
    }

    Some(MavlinkSemanticEvent::ExtendedSysState {
        vtol_state: decode_vtol_state(payload[0]).into(),
        landed_state: decode_landed_state(payload[1]).into(),
    })
}

#[cfg(test)]
mod tests {
    use super::{parse_autopilot_version, parse_named_value_int, MavlinkSemanticEvent};

    #[test]
    fn parses_named_value_int_frt_key_with_trailing_nulls() {
        // Emulates the firmware's rotating frt.* emission (see
        // FMT-Firmware/src/task/comm/task_comm.c::mavlink_msg_named_value_int_pack_func).
        // Wire layout: u32 time_boot_ms @ 0, i32 value @ 4, char[10] name @ 8.
        let mut payload = [0u8; 18];
        payload[0..4].copy_from_slice(&1_234_567u32.to_le_bytes());
        payload[4..8].copy_from_slice(&42i32.to_le_bytes());
        let name = b"frt.up_s\0\0"; // 10 bytes, null-padded
        payload[8..18].copy_from_slice(name);

        let event = parse_named_value_int(&payload).expect("named value int event");

        match event {
            MavlinkSemanticEvent::NamedValueInt {
                time_boot_ms,
                value,
                name,
            } => {
                assert_eq!(time_boot_ms, 1_234_567);
                assert_eq!(value, 42);
                assert_eq!(name, "frt.up_s");
            }
            _ => panic!("unexpected semantic event"),
        }
    }

    #[test]
    fn parses_autopilot_version_capabilities_hex() {
        let mut payload = [0u8; 44];
        payload[0..8].copy_from_slice(&0x0000_0000_0000_2024u64.to_le_bytes());
        payload[16..20].copy_from_slice(&0x010A0000u32.to_le_bytes());
        payload[28..32].copy_from_slice(&0x12345678u32.to_le_bytes());
        payload[32..34].copy_from_slice(&0xABCDu16.to_le_bytes());
        payload[34..36].copy_from_slice(&0x0123u16.to_le_bytes());
        // MAVLink v2 wire offset 36..44 is flight_custom_version[8].
        payload[36..44].copy_from_slice(b"FMT-2026");

        let event = parse_autopilot_version(&payload).expect("autopilot version event");

        match event {
            MavlinkSemanticEvent::AutopilotVersion {
                firmware_label,
                board_label,
                vendor_id,
                product_id,
                capabilities_hex,
                flight_custom_version,
            } => {
                assert_eq!(firmware_label, "FW 1.10.0");
                assert_eq!(board_label, "board 0x12345678 / ABCD:0123");
                assert_eq!(vendor_id, 0xABCD);
                assert_eq!(product_id, 0x0123);
                assert_eq!(capabilities_hex, "0x0000000000002024");
                assert_eq!(flight_custom_version, "FMT-2026");
            }
            _ => panic!("unexpected semantic event"),
        }
    }
}

#[cfg(test)]
mod wire_tests {
    use super::*;
    fn fixtures() -> Vec<(String, Vec<u8>)> {
        include_str!("../../tests/fixtures/mavlink-golden.txt").lines().map(|line| {
            let (name, hex) = line.split_once(' ').unwrap();
            (name.to_owned(), (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i+2], 16).unwrap()).collect())
        }).collect()
    }
    #[test]
    fn golden_wire_fields_and_v2_truncation() {
        for (name, bytes) in fixtures() {
            let frames = MavlinkFrameBuffer::default().push_bytes(&bytes);
            assert_eq!(frames.len(), 1, "{name}");
            let value = serde_json::to_value(parse_semantic_event(&frames[0]).expect(&name)).unwrap();
            let expected = match name.split("-v").next().unwrap() {
                "sys_status" => serde_json::json!({"remainingPercent":73}),
                "sys_status_unknown" => serde_json::json!({"remainingPercent":-1}),
                "battery_status" => serde_json::json!({"remainingPercent":73, "cellsLabel":"6S telemetry"}),
                "vfr_hud" => serde_json::json!({"alt":123.5,"climb":-2.5,"headingDeg":270,"throttlePercent":42}),
                "nav_controller_output" => serde_json::json!({"navBearingDeg":90,"targetBearingDeg":120,"waypointDistanceM":345,"altitudeErrorM":6.5}),
                "power_status" => serde_json::json!({"logicRailVoltage":5.0,"servoRailVoltage":6.0,"flags":3}),
                "autopilot_version" => serde_json::json!({"firmwareLabel":"FW 1.10.0","vendorId":43981,"productId":291}),
                "mission_ack" => serde_json::json!({"result":0}),
                _ => serde_json::json!({"mavType":2}),
            };
            for (key, expected) in expected.as_object().unwrap() { assert_eq!(&value[key], expected, "{name} {key}"); }
        }
    }
    #[test]
    fn rejects_corruption_and_recovers_at_every_chunk_boundary() {
        for (_, bytes) in fixtures() {
            for split in 0..bytes.len() {
                let mut decoder = MavlinkFrameBuffer::default();
                assert!(decoder.push_bytes(&bytes[..split]).is_empty());
                assert_eq!(decoder.push_bytes(&bytes[split..]).len(), 1);
            }
            for position in 1..bytes.len() {
                let mut corrupt = bytes.clone(); corrupt[position] ^= 1;
                let mut decoder = MavlinkFrameBuffer::default();
                assert!(decoder.push_bytes(&corrupt).is_empty(), "corrupt byte {position}");
                assert_eq!(decoder.push_bytes(&bytes).len(), 1, "recovery byte {position}");
            }
        }
    }
}
