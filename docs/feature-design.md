# Mars Ground Station Feature Design

Last Updated: 2026-04-05
Project Root: `/Users/stevenajex/FMT/FMT-Ground-Station`
Firmware Reference: `/Users/stevenajex/FMT/FMT-Firmware`

## Related Docs

- [Development Plan](./development-plan.md): implementation phases, repository structure, and delivery order
- [UI Design](./ui-design.md): visual system, layout patterns, and page wireframes
- [Implementation Checklist](./implementation-checklist.md): current build-out status and phase completion tracking

## 1. Product Positioning

`Mars Ground Station` is designed as a `QGC-compatible engineering workstation` for `FMT-Firmware`, not as a generic consumer drone app.

The product goal is to combine:
- standard GCS workflows
- FMT-specific runtime visibility
- engineering diagnostics and debugging tools

Primary users:
- flight control developers
- field test engineers
- controls and estimation engineers
- integration engineers working on board, sensor, actuator, and telemetry paths

## 2. Feature Design Principles

The feature set is organized around five principles:

1. `Operational first`
- The operator should immediately see whether the vehicle is connectable, controllable, healthy, and mission-ready.

2. `Engineering visible by default`
- Important internal state should be surfaced directly instead of forcing developers to leave the GCS and inspect logs elsewhere.

3. `FMT-aware, not just MAVLink-generic`
- The UI should expose VTOL, diagnostic, and task-routing state that a generic GCS would often hide or flatten.

4. `Progressive realism`
- The system may start with mock-backed UI panels, but every page should have a clear path toward real telemetry-driven behavior.

5. `Single-operator desktop workflow`
- The first target is one vehicle, one operator, one desktop station, with low setup friction.

## 3. Feature Architecture

The ground station feature set is divided into four layers:
- operations layer
- monitoring layer
- engineering layer
- FMT-specific layer

These layers are intentionally overlapping in the UI, but they differ in user intent and data requirements.

## 4. Operations Layer

This layer covers the features a normal GCS operator expects.

### 4.1 Connection Management

Purpose:
- establish a telemetry/control session with one vehicle

Target transports:
- UDP
- serial
- TCP

Current status:
- UDP path is partially real
- serial and TCP are still planned

Expected user-visible functions:
- choose connection profile
- open/close telemetry session
- view link label and session state
- recover cleanly from disconnects

### 4.2 Vehicle State Overview

Purpose:
- provide a fast high-level answer to “what is the vehicle doing now?”

Key visible items:
- mode
- arm state
- battery summary
- GPS summary
- altitude
- speed
- heading
- readiness
- VTOL mode summary

Mapped page:
- `Overview`

### 4.3 Mission Operations

Purpose:
- let operators inspect and eventually control autonomous task execution

Key functions:
- mission list
- current waypoint
- mission progress
- active command
- guidance state
- mission upload/download later

Mapped page:
- `Mission`

### 4.4 Parameter Operations

Purpose:
- expose runtime parameters in a way that is usable during testing

Key functions:
- parameter groups
- search
- change highlighting
- write-safety cues
- later: read/set/refresh protocol

Mapped page:
- `Parameters`

### 4.5 Calibration Operations

Purpose:
- trigger sensor and setup workflows from one place

Target functions:
- gyro calibration
- accelerometer calibration
- magnetometer calibration
- level calibration

Mapped page:
- `Calibration`

## 5. Monitoring Layer

This layer is about live observability.

### 5.1 Navigation State Display

Purpose:
- show how the autopilot is currently guiding the vehicle

Planned and partially implemented items:
- current navigation bearing
- target bearing
- waypoint distance
- cross-track error
- altitude error
- airspeed error
- active mission command

Primary telemetry sources:
- `MISSION_CURRENT`
- `NAV_CONTROLLER_OUTPUT`
- `MISSION_ITEM_REACHED`

Mapped page:
- `Mission`

### 5.2 Two-Dimensional Plan View

Purpose:
- show where the vehicle is relative to its mission path in a quick-to-read planar view

Current state:
- engineering-style 2D mission corridor and waypoint visualization exists

Target evolution:
- real coordinate-driven plan view
- real vehicle marker
- home marker
- active waypoint marker
- planned route polyline

Mapped pages:
- `Overview`
- `Mission`

### 5.3 Trajectory and Motion Visibility

Purpose:
- show whether the vehicle is actually moving as expected

Current implemented data foundations:
- global position
- local position
- relative altitude
- vertical speed
- ground speed
- home distance

Target next step:
- historical track rendering
- position breadcrumb trail
- local-frame motion overlays

Mapped pages:
- `Overview`
- `Mission`

### 5.4 Event Timeline

Purpose:
- give operators and engineers a chronological explanation of what the vehicle and GCS are doing

Current event candidates:
- session events
- mission item reached
- home position locked
- future: promoted `STATUSTEXT` alarms and notices

Mapped pages:
- `Overview`
- possibly later a dedicated event drawer

### 5.5 Diagnostics Monitoring

Purpose:
- surface health and risk state before it becomes a flight issue

Key items:
- estimator health
- failsafe watch items
- CPU / memory / storage
- sensor state summaries
- link-quality related watch state

Mapped page:
- `Diagnostics`

## 6. Engineering Layer

This layer is what makes the product useful to developers and flight-test teams.

### 6.1 Console and Shell Surface

Purpose:
- provide an operator-visible interface to command and diagnostic text workflows

Current state:
- UI exists
- logs and shortcuts exist

Planned state:
- real shell/syscmd execution
- ack-aware command lifecycle
- command history and error surface

Mapped page:
- `Console`

### 6.2 RC and Actuator Visibility

Purpose:
- verify end-to-end input/output behavior during bench and flight testing

Key items:
- RC channels
- input mode
- safety gate
- mixer state
- output enable state
- MAIN/AUX output view

Mapped page:
- `RC / Actuator`

### 6.3 Parameter Diff and Safety Surface

Purpose:
- let engineers quickly see what changed and avoid unsafe edits

Key items:
- changed/default state
- grouped surface by subsystem
- recent changes
- later: diff export/import

Mapped page:
- `Parameters`

### 6.4 Raw Telemetry and Packet Awareness

Purpose:
- preserve access to low-level evidence even while building a high-level GCS

Current state:
- UDP raw packet path exists
- frontend receives packet events
- minimal MAVLink semantic parser exists

Future expansion:
- raw MAVLink inspector
- frame metadata
- source filtering

Mapped pages:
- `Console`
- possibly later `Diagnostics`

## 7. FMT-Specific Layer

This layer is the main differentiator versus generic MAVLink ground stations.

### 7.1 VTOL Runtime Visibility

Purpose:
- expose transition and multi-mode state in a way that is useful for testing

Key items:
- current VTOL mode
- expected VTOL mode
- transition state
- transition progress
- airspeed
- transition gate
- handoff checkpoints

Mapped page:
- `VTOL`

### 7.2 FMT Mission Guidance Surface

Purpose:
- make FMT mission execution easier to debug than in a generic GCS

Key items:
- current waypoint status
- reached waypoint event
- mission progress
- guidance commands from `NAV_CONTROLLER_OUTPUT`

Mapped page:
- `Mission`

### 7.3 FMT Diagnostics and Runtime Health

Purpose:
- expose estimation and runtime failure surfaces in an engineering-friendly way

Current implemented direction:
- `EKF_STATUS_REPORT` drives estimator health and failsafe state

Target future scope:
- richer mode-transition diagnostics
- board/runtime-specific health
- command routing visibility

Mapped pages:
- `Diagnostics`
- later a dedicated FMT debug page

## 8. Current Page-to-Feature Map

### Overview

Primary role:
- fast flight and session overview

Current functional design:
- vehicle summary
- flight state KPIs
- map snapshot
- telemetry cards
- event timeline
- parameter highlights

### Mission

Primary role:
- autonomous task execution workspace

Current functional design:
- mission plan summary
- mission actions
- 2D mission path visualization
- waypoint list
- selected waypoint details
- mission runtime notes
- navigation guidance state

### Parameters

Primary role:
- grouped configuration workspace

Current functional design:
- parameter groups
- search
- highlights
- write safety framing
- recent changes

### Calibration

Primary role:
- setup and sensor workflow triggering

Current functional design:
- workflow cards
- progress
- instructions
- last result visibility

### RC / Actuator

Primary role:
- control path observation

Current functional design:
- RC channel status
- actuator outputs
- safety gate
- mixer status

### Console

Primary role:
- command and low-level event workspace

Current functional design:
- prompt/session summary
- command entry
- shortcuts
- topic monitor concepts
- logs

### Diagnostics

Primary role:
- health and risk dashboard

Current functional design:
- overall health
- estimator health
- resource KPIs
- failsafe watch list
- sensor states

### VTOL

Primary role:
- VTOL-specific test and monitoring surface

Current functional design:
- current/expected mode
- transition state
- transition progress
- airspeed
- pusher state
- transition checklist
- VTOL tuning highlights

### Settings

Primary role:
- station/session configuration

Current functional design:
- profile
- link settings
- logging policy
- session defaults

## 9. Real Telemetry-Backed Functional Coverage

The ground station is not only mock-driven anymore. The following message families are already mapped into real frontend state:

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

This means the feature design is already transitioning from:
- `UI concept`

to:
- `UI backed by live firmware semantics`

## 10. Major Planned Features Not Yet Complete

These are still part of the feature design, but not yet complete in implementation.

### Control and Write-Back
- arm/disarm command path
- mode switching
- takeoff/land/hold/return actions
- parameter read/write protocol
- mission upload/download
- command ack/error UX

### Transport and Runtime
- serial transport
- TCP transport
- connection recovery
- persistent settings

### Visualization
- real 2D map engine
- live vehicle marker from coordinates
- historical track rendering
- richer mission route overlays

### Engineering Workflows
- real shell/syscmd channel
- raw MAVLink inspector
- topic-like monitor tied to actual runtime streams
- board/runtime metadata view

## 11. Recommended Next Feature Priorities

Priority 1:
- promote `STATUSTEXT` into the event timeline
- add parameter protocol support
- add write-path command actions

Priority 2:
- add real mission protocol workflows
- add real 2D map and track rendering
- add serial transport

Priority 3:
- add TCP transport
- add team-ready packaging and persistent settings

## 12. One-Line Summary

The current feature design is for a desktop engineering-grade GCS that combines:
- mission and flight operations
- real-time navigation and state monitoring
- engineering diagnostics and debug surfaces
- FMT-specific VTOL and runtime visibility

The UI shell is broadly designed already, and a growing part of it is now driven by real MAVLink telemetry rather than mock-only state.
