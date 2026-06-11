import type { GroundStationState } from '../types/ground-station'
import { resolveEffectiveStatus } from './parameters'

function formatVehicleDiscoveryLabel(state: GroundStationState) {
  switch (state.link.vehicleDiscoveryState) {
    case 'discovered':
      return 'Vehicle live'
    case 'stale':
      return 'Vehicle stale'
    default:
      return 'Awaiting heartbeat'
  }
}

export function countChangedParameters(state: GroundStationState) {
  return state.parameterGroups.reduce(
    (sum, group) =>
      sum + group.records.filter((record) => resolveEffectiveStatus(record) === 'changed').length,
    0,
  )
}

export function countPendingParameters(state: GroundStationState) {
  return state.parameterGroups.reduce(
    (sum, group) =>
      sum + group.records.filter((record) => resolveEffectiveStatus(record) === 'pending').length,
    0,
  )
}

export function buildPrimaryStats(state: GroundStationState) {
  return [
    {
      label: 'Vehicle',
      value: state.vehicle.discovered ? state.vehicle.vehicleName : 'Searching…',
      tone: state.vehicle.discovered ? 'info' : 'warn',
    },
    {
      label: 'Link',
      value: `${state.vehicle.linkLabel} / ${state.link.sessionState}`,
      tone:
        state.link.sessionState === 'connected'
          ? 'good'
          : state.link.sessionState === 'connecting'
            ? 'info'
            : 'warn',
    },
    {
      label: 'Discovery',
      value: formatVehicleDiscoveryLabel(state),
      tone:
        state.link.vehicleDiscoveryState === 'discovered'
          ? 'good'
          : state.link.vehicleDiscoveryState === 'stale'
            ? 'warn'
            : 'info',
    },
    { label: 'Mode', value: state.vehicle.discovered ? state.vehicle.mode : '--', tone: 'info' },
    {
      label: 'Arm',
      value: state.vehicle.discovered ? state.vehicle.armState : 'UNKNOWN',
      tone: state.vehicle.armState === 'ARMED' ? 'good' : 'warn',
    },
    { label: 'Battery', value: state.vehicle.batteryLabel, tone: 'good' },
    { label: 'GPS', value: state.vehicle.gpsLabel, tone: 'good' },
  ]
}

export function buildQuickActions(state: GroundStationState) {
  const vehicleReady = state.link.vehicleDiscoveryState === 'discovered'
  const pendingActionId = state.vehicleActionFeedback.status === 'pending'
    ? state.vehicleActionFeedback.actionId
    : null
  const hasPendingAction = pendingActionId !== null
  const linkActionLabel =
    state.link.sessionState === 'connected'
      ? 'Disconnect'
      : state.link.sessionState === 'connecting'
        ? 'Connecting…'
        : 'Connect'

  return [
    {
      id: 'link',
      label: linkActionLabel,
      tone: 'primary',
      disabled: state.link.sessionState === 'connecting' || hasPendingAction,
    },
    {
      id: 'arm-toggle',
      label:
        pendingActionId === 'arm-toggle'
          ? `${state.vehicle.armState === 'ARMED' ? 'Disarm' : 'Arm'}…`
          : state.vehicle.armState === 'ARMED'
            ? 'Disarm'
            : 'Arm',
      tone: 'danger',
      disabled: hasPendingAction || !vehicleReady,
    },
    {
      id: 'takeoff',
      label: pendingActionId === 'takeoff' ? 'Takeoff…' : 'Takeoff',
      tone: 'primary',
      disabled: hasPendingAction || !vehicleReady,
    },
    {
      id: 'land',
      label: pendingActionId === 'land' ? 'Land…' : 'Land',
      tone: 'muted',
      disabled: hasPendingAction || !vehicleReady,
    },
    {
      id: 'hold',
      label: pendingActionId === 'hold' ? 'Hold…' : 'Hold',
      tone: 'muted',
      disabled: hasPendingAction || !vehicleReady,
    },
    {
      id: 'return',
      label: pendingActionId === 'return' ? 'Return…' : 'Return',
      tone: 'muted',
      disabled: hasPendingAction || !vehicleReady,
    },
  ]
}

export function buildSidebarHealth(
  state: GroundStationState,
  changedCount: number,
) {
  switch (state.activePage) {
    case 'Parameters':
      return {
        label: 'Parameter Health',
        metrics: [
          { label: 'Changed rows', value: String(changedCount) },
          { label: 'Sync progress', value: `${state.parameterSyncPercent}%` },
          { label: 'Groups', value: String(state.parameterGroups.length) },
        ],
      }
    case 'Calibration':
      return {
        label: 'Calibration',
        metrics: [
          { label: 'Workflow', value: state.calibration.activeWorkflow },
          {
            label: 'Safe',
            value: state.calibration.vehicleSafeToCalibrate ? 'yes' : 'no',
          },
          { label: 'Steps', value: String(state.calibration.workflows.length) },
        ],
      }
    case 'Mission':
      return {
        label: 'Mission Health',
        metrics: [
          { label: 'Progress', value: `${state.mission.progressPercent}%` },
          { label: 'Active WP', value: state.mission.currentWaypointId.toUpperCase() },
          { label: 'Sync', value: state.mission.syncState },
        ],
      }
    case 'RC / Actuator':
      return {
        label: 'I/O Health',
        metrics: [
          { label: 'RC link', value: state.rcActuator.rcLinkState },
          {
            label: 'Outputs',
            value: state.rcActuator.outputsEnabled ? 'enabled' : 'standby',
          },
          { label: 'Mixer', value: state.rcActuator.inputMode },
        ],
      }
    case 'Console':
      return {
        label: 'Console Health',
        metrics: [
          { label: 'Session', value: state.console.sessionStage },
          { label: 'Ack state', value: state.console.ackState },
          { label: 'Topics', value: String(state.console.topicMonitor.length) },
        ],
      }
    case 'VTOL':
      return {
        label: 'VTOL Health',
        metrics: [
          { label: 'Mode', value: state.vtol.currentMode },
          { label: 'Target', value: state.vtol.expectedMode },
          { label: 'Progress', value: `${state.vtol.transitionProgressPercent}%` },
        ],
      }
    case 'Diagnostics':
      return {
        label: 'Diagnostics',
        metrics: [
          { label: 'Health', value: state.diagnostics.overallHealth },
          { label: 'Sensors', value: String(state.diagnostics.sensors.length) },
          { label: 'Failsafes', value: String(state.diagnostics.failsafes.length) },
        ],
      }
    case 'Settings':
      return {
        label: 'Settings',
        metrics: [
          { label: 'Profile', value: state.settings.activeProfile },
          { label: 'Theme', value: state.settings.themeMode },
          { label: 'Links', value: String(state.settings.links.length) },
        ],
      }
    default:
      return {
        label: 'Link Health',
        metrics: [
          {
            label: 'Packet loss',
            value: `${state.link.packetLossPercent.toFixed(1)}%`,
          },
          { label: 'Round trip', value: `${state.link.roundTripMs} ms` },
          { label: 'Ack queue', value: `${state.link.ackPending} pending` },
          { label: 'Reconnect', value: `${state.link.reconnectAttempt}` },
        ],
      }
  }
}

export function buildFooterStatus(state: GroundStationState) {
  return [
    `Heartbeat ${state.vehicle.heartbeatAgeMs} ms`,
    state.link.telemetryStable ? 'Transport healthy' : `Transport ${state.link.sessionState}`,
    formatVehicleDiscoveryLabel(state),
    `Param sync ${state.parameterSyncPercent}%`,
    state.missionSyncLabel,
    state.recorderState,
  ]
}

/* ------------------------------------------------------------------ */
/* Unified shell (icon rail + slim header + status bar)                */
/* ------------------------------------------------------------------ */

export interface HeaderStatusItem {
  id: 'vehicle' | 'mode' | 'arm' | 'battery' | 'gps' | 'link'
  label: string
  value: string
  tone: 'good' | 'warn' | 'info' | 'neutral'
  title: string
}

/** Compact single-row status cluster for the header. Covers the same facts
 * as buildPrimaryStats (vehicle, link, discovery, mode, arm, battery, gps)
 * in icon-chip form. */
export function buildHeaderStatus(state: GroundStationState): HeaderStatusItem[] {
  const discoveryLabel = formatVehicleDiscoveryLabel(state)

  return [
    {
      id: 'vehicle',
      label: 'Vehicle',
      value: state.vehicle.discovered ? state.vehicle.vehicleName : 'Searching…',
      tone: state.vehicle.discovered ? 'good' : 'warn',
      title: `${discoveryLabel} — heartbeat ${state.vehicle.heartbeatAgeMs} ms`,
    },
    {
      id: 'mode',
      label: 'Mode',
      value: state.vehicle.discovered ? state.vehicle.mode : '--',
      tone: 'info',
      title: 'Flight mode reported by HEARTBEAT',
    },
    {
      id: 'arm',
      label: 'Arm',
      value: state.vehicle.discovered ? state.vehicle.armState : 'UNKNOWN',
      tone: state.vehicle.armState === 'ARMED' ? 'warn' : 'neutral',
      title: 'Arm state reported by HEARTBEAT',
    },
    {
      id: 'battery',
      label: 'Battery',
      value: state.vehicle.batteryLabel,
      tone: 'good',
      title: `Bus ${state.power.voltage.toFixed(1)} V · ${state.power.current.toFixed(1)} A`,
    },
    {
      id: 'gps',
      label: 'GPS',
      value: state.vehicle.gpsLabel,
      tone: 'good',
      title: `Satellites and fix from GPS_RAW_INT`,
    },
    {
      id: 'link',
      label: 'Link',
      value: `${state.vehicle.linkLabel} · ${state.link.sessionState}`,
      tone:
        state.link.sessionState === 'connected'
          ? 'good'
          : state.link.sessionState === 'connecting'
            ? 'info'
            : 'warn',
      title: `${discoveryLabel} — loss ${state.link.packetLossPercent.toFixed(1)}% · RTT ${state.link.roundTripMs} ms`,
    },
  ]
}

export interface HeaderModeOption {
  id:
    | 'mode-manual'
    | 'mode-stabilize'
    | 'mode-altitude'
    | 'mode-position'
    | 'mode-mission'
    | 'mode-offboard'
  label: string
}

export const HEADER_MODE_OPTIONS: HeaderModeOption[] = [
  { id: 'mode-manual', label: 'Manual' },
  { id: 'mode-stabilize', label: 'Stabilize' },
  { id: 'mode-altitude', label: 'Altitude' },
  { id: 'mode-position', label: 'Position' },
  { id: 'mode-mission', label: 'Mission' },
  { id: 'mode-offboard', label: 'Offboard' },
]

/** Map the heartbeat mode label to the matching mode quick-action id, or null
 * when the vehicle is in a mode without a direct shortcut (AUTO RTL, …). */
export function resolveActiveModeOption(modeLabel: string): HeaderModeOption['id'] | null {
  switch (modeLabel) {
    case 'MANUAL':
      return 'mode-manual'
    case 'STABILIZED':
    case 'STABILIZE':
      return 'mode-stabilize'
    case 'ALTCTL':
    case 'ALTITUDE':
      return 'mode-altitude'
    case 'POSCTL':
    case 'POSITION':
      return 'mode-position'
    case 'AUTO MISSION':
    case 'MISSION':
      return 'mode-mission'
    case 'OFFBOARD':
      return 'mode-offboard'
    default:
      return null
  }
}

export interface StatusBarModel {
  feedback: {
    status: 'idle' | 'pending' | 'accepted' | 'rejected' | 'timeout'
    label: string
    detail: string
  }
  contextLabel: string
  contextMetrics: { label: string; value: string }[]
  globalItems: string[]
}

/** Bottom status bar: action feedback + page context metrics + link facts.
 * Lives in a fixed layout row so it can never occlude page content. */
export function buildStatusBarModel(state: GroundStationState): StatusBarModel {
  const health = buildSidebarHealth(state, countChangedParameters(state))

  return {
    feedback: {
      status: state.vehicleActionFeedback.status,
      label: state.vehicleActionFeedback.label,
      detail: state.vehicleActionFeedback.detail,
    },
    contextLabel: health.label,
    contextMetrics: health.metrics,
    globalItems: [
      `HB ${state.vehicle.heartbeatAgeMs} ms`,
      `loss ${state.link.packetLossPercent.toFixed(1)}%`,
      `RTT ${state.link.roundTripMs} ms`,
      state.link.telemetryStable ? 'transport ok' : `transport ${state.link.sessionState}`,
      `param ${state.parameterSyncPercent}%`,
      state.missionSyncLabel,
      state.recorderState,
    ],
  }
}
