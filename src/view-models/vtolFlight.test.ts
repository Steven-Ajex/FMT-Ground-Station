import { describe, expect, it } from 'vitest'
import { GroundStationStore } from '../stores/groundStationStore'
import { buildVtolFlightModel } from './vtolFlight'

function aircraft() {
  const state = new GroundStationStore().getSnapshot()
  state.vehicle.discovered = true
  state.vehicle.vtolState = 'Multicopter'
  state.link.sessionState = 'connected'
  state.link.vehicleDiscoveryState = 'discovered'
  state.vtol.capability.mavTypeIsVtol = true
  state.messageFreshness = {
    heartbeat: 9_500,
    extendedSysState: 9_500,
    vfrHud: 9_500,
  }
  state.vtol.airspeed = 18.2
  return state
}

describe('VTOL flight surface', () => {
  it('only exposes aircraft controls when capability was reported by a discovered vehicle', () => {
    expect(
      buildVtolFlightModel(new GroundStationStore().getSnapshot(), 10_000)
        .visible,
    ).toBe(false)
    const state = aircraft()
    expect(buildVtolFlightModel(state, 10_000).visible).toBe(true)
    state.vtol.capability = { mavTypeIsVtol: false, extendedSysStateSeen: true }
    state.vehicle.vtolState = 'Undefined'
    expect(buildVtolFlightModel(state, 10_000).visible).toBe(false)
    state.vehicle.vtolState = 'Transition Forward'
    expect(buildVtolFlightModel(state, 10_000).visible).toBe(true)
  })

  it('requires one-shot authorization and disables the already active direction', () => {
    const state = aircraft()
    expect(buildVtolFlightModel(state, 10_000)).toMatchObject({
      canArm: true,
      canTransitionForward: false,
      canTransitionBack: false,
      currentMode: 'Multicopter',
      requestedMode: '—',
    })
    state.vtol.operatorOverride.armed = true
    expect(buildVtolFlightModel(state, 10_000)).toMatchObject({
      canTransitionForward: true,
      canTransitionBack: false,
    })
    state.vehicle.vtolState = 'Fixwing'
    expect(buildVtolFlightModel(state, 10_000)).toMatchObject({
      currentMode: 'Fixed wing',
      canTransitionForward: false,
      canTransitionBack: true,
    })
  })

  it('masks disconnected and expired values while retaining a disabled control surface', () => {
    const state = aircraft()
    state.vtol.operatorOverride.armed = true
    expect(buildVtolFlightModel(state, 20_000)).toMatchObject({
      visible: true,
      currentMode: 'Unavailable',
      canArm: false,
      canTransitionForward: false,
      canTransitionBack: false,
    })
    state.link.sessionState = 'disconnected'
    expect(buildVtolFlightModel(state, 10_000)).toMatchObject({
      visible: true,
      currentMode: 'Unavailable',
      airspeed: '—',
      canArm: false,
      canTransitionForward: false,
      canTransitionBack: false,
    })
  })

  it('blocks pending commands and reports a requested target separately from current telemetry', () => {
    const state = aircraft()
    state.vtol.operatorOverride.armed = true
    state.vehicleActionFeedback = {
      ...state.vehicleActionFeedback,
      status: 'pending',
      actionId: 'vtol-transition',
      expectedVtolState: 'Fixwing',
    }
    expect(buildVtolFlightModel(state, 10_000)).toMatchObject({
      currentMode: 'Multicopter',
      requestedMode: 'Fixed wing',
      canArm: false,
      canTransitionForward: false,
      canTransitionBack: false,
    })
  })

  it('retains the ACK rejection veto and blocks both directions during reported transition', () => {
    const state = aircraft()
    state.vtol.operatorOverride.armed = true
    state.vtol.lastAckAttempt = {
      actionId: 'vtol-transition',
      result: 'denied',
      at: 9_500,
    }
    expect(buildVtolFlightModel(state, 10_000)).toMatchObject({
      canArm: false,
      canTransitionForward: false,
      canTransitionBack: false,
    })
    state.vtol.lastAckAttempt = { actionId: null, result: null, at: null }
    state.vehicle.vtolState = 'Transition Forward'
    expect(buildVtolFlightModel(state, 10_000)).toMatchObject({
      canArm: false,
      canTransitionForward: false,
      canTransitionBack: false,
    })
  })
})

it('retains the last VTOL request direction after an unrelated command replaces feedback', () => {
  const state = aircraft()
  state.vtol.expectedMode = 'Multicopter'
  state.vtol.lastAckAttempt = {
    actionId: 'vtol-transition',
    result: 'accepted',
    at: 9_500,
  }
  state.vehicleActionFeedback = {
    ...state.vehicleActionFeedback,
    actionId: 'hold',
    status: 'accepted',
    expectedVtolState: null,
  }
  expect(buildVtolFlightModel(state, 10_000).requestedMode).toBe('Fixed wing')
})

it('waits for a recognized VTOL mode even when the aircraft type already declares VTOL capability', () => {
  const state = aircraft()
  state.vehicle.vtolState = 'Undefined'
  state.vtol.operatorOverride.armed = true
  expect(buildVtolFlightModel(state, 10_000)).toMatchObject({
    visible: true,
    currentMode: 'Unavailable',
    canArm: false,
    canTransitionForward: false,
    canTransitionBack: false,
  })
})
