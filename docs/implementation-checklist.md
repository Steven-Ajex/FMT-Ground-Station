# Mars Ground Station Implementation Checklist

Last Updated: 2026-09-13
Project Root: `/Users/stevenajex/FMT/FMT-Ground-Station`

## Related Docs

- [Development Plan](./development-plan.md): original roadmap, scope, and milestone structure
- [Feature Design](./feature-design.md): functional architecture and page responsibilities
- [UI Design](./ui-design.md): layout, interaction, and presentation guidance

## Overall Status

This project is no longer just a planning document or a static UI prototype.

Current state by rough execution level:
- Overall execution against the original plan: about `86%`
- UI shell and page coverage: about `92%`
- Real telemetry ingestion and protocol mapping: about `90%`
- Real control / write-back workflows: about `87%`
- Packaging / team-ready delivery: about `34%`

Interpretation:
- The app already has a strong frontend shell, shared component system, Tauri skeleton, real UDP/serial/TCP telemetry backbones, and a growing set of real MAVLink-driven states.
- The main gaps are now live-target transport validation, richer diagnostics, board/runtime visibility, packaging/stabilization, and the remaining QGC-style session-model refinements.

## Product naming

- [x] Mars Ground Station product/window/menu branding, npm/Cargo names and repository links
- [x] Existing bundle ID and settings key retained; macOS app replaced with a backup
- [x] Windows side-by-side installer migration behavior documented

## Communication reliability verification

- [x] CRC + CRC_EXTRA receive validation, MAVLink 2 zero restoration and corrupt-stream recovery in Rust and packet fallback
- [x] Independent C-library fixtures verify corrected battery, flight/navigation, power and version fields
- [x] Native semantic authority; no raw ACK fallback or duplicate dispatch
- [x] Valid heartbeat pins vehicle/UDP peer; bounded per-peer fragment buffers and transaction-recipient checks
- [x] Listener-before-open lifecycle, cancelled-open cleanup, obsolete callback suppression, TCP connect/write bounds and EOF shutdown
- [x] Heartbeat watchdog drives degraded/reconnect state; retry budget requires real vehicle heartbeat
- [x] Single active command route; no failover to another link after a write error
- [x] Mission snapshot, explicit ACK, renewed ACK deadline, transfer timeout and session cancellation
- [ ] Hardware loss/jitter/soak and serial hotplug verification
- [ ] Bounded mission retransmission/read-back reconciliation and full transaction/session identity
- [ ] MAVLink signing authentication and complete generated dialect decoding

Verified baseline: 340 frontend tests, 52 Rust tests, focused ESLint and macOS app build pass.

Evidence and scope: [Link reliability](./link-reliability-2026-09.md).

## Phase Checklist

### Phase A: Foundation

Status: `96%`

- [x] Tauri shell scaffold exists
- [x] React + TypeScript + Vite frontend bootstrap exists
- [x] App shell, layout, sidebar, top bar, and page routing shell exist
- [x] Shared component layer exists
- [x] Telemetry adapter abstraction exists
- [x] UDP transport skeleton exists
- [x] Tauri UDP bridge exists
- [x] Rust backend can open UDP socket and receive raw packets
- [x] Frontend can receive packet events from Tauri backend
- [x] Minimal MAVLink parser exists in frontend
- [x] Backend-side MAVLink framing/parsing infrastructure now exists for core telemetry semantics plus the main mission, parameter, GPS, battery, RC/servo, and diagnostics messages
- [x] Real UDP/serial/TCP transports now prefer backend semantic events in steady state instead of continuously re-parsing every packet in the frontend
- [x] Backend semantic coverage now includes `RADIO_STATUS` and `AUTOPILOT_VERSION` for link-quality and platform metadata surfaces
- [x] Backend semantic coverage now includes `EXTENDED_SYS_STATE` for VTOL/landed-state runtime surfaces
- [x] Backend semantic coverage now also includes `SYSTEM_TIME`, `TIMESYNC`, and `POWER_STATUS` for clock-discipline and board-power diagnostics
- [x] Raw telemetry log path exists
- [x] Serial transport exists with real Tauri bridge and Rust serial runtime
- [x] TCP transport exists with real Tauri bridge and Rust runtime
- [x] Dedicated live-link profiles now exist for `CUAV WLink WiFi`, `Telemetry Radio`, `USB Flight Controller`, and `TCP Relay`
- [x] Primary link switching now exists in Settings and can restart telemetry on profile change
- [x] Real MAVLink command sender/encoder exists for current write-back flows
- [ ] Live-target end-to-end session validation is not documented yet

### Phase B: Core GCS MVP

Status: `91%`

- [x] Overview page exists
- [x] Battery / GPS / attitude / position / link widgets exist
- [x] Mission page exists
- [x] Parameters page exists
- [x] Real telemetry now drives these MAVLink-backed surfaces:
  - `HEARTBEAT`
  - `STATUSTEXT`
  - `SYS_STATUS`
  - `GLOBAL_POSITION_INT`
  - `ATTITUDE`
  - `GPS_RAW_INT`
  - `BATTERY_STATUS`
  - `MISSION_CURRENT`
  - `MISSION_ITEM_REACHED`
  - `VFR_HUD`
  - `EKF_STATUS_REPORT`
  - `NAV_CONTROLLER_OUTPUT`
  - `LOCAL_POSITION_NED`
  - `HOME_POSITION`
- [x] Mission progress and waypoint state can update from telemetry
- [x] Mode switcher is wired to real commands
- [x] Arm/disarm controls are wired to real commands
- [x] Takeoff / land are wired to real commands
- [x] Hold / return are wired to real commands
- [x] Parameter read/set/refresh is wired to real MAVLink parameter protocol
- [x] Mission upload/download is wired to real MAVLink mission protocol
- [x] Command ack / action confirmation workflow exists for vehicle actions
- [x] Parameter, mission, and calibration flows now use unified top-level feedback states

### Phase C: Engineering Tools

Status: `91%`

- [x] Calibration page exists
- [x] RC / Actuator page exists
- [x] Console page exists
- [x] Diagnostics page exists
- [x] Session timeline exists
- [x] Parameter diff/highlight style surface exists
- [x] VTOL telemetry visibility exists
- [x] EKF / estimator health now updates from telemetry
- [x] Calibration workflow is wired to a real command path
- [x] Calibration workflow now has unified pending/accepted/rejected feedback
- [x] Console is wired to a real shell/syscmd channel
- [x] RC / actuator panels are fed by real RC / servo telemetry
- [x] RC / actuator panels now expose richer bus diagnostics and signal-quality summaries
- [x] Diagnostics page now exposes a runtime-integrity summary for link, ACK pressure, and control-path state
- [x] Diagnostics page now exposes board/runtime metadata for target, profile, transport, recorder, and shell-path visibility
- [x] Diagnostics page now exposes transport-path cards for `CUAV WLink WiFi`, telemetry radio, USB direct, and TCP relay with resolved endpoint/port visibility
- [x] Diagnostics page now exposes command-routing visibility for primary write path, shell bridge, and fallback order
- [x] Diagnostics page now exposes transport-aware recovery guidance keyed to the active link and the latest session error
- [x] Diagnostics surfaces now accept backend-parsed radio-quality and firmware/board metadata
- [x] Diagnostics surfaces now accept backend-parsed clock-discipline and board-power status metadata
- [x] The first QGC-style session-model pass now splits `link connected` from `vehicle discovered` across top status, diagnostics, and console session summaries
- [x] Mission workspace labels now sync to real uploaded/downloaded plan state instead of staying on `No mission loaded`
- [x] Mission mode entry is now gated on discovered vehicle heartbeat, synced mission staging, and armed state
- [ ] Topic-like engineering monitor is still a UI concept, not a real subscription path yet
- [x] Calibration Tier 1 — stage-driven animation (dispatching shimmer, hold-still breathing, reposition shake/stripe, complete sweep, failed shake) with `prefers-reduced-motion` fallbacks — delivered via hermes Slice 3 (`2026-04-18_110212-gs-remaining-work-plan.md` §P1-0)
- [x] Calibration Tier 2 — `AirframePoseCube` component driven by `poseGuide.detectedOrientation` with face-state rendering and heading marker, plus magnetometer rotating-arrow mode (§19 S5 delivered 2026-04-18; see hermes plan `2026-04-18_110212-gs-remaining-work-plan.md` S5 completion note)
- [x] Calibration Tier 3 — hold-to-start safety gate, explicit cancel wired to `MAV_CMD_PREFLIGHT_CALIBRATION(0,…,0)`, and auto-focus to `lastResult` on complete/failed (§19 S6 delivered 2026-04-18; see hermes plan `2026-04-18_110212-gs-remaining-work-plan.md` S6 completion note)

### Phase D: FMT-Specific Panels

Status: `52%`

- [x] VTOL is integrated as an aircraft capability: Flight deck controls, Diagnostics evidence and Parameters configuration; standalone page/nav removed
- [x] VTOL state, airspeed, transition-related visibility exist
- [x] Mission guidance state now exists from `NAV_CONTROLLER_OUTPUT`
- [x] Estimator-specific diagnostics exist
- [x] Mission compare / merge workflow exists for local vs vehicle mission staging
- [x] Dedicated FMT board/runtime debug surface (§19 Wave 4 S14 FW + S15 GS delivered 2026-04-18; `FMT Runtime` panel on the Diagnostics page consumes `AUTOPILOT_VERSION.flight_custom_version` build tag + rotating `frt.*` NAMED_VALUE_INT metrics with per-metric freshness; see hermes S15 completion note)
- [x] Target-aware build/device metadata view (§19 Wave 2 S8 FW + S15 GS delivered 2026-04-18; `AUTOPILOT_VERSION.flight_custom_version` carries ASCII `"FMT-2026"` build tag, rendered on the `FMT Runtime` panel; wire offset 36..44 locked via cargo test)
- [ ] FMT-specific command routing view is not implemented yet
- [x] VTOL external command/control workflows (§19 Wave 3 S11 FW + S12 GS delivered 2026-04-18; firmware `MAV_CMD_DO_VTOL_TRANSITION` handler landed via local dirty state, GS exposes confidence classifier — `Verified on this firmware` / `Unverified on this firmware` / `Recently rejected` — in Flight deck command support and Diagnostics transition evidence; operator-override gate remains the safety interlock)

### Phase E: Stabilization and Packaging

Status: `42%`

- [x] `src-tauri` project is present
- [x] Rust toolchain build is validated locally
- [x] Frontend build and test workflow are stable
- [x] Session preferences now persist in local storage
- [x] Auto reconnect baseline now exists for degraded telemetry sessions
- [x] Manual connect / disconnect controls now exist for the active telemetry link
- [x] Reconnect delay and retry limit are now configurable in Settings
- [x] Settings now expose transport failure reasons and recovery guidance
- [ ] Crash handling strategy is not implemented yet
- [ ] Connection recovery policy is only partially implemented
- [ ] Persistent settings are mostly in place, but still need final operator-grade polish and broader validation
- [x] Team-ready packaged builds now produced via `cargo tauri build` (§19 Wave 5 S16a delivered 2026-04-18; outputs `Mars Ground Station.app` + `Mars Ground Station_0.0.0_aarch64.dmg` in `src-tauri/target/release/bundle/`)
- [ ] macOS install/distribution flow documentation is still outstanding — current invocation is `npm run tauri build` (new script) followed by `ditto` copy into `/Applications`, but this needs a written README for team use

## Functional Coverage Checklist

### Navigation and Flight State

- [x] Flight mode from telemetry
- [x] Arm state from telemetry
- [x] Vehicle discovery is now modeled separately from transport connectivity
- [x] Battery summary from telemetry
- [x] GPS fix and satellites from telemetry
- [x] Global position from telemetry
- [x] Attitude from telemetry
- [x] Relative altitude from telemetry
- [x] Airspeed / climb / ground speed from telemetry
- [x] Home valid state from telemetry
- [x] Home-relative distance from telemetry

### Mission and Guidance

- [x] Mission list UI
- [x] Local mission editor uses a full-workspace map, top tools and a right inspector for selected waypoint fields
- [x] Validated waypoint fields save before pointer-driven navigation and transfer actions; invalid values retain the previous stored value
- [x] Rectangle, circular and survey-lane routes preview before atomic insertion into the local plan
- [x] Empty missions accept the first waypoint directly from the map
- [x] Mission diff / compare view exists
- [x] Mission row- and field-level merge exists
- [x] Current waypoint state from telemetry
- [x] Reached waypoint event from telemetry
- [x] Mission progress from telemetry
- [x] Mission guidance from `NAV_CONTROLLER_OUTPUT`
- [x] Timeline event on mission item reached
- [x] Mission upload flow
- [x] Mission download flow
- [x] Mission ack/error handling
- [x] Real 2D map engine via MapLibre
- [x] Map drag / zoom / pan on real latitude-longitude data
- [x] Offline map source support via configurable raster tile template
- [x] Map follow-vehicle and fit-mission controls
- [x] Layer visibility toggles for trail, route, guidance, and vectors
- [x] Map-assisted mission planning modes for browse, insert-after, insert-on-route, and drag/click move-selected waypoint editing
- [x] Multi-select mission editing for list/map-linked bulk altitude offsets, staged waypoint removal, box selection, selection framing, and selection move
- [x] Real historical track rendering

### Mission Map Deferred TODO

- [ ] Packaged WebKit and live-target verification of the new planner, including field commits before upload and transfer edit interlocks
- [ ] Terrain, obstacle and aircraft-performance validation for generated geometric route patterns

- [ ] Bulk-drag a selected waypoint cluster directly on the map instead of only click-to-move selection
- [ ] Add route-segment attribute editing for altitude/action shaping without leaving the map workspace
- [ ] Add richer offline map asset workflow beyond the current configurable raster tile template

### Diagnostics

- [x] Estimator health summary from telemetry
- [x] Failsafe item update for estimator divergence
- [x] Diagnostics page UI
- [x] Runtime integrity diagnostics now summarize telemetry stability, packet loss, ACK load, and RC control-path health
- [x] Board/runtime-specific metadata panel exists
- [ ] More sensor/health messages still need parser coverage

### Transport Path Coverage

- [x] `CUAV WLink WiFi` telemetry profile exists with editable UDP endpoint
- [x] `Telemetry Radio` profile exists with editable serial port and baud rate
- [x] `USB Flight Controller` profile exists with editable serial port and baud rate
- [x] `TCP Relay` profile exists with editable endpoint
- [x] Diagnostics page can now show resolved endpoint/port details and active/standby role for each supported transport path
- [ ] Live-target verification notes for these transport paths still need to be written

### Console and Event Stream

- [x] Console log panel exists
- [x] Raw UDP/MAVLink packet events can reach the frontend
- [x] `STATUSTEXT` enters console logs
- [x] `STATUSTEXT` is promoted into the timeline/event rail
- [x] Real shell command execution path is implemented

### Write-Back and Confirmation

- [x] Vehicle actions use real MAVLink command send path
- [x] Arm / disarm are real commands
- [x] Takeoff / land are real commands
- [x] Hold / return are real commands
- [x] Mode switching is wired to real commands
- [x] Vehicle action feedback uses pending / accepted / rejected / timeout states
- [x] Parameter workflow uses real `PARAM_SET / PARAM_REQUEST_READ / PARAM_REQUEST_LIST`
- [x] Parameter workflow waits for `PARAM_VALUE` confirmation
- [x] Mission workflow uses real MAVLink mission protocol
- [x] Calibration workflow uses a real command path and telemetry-driven feedback

### Console Deferred TODO

- [ ] Multi-command retry queue instead of only one failed-command retry
- [ ] Persistent command history across app restarts
- [ ] Richer source-aware filters for long-running `mcn echo` sessions
- [ ] Protocol-level topic subscription lifecycle beyond shell-driven `mcn echo`

## Current Architecture Checklist

- [x] All eight pages share `WorkspaceShell`, a top workspace menu, direct Fly/Plan navigation, page search and connection/command controls; persistent sidebar removed
- [x] VTOL controls appear only for discovered, capable aircraft; pending, stale, disconnected, unrecognized-mode and recent-denial conditions disable actions
- [x] Actual transition request history supplies target labels across Flight deck and Diagnostics; generic EXTENDED_SYS_STATE reception does not establish VTOL capability
- [x] Overview keeps a clean full-window map with compact transparent right-edge groups for animated attitude, ground speed, MSL altitude, vertical speed, heading, coordinates and battery; complete telemetry and events open on demand with source freshness masking
- [x] Compact glass chrome and brighter blue accents support dark, light and night themes; left-side details/actions and right-side instruments/map controls reserve separate space, verified at four viewport sizes; short-window details remain scrollable
- [x] Settings uses explicit choices and Save actions; drafts survive category switches; offline profile selection does not auto-connect
- [x] Diagnostics groups health, runtime and transport while retaining source explanations
- [x] Page-error recovery invokes virtual RC shutdown; a runtime regression test verifies transmission stops
- [x] Workspace transitions, keyboard focus, search, native disclosure, three themes and responsive menu/popover layouts are implemented
- [x] Route visibility also controls waypoint/guidance layers and initial camera bounds; viewport regression tests pass
- [x] Release macOS app installed in `/Applications/Mars Ground Station.app`, previous bundle backed up; native map, right-edge instruments/battery, data popup and Mission navigation smoke-tested
- [ ] Comprehensive packaged Tauri/WebKit workflows and live-target validation for the redesigned workspace
- [ ] Existing whole-repository lint errors and warnings remain unresolved; new/reworked workspace components pass lint

- [x] `pages / components / store / view-models / adapters / transports / bridges` layering exists
- [x] Tests exist for parser, adapters, bridge, and transport
- [x] `npm test` currently passes
- [x] `npm run build` currently passes without chunk-size warning (§19 S7 delivered 2026-04-18; page-level code splitting retained, but the MissionGeoMap lazy-split was REVERTED 2026-04-18 21:45 after the Suspense swap failed inside packaged Tauri WebKit — `maplibre-gl` is back in the main chunk, main is now approximately 1,463 kB, `chunkSizeWarningLimit` raised to 1500)
- [x] `cargo check` currently passes
- [x] Backend-side MAVLink framing/parsing now covers the first full high-frequency telemetry set across actions, mission, parameters, GPS, battery, RC/servo, and diagnostics
- [ ] Frontend packet parsing still remains as a startup/compatibility fallback for not-yet-migrated MAVLink messages
- [x] Transport profile selection is now operator-editable instead of hard-coded to generic link labels
- [x] Write-path command architecture is established for actions, parameters, missions, and console

## Recommended Next Work

The wave-structured plan in `development-plan.md` §19 is the authoritative execution order. The priority list below is kept as a planning shorthand; every remaining bullet is cross-referenced to its §19 slice ID.

Wave cross-reference (see `development-plan.md` §19.3):
- Wave 1 (GS-only): S5 calibration pose cube, S6 calibration operator interaction, S7 bundle splitting
- Wave 2 (protocol alignment — blocking for Waves 3/4): S8 FW periodic + capability audit, S9 FW `DO_REPOSITION` ack fix, S10 GS handshake + RC_CHANNELS + `protocol-contract.md`
- Wave 3 (capability unlocks): S11 FW `MAV_CMD_DO_VTOL_TRANSITION`, S12 GS VTOL transition UI, S13 GS manual-control arbitration UX
- Wave 4 (Phase D completion): S14 FW fmt.xml runtime-info, S15 GS board/runtime debug page
- Wave 5 (release): S16 macOS packaging + crash surface, S17 live-target validation doc

Priority 1:
- [ ] Continue the QGC-style session model pass with clearer stale-vehicle aging and multi-vehicle/session-manager behavior
- [ ] Add live-target validation notes for UDP, serial, and TCP sessions
- [ ] Validate watchdog-driven reconnect and cancellation on real UDP/serial/TCP hardware; extend recovery to all command/parameter transactions
- [ ] Validate mission upload/arm/mission-mode execution end to end on the QEMU profile and a live hardware transport
- [ ] Continue migrating the remaining low-frequency MAVLink messages so the frontend fallback parser can shrink further
- [x] Bilateral Round 1 (development-plan §18.1): firmware periodic-message extensions, `AUTOPILOT_VERSION` capability response, GCS post-discovery handshake, `RC_CHANNELS` adapter alignment, and the new `protocol-contract.md` joint artifact (§19 Wave 2 S8+S9+S10 delivered 2026-04-18; see hermes plan `2026-04-18_110212-gs-remaining-work-plan.md` Wave 2 completion note)

Priority 2:
- [x] Replace cycle-based settings with direct choices, explicit field saves and categorized/searchable access
- [ ] Validate theme/logging/profile/shell-bridge behavior in live desktop operator workflows
- [ ] Add richer connection recovery and reconnect policy controls only where live-target validation exposes gaps
- [ ] Execute the calibration UX pass per `development-plan.md` §7.4.1: Tier 1 stage-driven animations, Tier 2 airframe pose cube, Tier 3 hold-to-start + cancel + result focus

Priority 3:
- [ ] Add packaged macOS app workflow
- [ ] Add documented live-target validation procedure
- [ ] Add richer transport-aware error and recovery UX
- [x] Bilateral Round 3 (development-plan §18.3): firmware-side `MAV_CMD_DO_VTOL_TRANSITION` + GCS capability-gated transition UI (§19 Wave 3 S11 FW + S12 GS + S13 GS arbitration UX delivered 2026-04-18)
- [x] Bilateral Round 4 (development-plan §18.4): fmt-dialect runtime-info message + GCS board/runtime debug page (§19 Wave 4 S14 FW + S15 GS delivered 2026-04-18; scope pivoted to standard NAMED_VALUE_INT `frt.*` namespace — structured FMT_RUNTIME_INFO staged in fmt.xml with explicit tooling + API deferrals)

## Round-Closeout Maintenance

- [x] Development plan should be updated after meaningful feature rounds
- [x] Implementation checklist should be updated after meaningful feature rounds
- [x] Dedicated skills now exist for this:
  - `$fmt-ground-station-progress-audit`
  - `$fmt-ground-station-progress-sync`
- [ ] Use the audit + sync pair consistently at the end of each round

## Quick Read

If you need one-line status:

- The frontend product shell is largely built.
- The telemetry ingest backbone is real for UDP, serial, and TCP, with a growing set of MAVLink messages.
- The app is now a capable engineering GCS shell with real telemetry, mission, parameter, action, calibration, and console workflows, but it still needs live-target transport validation, broader diagnostics, and packaging before field-ready use.
