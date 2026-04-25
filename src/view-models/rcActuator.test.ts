import { describe, expect, it } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import {
  buildActuatorBusDiagnostics,
  buildRcActuatorGate,
  buildRcSignalSummary,
  classifyManualControlArbitration,
  PHYSICAL_RC_PRIORITY_WINDOW_MS,
} from './rcActuator'

describe('rcActuator view-models', () => {
  it('builds an RC signal summary from link and channel state', () => {
    const state = groundStationStore.getSnapshot()
    const nextState = {
      ...state,
      rcActuator: {
        ...state.rcActuator,
        rcLinkState: 'healthy' as const,
        safetyGate: 'Standby interlock',
        outputsEnabled: true,
      },
    }

    const summary = buildRcSignalSummary(nextState)

    expect(summary.label).toContain('RC link')
    expect(summary.tone).toBe('good')
    expect(summary.metrics).toHaveLength(7)
    expect(summary.metrics[0]).toMatchObject({
      label: 'Link',
      value: 'healthy',
    })
  })

  it('builds grouped actuator bus diagnostics with limited output counts', () => {
    const state = groundStationStore.getSnapshot()
    const nextState = {
      ...state,
      vehicle: {
        ...state.vehicle,
        armState: 'ARMED',
      },
      rcActuator: {
        ...state.rcActuator,
        outputsEnabled: true,
        actuatorOutputs: state.rcActuator.actuatorOutputs.map((output, index) =>
          index === 0
            ? { ...output, status: 'limited' as const, normalized: 0.98, value: 1980 }
            : output,
        ),
      },
    }

    const diagnostics = buildActuatorBusDiagnostics(nextState)

    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]).toMatchObject({
      bus: 'MAIN',
      limitedCount: 1,
      activeCount: 4,
      tone: 'warn',
    })
    expect(diagnostics[1]).toMatchObject({
      bus: 'AUX',
      tone: 'good',
    })
  })

  it('includes deeper RC quality metrics for degraded links', () => {
    const state = groundStationStore.getSnapshot()
    const nextState = {
      ...state,
      rcActuator: {
        ...state.rcActuator,
        rcLinkState: 'degraded' as const,
        safetyGate: 'Standby interlock active',
        outputsEnabled: true,
        rcChannels: state.rcActuator.rcChannels.map((channel, index) =>
          index < 2
            ? { ...channel, normalized: 0, value: channel.trim }
            : index === 2
              ? { ...channel, normalized: 0.96, value: 1988 }
              : channel,
        ),
      },
    }

    const summary = buildRcSignalSummary(nextState)

    expect(summary.metrics.some((item) => item.label === 'Neutral' && item.value === '3')).toBe(true)
    expect(summary.metrics.some((item) => item.label === 'Hot Inputs' && item.value === '1')).toBe(true)
    expect(summary.metrics.some((item) => item.label === 'Safety' && item.value.includes('Standby'))).toBe(true)
    expect(summary.detail).toContain('degraded')
  })

  it('reports standby counts, peak output, and limited channels per bus', () => {
    const state = groundStationStore.getSnapshot()
    const nextState = {
      ...state,
      vehicle: {
        ...state.vehicle,
        armState: 'ARMED',
      },
      rcActuator: {
        ...state.rcActuator,
        outputsEnabled: true,
        actuatorOutputs: state.rcActuator.actuatorOutputs.map((output, index) => {
          if (index === 0) {
            return { ...output, status: 'limited' as const, normalized: 0.99, value: 1990 }
          }
          if (index === 1) {
            return { ...output, status: 'limited' as const, normalized: 0.97, value: 1970 }
          }
          if (index === 4) {
            return { ...output, status: 'standby' as const, normalized: 0, value: 1500 }
          }
          return { ...output, status: 'armed' as const, normalized: Math.max(0.12, output.normalized), value: output.value }
        }),
      },
    }

    const diagnostics = buildActuatorBusDiagnostics(nextState)

    expect(diagnostics[0]).toMatchObject({
      bus: 'MAIN',
      standbyCount: 0,
      limitedCount: 2,
      peakNormalized: 0.99,
    })
    expect(diagnostics[0]?.limitedOutputs).toEqual(['OUT1', 'OUT2'])
    expect(diagnostics[1]).toMatchObject({
      bus: 'AUX',
      standbyCount: 1,
    })
  })

  it('builds monitor freshness and virtual RC gates', () => {
    const state = groundStationStore.getSnapshot()

    expect(buildRcActuatorGate(state)).toMatchObject({
      monitor: {
        rcFresh: false,
        servoFresh: false,
      },
      virtualRc: {
        allowed: false,
        reason: 'Link not connected',
      },
    })

    const readyState = {
      ...state,
      vehicle: {
        ...state.vehicle,
        discovered: true,
        armState: 'DISARMED',
      },
      link: {
        ...state.link,
        sessionState: 'connected' as const,
        vehicleDiscoveryState: 'discovered' as const,
      },
      messageFreshness: {
        rcChannelsRaw: Date.now(),
        servoOutputRaw: Date.now(),
        heartbeat: Date.now(),
      },
    }

    expect(buildRcActuatorGate(readyState)).toMatchObject({
      monitor: {
        rcFresh: true,
        servoFresh: true,
      },
      virtualRc: {
        allowed: true,
        reason: null,
      },
    })
  })
})

describe('manual control arbitration classifier', () => {
  it('exposes the firmware priority window as 1000 ms so tests can rely on the constant', () => {
    expect(PHYSICAL_RC_PRIORITY_WINDOW_MS).toBe(1_000)
  })

  it('reports contested when RC telemetry is inside the firmware priority window', () => {
    const base = groundStationStore.getSnapshot()
    const state = {
      ...base,
      messageFreshness: {
        ...base.messageFreshness,
        rcChannelsRaw: 9_500,
      },
    }

    const arbitration = classifyManualControlArbitration(state, 10_000)
    expect(arbitration.state).toBe('contested')
    expect(arbitration.label).toBe('Physical RC active')
    expect(arbitration.detail).toContain('Lower sticks')
  })

  it('reports ready when RC telemetry has gone stale past the firmware priority window', () => {
    const base = groundStationStore.getSnapshot()
    const state = {
      ...base,
      messageFreshness: {
        ...base.messageFreshness,
        rcChannelsRaw: 8_000,
      },
    }

    const arbitration = classifyManualControlArbitration(state, 10_000)
    expect(arbitration.state).toBe('ready')
    expect(arbitration.label).toBe('Firmware will accept')
  })

  it('reports unknown when no RC telemetry has been observed this session', () => {
    const base = groundStationStore.getSnapshot()
    const state = {
      ...base,
      messageFreshness: {
        ...base.messageFreshness,
      },
    }
    delete state.messageFreshness.rcChannelsRaw

    const arbitration = classifyManualControlArbitration(state, 10_000)
    expect(arbitration.state).toBe('unknown')
    expect(arbitration.label).toBe('No RC telemetry yet')
  })

  it('attaches the arbitration classifier to the RC actuator gate', () => {
    const base = groundStationStore.getSnapshot()
    const state = {
      ...base,
      messageFreshness: {
        ...base.messageFreshness,
        rcChannelsRaw: 9_500,
      },
    }

    const gate = buildRcActuatorGate(state, 10_000)
    expect(gate.arbitration.state).toBe('contested')
  })
})
