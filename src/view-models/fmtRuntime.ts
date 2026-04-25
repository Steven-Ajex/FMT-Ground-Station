import type { FmtRuntimeSnapshot, GroundStationState } from '../types/ground-station'

/**
 * Freshness window applied to each FMT runtime metric independently. The
 * rotating emission in `FMT-Firmware/src/task/comm/task_comm.c` cycles
 * through 3 keys at 1 Hz, so each key refreshes every 3 seconds. We use a
 * generous 10 s window so a single dropped frame does not mark the surface
 * stale.
 */
export const FMT_RUNTIME_FRESHNESS_MS = 10_000

type FmtRuntimeField = 'buildTag' | 'upSeconds' | 'cpuPercent' | 'tickHz'

const FRT_KEY_TO_FIELD: Record<string, Exclude<FmtRuntimeField, 'buildTag'>> = {
  'frt.up_s': 'upSeconds',
  'frt.cpu_pct': 'cpuPercent',
  'frt.tick_hz': 'tickHz',
}

export function applyFmtRuntimeFromNamedValue(
  state: GroundStationState,
  name: string,
  value: number,
  receivedAtMs: number,
): GroundStationState {
  const field = FRT_KEY_TO_FIELD[name.trim()]
  if (!field) {
    return state
  }

  return {
    ...state,
    fmtRuntime: {
      ...state.fmtRuntime,
      [field]: value,
      receivedAt: {
        ...state.fmtRuntime.receivedAt,
        [field]: receivedAtMs,
      },
    },
  }
}

export type FmtRuntimeMetricFreshness = 'live' | 'stale' | 'unreported'

export interface FmtRuntimeMetric {
  label: string
  value: string
  freshness: FmtRuntimeMetricFreshness
  detail: string
}

function formatUptime(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`
  }
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  if (minutes < 60) {
    return `${minutes}m ${remainingSeconds}s`
  }
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return `${hours}h ${remainingMinutes}m ${remainingSeconds}s`
}

function classifyFreshness(
  receivedAt: number | null,
  value: unknown,
  now: number,
): FmtRuntimeMetricFreshness {
  if (receivedAt == null || value == null) {
    return 'unreported'
  }
  return now - receivedAt <= FMT_RUNTIME_FRESHNESS_MS ? 'live' : 'stale'
}

export interface FmtRuntimeModel {
  buildTag: string | null
  metrics: FmtRuntimeMetric[]
  overall: FmtRuntimeMetricFreshness
  summary: string
}

export function buildFmtRuntimeModel(
  state: GroundStationState,
  now = Date.now(),
): FmtRuntimeModel {
  const runtime: FmtRuntimeSnapshot = state.fmtRuntime
  const uptimeFreshness = classifyFreshness(runtime.receivedAt.upSeconds, runtime.upSeconds, now)
  const cpuFreshness = classifyFreshness(runtime.receivedAt.cpuPercent, runtime.cpuPercent, now)
  const tickFreshness = classifyFreshness(runtime.receivedAt.tickHz, runtime.tickHz, now)

  const metrics: FmtRuntimeMetric[] = [
    {
      label: 'Uptime',
      value: runtime.upSeconds != null ? formatUptime(runtime.upSeconds) : 'Unreported',
      freshness: uptimeFreshness,
      detail:
        uptimeFreshness === 'live'
          ? '`frt.up_s` is fresh; autopilot uptime since boot.'
          : uptimeFreshness === 'stale'
            ? '`frt.up_s` has gone stale; runtime broadcast may have paused.'
            : 'No `frt.up_s` frame observed yet on this session.',
    },
    {
      label: 'CPU',
      value: runtime.cpuPercent != null ? `${runtime.cpuPercent}%` : 'Unreported',
      freshness: cpuFreshness,
      detail:
        cpuFreshness === 'live'
          ? '`frt.cpu_pct` is fresh; sampled from firmware `get_cpu_usage()`.'
          : cpuFreshness === 'stale'
            ? '`frt.cpu_pct` has gone stale; CPU utilisation is no longer being reported.'
            : 'No `frt.cpu_pct` frame observed yet on this session.',
    },
    {
      label: 'RTOS Tick',
      value: runtime.tickHz != null ? `${runtime.tickHz} Hz` : 'Unreported',
      freshness: tickFreshness,
      detail:
        tickFreshness === 'live'
          ? '`frt.tick_hz` is fresh; effectively static but emitted for session validation.'
          : tickFreshness === 'stale'
            ? '`frt.tick_hz` has gone stale; expected to be effectively constant.'
            : 'No `frt.tick_hz` frame observed yet on this session.',
    },
  ]

  let overall: FmtRuntimeMetricFreshness = 'unreported'
  if (metrics.some((m) => m.freshness === 'live')) {
    overall = metrics.every((m) => m.freshness === 'live' || m.freshness === 'stale')
      ? 'live'
      : 'live'
  }
  if (overall === 'live' && metrics.some((m) => m.freshness === 'stale')) {
    overall = 'stale'
  }
  if (metrics.every((m) => m.freshness === 'unreported')) {
    overall = 'unreported'
  }

  const summary =
    overall === 'live'
      ? 'FMT runtime info is streaming live from the vehicle.'
      : overall === 'stale'
        ? 'FMT runtime info has gone stale; the firmware rotation may have paused.'
        : 'FMT runtime info has not been reported yet. Confirm `NAMED_VALUE_INT` is registered on the active link.'

  return {
    buildTag: runtime.buildTag,
    metrics,
    overall,
    summary,
  }
}
