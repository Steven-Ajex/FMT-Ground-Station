import type {
  MavlinkPacketFrame,
  MavlinkSemanticEvent,
  MavlinkTelemetryConfig,
  MavlinkTelemetryEvent,
  MavlinkTelemetryTransport,
} from '../adapters/mavlinkTelemetryAdapter'
import { createTauriTcpMavlinkBridge } from '../bridges/tauriTcpMavlinkBridge'
import { debugRuntimeLog } from '../bridges/tauriRuntime'

export interface TcpMavlinkBridge {
  open: (config: MavlinkTelemetryConfig) => void | Promise<void>
  close: () => void | Promise<void>
  subscribePackets?: (
    onPacket: (packet: MavlinkPacketFrame) => void,
  ) => Promise<() => void> | (() => void)
  subscribeSemanticEvents?: (
    onEvent: (event: MavlinkSemanticEvent) => void,
  ) => Promise<() => void> | (() => void)
}

export function createTcpMavlinkTransport({
  bridge = createTauriTcpMavlinkBridge(),
}: {
  bridge?: TcpMavlinkBridge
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
        void debugRuntimeLog(`[transport][tcp] connect skipped; already started label=${config.label}`)
        return
      }

      void debugRuntimeLog(`[transport][tcp] connect begin label=${config.label} endpoint=${config.endpoint}`)
      onEvent({ type: 'status', status: 'connecting' })

      try {
        await bridge.open(config)
        void debugRuntimeLog(`[transport][tcp] bridge open ok label=${config.label}`)
        if (bridge.subscribePackets) {
          void debugRuntimeLog(`[transport][tcp] subscribing packet listener label=${config.label}`)
          unsubscribePackets = await bridge.subscribePackets((packet) => {
            onEvent({
              type: 'packet',
              ...packet,
            })
          })
        }
        if (bridge.subscribeSemanticEvents) {
          void debugRuntimeLog(`[transport][tcp] subscribing semantic listener label=${config.label}`)
          unsubscribeSemanticEvents = await bridge.subscribeSemanticEvents((event) => {
            onEvent(event)
          })
        }
        started = true
        void debugRuntimeLog(`[transport][tcp] connect complete label=${config.label}`)
        onEvent({ type: 'status', status: 'connected' })
      } catch (error) {
        started = false
        void debugRuntimeLog(
          `[transport][tcp] connect failed label=${config.label} detail=${
            error instanceof Error ? error.message : String(error)
          }`,
        )
        onEvent({
          type: 'status',
          status: 'error',
          detail: error instanceof Error ? error.message : 'Unknown TCP transport error',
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
