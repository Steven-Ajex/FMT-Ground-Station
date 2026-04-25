import type {
  MavlinkPacketFrame,
  MavlinkSemanticEvent,
  MavlinkTelemetryConfig,
} from '../adapters/mavlinkTelemetryAdapter'
import type { UdpMavlinkBridge } from '../transports/udpMavlinkTransport'
import {
  TAURI_UDP_MAVLINK_CLOSE_COMMAND,
  TAURI_UDP_MAVLINK_OPEN_COMMAND,
  TAURI_UDP_MAVLINK_PACKET_EVENT,
  TAURI_UDP_MAVLINK_SEMANTIC_EVENT,
} from './tauriCommands'
import { resolveInvoke, resolveListen, type TauriInvoke, type TauriListen } from './tauriRuntime'

export function createTauriUdpMavlinkBridge({
  invoke,
  listen,
}: {
  invoke?: TauriInvoke
  listen?: TauriListen
} = {}): UdpMavlinkBridge {
  const resolvedInvoke = resolveInvoke(invoke)
  const resolvedListen = resolveListen(listen)

  if (!resolvedInvoke) {
    return {
      open: async () => {
        throw new Error('Tauri UDP bridge is not available in this runtime yet')
      },
      close: async () => undefined,
      subscribePackets: async () => {
        throw new Error('Tauri UDP packet listener is not available in this runtime yet')
      },
      subscribeSemanticEvents: async () => {
        throw new Error('Tauri UDP MAVLink semantic listener is not available in this runtime yet')
      },
    }
  }

  return {
    open: async (config: MavlinkTelemetryConfig) => {
      await resolvedInvoke(TAURI_UDP_MAVLINK_OPEN_COMMAND, { config })
    },
    close: async () => {
      await resolvedInvoke(TAURI_UDP_MAVLINK_CLOSE_COMMAND)
    },
    subscribePackets: async (onPacket) => {
      if (!resolvedListen) {
        throw new Error('Tauri UDP packet listener is not available in this runtime yet')
      }

      const unlisten = await resolvedListen(TAURI_UDP_MAVLINK_PACKET_EVENT, (event: { payload: MavlinkPacketFrame }) => {
        onPacket(event.payload)
      })

      return () => {
        unlisten()
      }
    },
    subscribeSemanticEvents: async (onEvent) => {
      if (!resolvedListen) {
        throw new Error('Tauri UDP MAVLink semantic listener is not available in this runtime yet')
      }

      const unlisten = await resolvedListen<MavlinkSemanticEvent>(
        TAURI_UDP_MAVLINK_SEMANTIC_EVENT,
        (event) => {
          onEvent(event.payload)
        },
      )

      return () => {
        unlisten()
      }
    },
  }
}
