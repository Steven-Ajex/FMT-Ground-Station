import {
  TAURI_PARAMETER_REQUEST_LIST_SEND_COMMAND,
  TAURI_PARAMETER_REQUEST_READ_SEND_COMMAND,
  TAURI_PARAMETER_RESTORE_ALL_DEFAULTS_SEND_COMMAND,
  TAURI_PARAMETER_RESTORE_DEFAULT_SEND_COMMAND,
  TAURI_PARAMETER_SET_SEND_COMMAND,
} from './tauriCommands'
import { resolveInvoke, type TauriInvoke } from './tauriRuntime'

export interface ParameterSetRequest {
  name: string
  value: string
}

export interface TauriParameterBridge {
  send: (request: ParameterSetRequest) => Promise<void>
  requestRead: (name: string) => Promise<void>
  requestList: () => Promise<void>
  restoreDefault: (name: string) => Promise<void>
  restoreAllDefaults: () => Promise<void>
}

export function createTauriParameterBridge({
  invoke,
}: {
  invoke?: TauriInvoke
} = {}): TauriParameterBridge {
  const resolvedInvoke = resolveInvoke(invoke)

  if (!resolvedInvoke) {
    return {
      send: async () => {
        throw new Error('Tauri parameter bridge is not available in this runtime yet')
      },
      requestRead: async () => {
        throw new Error('Tauri parameter bridge is not available in this runtime yet')
      },
      requestList: async () => {
        throw new Error('Tauri parameter bridge is not available in this runtime yet')
      },
      restoreDefault: async () => {
        throw new Error('Tauri parameter bridge is not available in this runtime yet')
      },
      restoreAllDefaults: async () => {
        throw new Error('Tauri parameter bridge is not available in this runtime yet')
      },
    }
  }

  return {
    send: async (request) => {
      await resolvedInvoke(TAURI_PARAMETER_SET_SEND_COMMAND, { request })
    },
    requestRead: async (name) => {
      await resolvedInvoke(TAURI_PARAMETER_REQUEST_READ_SEND_COMMAND, { name })
    },
    requestList: async () => {
      await resolvedInvoke(TAURI_PARAMETER_REQUEST_LIST_SEND_COMMAND)
    },
    restoreDefault: async (name) => {
      await resolvedInvoke(TAURI_PARAMETER_RESTORE_DEFAULT_SEND_COMMAND, { name })
    },
    restoreAllDefaults: async () => {
      await resolvedInvoke(TAURI_PARAMETER_RESTORE_ALL_DEFAULTS_SEND_COMMAND)
    },
  }
}
