import { describe, expect, it, vi } from 'vitest'

import {
  TAURI_CONSOLE_COMMAND_SEND_COMMAND,
  TAURI_CONSOLE_INTERRUPT_SEND_COMMAND,
} from './tauriCommands'
import { createTauriConsoleBridge } from './tauriConsoleBridge'

describe('createTauriConsoleBridge', () => {
  it('calls tauri invoke to send a console command', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    const bridge = createTauriConsoleBridge({ invoke })

    await bridge.send({
      command: 'status',
    })

    expect(invoke).toHaveBeenCalledWith(TAURI_CONSOLE_COMMAND_SEND_COMMAND, {
      request: {
        command: 'status',
      },
    })
  })

  it('throws a clear error when tauri invoke is unavailable', async () => {
    const bridge = createTauriConsoleBridge()

    await expect(
      bridge.send({
        command: 'status',
      }),
    ).rejects.toThrow('Tauri console bridge is not available in this runtime yet')
  })

  it('calls tauri invoke to send a console interrupt', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    const bridge = createTauriConsoleBridge({ invoke })

    await bridge.interrupt()

    expect(invoke).toHaveBeenCalledWith(TAURI_CONSOLE_INTERRUPT_SEND_COMMAND)
  })
})
