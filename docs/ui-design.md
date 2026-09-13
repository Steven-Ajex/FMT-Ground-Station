# Mars Ground Station UI Design

Last Updated: 2026-04-05
Project Root: `/Users/stevenajex/FMT/FMT-Ground-Station`

## Related Docs

- [Development Plan](./development-plan.md): roadmap, milestones, and implementation sequencing
- [Feature Design](./feature-design.md): product capability map and page-level functional intent
- [Implementation Checklist](./implementation-checklist.md): current execution progress and remaining delivery gaps

## 1. Design Goal

The UI should feel like an engineering workstation for `FMT-Firmware`, not a consumer drone app.

Core design goals:
- fast status recognition
- low operator ambiguity
- strong write-action feedback
- clear separation between normal flight operations and engineering/debug operations
- layout stability across desktop screens

## 2. Visual Direction

### Style Keywords
- industrial
- precise
- dense but readable
- avionics-inspired
- engineering dashboard

### Color System
- background: deep slate / charcoal
- primary panels: slightly lighter neutral surfaces
- accent 1: cyan for live telemetry
- accent 2: amber for warnings
- accent 3: green for healthy / armed-ready states
- accent 4: red for dangerous actions and critical alerts

Suggested palette:
- `--bg-0: #0b1220`
- `--bg-1: #111827`
- `--bg-2: #1f2937`
- `--line: #334155`
- `--text-0: #e5eefc`
- `--text-1: #94a3b8`
- `--accent-info: #22d3ee`
- `--accent-good: #22c55e`
- `--accent-warn: #f59e0b`
- `--accent-bad: #ef4444`
- `--accent-link: #60a5fa`

### Typography
- numbers and telemetry: `IBM Plex Mono` or `JetBrains Mono`
- headings and labels: `IBM Plex Sans` or `Space Grotesk`

### Motion
- minimal
- use state transitions only for:
  - connection state changes
  - command pending/success/failure
  - stale data indicators

## 3. Global App Layout

```text
+----------------------------------------------------------------------------------------------------------------------+
| Top Bar                                                                                                              |
| Mars Ground Station | Vehicle: VTOL-01 | Link: UDP 14550 | Mode: POSCTL | Armed: STANDBY | Battery: 22.8V | Time   |
+----------------------+------------------------------------------------------------------------------------------------+
| Left Nav             | Main Content                                                                                   |
|                      |                                                                                                |
|  Overview            |                                                                                                |
|  Mission             |                                                                                                |
|  Parameters          |                                                                                                |
|  Calibration         |                                                                                                |
|  RC / Actuator       |                                                                                                |
|  Console             |                                                                                                |
|  Diagnostics         |                                                                                                |
|  VTOL                |                                                                                                |
|  Settings            |                                                                                                |
|                      |                                                                                                |
+----------------------+------------------------------------------------------------------------------------------------+
| Status Bar: Heartbeat age | Packet loss | Ack queue | Param sync | Mission sync | Recording/log state                    |
+----------------------------------------------------------------------------------------------------------------------+
```

## 4. Page Map

- `Overview`
- `Mission`
- `Parameters`
- `Calibration`
- `RC / Actuator`
- `Console`
- `Diagnostics`
- `VTOL`
- `Settings`

## 5. Top Bar Design

Purpose:
- provide always-visible operational state
- avoid requiring the user to switch pages to answer basic "is the vehicle healthy?" questions

Contents:
- app title
- active vehicle name / sysid
- connection profile
- heartbeat freshness
- arm state
- current mode
- battery summary
- GPS fix
- quick actions

Quick action cluster:
- `Connect / Disconnect`
- `Arm / Disarm`
- `Hold`
- `Return`

Behavior:
- dangerous actions require confirmation dialog
- stale telemetry causes affected badge to fade and show age

## 6. Overview Page

### Purpose
- one-screen operational awareness
- first screen after connect

### Layout

```text
+----------------------------------------------------------------------------------------------------------------------+
| Overview                                                                                                             |
+--------------------------------------+------------------------------------------+------------------------------------+
| Flight State Card                    | Artificial Horizon / Attitude            | Map Snapshot / Home / Target       |
| Mode                                 | Roll / Pitch / Yaw                       | Vehicle marker                     |
| Arm status                           | Heading                                  | Home marker                        |
| Mission state                        | Climb / descent                          | Mini path view                     |
+--------------------------------------+------------------------------------------+------------------------------------+
| Battery / Power                      | GPS / Position                           | Velocity / Altitude                |
| Voltage                              | Lat / Lon / Alt                          | Ground speed                       |
| Current                              | Fix type                                 | Vertical speed                     |
| Remaining                            | Satellites                               | Relative altitude                  |
+--------------------------------------+------------------------------------------+------------------------------------+
| Quick Actions                                                                                                        |
| [Arm] [Disarm] [Takeoff] [Land] [Hold] [Return] [Mission] [Offboard]                                                |
+----------------------------------------------------------------------------------------------------------------------+
| Event Timeline / Alert Feed                                                                                          |
+----------------------------------------------------------------------------------------------------------------------+
```

### Key Widgets
- `Flight State Card`
- `Power Card`
- `GPS Card`
- `Attitude Widget`
- `Mini Map`
- `Quick Actions`
- `Event Timeline`

## 7. Mission Page

### Purpose
- mission planning and execution review

### Layout

```text
+----------------------------------------------------------------------------------------------------------------------+
| Mission                                                                                                              |
+-------------------------------------------------------------+--------------------------------------------------------+
| Map Canvas                                                  | Mission List                                           |
|                                                             | # | Type     | Lat/Lon/Alt | Action | Status           |
|                                                             |                                                    |
|                                                             | [Add WP] [Delete] [Move Up] [Move Down]            |
|                                                             | [Upload] [Download] [Clear] [Validate]             |
+-------------------------------------------------------------+--------------------------------------------------------+
| Mission Detail Panel                                                                                                 |
| Selected Item: Waypoint 4 | Position | Altitude | Acceptance Radius | Command Params                                 |
+----------------------------------------------------------------------------------------------------------------------+
```

### Important Interaction Rules
- edits stay local until user presses `Upload`
- mission validation runs before upload
- upload result is confirmed by ack / response, not only local state

## 8. Parameters Page

### Purpose
- daily tuning and inspection workbench

### Layout

```text
+----------------------------------------------------------------------------------------------------------------------+
| Parameters                                                                                                           |
+---------------------------+----------------------------------------------------------+-------------------------------+
| Group Tree                | Parameter Table                                          | Detail / Edit Panel           |
| INS                       | Name            Value      Default    Status             | Group: CONTROL                |
| FMS                       | ROLL_P          4.20       4.00      changed            | Name: ROLL_P                  |
| CONTROL                   | ROLL_D          0.03       0.03      default            | Type: float                   |
| POWER                     | ...                                                      | Current: 4.20                 |
| CALIB                     |                                                          | Default: 4.00                 |
| ...                       |                                                          | Description / notes           |
+---------------------------+----------------------------------------------------------+-------------------------------+
| Search | Filter changed | Filter defaults | [Read All] [Refresh Group] [Apply Pending] [Restore Default]           |
+----------------------------------------------------------------------------------------------------------------------+
| Pending Change Tray                                                                                                |
| CONTROL.ROLL_P: 4.00 -> 4.20 | CONTROL.PITCH_P: 4.00 -> 4.15                                                   |
+----------------------------------------------------------------------------------------------------------------------+
```

### Must-Have States
- synced
- dirty local edit
- pending write
- write success
- write failed
- stale

## 9. Calibration Page

### Purpose
- safe guided calibration workflows

### Layout

```text
+----------------------------------------------------------------------------------------------------------------------+
| Calibration                                                                                                         |
+--------------------------------------+------------------------------------------+------------------------------------+
| Gyro                                 | Accelerometer                            | Magnetometer                       |
| Status                               | Status                                   | Status                             |
| Instructions                         | Instructions                             | Instructions                       |
| [Start]                              | [Start]                                  | [Start]                            |
+--------------------------------------+------------------------------------------+------------------------------------+
| Level Calibration                    | Current Progress                         | Result / Log                       |
| [Start]                              | step indicator                           | success/fail detail                |
+----------------------------------------------------------------------------------------------------------------------+
```

### Design Rule
- every calibration card must explain what the operator needs to do physically
- a command should never launch with no visible workflow state
- during the final Apple-style visual pass, calibration should receive a dedicated animation design for workflow start, pose/orientation guidance, progress capture, and completion/failure feedback
- calibration animation must improve physical guidance clarity rather than add decorative motion

## 10. RC / Actuator Page

### Purpose
- quickly verify end-to-end command and output behavior

### Layout

```text
+----------------------------------------------------------------------------------------------------------------------+
| RC / Actuator                                                                                                       |
+-------------------------------------------------------------+--------------------------------------------------------+
| RC Channels                                                 | Actuator Outputs                                       |
| CH1  ████████░░                                             | OUT1 ██████░░░░                                        |
| CH2  ██████░░░░                                             | OUT2 ███████░░░                                        |
| CH3  █████████░                                             | OUT3 █████░░░░░                                        |
| ...                                                         | ...                                                    |
+-------------------------------------------------------------+--------------------------------------------------------+
| Context                                                                                                             |
| Input source | Current mode | Control state | Safety interlocks | Optional motor/servo test gate                     |
+----------------------------------------------------------------------------------------------------------------------+
```

### Safety Rule
- actuator test controls must be disabled by default
- entering test mode requires a separate safety confirmation

## 11. Console Page

### Purpose
- expose engineering workflows that do not fit normal operator UI

### Layout

```text
+----------------------------------------------------------------------------------------------------------------------+
| Console                                                                                                             |
+--------------------------------------------+-----------------------------------------------------------------+
| Command Shortcuts                          | Shell Output                                                    |
| [param list] [mcn status] [mlog status]    | > param list CONTROL                                             |
| [task list] [reboot] [act status]          | ...                                                              |
+--------------------------------------------+-----------------------------------------------------------------+
| Input Line                                                                                                          |
| >                                                                                                                    |
+----------------------------------------------------------------------------------------------------------------------+
| Raw MAVLink / Ack Monitor                                                                                           |
+----------------------------------------------------------------------------------------------------------------------+
```

## 12. Diagnostics Page

### Purpose
- central engineering health panel

### Layout

```text
+----------------------------------------------------------------------------------------------------------------------+
| Diagnostics                                                                                                         |
+--------------------------------------+------------------------------------------+------------------------------------+
| Link Health                          | Sensor Health                            | Runtime Health                     |
| packet loss                          | imu / mag / baro / gps                   | heartbeat age                      |
| round trip                           | freshness                                | cpu usage                          |
| ack backlog                          | status flags                             | task/runtime indicators            |
+--------------------------------------+------------------------------------------+------------------------------------+
| Data Path Health                                                                                                    |
| sensor -> INS -> FMS -> control -> actuator                                                                         |
| each stage should show freshness, status, and last update                                                           |
+----------------------------------------------------------------------------------------------------------------------+
```

## 13. VTOL Page

### Purpose
- give VTOL-specific observability not handled well by generic GCS screens

### Layout

```text
+----------------------------------------------------------------------------------------------------------------------+
| VTOL                                                                                                                |
+--------------------------------------+------------------------------------------+------------------------------------+
| Current VTOL State                   | Transition Context                       | Flight Context                     |
| Multicopter / ForwardTrans / ...     | transition request                       | mode                               |
| ext_state                            | duration                                 | altitude                           |
| state age                            | gating conditions                        | airspeed                           |
+--------------------------------------+------------------------------------------+------------------------------------+
| VTOL Parameters                                                                                                     |
| MC_* group | FW_* group | transition-specific biases | servo outputs                                                |
+----------------------------------------------------------------------------------------------------------------------+
```

### Important Constraint
- until firmware-side transition control is fully verified, this page should bias toward visibility and diagnostics rather than optimistic direct control buttons

## 14. Settings Page

Sections:
- connection profiles
- stream rates
- units
- map options
- theme
- advanced developer toggles

## 15. Responsive Rules

Desktop-first design:
- optimized for 1440px and up
- acceptable at 1280px
- below 1100px, side panels should collapse

Tablet support:
- optional later
- not required for version `0.1`

## 16. Component Priority List

Must build first:
- app shell
- top bar
- status badges
- quick actions
- telemetry cards
- parameter table
- command result toast

Should build second:
- attitude widget
- mini map
- mission editor
- calibration cards
- RC/actuator bars

Can build later:
- richer 3D visualization
- advanced chart workbench
- multi-vehicle layout

## 17. Suggested Design Artifacts To Produce Next

1. high-fidelity overview mockup
2. high-fidelity parameter page mockup
3. mission page interaction flow
4. component library tokens
5. command/ack UX spec
