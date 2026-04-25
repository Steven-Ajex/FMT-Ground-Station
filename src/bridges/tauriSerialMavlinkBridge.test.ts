import { describe, expect, it, vi } from 'vitest'

import {
  TAURI_SERIAL_MAVLINK_CLOSE_COMMAND,
  TAURI_SERIAL_MAVLINK_OPEN_COMMAND,
  TAURI_SERIAL_MAVLINK_PACKET_EVENT,
} from './tauriCommands'
import { createTauriSerialMavlinkBridge } from './tauriSerialMavlinkBridge'

describe('createTauriSerialMavlinkBridge', () => {
  it('calls tauri invoke to open and close the serial backend bridge', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    const bridge = createTauriSerialMavlinkBridge({ invoke })

    await bridge.open({
      label: 'USB Serial',
      protocol: 'serial',
      endpoint: '/dev/tty.usbmodemfmt',
      baudRate: 921600,
    })
    await bridge.close()

    expect(invoke).toHaveBeenNthCalledWith(1, TAURI_SERIAL_MAVLINK_OPEN_COMMAND, {
      config: {
        label: 'USB Serial',
        protocol: 'serial',
        endpoint: '/dev/tty.usbmodemfmt',
        baudRate: 921600,
      },
    })
    expect(invoke).toHaveBeenNthCalledWith(2, TAURI_SERIAL_MAVLINK_CLOSE_COMMAND)
  })

  it('throws a clear error when tauri invoke is unavailable', async () => {
    const bridge = createTauriSerialMavlinkBridge()

    await expect(
      bridge.open({
        label: 'USB Serial',
        protocol: 'serial',
        endpoint: '/dev/tty.usbmodemfmt',
        baudRate: 921600,
      }),
    ).rejects.toThrow('Tauri serial MAVLink bridge is not available in this runtime yet')
  })

  it('subscribes to packet events and forwards payloads to the caller', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    const unlisten = vi.fn()
    let packetListener:
      | ((event: { payload: { size: number; payloadHex: string; peer: string } }) => void)
      | undefined

    const listen = vi.fn(async (_eventName, handler) => {
      packetListener = handler
      return unlisten
    })

    const bridge = createTauriSerialMavlinkBridge({ invoke, listen })
    const onPacket = vi.fn()

    expect(bridge.subscribePackets).toBeTypeOf('function')
    const unsubscribe = await bridge.subscribePackets!(onPacket)

    expect(listen).toHaveBeenCalledOnce()
    expect(listen).toHaveBeenCalledWith(TAURI_SERIAL_MAVLINK_PACKET_EVENT, expect.any(Function))

    packetListener?.({
      payload: {
        size: 4,
        payloadHex: 'fe090102',
        peer: '/dev/tty.usbmodemfmt',
      },
    })

    expect(onPacket).toHaveBeenCalledWith({
      size: 4,
      payloadHex: 'fe090102',
      peer: '/dev/tty.usbmodemfmt',
    })

    unsubscribe()
    expect(unlisten).toHaveBeenCalledOnce()
  })
})
