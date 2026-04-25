import { TAURI_CALIBRATION_COMMAND_SEND_COMMAND } from './tauriCommands'
import { resolveInvoke, type TauriInvoke } from './tauriRuntime'

export interface CalibrationCommandRequest {
  workflow: 'Gyro' | 'Accelerometer' | 'Magnetometer' | 'Level' | 'Cancel'
  label: string
}

export interface TauriCalibrationBridge {
  send: (request: CalibrationCommandRequest) => Promise<void>
}

export function createTauriCalibrationBridge({
  invoke,
}: {
  invoke?: TauriInvoke
} = {}): TauriCalibrationBridge {
  const resolvedInvoke = resolveInvoke(invoke)

  if (!resolvedInvoke) {
    return {
      send: async () => {
        throw new Error('Tauri calibration bridge is not available in this runtime yet')
      },
    }
  }

  return {
    send: async (request) => {
      await resolvedInvoke(TAURI_CALIBRATION_COMMAND_SEND_COMMAND, { request })
    },
  }
}
