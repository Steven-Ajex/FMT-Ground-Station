import { afterEach, describe, expect, it, vi } from 'vitest'

import type { GroundStationState } from '../types/ground-station'
import { createMockTelemetryAdapter } from './mockTelemetryAdapter'

describe('createMockTelemetryAdapter', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('emits one state update per interval tick and stops cleanly', () => {
    vi.useFakeTimers()

    const updates: Array<(state: GroundStationState) => GroundStationState> = []
    const adapter = createMockTelemetryAdapter()

    adapter.start({
      pushUpdate: (updater) => updates.push(updater),
    })

    expect(updates).toHaveLength(0)

    vi.advanceTimersByTime(1200)
    expect(updates).toHaveLength(1)

    vi.advanceTimersByTime(2400)
    expect(updates).toHaveLength(3)

    adapter.stop()
    vi.advanceTimersByTime(2400)
    expect(updates).toHaveLength(3)
  })

  it('does not schedule duplicate intervals when started twice', () => {
    vi.useFakeTimers()

    const updates: Array<(state: GroundStationState) => GroundStationState> = []
    const adapter = createMockTelemetryAdapter()

    adapter.start({
      pushUpdate: (updater) => updates.push(updater),
    })
    adapter.start({
      pushUpdate: (updater) => updates.push(updater),
    })

    vi.advanceTimersByTime(1200)
    expect(updates).toHaveLength(1)

    adapter.stop()
  })
})
