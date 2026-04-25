export const HOLD_TO_START_DURATION_MS = 600

export interface HoldToStartController {
  begin: () => void
  abort: () => void
  dispose: () => void
  readonly isHolding: boolean
}

interface HoldToStartOptions {
  durationMs?: number
  onTrigger: () => void
  onProgress?: (fraction: number) => void
  /** Overrides for tests — defaults to the browser equivalents. */
  setTimeoutFn?: typeof setTimeout
  clearTimeoutFn?: typeof clearTimeout
  nowFn?: () => number
}

export function createHoldToStartController({
  durationMs = HOLD_TO_START_DURATION_MS,
  onTrigger,
  onProgress,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
  nowFn = () => Date.now(),
}: HoldToStartOptions): HoldToStartController {
  let timer: ReturnType<typeof setTimeout> | null = null
  let startedAt: number | null = null
  let holding = false
  let progressHandle: ReturnType<typeof setTimeout> | null = null

  const emitProgress = () => {
    if (startedAt == null) {
      return
    }
    const elapsed = nowFn() - startedAt
    const fraction = Math.min(1, Math.max(0, elapsed / durationMs))
    onProgress?.(fraction)
    if (fraction < 1 && holding) {
      progressHandle = setTimeoutFn(emitProgress, 16)
    }
  }

  const reset = () => {
    if (timer != null) {
      clearTimeoutFn(timer)
      timer = null
    }
    if (progressHandle != null) {
      clearTimeoutFn(progressHandle)
      progressHandle = null
    }
    startedAt = null
    holding = false
  }

  return {
    begin() {
      if (holding) {
        return
      }
      holding = true
      startedAt = nowFn()
      onProgress?.(0)
      timer = setTimeoutFn(() => {
        reset()
        onTrigger()
      }, durationMs)
      emitProgress()
    },
    abort() {
      const wasHolding = holding
      reset()
      if (wasHolding) {
        onProgress?.(0)
      }
    },
    dispose() {
      reset()
    },
    get isHolding() {
      return holding
    },
  }
}
