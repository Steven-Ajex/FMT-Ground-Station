// Compile against FMT-Firmware/src/lib/mavlink/v2.0 (see tests/fixtures/README.md).
#include <stdio.h>
#include "common/mavlink.h"
static void emit(const char *name, mavlink_message_t *m, int version) {
    uint8_t bytes[MAVLINK_MAX_PACKET_LEN];
    int len = mavlink_msg_to_send_buffer(bytes, m);
    printf("%s-v%d ", name, version);
    for (int i = 0; i < len; i++) printf("%02x", bytes[i]);
    puts("");
}
#define EMIT(name, ...) do { mavlink_##name##_t p = { __VA_ARGS__ }; mavlink_msg_##name##_encode(1, 1, &m, &p); emit(#name, &m, version); } while(0)
int main(void) {
    for (int version = 1; version <= 2; version++) {
        mavlink_get_channel_status(MAVLINK_COMM_0)->flags = version == 1 ? MAVLINK_STATUS_FLAG_OUT_MAVLINK1 : 0;
        mavlink_message_t m;
        EMIT(heartbeat, .type=2, .autopilot=20, .base_mode=128, .system_status=4);
        EMIT(sys_status, .load=321, .voltage_battery=24600, .current_battery=1234, .drop_rate_comm=999, .battery_remaining=73);
        mavlink_sys_status_t unknown = { .voltage_battery=UINT16_MAX, .current_battery=-1, .battery_remaining=-1 };
        mavlink_msg_sys_status_encode(1, 1, &m, &unknown);
        emit("sys_status_unknown", &m, version);
        EMIT(battery_status, .current_consumed=876, .energy_consumed=234, .temperature=2500, .voltages={4100,4100,4100,4100,4100,4100,65535,65535,65535,65535}, .current_battery=1234, .battery_remaining=73);
        EMIT(vfr_hud, .airspeed=12.5, .groundspeed=10.5, .alt=123.5, .climb=-2.5, .heading=270, .throttle=42);
        EMIT(nav_controller_output, .nav_roll=1.5, .nav_pitch=-2.5, .nav_bearing=90, .target_bearing=120, .wp_dist=345, .alt_error=6.5, .aspd_error=-1.5, .xtrack_error=2.5);
        EMIT(power_status, .Vcc=5000, .Vservo=6000, .flags=3);
        EMIT(autopilot_version, .capabilities=0x2024, .uid=0x12345678, .flight_sw_version=0x010a0000, .board_version=0x12345678, .vendor_id=0xabcd, .product_id=0x0123, .flight_custom_version={'F','M','T','-','2','0','2','6'});
        EMIT(mission_ack, .target_system=255, .target_component=190, .type=0);
    }
}
