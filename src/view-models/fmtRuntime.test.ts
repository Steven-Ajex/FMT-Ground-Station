import { describe, expect, it } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import type { GroundStationState } from '../types/ground-station'
import {
  FMT_RUNTIME_FRESHNESS_MS,
  applyFmtRuntimeFromNamedValue,
  buildFmtRuntimeModel,
} from './fmtRuntime'

function base(): GroundStationState {
  return structuredClone(groundStationStore.getSnapshot()) as GroundStationState
}

describe('applyFmtRuntimeFromNamedValue', () => {
  it('maps frt.up_s to upSeconds with receivedAt recorded', () => {
    const state = applyFmtRuntimeFromNamedValue(base(), 'frt.up_s', 12345, 1_000)
    expect(state.fmtRuntime.upSeconds).toBe(12345)
    expect(state.fmtRuntime.receivedAt.upSeconds).toBe(1_000)
  })

  it('maps frt.cpu_pct to cpuPercent without touching other fields', () => {
    const state = applyFmtRuntimeFromNamedValue(base(), 'frt.cpu_pct', 42, 2_000)
    expect(state.fmtRuntime.cpuPercent).toBe(42)
    expect(state.fmtRuntime.receivedAt.cpuPercent).toBe(2_000)
    expect(state.fmtRuntime.upSeconds).toBeNull()
  })

  it('maps frt.tick_hz to tickHz', () => {
    const state = applyFmtRuntimeFromNamedValue(base(), 'frt.tick_hz', 1000, 3_000)
    expect(state.fmtRuntime.tickHz).toBe(1000)
    expect(state.fmtRuntime.receivedAt.tickHz).toBe(3_000)
  })

  it('ignores unknown frt.* keys so future-added metrics do not crash current consumers', () => {
    const initial = base()
    const state = applyFmtRuntimeFromNamedValue(initial, 'frt.future_metric', 99, 4_000)
    expect(state).toBe(initial)
  })

  it('ignores unrelated NAMED_VALUE_INT names', () => {
    const initial = base()
    const state = applyFmtRuntimeFromNamedValue(initial, 'arbitrary.key', 1, 5_000)
    expect(state).toBe(initial)
  })
})

describe('buildFmtRuntimeModel', () => {
  it('reports all metrics as unreported on a fresh session', () => {
    const model = buildFmtRuntimeModel(base(), 0)
    expect(model.overall).toBe('unreported')
    expect(model.buildTag).toBeNull()
    expect(model.metrics.every((m) => m.freshness === 'unreported')).toBe(true)
  })

  it('reports live once at least one frt metric has a fresh receivedAt', () => {
    const state = applyFmtRuntimeFromNamedValue(base(), 'frt.up_s', 100, 1_000)
    const model = buildFmtRuntimeModel(state, 5_000)
    expect(model.overall).toBe('live')
    const uptime = model.metrics.find((m) => m.label === 'Uptime')
    expect(uptime?.freshness).toBe('live')
    const cpu = model.metrics.find((m) => m.label === 'CPU')
    expect(cpu?.freshness).toBe('unreported')
  })

  it('marks a metric stale when its receivedAt is outside the freshness window', () => {
    const state = applyFmtRuntimeFromNamedValue(base(), 'frt.cpu_pct', 50, 0)
    const model = buildFmtRuntimeModel(state, FMT_RUNTIME_FRESHNESS_MS + 1_000)
    const cpu = model.metrics.find((m) => m.label === 'CPU')
    expect(cpu?.freshness).toBe('stale')
    expect(model.overall).toBe('unreported')
  })

  it('downgrades overall to stale when a live metric coexists with a stale one', () => {
    let state = applyFmtRuntimeFromNamedValue(base(), 'frt.up_s', 100, 1_000)
    state = applyFmtRuntimeFromNamedValue(state, 'frt.cpu_pct', 30, 2_000)
    const now = 1_000 + FMT_RUNTIME_FRESHNESS_MS + 500
    const model = buildFmtRuntimeModel(state, now)
    expect(model.overall).toBe('stale')
  })

  it('formats uptime in compact human-readable form', () => {
    const state = applyFmtRuntimeFromNamedValue(base(), 'frt.up_s', 3_725, 1_000)
    const model = buildFmtRuntimeModel(state, 2_000)
    const uptime = model.metrics.find((m) => m.label === 'Uptime')
    expect(uptime?.value).toBe('1h 2m 5s')
  })

  it('carries the AUTOPILOT_VERSION build tag through to the model', () => {
    const next = base()
    next.fmtRuntime.buildTag = 'FMT-2026'
    next.fmtRuntime.receivedAt.buildTag = 1_000
    const model = buildFmtRuntimeModel(next, 2_000)
    expect(model.buildTag).toBe('FMT-2026')
  })
})
