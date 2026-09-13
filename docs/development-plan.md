# Mars Ground Station Development Plan

Last Updated: 2026-09-13
Project Root: `/Users/stevenajex/FMT/FMT-Ground-Station`
Firmware Reference: `/Users/stevenajex/FMT/FMT-Firmware`
KB Reference: `/Users/stevenajex/AI/Obsidian-AI-workspace/AI-workspace/OpenClaw-KB/Codebases/fmt-firmware`

## Related Docs

- [Feature Design](./feature-design.md): product feature scope, page responsibilities, and telemetry-backed capability coverage
- [UI Design](./ui-design.md): visual direction, page layout, and wireframe guidance
- [Implementation Checklist](./implementation-checklist.md): current execution status and phase-by-phase delivery tracking
- [Firmware Support Mapping](./firmware-support-mapping.md): GCS ↔ FMT-Firmware capability alignment snapshot
- Protocol Contract (planned, section 18.1): joint MAVLink message contract between GCS and firmware
- Hermes Slice Log: `/Users/stevenajex/FMT/.hermes/plans/` — per-slice execution records; treat as the truth for "what has shipped"
- Consolidated Plan: see section 19 for the wave-structured optimal execution plan and slice ledger

## Current Operator Workspace

The implemented UI now uses one `WorkspaceShell` for all eight pages, with a grouped top dropdown, direct Fly/Plan navigation, searchable page metadata (including Chinese keywords), compact connection/command controls and page-level recovery. The persistent sidebar has been removed. Existing domain runtimes and mission guards remain the control boundary; page failure explicitly stops virtual RC.

Overview is an edge-to-edge map with small floating controls and compact translucent instrument groups along the right edge. A compact animated attitude indicator, ground speed, MSL altitude, vertical speed, heading and coordinates remain visible beside the map, together with battery percentage and low-charge highlighting. Complete source readings, session events and VTOL controls open on demand in floating popovers; the canvas keeps its size and mounted instance. Chrome uses a brighter blue accent, clearer text contrast and smaller glass surfaces; light and night themes remain available. Route geometry is hidden initially and can be shown/fitted explicitly; hidden routes and guidance do not control the initial camera. Unreported, disconnected or stale source readings display as unavailable. This display rule does not replace a transport/heartbeat watchdog.

Settings has direct choices and explicit field saves across Connections, Appearance & map, Session & logging, and a searchable All settings view. Selecting a source while disconnected leaves it offline until Connect. Diagnostics separates health, runtime and transport, preserving explanatory source material in expandable sections. Motion and responsive layouts respect reduced-motion preferences.

Mission now fills its workspace with a map, a top editing/transfer toolbar and a contextual right inspector. Waypoint fields save validated values to local staging on commit; route lists, bulk editing, validation and vehicle/local diffs live in the inspector. Rectangle, circle and survey-lane patterns preview on the map before atomic insertion, including into an empty mission. Advanced insert-on-route, selection framing and layer tools remain under More map tools. See [Mission planner](./mission-planner-2026-09.md) for interaction and validation evidence.

VTOL is an aircraft capability within the general workspace, with no standalone page or navigation item. A capability-gated Flight deck control opens a compact floating control panel for current mode, airspeed, last requested mode and one-command authorization. Diagnostics retains complete live/derived/unsupported evidence and expandable tuning/runtime notes; configuration stays in Parameters. Ordinary EXTENDED_SYS_STATE packets no longer imply VTOL support, and retained legacy page IDs fall back to Flight deck. Requested mode follows actual command history instead of the seeded expectedMode value; VFR_HUD throttle is labeled as throttle, not a dedicated pusher measurement.

Current validation: 340 frontend tests and 52 Rust tests pass. Frontend coverage includes viewport regressions for hidden missions and unavailable aircraft positions, source-independent navigation masking, stable MSL altitude, invalid numeric values, and attitude direction/wraparound. Isolated browser fixtures verify dynamic attitude, stale/offline readings, low-battery indication and three themes. DOM geometry checks at 1280×720, 390×844, 820×400 and 390×400 verify no overlap among instrument groups, left-side details/actions, navigation controls and the topbar; all navigation readings remain visible in the checked short windows. Light-theme text contrast is retained over dark map content. VTOL coverage includes capability detection, pending/rejected/expired/disconnected control gates and request-target history, including a missing ACK followed by timeout and another command. Browser checks cover authorization, pending feedback, panel switching, Escape focus, ordinary-aircraft hiding, navigation search and a 760px layout using an isolated UI fixture. The release macOS app is built, locally signed and installed at `/Applications/Mars Ground Station.app`; its native WebKit map, right-edge instrument groups, battery unavailable state, flight-data popup and Mission navigation have been smoke-tested. The previous app bundle is retained under `~/Library/Application Support/FMT Ground Station/Install Backups/`. Comprehensive packaged workflows and live-command validation remain pending.

Validation and scope are recorded in [Workspace redesign](./workspace-redesign-2026-09.md). This frontend pass does not complete the protocol, persistence, hardware-validation or release-readiness work below.

## Product name

The product, repository, package and executable names are now Mars Ground Station / `Mars-Ground-Station` / `mars-ground-station`. The bundle identifier and persisted settings key remain stable for compatibility. The existing local checkout path is retained. Windows installer migration behavior is documented in the README; macOS is installed as `/Applications/Mars Ground Station.app` with the previous app backed up.

## Communication reliability snapshot

The receive path now checks CRC and supported message schemas, restores MAVLink 2 truncated payloads, and uses shared metadata plus independent C-library wire fixtures. Native links consume one Rust semantic stream; UDP peers and flight-controller identities are pinned after valid discovery. Lifecycle queues, heartbeat deadlines, bounded TCP operations and unambiguous command routing cover confirmed link races. Mission uploads wait for a real ACK, preserve snapshot/local-edit distinctions and cancel on lost sessions. See [Link reliability](./link-reliability-2026-09.md) for tested boundaries and remaining release gates.

Next communication work: validate serial unplug/replug and radio loss/jitter with hardware, add bounded mission retransmission/read-back recovery, and extend session identity/cancellation to parameter, calibration and vehicle-command transactions. Signing and full generated dialect decoding remain pending.

## 1. Project Goal

Build a general-purpose desktop ground station with first-class support for `FMT-Firmware`. Organize navigation around flight, mission, configuration and diagnostics; expose aircraft-specific controls through reported capabilities.

The product should:
- support the current MAVLink-facing capabilities already exposed by the flight controller
- keep compatibility with common GCS mental models such as mode control, mission management, parameter editing, and calibration
- add FMT-specific engineering panels for debugging, tuning, and VTOL-specific visibility
- remain lightweight enough for rapid internal iteration instead of trying to replace all of QGroundControl in version one

## 2. Product Positioning

This project should be a `QGC-compatible engineering workstation`, not a generic consumer drone app.

Primary users:
- flight control developers
- field test engineers
- algorithm and controls engineers
- integration engineers working with board, actuator, sensor, and communication paths

Primary usage scenarios:
- connect to one vehicle over `CUAV WLink WiFi`, telemetry radio, USB direct, or TCP relay
- monitor vehicle state, flight mode, and critical telemetry
- edit parameters by group
- upload and download missions
- trigger calibration workflows
- inspect RC and actuator behavior
- run engineering diagnostics and console/debug workflows
- expose FMT-specific state that standard GCS tools do not surface well

## 3. Current Firmware Capability Baseline

The current `FMT-Firmware` communication surface already supports enough for a strong first release.

Confirmed from current code and KB:
- MAVLink channels include at least `GCS` and `OBC`
- mode switching is already mapped through MAVLink
- arm/disarm, takeoff, land, pause, and return style commands exist
- parameter read/write protocol exists
- MAVLink FTP is supported
- calibration commands exist for gyro, mag, acc, and level
- telemetry includes heartbeat, system state, attitude, position, battery, and related status messages

Important limitation:
- VTOL transition handling is not yet fully exposed as a clean dedicated end-to-end external command path, so the GCS should not assume fully finished VTOL transition control on day one

## 3.1 Current Implementation Snapshot

The project has moved beyond shell setup and mock-only panels.

Current implemented baseline:
- desktop `Tauri + React + TypeScript` shell is running and build-verified
- UDP telemetry path is real end to end, including Rust socket receive, frontend transport, telemetry adapter, and MAVLink parsing
- serial telemetry path now exists with a real Tauri bridge, Rust serial runtime, and Settings-driven primary-link switching
- TCP telemetry path now exists with a real Tauri bridge, Rust `TcpStream` runtime, and shared Settings-driven profile switching
- Rust-side MAVLink framing/parsing infrastructure now exists for core telemetry semantics plus high-frequency mission, parameter, GPS, battery, RC/servo, and diagnostics messages, and the frontend parser is being retained as a shrinking compatibility fallback for still-unported message types
- real UDP/serial/TCP transports now prefer backend semantic events after the first semantic message arrives, so the frontend packet parser is no longer the steady-state semantic path for live links
- backend semantic coverage now includes link-quality and platform metadata messages such as `RADIO_STATUS` and `AUTOPILOT_VERSION`, feeding diagnostics and board/runtime surfaces directly from Rust-side parsing
- backend semantic coverage now also includes `EXTENDED_SYS_STATE`, so VTOL mode and landed-state surfaces can move toward backend-trusted runtime state
- backend semantic coverage now also includes `SYSTEM_TIME`, `TIMESYNC`, and `POWER_STATUS`, so clock discipline and board-power rails are no longer frontend-only concerns
- core pages are present and active:
  - `Overview`
  - `Mission`
  - `Parameters`
  - `Calibration`
  - `RC / Actuator`
  - `Console`
  - `Diagnostics`
  - `Settings`
- real write-back paths now exist for:
  - vehicle actions
  - parameter read/write/sync
  - mission upload/download/compare/merge
  - calibration start workflows
- mission view now includes:
  - real MapLibre-backed geographic navigation map
  - online/custom/offline map source switching
  - offline raster tile template support for local or LAN-hosted map caches
  - map follow-vehicle, fit-mission, and layer visibility controls
  - map-assisted mission planning modes for browse, insert-after, insert-on-route, box-select, and drag/click move-selected waypoint editing
  - bulk mission editing for list/map-linked multi-select altitude offset, staged waypoint removal, selection framing, box selection, and selection move
  - trajectory history
  - mission diff/merge workflow
- RC / Actuator now includes:
  - real RC and servo telemetry-backed channel panels
  - RC signal quality summary with neutral/hot input diagnostics
  - MAIN / AUX bus health cards with standby, limit, and peak-output visibility
- Diagnostics now includes:
  - runtime integrity summary for telemetry health, pending ACK pressure, and control-path state
  - board/runtime metadata surface for target, profile, transport, recorder, and shell-path visibility
  - transport-path diagnostics for `CUAV WLink WiFi`, telemetry radio, USB direct, and TCP relay with resolved endpoint/port visibility
  - command-routing diagnostics for primary write path, shell bridge, and fallback order visibility
  - transport-aware recovery playbook guidance keyed to the active link and the latest session error
  - telemetry-backed estimator and failsafe visibility
- Settings now includes:
  - persisted primary-link and session preference storage
  - operator controls for auto reconnect, reconnect delay, and reconnect attempt limit
  - operator controls for theme, logging policy, session profile, and shell bridge selection
  - editable live transport profiles for `CUAV WLink WiFi`, `Telemetry Radio`, `USB Flight Controller`, and `TCP Relay`
  - transport recovery panel with failure reason, retry status, and next-step guidance
- Telemetry session handling now includes:
  - automatic reconnect scheduling after degraded transport state
  - manual connect / disconnect control for the active transport
  - persisted session preferences across app restarts
- the next `QGC 3.5.6` optimization pass is now planned around:
  - splitting transport connectivity from vehicle heartbeat discovery
  - making the top status model, diagnostics, and console session surfaces reflect `link connected` vs `vehicle discovered`
  - tightening console interaction so shell availability no longer implies vehicle discovery
  - tightening mission-mode entry so `AUTO MISSION` is only offered when mission staging is synced, vehicle discovery is live, and the vehicle is armed
  - keeping mission workspace labels aligned with real uploaded/downloaded vehicle plans instead of stale placeholder titles
- a unified operation feedback pattern now exists for:
  - vehicle actions
  - parameters
  - mission
  - calibration

Largest remaining functional gaps:
- live-target validation and transport recovery documentation
- packaged delivery workflows
- final backend-side MAVLink migration for the remaining low-frequency message set beyond the current clock, power, VTOL-state, radio, and platform metadata coverage

Mission-map items intentionally deferred for later rounds:
- bulk-drag editing of selected waypoint clusters
- route-segment attribute editing directly on the map
- richer offline map asset workflow beyond the current configurable tile template

## 4. Recommended Technical Direction

### 4.1 App Form

Use a desktop application, not a browser-only app.

Recommended stack:
- shell: `Tauri`
- frontend: `React + TypeScript`
- state: `Zustand` or `Redux Toolkit`
- UI primitives: `shadcn/ui` or a similarly composable component layer
- charts: `ECharts` or `Recharts`
- map: `MapLibre GL JS`

Reasoning:
- desktop shell gives easier serial access and packaging
- React is fast for internal tooling iteration
- Tauri keeps the footprint smaller than Electron while still providing native integration

### 4.2 Runtime Architecture

Suggested app layers:

1. `transport layer`
- serial
- UDP
- TCP
- connection profile management

2. `protocol layer`
- MAVLink frame parsing and encoding
- heartbeat/session tracking
- command/ack correlation
- periodic stream registration

Current note:
- the app now has a backend-side MAVLink framing/parsing path for core telemetry semantics
- frontend packet parsing remains temporarily in place as a fallback while additional MAVLink message coverage is migrated into Rust

3. `domain store layer`
- connection store
- vehicle state store
- telemetry store
- parameter store
- mission store
- console/debug store

4. `feature layer`
- overview dashboard
- map and mission
- parameters
- calibration
- RC and actuator
- logs and console
- FMT diagnostics

5. `UI layer`
- pages
- widgets
- dialogs
- alarm banners

## 5. Proposed Repository Structure

Recommended starting structure:

```text
Mars-Ground-Station/
├── README.md
├── docs/
│   └── development-plan.md
├── src/
│   ├── app/
│   ├── components/
│   ├── features/
│   │   ├── connection/
│   │   ├── overview/
│   │   ├── mission/
│   │   ├── params/
│   │   ├── calibration/
│   │   ├── rc-actuator/
│   │   ├── console/
│   │   └── diagnostics/
│   ├── protocol/
│   │   └── mavlink/
│   ├── services/
│   ├── stores/
│   ├── types/
│   └── utils/
├── src-tauri/
│   ├── src/
│   └── tauri.conf.json
└── package.json
```

## 6. Feature Plan

### Phase A: Foundation

Goal: stand up the app shell and a stable transport/protocol backbone.

Deliverables:
- Tauri app shell
- React app bootstrap
- theme, layout, and navigation shell
- serial, UDP, and TCP connection management
- MAVLink parser and sender
- heartbeat/session state
- message log inspector for raw traffic

Acceptance:
- app can connect to a live target or simulator
- app can show heartbeat and link status
- app can decode and display a stream of MAVLink messages

### Phase B: Core GCS MVP

Goal: build the smallest useful field-test version.

Deliverables:
- Overview page
- mode switcher
- arm/disarm controls
- battery, GPS, attitude, position, and link widgets
- parameter list with search, group filter, read, set, refresh
- mission upload/download basics
- command acknowledgements and error toasts

Acceptance:
- operator can connect, arm, change mode, inspect state, and edit parameters
- operator can upload and download a mission
- operator can clearly see command success/failure

### Phase C: Engineering Tools

Goal: make the tool valuable for development and field debugging.

Deliverables:
- calibration page
- RC monitor
- actuator output monitor
- shell/console panel
- topic-like engineering monitor mapped from available telemetry and debug surfaces
- parameter diff view
- session event timeline

Acceptance:
- calibration workflows can be triggered from the UI
- RC and actuator pages help validate end-to-end command/output behavior
- engineers can inspect raw and interpreted state without dropping to another tool

### Phase D: FMT-Specific Panels

Goal: add the reasons to use this tool instead of only QGC.

Deliverables:
- Capability-gated VTOL controls in Flight deck and transition evidence in Diagnostics
- FMT debug page for board/runtime specifics
- target-aware device and build metadata view
- richer diagnostics around mode transitions, command routing, and data path health

Acceptance:
- developers can inspect FMT-specific runtime surfaces that are not obvious in generic GCS tools
- VTOL workflows are accessible from Flight deck for capable aircraft

### Phase E: Stabilization And Packaging

Goal: make the app usable by the team repeatedly.

Deliverables:
- crash handling
- connection recovery
- persistent settings
- packaged builds for macOS first
- optional Linux support next

Acceptance:
- app can be installed and used by other team members without manual bootstrapping every time

### Phase F: Visual Refinement After Functional Completion

Goal: restyle the application into an Apple-inspired visual language only after the functional roadmap is complete.

Execution rule:
- do not start this phase until the planned functional development is substantially complete
- prioritize protocol support, command/write-back flows, mission transfer, parameter workflows, and runtime stability before visual overhaul work
- treat this phase as a post-functionality design pass, not as a parallel stream that competes with core GCS capabilities

Visual direction:
- adopt an Apple-style aesthetic: minimal, calm, spacious, high-clarity, and premium
- keep maximum information effectiveness even while simplifying the visual layer
- reduce visual noise, but do not remove engineering-critical status, warnings, telemetry density, or acknowledgement visibility
- prefer clean hierarchy, restrained color, glass/light-material cues where appropriate, and strong typography over decorative complexity

Scope:
- redesign layout spacing, card surfaces, typography, iconography, and interaction polish
- unify chart, map, table, and control styling into one visual system
- refresh empty states, onboarding states, connection states, and command feedback states
- revisit calibration motion only for cosmetic polish (easing curves, typography, icon detailing); the functional stage-driven animations and pose visualization are delivered earlier, in Phase C per section 7.4.1
- review all pages to ensure the Apple-style pass does not reduce data legibility or operator confidence

Generated assets:
- any required hero graphics, splash visuals, preview images, icons, or polished UI illustration assets may be generated as needed during this phase
- do not block on manually supplied artwork; generate or derive the required bitmap assets inside the project workflow

Tooling policy:
- any additional visual design, image generation, typography, icon, or frontend polish tooling that is needed for this phase may be installed at that time
- defer those installations until this phase begins so feature development remains lightweight and focused

Acceptance:
- the application presents a cohesive Apple-inspired visual identity
- core telemetry, diagnostics, actions, and warnings remain at least as readable as before the redesign
- any new generated assets are checked into the project in a maintainable way
- no functional regression is introduced by the design pass

## 7. Detailed Page Design

### 7.1 Overview

Widgets:
- connection status
- vehicle type
- arm state
- mode
- battery
- GPS status
- altitude
- velocity
- artificial horizon
- quick actions

Quick actions:
- arm
- disarm
- takeoff
- land
- hold
- return

### 7.2 Mission

Sections:
- map canvas
- mission list
- mission upload/download toolbar
- waypoint editor
- mission validation status

Future-friendly:
- route preview
- home point display
- terrain or geofence support if firmware support expands later

### 7.3 Parameters

Sections:
- group tree
- searchable parameter table
- detail panel
- pending changes panel

Must-have behaviors:
- fetch all params
- fetch one param
- set one param
- batch apply pending edits
- revert unsaved edits
- highlight changed-from-default values if available

### 7.4 Calibration

Sections:
- gyro calibration
- accelerometer calibration
- magnetometer calibration
- level calibration
- status and instructions panel
- pose visualization surface (airframe cube / rotation guide)

Must-have behaviors:
- progress indication
- operator guidance text
- explicit success/fail result
- stage-driven visual cues (`dispatching`, `hold-still`, `reposition`, `complete`, `failed`)
- hold-to-start safety gate on workflow trigger buttons
- explicit cancel path during live calibration sessions

#### 7.4.1 Calibration Animation And Interaction Plan

This work is intentionally scoped inside Phase C, not Phase F. Stage-differentiated motion and the pose cube are functional information (hold vs rotate, which side is captured, which is next); they are not cosmetic. Phase F will still run a separate pure-aesthetic polish over the same surfaces.

Tier 1 — stage-hooked CSS/DOM animation (no new components):
- indeterminate shimmer on the prominent progress bar during `dispatching`
- low-frequency breathing glow on the pose panel during `hold-still`, distinct from the current brightness pulse
- subtle translate shake plus diagonal-stripe scroll on the progress fill during `reposition`
- chained dot-light and green edge-glow sweep on `complete`
- short horizontal shake with a sustained red indicator dot on `failed`
- every animation must degrade cleanly under `prefers-reduced-motion: reduce`

Tier 2 — pose visualization component:
- compact CSS 3D airframe cube (~180×180) driven by `calibration.poseGuide.detectedOrientation`
- completed sides rendered as filled green faces; current target side rendered with cyan outline and breathing cue
- airframe heading marker (nose / rotor arrow) on one face to eliminate "front vs back" ambiguity
- alternate mode for magnetometer calibration: fixed cube with a rotating directional arrow
- the cube augments, never replaces, the existing text `nextInstruction`; both must stay on screen

Tier 3 — operator interaction improvements:
- long-press (~600 ms) start buttons with ring progress, as a safety gate on top of the existing `vehicleSafeToCalibrate` disable
- explicit cancel button during `hold-still` / `reposition`, wired to `MAV_CMD_PREFLIGHT_CALIBRATION(0,0,0,0,0,0,0)`
- auto-scroll / focus to the matching workflow card's `lastResult` on `complete` / `failed`
- reserved keyboard advance hook (space) for a future firmware-side operator-advance entry point; do not ship the keyboard binding before firmware support exists

Execution order:
- Tier 1 first: pure CSS + view-model stage hook, minimum risk
- Tier 2 next: new `AirframePoseCube` component, driven entirely by existing pose-guide state
- Tier 3 last: requires one new bridge entry (cancel) and one new button state (hold-to-start)

### 7.5 RC And Actuator

Sections:
- RC live channel bars
- actuator output bars
- mode and command context
- optional test controls guarded behind safety confirmation

### 7.6 Console And Debug

Sections:
- shell console
- raw MAVLink inspector
- system status/events
- log download entry
- engineering command panel

## 8. Data Model Plan

Suggested normalized stores:

### connection store
- current transport
- connection profile
- connected/disconnected state
- heartbeat age
- packet counters

### vehicle state store
- arm status
- mode
- mission state
- VTOL ext state
- home position

### telemetry store
- attitude
- local position
- global position
- battery
- GPS
- IMU summary
- RC channels
- actuator outputs if available

### parameter store
- parameter index
- grouped parameter map
- dirty edits
- last sync time

### mission store
- mission items
- upload/download status
- validation state

### debug store
- console lines
- raw MAVLink frames
- command history
- ack history

## 9. Interaction Rules

### write operations
- every write action must show pending, success, or failure state
- every command must be correlated with an acknowledgement or timeout
- dangerous actions must require explicit confirmation

### degraded link handling
- stale telemetry should visibly age out
- control actions should disable when heartbeat is missing beyond threshold
- operator should always know whether the displayed state is live or stale

### QGC-style session semantics
- explicitly distinguish transport readiness from vehicle discovery
- do not treat `socket/serial/TCP connected` as equivalent to `vehicle heartbeat discovered`
- reflect that distinction in the top status strip, diagnostics, and console session state
- keep vehicle actions guarded until heartbeat discovery confirms that a vehicle session is active

### safety-first UI
- do not present destructive commands casually
- separate normal ops from engineering/debug actions
- actuator test functions must be hidden behind explicit safety gating

## 10. Development Milestones

### Milestone 1: App Skeleton
Time: 3-5 days

Tasks:
- initialize Tauri + React + TypeScript
- create app shell and routing
- create connection page stub
- set up state management and design tokens

### Milestone 2: MAVLink Backbone
Time: 4-7 days

Tasks:
- implement transport adapters
- implement MAVLink parse/send loop
- add heartbeat/session state
- add raw frame inspector

### Milestone 3: Overview MVP
Time: 5-7 days

Tasks:
- vehicle status widgets
- quick actions
- ack handling
- mode and arm controls

### Milestone 4: Parameter Manager
Time: 5-8 days

Tasks:
- parameter sync
- grouped table
- edit/apply flow
- search and filtering

### Milestone 5: Mission Tools
Time: 5-8 days

Tasks:
- map page
- mission list
- upload/download
- basic waypoint editing

### Milestone 6: Engineering Tools
Time: 7-10 days

Tasks:
- calibration page
- RC monitor
- actuator monitor
- console/debug page

### Milestone 7: FMT-Specific Panels
Time: 5-8 days

Tasks:
- VTOL aircraft controls and diagnostics
- target-aware diagnostics
- FMT-focused runtime debug panels

### Milestone 8: Apple-Style Design Pass
Time: after functional feature completion

Tasks:
- perform a full UI polish pass using an Apple-inspired visual system
- generate any missing bitmap assets or presentation imagery required by the refined UI
- install any design or asset-generation tools needed for the polish phase
- revisit calibration animations at the cosmetic level only; functional stage-driven motion and pose visualization are delivered during Milestone 6 per development-plan section 7.4.1
- validate that information density, warning salience, and operator readability are preserved

## 11. Team Execution Plan

### Workstream 1: Platform
- Tauri shell
- transport
- packaging

### Workstream 2: Protocol
- MAVLink parsing
- command/ack mapping
- mission and parameter protocol

### Workstream 3: UI
- overview
- mission
- params
- calibration
- debug tools
- post-feature Apple-style visual refinement

### Workstream 4: Firmware Alignment
- validate command support
- validate telemetry expectations
- identify firmware-side gaps exposed by the GCS build

## 12. Risks And Mitigations

### Risk: assuming unsupported MAVLink flows
Mitigation:
- tie every implemented action to verified firmware handlers
- keep a capability matrix per message/command before building UI

### Risk: weak command acknowledgement UX
Mitigation:
- build ack correlation early
- never make command buttons feel fire-and-forget

### Risk: VTOL workflow mismatch
Mitigation:
- ship VTOL UI behind capability flags until firmware transition handling is fully verified

### Risk: overbuilding the first version
Mitigation:
- lock MVP to connection, overview, params, mission, calibration, and debug
- postpone advanced visuals and fleet features

### Risk: visual polish reducing engineering clarity
Mitigation:
- defer the Apple-style redesign until after the functional roadmap is complete
- require side-by-side validation that telemetry readability and alert visibility are not degraded
- treat visual simplicity as a refinement of information hierarchy, not a reduction of operational detail

## 13. Firmware Alignment Checklist

Before implementing each feature, verify:
- MAVLink message already emitted by firmware
- command already accepted by firmware
- parameter group exists and is stable
- telemetry freshness is sufficient for the intended UI
- FMT-specific field is actually exposed somewhere reachable

## 14. Deliverables

Minimum deliverables for version `0.1`:
- desktop app shell
- transport manager
- MAVLink session manager
- overview page
- parameter page
- mission page
- calibration page
- console/debug page
- packaging for internal use

## 15. Next Immediate Actions

Current follow-up for the operator workspace:
- Validate Mission field commits, map gestures and transfer interlocks in packaged Tauri WebKit; route-pattern generation is geometric planning, not terrain/obstacle or aircraft-performance validation.
- Validate integrated VTOL transition controls, one-command authorization and ACK/state feedback against a real VTOL target; the capability UI does not establish firmware command support by itself.
- Extend the packaged WebKit smoke checks to live telemetry, VTOL/mission command feedback and UDP/serial/TCP hardware; the installed clean-map build has passed startup/map/navigation checks.
- Resolve the existing source lint debt (map effects, mission view-model cleanup and calibration feedback); generated Rust build assets are now excluded from lint.
- Extend source truth and session cancellation across parameter/calibration/control workflows. Heartbeat liveness is now enforced in the MAVLink adapter; remaining seeded data and altitude-source semantics still need review.
- Continue reducing App's domain orchestration and full-state subscriptions after a measured runtime baseline; this pass extracted presentation and navigation only.


The consolidated wave-structured plan in section 19 supersedes the ad-hoc list that previously lived here. Read §19.3 for the execution order and §19.4 for the slice-level development items, completion signals, and closed-loop goals.

Legacy list, retained for context:

1. Finish the first `QGC 3.5.6`-style session-model pass:
   - split `link connected` from `vehicle discovered`
   - update top status, diagnostics, and console to use the new semantics
   - guard actions until heartbeat discovery is live
   - guard mission-mode entry until mission staging is synced and the vehicle is armed
2. Validate the live `UDP / serial / TCP` transport matrix on a target and tighten any remaining command-path edge cases
3. Expand reconnect and recovery UX across those transports beyond the current automatic retry baseline
4. Add richer persistent settings and start the macOS packaging/distribution path (now tracked as §19 S16)
5. Run the calibration UX pass defined in section 7.4.1 (Tier 1 delivered via hermes Slice 3; Tier 2 and Tier 3 now tracked as §19 S5 and S6)
6. Kick off the bilateral Round 1 in section 18.1 (now tracked as §19 Wave 2: S8 firmware + S10 GCS + `protocol-contract.md`)

## 16. Round-Closeout Workflow

After each implementation round, the docs should be refreshed before moving on.

Recommended workflow:
1. Run `$fmt-ground-station-progress-audit`
   - produce a dry-run summary of what moved from planned to implemented
   - identify stale checklist bullets and outdated next-step items
2. Run `$fmt-ground-station-progress-sync`
   - update `development-plan.md`
   - update `implementation-checklist.md`
   - refresh `Last Updated`, completed items, pending items, and recommended next work

Rule:
- do not treat the checklist as a changelog
- keep only the current implementation truth and the next meaningful pending work
- prefer small updates to the affected sections instead of rewriting the whole plan every round

## 17. Deferred Visual Direction Decision

The final UI target should move toward an Apple-inspired style:
- minimal and spacious
- premium and calm
- high information effectiveness
- visually simplified without hiding critical engineering state

This decision is intentionally deferred to `Phase F` and `Milestone 8`.

Implementation note:
- when this phase begins, any required images may be generated as needed
- any required tools may be installed as needed
- calibration workflows should receive a dedicated animation pass during this phase, but those animations must preserve operator clarity and not hide instruction timing
- neither should interrupt ongoing functional development before the planned feature set is complete

## 18. Bilateral Firmware ↔ GCS Optimization Plan

The GCS and `FMT-Firmware` have converged enough that the remaining gaps are no longer one-sided. This section captures the joint optimization plan: what each side owes the other, in what order, and what "closed loop" means per surface.

Scope rule:
- this section only records work that requires changes on both sides or coordinated decisions
- single-sided work continues to live in sections 6 / 7 / 15 and in `implementation-checklist.md`

### 18.1 Round 1 — Protocol Alignment (blocking)

The current asymmetry: the GCS backend decodes `AUTOPILOT_VERSION`, `RADIO_STATUS`, `POWER_STATUS`, `NAV_CONTROLLER_OUTPUT`, `EKF_STATUS_REPORT`, `HOME_POSITION`, `TIMESYNC`, and `SERVO_OUTPUT_RAW`, but the firmware's GCS channel periodic-message registration in `FMT-Firmware/src/task/comm/mavgcs.c` only covers `HEARTBEAT`, `SYS_STATUS`, `SYSTEM_TIME`, `EXTENDED_SYS_STATE`, `BATTERY_STATUS`, `ATTITUDE`, `LOCAL_POSITION_NED`, `GLOBAL_POSITION_INT`, `VFR_HUD`, `ALTITUDE`, `GPS_RAW_INT`, `RC_CHANNELS`. The GCS diagnostics page looks "waiting" forever on the uncovered messages.

Firmware side:
- extend `mavproxy_register_period_msg(MAVPROXY_GCS_CHAN, …)` to include:
  - `NAV_CONTROLLER_OUTPUT` at ~5 Hz (mission guidance consumer)
  - `EKF_STATUS_REPORT` at ~2 Hz (estimator health consumer)
  - `HOME_POSITION` at ~1 Hz or event-driven with a re-send on GCS heartbeat discovery
  - `POWER_STATUS` at ~1 Hz (board power-rail diagnostics)
- respond to `MAV_CMD_REQUEST_AUTOPILOT_CAPABILITIES` with a proper `AUTOPILOT_VERSION`, including `flight_custom_version` populated with git short-hash + profile name; do not make it periodic
- leave `RADIO_STATUS` to the radio module (WLink / telemetry radio); document that it is not firmware-synthesized

GCS side:
- send `REQUEST_AUTOPILOT_CAPABILITIES` as the first post-discovery handshake after the vehicle heartbeat appears
- teach `mavlinkTelemetryAdapter` to accept both `RC_CHANNELS` (firmware emits) and `RC_CHANNELS_RAW` (current decode target); prefer `RC_CHANNELS`
- in Diagnostics, for fields that depend on link-carried messages (`RADIO_STATUS`), distinguish "not provided on this link" from "waiting" so the operator is not misled

Joint artifact:
- new `Mars-Ground-Station/docs/protocol-contract.md`, maintained across both repos, listing every GCS-consumed message with: who emits, at what rate, on which channel, and how the UI degrades when it is absent
- treat the contract as the source of truth for future message additions

### 18.2 Round 2 — Live-Target Validation And Recovery (already tracked)

This round is already covered by §15 Next Immediate Actions items 2/3 and by `implementation-checklist.md` Priority 1. The bilateral piece here is minimal:

Firmware side:
- emit a one-shot `STATUSTEXT("GCS channel ready")` once `mavgcs` init completes, so the GCS can use it as an additional vehicle-discovery signal
- audit `gcs_set_cmd` / `gcs_set_mode` state writeback latency; action-feedback timeouts observed in the GCS suggest occasional late acknowledgements

GCS side:
- continue the existing live-target validation work; no new firmware dependency

### 18.3 Round 3 — RC / VTOL / Actuator Closed-Loop Definition

These three surfaces sit at the "partial match" tier in `firmware-support-mapping.md`. The bilateral decision is scope, not implementation.

RC / Actuator:
- recommended direction: stay read-only on the RC surface; keep the existing 1 Hz `MANUAL_CONTROL` virtual-joystick path as the only active-input entry, already throttled on the firmware side by the `rc_last_pub_timestamp` check in `mavgcs.c`
- do not add `RC_CHANNELS_OVERRIDE` or motor-test endpoints until there is a concrete field-test need
- firmware side: no change required for the recommended direction

VTOL:
- recommended direction: add a dedicated external transition command path, because the mission-only path cannot support ad-hoc VTOL test flows
- firmware side: implement `MAV_CMD_DO_VTOL_TRANSITION` handling in `mavgcs.c`, dispatched into `vehicle` task, with transition phase reflected back through `EXTENDED_SYS_STATE` and `STATUSTEXT`
- GCS side: expose transition-request buttons on the VTOL page, gated on the `MAV_PROTOCOL_CAPABILITY_MISSION_INT` / VTOL-specific capability flag returned by `AUTOPILOT_VERSION` in Round 1

Actuator test: deferred, safety-over-value.

### 18.4 Round 4 — FMT-Specific Runtime Exposure

Closes Phase D's remaining gaps (board/runtime debug page, target-aware build metadata).

Firmware side:
- extend the private dialect `FMT-Firmware/docs/fmt.xml` with a runtime-info message carrying: target name, profile, rtos tick rate, workqueue load, and uptime
- reuse `AUTOPILOT_VERSION.flight_custom_version` for git hash + profile, no new message needed for the metadata itself
- register the new runtime-info message at a modest rate (~0.5 Hz) on `MAVPROXY_GCS_CHAN`

GCS side:
- extend `src-tauri/src/mavlink.rs` parser to accept the fmt dialect runtime-info message
- implement the Phase D "FMT board/runtime debug page" and "target-aware build/device metadata view" against these fields

### 18.5 Round 5 — Stability And Packaging (GCS-only)

No firmware dependency beyond a version-string bump alignment with the packaged GCS release.

### 18.6 Bilateral Execution Order And Blocking

```
Round 1 ──┬── Round 2 (validation)
          ├── Round 3 (needs Round 1 capability bits to gate UI)
          └── Round 4 (needs Round 1 periodic-registration pattern)

Round 5 is independent of all the above.
```

Round 1 is blocking: without the extra periodic messages and the capability response, Rounds 3 and 4 have nothing clean to gate against.

### 18.7 Division Of Responsibility

- Protocol contract document: jointly owned, committed inside `Mars-Ground-Station/docs/` but referenced from firmware PRs
- Firmware PRs: one PR for Round 1 periodic-message additions + capability response, one PR for Round 3 VTOL command, one PR for Round 4 fmt-dialect runtime-info
- GCS PRs: handshake + RC_CHANNELS adapter tweak (Round 1), VTOL capability gate + transition UI (Round 3), board-debug page (Round 4)

## 19. Consolidated Optimal Development Plan

This section reconciles two planning sources — this document (strategic) and `/Users/stevenajex/FMT/.hermes/plans/` (slice-level execution log) — into a single wave-structured plan with explicit development items, execution order, completion criteria, and closed-loop goals. When the two conflict, the `.hermes/plans/` slice log is the truth for "what has been built"; this section is the truth for "what should be built next and why".

### 19.1 What Hermes Has Already Delivered (Reconciliation)

The following slices are **complete**, with validation logs in the hermes plan files. Do not re-plan these; instead treat their files and tests as protected baseline.

| Slice | Source | Delivery summary | Validation |
|---|---|---|---|
| S1 — Overview homepage animation + aircraft orientation | `2026-04-18_194306-overview-animation-orientation-slice1.md` | smooth interpolation for attitude/heading, consistent nose-direction across map/HUD/textual surfaces | tests + build green |
| S2 — Virtual RC continuous-stream lifecycle | `2026-04-18_110212-gs-remaining-work-plan.md` §P0-1 | managed stream runtime with `idle/starting/streaming/stopping/error/timeout`, auto-stop on link loss / page exit / safety-gate change / unmount | 192/192 tests, 43/43 cargo tests |
| S3 — Calibration page stage polish | `2026-04-18_110212-gs-remaining-work-plan.md` §P1-0 | structured session model, stage-driven view-model, stepper visuals, pose panel state styling, reduced-motion fallbacks — covers §7.4.1 Tier 1 | 196/196 tests |
| S4 — VTOL/Diagnostics truth-hardening | `2026-04-18_110212-gs-remaining-work-plan.md` §P1-1 + §P1-2 | provenance classification for `SYS_STATUS` / `VFR_HUD` / `EKF_STATUS`, unsupported markers for memory/storage/failsafe placeholder surfaces | 200/200 tests |
| Prerequisite — capability-gated UI + manual-control backend + RC/Actuator + VTOL gating | `2026-04-18_062815-*` | `AUTOPILOT_VERSION` `capabilities` u64 parsing, observed-freshness tracking, `manual_control_send` registered and wired, Virtual RC drawer gated on disarmed/discovered/offboard | n/a (prior rounds) |

### 19.2 Remaining Work Inventory

Every remaining item below is real today. Classified by coordination cost.

**Group A — GS-only, no firmware dependency:**
- A1: Calibration §7.4.1 Tier 2 — `AirframePoseCube` component (pose visualization)
- A2: Calibration §7.4.1 Tier 3 — hold-to-start safety gate, explicit cancel during live session, auto-focus to `lastResult` on complete/failed
- A3: Frontend performance / bundle splitting (hermes §P1-3)
- A4: macOS packaging workflow + crash-report surface
- A5: Live-target validation notes for UDP / Serial / TCP (requires a live target, but the doc is GS-side)

**Group B — firmware-only, no GS dependency:**
- B1: `DO_REPOSITION` ack fallthrough fix in `FMT-Firmware/src/task/comm/mavgcs.c` (`COMMAND_INT` branch ends with unconditional `MAV_RESULT_DENIED` after a nested success path already sent `MAV_RESULT_ACCEPTED`)
- B2: `AUTOPILOT_VERSION` capability-bits audit in `mavgcs.c` and parity check in `mavobc.c`; remove bits not backed by real handlers (prime suspects: `SET_ATTITUDE_TARGET`, `SET_POSITION_TARGET_LOCAL_NED`, `SET_ACTUATOR_TARGET`)
- B3: populate `AUTOPILOT_VERSION.flight_custom_version` with git short-hash + profile name

**Group C — cross-repo, both sides needed:**
- C1: §18.1 Round 1 protocol alignment — firmware adds `NAV_CONTROLLER_OUTPUT`, `EKF_STATUS_REPORT`, `HOME_POSITION`, `POWER_STATUS` to `mavproxy_register_period_msg(MAVPROXY_GCS_CHAN, …)`; GS tightens `RC_CHANNELS` adapter and sends `REQUEST_AUTOPILOT_CAPABILITIES` post-discovery
- C2: §18.1 joint artifact — `docs/protocol-contract.md` committed in GS repo, referenced by firmware PRs
- C3: §18.3 VTOL external transition — firmware implements `MAV_CMD_DO_VTOL_TRANSITION` handling; GS VTOL page exposes the transition button gated on the corresponding capability bit
- C4: §18.4 FMT-specific runtime message — firmware extends `fmt.xml` private dialect with a runtime-info message (target, profile, rtos tick, workqueue load, uptime); GS parser consumes it and renders the Phase D board/runtime debug page
- C5: Manual-control arbitration UX — GS surfaces the firmware's 1 s physical-RC priority rule in Virtual RC drawer so operators understand "blocked by recent RC" vs "accepted"

### 19.3 Optimal Execution Order (Wave-Structured)

Waves are picked to minimize cross-repo blocking and keep the GS shippable after every wave.

```
Wave 1 (GS-only, unblocks no one)
  ├─ S5: Calibration Tier 2 — AirframePoseCube                   [A1]
  ├─ S6: Calibration Tier 3 — hold-to-start + cancel + focus     [A2]
  └─ S7: Bundle splitting + chunk-warning cleanup                [A3]

Wave 2 (protocol alignment — unblocks Waves 3 & 4)
  ├─ S8  (FW PR): Round 1 periodic messages + capability audit   [C1 + B2 + B3]
  ├─ S9  (FW PR): DO_REPOSITION ack fix                          [B1]
  └─ S10 (GS PR): handshake + RC_CHANNELS adapter + contract doc [C1 + C2]

Wave 3 (capability-dependent feature unlocks)
  ├─ S11 (FW PR): MAV_CMD_DO_VTOL_TRANSITION handler             [C3 FW side]
  ├─ S12 (GS PR): VTOL transition UI + capability gate           [C3 GS side]
  └─ S13 (GS PR): Manual-control arbitration UX pass             [C5]

Wave 4 (Phase D completion)
  ├─ S14 (FW PR): fmt.xml runtime-info message + periodic reg    [C4 FW side]
  └─ S15 (GS PR): board/runtime debug page                       [C4 GS side]

Wave 5 (release readiness)
  ├─ S16: macOS packaging + crash-report surface                 [A4]
  └─ S17: Live-target validation document                        [A5]
```

Why this order:
- Wave 1 ships immediately; no firmware PR review cycle
- Wave 2 is blocking for anything that relies on capability truth or new periodic messages — do it as a tight pair
- Wave 3 and 4 can run serially or in parallel once Wave 2 lands; GS work is gated by capability bits published in Wave 2
- Wave 5 is the release wave; does not block feature work

### 19.4 Slice Ledger — Development Item / Completion Signal / Closed-Loop Goal

| # | Development item | Completion signal | Closed-loop goal |
|---|---|---|---|
| S5 ✅ | `AirframePoseCube` component driven by `poseGuide.detectedOrientation` with face-state rendering, heading marker, magnetometer rotating-arrow mode | component rendered on Calibration page, unit tests for orientation→transform mapping, `npm test` / `npm run build` / `cargo test --lib` all green | operator can visually track which airframe side is captured vs next, without reading text orientation labels — **delivered 2026-04-18, 210/210 tests, see hermes S5 completion note** |
| S6 ✅ | Hold-to-start (600 ms ring) on workflow buttons, explicit cancel wired to `MAV_CMD_PREFLIGHT_CALIBRATION(0,…,0)`, auto-focus to matching workflow card `lastResult` on `complete`/`failed` | cancel bridge + command path tested, long-press regression test, focus-behavior regression test, all validation green | full calibration workflow controllable from UI alone — start, monitor, cancel, and review result without context loss — **delivered 2026-04-18, 222/222 vitest + 44/44 cargo, see hermes S6 completion note** |
| S7 🟡 partial | Route-level code splitting for heavy pages (Mission/Parameters/Diagnostics), lazy-load map module, resolve Vite chunk-size warning | `npm run build` produces no chunk-size warning, cold-start bundle smaller than previous main chunk, no page regressions | 8 non-landing pages still lazy (~3–17 kB each, saves on page switch); but the MissionGeoMap lazy-split was REVERTED 2026-04-18 21:45 after the Suspense-backed swap failed to paint the Overview landing map inside the packaged Tauri WebKit WebView. Main chunk is now 1,395 kB (was 1,496 kB pre-S7 → 356 kB post-S7 → 1,395 kB post-hotfix). Follow-up (non-blocking): investigate Tauri WebKit Suspense timing or preload the map chunk at app start. See hermes **S7 regression hotfix** note 2026-04-18 21:45 |
| S8 (FW) ✅ | Add periodic messages to `mavproxy_register_period_msg(MAVPROXY_GCS_CHAN, …)`; audit and prune unsupported capability bits from `AUTOPILOT_VERSION`; populate `flight_custom_version` | firmware edits additive on top of existing dirty state; capabilities bitmask matches real handler set; `HOME_POSITION` now periodic at 1 Hz; `flight_custom_version` carries ASCII `"FMT-2026"` | GS Diagnostics stops showing "waiting" placeholders for firmware-supported metrics — **delivered 2026-04-18; NAV_CONTROLLER_OUTPUT / EKF_STATUS_REPORT / POWER_STATUS deferred as firmware follow-up since their pack_funcs need authoring, tracked explicitly in `protocol-contract.md`** |
| S9 (FW) ✅ | Single-ack-per-request invariant in `COMMAND_INT` branch; replace unconditional trailing `MAV_RESULT_DENIED` with explicit success gate | `mavgcs.c` now uses an `ack_result` variable gated on `mcn_publish` success; single terminal ack call per request | GS action feedback never receives accepted-then-denied double signal — **already landed in firmware's local dirty state; verified against development-plan contract** |
| S10 (GS) ✅ | Send `REQUEST_AUTOPILOT_CAPABILITIES` on heartbeat-discovered transition; accept both `RC_CHANNELS` and `RC_CHANNELS_RAW` in adapter; commit `docs/protocol-contract.md` listing every GS-consumed message with emit rate / channel / degrade-when-absent | session-scoped heartbeat flag + idempotent re-request, `RC_CHANNELS` parity regression test, `protocol-contract.md` committed, 223/223 tests | GS and firmware share one source of truth for which messages are expected; diagnostics never false-claims "unsupported" when a message is simply not periodic — **delivered 2026-04-18, see hermes Wave 2 completion note** |
| S11 (FW) ✅ | `MAV_CMD_DO_VTOL_TRANSITION` handler in `mavgcs.c`, dispatched into vehicle task, phase reflected through `EXTENDED_SYS_STATE` and `STATUSTEXT` | handler present in `handle_mavlink_command`: accepts `MAV_VTOL_STATE_FW` (gcs_set_status_cmd(1)) and `MAV_VTOL_STATE_MC` (gcs_set_status_cmd(0)); responds with `ACCEPTED` on success, `UNSUPPORTED` otherwise | VTOL transition controllable from GCS outside of mission context — **landed via firmware's local dirty state; bench test still pending real-target validation** |
| S12 (GS) ✅ | VTOL page exposes a firmware-support confidence classifier (`confirmed` / `unverified` / `rejected`) based on observed `MAV_CMD_DO_VTOL_TRANSITION` acks instead of a dedicated capability bit (no MAVLink standard exists); gate logic folds recent denials into the same classifier | `classifyVtolTransitionConfidence` + gate + truth-model integration tests (5 new), 233/233 total | operator sees at a glance whether this firmware has actually accepted a transition, not just whether it is VTOL-shaped — **delivered 2026-04-18, see hermes Wave 3 completion note** |
| S13 (GS) ✅ | Virtual RC drawer renders a dedicated arbitration card (`ready` / `contested` / `unknown`) that surfaces firmware's 1 s physical-RC priority window, sourced from `messageFreshness.rcChannelsRaw` | `classifyManualControlArbitration` + gate integration tests (4 new), 233/233 total | operator understands when GCS joystick input is being consumed vs ignored by the aircraft — **delivered 2026-04-18, see hermes Wave 3 completion note** |
| S14 (FW) ✅ (scope pivoted) | Originally: extend `fmt.xml` with structured `FMT_RUNTIME_INFO`. Pivoted to: rotating `NAMED_VALUE_INT` emission under the `frt.*` namespace (`frt.up_s`, `frt.cpu_pct`, `frt.tick_hz`) at 1 Hz on `MAVPROXY_GCS_CHAN`. Structured `FMT_RUNTIME_INFO` (id 12004) is staged in `fmt.xml` with explicit mavgen + `mavproxy_register_period_msg` msgid-widening deferrals | firmware emits rotating frt.* frames; GS backend `parse_named_value_int` / `parse_named_value_float` land with wire-layout unit test; `protocol-contract.md` documents the namespace + deferral | firmware runtime state is observable from GCS without serial shell — **delivered 2026-04-18, 45/45 cargo tests including new `parses_named_value_int_frt_key_with_trailing_nulls`, see hermes S14 completion note for the design-pivot rationale** |
| S15 (GS) ✅ | FMT board/runtime debug surface implementing Phase D scope, consuming S14 fields + `AUTOPILOT_VERSION.flight_custom_version`. Delivered as a new `FMT Runtime` panel on the Diagnostics page (per-metric freshness chips, build tag title, explanatory notes) | `FmtRuntimeSnapshot` state slice + pure `applyFmtRuntimeFromNamedValue` reducer + `buildFmtRuntimeModel` view-model; panel rendered with `live` / `stale` / `unreported` tones; 9 new view-model tests + backend `flight_custom_version` wire-offset assertion | Phase D goal met — FMT-specific surfaces that generic GCS tools cannot expose — **delivered 2026-04-18, 244/244 vitest + 45/45 cargo, see hermes S15 completion note** |
| S16 (GS) 🟡 partial | macOS `.dmg` workflow (unsigned internal distribution), crash log writer + Settings-page surface, `sessionPreferences` schema versioning | S16a ✅ `.app` + `.dmg` bundles build cleanly via `cargo tauri build`; `npm run tauri build` convenience script landed; app installed to `/Applications/Mars Ground Station.app` locally; bundle carries Wave 1–4 features. S16b ⏳ crash log writer + Settings surface + schema versioning + written distribution doc still outstanding | packaged delivery per Phase E goal — **partial 2026-04-18, see hermes S16 partial completion note** |
| S17 (GS) | Written live-target validation procedure covering CUAV WLink / Telemetry Radio / USB FC / TCP Relay including reconnect / timeout / stale-telemetry expectations | doc committed under `docs/`, at least one transport validated end-to-end against hardware | GCS claims are backed by observable field behavior, not just unit tests |

### 19.5 Definition Of Done (Project-Level)

The broader closed-loop effort is complete when all of the following hold simultaneously:

1. `npm test` / `npm run build` / `cargo test --lib` — all green with zero known failures
2. Slice Ledger §19.4 items S5 through S17 are all marked complete in `implementation-checklist.md`
3. `docs/protocol-contract.md` exists and is referenced by the most recent firmware `mavgcs.c` change
4. GCS Diagnostics page shows no `waiting` / `unsupported` marker for any message the firmware does emit periodically
5. A packaged macOS build exists and has been installed by at least one team member other than the author
6. A live-target validation record exists for at least one transport per category (UDP / Serial / TCP)
7. Every stable pre-Wave-1 closed loop (actions, params, mission, calibration, console, overview telemetry, Virtual RC lifecycle) still passes its regression tests

### 19.6 Post-Slice Maintenance Rule

After every slice completes, do three things in order:

1. Update `/Users/stevenajex/FMT/.hermes/plans/` with the slice's validation results (tests passed, files changed, firmware coordination remaining)
2. Edit `implementation-checklist.md` to tick the corresponding Phase checkbox
3. Edit this section's Slice Ledger §19.4 to mark the slice done

Rule: do not write slice-level narrative into this document; keep §19 at strategic granularity and let the hermes plan files carry the per-slice diff and test log.
