import { describe, expect, it, vi } from 'vitest'

import { TAURI_CALIBRATION_COMMAND_SEND_COMMAND } from './tauriCommands'
import { createTauriCalibrationBridge } from './tauriCalibrationBridge'

describe('createTauriCalibrationBridge', () => {
  it('dispatches calibration requests through the Tauri command surface', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    const bridge = createTauriCalibrationBridge({ invoke })

    await bridge.send({
      workflow: 'Gyro',
      label: 'Gyro',
    })

    expect(invoke).toHaveBeenCalledWith(TAURI_CALIBRATION_COMMAND_SEND_COMMAND, {
      request: {
        workflow: 'Gyro',
        label: 'Gyro',
      },
    })
  })

  it('rejects when the Tauri bridge is unavailable', async () => {
    const bridge = createTauriCalibrationBridge()

    await expect(
      bridge.send({
        workflow: 'Gyro',
        label: 'Gyro',
      }),
    ).rejects.toThrow('Tauri calibration bridge is not available in this runtime yet')
  })
})
