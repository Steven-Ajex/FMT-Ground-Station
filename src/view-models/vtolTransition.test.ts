import { describe, expect, it } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import {
  buildVtolTransitionGate,
  buildVtolTruthModel,
  classifyVtolTransitionConfidence,
} from './vtolTransition'

describe('vtol transition gate', () => {
  it('blocks transitions until VTOL capability is seen', () => {
    const gate = buildVtolTransitionGate(
      groundStationStore.getSnapshot(),
      10_000,
    )

    expect(gate.canArm).toBe(false)
    expect(gate.reasons.firmware).toContain('VTOL capability')
  })

  it('allows forward transition when telemetry is fresh and override is armed', () => {
    const state = {
      ...groundStationStore.getSnapshot(),
      vehicle: {
        ...groundStationStore.getSnapshot().vehicle,
        vtolState: 'Multicopter',
      },
      vtol: {
        ...groundStationStore.getSnapshot().vtol,
        capability: {
          mavTypeIsVtol: true,
          extendedSysStateSeen: true,
        },
        operatorOverride: {
          armed: true,
          armedAt: 5_000,
        },
      },
      messageFreshness: {
        heartbeat: 9_000,
        extendedSysState: 9_000,
      },
    }

    const gate = buildVtolTransitionGate(state, 10_000)
    expect(gate.canArm).toBe(true)
    expect(gate.canTransitionForward).toBe(true)
    expect(gate.canTransitionBack).toBe(false)
  })

  it('vetoes VTOL retries for a short window after a denial', () => {
    const base = groundStationStore.getSnapshot()
    const state = {
      ...base,
      vehicle: {
        ...base.vehicle,
        vtolState: 'Multicopter',
      },
      vtol: {
        ...base.vtol,
        capability: {
          mavTypeIsVtol: true,
          extendedSysStateSeen: true,
        },
        operatorOverride: {
          armed: true,
          armedAt: 5_000,
        },
        lastAckAttempt: {
          actionId: 'vtol-transition' as const,
          result: 'denied' as const,
          at: 9_000,
        },
      },
      messageFreshness: {
        heartbeat: 9_000,
        extendedSysState: 9_000,
      },
    }

    expect(buildVtolTransitionGate(state, 10_000).recentAckVeto).toBe(true)
    expect(buildVtolTransitionGate(state, 16_000).recentAckVeto).toBe(false)
  })

  it('classifies VTOL fields by live, derived, and unsupported truth sources', () => {
    const base = groundStationStore.getSnapshot()
    const state = {
      ...base,
      vehicle: {
        ...base.vehicle,
        vtolState: 'Fixwing' as const,
      },
      vtol: {
        ...base.vtol,
        currentMode: 'Fixwing' as const,
        expectedMode: 'Fixwing' as const,
        lastAckAttempt: {
          actionId: 'vtol-transition' as const,
          result: 'accepted' as const,
          at: 19_500,
        },
        airspeed: 21.4,
        pusherThrottle: 63,
        transitionGate: 'Ready for retransition',
        capability: {
          mavTypeIsVtol: true,
          extendedSysStateSeen: true,
        },
      },
      messageFreshness: {
        ...base.messageFreshness,
        heartbeat: 19_500,
        extendedSysState: 19_500,
        vfrHud: 19_500,
      },
    }

    const model = buildVtolTruthModel(state, 20_000)

    expect(model.coordinationMetrics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: 'Current Mode',
          value: 'Fixwing',
          source: 'live',
          stale: false,
        }),
        expect.objectContaining({
          label: 'Target Mode',
          value: 'Fixwing',
          source: 'derived',
        }),
        expect.objectContaining({
          label: 'Airspeed',
          value: '21.4 m/s',
          source: 'live',
          stale: false,
        }),
        expect.objectContaining({
          label: 'Throttle',
          value: '63 %',
          source: 'live',
          stale: false,
        }),
        expect.objectContaining({
          label: 'Transition Gate',
          value: 'Ready for retransition',
          source: 'derived',
        }),
        expect.objectContaining({
          label: 'Transition Progress',
          value: 'Unsupported',
          source: 'unsupported',
        }),
      ]),
    )
  })

  it('marks VTOL live fields stale when telemetry freshness is missing', () => {
    const base = groundStationStore.getSnapshot()
    const model = buildVtolTruthModel(base, 20_000)

    expect(model.coordinationMetrics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: 'Current Mode',
          value: 'Awaiting EXTENDED_SYS_STATE',
          source: 'live',
          stale: true,
        }),
        expect.objectContaining({
          label: 'Airspeed',
          value: 'Awaiting VFR_HUD',
          source: 'live',
          stale: true,
        }),
        expect.objectContaining({
          label: 'Throttle',
          value: 'Awaiting VFR_HUD',
          source: 'live',
          stale: true,
        }),
      ]),
    )
  })
})

describe('vtol transition confidence classifier', () => {
  it('reports unverified when no MAV_CMD_DO_VTOL_TRANSITION ack has been observed yet', () => {
    const confidence = classifyVtolTransitionConfidence(
      groundStationStore.getSnapshot(),
      10_000,
    )
    expect(confidence.level).toBe('unverified')
    expect(confidence.label).toBe('Unverified on this firmware')
    expect(confidence.detail).toContain('first attempt')
  })

  it('reports confirmed once a MAV_CMD_DO_VTOL_TRANSITION ack has been accepted', () => {
    const base = groundStationStore.getSnapshot()
    const state = {
      ...base,
      vtol: {
        ...base.vtol,
        lastAckAttempt: {
          actionId: 'vtol-transition' as const,
          result: 'accepted' as const,
          at: 9_000,
        },
      },
    }

    const confidence = classifyVtolTransitionConfidence(state, 10_000)
    expect(confidence.level).toBe('confirmed')
    expect(confidence.label).toBe('Verified on this firmware')
  })

  it('reports rejected when the most recent ack was a denial inside the veto window', () => {
    const base = groundStationStore.getSnapshot()
    const state = {
      ...base,
      vtol: {
        ...base.vtol,
        lastAckAttempt: {
          actionId: 'vtol-transition' as const,
          result: 'denied' as const,
          at: 9_000,
        },
      },
    }

    const confidence = classifyVtolTransitionConfidence(state, 10_000)
    expect(confidence.level).toBe('rejected')
    expect(confidence.label).toBe('Recently rejected')
    expect(confidence.detail).toContain('denied')
  })

  it('falls back to unverified once the rejection veto window has elapsed', () => {
    const base = groundStationStore.getSnapshot()
    const state = {
      ...base,
      vtol: {
        ...base.vtol,
        lastAckAttempt: {
          actionId: 'vtol-transition' as const,
          result: 'denied' as const,
          at: 0,
        },
      },
    }

    const confidence = classifyVtolTransitionConfidence(state, 10_000)
    expect(confidence.level).toBe('unverified')
  })

  it('attaches the confidence classifier to the transition gate and truth model', () => {
    const base = groundStationStore.getSnapshot()
    const state = {
      ...base,
      vtol: {
        ...base.vtol,
        capability: { mavTypeIsVtol: true, extendedSysStateSeen: true },
        operatorOverride: { armed: true, armedAt: 5_000 },
        lastAckAttempt: {
          actionId: 'vtol-transition' as const,
          result: 'accepted' as const,
          at: 9_000,
        },
      },
      messageFreshness: { heartbeat: 9_000, extendedSysState: 9_000 },
    }

    const gate = buildVtolTransitionGate(state, 10_000)
    expect(gate.confidence.level).toBe('confirmed')

    const truth = buildVtolTruthModel(state, 10_000)
    expect(truth.coordinationMetrics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: 'Firmware Support',
          value: 'Verified on this firmware',
          source: 'live',
        }),
      ]),
    )
  })
})

describe('generic aircraft capability', () => {
  it('does not treat a non-VTOL EXTENDED_SYS_STATE packet as VTOL support', () => {
    const state = structuredClone(groundStationStore.getSnapshot())
    state.vtol.capability = { mavTypeIsVtol: false, extendedSysStateSeen: true }
    state.vehicle.vtolState = 'Undefined'
    state.vtol.operatorOverride.armed = true
    state.messageFreshness = { heartbeat: 9_500, extendedSysState: 9_500 }
    expect(buildVtolTransitionGate(state, 10_000).canArm).toBe(false)
    expect(buildVtolTransitionGate(state, 10_000).canTransitionForward).toBe(
      false,
    )
  })
})

it('reports an observed operator target instead of the seeded target and labels the VFR throttle source precisely', () => {
  const state = structuredClone(groundStationStore.getSnapshot())
  expect(buildVtolTruthModel(state, 10_000).coordinationMetrics).toContainEqual(
    expect.objectContaining({
      label: 'Target Mode',
      value: 'No transition requested',
    }),
  )
  state.vtol.lastAckAttempt = {
    actionId: 'vtol-transition',
    result: 'accepted',
    at: 9_500,
  }
  state.vtol.pusherThrottle = 42
  state.messageFreshness.vfrHud = 9_500
  const truth = buildVtolTruthModel(state, 10_000)
  expect(truth.coordinationMetrics).toContainEqual(
    expect.objectContaining({ label: 'Target Mode', value: 'Fixwing' }),
  )
  expect(truth.coordinationMetrics).toContainEqual(
    expect.objectContaining({
      label: 'Throttle',
      value: '42 %',
      source: 'live',
    }),
  )
})
