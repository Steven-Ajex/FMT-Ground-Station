import { afterEach, describe, expect, it, vi } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import type { GroundStationState } from '../types/ground-station'
import { createVehicleActionRuntime, type VehicleActionBridge } from './vehicleActionRuntime'

function createStateHarness() {
  let state = structuredClone(groundStationStore.getSnapshot()) as GroundStationState

  state = {
    ...state,
    link: {
      ...state.link,
      sessionState: 'connected',
      vehicleDiscoveryState: 'discovered',
    },
  }

  return {
    getState: () => state,
    setState: (updater: (current: GroundStationState) => GroundStationState) => {
      state = updater(state)
    },
  }
}

function seedVtolReadyState(state: GroundStationState) {
  const now = Date.now()

  return {
    ...state,
    vehicle: {
      ...state.vehicle,
      mavType: 20,
      mavTypeLabel: 'VTOL Quadrotor',
    },
    vtol: {
      ...state.vtol,
      capability: {
        mavTypeIsVtol: true,
        extendedSysStateSeen: true,
      },
      operatorOverride: {
        armed: true,
        armedAt: now,
      },
    },
    messageFreshness: {
      heartbeat: now,
      extendedSysState: now,
    },
  }
}

describe('createVehicleActionRuntime', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('sends arm toggle actions and waits for vehicle confirmation', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('arm-toggle')

    expect(bridge.send).toHaveBeenCalledWith({
      action: 'arm',
      label: 'Arm',
    })
    expect(harness.getState().console.lastCommand).toBe('vehicle arm')
    expect(harness.getState().console.ackState).toBe('pending')
    expect(harness.getState().console.logs[0]?.source).toBe('action')
    expect(harness.getState().console.logs[0]?.text).toBe('Dispatching vehicle action: Arm')
    expect(harness.getState().vehicleActionFeedback.status).toBe('pending')
  })

  it('records a warning when the vehicle action bridge rejects the command', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockRejectedValue(new Error('command transport unavailable')),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('return')

    expect(harness.getState().console.ackState).toBe('idle')
    expect(harness.getState().console.logs[0]?.level).toBe('warn')
    expect(harness.getState().timeline[0]?.level).toBe('warn')
    expect(harness.getState().timeline[0]?.text).toContain('Return')
  })

  it('sends takeoff and mode actions through the vehicle action bridge', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('takeoff')
    await runtime.execute('mode-position')

    expect(bridge.send).toHaveBeenNthCalledWith(1, {
      action: 'takeoff',
      label: 'Takeoff',
    })
    expect(bridge.send).toHaveBeenNthCalledWith(2, {
      action: 'mode-position',
      label: 'Position',
    })
    expect(harness.getState().console.lastCommand).toBe('vehicle mode-position')
    expect(harness.getState().vehicleActionFeedback.status).toBe('pending')
  })

  it('sends vtol transition and waits for VTOL state confirmation', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => seedVtolReadyState(state))
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('vtol-transition')

    expect(bridge.send).toHaveBeenCalledWith({
      action: 'vtol-transition',
      label: 'Transition to Fixwing',
    })
    expect(harness.getState().vehicleActionFeedback.status).toBe('pending')
    expect(harness.getState().vehicleActionFeedback.ackCommandId).toBe(3000)
    expect(harness.getState().vehicleActionFeedback.expectedVtolState).toBe('Fixwing')
    expect(harness.getState().console.lastCommand).toBe('vehicle vtol-transition')
  })

  it('sends vtol retransition and waits for multicopter confirmation', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => {
      const readyState = seedVtolReadyState(state)
      return {
        ...readyState,
        vehicle: {
          ...readyState.vehicle,
          vtolState: 'Fixwing',
        },
        vtol: {
          ...readyState.vtol,
          currentMode: 'Fixwing',
          expectedMode: 'Fixwing',
        },
      }
    })
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('vtol-retransition')

    expect(bridge.send).toHaveBeenCalledWith({
      action: 'vtol-retransition',
      label: 'Retransition to Multicopter',
    })
    expect(harness.getState().vehicleActionFeedback.status).toBe('pending')
    expect(harness.getState().vehicleActionFeedback.expectedVtolState).toBe('Multicopter')
  })

  it('marks matching command acknowledgements as accepted', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('takeoff')
    runtime.handleCommandAck(22, 0)

    expect(harness.getState().vehicleActionFeedback.status).toBe('accepted')
    expect(harness.getState().timeline[0]?.text).toBe('Vehicle action accepted: Takeoff')
  })

  it('keeps vtol transition pending after ACK until the VTOL state changes', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => seedVtolReadyState(state))
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('vtol-transition')
    runtime.handleCommandAck(3000, 0)

    expect(harness.getState().vehicleActionFeedback.status).toBe('pending')
    expect(harness.getState().vehicleActionFeedback.detail).toContain('waiting for VTOL state transition')
  })

  it('blocks vtol transition until override and capability conditions are satisfied', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('vtol-transition')
    expect(bridge.send).not.toHaveBeenCalled()
    expect(harness.getState().vehicleActionFeedback.status).toBe('rejected')

    harness.setState((state) => ({
      ...state,
      vehicle: {
        ...state.vehicle,
        mavType: 20,
        mavTypeLabel: 'VTOL Quadrotor',
      },
      vtol: {
        ...state.vtol,
        capability: {
          mavTypeIsVtol: true,
          extendedSysStateSeen: true,
        },
        operatorOverride: {
          armed: true,
          armedAt: Date.now(),
        },
      },
      messageFreshness: {
        heartbeat: Date.now(),
        extendedSysState: Date.now(),
      },
    }))

    await runtime.execute('vtol-transition')
    expect(bridge.send).toHaveBeenCalledWith({
      action: 'vtol-transition',
      label: 'Transition to Fixwing',
    })
  })

  it('marks mode actions accepted after matching heartbeat state transitions', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('mode-position')
    runtime.handleHeartbeat('POSCTL', 'DISARMED')

    expect(harness.getState().vehicleActionFeedback.status).toBe('accepted')
    expect(harness.getState().timeline[0]?.text).toBe('Vehicle state confirmed: Position')
  })

  it('allows mission mode from DISARMED so arming can trigger mission execution', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => ({
      ...state,
      link: {
        ...state.link,
        sessionState: 'connected',
        vehicleDiscoveryState: 'discovered',
      },
      vehicle: {
        ...state.vehicle,
        armState: 'DISARMED',
      },
      mission: {
        ...state.mission,
        syncState: 'synced',
        planName: 'Vehicle mission · 3 item(s)',
      },
    }))
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('mode-mission')

    expect(bridge.send).toHaveBeenCalledWith({
      action: 'mode-mission',
      label: 'Mission',
    })
    expect(harness.getState().vehicleActionFeedback.status).toBe('pending')
  })

  it('still blocks mission mode when the mission has not been staged', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => ({
      ...state,
      link: {
        ...state.link,
        sessionState: 'connected',
        vehicleDiscoveryState: 'discovered',
      },
      vehicle: {
        ...state.vehicle,
        armState: 'DISARMED',
      },
      mission: {
        ...state.mission,
        waypoints: [],
        syncState: 'synced',
        planName: 'No mission loaded',
      },
    }))
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('mode-mission')

    expect(bridge.send).not.toHaveBeenCalled()
    expect(harness.getState().vehicleActionFeedback.status).toBe('rejected')
    expect(harness.getState().vehicleActionFeedback.detail).toContain('No mission is staged')
  })

  it('allows mission mode when already armed with a synchronized mission', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => ({
      ...state,
      link: {
        ...state.link,
        sessionState: 'connected',
        vehicleDiscoveryState: 'discovered',
      },
      vehicle: {
        ...state.vehicle,
        armState: 'ARMED',
      },
      mission: {
        ...state.mission,
        syncState: 'synced',
        planName: 'Vehicle mission · 3 item(s)',
      },
    }))
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('mode-mission')

    expect(bridge.send).toHaveBeenCalledWith({
      action: 'mode-mission',
      label: 'Mission',
    })
    expect(harness.getState().vehicleActionFeedback.status).toBe('pending')
  })

  it('marks land accepted after matching heartbeat mode transitions even without command ack', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('land')
    runtime.handleHeartbeat('AUTO LAND', 'ARMED')

    expect(harness.getState().vehicleActionFeedback.status).toBe('accepted')
    expect(harness.getState().vehicleActionFeedback.detail).toBe('Vehicle state switched to AUTO LAND.')
  })

  it('marks hold accepted after matching loiter mode transitions even without command ack', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('hold')
    runtime.handleHeartbeat('AUTO LOITER', 'ARMED')

    expect(harness.getState().vehicleActionFeedback.status).toBe('accepted')
    expect(harness.getState().vehicleActionFeedback.detail).toBe('Vehicle state switched to AUTO LOITER.')
  })

  it('marks return accepted after matching RTL mode transitions', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('return')
    runtime.handleHeartbeat('AUTO RTL', 'ARMED')

    expect(harness.getState().vehicleActionFeedback.status).toBe('accepted')
    expect(harness.getState().vehicleActionFeedback.detail).toBe('Vehicle state switched to AUTO RTL.')
  })

  it('marks vtol transition accepted after fixwing confirmation', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => seedVtolReadyState(state))
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('vtol-transition')
    runtime.handleCommandAck(3000, 0)
    runtime.handleExtendedSysState('Fixwing')

    expect(harness.getState().vehicleActionFeedback.status).toBe('accepted')
    expect(harness.getState().vehicleActionFeedback.detail).toBe('Vehicle VTOL state switched to Fixwing.')
  })

  it('blocks retransition when the vehicle is already in multicopter mode', async () => {
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => ({
      ...state,
      vehicle: {
        ...state.vehicle,
        vtolState: 'Multicopter',
      },
      vtol: {
        ...state.vtol,
        currentMode: 'Multicopter',
        expectedMode: 'Multicopter',
      },
    }))
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('vtol-retransition')

    expect(bridge.send).not.toHaveBeenCalled()
    expect(harness.getState().vehicleActionFeedback.status).toBe('rejected')
    expect(harness.getState().vehicleActionFeedback.detail).toContain('already in Multicopter')
  })

  it('marks pending actions as timeout when no confirmation arrives', async () => {
    vi.useFakeTimers()

    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('hold')
    await vi.advanceTimersByTimeAsync(8000)

    expect(harness.getState().vehicleActionFeedback.status).toBe('timeout')
    expect(harness.getState().timeline[0]?.text).toBe('Vehicle action timed out: Hold')
  })

  it('accepts arm-toggle on delayed state confirmation before timing out', async () => {
    vi.useFakeTimers()

    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('arm-toggle')

    harness.setState((state) => ({
      ...state,
      vehicle: {
        ...state.vehicle,
        armState: 'ARMED',
      },
    }))

    await vi.advanceTimersByTimeAsync(12000)

    expect(harness.getState().vehicleActionFeedback.status).toBe('accepted')
    expect(harness.getState().vehicleActionFeedback.detail).toBe('Vehicle arm state changed to ARMED.')
  })

  it('gracefully accepts arm-toggle when link is live but confirmation is delayed', async () => {
    vi.useFakeTimers()

    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => ({
      ...state,
      link: {
        ...state.link,
        sessionState: 'connected',
        vehicleDiscoveryState: 'discovered',
      },
    }))
    const runtime = createVehicleActionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.execute('arm-toggle')
    await vi.advanceTimersByTimeAsync(12000)

    expect(harness.getState().vehicleActionFeedback.status).toBe('accepted')
    expect(harness.getState().vehicleActionFeedback.detail).toContain(
      'Vehicle confirmation is delayed',
    )
    expect(harness.getState().console.ackState).toBe('ok')
    expect(harness.getState().timeline[0]?.text).toBe('Vehicle confirmation delayed: Arm')
  })
})

describe('createVehicleActionRuntime reposition (guided flight)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  function armedHarness() {
    const harness = createStateHarness()
    harness.setState((state) => ({
      ...state,
      vehicle: { ...state.vehicle, armState: 'ARMED' },
    }))
    return harness
  }

  it('dispatches a reposition with DO_REPOSITION ack expectation when armed', async () => {
    const harness = armedHarness()
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const runtime = createVehicleActionRuntime({ bridge, ...harness })

    await runtime.reposition(47.1, 8.5, 30)

    expect(bridge.sendReposition).toHaveBeenCalledWith({ lat: 47.1, lon: 8.5, alt: 30 })
    const feedback = harness.getState().vehicleActionFeedback
    expect(feedback.status).toBe('pending')
    expect(feedback.actionId).toBe('reposition')
    expect(feedback.ackCommandId).toBe(192)
    expect(feedback.expectedMode).toBe('MISSION')
  })

  it('accepts the reposition when the vehicle ACKs DO_REPOSITION', async () => {
    const harness = armedHarness()
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const runtime = createVehicleActionRuntime({ bridge, ...harness })

    await runtime.reposition(47.1, 8.5, 30)
    runtime.handleCommandAck(192, 0)

    expect(harness.getState().vehicleActionFeedback.status).toBe('accepted')
  })

  it('rejects when the vehicle is not armed', async () => {
    const harness = createStateHarness() // discovered but DISARMED
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const runtime = createVehicleActionRuntime({ bridge, ...harness })

    await runtime.reposition(47.1, 8.5, 30)

    expect(bridge.sendReposition).not.toHaveBeenCalled()
    const feedback = harness.getState().vehicleActionFeedback
    expect(feedback.status).toBe('rejected')
    expect(feedback.detail).toContain('Arm')
  })

  it('times out when no acknowledgement arrives', async () => {
    vi.useFakeTimers()
    const harness = armedHarness()
    const bridge: VehicleActionBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      sendReposition: vi.fn().mockResolvedValue(undefined),
    }
    const runtime = createVehicleActionRuntime({ bridge, ...harness })

    await runtime.reposition(47.1, 8.5, 30)
    await vi.advanceTimersByTimeAsync(8000)

    expect(harness.getState().vehicleActionFeedback.status).toBe('timeout')
  })
})
