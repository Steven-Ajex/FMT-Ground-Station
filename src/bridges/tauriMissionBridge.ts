import {
  TAURI_MISSION_ACK_SEND_COMMAND,
  TAURI_MISSION_COUNT_SEND_COMMAND,
  TAURI_MISSION_ITEM_INT_SEND_COMMAND,
  TAURI_MISSION_REQUEST_INT_SEND_COMMAND,
  TAURI_MISSION_REQUEST_LIST_SEND_COMMAND,
} from './tauriCommands'
import { resolveInvoke, type TauriInvoke } from './tauriRuntime'

export interface MissionUploadCountRequest {
  count: number
}

export interface MissionRequestItemRequest {
  sequence: number
}

export interface MissionAckRequest {
  result: number
}

export interface MissionItemRequest {
  sequence: number
  type: 'TAKEOFF' | 'WAYPOINT' | 'LOITER' | 'VTOL_TRANSITION' | 'LAND'
  lat: number
  lon: number
  alt: number
  action: string
  acceptanceRadius: number
  current: boolean
  autocontinue: boolean
}

export interface TauriMissionBridge {
  requestList: () => Promise<void>
  sendCount: (request: MissionUploadCountRequest) => Promise<void>
  requestItem: (request: MissionRequestItemRequest) => Promise<void>
  sendItem: (request: MissionItemRequest) => Promise<void>
  sendAck: (request: MissionAckRequest) => Promise<void>
}

export function createTauriMissionBridge({
  invoke,
}: {
  invoke?: TauriInvoke
} = {}): TauriMissionBridge {
  const resolvedInvoke = resolveInvoke(invoke)

  if (!resolvedInvoke) {
    const unavailable = async () => {
      throw new Error('Tauri mission bridge is not available in this runtime yet')
    }

    return {
      requestList: unavailable,
      sendCount: unavailable,
      requestItem: unavailable,
      sendItem: unavailable,
      sendAck: unavailable,
    }
  }

  return {
    requestList: async () => {
      await resolvedInvoke(TAURI_MISSION_REQUEST_LIST_SEND_COMMAND)
    },
    sendCount: async (request) => {
      await resolvedInvoke(TAURI_MISSION_COUNT_SEND_COMMAND, { request })
    },
    requestItem: async (request) => {
      await resolvedInvoke(TAURI_MISSION_REQUEST_INT_SEND_COMMAND, { request })
    },
    sendItem: async (request) => {
      await resolvedInvoke(TAURI_MISSION_ITEM_INT_SEND_COMMAND, { request })
    },
    sendAck: async (request) => {
      await resolvedInvoke(TAURI_MISSION_ACK_SEND_COMMAND, { request })
    },
  }
}
