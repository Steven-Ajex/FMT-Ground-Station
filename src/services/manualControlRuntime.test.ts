import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import type { GroundStationState } from '../types/ground-station'
import { createManualControlRuntime, toManualControlRequest } from './manualControlRuntime'

function createStateHarness() {
  let state = structuredClone(groundStationStore.getSnapshot()) as GroundStationState

  return {
    getState: () => state,
    setState: (updater: (current: GroundStationState) => GroundStationState) => {
      state = updater(state)
    },
  }
}

function makeVirtualRcEligible(state: GroundStationState): GroundStationState {
  return {
    ...state,
    activePage: 'RC / Actuator',
    link: {
      ...state.link,
      sessionState: 'connected',
      vehicleDiscoveryState: 'discovered',
    },
    vehicle: {
      ...state.vehicle,
      discovered: true,
      armState: 'DISARMED',
    },
    messageFreshness: {
      ...state.messageFreshness,
      heartbeat: Date.now(),
    },
  }
}

async function flushMicrotasks() {
  await Promise.resolve()
  await Promise.resolve()
}

describe('manualControlRuntime', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-04-18T11:37:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('converts virtual control axes into MAVLink manual control ranges', () => {
    const request = toManualControlRequest({
      enabled: true,
      streamState: 'streaming',
      roll: 0.4,
      pitch: -0.25,
      throttle: 0.7,
      yaw: -0.1,
      rateHz: 10,
      statusDetail: 'Streaming',
      lastError: null,
      lastStopReason: null,
      lastSentAt: '--:--:--',
      lastStopAt: '--:--:--',
    })

    expect(request).toMatchObject({
      roll: 0.4,
      pitch: -0.25,
      throttle: 0.7,
      yaw: -0.1,
      buttons: 0,
    })
  })

  it('starts a continuous stream and sends frames on a fixed cadence', async () => {
    const bridge = {
      send: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => makeVirtualRcEligible(state))
    const runtime = createManualControlRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    runtime.updateAxis('roll', 0.35)
    runtime.updateAxis('pitch', -0.2)
    runtime.updateAxis('throttle', 0.65)
    runtime.updateAxis('yaw', 0.1)
    runtime.setEnabled(true)
    await flushMicrotasks()

    expect(bridge.send).toHaveBeenCalledTimes(1)
    expect(bridge.send).toHaveBeenLastCalledWith({
      roll: 0.35,
      pitch: -0.2,
      throttle: 0.65,
      yaw: 0.1,
      buttons: 0,
    })
    expect(harness.getState().rcActuator.virtualControl.enabled).toBe(true)
    expect(harness.getState().rcActuator.virtualControl.streamState).toBe('streaming')

    await vi.advanceTimersByTimeAsync(320)

    expect(bridge.send).toHaveBeenCalledTimes(4)
    expect(harness.getState().rcActuator.virtualControl.lastSentAt).not.toBe('--:--:--')
    expect(harness.getState().console.logs[0]?.text).toContain('Virtual RC stream active')
  })

  it('stops the stream explicitly and returns the state to idle', async () => {
    const bridge = {
      send: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => makeVirtualRcEligible(state))
    const runtime = createManualControlRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    runtime.setEnabled(true)
    await flushMicrotasks()
    runtime.setEnabled(false)
    await flushMicrotasks()
    await vi.advanceTimersByTimeAsync(250)

    expect(harness.getState().rcActuator.virtualControl.enabled).toBe(false)
    expect(harness.getState().rcActuator.virtualControl.streamState).toBe('idle')
    expect(harness.getState().rcActuator.virtualControl.lastStopReason).toBe('Virtual RC stream stopped by operator.')
    expect(bridge.send).toHaveBeenCalledTimes(1)
  })

  it('auto-stops on link loss', async () => {
    const bridge = {
      send: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => makeVirtualRcEligible(state))
    const runtime = createManualControlRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    runtime.setEnabled(true)
    await flushMicrotasks()

    harness.setState((state) => ({
      ...state,
      link: {
        ...state.link,
        sessionState: 'degraded',
      },
    }))
    runtime.syncWithState()
    await flushMicrotasks()

    expect(harness.getState().rcActuator.virtualControl.enabled).toBe(false)
    expect(harness.getState().rcActuator.virtualControl.streamState).toBe('idle')
    expect(harness.getState().rcActuator.virtualControl.lastStopReason).toBe(
      'Virtual RC stream stopped after telemetry link loss.',
    )
  })

  it('auto-stops when heartbeat freshness goes stale', async () => {
    const bridge = {
      send: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => makeVirtualRcEligible(state))
    const runtime = createManualControlRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    runtime.setEnabled(true)
    await flushMicrotasks()

    harness.setState((state) => ({
      ...state,
      messageFreshness: {
        ...state.messageFreshness,
        heartbeat: Date.now() - 3_500,
      },
    }))
    runtime.syncWithState()
    await flushMicrotasks()

    expect(harness.getState().rcActuator.virtualControl.enabled).toBe(false)
    expect(harness.getState().rcActuator.virtualControl.streamState).toBe('idle')
    expect(harness.getState().rcActuator.virtualControl.lastStopReason).toBe(
      'Heartbeat stale — virtual RC paused until telemetry recovers',
    )
  })

  it('auto-stops when the operator leaves the RC / Actuator page', async () => {
    const bridge = {
      send: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => makeVirtualRcEligible(state))
    const runtime = createManualControlRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    runtime.setEnabled(true)
    await flushMicrotasks()

    harness.setState((state) => ({
      ...state,
      activePage: 'Overview',
    }))
    runtime.syncWithState()
    await flushMicrotasks()

    expect(harness.getState().rcActuator.virtualControl.enabled).toBe(false)
    expect(harness.getState().rcActuator.virtualControl.lastStopReason).toBe(
      'Virtual RC stream stopped after leaving the RC / Actuator page.',
    )
  })

  it('auto-stops when the safety gate disallows virtual RC', async () => {
    const bridge = {
      send: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => makeVirtualRcEligible(state))
    const runtime = createManualControlRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    runtime.setEnabled(true)
    await flushMicrotasks()

    harness.setState((state) => ({
      ...state,
      vehicle: {
        ...state.vehicle,
        armState: 'ARMED',
      },
    }))
    runtime.syncWithState()
    await flushMicrotasks()

    expect(harness.getState().rcActuator.virtualControl.enabled).toBe(false)
    expect(harness.getState().rcActuator.virtualControl.lastStopReason).toBe(
      'Vehicle armed — virtual RC disabled for safety',
    )
  })

  it('surfaces bridge failures as an error state', async () => {
    const bridge = {
      send: vi.fn().mockRejectedValue(new Error('manual control send failed')),
    }
    const harness = createStateHarness()
    harness.setState((state) => makeVirtualRcEligible(state))
    const runtime = createManualControlRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    runtime.setEnabled(true)
    await flushMicrotasks()

    expect(harness.getState().rcActuator.virtualControl.enabled).toBe(false)
    expect(harness.getState().rcActuator.virtualControl.streamState).toBe('error')
    expect(harness.getState().rcActuator.virtualControl.lastError).toBe('manual control send failed')
  })

  it('surfaces send timeouts as a timeout state', async () => {
    const bridge = {
      send: vi.fn().mockImplementation(() => new Promise<void>(() => undefined)),
    }
    const harness = createStateHarness()
    harness.setState((state) => makeVirtualRcEligible(state))
    const runtime = createManualControlRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    runtime.setEnabled(true)
    await vi.advanceTimersByTimeAsync(1_200)
    await flushMicrotasks()

    expect(harness.getState().rcActuator.virtualControl.enabled).toBe(false)
    expect(harness.getState().rcActuator.virtualControl.streamState).toBe('timeout')
    expect(harness.getState().rcActuator.virtualControl.lastError).toBe(
      'Virtual RC stream timed out while sending MANUAL_CONTROL.',
    )
  })

  it('dispose stops future sends', async () => {
    const bridge = {
      send: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => makeVirtualRcEligible(state))
    const runtime = createManualControlRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    runtime.setEnabled(true)
    await flushMicrotasks()
    runtime.dispose()
    await vi.advanceTimersByTimeAsync(300)

    expect(harness.getState().rcActuator.virtualControl.enabled).toBe(false)
    expect(harness.getState().rcActuator.virtualControl.lastStopReason).toBe(
      'Virtual RC stream stopped during app shutdown.',
    )
    expect(bridge.send).toHaveBeenCalledTimes(1)
  })
})
