use serde::Deserialize;
use tauri::State;

use crate::telemetry::{SerialMavlinkRuntime, TcpMavlinkRuntime, UdpMavlinkRuntime};

/// MAV_CMD ids used for COMMAND_LONG quick actions and calibration.
///
/// Note: FMT-Firmware implements the Hold quick action via
/// MAV_CMD_DO_REPOSITION (192), which its `mavgcs.c` maps to FMS_Cmd_Pause.
/// It is intentionally NOT MAV_CMD_DO_PAUSE_CONTINUE (193) — the firmware
/// does not handle that command.
const MAV_CMD_NAV_LAND: u16 = 21;
const MAV_CMD_NAV_TAKEOFF: u16 = 22;
const MAV_CMD_DO_REPOSITION: u16 = 192;
const MAV_CMD_PREFLIGHT_CALIBRATION: u16 = 241;
const MAV_CMD_COMPONENT_ARM_DISARM: u16 = 400;
const MAV_CMD_DO_VTOL_TRANSITION: u16 = 3000;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VehicleActionRequest {
    pub action: String,
    pub label: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepositionRequest {
    pub lat: f64,
    pub lon: f64,
    pub alt: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConsoleCommandRequest {
    pub command: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParameterSetRequest {
    pub name: String,
    pub value: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParameterReadRequest {
    pub name: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalibrationCommandRequest {
    pub workflow: String,
    pub label: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MissionCountRequest {
    pub count: u16,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MissionRequestIntRequest {
    pub sequence: u16,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MissionItemIntRequest {
    pub sequence: u16,
    pub r#type: String,
    pub lat: f64,
    pub lon: f64,
    pub alt: f64,
    pub action: String,
    pub acceptance_radius: f64,
    pub current: bool,
    pub autocontinue: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MissionAckRequest {
    pub result: u8,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManualControlRequest {
    pub pitch: f32,
    pub roll: f32,
    pub throttle: f32,
    pub yaw: f32,
    #[serde(default)]
    pub buttons: Option<u16>,
}

#[tauri::command]
pub fn debug_log(message: String) -> Result<(), String> {
    eprintln!("[frontend] {message}");
    Ok(())
}

#[tauri::command]
pub fn request_autopilot_capabilities_send(
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    send_targeted_frame_via_transport(&udp_runtime, &tcp_runtime, &serial_runtime, |target_system, target_component, sequence| {
        encode_command_long_frame(
            sequence,
            target_system,
            target_component,
            520,
            0,
            [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        )
    })
}

#[tauri::command]
pub fn vehicle_action_send(
    request: VehicleActionRequest,
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    eprintln!(
        "[tauri] vehicle_action_send action={} label={}",
        request.action, request.label
    );
    send_vehicle_action_via_transport(&udp_runtime, &tcp_runtime, &serial_runtime, request)
}

#[tauri::command]
pub fn console_command_send(
    request: ConsoleCommandRequest,
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    send_console_command_via_transport(&udp_runtime, &tcp_runtime, &serial_runtime, request)
}

#[tauri::command]
pub fn console_interrupt_send(
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    send_console_interrupt_via_transport(&udp_runtime, &tcp_runtime, &serial_runtime)
}

#[tauri::command]
pub fn parameter_set_send(
    request: ParameterSetRequest,
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    send_parameter_set_via_transport(&udp_runtime, &tcp_runtime, &serial_runtime, request)
}

#[tauri::command]
pub fn parameter_request_read_send(
    name: String,
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    send_parameter_request_read_via_transport(&udp_runtime, &tcp_runtime, &serial_runtime, ParameterReadRequest {
        name,
    })
}

#[tauri::command]
pub fn parameter_request_list_send(
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    send_parameter_request_list_via_transport(&udp_runtime, &tcp_runtime, &serial_runtime)
}

#[tauri::command]
pub fn parameter_restore_default_send(
    name: String,
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    let normalized_name = name.trim();
    if normalized_name.is_empty() {
        return Err("parameter name must not be empty".into());
    }

    let command = format!("param restore {}", normalized_name.replace('.', " "));
    send_console_command_via_transport(
        &udp_runtime,
        &tcp_runtime,
        &serial_runtime,
        ConsoleCommandRequest { command },
    )
}

#[tauri::command]
pub fn parameter_restore_all_defaults_send(
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    send_console_command_via_transport(
        &udp_runtime,
        &tcp_runtime,
        &serial_runtime,
        ConsoleCommandRequest {
            command: "param restore -a".into(),
        },
    )
}

#[tauri::command]
pub fn calibration_command_send(
    request: CalibrationCommandRequest,
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    send_calibration_command_via_transport(&udp_runtime, &tcp_runtime, &serial_runtime, request)
}

#[tauri::command]
pub fn mission_request_list_send(
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    send_mission_request_list_via_transport(&udp_runtime, &tcp_runtime, &serial_runtime)
}

#[tauri::command]
pub fn mission_count_send(
    request: MissionCountRequest,
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    send_mission_count_via_transport(&udp_runtime, &tcp_runtime, &serial_runtime, request)
}

#[tauri::command]
pub fn mission_request_int_send(
    request: MissionRequestIntRequest,
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    send_mission_request_int_via_transport(&udp_runtime, &tcp_runtime, &serial_runtime, request)
}

#[tauri::command]
pub fn mission_item_int_send(
    request: MissionItemIntRequest,
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    send_mission_item_int_via_transport(&udp_runtime, &tcp_runtime, &serial_runtime, request)
}

#[tauri::command]
pub fn mission_ack_send(
    request: MissionAckRequest,
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    send_mission_ack_via_transport(&udp_runtime, &tcp_runtime, &serial_runtime, request)
}

#[tauri::command]
pub fn reposition_send(
    request: RepositionRequest,
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    if !request.lat.is_finite() || !request.lon.is_finite() || !request.alt.is_finite() {
        return Err("reposition target must be a finite coordinate".into());
    }

    send_targeted_frame_via_transport(
        &udp_runtime,
        &tcp_runtime,
        &serial_runtime,
        |target_system, target_component, sequence| {
            encode_reposition_command_int_frame(
                sequence,
                target_system,
                target_component,
                request.lat,
                request.lon,
                request.alt as f32,
            )
        },
    )
    .inspect(|_| {
        eprintln!(
            "[tauri] reposition_send delivered lat={} lon={} alt={}",
            request.lat, request.lon, request.alt
        );
    })
}

#[tauri::command]
pub fn manual_control_send(
    request: ManualControlRequest,
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<(), String> {
    send_manual_control_via_transport(&udp_runtime, &tcp_runtime, &serial_runtime, request)
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FtpListRequest {
    pub path: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FtpDownloadRequest {
    pub path: String,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FtpDownloadResult {
    pub saved_path: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FtpDownloadProgress {
    pub path: String,
    pub received_bytes: u64,
    pub total_bytes: u64,
}

#[tauri::command]
pub fn ftp_list_directory(
    request: FtpListRequest,
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<Vec<crate::ftp::FtpEntry>, String> {
    let _op_guard = crate::ftp::acquire_op_lock()?;
    let inbox = crate::ftp::register_inbox()?;

    let send = |payload: &[u8; crate::ftp::FTP_PAYLOAD_LEN]| {
        send_targeted_frame_via_transport(
            &udp_runtime,
            &tcp_runtime,
            &serial_runtime,
            |target_system, target_component, sequence| {
                encode_file_transfer_protocol_frame(sequence, target_system, target_component, payload)
            },
        )
    };

    crate::ftp::list_directory(&send, &inbox.receiver, &request.path)
}

#[tauri::command]
pub fn ftp_download_file(
    app: tauri::AppHandle,
    request: FtpDownloadRequest,
    udp_runtime: State<'_, UdpMavlinkRuntime>,
    tcp_runtime: State<'_, TcpMavlinkRuntime>,
    serial_runtime: State<'_, SerialMavlinkRuntime>,
) -> Result<FtpDownloadResult, String> {
    use tauri::Emitter;

    let _op_guard = crate::ftp::acquire_op_lock()?;
    let inbox = crate::ftp::register_inbox()?;

    let send = |payload: &[u8; crate::ftp::FTP_PAYLOAD_LEN]| {
        send_targeted_frame_via_transport(
            &udp_runtime,
            &tcp_runtime,
            &serial_runtime,
            |target_system, target_component, sequence| {
                encode_file_transfer_protocol_frame(sequence, target_system, target_component, payload)
            },
        )
    };

    let progress_path = request.path.clone();
    let content = crate::ftp::download_file(&send, &inbox.receiver, &request.path, |received, total| {
        let _ = app.emit(
            crate::TAURI_FTP_DOWNLOAD_PROGRESS_EVENT,
            FtpDownloadProgress {
                path: progress_path.clone(),
                received_bytes: received,
                total_bytes: total,
            },
        );
    })?;

    let saved_path = save_downloaded_log(&request.path, &content)?;

    Ok(FtpDownloadResult {
        saved_path,
        size_bytes: content.len() as u64,
    })
}

/// Persist a downloaded log under <Downloads>/fmt-logs/, avoiding collisions.
fn save_downloaded_log(remote_path: &str, content: &[u8]) -> Result<String, String> {
    let file_name = remote_path
        .rsplit('/')
        .find(|segment| !segment.is_empty())
        .unwrap_or("download.bin");

    let base_dir = dirs::download_dir()
        .or_else(dirs::home_dir)
        .ok_or_else(|| "could not resolve a download directory".to_string())?
        .join("fmt-logs");

    std::fs::create_dir_all(&base_dir)
        .map_err(|error| format!("failed to create {}: {error}", base_dir.display()))?;

    let mut candidate = base_dir.join(file_name);
    let mut attempt = 1u32;
    while candidate.exists() {
        let (stem, extension) = match file_name.rsplit_once('.') {
            Some((stem, extension)) if !stem.is_empty() => (stem, format!(".{extension}")),
            _ => (file_name, String::new()),
        };
        candidate = base_dir.join(format!("{stem}-{attempt}{extension}"));
        attempt += 1;
    }

    std::fs::write(&candidate, content)
        .map_err(|error| format!("failed to write {}: {error}", candidate.display()))?;

    Ok(candidate.display().to_string())
}

fn encode_file_transfer_protocol_frame(
    sequence: u8,
    target_system: u8,
    target_component: u8,
    ftp_payload: &[u8; crate::ftp::FTP_PAYLOAD_LEN],
) -> Vec<u8> {
    const MAVLINK_MSG_ID_FILE_TRANSFER_PROTOCOL: u8 = 110;
    const MAVLINK_FILE_TRANSFER_PROTOCOL_CRC_EXTRA: u8 = 84;

    let mut payload = Vec::with_capacity(crate::ftp::FTP_MESSAGE_LEN);
    payload.push(0); // target_network
    payload.push(target_system);
    payload.push(target_component);
    payload.extend_from_slice(ftp_payload);

    encode_mavlink_v1_frame(
        sequence,
        MAVLINK_MSG_ID_FILE_TRANSFER_PROTOCOL,
        MAVLINK_FILE_TRANSFER_PROTOCOL_CRC_EXTRA,
        payload,
    )
}

fn send_targeted_frame_via_transport<F>(
    udp_runtime: &UdpMavlinkRuntime,
    tcp_runtime: &TcpMavlinkRuntime,
    serial_runtime: &SerialMavlinkRuntime,
    build_frame: F,
) -> Result<(), String>
where
    F: Fn(u8, u8, u8) -> Vec<u8>,
{
    let (udp_target_system, udp_target_component) = udp_runtime.resolve_target_ids();
    let udp_sequence = udp_runtime.next_tx_sequence();
    let udp_frame = build_frame(udp_target_system, udp_target_component, udp_sequence);

    match udp_runtime.send_to_last_peer(&udp_frame) {
        Ok(_) => {
            eprintln!("[tauri] command route udp");
            Ok(())
        }
        Err(udp_error) => {
            let (tcp_target_system, tcp_target_component) = tcp_runtime.resolve_target_ids();
            let tcp_sequence = tcp_runtime.next_tx_sequence();
            let tcp_frame = build_frame(tcp_target_system, tcp_target_component, tcp_sequence);

            match tcp_runtime.send(&tcp_frame) {
                Ok(_) => {
                    eprintln!("[tauri] command route tcp");
                    Ok(())
                }
                Err(tcp_error) => {
            let (serial_target_system, serial_target_component) = serial_runtime.resolve_target_ids();
            let serial_sequence = serial_runtime.next_tx_sequence();
            let serial_frame =
                build_frame(serial_target_system, serial_target_component, serial_sequence);

            serial_runtime.send(&serial_frame).map(|_| {
                eprintln!("[tauri] command route serial");
            }).map_err(|serial_error| {
                format!(
                    "no active MAVLink transport available: udp={udp_error}; tcp={tcp_error}; serial={serial_error}"
                )
            })
                }
            }
        }
    }
}

fn send_untargeted_frame_via_transport<F>(
    udp_runtime: &UdpMavlinkRuntime,
    tcp_runtime: &TcpMavlinkRuntime,
    serial_runtime: &SerialMavlinkRuntime,
    build_frame: F,
) -> Result<(), String>
where
    F: Fn(u8) -> Vec<u8>,
{
    let udp_sequence = udp_runtime.next_tx_sequence();
    let udp_frame = build_frame(udp_sequence);

    match udp_runtime.send_to_last_peer(&udp_frame) {
        Ok(_) => {
            eprintln!("[tauri] command route udp");
            Ok(())
        }
        Err(udp_error) => {
            let tcp_sequence = tcp_runtime.next_tx_sequence();
            let tcp_frame = build_frame(tcp_sequence);

            match tcp_runtime.send(&tcp_frame) {
                Ok(_) => {
                    eprintln!("[tauri] command route tcp");
                    Ok(())
                }
                Err(tcp_error) => {
            let serial_sequence = serial_runtime.next_tx_sequence();
            let serial_frame = build_frame(serial_sequence);

            serial_runtime.send(&serial_frame).map(|_| {
                eprintln!("[tauri] command route serial");
            }).map_err(|serial_error| {
                format!(
                    "no active MAVLink transport available: udp={udp_error}; tcp={tcp_error}; serial={serial_error}"
                )
            })
                }
            }
        }
    }
}

fn send_parameter_set_via_transport(
    udp_runtime: &UdpMavlinkRuntime,
    tcp_runtime: &TcpMavlinkRuntime,
    serial_runtime: &SerialMavlinkRuntime,
    request: ParameterSetRequest,
) -> Result<(), String> {
    if request.name.trim().is_empty() {
        return Err("parameter name must not be empty".into());
    }

    if request.value.trim().is_empty() {
        return Err("parameter value must not be empty".into());
    }

    let value = request
        .value
        .trim()
        .parse::<f32>()
        .map_err(|error| format!("parameter value must be numeric: {error}"))?;
    let name = request.name;

    send_targeted_frame_via_transport(udp_runtime, tcp_runtime, serial_runtime, |target_system, target_component, sequence| {
        encode_param_set_frame(sequence, target_system, target_component, &name, value)
    })
}

fn send_console_command_via_transport(
    udp_runtime: &UdpMavlinkRuntime,
    tcp_runtime: &TcpMavlinkRuntime,
    serial_runtime: &SerialMavlinkRuntime,
    request: ConsoleCommandRequest,
) -> Result<(), String> {
    let command = request.command.trim();

    if command.is_empty() {
        return Err("console command must not be empty".into());
    }

    let mut bytes = command.as_bytes().to_vec();

    if !bytes.ends_with(b"\n") {
        bytes.push(b'\n');
    }

    for chunk in bytes.chunks(70) {
        send_untargeted_frame_via_transport(udp_runtime, tcp_runtime, serial_runtime, |sequence| {
            encode_serial_control_frame(sequence, chunk)
        })?;
    }

    Ok(())
}

fn send_console_interrupt_via_transport(
    udp_runtime: &UdpMavlinkRuntime,
    tcp_runtime: &TcpMavlinkRuntime,
    serial_runtime: &SerialMavlinkRuntime,
) -> Result<(), String> {
    send_untargeted_frame_via_transport(udp_runtime, tcp_runtime, serial_runtime, |sequence| {
        encode_serial_control_frame(sequence, &[0x03])
    })
}

fn send_vehicle_action_via_transport(
    udp_runtime: &UdpMavlinkRuntime,
    tcp_runtime: &TcpMavlinkRuntime,
    serial_runtime: &SerialMavlinkRuntime,
    request: VehicleActionRequest,
) -> Result<(), String> {
    let _ = request.label;
    let action = request.action;

    if !matches!(
        action.as_str(),
        "arm"
            | "disarm"
            | "takeoff"
            | "land"
            | "hold"
            | "return"
            | "vtol-transition"
            | "vtol-retransition"
            | "mode-manual"
            | "mode-stabilize"
            | "mode-altitude"
            | "mode-position"
            | "mode-mission"
            | "mode-offboard"
    ) {
        return Err(format!("unsupported vehicle action '{action}'"));
    }

    send_targeted_frame_via_transport(udp_runtime, tcp_runtime, serial_runtime, |target_system, target_component, sequence| {
        match action.as_str() {
            "arm" => encode_command_long_frame(
                sequence,
                target_system,
                target_component,
                MAV_CMD_COMPONENT_ARM_DISARM,
                0,
                [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
            ),
            "disarm" => encode_command_long_frame(
                sequence,
                target_system,
                target_component,
                MAV_CMD_COMPONENT_ARM_DISARM,
                0,
                [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
            ),
            "takeoff" => encode_command_long_frame(
                sequence,
                target_system,
                target_component,
                MAV_CMD_NAV_TAKEOFF,
                0,
                [0.0, 0.0, 0.0, f32::NAN, f32::NAN, f32::NAN, 20.0],
            ),
            "land" => encode_command_long_frame(
                sequence,
                target_system,
                target_component,
                MAV_CMD_NAV_LAND,
                0,
                [0.0, 0.0, 0.0, f32::NAN, f32::NAN, f32::NAN, 0.0],
            ),
            "hold" => encode_command_long_frame(
                sequence,
                target_system,
                target_component,
                MAV_CMD_DO_REPOSITION,
                0,
                [0.0, 0.0, 0.0, 0.0, f32::NAN, f32::NAN, f32::NAN],
            ),
            "vtol-transition" => encode_command_long_frame(
                sequence,
                target_system,
                target_component,
                MAV_CMD_DO_VTOL_TRANSITION,
                0,
                [4.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
            ),
            "vtol-retransition" => encode_command_long_frame(
                sequence,
                target_system,
                target_component,
                MAV_CMD_DO_VTOL_TRANSITION,
                0,
                [3.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
            ),
            "mode-manual" => encode_set_mode_frame(sequence, target_system, 1, (1u32) << 16),
            "mode-stabilize" => encode_set_mode_frame(sequence, target_system, 1, (7u32) << 16),
            "mode-altitude" => encode_set_mode_frame(sequence, target_system, 1, (2u32) << 16),
            "mode-position" => encode_set_mode_frame(sequence, target_system, 1, (3u32) << 16),
            "mode-mission" => {
                encode_set_mode_frame(sequence, target_system, 1, ((4u32) << 24) | ((4u32) << 16))
            }
            "mode-offboard" => encode_set_mode_frame(sequence, target_system, 1, (6u32) << 16),
            "return" => {
                encode_set_mode_frame(sequence, target_system, 1, ((5u32) << 24) | ((4u32) << 16))
            }
            _ => unreachable!(),
        }
    }).map(|result| {
        eprintln!("[tauri] vehicle_action_send delivered action={action}");
        result
    })
}

fn send_calibration_command_via_transport(
    udp_runtime: &UdpMavlinkRuntime,
    tcp_runtime: &TcpMavlinkRuntime,
    serial_runtime: &SerialMavlinkRuntime,
    request: CalibrationCommandRequest,
) -> Result<(), String> {
    let _ = request.label;
    let calibration_axes = match request.workflow.as_str() {
        "Gyro" => [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        "Accelerometer" => [0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0],
        "Magnetometer" => [0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        "Level" => [0.0, 0.0, 0.0, 0.0, 2.0, 0.0, 0.0],
        "Cancel" => [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        other => return Err(format!("unsupported calibration workflow '{other}'")),
    };

    send_targeted_frame_via_transport(udp_runtime, tcp_runtime, serial_runtime, |target_system, target_component, sequence| {
        encode_command_long_frame(
            sequence,
            target_system,
            target_component,
            MAV_CMD_PREFLIGHT_CALIBRATION,
            0,
            calibration_axes,
        )
    })
}

fn send_parameter_request_read_via_transport(
    udp_runtime: &UdpMavlinkRuntime,
    tcp_runtime: &TcpMavlinkRuntime,
    serial_runtime: &SerialMavlinkRuntime,
    request: ParameterReadRequest,
) -> Result<(), String> {
    if request.name.trim().is_empty() {
        return Err("parameter name must not be empty".into());
    }

    let name = request.name;

    send_targeted_frame_via_transport(udp_runtime, tcp_runtime, serial_runtime, |target_system, target_component, sequence| {
        encode_param_request_read_frame(sequence, target_system, target_component, &name)
    })
}

fn send_parameter_request_list_via_transport(
    udp_runtime: &UdpMavlinkRuntime,
    tcp_runtime: &TcpMavlinkRuntime,
    serial_runtime: &SerialMavlinkRuntime,
) -> Result<(), String> {
    send_targeted_frame_via_transport(udp_runtime, tcp_runtime, serial_runtime, |target_system, target_component, sequence| {
        encode_param_request_list_frame(sequence, target_system, target_component)
    })
}

fn send_mission_request_list_via_transport(
    udp_runtime: &UdpMavlinkRuntime,
    tcp_runtime: &TcpMavlinkRuntime,
    serial_runtime: &SerialMavlinkRuntime,
) -> Result<(), String> {
    send_targeted_frame_via_transport(udp_runtime, tcp_runtime, serial_runtime, |target_system, target_component, sequence| {
        encode_mission_request_list_frame(sequence, target_system, target_component)
    })
}

fn send_mission_count_via_transport(
    udp_runtime: &UdpMavlinkRuntime,
    tcp_runtime: &TcpMavlinkRuntime,
    serial_runtime: &SerialMavlinkRuntime,
    request: MissionCountRequest,
) -> Result<(), String> {
    send_targeted_frame_via_transport(udp_runtime, tcp_runtime, serial_runtime, |target_system, target_component, sequence| {
        encode_mission_count_frame(sequence, target_system, target_component, request.count)
    })
}

fn send_mission_request_int_via_transport(
    udp_runtime: &UdpMavlinkRuntime,
    tcp_runtime: &TcpMavlinkRuntime,
    serial_runtime: &SerialMavlinkRuntime,
    request: MissionRequestIntRequest,
) -> Result<(), String> {
    send_targeted_frame_via_transport(udp_runtime, tcp_runtime, serial_runtime, |target_system, target_component, sequence| {
        encode_mission_request_int_frame(sequence, target_system, target_component, request.sequence)
    })
}

fn send_mission_item_int_via_transport(
    udp_runtime: &UdpMavlinkRuntime,
    tcp_runtime: &TcpMavlinkRuntime,
    serial_runtime: &SerialMavlinkRuntime,
    request: MissionItemIntRequest,
) -> Result<(), String> {
    let udp_target = udp_runtime.resolve_target_ids();
    let udp_sequence = udp_runtime.next_tx_sequence();
    let udp_frame = encode_mission_item_int_frame(
        udp_sequence,
        udp_target.0,
        udp_target.1,
        request.clone(),
    )?;

    match udp_runtime.send_to_last_peer(&udp_frame) {
        Ok(_) => Ok(()),
        Err(udp_error) => {
            let tcp_target = tcp_runtime.resolve_target_ids();
            let tcp_sequence = tcp_runtime.next_tx_sequence();
            let tcp_frame = encode_mission_item_int_frame(
                tcp_sequence,
                tcp_target.0,
                tcp_target.1,
                request.clone(),
            )?;

            match tcp_runtime.send(&tcp_frame) {
                Ok(_) => Ok(()),
                Err(tcp_error) => {
            let serial_target = serial_runtime.resolve_target_ids();
            let serial_sequence = serial_runtime.next_tx_sequence();
            let serial_frame = encode_mission_item_int_frame(
                serial_sequence,
                serial_target.0,
                serial_target.1,
                request,
            )?;

            serial_runtime.send(&serial_frame).map_err(|serial_error| {
                format!(
                    "no active MAVLink transport available: udp={udp_error}; tcp={tcp_error}; serial={serial_error}"
                )
            })
                }
            }
        }
    }
}

fn send_mission_ack_via_transport(
    udp_runtime: &UdpMavlinkRuntime,
    tcp_runtime: &TcpMavlinkRuntime,
    serial_runtime: &SerialMavlinkRuntime,
    request: MissionAckRequest,
) -> Result<(), String> {
    send_targeted_frame_via_transport(udp_runtime, tcp_runtime, serial_runtime, |target_system, target_component, sequence| {
        encode_mission_ack_frame(sequence, target_system, target_component, request.result)
    })
}

fn send_manual_control_via_transport(
    udp_runtime: &UdpMavlinkRuntime,
    tcp_runtime: &TcpMavlinkRuntime,
    serial_runtime: &SerialMavlinkRuntime,
    request: ManualControlRequest,
) -> Result<(), String> {
    for (axis, value) in [
        ("pitch", request.pitch),
        ("roll", request.roll),
        ("throttle", request.throttle),
        ("yaw", request.yaw),
    ] {
        if !value.is_finite() {
            return Err(format!("manual control {axis} must be finite"));
        }
    }

    let x = scale_axis_signed(request.pitch);
    let y = scale_axis_signed(request.roll);
    let z = scale_axis_throttle(request.throttle);
    let r = scale_axis_signed(request.yaw);
    let buttons = request.buttons.unwrap_or(0);

    send_targeted_frame_via_transport(udp_runtime, tcp_runtime, serial_runtime, |target_system, _target_component, sequence| {
        encode_manual_control_frame(sequence, target_system, x, y, z, r, buttons)
    })
}

#[cfg(test)]
fn send_parameter_set(
    runtime: &UdpMavlinkRuntime,
    request: ParameterSetRequest,
) -> Result<(), String> {
    if request.name.trim().is_empty() {
        return Err("parameter name must not be empty".into());
    }

    if request.value.trim().is_empty() {
        return Err("parameter value must not be empty".into());
    }

    let value = request
        .value
        .trim()
        .parse::<f32>()
        .map_err(|error| format!("parameter value must be numeric: {error}"))?;
    let (target_system, target_component) = runtime.resolve_target_ids();
    let sequence = runtime.next_tx_sequence();
    let frame = encode_param_set_frame(
        sequence,
        target_system,
        target_component,
        &request.name,
        value,
    );

    runtime.send_to_last_peer(&frame)?;

    Ok(())
}

#[cfg(test)]
fn send_console_command(
    runtime: &UdpMavlinkRuntime,
    request: ConsoleCommandRequest,
) -> Result<(), String> {
    let command = request.command.trim();

    if command.is_empty() {
        return Err("console command must not be empty".into());
    }

    let mut bytes = command.as_bytes().to_vec();

    if !bytes.ends_with(b"\n") {
        bytes.push(b'\n');
    }

    for chunk in bytes.chunks(70) {
        let sequence = runtime.next_tx_sequence();
        let frame = encode_serial_control_frame(sequence, chunk);
        runtime.send_to_last_peer(&frame)?;
    }

    Ok(())
}

#[cfg(test)]
fn send_console_interrupt(runtime: &UdpMavlinkRuntime) -> Result<(), String> {
    let sequence = runtime.next_tx_sequence();
    let frame = encode_serial_control_frame(sequence, &[0x03]);

    runtime.send_to_last_peer(&frame)?;

    Ok(())
}

#[cfg(test)]
fn send_vehicle_action(
    runtime: &UdpMavlinkRuntime,
    request: VehicleActionRequest,
) -> Result<(), String> {
    let (target_system, target_component) = runtime.resolve_target_ids();
    let sequence = runtime.next_tx_sequence();
    let _ = request.label;

    let frame = match request.action.as_str() {
        "arm" => encode_command_long_frame(
            sequence,
            target_system,
            target_component,
            MAV_CMD_COMPONENT_ARM_DISARM,
            0,
            [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        ),
        "disarm" => encode_command_long_frame(
            sequence,
            target_system,
            target_component,
            MAV_CMD_COMPONENT_ARM_DISARM,
            0,
            [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        ),
        "takeoff" => encode_command_long_frame(
            sequence,
            target_system,
            target_component,
            MAV_CMD_NAV_TAKEOFF,
            0,
            [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        ),
        "land" => encode_command_long_frame(
            sequence,
            target_system,
            target_component,
            MAV_CMD_NAV_LAND,
            0,
            [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        ),
        "hold" => encode_command_long_frame(
            sequence,
            target_system,
            target_component,
            MAV_CMD_DO_REPOSITION,
            0,
            [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        ),
        "vtol-transition" => encode_command_long_frame(
            sequence,
            target_system,
            target_component,
            MAV_CMD_DO_VTOL_TRANSITION,
            0,
            [4.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        ),
        "vtol-retransition" => encode_command_long_frame(
            sequence,
            target_system,
            target_component,
            MAV_CMD_DO_VTOL_TRANSITION,
            0,
            [3.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        ),
        "mode-manual" => encode_set_mode_frame(
            sequence,
            target_system,
            1,
            (1u32) << 16,
        ),
        "mode-altitude" => encode_set_mode_frame(
            sequence,
            target_system,
            1,
            (2u32) << 16,
        ),
        "mode-position" => encode_set_mode_frame(
            sequence,
            target_system,
            1,
            (3u32) << 16,
        ),
        "mode-mission" => encode_set_mode_frame(
            sequence,
            target_system,
            1,
            ((4u32) << 24) | ((4u32) << 16),
        ),
        "mode-offboard" => encode_set_mode_frame(
            sequence,
            target_system,
            1,
            (6u32) << 16,
        ),
        "return" => encode_set_mode_frame(
            sequence,
            target_system,
            1,
            ((5u32) << 24) | ((4u32) << 16),
        ),
        other => return Err(format!("unsupported vehicle action: {other}")),
    };

    runtime.send_to_last_peer(&frame)?;

    Ok(())
}

#[cfg(test)]
fn send_calibration_command(
    runtime: &UdpMavlinkRuntime,
    request: CalibrationCommandRequest,
) -> Result<(), String> {
    let (target_system, target_component) = runtime.resolve_target_ids();
    let sequence = runtime.next_tx_sequence();
    let _ = request.label;

    let params = match request.workflow.as_str() {
        "Gyro" => [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        "Magnetometer" => [0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        "Accelerometer" => [0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0],
        "Level" => [0.0, 0.0, 0.0, 0.0, 2.0, 0.0, 0.0],
        "Cancel" => [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        other => return Err(format!("unsupported calibration workflow: {other}")),
    };

    let frame = encode_command_long_frame(
        sequence,
        target_system,
        target_component,
        MAV_CMD_PREFLIGHT_CALIBRATION,
        0,
        params,
    );

    runtime.send_to_last_peer(&frame)?;

    Ok(())
}

#[cfg(test)]
fn send_parameter_request_read(
    runtime: &UdpMavlinkRuntime,
    request: ParameterReadRequest,
) -> Result<(), String> {
    if request.name.trim().is_empty() {
        return Err("parameter name must not be empty".into());
    }

    let (target_system, target_component) = runtime.resolve_target_ids();
    let sequence = runtime.next_tx_sequence();
    let frame = encode_param_request_read_frame(
        sequence,
        target_system,
        target_component,
        &request.name,
    );

    runtime.send_to_last_peer(&frame)?;

    Ok(())
}

#[cfg(test)]
fn send_parameter_request_list(runtime: &UdpMavlinkRuntime) -> Result<(), String> {
    let (target_system, target_component) = runtime.resolve_target_ids();
    let sequence = runtime.next_tx_sequence();
    let frame = encode_param_request_list_frame(sequence, target_system, target_component);

    runtime.send_to_last_peer(&frame)?;

    Ok(())
}

#[cfg(test)]
fn send_mission_request_list(runtime: &UdpMavlinkRuntime) -> Result<(), String> {
    let (target_system, target_component) = runtime.resolve_target_ids();
    let sequence = runtime.next_tx_sequence();
    let frame = encode_mission_request_list_frame(sequence, target_system, target_component);

    runtime.send_to_last_peer(&frame)?;

    Ok(())
}

#[cfg(test)]
fn send_mission_count(
    runtime: &UdpMavlinkRuntime,
    request: MissionCountRequest,
) -> Result<(), String> {
    let (target_system, target_component) = runtime.resolve_target_ids();
    let sequence = runtime.next_tx_sequence();
    let frame = encode_mission_count_frame(sequence, target_system, target_component, request.count);

    runtime.send_to_last_peer(&frame)?;

    Ok(())
}

#[cfg(test)]
fn send_mission_request_int(
    runtime: &UdpMavlinkRuntime,
    request: MissionRequestIntRequest,
) -> Result<(), String> {
    let (target_system, target_component) = runtime.resolve_target_ids();
    let sequence = runtime.next_tx_sequence();
    let frame =
        encode_mission_request_int_frame(sequence, target_system, target_component, request.sequence);

    runtime.send_to_last_peer(&frame)?;

    Ok(())
}

#[cfg(test)]
fn send_mission_item_int(
    runtime: &UdpMavlinkRuntime,
    request: MissionItemIntRequest,
) -> Result<(), String> {
    let (target_system, target_component) = runtime.resolve_target_ids();
    let sequence = runtime.next_tx_sequence();
    let frame = encode_mission_item_int_frame(sequence, target_system, target_component, request)?;

    runtime.send_to_last_peer(&frame)?;

    Ok(())
}

#[cfg(test)]
fn send_mission_ack(
    runtime: &UdpMavlinkRuntime,
    request: MissionAckRequest,
) -> Result<(), String> {
    let (target_system, target_component) = runtime.resolve_target_ids();
    let sequence = runtime.next_tx_sequence();
    let frame = encode_mission_ack_frame(sequence, target_system, target_component, request.result);

    runtime.send_to_last_peer(&frame)?;

    Ok(())
}

#[cfg(test)]
fn send_manual_control(
    runtime: &UdpMavlinkRuntime,
    request: ManualControlRequest,
) -> Result<(), String> {
    for (axis, value) in [
        ("pitch", request.pitch),
        ("roll", request.roll),
        ("throttle", request.throttle),
        ("yaw", request.yaw),
    ] {
        if !value.is_finite() {
            return Err(format!("manual control {axis} must be finite"));
        }
    }

    let (target_system, _target_component) = runtime.resolve_target_ids();
    let sequence = runtime.next_tx_sequence();
    let frame = encode_manual_control_frame(
        sequence,
        target_system,
        scale_axis_signed(request.pitch),
        scale_axis_signed(request.roll),
        scale_axis_throttle(request.throttle),
        scale_axis_signed(request.yaw),
        request.buttons.unwrap_or(0),
    );

    runtime.send_to_last_peer(&frame)?;

    Ok(())
}

fn encode_param_set_frame(
    sequence: u8,
    target_system: u8,
    target_component: u8,
    name: &str,
    value: f32,
) -> Vec<u8> {
    const MAVLINK_V1_MAGIC: u8 = 0xfe;
    const MAVLINK_MSG_ID_PARAM_SET: u8 = 23;
    const MAVLINK_PARAM_SET_CRC_EXTRA: u8 = 168;
    const GCS_SYSTEM_ID: u8 = 255;
    const GCS_COMPONENT_ID: u8 = 190;

    let mut payload = Vec::with_capacity(23);
    payload.extend_from_slice(&value.to_le_bytes());
    payload.push(target_system);
    payload.push(target_component);

    let mut name_bytes = [0u8; 16];
    for (index, byte) in name.as_bytes().iter().take(16).enumerate() {
        name_bytes[index] = *byte;
    }
    payload.extend_from_slice(&name_bytes);
    payload.push(9);

    let mut frame = vec![
        MAVLINK_V1_MAGIC,
        payload.len() as u8,
        sequence,
        GCS_SYSTEM_ID,
        GCS_COMPONENT_ID,
        MAVLINK_MSG_ID_PARAM_SET,
    ];
    frame.extend_from_slice(&payload);

    let checksum = mavlink_x25_checksum(&frame[1..], MAVLINK_PARAM_SET_CRC_EXTRA);
    frame.extend_from_slice(&checksum.to_le_bytes());
    frame
}

fn encode_command_long_frame(
    sequence: u8,
    target_system: u8,
    target_component: u8,
    command: u16,
    confirmation: u8,
    params: [f32; 7],
) -> Vec<u8> {
    const MAVLINK_MSG_ID_COMMAND_LONG: u8 = 76;
    const MAVLINK_COMMAND_LONG_CRC_EXTRA: u8 = 152;

    let mut payload = Vec::with_capacity(33);
    for param in params {
        payload.extend_from_slice(&param.to_le_bytes());
    }
    payload.extend_from_slice(&command.to_le_bytes());
    payload.push(target_system);
    payload.push(target_component);
    payload.push(confirmation);

    encode_mavlink_v1_frame(
        sequence,
        MAVLINK_MSG_ID_COMMAND_LONG,
        MAVLINK_COMMAND_LONG_CRC_EXTRA,
        payload,
    )
}

fn encode_serial_control_frame(sequence: u8, chunk: &[u8]) -> Vec<u8> {
    const MAVLINK_MSG_ID_SERIAL_CONTROL: u8 = 126;
    const MAVLINK_SERIAL_CONTROL_CRC_EXTRA: u8 = 220;
    const SERIAL_CONTROL_DEV_SHELL: u8 = 10;
    const SERIAL_CONTROL_FLAG_RESPOND: u8 = 2;

    let count = chunk.len().min(70);
    let mut payload = Vec::with_capacity(79);
    payload.extend_from_slice(&0u32.to_le_bytes());
    payload.extend_from_slice(&0u16.to_le_bytes());
    payload.push(SERIAL_CONTROL_DEV_SHELL);
    payload.push(SERIAL_CONTROL_FLAG_RESPOND);
    payload.push(count as u8);

    let mut data = [0u8; 70];
    data[..count].copy_from_slice(&chunk[..count]);
    payload.extend_from_slice(&data);

    encode_mavlink_v1_frame(
        sequence,
        MAVLINK_MSG_ID_SERIAL_CONTROL,
        MAVLINK_SERIAL_CONTROL_CRC_EXTRA,
        payload,
    )
}

fn encode_set_mode_frame(
    sequence: u8,
    target_system: u8,
    base_mode: u8,
    custom_mode: u32,
) -> Vec<u8> {
    const MAVLINK_MSG_ID_SET_MODE: u8 = 11;
    const MAVLINK_SET_MODE_CRC_EXTRA: u8 = 89;

    let mut payload = Vec::with_capacity(6);
    payload.extend_from_slice(&custom_mode.to_le_bytes());
    payload.push(target_system);
    payload.push(base_mode);

    encode_mavlink_v1_frame(
        sequence,
        MAVLINK_MSG_ID_SET_MODE,
        MAVLINK_SET_MODE_CRC_EXTRA,
        payload,
    )
}

fn encode_param_request_read_frame(
    sequence: u8,
    target_system: u8,
    target_component: u8,
    name: &str,
) -> Vec<u8> {
    const MAVLINK_MSG_ID_PARAM_REQUEST_READ: u8 = 20;
    const MAVLINK_PARAM_REQUEST_READ_CRC_EXTRA: u8 = 214;

    let mut payload = Vec::with_capacity(20);
    payload.extend_from_slice(&(-1i16).to_le_bytes());
    payload.push(target_system);
    payload.push(target_component);

    let mut name_bytes = [0u8; 16];
    for (index, byte) in name.as_bytes().iter().take(16).enumerate() {
        name_bytes[index] = *byte;
    }
    payload.extend_from_slice(&name_bytes);

    encode_mavlink_v1_frame(
        sequence,
        MAVLINK_MSG_ID_PARAM_REQUEST_READ,
        MAVLINK_PARAM_REQUEST_READ_CRC_EXTRA,
        payload,
    )
}

fn encode_param_request_list_frame(
    sequence: u8,
    target_system: u8,
    target_component: u8,
) -> Vec<u8> {
    const MAVLINK_MSG_ID_PARAM_REQUEST_LIST: u8 = 21;
    const MAVLINK_PARAM_REQUEST_LIST_CRC_EXTRA: u8 = 159;

    encode_mavlink_v1_frame(
        sequence,
        MAVLINK_MSG_ID_PARAM_REQUEST_LIST,
        MAVLINK_PARAM_REQUEST_LIST_CRC_EXTRA,
        vec![target_system, target_component],
    )
}

fn encode_mission_request_list_frame(
    sequence: u8,
    target_system: u8,
    target_component: u8,
) -> Vec<u8> {
    const MAVLINK_MSG_ID_MISSION_REQUEST_LIST: u8 = 43;
    const MAVLINK_MISSION_REQUEST_LIST_CRC_EXTRA: u8 = 132;
    const MAVLINK_MISSION_TYPE_MISSION: u8 = 0;

    encode_mavlink_v1_frame(
        sequence,
        MAVLINK_MSG_ID_MISSION_REQUEST_LIST,
        MAVLINK_MISSION_REQUEST_LIST_CRC_EXTRA,
        vec![target_system, target_component, MAVLINK_MISSION_TYPE_MISSION],
    )
}

fn encode_mission_count_frame(
    sequence: u8,
    target_system: u8,
    target_component: u8,
    count: u16,
) -> Vec<u8> {
    const MAVLINK_MSG_ID_MISSION_COUNT: u8 = 44;
    const MAVLINK_MISSION_COUNT_CRC_EXTRA: u8 = 221;
    const MAVLINK_MISSION_TYPE_MISSION: u8 = 0;

    let mut payload = Vec::with_capacity(5);
    payload.extend_from_slice(&count.to_le_bytes());
    payload.push(target_system);
    payload.push(target_component);
    payload.push(MAVLINK_MISSION_TYPE_MISSION);

    encode_mavlink_v1_frame(
        sequence,
        MAVLINK_MSG_ID_MISSION_COUNT,
        MAVLINK_MISSION_COUNT_CRC_EXTRA,
        payload,
    )
}

fn encode_mission_request_int_frame(
    sequence: u8,
    target_system: u8,
    target_component: u8,
    request_sequence: u16,
) -> Vec<u8> {
    const MAVLINK_MSG_ID_MISSION_REQUEST_INT: u8 = 51;
    const MAVLINK_MISSION_REQUEST_INT_CRC_EXTRA: u8 = 196;
    const MAVLINK_MISSION_TYPE_MISSION: u8 = 0;

    let mut payload = Vec::with_capacity(5);
    payload.extend_from_slice(&request_sequence.to_le_bytes());
    payload.push(target_system);
    payload.push(target_component);
    payload.push(MAVLINK_MISSION_TYPE_MISSION);

    encode_mavlink_v1_frame(
        sequence,
        MAVLINK_MSG_ID_MISSION_REQUEST_INT,
        MAVLINK_MISSION_REQUEST_INT_CRC_EXTRA,
        payload,
    )
}

fn encode_mission_item_int_frame(
    sequence: u8,
    target_system: u8,
    target_component: u8,
    request: MissionItemIntRequest,
) -> Result<Vec<u8>, String> {
    const MAVLINK_MSG_ID_MISSION_ITEM_INT: u8 = 73;
    const MAVLINK_MISSION_ITEM_INT_CRC_EXTRA: u8 = 38;
    const MAVLINK_MISSION_TYPE_MISSION: u8 = 0;
    const MAV_FRAME_GLOBAL_RELATIVE_ALT_INT: u8 = 6;

    let command = mission_command_for_type(&request.r#type)?;
    let lat = scaled_coordinate_to_i32(request.lat, 1e7, "latitude")?;
    let lon = scaled_coordinate_to_i32(request.lon, 1e7, "longitude")?;
    let alt = request.alt as f32;
    let acceptance_radius = request.acceptance_radius as f32;
    let _ = request.action;

    let mut payload = Vec::with_capacity(38);
    payload.extend_from_slice(&0.0f32.to_le_bytes());
    payload.extend_from_slice(&acceptance_radius.to_le_bytes());
    payload.extend_from_slice(&0.0f32.to_le_bytes());
    payload.extend_from_slice(&0.0f32.to_le_bytes());
    payload.extend_from_slice(&lat.to_le_bytes());
    payload.extend_from_slice(&lon.to_le_bytes());
    payload.extend_from_slice(&alt.to_le_bytes());
    payload.extend_from_slice(&request.sequence.to_le_bytes());
    payload.extend_from_slice(&command.to_le_bytes());
    payload.push(target_system);
    payload.push(target_component);
    payload.push(MAV_FRAME_GLOBAL_RELATIVE_ALT_INT);
    payload.push(u8::from(request.current));
    payload.push(u8::from(request.autocontinue));
    payload.push(MAVLINK_MISSION_TYPE_MISSION);

    Ok(encode_mavlink_v1_frame(
        sequence,
        MAVLINK_MSG_ID_MISSION_ITEM_INT,
        MAVLINK_MISSION_ITEM_INT_CRC_EXTRA,
        payload,
    ))
}

fn encode_mission_ack_frame(
    sequence: u8,
    target_system: u8,
    target_component: u8,
    result: u8,
) -> Vec<u8> {
    const MAVLINK_MSG_ID_MISSION_ACK: u8 = 47;
    const MAVLINK_MISSION_ACK_CRC_EXTRA: u8 = 153;
    const MAVLINK_MISSION_TYPE_MISSION: u8 = 0;

    encode_mavlink_v1_frame(
        sequence,
        MAVLINK_MSG_ID_MISSION_ACK,
        MAVLINK_MISSION_ACK_CRC_EXTRA,
        vec![target_system, target_component, result, MAVLINK_MISSION_TYPE_MISSION],
    )
}

fn encode_manual_control_frame(
    sequence: u8,
    target_system: u8,
    x: i16,
    y: i16,
    z: i16,
    r: i16,
    buttons: u16,
) -> Vec<u8> {
    const MAVLINK_MSG_ID_MANUAL_CONTROL: u8 = 69;
    const MAVLINK_MANUAL_CONTROL_CRC_EXTRA: u8 = 243;

    let mut payload = Vec::with_capacity(11);
    payload.extend_from_slice(&x.to_le_bytes());
    payload.extend_from_slice(&y.to_le_bytes());
    payload.extend_from_slice(&z.to_le_bytes());
    payload.extend_from_slice(&r.to_le_bytes());
    payload.extend_from_slice(&buttons.to_le_bytes());
    payload.push(target_system);

    encode_mavlink_v1_frame(
        sequence,
        MAVLINK_MSG_ID_MANUAL_CONTROL,
        MAVLINK_MANUAL_CONTROL_CRC_EXTRA,
        payload,
    )
}

fn scale_axis_signed(value: f32) -> i16 {
    let clamped = value.clamp(-1.0, 1.0);
    (clamped * 1000.0).round() as i16
}

fn scale_axis_throttle(value: f32) -> i16 {
    let clamped = value.clamp(0.0, 1.0);
    (clamped * 1000.0).round() as i16
}

fn mission_command_for_type(mission_type: &str) -> Result<u16, String> {
    match mission_type {
        "WAYPOINT" => Ok(16),
        "LOITER" => Ok(17),
        "TAKEOFF" => Ok(22),
        "LAND" => Ok(21),
        "VTOL_TRANSITION" => Ok(3000),
        other => Err(format!("unsupported mission item type: {other}")),
    }
}

fn scaled_coordinate_to_i32(value: f64, scale: f64, label: &str) -> Result<i32, String> {
    if !value.is_finite() {
        return Err(format!("{label} must be finite"));
    }

    let scaled = (value * scale).round();

    if scaled < i32::MIN as f64 || scaled > i32::MAX as f64 {
        return Err(format!("{label} is out of range"));
    }

    Ok(scaled as i32)
}

/// Encode MAV_CMD_DO_REPOSITION (192) as a COMMAND_INT (msg 75) for
/// point-and-click guided flight. FMT-Firmware's COMMAND_INT handler treats
/// a reposition with no ongoing mission as a single NAV_WAYPOINT at the given
/// lat/lon and relative altitude, then switches to Mission mode.
fn encode_reposition_command_int_frame(
    sequence: u8,
    target_system: u8,
    target_component: u8,
    lat: f64,
    lon: f64,
    alt: f32,
) -> Vec<u8> {
    const MAVLINK_MSG_ID_COMMAND_INT: u8 = 75;
    const MAVLINK_COMMAND_INT_CRC_EXTRA: u8 = 158;
    const MAV_FRAME_GLOBAL_RELATIVE_ALT_INT: u8 = 6;

    // coordinates are validated for finiteness before this is called; clamp
    // the scaled value into i32 range as a defensive measure.
    let lat_scaled = (lat * 1e7).round().clamp(i32::MIN as f64, i32::MAX as f64) as i32;
    let lon_scaled = (lon * 1e7).round().clamp(i32::MIN as f64, i32::MAX as f64) as i32;

    let mut payload = Vec::with_capacity(35);
    // param1 = ground speed (-1 keeps the vehicle default), param2..4 unused.
    payload.extend_from_slice(&(-1.0f32).to_le_bytes());
    payload.extend_from_slice(&0.0f32.to_le_bytes());
    payload.extend_from_slice(&0.0f32.to_le_bytes());
    payload.extend_from_slice(&f32::NAN.to_le_bytes());
    payload.extend_from_slice(&lat_scaled.to_le_bytes());
    payload.extend_from_slice(&lon_scaled.to_le_bytes());
    payload.extend_from_slice(&alt.to_le_bytes());
    payload.extend_from_slice(&MAV_CMD_DO_REPOSITION.to_le_bytes());
    payload.push(target_system);
    payload.push(target_component);
    payload.push(MAV_FRAME_GLOBAL_RELATIVE_ALT_INT);
    payload.push(0); // current
    payload.push(0); // autocontinue

    encode_mavlink_v1_frame(
        sequence,
        MAVLINK_MSG_ID_COMMAND_INT,
        MAVLINK_COMMAND_INT_CRC_EXTRA,
        payload,
    )
}

fn encode_mavlink_v1_frame(sequence: u8, message_id: u8, crc_extra: u8, payload: Vec<u8>) -> Vec<u8> {
    const MAVLINK_V1_MAGIC: u8 = 0xfe;
    const GCS_SYSTEM_ID: u8 = 255;
    const GCS_COMPONENT_ID: u8 = 190;

    let mut frame = vec![
        MAVLINK_V1_MAGIC,
        payload.len() as u8,
        sequence,
        GCS_SYSTEM_ID,
        GCS_COMPONENT_ID,
        message_id,
    ];
    frame.extend_from_slice(&payload);

    let checksum = mavlink_x25_checksum(&frame[1..], crc_extra);
    frame.extend_from_slice(&checksum.to_le_bytes());
    frame
}

fn mavlink_x25_checksum(bytes: &[u8], crc_extra: u8) -> u16 {
    let mut crc = 0xffffu16;

    for byte in bytes.iter().copied().chain(std::iter::once(crc_extra)) {
        let mut tmp = byte ^ (crc as u8);
        tmp ^= tmp << 4;
        crc = (crc >> 8)
            ^ ((tmp as u16) << 8)
            ^ ((tmp as u16) << 3)
            ^ ((tmp as u16) >> 4);
    }

    crc
}

#[cfg(test)]
mod tests {
    use super::{
        send_calibration_command, CalibrationCommandRequest,
        encode_param_request_list_frame, encode_param_request_read_frame, encode_param_set_frame,
        send_console_command, send_manual_control, send_mission_count, send_vehicle_action,
        send_parameter_request_list, send_parameter_request_read, send_parameter_set,
        ConsoleCommandRequest, ManualControlRequest, MissionCountRequest, MissionItemIntRequest,
        ParameterReadRequest, ParameterSetRequest, VehicleActionRequest,
        encode_command_long_frame, encode_manual_control_frame,
        encode_reposition_command_int_frame, encode_serial_control_frame,
        encode_set_mode_frame, encode_mission_ack_frame, encode_mission_count_frame,
        encode_mission_item_int_frame, encode_mission_request_int_frame,
        encode_mission_request_list_frame, scale_axis_signed, scale_axis_throttle,
    };
    use crate::telemetry::{UdpMavlinkConfig, UdpMavlinkRuntime};
    use std::net::UdpSocket;
    use std::thread;
    use std::time::Duration;

    #[test]
    fn accepts_supported_vehicle_actions() {
      for (action, label) in [
          ("arm", "Arm"),
          ("disarm", "Disarm"),
          ("takeoff", "Takeoff"),
          ("land", "Land"),
          ("hold", "Hold"),
          ("return", "Return"),
          ("vtol-transition", "Transition to Fixwing"),
          ("vtol-retransition", "Retransition to Multicopter"),
          ("mode-manual", "Manual"),
          ("mode-altitude", "Altitude"),
          ("mode-position", "Position"),
          ("mode-mission", "Mission"),
          ("mode-offboard", "Offboard"),
      ] {
          let runtime = UdpMavlinkRuntime::default();
          if let Err(error) = send_vehicle_action(&runtime, VehicleActionRequest {
              action: action.into(),
              label: label.into(),
          }) {
              assert!(error.contains("no UDP MAVLink peer available yet"));
          }
      }
    }

    #[test]
    fn accepts_supported_calibration_workflows() {
      let runtime = UdpMavlinkRuntime::default();
      if let Err(error) = send_calibration_command(&runtime, CalibrationCommandRequest {
          workflow: "Gyro".into(),
          label: "Gyro".into(),
      }) {
          assert!(error.contains("no UDP MAVLink peer available yet"));
      }
    }

    #[test]
    fn rejects_unknown_calibration_workflows() {
      let runtime = UdpMavlinkRuntime::default();
      assert!(send_calibration_command(&runtime, CalibrationCommandRequest {
          workflow: "RC".into(),
          label: "RC".into(),
      }).is_err());
    }

    #[test]
    fn accepts_calibration_cancel_workflow() {
      let runtime = UdpMavlinkRuntime::default();
      if let Err(error) = send_calibration_command(&runtime, CalibrationCommandRequest {
          workflow: "Cancel".into(),
          label: "Cancel".into(),
      }) {
          assert!(error.contains("no UDP MAVLink peer available yet"));
      }
    }

    #[test]
    fn rejects_unknown_vehicle_actions() {
      let runtime = UdpMavlinkRuntime::default();
      assert!(send_vehicle_action(&runtime, VehicleActionRequest {
          action: "orbit".into(),
          label: "Orbit".into(),
      }).is_err());
    }

    #[test]
    fn encodes_vehicle_arm_as_command_long() {
      let frame = encode_command_long_frame(3, 12, 34, 400, 0, [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]);

      assert_eq!(frame[0], 0xfe);
      assert_eq!(frame[5], 76);
      assert_eq!(u16::from_le_bytes([frame[34], frame[35]]), 400);
      assert_eq!(frame[36], 12);
      assert_eq!(frame[37], 34);
    }

    #[test]
    fn encodes_vehicle_takeoff_as_command_long() {
      let frame = encode_command_long_frame(3, 12, 34, 22, 0, [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]);

      assert_eq!(frame[0], 0xfe);
      assert_eq!(frame[5], 76);
      assert_eq!(u16::from_le_bytes([frame[34], frame[35]]), 22);
      assert_eq!(frame[36], 12);
      assert_eq!(frame[37], 34);
    }

    #[test]
    fn encodes_vehicle_vtol_transition_to_fixwing_as_command_long() {
      let frame = encode_command_long_frame(3, 12, 34, 3000, 0, [4.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]);

      assert_eq!(frame[0], 0xfe);
      assert_eq!(frame[5], 76);
      assert_eq!(u16::from_le_bytes([frame[34], frame[35]]), 3000);
      assert_eq!(f32::from_le_bytes([frame[6], frame[7], frame[8], frame[9]]), 4.0);
      assert_eq!(frame[36], 12);
      assert_eq!(frame[37], 34);
    }

    #[test]
    fn encodes_calibration_as_preflight_calibration_command_long() {
      let frame = encode_command_long_frame(5, 12, 34, 241, 0, [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]);

      assert_eq!(frame[0], 0xfe);
      assert_eq!(frame[5], 76);
      assert_eq!(u16::from_le_bytes([frame[34], frame[35]]), 241);
      assert_eq!(frame[36], 12);
      assert_eq!(frame[37], 34);
    }

    #[test]
    fn encodes_reposition_as_command_int_relative_alt() {
      let frame = encode_reposition_command_int_frame(9, 7, 1, 47.397_742, 8.545_594, 25.0);

      // v1 header: magic, len, seq, sysid, compid, msgid
      assert_eq!(frame[0], 0xfe);
      assert_eq!(frame[1], 35); // COMMAND_INT payload length
      assert_eq!(frame[5], 75); // COMMAND_INT message id

      let payload = &frame[6..6 + 35];
      // param1 = -1 (default speed)
      assert_eq!(f32::from_le_bytes(payload[0..4].try_into().unwrap()), -1.0);
      // x = lat * 1e7, y = lon * 1e7
      assert_eq!(i32::from_le_bytes(payload[16..20].try_into().unwrap()), 473_977_420);
      assert_eq!(i32::from_le_bytes(payload[20..24].try_into().unwrap()), 85_455_940);
      // z = relative altitude
      assert_eq!(f32::from_le_bytes(payload[24..28].try_into().unwrap()), 25.0);
      // command = DO_REPOSITION (192)
      assert_eq!(u16::from_le_bytes(payload[28..30].try_into().unwrap()), 192);
      assert_eq!(payload[30], 7); // target system
      assert_eq!(payload[31], 1); // target component
      assert_eq!(payload[32], 6); // MAV_FRAME_GLOBAL_RELATIVE_ALT_INT
    }

    #[test]
    fn encodes_console_command_as_serial_control() {
        let frame = encode_serial_control_frame(7, b"status\n");

        assert_eq!(frame[0], 0xfe);
        assert_eq!(frame[5], 126);
        assert_eq!(frame[1], 79);
        assert_eq!(frame[12], 10);
        assert_eq!(frame[13], 2);
        assert_eq!(frame[14], 7);
        assert_eq!(&frame[15..22], b"status\n");
    }

    #[test]
    fn encodes_console_interrupt_as_serial_control() {
        let frame = encode_serial_control_frame(9, &[0x03]);

        assert_eq!(frame[5], 126);
        assert_eq!(frame[14], 1);
        assert_eq!(frame[15], 0x03);
    }

    #[test]
    fn encodes_vehicle_return_as_set_mode_auto_rtl() {
      let frame = encode_set_mode_frame(4, 12, 1, ((5u32) << 24) | ((4u32) << 16));

      assert_eq!(frame[0], 0xfe);
      assert_eq!(frame[5], 11);
      assert_eq!(u32::from_le_bytes([frame[6], frame[7], frame[8], frame[9]]), ((5u32) << 24) | ((4u32) << 16));
      assert_eq!(frame[10], 12);
      assert_eq!(frame[11], 1);
    }

    #[test]
    fn encodes_vehicle_mode_position_as_set_mode() {
      let frame = encode_set_mode_frame(4, 12, 1, (3u32) << 16);

      assert_eq!(frame[0], 0xfe);
      assert_eq!(frame[5], 11);
      assert_eq!(u32::from_le_bytes([frame[6], frame[7], frame[8], frame[9]]), (3u32) << 16);
      assert_eq!(frame[10], 12);
      assert_eq!(frame[11], 1);
    }

    #[test]
    fn sends_vehicle_action_payload_to_the_last_seen_udp_peer() {
      let runtime = UdpMavlinkRuntime::default();
      let probe = UdpSocket::bind("127.0.0.1:0").expect("bind probe socket");
      let endpoint = probe.local_addr().expect("probe local addr").to_string();
      drop(probe);

      runtime.open(UdpMavlinkConfig {
          label: "UDP 14550".into(),
          protocol: "udp".into(),
          endpoint: endpoint.clone(),
          baud_rate: None,
      }).expect("open runtime");

      let peer = UdpSocket::bind("127.0.0.1:0").expect("bind peer socket");
      peer.set_read_timeout(Some(Duration::from_millis(300))).expect("set peer timeout");
      peer.send_to(&[0xfe, 0x00, 0x00, 0x00], &endpoint).expect("seed runtime peer");

      thread::sleep(Duration::from_millis(80));

      send_vehicle_action(&runtime, VehicleActionRequest {
          action: "hold".into(),
          label: "Hold".into(),
      }).expect("send vehicle action");

      let mut buffer = [0u8; 64];
      let (size, _) = peer.recv_from(&mut buffer).expect("receive vehicle action packet");

      runtime.close().expect("close runtime");

      assert_eq!(buffer[0], 0xfe);
      assert_eq!(buffer[5], 76);
      assert!(size >= 41);
    }

    #[test]
    fn sends_console_payload_to_the_last_seen_udp_peer() {
        let runtime = UdpMavlinkRuntime::default();
        let probe = UdpSocket::bind("127.0.0.1:0").expect("bind probe socket");
        let endpoint = probe.local_addr().expect("probe local addr").to_string();
        drop(probe);

        runtime
            .open(UdpMavlinkConfig {
                label: "UDP".into(),
                protocol: "udp".into(),
                endpoint: endpoint.clone(),
                baud_rate: None,
            })
            .expect("open runtime");

        let peer = UdpSocket::bind("127.0.0.1:0").expect("bind peer");
        peer.set_read_timeout(Some(Duration::from_millis(300)))
            .expect("set peer timeout");
        peer.send_to(&[0xfe, 0x00, 0x01, 0x11, 0x22, 0x00, 0x00, 0x00], &endpoint)
            .expect("seed peer");
        thread::sleep(Duration::from_millis(80));

        send_console_command(
            &runtime,
            ConsoleCommandRequest {
                command: "status".into(),
            },
        )
        .expect("send console command");

        let mut buffer = [0u8; 128];
        let (size, _) = peer.recv_from(&mut buffer).expect("receive forwarded console frame");
        assert_eq!(buffer[5], 126);
        assert_eq!(size, 87);

        runtime.close().expect("close runtime");
    }

    #[test]
    fn accepts_parameter_set_requests() {
      let runtime = UdpMavlinkRuntime::default();
      if let Err(error) = send_parameter_set(&runtime, ParameterSetRequest {
          name: "CONTROL.ROLL_P".into(),
          value: "4.20".into(),
      }) {
          assert!(error.contains("no UDP MAVLink peer available yet"));
      }
    }

    #[test]
    fn rejects_empty_parameter_name() {
      let runtime = UdpMavlinkRuntime::default();
      assert!(send_parameter_set(&runtime, ParameterSetRequest {
          name: "".into(),
          value: "4.20".into(),
      }).is_err());
    }

    #[test]
    fn encodes_param_set_with_expected_message_id_and_target_fields() {
      let frame = encode_param_set_frame(7, 12, 34, "CONTROL.ROLL_P", 4.2);

      assert_eq!(frame[0], 0xfe);
      assert_eq!(frame[5], 23);
      assert_eq!(frame[6 + 4], 12);
      assert_eq!(frame[6 + 5], 34);
      assert_eq!(frame.len(), 31);
    }

    #[test]
    fn sends_param_set_payload_to_the_last_seen_udp_peer() {
      let runtime = UdpMavlinkRuntime::default();
      let probe = UdpSocket::bind("127.0.0.1:0").expect("bind probe socket");
      let endpoint = probe.local_addr().expect("probe local addr").to_string();
      drop(probe);

      runtime.open(UdpMavlinkConfig {
          label: "UDP 14550".into(),
          protocol: "udp".into(),
          endpoint: endpoint.clone(),
          baud_rate: None,
      }).expect("open runtime");

      let peer = UdpSocket::bind("127.0.0.1:0").expect("bind peer socket");
      peer.set_read_timeout(Some(Duration::from_millis(300))).expect("set peer timeout");
      peer.send_to(&[0xfe, 0x00, 0x00, 0x00], &endpoint).expect("seed runtime peer");

      thread::sleep(Duration::from_millis(80));

      send_parameter_set(&runtime, ParameterSetRequest {
          name: "CONTROL.ROLL_P".into(),
          value: "4.20".into(),
      }).expect("send parameter set");

      let mut buffer = [0u8; 64];
      let (size, _) = peer.recv_from(&mut buffer).expect("receive param set packet");

      runtime.close().expect("close runtime");

      assert_eq!(buffer[0], 0xfe);
      assert_eq!(buffer[5], 23);
      assert!(size >= 31);
    }

    #[test]
    fn encodes_param_request_read_with_expected_message_id_and_target_fields() {
      let frame = encode_param_request_read_frame(9, 12, 34, "CONTROL.ROLL_P");

      assert_eq!(frame[0], 0xfe);
      assert_eq!(frame[5], 20);
      assert_eq!(frame[6], 0xff);
      assert_eq!(frame[7], 0xff);
      assert_eq!(frame[8], 12);
      assert_eq!(frame[9], 34);
      assert_eq!(frame.len(), 28);
    }

    #[test]
    fn encodes_param_request_list_with_expected_message_id_and_target_fields() {
      let frame = encode_param_request_list_frame(10, 12, 34);

      assert_eq!(frame[0], 0xfe);
      assert_eq!(frame[5], 21);
      assert_eq!(frame[6], 12);
      assert_eq!(frame[7], 34);
      assert_eq!(frame.len(), 10);
    }

    #[test]
    fn sends_param_request_read_payload_to_the_last_seen_udp_peer() {
      let runtime = UdpMavlinkRuntime::default();
      let probe = UdpSocket::bind("127.0.0.1:0").expect("bind probe socket");
      let endpoint = probe.local_addr().expect("probe local addr").to_string();
      drop(probe);

      runtime.open(UdpMavlinkConfig {
          label: "UDP 14550".into(),
          protocol: "udp".into(),
          endpoint: endpoint.clone(),
          baud_rate: None,
      }).expect("open runtime");

      let peer = UdpSocket::bind("127.0.0.1:0").expect("bind peer socket");
      peer.set_read_timeout(Some(Duration::from_millis(300))).expect("set peer timeout");
      peer.send_to(&[0xfe, 0x00, 0x00, 0x00], &endpoint).expect("seed runtime peer");

      thread::sleep(Duration::from_millis(80));

      send_parameter_request_read(&runtime, ParameterReadRequest {
          name: "CONTROL.ROLL_P".into(),
      }).expect("send parameter request read");

      let mut buffer = [0u8; 64];
      let (size, _) = peer.recv_from(&mut buffer).expect("receive param request read packet");

      runtime.close().expect("close runtime");

      assert_eq!(buffer[0], 0xfe);
      assert_eq!(buffer[5], 20);
      assert!(size >= 28);
    }

    #[test]
    fn sends_param_request_list_payload_to_the_last_seen_udp_peer() {
      let runtime = UdpMavlinkRuntime::default();
      let probe = UdpSocket::bind("127.0.0.1:0").expect("bind probe socket");
      let endpoint = probe.local_addr().expect("probe local addr").to_string();
      drop(probe);

      runtime.open(UdpMavlinkConfig {
          label: "UDP 14550".into(),
          protocol: "udp".into(),
          endpoint: endpoint.clone(),
          baud_rate: None,
      }).expect("open runtime");

      let peer = UdpSocket::bind("127.0.0.1:0").expect("bind peer socket");
      peer.set_read_timeout(Some(Duration::from_millis(300))).expect("set peer timeout");
      peer.send_to(&[0xfe, 0x00, 0x00, 0x00], &endpoint).expect("seed runtime peer");

      thread::sleep(Duration::from_millis(80));

      send_parameter_request_list(&runtime).expect("send parameter request list");

      let mut buffer = [0u8; 64];
      let (size, _) = peer.recv_from(&mut buffer).expect("receive param request list packet");

      runtime.close().expect("close runtime");

      assert_eq!(buffer[0], 0xfe);
      assert_eq!(buffer[5], 21);
      assert!(size >= 10);
    }

    #[test]
    fn encodes_mission_request_list_with_expected_message_id_and_target_fields() {
      let frame = encode_mission_request_list_frame(11, 12, 34);

      assert_eq!(frame[0], 0xfe);
      assert_eq!(frame[5], 43);
      assert_eq!(frame[6], 12);
      assert_eq!(frame[7], 34);
      assert_eq!(frame[8], 0);
      assert_eq!(frame.len(), 11);
    }

    #[test]
    fn encodes_mission_count_with_expected_message_id_and_count() {
      let frame = encode_mission_count_frame(12, 12, 34, 7);

      assert_eq!(frame[0], 0xfe);
      assert_eq!(frame[5], 44);
      assert_eq!(frame[6], 7);
      assert_eq!(frame[7], 0);
      assert_eq!(frame[8], 12);
      assert_eq!(frame[9], 34);
      assert_eq!(frame[10], 0);
      assert_eq!(frame.len(), 13);
    }

    #[test]
    fn encodes_mission_request_int_with_expected_message_id_and_sequence() {
      let frame = encode_mission_request_int_frame(13, 12, 34, 2);

      assert_eq!(frame[0], 0xfe);
      assert_eq!(frame[5], 51);
      assert_eq!(frame[6], 2);
      assert_eq!(frame[7], 0);
      assert_eq!(frame[8], 12);
      assert_eq!(frame[9], 34);
      assert_eq!(frame[10], 0);
      assert_eq!(frame.len(), 13);
    }

    #[test]
    fn encodes_mission_item_int_with_expected_message_id_and_coordinates() {
      let frame = encode_mission_item_int_frame(
          14,
          12,
          34,
          MissionItemIntRequest {
              sequence: 2,
              r#type: "WAYPOINT".into(),
              lat: 31.23042,
              lon: 121.4737,
              alt: 48.0,
              action: "Track corridor entry".into(),
              acceptance_radius: 8.0,
              current: false,
              autocontinue: true,
          },
      ).expect("encode mission item int");

      assert_eq!(frame[0], 0xfe);
      assert_eq!(frame[5], 73);
      assert_eq!(frame[34], 2);
      assert_eq!(frame[35], 0);
      assert_eq!(frame[36], 16);
      assert_eq!(frame[37], 0);
      assert_eq!(frame[38], 12);
      assert_eq!(frame[39], 34);
      assert_eq!(frame[40], 6);
      assert_eq!(frame[41], 0);
      assert_eq!(frame[42], 1);
      assert_eq!(frame[43], 0);
      assert_eq!(frame.len(), 46);
    }

    #[test]
    fn encodes_mission_ack_with_expected_message_id_and_result() {
      let frame = encode_mission_ack_frame(15, 12, 34, 0);

      assert_eq!(frame[0], 0xfe);
      assert_eq!(frame[5], 47);
      assert_eq!(frame[6], 12);
      assert_eq!(frame[7], 34);
      assert_eq!(frame[8], 0);
      assert_eq!(frame[9], 0);
      assert_eq!(frame.len(), 12);
    }

    #[test]
    fn sends_mission_count_payload_to_the_last_seen_udp_peer() {
      let runtime = UdpMavlinkRuntime::default();
      let probe = UdpSocket::bind("127.0.0.1:0").expect("bind probe socket");
      let endpoint = probe.local_addr().expect("probe local addr").to_string();
      drop(probe);

      runtime.open(UdpMavlinkConfig {
          label: "UDP 14550".into(),
          protocol: "udp".into(),
          endpoint: endpoint.clone(),
          baud_rate: None,
      }).expect("open runtime");

      let peer = UdpSocket::bind("127.0.0.1:0").expect("bind peer socket");
      peer.set_read_timeout(Some(Duration::from_millis(300))).expect("set peer timeout");
      peer.send_to(&[0xfe, 0x00, 0x00, 0x00], &endpoint).expect("seed runtime peer");

      thread::sleep(Duration::from_millis(80));

      send_mission_count(&runtime, MissionCountRequest {
          count: 4,
      }).expect("send mission count");

      let mut buffer = [0u8; 64];
      let (size, _) = peer.recv_from(&mut buffer).expect("receive mission count packet");

      runtime.close().expect("close runtime");

      assert_eq!(buffer[0], 0xfe);
      assert_eq!(buffer[5], 44);
      assert!(size >= 13);
    }

    #[test]
    fn scales_signed_axes_into_mavlink_range() {
        assert_eq!(scale_axis_signed(0.0), 0);
        assert_eq!(scale_axis_signed(1.0), 1000);
        assert_eq!(scale_axis_signed(-1.0), -1000);
        assert_eq!(scale_axis_signed(0.5), 500);
        assert_eq!(scale_axis_signed(5.0), 1000);
        assert_eq!(scale_axis_signed(-5.0), -1000);
    }

    #[test]
    fn scales_throttle_axis_into_positive_range() {
        assert_eq!(scale_axis_throttle(0.0), 0);
        assert_eq!(scale_axis_throttle(1.0), 1000);
        assert_eq!(scale_axis_throttle(0.25), 250);
        assert_eq!(scale_axis_throttle(-1.0), 0);
        assert_eq!(scale_axis_throttle(5.0), 1000);
    }

    #[test]
    fn encodes_manual_control_with_expected_message_id_axes_and_target() {
        let frame = encode_manual_control_frame(17, 12, 500, -400, 250, 100, 3);

        assert_eq!(frame[0], 0xfe);
        assert_eq!(frame[1], 11);
        assert_eq!(frame[2], 17);
        assert_eq!(frame[5], 69);
        assert_eq!(i16::from_le_bytes([frame[6], frame[7]]), 500);
        assert_eq!(i16::from_le_bytes([frame[8], frame[9]]), -400);
        assert_eq!(i16::from_le_bytes([frame[10], frame[11]]), 250);
        assert_eq!(i16::from_le_bytes([frame[12], frame[13]]), 100);
        assert_eq!(u16::from_le_bytes([frame[14], frame[15]]), 3);
        assert_eq!(frame[16], 12);
        assert_eq!(frame.len(), 19);
    }

    #[test]
    fn rejects_non_finite_manual_control_inputs() {
        let runtime = UdpMavlinkRuntime::default();

        let result = send_manual_control(
            &runtime,
            ManualControlRequest {
                pitch: f32::NAN,
                roll: 0.0,
                throttle: 0.5,
                yaw: 0.0,
                buttons: None,
            },
        );

        assert!(result.is_err());
        assert!(result.unwrap_err().contains("pitch"));
    }

    #[test]
    fn accepts_manual_control_requests_without_peer() {
        let runtime = UdpMavlinkRuntime::default();

        if let Err(error) = send_manual_control(
            &runtime,
            ManualControlRequest {
                pitch: 0.1,
                roll: -0.2,
                throttle: 0.5,
                yaw: 0.05,
                buttons: None,
            },
        ) {
            assert!(error.contains("no UDP MAVLink peer available yet"));
        }
    }

    #[test]
    fn sends_manual_control_payload_to_the_last_seen_udp_peer() {
        let runtime = UdpMavlinkRuntime::default();
        let probe = UdpSocket::bind("127.0.0.1:0").expect("bind probe socket");
        let endpoint = probe.local_addr().expect("probe local addr").to_string();
        drop(probe);

        runtime
            .open(UdpMavlinkConfig {
                label: "UDP 14550".into(),
                protocol: "udp".into(),
                endpoint: endpoint.clone(),
                baud_rate: None,
            })
            .expect("open runtime");

        let peer = UdpSocket::bind("127.0.0.1:0").expect("bind peer socket");
        peer.set_read_timeout(Some(Duration::from_millis(300)))
            .expect("set peer timeout");
        peer.send_to(&[0xfe, 0x00, 0x00, 0x00], &endpoint)
            .expect("seed runtime peer");

        thread::sleep(Duration::from_millis(80));

        send_manual_control(
            &runtime,
            ManualControlRequest {
                pitch: 0.5,
                roll: -0.4,
                throttle: 0.25,
                yaw: 0.1,
                buttons: Some(3),
            },
        )
        .expect("send manual control");

        let mut buffer = [0u8; 64];
        let (size, _) = peer
            .recv_from(&mut buffer)
            .expect("receive manual control packet");

        runtime.close().expect("close runtime");

        assert_eq!(buffer[0], 0xfe);
        assert_eq!(buffer[1], 11);
        assert_eq!(buffer[5], 69);
        assert_eq!(i16::from_le_bytes([buffer[6], buffer[7]]), 500);
        assert_eq!(i16::from_le_bytes([buffer[8], buffer[9]]), -400);
        assert_eq!(i16::from_le_bytes([buffer[10], buffer[11]]), 250);
        assert_eq!(i16::from_le_bytes([buffer[12], buffer[13]]), 100);
        assert_eq!(u16::from_le_bytes([buffer[14], buffer[15]]), 3);
        assert!(size >= 19);
    }
}
