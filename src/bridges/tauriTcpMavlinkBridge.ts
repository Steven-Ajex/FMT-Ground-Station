import type {
  MavlinkPacketFrame,
  MavlinkSemanticEvent,
  MavlinkTelemetryConfig,
} from '../adapters/mavlinkTelemetryAdapter'
import type { TcpMavlinkBridge } from '../transports/tcpMavlinkTransport'
import {
  TAURI_TCP_MAVLINK_CLOSE_COMMAND,
  TAURI_TCP_MAVLINK_OPEN_COMMAND,
  TAURI_TCP_MAVLINK_PACKET_EVENT,
  TAURI_TCP_MAVLINK_SEMANTIC_EVENT,
} from './tauriCommands'
import {
  debugRuntimeLog,
  resolveInvoke,
  resolveListen,
  type TauriInvoke,
  type TauriListen,
} from './tauriRuntime'

export function createTauriTcpMavlinkBridge({
  invoke,
  listen,
}: {
  invoke?: TauriInvoke
  listen?: TauriListen
} = {}): TcpMavlinkBridge {
  const resolvedInvoke = resolveInvoke(invoke)
  const resolvedListen = resolveListen(listen)

  if (!resolvedInvoke) {
    return {
      open: async () => {
        throw new Error('Tauri TCP MAVLink bridge is not available in this runtime yet')
      },
      close: async () => undefined,
      subscribePackets: async () => {
        throw new Error('Tauri TCP MAVLink packet listener is not available in this runtime yet')
      },
      subscribeSemanticEvents: async () => {
        throw new Error('Tauri TCP MAVLink semantic listener is not available in this runtime yet')
      },
    }
  }

  return {
    open: async (config: MavlinkTelemetryConfig) => {
      await debugRuntimeLog(
        `[frontend][tcp-bridge] open label=${config.label} endpoint=${config.endpoint}`,
      )

      try {
        await resolvedInvoke(TAURI_TCP_MAVLINK_OPEN_COMMAND, { config })
        await debugRuntimeLog(
          `[frontend][tcp-bridge] open ok label=${config.label} endpoint=${config.endpoint}`,
        )
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        await debugRuntimeLog(
          `[frontend][tcp-bridge] open failed label=${config.label} endpoint=${config.endpoint} detail=${detail}`,
        )
        throw error
      }
    },
    close: async () => {
      await resolvedInvoke(TAURI_TCP_MAVLINK_CLOSE_COMMAND)
    },
    subscribePackets: async (onPacket) => {
      if (!resolvedListen) {
        throw new Error('Tauri TCP MAVLink packet listener is not available in this runtime yet')
      }

      let loggedFirstPacket = false
      const unlisten = await resolvedListen(
        TAURI_TCP_MAVLINK_PACKET_EVENT,
        (event: { payload: MavlinkPacketFrame }) => {
          if (!loggedFirstPacket) {
            loggedFirstPacket = true
            void debugRuntimeLog(
              `[frontend][tcp-bridge] first packet size=${event.payload.size} peer=${event.payload.peer}`,
            )
          }
          onPacket(event.payload)
        },
      )

      return () => {
        unlisten()
      }
    },
    subscribeSemanticEvents: async (onEvent) => {
      if (!resolvedListen) {
        throw new Error('Tauri TCP MAVLink semantic listener is not available in this runtime yet')
      }

      let loggedFirstSemantic = false
      const unlisten = await resolvedListen<MavlinkSemanticEvent>(
        TAURI_TCP_MAVLINK_SEMANTIC_EVENT,
        (event) => {
          if (!loggedFirstSemantic) {
            loggedFirstSemantic = true
            void debugRuntimeLog(
              `[frontend][tcp-bridge] first semantic payload=${JSON.stringify(event.payload)}`,
            )
          }
          onEvent(event.payload)
        },
      )

      return () => {
        unlisten()
      }
    },
  }
}
