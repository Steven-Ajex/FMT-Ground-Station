import { describe, expect, it } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import {
  canSendVirtualRc,
  hasPowerStatus,
  hasRadioStatus,
  hasRcChannels,
  hasServoOutputs,
  isMessageFresh,
} from './capabilities'

describe('capability freshness helpers', () => {
  it('reports telemetry freshness within the configured window', () => {
    const state = {
      ...groundStationStore.getSnapshot(),
      messageFreshness: {
        radioStatus: 20_000,
        powerStatus: 11_000,
      },
    }

    expect(isMessageFresh(state, 'radioStatus', 10_000, 25_000)).toBe(true)
    expect(isMessageFresh(state, 'powerStatus', 10_000, 25_000)).toBe(false)
    expect(hasRadioStatus(state, 25_000)).toBe(true)
    expect(hasPowerStatus(state, 25_000)).toBe(false)
  })

  it('tracks RC and servo freshness independently', () => {
    const state = {
      ...groundStationStore.getSnapshot(),
      messageFreshness: {
        rcChannelsRaw: 10_000,
        servoOutputRaw: 4_000,
      },
    }

    expect(hasRcChannels(state, 12_500)).toBe(true)
    expect(hasServoOutputs(state, 12_500)).toBe(false)
  })

  it('allows virtual RC only when connected, discovered, fresh, and disarmed', () => {
    const baseState = groundStationStore.getSnapshot()

    expect(canSendVirtualRc(baseState, 20_000)).toEqual({
      allowed: false,
      reason: 'Link not connected',
    })

    const connectedState = {
      ...baseState,
      link: {
        ...baseState.link,
        sessionState: 'connected' as const,
      },
    }
    expect(canSendVirtualRc(connectedState, 20_000)).toEqual({
      allowed: false,
      reason: 'Vehicle not discovered',
    })

    const discoveredState = {
      ...connectedState,
      link: {
        ...connectedState.link,
        vehicleDiscoveryState: 'discovered' as const,
      },
      vehicle: {
        ...connectedState.vehicle,
        discovered: true,
        armState: 'DISARMED',
      },
      messageFreshness: {
        ...connectedState.messageFreshness,
        heartbeat: 18_500,
      },
    }
    expect(canSendVirtualRc(discoveredState, 20_000)).toEqual({
      allowed: true,
      reason: null,
    })

    const staleDiscoveryState = {
      ...discoveredState,
      link: {
        ...discoveredState.link,
        vehicleDiscoveryState: 'stale' as const,
      },
    }
    expect(canSendVirtualRc(staleDiscoveryState, 20_000)).toEqual({
      allowed: false,
      reason: 'Telemetry stale — virtual RC paused until heartbeat recovers',
    })

    const staleHeartbeatState = {
      ...discoveredState,
      messageFreshness: {
        ...discoveredState.messageFreshness,
        heartbeat: 16_000,
      },
    }
    expect(canSendVirtualRc(staleHeartbeatState, 20_000)).toEqual({
      allowed: false,
      reason: 'Heartbeat stale — virtual RC paused until telemetry recovers',
    })

    const armedState = {
      ...discoveredState,
      vehicle: {
        ...discoveredState.vehicle,
        armState: 'ARMED',
      },
    }
    expect(canSendVirtualRc(armedState, 20_000)).toEqual({
      allowed: false,
      reason: 'Vehicle armed — virtual RC disabled for safety',
    })
  })
})
