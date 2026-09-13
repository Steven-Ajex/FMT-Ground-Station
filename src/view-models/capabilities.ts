import type { GroundStationState } from '../types/ground-station'

const DEFAULT_FRESHNESS_MS = 10_000
const RC_FRESHNESS_MS = 3_000

export function isMessageFresh(
  state: GroundStationState,
  messageType: string,
  withinMs = DEFAULT_FRESHNESS_MS,
  now = Date.now(),
) {
  const lastSeenAt = state.messageFreshness[messageType]
  if (typeof lastSeenAt !== 'number') {
    return false
  }

  return now - lastSeenAt <= withinMs
}

export function hasRadioStatus(state: GroundStationState, now = Date.now()) {
  return isMessageFresh(state, 'radioStatus', DEFAULT_FRESHNESS_MS, now)
}

export function hasPowerStatus(state: GroundStationState, now = Date.now()) {
  return isMessageFresh(state, 'powerStatus', DEFAULT_FRESHNESS_MS, now)
}

export function hasSysStatus(state: GroundStationState, now = Date.now()) {
  return isMessageFresh(state, 'sysStatus', DEFAULT_FRESHNESS_MS, now)
}

export function hasVfrHud(state: GroundStationState, now = Date.now()) {
  return isMessageFresh(state, 'vfrHud', DEFAULT_FRESHNESS_MS, now)
}

export function hasEkfStatus(state: GroundStationState, now = Date.now()) {
  return isMessageFresh(state, 'ekfStatus', DEFAULT_FRESHNESS_MS, now)
}

export function hasHeartbeat(state: GroundStationState, now = Date.now()) {
  return isMessageFresh(state, 'heartbeat', 3_000, now)
}

export function hasExtendedSysState(
  state: GroundStationState,
  now = Date.now(),
) {
  return isMessageFresh(state, 'extendedSysState', 5_000, now)
}

export function hasRcChannels(state: GroundStationState, now = Date.now()) {
  return isMessageFresh(state, 'rcChannelsRaw', RC_FRESHNESS_MS, now)
}

export function hasServoOutputs(state: GroundStationState, now = Date.now()) {
  return isMessageFresh(state, 'servoOutputRaw', RC_FRESHNESS_MS, now)
}

export function canSendVirtualRc(state: GroundStationState, now = Date.now()) {
  if (state.link.sessionState !== 'connected') {
    return { allowed: false, reason: 'Link not connected' }
  }

  if (state.link.vehicleDiscoveryState === 'stale') {
    return {
      allowed: false,
      reason: 'Telemetry stale — virtual RC paused until heartbeat recovers',
    }
  }

  if (
    state.link.vehicleDiscoveryState !== 'discovered' ||
    !state.vehicle.discovered
  ) {
    return { allowed: false, reason: 'Vehicle not discovered' }
  }

  if (!hasHeartbeat(state, now)) {
    return {
      allowed: false,
      reason: 'Heartbeat stale — virtual RC paused until telemetry recovers',
    }
  }

  if (state.vehicle.armState !== 'DISARMED') {
    return {
      allowed: false,
      reason: 'Vehicle armed — virtual RC disabled for safety',
    }
  }

  return { allowed: true, reason: null }
}

/** EXTENDED_SYS_STATE is also sent by ordinary aircraft; only VTOL states establish capability. */
export function hasVtolCapability(state: GroundStationState) {
  return (
    state.vtol.capability.mavTypeIsVtol ||
    (state.vtol.capability.extendedSysStateSeen &&
      isKnownVtolState(state.vehicle.vtolState))
  )
}

export function isKnownVtolState(mode: string) {
  return [
    'Multicopter',
    'Fixwing',
    'Transition Forward',
    'Transition Backward',
  ].includes(mode)
}
