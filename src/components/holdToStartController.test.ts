import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { HOLD_TO_START_DURATION_MS, createHoldToStartController } from './holdToStartController'

describe('createHoldToStartController', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('exposes the default hold duration as 600 ms', () => {
    expect(HOLD_TO_START_DURATION_MS).toBe(600)
  })

  it('triggers the onTrigger callback exactly once after the full hold duration', () => {
    const onTrigger = vi.fn()
    const controller = createHoldToStartController({ durationMs: 600, onTrigger })

    controller.begin()
    expect(controller.isHolding).toBe(true)

    vi.advanceTimersByTime(599)
    expect(onTrigger).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(onTrigger).toHaveBeenCalledTimes(1)
    expect(controller.isHolding).toBe(false)
  })

  it('does not trigger if abort is called before the hold completes', () => {
    const onTrigger = vi.fn()
    const controller = createHoldToStartController({ durationMs: 600, onTrigger })

    controller.begin()
    vi.advanceTimersByTime(200)
    controller.abort()
    vi.advanceTimersByTime(500)

    expect(onTrigger).not.toHaveBeenCalled()
    expect(controller.isHolding).toBe(false)
  })

  it('ignores a second begin while already holding', () => {
    const onTrigger = vi.fn()
    const controller = createHoldToStartController({ durationMs: 600, onTrigger })

    controller.begin()
    controller.begin()
    vi.advanceTimersByTime(600)

    expect(onTrigger).toHaveBeenCalledTimes(1)
  })

  it('reports progress fractions between 0 and 1 and resets on abort', () => {
    const onTrigger = vi.fn()
    const progressUpdates: number[] = []
    const controller = createHoldToStartController({
      durationMs: 600,
      onTrigger,
      onProgress: (fraction) => progressUpdates.push(fraction),
    })

    controller.begin()
    vi.advanceTimersByTime(300)
    controller.abort()

    expect(progressUpdates.length).toBeGreaterThan(0)
    expect(progressUpdates[0]).toBe(0)
    expect(progressUpdates.at(-1)).toBe(0)
    expect(progressUpdates.every((fraction) => fraction >= 0 && fraction <= 1)).toBe(true)
  })

  it('dispose cleans up any pending timer', () => {
    const onTrigger = vi.fn()
    const controller = createHoldToStartController({ durationMs: 600, onTrigger })
    controller.begin()
    controller.dispose()
    vi.advanceTimersByTime(1000)
    expect(onTrigger).not.toHaveBeenCalled()
  })
})
