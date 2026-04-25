import type {
  MavlinkPacketFrame,
  MavlinkSemanticEvent,
  MavlinkTelemetryConfig,
} from '../adapters/mavlinkTelemetryAdapter'
import type { SerialMavlinkBridge } from '../transports/serialMavlinkTransport'
import {
  TAURI_SERIAL_MAVLINK_CLOSE_COMMAND,
  TAURI_SERIAL_MAVLINK_OPEN_COMMAND,
  TAURI_SERIAL_MAVLINK_PACKET_EVENT,
  TAURI_SERIAL_MAVLINK_SEMANTIC_EVENT,
} from './tauriCommands'
import { resolveInvoke, resolveListen, type TauriInvoke, type TauriListen } from './tauriRuntime'

export function createTauriSerialMavlinkBridge({
  invoke,
  listen,
}: {
  invoke?: TauriInvoke
  listen?: TauriListen
} = {}): SerialMavlinkBridge {
  const resolvedInvoke = resolveInvoke(invoke)
  const resolvedListen = resolveListen(listen)

  if (!resolvedInvoke) {
    return {
      open: async () => {
        throw new Error('Tauri serial MAVLink bridge is not available in this runtime yet')
      },
      close: async () => undefined,
      subscribePackets: async () => {
        throw new Error('Tauri serial MAVLink packet listener is not available in this runtime yet')
      },
      subscribeSemanticEvents: async () => {
        throw new Error('Tauri serial MAVLink semantic listener is not available in this runtime yet')
      },
    }
  }

  return {
    open: async (config: MavlinkTelemetryConfig) => {
      await resolvedInvoke(TAURI_SERIAL_MAVLINK_OPEN_COMMAND, { config })
    },
    close: async () => {
      await resolvedInvoke(TAURI_SERIAL_MAVLINK_CLOSE_COMMAND)
    },
    subscribePackets: async (onPacket) => {
      if (!resolvedListen) {
        throw new Error('Tauri serial MAVLink packet listener is not available in this runtime yet')
      }

      const unlisten = await resolvedListen(
        TAURI_SERIAL_MAVLINK_PACKET_EVENT,
        (event: { payload: MavlinkPacketFrame }) => {
          onPacket(event.payload)
        },
      )

      return () => {
        unlisten()
      }
    },
    subscribeSemanticEvents: async (onEvent) => {
      if (!resolvedListen) {
        throw new Error('Tauri serial MAVLink semantic listener is not available in this runtime yet')
      }

      const unlisten = await resolvedListen<MavlinkSemanticEvent>(
        TAURI_SERIAL_MAVLINK_SEMANTIC_EVENT,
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
