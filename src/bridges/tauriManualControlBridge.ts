import { TAURI_MANUAL_CONTROL_SEND_COMMAND } from './tauriCommands'
import { resolveInvoke, type TauriInvoke } from './tauriRuntime'

export interface ManualControlRequest {
  pitch: number
  roll: number
  throttle: number
  yaw: number
  buttons?: number
}

export interface TauriManualControlBridge {
  send: (request: ManualControlRequest) => Promise<void>
}

export function createTauriManualControlBridge({
  invoke,
}: {
  invoke?: TauriInvoke
} = {}): TauriManualControlBridge {
  const resolvedInvoke = resolveInvoke(invoke)

  if (!resolvedInvoke) {
    return {
      send: async () => {
        throw new Error('Tauri manual control bridge is not available in this runtime yet')
      },
    }
  }

  return {
    send: async (request) => {
      await resolvedInvoke(TAURI_MANUAL_CONTROL_SEND_COMMAND, { request })
    },
  }
}
