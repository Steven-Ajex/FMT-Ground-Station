import { describe, expect, it, vi } from 'vitest'

import { TAURI_VEHICLE_ACTION_SEND_COMMAND } from './tauriCommands'
import { createTauriVehicleActionBridge } from './tauriVehicleActionBridge'

describe('createTauriVehicleActionBridge', () => {
  it('calls tauri invoke to send a vehicle action', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    const bridge = createTauriVehicleActionBridge({ invoke })

    await bridge.send({
      action: 'arm',
      label: 'Arm',
    })

    expect(invoke).toHaveBeenCalledWith(TAURI_VEHICLE_ACTION_SEND_COMMAND, {
      request: {
        action: 'arm',
        label: 'Arm',
      },
    })
  })

  it('sends takeoff actions through the same tauri command bridge', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    const bridge = createTauriVehicleActionBridge({ invoke })

    await bridge.send({
      action: 'takeoff',
      label: 'Takeoff',
    })

    expect(invoke).toHaveBeenCalledWith(TAURI_VEHICLE_ACTION_SEND_COMMAND, {
      request: {
        action: 'takeoff',
        label: 'Takeoff',
      },
    })
  })

  it('sends vtol transition actions through the same tauri command bridge', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    const bridge = createTauriVehicleActionBridge({ invoke })

    await bridge.send({
      action: 'vtol-transition',
      label: 'Transition to Fixwing',
    })

    expect(invoke).toHaveBeenCalledWith(TAURI_VEHICLE_ACTION_SEND_COMMAND, {
      request: {
        action: 'vtol-transition',
        label: 'Transition to Fixwing',
      },
    })
  })

  it('throws a clear error when tauri invoke is unavailable', async () => {
    const bridge = createTauriVehicleActionBridge()

    await expect(
      bridge.send({
        action: 'return',
        label: 'Return',
      }),
    ).rejects.toThrow('Tauri vehicle action bridge is not available in this runtime yet')
  })
})
