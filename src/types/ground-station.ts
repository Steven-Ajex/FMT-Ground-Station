export type Tone = 'neutral' | 'info' | 'good' | 'warn' | 'bad'

export type NavItem =
  | 'Overview'
  | 'Mission'
  | 'Parameters'
  | 'Calibration'
  | 'RC / Actuator'
  | 'Console'
  | 'Diagnostics'
  | 'Settings'

export interface VehicleSummary {
  vehicleName: string
  discovered: boolean
  linkLabel: string
  mode: string
  armState: string
  firmwareLabel: string
  boardLabel: string
  batteryLabel: string
  gpsLabel: string
  heartbeatAgeMs: number
  missionStatus: string
  readiness: string
  vtolState: string
  mavType: number | null
  mavTypeLabel: string
}

export interface FlightDynamics {
  rollDeg: number
  pitchDeg: number
  yawDeg: number
  headingDeg: number
  groundSpeed: number
  verticalSpeed: number
  relativeAltitude: number
}

export interface PowerTelemetry {
  voltage: number
  current: number
  remainingPercent: number
  cellsLabel: string
}

export interface GpsTelemetry {
  lat: number
  lon: number
  alt: number
  satellites: number
  homeValid: boolean
  homeDistanceM: number
  homeLat: number | null
  homeLon: number | null
  homeAlt: number | null
  track: Array<{
    lat: number
    lon: number
  }>
}

export interface LinkHealth {
  packetLossPercent: number
  roundTripMs: number
  ackPending: number
  telemetryStable: boolean
  sessionState: 'connecting' | 'connected' | 'degraded' | 'disconnected'
  vehicleDiscoveryState: 'searching' | 'discovered' | 'stale'
  reconnectAttempt: number
  lastError: string
  radioRssi: number
  radioRemoteRssi: number
  radioNoise: number
  radioRemoteNoise: number
  radioTxBuffer: number
  radioRxErrors: number
  radioFixedCount: number
  timeSyncActive: boolean
  timeSyncSkewMs: number
  fcBootTimeMs: number
  fcUnixTimeLabel: string
  fcUnixTimeValid: boolean
}

export interface CapabilitySnapshot {
  autopilotVersionReceived: boolean
  capabilityBitsHex: string
  hasMissionInt: boolean
  hasParamFloat: boolean
  hasFtp: boolean
  hasMavlink2: boolean
}

export type MessageFreshness = Partial<Record<string, number>>

export type OperationFeedbackStatus = 'idle' | 'pending' | 'accepted' | 'rejected' | 'timeout'

export interface OperationFeedback {
  status: OperationFeedbackStatus
  label: string
  detail: string
  updatedAt: string
}

export interface VehicleActionFeedback {
  status: 'idle' | 'pending' | 'accepted' | 'rejected' | 'timeout'
  actionId: string | null
  label: string
  detail: string
  updatedAt: string
  ackCommandId: number | null
  expectedMode: string | null
  expectedArmState: string | null
  expectedVtolState: string | null
  requestId: number
}

export interface ParameterHighlight {
  name: string
  value: string
  status: 'changed' | 'pending' | 'default'
}

export interface ParameterRecord {
  name: string
  value: string
  unit: string
  status: 'changed' | 'pending' | 'default' | 'volatile'
  range: string
  source: string
  notes: string
  defaultValue?: string
  readOnly?: boolean
}

export interface ParameterGroupSection {
  name: string
  summary: string
  syncState: 'synced' | 'pending' | 'changed'
  records: ParameterRecord[]
}

export interface MissionWaypoint {
  id: string
  index: number
  type: 'TAKEOFF' | 'WAYPOINT' | 'LOITER' | 'VTOL_TRANSITION' | 'LAND'
  lat: number
  lon: number
  alt: number
  action: string
  status: 'complete' | 'active' | 'queued'
  acceptanceRadius: number
  etaSec: number
}

export interface MissionSnapshot {
  planName: string
  syncState: 'synced' | 'dirty' | 'pending'
  currentWaypointId: string
  totalDistanceKm: number
  progressPercent: number
  estimatedTimeMin: number
  activeCommand: string
  guidance: {
    navRollDeg: number
    navPitchDeg: number
    navBearingDeg: number
    targetBearingDeg: number
    waypointDistanceM: number
    altitudeErrorM: number
    airspeedErrorMps: number
    crossTrackErrorM: number
  }
  waypoints: MissionWaypoint[]
}

export interface MissionTransferStatus {
  active: boolean
  direction: 'idle' | 'upload' | 'download'
  completed: number
  total: number
  phase: string
}

export interface MissionGuardState {
  active: boolean
  reason: 'none' | 'download-overwrite' | 'leave-page'
  pendingPage: NavItem | null
  title: string
  detail: string
}

export interface MissionValidationItem {
  level: 'info' | 'warn'
  text: string
}

export interface MissionValidationState {
  status: 'idle' | 'valid' | 'warn' | 'invalid'
  summary: string
  checkedAt: string
  items: MissionValidationItem[]
}

export interface MissionDiffItem {
  level: 'info' | 'warn'
  text: string
}

export interface MissionDiffRow {
  index: number
  status: 'same' | 'changed' | 'local-only' | 'vehicle-only'
  localLabel: string
  vehicleLabel: string
  fieldDiffs: MissionDiffFieldDiff[]
}

export interface MissionDiffFieldDiff {
  key: 'type' | 'lat' | 'lon' | 'alt' | 'action' | 'acceptanceRadius'
  label: string
  localValue: string
  vehicleValue: string
}

export interface MissionDiffState {
  status: 'idle' | 'same' | 'changed'
  summary: string
  comparedAt: string
  canRestore: boolean
  items: MissionDiffItem[]
  rows: MissionDiffRow[]
}

export interface RcChannel {
  name: string
  value: number
  normalized: number
  trim: number
  source: 'pilot' | 'gcs'
}

export interface ActuatorOutput {
  name: string
  value: number
  normalized: number
  bus: 'MAIN' | 'AUX'
  functionLabel: string
  status: 'armed' | 'standby' | 'limited'
}

export type VirtualControlStreamState = 'idle' | 'starting' | 'streaming' | 'stopping' | 'error' | 'timeout'

export interface VirtualControlSnapshot {
  enabled: boolean
  streamState: VirtualControlStreamState
  roll: number
  pitch: number
  throttle: number
  yaw: number
  rateHz: number
  statusDetail: string
  lastError: string | null
  lastStopReason: string | null
  lastSentAt: string
  lastStopAt: string
}

export interface RcActuatorSnapshot {
  rcLinkState: 'healthy' | 'degraded'
  inputMode: 'manual' | 'assisted' | 'offboard'
  safetyGate: string
  mixerState: string
  outputsEnabled: boolean
  rcChannels: RcChannel[]
  actuatorOutputs: ActuatorOutput[]
  virtualControl: VirtualControlSnapshot
}

export interface ConsoleLogEntry {
  id: string
  time: string
  level: 'info' | 'warn' | 'error' | 'debug'
  source: string
  text: string
}

export interface ConsoleShortcut {
  label: string
  command: string
  category: 'system' | 'param' | 'topic' | 'actuator'
}

export interface ConsoleCommandStatus {
  state: 'idle' | 'running' | 'ok' | 'error'
  label: string
  detail: string
  updatedAt: string
}

export interface ConsoleRetryAction {
  kind: 'command'
  command: string
}

export interface ConsoleSnapshot {
  prompt: string
  connectionState: 'ready' | 'busy' | 'degraded'
  sessionStage: 'offline' | 'link-ready' | 'vehicle-ready'
  lastCommand: string
  ackState: 'idle' | 'pending' | 'ok'
  activeEchoTopic: string | null
  pausedEchoTopic: string | null
  commandHistory: string[]
  commandStatus: ConsoleCommandStatus
  retryAction: ConsoleRetryAction | null
  logFrozen: boolean
  frozenLogs: ConsoleLogEntry[]
  frozenTranscript: ConsoleLogEntry[]
  logSourceFilter: string
  topicMonitor: string[]
  shortcuts: ConsoleShortcut[]
  logs: ConsoleLogEntry[]
  transcript: ConsoleLogEntry[]
}

export interface VtolTransitionCheckpoint {
  label: string
  status: 'complete' | 'active' | 'queued'
  detail: string
}

export interface VtolSnapshot {
  lastRequestedMode: 'Multicopter' | 'Fixwing' | null
  currentMode: 'Multicopter' | 'Transition Forward' | 'Fixwing' | 'Transition Backward'
  expectedMode: 'Multicopter' | 'Fixwing'
  transitionState: 'idle' | 'forward' | 'backward'
  transitionProgressPercent: number
  airspeed: number
  pusherThrottle: number
  transitionGate: string
  capability: {
    mavTypeIsVtol: boolean
    extendedSysStateSeen: boolean
  }
  lastAckAttempt: {
    actionId: 'vtol-transition' | 'vtol-retransition' | null
    result: 'accepted' | 'temporarily_rejected' | 'denied' | 'failed' | 'timeout' | null
    at: number | null
  }
  operatorOverride: {
    armed: boolean
    armedAt: number | null
  }
  checkpoints: VtolTransitionCheckpoint[]
  tuningHighlights: Array<{
    name: string
    value: string
    domain: 'MC' | 'FW' | 'TRANS'
  }>
}

export interface DiagnosticsSensorStatus {
  name: string
  state: 'healthy' | 'warning' | 'fault'
  updateHz: number
  detail: string
}

export interface DiagnosticsFlag {
  name: string
  state: 'clear' | 'watch' | 'active'
  detail: string
}

export interface DiagnosticsSnapshot {
  overallHealth: 'healthy' | 'watch' | 'fault'
  estimatorHealth: string
  dataLatencyMs: number
  cpuLoadPercent: number
  memoryPercent: number
  storagePercent: number
  logicRailVoltageV: number
  servoRailVoltageV: number
  powerFlagsLabel: string
  sensors: DiagnosticsSensorStatus[]
  failsafes: DiagnosticsFlag[]
}

/**
 * FMT-specific runtime metrics sourced from `AUTOPILOT_VERSION.flight_custom_version`
 * plus the rotating `frt.*` NAMED_VALUE_INT namespace (id 252). See
 * `docs/protocol-contract.md` `FMT runtime info namespace` for the contract.
 * `receivedAt[key]` is the millisecond timestamp of the most recent frame
 * carrying that key; null means no frame observed yet this session.
 */
export interface FmtRuntimeSnapshot {
  buildTag: string | null
  upSeconds: number | null
  cpuPercent: number | null
  tickHz: number | null
  receivedAt: {
    buildTag: number | null
    upSeconds: number | null
    cpuPercent: number | null
    tickHz: number | null
  }
}

export type CalibrationWorkflowName = 'Gyro' | 'Accelerometer' | 'Magnetometer' | 'Level'

export type CalibrationStage =
  | 'idle'
  | 'dispatching'
  | 'awaiting-progress'
  | 'hold-still'
  | 'reposition'
  | 'complete'
  | 'failed'

export interface CalibrationWorkflow {
  name: CalibrationWorkflowName
  status: 'ready' | 'in_progress' | 'complete' | 'attention'
  progressPercent: number
  instruction: string
  lastResult: string
}

export interface CalibrationPoseGuide {
  detectedOrientation: string
  completedOrientations: string[]
  nextInstruction: string
}

export interface CalibrationSession {
  workflow: string
  stage: CalibrationStage
  stageLabel: string
  stageDetail: string
  progressPercent: number
  lastText: string
  waitingForOperatorMotion: boolean
  activeOrientation: string
  completedOrientations: string[]
}

export interface CalibrationSnapshot {
  activeWorkflow: string
  vehicleSafeToCalibrate: boolean
  poseGuide: CalibrationPoseGuide
  workflows: CalibrationWorkflow[]
  session: CalibrationSession
}

export interface SettingEntry {
  name: string
  value: string
  category: 'link' | 'ui' | 'logging' | 'session'
  detail: string
}

export interface SettingsSnapshot {
  activeProfile: string
  themeMode: string
  loggingPolicy: string
  links: string[]
  entries: SettingEntry[]
}

export interface TimelineEvent {
  id: string
  time: string
  level: 'info' | 'good' | 'warn'
  text: string
}

export interface GroundStationState {
  activePage: NavItem
  vehicle: VehicleSummary
  vehicleActionFeedback: VehicleActionFeedback
  flight: FlightDynamics
  power: PowerTelemetry
  gps: GpsTelemetry
  link: LinkHealth
  capabilities: CapabilitySnapshot
  messageFreshness: MessageFreshness
  parameterFeedback: OperationFeedback
  calibrationFeedback: OperationFeedback
  waypointCount: number
  mission: MissionSnapshot
  missionFeedback: OperationFeedback
  missionTransfer: MissionTransferStatus
  missionGuard: MissionGuardState
  missionValidation: MissionValidationState
  missionDiff: MissionDiffState
  rcActuator: RcActuatorSnapshot
  console: ConsoleSnapshot
  vtol: VtolSnapshot
  diagnostics: DiagnosticsSnapshot
  fmtRuntime: FmtRuntimeSnapshot
  calibration: CalibrationSnapshot
  settings: SettingsSnapshot
  parameterSyncPercent: number
  missionSyncLabel: string
  recorderState: string
  parameterHighlights: ParameterHighlight[]
  parameterGroups: ParameterGroupSection[]
  timeline: TimelineEvent[]
}
