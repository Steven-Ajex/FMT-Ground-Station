import { describe, expect, it } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import {
  buildBoardRuntimeMetadata,
  buildDiagnosticsTruthModel,
  buildRuntimeIntegritySummary,
  buildTransportPathSummary,
} from './diagnostics'

describe('diagnostics view-models', () => {
  it('builds a runtime integrity summary from link, command, and output state', () => {
    const state = groundStationStore.getSnapshot()
    const nextState = {
      ...state,
      link: {
        ...state.link,
        packetLossPercent: 4.2,
        roundTripMs: 126,
        ackPending: 3,
        telemetryStable: false,
      },
      rcActuator: {
        ...state.rcActuator,
        rcLinkState: 'degraded' as const,
        outputsEnabled: false,
      },
      vehicleActionFeedback: {
        ...state.vehicleActionFeedback,
        status: 'pending' as const,
        label: 'Waiting for takeoff ACK',
      },
    }

    const summary = buildRuntimeIntegritySummary(nextState)

    expect(summary.tone).toBe('warn')
    expect(summary.metrics.some((item) => item.label === 'Telemetry' && item.value === 'degraded')).toBe(true)
    expect(summary.metrics.some((item) => item.label === 'Pending ACK' && item.value === '3')).toBe(true)
    expect(summary.notes.some((item) => item.body.includes('takeoff'))).toBe(true)
    expect(summary.notes.some((item) => item.body.includes('RC link degraded'))).toBe(true)
  })

  it('marks radio and power diagnostics as not reported when telemetry has not been seen recently', () => {
    const state = groundStationStore.getSnapshot()
    const summary = buildTransportPathSummary(state)
    const metadata = buildBoardRuntimeMetadata(state)

    expect(summary.notes.find((item) => item.title === 'Radio health')?.body).toContain('not reported by this firmware')
    expect(metadata.notes.find((item) => item.title === 'Power rails')?.body).toContain('not reported by this firmware')
  })

  it('classifies diagnostics metrics by live, derived, and unsupported truth sources', () => {
    const base = groundStationStore.getSnapshot()
    const state = {
      ...base,
      diagnostics: {
        ...base.diagnostics,
        dataLatencyMs: 87,
        cpuLoadPercent: 44,
        logicRailVoltageV: 5.2,
        servoRailVoltageV: 6.1,
        powerFlagsLabel: 'servo valid',
        estimatorHealth: 'Healthy',
      },
      messageFreshness: {
        ...base.messageFreshness,
        sysStatus: 19_500,
        powerStatus: 19_500,
        ekfStatus: 19_500,
      },
    }

    const truth = buildDiagnosticsTruthModel(state, 20_000)

    expect(truth.estimatorLabel).toBe('Healthy')
    expect(truth.healthMetrics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: 'Latency', value: '87 ms', source: 'derived' }),
        expect.objectContaining({ label: 'CPU', value: '44%', source: 'live', stale: false }),
        expect.objectContaining({ label: 'Memory', value: 'Unsupported', source: 'unsupported' }),
        expect.objectContaining({ label: 'Storage', value: 'Unsupported', source: 'unsupported' }),
      ]),
    )
    expect(truth.sensorNotes[0]?.body).toContain('Logic rail 5.20 V')
  })

  it('marks diagnostics live fields stale when fresh telemetry is missing', () => {
    const truth = buildDiagnosticsTruthModel(groundStationStore.getSnapshot(), 20_000)

    expect(truth.estimatorLabel).toBe('Estimator awaiting EKF_STATUS')
    expect(truth.healthMetrics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: 'CPU', value: 'Awaiting SYS_STATUS', source: 'live', stale: true }),
        expect.objectContaining({ label: 'Memory', value: 'Unsupported', source: 'unsupported' }),
      ]),
    )
    expect(truth.sensorNotes[0]?.body).toContain('awaiting fresh POWER_STATUS telemetry')
  })
})
