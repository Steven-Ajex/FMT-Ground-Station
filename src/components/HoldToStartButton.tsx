import { useEffect, useMemo, useState } from 'react'
import {
  HOLD_TO_START_DURATION_MS,
  createHoldToStartController,
} from './holdToStartController'

interface HoldToStartButtonProps {
  label: string
  disabled?: boolean
  onTrigger: () => void
  className?: string
  /** Override hold duration for tests. */
  holdDurationMs?: number
}

export function HoldToStartButton({
  label,
  disabled,
  onTrigger,
  className,
  holdDurationMs = HOLD_TO_START_DURATION_MS,
}: HoldToStartButtonProps) {
  const [holding, setHolding] = useState(false)
  const [progress, setProgress] = useState(0)

  const controller = useMemo(
    () =>
      createHoldToStartController({
        durationMs: holdDurationMs,
        onTrigger: () => {
          setHolding(false)
          setProgress(0)
          onTrigger()
        },
        onProgress: (fraction) => {
          setHolding(fraction > 0 && fraction < 1)
          setProgress(fraction)
        },
      }),
    [holdDurationMs, onTrigger],
  )

  useEffect(() => {
    return () => controller.dispose()
  }, [controller])

  const begin = () => {
    if (disabled) {
      return
    }
    controller.begin()
    setHolding(true)
  }

  const abort = () => {
    controller.abort()
    setHolding(false)
    setProgress(0)
  }

  return (
    <button
      type="button"
      className={`ghost-btn hold-to-start-btn${holding ? ' hold-to-start-btn-holding' : ''}${className ? ` ${className}` : ''}`}
      disabled={disabled}
      aria-label={label}
      aria-busy={holding}
      onPointerDown={begin}
      onPointerUp={abort}
      onPointerLeave={abort}
      onPointerCancel={abort}
      onKeyDown={(event) => {
        if (event.key === ' ' || event.key === 'Enter') {
          event.preventDefault()
          begin()
        }
      }}
      onKeyUp={(event) => {
        if (event.key === ' ' || event.key === 'Enter') {
          abort()
        }
      }}
      onBlur={abort}
    >
      <span className="hold-to-start-label">
        {holding ? 'Hold…' : label}
      </span>
      <span
        className="hold-to-start-ring"
        style={{ ['--hold-progress' as string]: progress }}
        aria-hidden="true"
      />
    </button>
  )
}
