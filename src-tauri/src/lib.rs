mod commands;
mod ftp;
mod mavlink;
mod telemetry;

use commands::{
    calibration_command_send,
    ftp_download_file, ftp_list_directory,
    console_command_send, console_interrupt_send,
    debug_log,
    manual_control_send,
    reposition_send,
    mission_ack_send, mission_count_send, mission_item_int_send, mission_request_int_send,
    mission_request_list_send, parameter_request_list_send, parameter_request_read_send,
    parameter_restore_all_defaults_send, parameter_restore_default_send, parameter_set_send,
    request_autopilot_capabilities_send, vehicle_action_send,
};
use telemetry::{
    serial_mavlink_close, serial_mavlink_open, tcp_mavlink_close, tcp_mavlink_open,
    udp_mavlink_close, udp_mavlink_open, SerialMavlinkRuntime, TcpMavlinkRuntime,
    UdpMavlinkRuntime,
};

pub const TAURI_FTP_DOWNLOAD_PROGRESS_EVENT: &str = "ftp-download-progress";
pub const TAURI_UDP_MAVLINK_PACKET_EVENT: &str = "udp-mavlink-packet";
pub const TAURI_UDP_MAVLINK_SEMANTIC_EVENT: &str = "udp-mavlink-semantic";
pub const TAURI_SERIAL_MAVLINK_PACKET_EVENT: &str = "serial-mavlink-packet";
pub const TAURI_SERIAL_MAVLINK_SEMANTIC_EVENT: &str = "serial-mavlink-semantic";
pub const TAURI_TCP_MAVLINK_PACKET_EVENT: &str = "tcp-mavlink-packet";
pub const TAURI_TCP_MAVLINK_SEMANTIC_EVENT: &str = "tcp-mavlink-semantic";

pub fn run() {
    tauri::Builder::default()
        .manage(UdpMavlinkRuntime::default())
        .manage(SerialMavlinkRuntime::default())
        .manage(TcpMavlinkRuntime::default())
        .invoke_handler(tauri::generate_handler![
            udp_mavlink_open,
            udp_mavlink_close,
            serial_mavlink_open,
            serial_mavlink_close,
            tcp_mavlink_open,
            tcp_mavlink_close,
            debug_log,
            request_autopilot_capabilities_send,
            vehicle_action_send,
            manual_control_send,
            reposition_send,
    reposition_send,
            console_command_send,
            console_interrupt_send,
            calibration_command_send,
            ftp_list_directory,
            ftp_download_file,
            parameter_set_send,
            parameter_request_read_send,
            parameter_request_list_send,
            parameter_restore_default_send,
            parameter_restore_all_defaults_send,
            mission_request_list_send,
            mission_count_send,
            mission_request_int_send,
            mission_item_int_send,
            mission_ack_send
        ])
        .run(tauri::generate_context!())
        .expect("failed to run FMT Ground Station tauri shell");
}
