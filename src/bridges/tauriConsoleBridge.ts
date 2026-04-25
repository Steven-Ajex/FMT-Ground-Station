import {
  TAURI_CONSOLE_COMMAND_SEND_COMMAND,
  TAURI_CONSOLE_INTERRUPT_SEND_COMMAND,
} from './tauriCommands'
import { resolveInvoke, type TauriInvoke } from './tauriRuntime'

export interface ConsoleCommandRequest {
  command: string
}

export interface TauriConsoleBridge {
  send: (request: ConsoleCommandRequest) => Promise<void>
  interrupt: () => Promise<void>
}

export function createTauriConsoleBridge({
  invoke,
}: {
  invoke?: TauriInvoke
} = {}): TauriConsoleBridge {
  const resolvedInvoke = resolveInvoke(invoke)

  if (!resolvedInvoke) {
    return {
      send: async () => {
        throw new Error('Tauri console bridge is not available in this runtime yet')
      },
      interrupt: async () => {
        throw new Error('Tauri console bridge is not available in this runtime yet')
      },
    }
  }

  return {
    send: async (request) => {
      await resolvedInvoke(TAURI_CONSOLE_COMMAND_SEND_COMMAND, { request })
    },
    interrupt: async () => {
      await resolvedInvoke(TAURI_CONSOLE_INTERRUPT_SEND_COMMAND)
    },
  }
}
