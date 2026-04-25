import { TAURI_REQUEST_AUTOPILOT_CAPABILITIES_SEND_COMMAND } from './tauriCommands'
import { resolveInvoke, type TauriInvoke } from './tauriRuntime'

export interface TauriBootstrapBridge {
  requestAutopilotCapabilities: () => Promise<void>
}

export function createTauriBootstrapBridge({
  invoke,
}: {
  invoke?: TauriInvoke
} = {}): TauriBootstrapBridge {
  const resolvedInvoke = resolveInvoke(invoke)

  if (!resolvedInvoke) {
    return {
      requestAutopilotCapabilities: async () => {
        throw new Error('Tauri bootstrap bridge is not available in this runtime yet')
      },
    }
  }

  return {
    requestAutopilotCapabilities: async () => {
      await resolvedInvoke(TAURI_REQUEST_AUTOPILOT_CAPABILITIES_SEND_COMMAND)
    },
  }
}
