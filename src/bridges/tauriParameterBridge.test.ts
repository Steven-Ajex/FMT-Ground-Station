import { describe, expect, it, vi } from 'vitest'

import {
  TAURI_PARAMETER_REQUEST_LIST_SEND_COMMAND,
  TAURI_PARAMETER_REQUEST_READ_SEND_COMMAND,
  TAURI_PARAMETER_SET_SEND_COMMAND,
} from './tauriCommands'
import { createTauriParameterBridge } from './tauriParameterBridge'

describe('createTauriParameterBridge', () => {
  it('calls tauri invoke to send a parameter set request', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    const bridge = createTauriParameterBridge({ invoke })

    await bridge.send({
      name: 'CONTROL.ROLL_P',
      value: '4.20',
    })

    expect(invoke).toHaveBeenCalledWith(TAURI_PARAMETER_SET_SEND_COMMAND, {
      request: {
        name: 'CONTROL.ROLL_P',
        value: '4.20',
      },
    })
  })

  it('calls tauri invoke to request a single parameter readback', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    const bridge = createTauriParameterBridge({ invoke })

    await bridge.requestRead('CONTROL.ROLL_P')

    expect(invoke).toHaveBeenCalledWith(TAURI_PARAMETER_REQUEST_READ_SEND_COMMAND, {
      name: 'CONTROL.ROLL_P',
    })
  })

  it('calls tauri invoke to request the full parameter list', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    const bridge = createTauriParameterBridge({ invoke })

    await bridge.requestList()

    expect(invoke).toHaveBeenCalledWith(TAURI_PARAMETER_REQUEST_LIST_SEND_COMMAND)
  })

  it('throws a clear error when tauri invoke is unavailable', async () => {
    const bridge = createTauriParameterBridge()

    await expect(
      bridge.send({
        name: 'CONTROL.ROLL_P',
        value: '4.20',
      }),
    ).rejects.toThrow('Tauri parameter bridge is not available in this runtime yet')
  })
})
