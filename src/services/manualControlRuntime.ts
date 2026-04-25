import type { GroundStationState } from '../types/ground-station'
import {
  createTauriManualControlBridge,
  type ManualControlRequest,
  type TauriManualControlBridge,
} from '../bridges/tauriManualControlBridge'
import { canSendVirtualRc } from '../view-models/capabilities'

export type ManualControlBridge = TauriManualControlBridge

type StopState = 'idle' | 'error' | 'timeout'
type StopReason = 'operator' | 'link-loss' | 'page-exit' | 'safety-gate' | 'dispose' | 'error' | 'timeout'

const STREAM_PERIOD_MS = 100
const SEND_TIMEOUT_MS = 1_200
const RC_PAGE = 'RC / Actuator'

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function makeTimeLabel(date: Date) {
  const pad2 = (value: number) => value.toString().padStart(2, '0')
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}

function timeoutError() {
  const error = new Error('Virtual RC stream send timed out')
  error.name = 'TimeoutError'
  return error
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(timeoutError())
    }, timeoutMs)

    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

function describeStopReason(reason: StopReason, fallbackReason: string | null) {
  switch (reason) {
    case 'operator':
      return {
        detail: 'Virtual RC stream stopped by operator.',
        level: 'info' as const,
      }
    case 'link-loss':
      return {
        detail: 'Virtual RC stream stopped after telemetry link loss.',
        level: 'warn' as const,
      }
    case 'page-exit':
      return {
        detail: 'Virtual RC stream stopped after leaving the RC / Actuator page.',
        level: 'warn' as const,
      }
    case 'safety-gate':
      return {
        detail: fallbackReason ?? 'Virtual RC stream stopped because the safety gate no longer allows it.',
        level: 'warn' as const,
      }
    case 'dispose':
      return {
        detail: 'Virtual RC stream stopped during app shutdown.',
        level: 'info' as const,
      }
    case 'timeout':
      return {
        detail: 'Virtual RC stream timed out while sending MANUAL_CONTROL.',
        level: 'error' as const,
      }
    case 'error':
    default:
      return {
        detail: fallbackReason ?? 'Virtual RC stream stopped because the manual control send failed.',
        level: 'error' as const,
      }
  }
}

function getAutoStopReason(state: GroundStationState) {
  if (state.activePage !== RC_PAGE) {
    return { reason: 'page-exit' as const, detail: 'Virtual RC stream stopped after leaving the RC / Actuator page.' }
  }

  if (state.link.sessionState !== 'connected') {
    return { reason: 'link-loss' as const, detail: 'Virtual RC stream stopped after telemetry link loss.' }
  }

  const gate = canSendVirtualRc(state)
  if (!gate.allowed) {
    return {
      reason: 'safety-gate' as const,
      detail: gate.reason ?? 'Virtual RC stream stopped because the safety gate no longer allows it.',
    }
  }

  return null
}

function isTimeoutError(error: unknown) {
  return error instanceof Error && error.name === 'TimeoutError'
}

export function toManualControlRequest(
  virtualControl: GroundStationState['rcActuator']['virtualControl'],
): ManualControlRequest {
  return {
    pitch: clamp(virtualControl.pitch, -1, 1),
    roll: clamp(virtualControl.roll, -1, 1),
    throttle: clamp(virtualControl.throttle, 0, 1),
    yaw: clamp(virtualControl.yaw, -1, 1),
    buttons: 0,
  }
}

export function createManualControlRuntime({
  bridge,
  getState,
  setState,
}: {
  bridge?: ManualControlBridge
  getState: () => GroundStationState
  setState: (updater: (state: GroundStationState) => GroundStationState) => void
}) {
  const resolvedBridge = bridge ?? createTauriManualControlBridge()
  const rateHz = 1_000 / STREAM_PERIOD_MS
  let streamTimer: ReturnType<typeof setInterval> | null = null
  let tickInFlight = false
  let disposed = false
  let currentRunToken = 0

  function appendLog(level: 'info' | 'warn' | 'error', text: string) {
    const now = new Date()
    const time = makeTimeLabel(now)
    setState((state) => ({
      ...state,
      console: {
        ...state.console,
        logs: [
          {
            id: `manual-control-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
            time,
            level,
            source: 'syscmd',
            text,
          },
          ...state.console.logs,
        ].slice(0, 8),
      },
    }))
  }

  function setVirtualControlSnapshot(
    updater: (
      virtualControl: GroundStationState['rcActuator']['virtualControl'],
      state: GroundStationState,
    ) => GroundStationState['rcActuator']['virtualControl'],
  ) {
    setState((state) => {
      const nextVirtualControl = updater(state.rcActuator.virtualControl, state)
      return {
        ...state,
        rcActuator: {
          ...state.rcActuator,
          inputMode: nextVirtualControl.enabled
            ? 'offboard'
            : state.rcActuator.inputMode === 'offboard'
              ? 'manual'
              : state.rcActuator.inputMode,
          virtualControl: nextVirtualControl,
        },
      }
    })
  }

  function clearStreamTimer() {
    if (streamTimer) {
      clearInterval(streamTimer)
      streamTimer = null
    }
  }

  function stopStream(reason: StopReason, detailOverride: string | null = null, stopState: StopState = 'idle') {
    clearStreamTimer()
    currentRunToken += 1
    const now = makeTimeLabel(new Date())
    const { detail, level } = describeStopReason(reason, detailOverride)
    const current = getState().rcActuator.virtualControl
    const shouldLog =
      current.enabled || current.streamState === 'starting' || current.streamState === 'streaming' || stopState !== 'idle'

    setState((state) => ({
      ...state,
      rcActuator: {
        ...state.rcActuator,
        inputMode: state.rcActuator.inputMode === 'offboard' ? 'manual' : state.rcActuator.inputMode,
        virtualControl: {
          ...state.rcActuator.virtualControl,
          enabled: false,
          streamState: stopState,
          statusDetail: detail,
          lastError: stopState === 'idle' ? null : detail,
          lastStopReason: detail,
          lastStopAt: now,
        },
      },
    }))

    if (shouldLog) {
      appendLog(level, detail)
    }
  }

  async function sendFrame({
    runToken,
    logFrame = false,
  }: {
    runToken: number
    logFrame?: boolean
  }) {
    if (disposed || tickInFlight) {
      return false
    }

    tickInFlight = true
    const request = toManualControlRequest(getState().rcActuator.virtualControl)

    try {
      await withTimeout(resolvedBridge.send(request), SEND_TIMEOUT_MS)

      if (disposed || runToken !== currentRunToken) {
        return false
      }

      const sentAt = makeTimeLabel(new Date())
      setState((state) => ({
        ...state,
        rcActuator: {
          ...state.rcActuator,
          virtualControl: {
            ...state.rcActuator.virtualControl,
            lastSentAt: sentAt,
            lastError: null,
          },
        },
      }))

      if (logFrame) {
        appendLog(
          'info',
          `Virtual RC frame sent roll=${request.roll.toFixed(2)} pitch=${request.pitch.toFixed(2)} throttle=${request.throttle.toFixed(2)} yaw=${request.yaw.toFixed(2)}`,
        )
      }

      return true
    } catch (error) {
      if (disposed || runToken !== currentRunToken) {
        return false
      }

      if (isTimeoutError(error)) {
        stopStream('timeout', undefined, 'timeout')
        return false
      }

      stopStream('error', error instanceof Error ? error.message : 'Virtual RC stream failed', 'error')
      return false
    } finally {
      tickInFlight = false
    }
  }

  function ensureStreamTimer(runToken: number) {
    if (streamTimer) {
      return
    }

    streamTimer = setInterval(() => {
      const autoStop = getAutoStopReason(getState())
      if (autoStop) {
        stopStream(autoStop.reason, autoStop.detail)
        return
      }

      void sendFrame({ runToken })
    }, STREAM_PERIOD_MS)
  }

  async function startStream() {
    if (disposed) {
      return
    }

    const autoStop = getAutoStopReason(getState())
    if (autoStop) {
      stopStream(autoStop.reason, autoStop.detail)
      return
    }

    const current = getState().rcActuator.virtualControl
    if (current.enabled && (current.streamState === 'starting' || current.streamState === 'streaming')) {
      return
    }

    clearStreamTimer()
    currentRunToken += 1
    const runToken = currentRunToken

    setState((state) => ({
      ...state,
      rcActuator: {
        ...state.rcActuator,
        inputMode: 'offboard',
        virtualControl: {
          ...state.rcActuator.virtualControl,
          enabled: true,
          streamState: 'starting',
          rateHz,
          statusDetail: `Starting continuous MANUAL_CONTROL stream at ${rateHz.toFixed(0)} Hz.`,
          lastError: null,
        },
      },
    }))

    const started = await sendFrame({ runToken })
    if (!started || disposed || runToken !== currentRunToken) {
      return
    }

    ensureStreamTimer(runToken)

    setState((state) => ({
      ...state,
      rcActuator: {
        ...state.rcActuator,
        virtualControl: {
          ...state.rcActuator.virtualControl,
          enabled: true,
          streamState: 'streaming',
          rateHz,
          statusDetail: `Streaming MANUAL_CONTROL at ${rateHz.toFixed(0)} Hz. Auto-stops on link, page, or safety changes.`,
          lastError: null,
        },
      },
    }))
    appendLog('info', `Virtual RC stream active at ${rateHz.toFixed(0)} Hz.`)
  }

  return {
    setEnabled(enabled: boolean) {
      if (enabled) {
        void startStream()
        return
      }

      setState((state) => ({
        ...state,
        rcActuator: {
          ...state.rcActuator,
          virtualControl: {
            ...state.rcActuator.virtualControl,
            streamState: state.rcActuator.virtualControl.enabled ? 'stopping' : 'idle',
            statusDetail: state.rcActuator.virtualControl.enabled
              ? 'Stopping continuous MANUAL_CONTROL stream.'
              : state.rcActuator.virtualControl.statusDetail,
          },
        },
      }))
      stopStream('operator')
    },
    updateAxis(axis: 'pitch' | 'roll' | 'throttle' | 'yaw', value: number) {
      setVirtualControlSnapshot((virtualControl) => ({
        ...virtualControl,
        [axis]: axis === 'throttle' ? clamp(value, 0, 1) : clamp(value, -1, 1),
      }))
    },
    centerAxes() {
      setVirtualControlSnapshot((virtualControl) => ({
        ...virtualControl,
        pitch: 0,
        roll: 0,
        yaw: 0,
        throttle: 0,
      }))
    },
    async sendCurrent() {
      const autoStop = getAutoStopReason(getState())
      if (autoStop) {
        stopStream(autoStop.reason, autoStop.detail)
        return
      }

      currentRunToken += 1
      const runToken = currentRunToken
      const sent = await sendFrame({ runToken, logFrame: true })
      if (!sent) {
        return
      }

      setState((state) => ({
        ...state,
        rcActuator: {
          ...state.rcActuator,
          virtualControl: {
            ...state.rcActuator.virtualControl,
            statusDetail: 'Single MANUAL_CONTROL frame sent successfully.',
            lastError: null,
          },
        },
      }))
    },
    syncWithState() {
      if (disposed) {
        return
      }

      const state = getState()
      const virtualControl = state.rcActuator.virtualControl
      const autoStop = getAutoStopReason(state)

      if (virtualControl.enabled && autoStop) {
        stopStream(autoStop.reason, autoStop.detail)
        return
      }

      if (
        virtualControl.enabled &&
        !streamTimer &&
        !tickInFlight &&
        (virtualControl.streamState === 'idle' ||
          virtualControl.streamState === 'error' ||
          virtualControl.streamState === 'timeout')
      ) {
        void startStream()
      }
    },
    dispose() {
      if (disposed) {
        return
      }

      disposed = true
      const virtualControl = getState().rcActuator.virtualControl
      clearStreamTimer()
      if (
        virtualControl.enabled ||
        virtualControl.streamState === 'starting' ||
        virtualControl.streamState === 'streaming'
      ) {
        stopStream('dispose')
      }
    },
  }
}
