import type { GroundStationState } from '../types/ground-station'
import {
  hasExtendedSysState,
  hasHeartbeat,
  hasVfrHud,
  hasVtolCapability,
  isKnownVtolState,
} from './capabilities'
import { buildVtolTransitionGate, getVtolRequestedMode } from './vtolTransition'

const modeLabel = (mode: string) => (mode === 'Fixwing' ? 'Fixed wing' : mode)

/** Presentation of aircraft-specific controls; command dispatch still rechecks the runtime gate. */
export function buildVtolFlightModel(state: GroundStationState, now: number) {
  const gate = buildVtolTransitionGate(state, now)
  const visible = state.vehicle.discovered && hasVtolCapability(state)
  const connected =
    state.link.sessionState === 'connected' &&
    state.link.vehicleDiscoveryState === 'discovered' &&
    state.vehicle.discovered
  const live = connected && hasHeartbeat(state, now)
  const modeAvailable =
    live &&
    hasExtendedSysState(state, now) &&
    isKnownVtolState(state.vehicle.vtolState)
  const transitioning =
    state.vtol.transitionState !== 'idle' ||
    (modeAvailable && state.vehicle.vtolState.startsWith('Transition'))
  const pending = state.vehicleActionFeedback.status === 'pending'
  const ready = modeAvailable && !pending && !transitioning
  const requestedMode = getVtolRequestedMode(state)

  return {
    visible,
    currentMode: modeAvailable
      ? modeLabel(state.vehicle.vtolState)
      : 'Unavailable',
    requestedMode: requestedMode ? modeLabel(requestedMode) : '—',
    airspeed:
      live && hasVfrHud(state, now) && Number.isFinite(state.vtol.airspeed)
        ? state.vtol.airspeed.toFixed(1)
        : '—',
    phase: !modeAvailable
      ? 'Telemetry unavailable'
      : transitioning
        ? 'Transition in progress'
        : 'Mode confirmed',
    transitioning,
    canArm: ready && gate.canArm,
    canTransitionForward: ready && gate.canTransitionForward,
    canTransitionBack: ready && gate.canTransitionBack,
    reason: !connected
      ? 'A live vehicle connection is required.'
      : !live
        ? 'Heartbeat is stale. Waiting for telemetry.'
        : !modeAvailable
          ? 'Waiting for current VTOL mode telemetry.'
          : pending
            ? 'Waiting for the current command to finish.'
            : transitioning
              ? 'Wait for the aircraft to complete its transition.'
              : (gate.primaryReason ??
                'Ready. Authorization clears after the next transition command.'),
    confidence: gate.confidence,
  }
}
