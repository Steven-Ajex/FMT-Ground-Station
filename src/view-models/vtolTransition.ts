import type { GroundStationState } from '../types/ground-station'
import {
  hasExtendedSysState,
  hasHeartbeat,
  hasVfrHud,
  hasVtolCapability,
} from './capabilities'

const VTOL_ACK_VETO_MS = 5_000

type TruthSource = 'live' | 'derived' | 'unsupported'

interface TruthMetric {
  label: string
  value: string
  source: TruthSource
  detail: string
  stale?: boolean
}

function firstReason(reasons: Record<string, string>) {
  return Object.values(reasons)[0] ?? null
}

export type VtolTransitionConfidence = 'confirmed' | 'unverified' | 'rejected'

export interface VtolTransitionConfidenceModel {
  level: VtolTransitionConfidence
  label: string
  detail: string
}

export function classifyVtolTransitionConfidence(
  state: GroundStationState,
  now = Date.now(),
): VtolTransitionConfidenceModel {
  const lastAck = state.vtol.lastAckAttempt
  const hasRecentNonAcceptedAck = Boolean(
    lastAck.at != null &&
    lastAck.result != null &&
    lastAck.result !== 'accepted' &&
    now - lastAck.at < VTOL_ACK_VETO_MS,
  )

  if (hasRecentNonAcceptedAck) {
    return {
      level: 'rejected',
      label: 'Recently rejected',
      detail: `Last MAV_CMD_DO_VTOL_TRANSITION returned ${lastAck.result}; operator should investigate before retrying.`,
    }
  }

  if (lastAck.result === 'accepted' && lastAck.at != null) {
    return {
      level: 'confirmed',
      label: 'Verified on this firmware',
      detail:
        'Firmware previously accepted MAV_CMD_DO_VTOL_TRANSITION in this session.',
    }
  }

  return {
    level: 'unverified',
    label: 'Unverified on this firmware',
    detail:
      'No successful MAV_CMD_DO_VTOL_TRANSITION ack observed yet. The first attempt will validate firmware support.',
  }
}

export function buildVtolTransitionGate(
  state: GroundStationState,
  now = Date.now(),
) {
  const reasons: Record<string, string> = {}
  const firmwareIsVtol = hasVtolCapability(state)

  if (!firmwareIsVtol) {
    reasons.firmware = 'Firmware has not reported VTOL capability yet.'
  }

  if (!hasHeartbeat(state, now)) {
    reasons.heartbeat = 'Heartbeat is stale.'
  }

  if (!hasExtendedSysState(state, now)) {
    reasons.vtolState = 'VTOL state telemetry is stale.'
  }

  const confidence = classifyVtolTransitionConfidence(state, now)
  const recentAckVeto = confidence.level === 'rejected'

  if (recentAckVeto) {
    reasons.ack = confidence.detail
  }

  if (!state.vtol.operatorOverride.armed) {
    reasons.override = 'Operator override not armed.'
  }

  const canArm =
    !reasons.firmware &&
    !reasons.heartbeat &&
    !reasons.vtolState &&
    !reasons.ack
  const baseIdle =
    state.vehicleActionFeedback.status !== 'pending' &&
    state.vtol.transitionState === 'idle'

  return {
    canArm,
    canTransitionForward:
      canArm &&
      state.vtol.operatorOverride.armed &&
      baseIdle &&
      state.vehicle.vtolState !== 'Fixwing',
    canTransitionBack:
      canArm &&
      state.vtol.operatorOverride.armed &&
      baseIdle &&
      state.vehicle.vtolState !== 'Multicopter',
    reasons,
    recentAckVeto,
    primaryReason: firstReason(reasons),
    confidence,
  }
}

/** Preserve the actual request direction after unrelated command feedback replaces it. */
export function getVtolRequestedMode(state: GroundStationState): string | null {
  if (state.vtol.lastRequestedMode) return state.vtol.lastRequestedMode
  const feedback = state.vehicleActionFeedback
  if (
    (feedback.actionId === 'vtol-transition' ||
      feedback.actionId === 'vtol-retransition') &&
    feedback.expectedVtolState
  ) {
    return feedback.expectedVtolState
  }
  const action = state.vtol.lastAckAttempt.actionId
  return action === 'vtol-transition'
    ? 'Fixwing'
    : action === 'vtol-retransition'
      ? 'Multicopter'
      : null
}

export function buildVtolTruthModel(
  state: GroundStationState,
  now = Date.now(),
) {
  const hasLiveMode = hasExtendedSysState(state, now)
  const hasLivePerformance = hasVfrHud(state, now)
  const gate = buildVtolTransitionGate(state, now)

  const coordinationMetrics: TruthMetric[] = [
    {
      label: 'Current Mode',
      value: hasLiveMode
        ? state.vtol.currentMode
        : 'Awaiting EXTENDED_SYS_STATE',
      source: 'live',
      stale: !hasLiveMode,
      detail: hasLiveMode
        ? 'Live MAVLink VTOL mode from EXTENDED_SYS_STATE.'
        : 'VTOL mode is only trustworthy once EXTENDED_SYS_STATE is fresh.',
    },
    {
      label: 'Target Mode',
      value: getVtolRequestedMode(state) ?? 'No transition requested',
      source: 'derived',
      detail:
        'Ground-station expectation derived from operator command flow, not confirmed firmware target telemetry.',
    },
    {
      label: 'Airspeed',
      value: hasLivePerformance
        ? `${state.vtol.airspeed.toFixed(1)} m/s`
        : 'Awaiting VFR_HUD',
      source: 'live',
      stale: !hasLivePerformance,
      detail: hasLivePerformance
        ? 'Live MAVLink airspeed from VFR_HUD.'
        : 'Airspeed becomes trustworthy when fresh VFR_HUD telemetry is present.',
    },
    {
      label: 'Throttle',
      value: hasLivePerformance
        ? `${state.vtol.pusherThrottle.toFixed(0)} %`
        : 'Awaiting VFR_HUD',
      source: 'live',
      stale: !hasLivePerformance,
      detail: hasLivePerformance
        ? 'VFR_HUD throttle percentage. This is not a dedicated pusher motor measurement.'
        : 'Throttle is only trustworthy when VFR_HUD telemetry is fresh.',
    },
    {
      label: 'Transition Gate',
      value: state.vtol.transitionGate,
      source: 'derived',
      detail: gate.primaryReason
        ? `Ground-station safety gate derived from telemetry freshness, ACK history, and override state: ${gate.primaryReason}`
        : 'Ground-station safety gate derived from telemetry freshness, ACK history, and override state.',
    },
    {
      label: 'Firmware Support',
      value: gate.confidence.label,
      source: gate.confidence.level === 'confirmed' ? 'live' : 'derived',
      stale: gate.confidence.level === 'unverified',
      detail: gate.confidence.detail,
    },
    {
      label: 'Transition Progress',
      value: 'Unsupported',
      source: 'unsupported',
      detail:
        'No authoritative MAVLink/backend transition progress signal is wired, so percent progress is intentionally not shown as truth.',
    },
  ]

  return {
    title: `${hasLiveMode ? state.vtol.currentMode : 'VTOL mode pending'} / requested ${getVtolRequestedMode(state) ?? 'none'}`,
    coordinationMetrics,
    tuningNotes: [
      {
        title: 'Current truth status',
        body: 'The tuning highlight card is currently demoted because these values are seeded UI placeholders, not live parameter readback.',
      },
      {
        title: 'What would make this live',
        body: 'Promote this section only after parameter sync or curated firmware-backed VTOL parameter fetch is available in the parameter manager.',
      },
    ],
    checklistNotes: [
      {
        title: 'Transition checklist status',
        body: 'The previous checklist implied live handoff progress, but the current Ground Station does not receive authoritative step-by-step transition telemetry from firmware.',
      },
      {
        title: 'Operational guidance',
        body: 'Use current mode, airspeed, reported throttle, ACK feedback, and the derived transition gate as the trustworthy surface for now.',
      },
    ],
    coordinationNotes: [
      {
        title: 'Current vehicle state',
        body: hasLiveMode
          ? `Live VTOL mode reports ${state.vehicle.vtolState}.`
          : 'Vehicle VTOL mode is awaiting fresh EXTENDED_SYS_STATE telemetry.',
      },
      {
        title: 'Active command context',
        body: `${state.mission.activeCommand} is a mission/runtime summary from the Ground Station, not a dedicated VTOL transition telemetry field.`,
      },
      {
        title: 'Output path',
        body: `${state.rcActuator.mixerState} is a Ground Station/runtime interpretation of the current control surface path.`,
      },
    ],
  }
}
