import type {
  MavlinkPacketFrame,
  MavlinkSemanticEvent,
  MavlinkTelemetryConfig,
  MavlinkTelemetryEvent,
  MavlinkTelemetryTransport,
} from '../adapters/mavlinkTelemetryAdapter'
import { createTauriUdpMavlinkBridge } from '../bridges/tauriUdpMavlinkBridge'

export interface UdpMavlinkBridge {
  open: (config: MavlinkTelemetryConfig) => void | Promise<void>
  close: () => void | Promise<void>
  subscribePackets?: (
    onPacket: (packet: MavlinkPacketFrame) => void,
  ) => Promise<() => void> | (() => void)
  subscribeSemanticEvents?: (
    onEvent: (event: MavlinkSemanticEvent) => void,
  ) => Promise<() => void> | (() => void)
}

export function createUdpMavlinkTransport({
  bridge = createTauriUdpMavlinkBridge(),
}: {
  bridge?: UdpMavlinkBridge
} = {}): MavlinkTelemetryTransport {
  let started = false
  let activeEventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined
  let unsubscribePackets: (() => void) | undefined
  let unsubscribeSemanticEvents: (() => void) | undefined

  return {
    supportsSemanticEvents: true,
    async connect(config, onEvent) {
      activeEventHandler = onEvent

      if (started) {
        return
      }

      onEvent({ type: 'status', status: 'connecting' })

      try {
        await bridge.open(config)
        if (bridge.subscribePackets) {
          unsubscribePackets = await bridge.subscribePackets((packet) => {
            onEvent({
              type: 'packet',
              ...packet,
            })
          })
        }
        if (bridge.subscribeSemanticEvents) {
          unsubscribeSemanticEvents = await bridge.subscribeSemanticEvents((event) => {
            onEvent(event)
          })
        }
        started = true
        onEvent({ type: 'status', status: 'connected' })
      } catch (error) {
        started = false
        onEvent({
          type: 'status',
          status: 'error',
          detail: error instanceof Error ? error.message : 'Unknown UDP transport error',
        })
      }
    },
    async disconnect() {
      if (!started) {
        activeEventHandler = undefined
        return
      }

      started = false
      unsubscribePackets?.()
      unsubscribeSemanticEvents?.()
      unsubscribePackets = undefined
      unsubscribeSemanticEvents = undefined
      await bridge.close()
      activeEventHandler?.({ type: 'status', status: 'disconnected' })
      activeEventHandler = undefined
    },
  }
}
