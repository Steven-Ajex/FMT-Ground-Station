import { describe, expect, it, vi } from 'vitest'

import {
  TAURI_MISSION_ACK_SEND_COMMAND,
  TAURI_MISSION_COUNT_SEND_COMMAND,
  TAURI_MISSION_ITEM_INT_SEND_COMMAND,
  TAURI_MISSION_REQUEST_INT_SEND_COMMAND,
  TAURI_MISSION_REQUEST_LIST_SEND_COMMAND,
} from './tauriCommands'
import { createTauriMissionBridge } from './tauriMissionBridge'

describe('createTauriMissionBridge', () => {
  it('calls tauri invoke for mission upload and download commands', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    const bridge = createTauriMissionBridge({ invoke })

    await bridge.requestList()
    await bridge.sendCount({ count: 4 })
    await bridge.requestItem({ sequence: 2 })
    await bridge.sendItem({
      sequence: 2,
      type: 'WAYPOINT',
      lat: 31.23042,
      lon: 121.4737,
      alt: 48,
      action: 'Track corridor entry',
      acceptanceRadius: 8,
      current: false,
      autocontinue: true,
    })
    await bridge.sendAck({ result: 0 })

    expect(invoke).toHaveBeenNthCalledWith(1, TAURI_MISSION_REQUEST_LIST_SEND_COMMAND)
    expect(invoke).toHaveBeenNthCalledWith(2, TAURI_MISSION_COUNT_SEND_COMMAND, {
      request: { count: 4 },
    })
    expect(invoke).toHaveBeenNthCalledWith(3, TAURI_MISSION_REQUEST_INT_SEND_COMMAND, {
      request: { sequence: 2 },
    })
    expect(invoke).toHaveBeenNthCalledWith(4, TAURI_MISSION_ITEM_INT_SEND_COMMAND, {
      request: {
        sequence: 2,
        type: 'WAYPOINT',
        lat: 31.23042,
        lon: 121.4737,
        alt: 48,
        action: 'Track corridor entry',
        acceptanceRadius: 8,
        current: false,
        autocontinue: true,
      },
    })
    expect(invoke).toHaveBeenNthCalledWith(5, TAURI_MISSION_ACK_SEND_COMMAND, {
      request: { result: 0 },
    })
  })

  it('throws a clear error when tauri invoke is unavailable', async () => {
    const bridge = createTauriMissionBridge()

    await expect(bridge.requestList()).rejects.toThrow(
      'Tauri mission bridge is not available in this runtime yet',
    )
  })
})
