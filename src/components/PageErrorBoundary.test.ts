import { afterEach, expect, it, vi } from 'vitest'
import { PageErrorBoundary } from './PageErrorBoundary'
import { GroundStationStore } from '../stores/groundStationStore'
import { createManualControlRuntime } from '../services/manualControlRuntime'

afterEach(() => vi.useRealTimers())

it('stops an active RC stream when a page error is caught while the app remains mounted', async () => {
  vi.useFakeTimers()
  const store = new GroundStationStore()
  store.setState((state) => ({
    ...state,
    activePage: 'RC / Actuator',
    link: {
      ...state.link,
      sessionState: 'connected',
      vehicleDiscoveryState: 'discovered',
    },
    vehicle: { ...state.vehicle, discovered: true, armState: 'DISARMED' },
    messageFreshness: { ...state.messageFreshness, heartbeat: Date.now() },
  }))
  const frames: unknown[] = []
  const runtime = createManualControlRuntime({
    getState: store.getSnapshot,
    setState: store.setState,
    bridge: {
      send: async (frame) => {
        frames.push(frame)
      },
    },
  })
  runtime.setEnabled(true)
  await vi.advanceTimersByTimeAsync(100)
  expect(store.getSnapshot().rcActuator.virtualControl.enabled).toBe(true)
  const boundary = new PageErrorBoundary({
    children: null,
    onError: () => runtime.setEnabled(false),
  })
  boundary.componentDidCatch()
  const framesAfterError = frames.length
  await vi.advanceTimersByTimeAsync(500)
  expect(store.getSnapshot().activePage).toBe('RC / Actuator')
  expect(store.getSnapshot().rcActuator.virtualControl.enabled).toBe(false)
  expect(frames).toHaveLength(framesAfterError)
  runtime.dispose()
})
