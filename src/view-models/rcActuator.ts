import type { GroundStationState, Tone } from '../types/ground-station'
import { canSendVirtualRc, hasRcChannels, hasServoOutputs, isMessageFresh } from './capabilities'

/**
 * Firmware window for physical-RC priority. `FMT-Firmware/src/task/comm/mavgcs.c`
 * gates MANUAL_CONTROL acceptance on
 *   (systime_now_ms() - pilot_cmd_get_last_pub_timestamp()) >= 1000
 * so any physical RC frame published in the last second causes firmware to
 * silently drop GCS MANUAL_CONTROL. See `docs/protocol-contract.md`.
 */
export const PHYSICAL_RC_PRIORITY_WINDOW_MS = 1_000

export type ManualControlArbitrationState = 'ready' | 'contested' | 'unknown'

export interface ManualControlArbitrationModel {
  state: ManualControlArbitrationState
  label: string
  detail: string
}

export function classifyManualControlArbitration(
  state: GroundStationState,
  now = Date.now(),
): ManualControlArbitrationModel {
  const hasAnyRcTelemetry = typeof state.messageFreshness['rcChannelsRaw'] === 'number'
  const physicalRcActive = isMessageFresh(state, 'rcChannelsRaw', PHYSICAL_RC_PRIORITY_WINDOW_MS, now)

  if (physicalRcActive) {
    return {
      state: 'contested',
      label: 'Physical RC active',
      detail:
        'Firmware ignores MANUAL_CONTROL while physical RC has published within the last second. Lower sticks on the transmitter to hand control over.',
    }
  }

  if (!hasAnyRcTelemetry) {
    return {
      state: 'unknown',
      label: 'No RC telemetry yet',
      detail:
        'RC telemetry has not been observed on this session. Manual control will be accepted if no physical RC frames arrive within the firmware priority window.',
    }
  }

  return {
    state: 'ready',
    label: 'Firmware will accept',
    detail:
      'No physical RC telemetry observed in the firmware priority window. MANUAL_CONTROL frames from the ground station are expected to be consumed.',
  }
}

export function buildRcSignalSummary(state: GroundStationState) {
  const neutralChannelCount = state.rcActuator.rcChannels.filter(
    (channel) => Math.abs(channel.normalized) < 0.05,
  ).length
  const hotInputCount = state.rcActuator.rcChannels.filter(
    (channel) => Math.abs(channel.normalized) >= 0.9,
  ).length
  const maxDeflection = Math.max(
    ...state.rcActuator.rcChannels.map((channel) => Math.abs(channel.normalized)),
  )
  const tone: Tone = state.rcActuator.rcLinkState === 'healthy' ? 'good' : 'warn'

  return {
    tone,
    label: `RC link ${state.rcActuator.rcLinkState}`,
    detail:
      state.rcActuator.rcLinkState === 'healthy'
        ? 'Pilot inputs are arriving with stable channel updates and clean trim margins.'
        : 'Input signal is degraded. Check receiver path, trim spread, and failsafe margins.',
    metrics: [
      { label: 'Link', value: state.rcActuator.rcLinkState },
      { label: 'Mode', value: state.rcActuator.inputMode },
      { label: 'Neutral', value: String(neutralChannelCount) },
      { label: 'Hot Inputs', value: String(hotInputCount) },
      { label: 'Peak Input', value: maxDeflection.toFixed(2) },
      { label: 'Safety', value: state.rcActuator.safetyGate },
      { label: 'Outputs', value: state.rcActuator.outputsEnabled ? 'enabled' : 'standby' },
    ],
  }
}

export function buildActuatorBusDiagnostics(state: GroundStationState) {
  const buses: Array<'MAIN' | 'AUX'> = ['MAIN', 'AUX']

  return buses.map((bus) => {
    const outputs = state.rcActuator.actuatorOutputs.filter((output) => output.bus === bus)
    const activeCount = outputs.filter((output) => output.value > 0).length
    const limitedCount = outputs.filter((output) => output.status === 'limited').length
    const standbyCount = outputs.filter((output) => output.status === 'standby').length
    const limitedOutputs = outputs
      .filter((output) => output.status === 'limited')
      .map((output) => output.name)
    const peakNormalized =
      outputs.length > 0 ? Math.max(...outputs.map((output) => output.normalized)) : 0
    const averageNormalized =
      outputs.length > 0
        ? outputs.reduce((sum, output) => sum + output.normalized, 0) / outputs.length
        : 0

    const tone: Tone =
      limitedCount > 0 ? 'warn' : activeCount > 0 && state.vehicle.armState === 'ARMED' ? 'good' : 'neutral'

    return {
      bus,
      tone,
      activeCount,
      limitedCount,
      standbyCount,
      limitedOutputs,
      peakNormalized,
      averageNormalized,
      label: `${bus} bus`,
      detail:
        limitedCount > 0
          ? `${limitedCount} output${limitedCount > 1 ? 's are' : ' is'} hitting limits. Review ${limitedOutputs.join(', ')}.`
          : activeCount > 0
            ? standbyCount > 0
              ? `${standbyCount} channel${standbyCount > 1 ? 's remain' : ' remains'} in standby while telemetry is active.`
              : 'Outputs are streaming from live vehicle telemetry.'
            : 'No active outputs observed on this bus yet.',
    }
  })
}

export function buildRcActuatorGate(state: GroundStationState, now = Date.now()) {
  const rcFresh = hasRcChannels(state, now)
  const servoFresh = hasServoOutputs(state, now)
  const virtualRc = canSendVirtualRc(state, now)
  const arbitration = classifyManualControlArbitration(state, now)

  return {
    monitor: {
      rcFresh,
      servoFresh,
      detail:
        rcFresh || servoFresh
          ? 'Live RC / actuator telemetry is fresh.'
          : 'Monitor-only: no recent RC or servo telemetry has been decoded on the active link.',
    },
    virtualRc,
    arbitration,
  }
}
