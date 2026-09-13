# Mars Ground Station ↔ FMT-Firmware Protocol Contract

Last Updated: 2026-04-18
Owners: jointly maintained by `Mars-Ground-Station` and `FMT-Firmware`. Any firmware PR that changes the GCS channel's message set, ack semantics, or capability advertisement MUST update this document in the same change (or link a follow-up PR).

## Purpose

This contract is the single source of truth for which MAVLink messages the `Mars-Ground-Station` (GS) consumes, at what rate `FMT-Firmware` (FW) emits them on the `MAVPROXY_GCS_CHAN` channel, and how the GS degrades when a message is absent. It resolves the historical ambiguity where the GS decodes messages that the firmware does not periodically broadcast, leaving diagnostics panels stuck in "waiting" forever.

When in doubt:
- "The GS decodes X" lives in `Mars-Ground-Station/src-tauri/src/mavlink.rs` and/or `Mars-Ground-Station/src/adapters/mavlinkPacketParser.ts`
- "The FW emits X" lives in `FMT-Firmware/src/task/comm/mavgcs.c` under `mavproxy_register_period_msg(MAVPROXY_GCS_CHAN, …)` or as an event-driven send site

## Channel and target semantics

- Channel: `MAVPROXY_GCS_CHAN` (see `src/module/mavproxy/mavproxy.h`)
- Target system: firmware's configured `sysid` (1 by default)
- Target component: `MAV_COMP_ID_AUTOPILOT1` (1)
- MAVLink v2 only when `FMT_USING_MAVLINK_V2` is set; otherwise v1

The GS announces itself with a heartbeat; firmware caches the first observed peer and responds to it for targeted commands. On UDP the peer is the source address of any inbound packet; on TCP and serial it is the active connection.

## Session handshake

Before any feature gating is applied in the GS, two handshakes happen:

1. **Link ready** — transport status event `connected`. The GS fires `MAV_CMD_REQUEST_AUTOPILOT_CAPABILITIES` from `mavlinkTelemetryAdapter.ts:handleStatusEvent`. This covers UDP where firmware already has our peer.
2. **Vehicle discovered** — first `HEARTBEAT` observed in the session. The GS re-fires the capability request from `mavlinkTelemetryAdapter.ts` (`handleSemanticEvent`'s heartbeat branch) exactly once per session. This covers serial / TCP flows where the link is open before firmware is online.

Both trigger the same idempotent `request_autopilot_capabilities_send` Tauri command. Firmware replies with `AUTOPILOT_VERSION`.

The `heartbeatObservedThisSession` flag resets on any non-`connected` transport status event.

## AUTOPILOT_VERSION contract

| Field | Firmware source | GS consumer | Notes |
|---|---|---|---|
| `capabilities` (u64 bitmask) | `mavgcs.c` `MAV_CMD_REQUEST_AUTOPILOT_CAPABILITIES` handler | `src-tauri/src/mavlink.rs` parser → `capabilities` surface on state | Only bits backed by real handlers are advertised (see below) |
| `flight_sw_version` | cosmetic PX4-compatible version | displayed as firmware label | Kept for QGC compatibility |
| `flight_custom_version` (u8[8]) | ASCII `"FMT-2026"` | GS uses presence as an "is FMT firmware" signal | GS does not parse the bytes; any future PR that changes the tag must update both sides |
| `vendor_id` / `product_id` | currently zero | not consumed | Reserved for future hardware identification |

### Currently advertised capability bits

Authoritative in `FMT-Firmware/src/task/comm/mavgcs.c` `handle_mavlink_command`:

- `MAV_PROTOCOL_CAPABILITY_MISSION_INT` — handled via `MISSION_COUNT` / `MISSION_ITEM_INT` protocol
- `MAV_PROTOCOL_CAPABILITY_PARAM_FLOAT` — handled via `PARAM_*` protocol
- `MAV_PROTOCOL_CAPABILITY_FTP` — MAVFTP supported
- `MAV_PROTOCOL_CAPABILITY_MAVLINK2` — only when `FMT_USING_MAVLINK_V2` is defined

### Explicitly NOT advertised

Previously present but pruned because no matching handler exists:

- `MAV_PROTOCOL_CAPABILITY_MISSION_FLOAT` — legacy mission float items not implemented
- `MAV_PROTOCOL_CAPABILITY_COMMAND_INT` — though `COMMAND_INT` for `DO_REPOSITION` is handled, the generic capability contract is incomplete
- `MAV_PROTOCOL_CAPABILITY_SET_ATTITUDE_TARGET`
- `MAV_PROTOCOL_CAPABILITY_SET_POSITION_TARGET_LOCAL_NED`
- `MAV_PROTOCOL_CAPABILITY_SET_ACTUATOR_TARGET`

If a future PR implements any of the above on the GCS channel, re-add the bit AND note the handler location in this table.

## Periodic message registration on MAVPROXY_GCS_CHAN

Every entry below has a `mavproxy_register_period_msg(MAVPROXY_GCS_CHAN, …)` call in `FMT-Firmware/src/task/comm/mavgcs.c::mavgcs_init`. GS surfaces that depend on these are expected to render as live; surfaces that depend on anything NOT in this table MUST show a "Not reported" / "Not periodic" marker rather than a "waiting" spinner.

| Message ID | Rate (Hz) | Firmware pack func | GS consumer | GS surface |
|---|---|---|---|---|
| `HEARTBEAT` | 1 | `mavlink_msg_heartbeat_pack_func` | backend + frontend parsers | top status, session model, vehicle-discovery trigger |
| `SYS_STATUS` | 1 | `mavlink_msg_sys_status_pack_func` | backend parser | Overview battery summary, Diagnostics runtime integrity |
| `SYSTEM_TIME` | 1 | `mavlink_msg_system_time_pack_func` | backend parser | Diagnostics clock discipline |
| `EXTENDED_SYS_STATE` | 1 | `mavlink_msg_extended_sys_state_pack_func` | backend parser | VTOL / landed-state |
| `BATTERY_STATUS` | 1 | `mavlink_msg_battery_status_pack_func` | backend parser | Overview battery cells |
| `ATTITUDE` | 10 | `mavlink_msg_attitude_pack_func` | backend parser | Overview HUD, Mission trajectory |
| `LOCAL_POSITION_NED` | 5 | `mavlink_msg_local_position_ned_pack_func` | backend parser | Overview relative position |
| `GLOBAL_POSITION_INT` | 5 | `mavlink_msg_global_position_int_pack_func` | backend parser | Mission map vehicle dot, Overview lat/lon |
| `VFR_HUD` | 5 | `mavlink_msg_vfr_hud_pack_func` | backend parser | Overview airspeed / groundspeed / climb |
| `ALTITUDE` | 5 | `mavlink_msg_altitude_pack_func` | backend parser | Overview altitude |
| `GPS_RAW_INT` | 5 | `mavlink_msg_gps_raw_int_pack_func` | backend parser | GPS fix + sat count |
| `RC_CHANNELS` | 5 | `mavlink_msg_rc_channels_pack_func` | backend + frontend parsers (unified with `RC_CHANNELS_RAW` id 35) | RC / Actuator page |
| `HOME_POSITION` | 1 | `mavlink_msg_home_position_pack_func` | backend parser | Overview home indicator, Mission home marker |
| `NAMED_VALUE_INT` | 1 (rotating `frt.*` keys) | `mavlink_msg_named_value_int_pack_func` | backend parser (Wave 4 S15) | FMT board/runtime debug page |
| `HIL_STATE` | 50 | — | — | SIH / VR builds only |

### FMT runtime info namespace (`frt.*`)

`NAMED_VALUE_INT` carries FMT-specific runtime state under a reserved key namespace. Keys are emitted in a stable rotation at 1 Hz each (so each key refreshes every 3 seconds with the current 3-key set). The GS MUST ignore any unrecognized `frt.*` key so new metrics can be added without breaking consumers.

| Key | Type | Semantics |
|---|---|---|
| `frt.up_s` | int32 seconds | Autopilot uptime since boot |
| `frt.cpu_pct` | int32 percent (0–100, saturated) | `get_cpu_usage() * 100` |
| `frt.tick_hz` | int32 Hz | `RT_TICK_PER_SECOND` (effectively static; emitted for session validation) |

**Structured long-term replacement**: `fmt.xml` stages `FMT_RUNTIME_INFO` (id 12004) as the structured replacement. Activating that message requires two blocked upgrades:
1. `pymavlink`-based mavgen regeneration of fmt-dialect headers
2. Widening `mavproxy_register_period_msg`'s `uint8_t msgid` argument to accept fmt-dialect IDs (≥ 12000)

Until both land, the `frt.*` NAMED_VALUE_INT rotation is the authoritative runtime-info surface. New FMT runtime metrics should be added to the `frt.*` namespace rather than waiting on the structured replacement.

### Event-driven (not periodic) messages

Emitted by firmware when the event occurs, not on a fixed rate:

- `COMMAND_ACK` — single reply per `COMMAND_LONG` / `COMMAND_INT`. Consumed by `vehicleActionRuntime`
- `STATUSTEXT` — consumed by Console and calibration state machine
- `PARAM_VALUE` — reply to `PARAM_REQUEST_*` or self-published on parameter mutation
- `MISSION_*` — full upload / download protocol
- `MISSION_CURRENT` / `MISSION_ITEM_REACHED` — emitted during mission execution
- `AUTOPILOT_VERSION` — reply to `REQUEST_AUTOPILOT_CAPABILITIES`
- `SERIAL_CONTROL` — shell / console round-trip

### Messages the GS decodes but firmware does NOT emit on the GCS channel

These MUST be gated on the consumer side as "Not reported by firmware" rather than "waiting":

- `RADIO_STATUS` — produced by telemetry radio modules in the RF path, not by firmware
- `POWER_STATUS` — no current handler; GS Diagnostics marks this surface unsupported
- `NAV_CONTROLLER_OUTPUT` — no pack_func currently registered for GCS channel; deferred for later firmware work
- `EKF_STATUS_REPORT` — no pack_func currently registered for GCS channel; deferred
- `TIMESYNC` — not emitted; GS clock-discipline surface treats as optional
- `SERVO_OUTPUT_RAW` — not emitted; RC / Actuator page falls back to derived state

A future firmware PR may promote any of these into the periodic table by authoring a pack_func and adding a registration line. When that happens, update this document and remove the "not reported" gate on the GS side.

## Command-ack contract

`handle_mavlink_message` in `FMT-Firmware/src/task/comm/mavgcs.c` guarantees **exactly one** `COMMAND_ACK` per `COMMAND_LONG` / `COMMAND_INT` request. The previous `MAV_CMD_DO_REPOSITION` fallthrough that could emit `ACCEPTED` followed by `DENIED` is fixed via a single `ack_result` variable gated on publish success.

Result-code semantics:

| Result | Meaning | GS interpretation |
|---|---|---|
| `MAV_RESULT_ACCEPTED` | command published successfully | `vehicleActionRuntime` marks pending action `accepted` |
| `MAV_RESULT_DENIED` | command recognized but precondition failed | `rejected` with denial reason |
| `MAV_RESULT_UNSUPPORTED` | command ID recognized but not supported in current mode / capability | gate the UI affordance |
| `MAV_RESULT_FAILED` | execution started but failed | error feedback |

## Out-of-contract items (explicit non-commitments)

- The GS does not rely on `RADIO_STATUS` to detect link degradation; it uses `heartbeat-age` from the telemetry adapter instead
- `SYSTEM_TIME` is consumed by the GS for visual discipline, but is not used for command ordering; command sequencing is monotonic in-app
- The GS Virtual RC drawer sends `MANUAL_CONTROL` at 1 Hz. Firmware gates acceptance on `(systime_now_ms() - pilot_cmd_get_last_pub_timestamp()) >= 1000`; GS UI must surface this handoff rule (tracked as §19 S13)

## How to change this contract

1. Edit `Mars-Ground-Station/docs/protocol-contract.md` first — the firmware side cannot describe GS expectations
2. Make the matching firmware change in `FMT-Firmware/src/task/comm/mavgcs.c`
3. In the firmware PR description, link back to this document and mention the row(s) that changed
4. Add or update a GS-side regression test for the message if a parser or state surface is new
5. Bump `Last Updated` at the top of this file
