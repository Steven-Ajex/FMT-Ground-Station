import type { MavlinkTelemetryEvent, MavlinkTelemetryTransport } from '../adapters/mavlinkTelemetryAdapter'
import type { UdpMavlinkBridge } from './udpMavlinkTransport'
// Native runtimes are singletons per protocol. Serialize even across profile instances.
type Lane = { tail: Promise<void>; release?: () => Promise<void> }
const lanes = new Map<string, Lane>()
export function createMavlinkTransportLifecycle(bridge: UdpMavlinkBridge, protocol: string): MavlinkTelemetryTransport {
  const lane = lanes.get(protocol) ?? { tail: Promise.resolve() }
  lanes.set(protocol, lane)
  let generation = 0
  let requested = false
  let pending = Promise.resolve()
  let release: (() => Promise<void>) | undefined
  let handler: ((event: MavlinkTelemetryEvent) => void) | undefined
  const enqueue = (work: () => Promise<void>) => {
    const result = lane.tail.then(work)
    lane.tail = result.catch(() => undefined)
    return result
  }
  return {
    supportsSemanticEvents: !!bridge.subscribeSemanticEvents,
    connect(config, onEvent) {
      if (requested) return pending
      requested = true
      handler = onEvent
      const token = ++generation
      const emit = (event: MavlinkTelemetryEvent) => { if (token === generation && requested) onEvent(event) }
      emit({ type: 'status', status: 'connecting' })
      pending = enqueue(async () => {
        if (token !== generation) return
        const unlisten: (() => void)[] = []
        let opened = false
        const cleanup = async () => {
          // Invalidate this session before closing the native reader.
          if (token === generation) requested = false
          for (const stop of unlisten.splice(0)) stop()
          if (opened) { opened = false; await bridge.close() }
          if (lane.release === cleanup) lane.release = undefined
          if (release === cleanup) release = undefined
        }
        try {
          await lane.release?.()
          if (token !== generation) return
          release = cleanup
          lane.release = cleanup
          if (bridge.subscribePackets) unlisten.push(await bridge.subscribePackets(packet => emit({ type: 'packet', ...packet })))
          if (bridge.subscribeSemanticEvents) unlisten.push(await bridge.subscribeSemanticEvents(emit))
          if (token !== generation) { await cleanup(); return }
          opened = true
          await bridge.open(config)
          if (token !== generation) { await cleanup(); return }
          emit({ type: 'status', status: 'connected' })
        } catch (error) {
          const current = token === generation
          await cleanup().catch(() => undefined)
          if (current) onEvent({ type: 'status', status: 'error', detail: error instanceof Error ? error.message : `Unknown ${protocol} transport error` })
        }
      })
      return pending
    },
    disconnect() {
      const token = ++generation
      requested = false
      const previousHandler = handler
      handler = undefined
      return enqueue(async () => {
        await release?.()
        if (token === generation) previousHandler?.({ type: 'status', status: 'disconnected' })
      })
    },
  }
}
