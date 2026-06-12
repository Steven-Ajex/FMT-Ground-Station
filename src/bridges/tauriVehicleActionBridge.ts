import {
  TAURI_REPOSITION_SEND_COMMAND,
  TAURI_VEHICLE_ACTION_SEND_COMMAND,
} from './tauriCommands'
import { resolveInvoke, type TauriInvoke } from './tauriRuntime'

export interface VehicleActionRequest {
  action:
    | 'arm'
    | 'disarm'
    | 'takeoff'
    | 'land'
    | 'hold'
    | 'return'
    | 'vtol-transition'
    | 'vtol-retransition'
    | 'mode-manual'
    | 'mode-stabilize'
    | 'mode-altitude'
    | 'mode-position'
    | 'mode-mission'
    | 'mode-offboard'
  label: string
}

export interface RepositionRequest {
  lat: number
  lon: number
  alt: number
}

export interface TauriVehicleActionBridge {
  send: (request: VehicleActionRequest) => Promise<void>
  sendReposition: (request: RepositionRequest) => Promise<void>
}

export function createTauriVehicleActionBridge({
  invoke,
}: {
  invoke?: TauriInvoke
} = {}): TauriVehicleActionBridge {
  const resolvedInvoke = resolveInvoke(invoke)

  if (!resolvedInvoke) {
    return {
      send: async () => {
        throw new Error('Tauri vehicle action bridge is not available in this runtime yet')
      },
      sendReposition: async () => {
        throw new Error('Tauri vehicle action bridge is not available in this runtime yet')
      },
    }
  }

  return {
    send: async (request) => {
      await resolvedInvoke(TAURI_VEHICLE_ACTION_SEND_COMMAND, { request })
    },
    sendReposition: async (request) => {
      await resolvedInvoke(TAURI_REPOSITION_SEND_COMMAND, { request })
    },
  }
}
