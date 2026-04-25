import { describe, expect, it, vi } from 'vitest'

import {
  TAURI_TCP_MAVLINK_CLOSE_COMMAND,
  TAURI_TCP_MAVLINK_OPEN_COMMAND,
  TAURI_TCP_MAVLINK_PACKET_EVENT,
} from './tauriCommands'
import { createTauriTcpMavlinkBridge } from './tauriTcpMavlinkBridge'

describe('createTauriTcpMavlinkBridge', () => {
  it('calls tauri invoke to open and close the tcp backend bridge', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    const bridge = createTauriTcpMavlinkBridge({ invoke })

    await bridge.open({
      label: 'TCP 5760',
      protocol: 'tcp',
      endpoint: '127.0.0.1:5760',
    })
    await bridge.close()

    expect(invoke).toHaveBeenNthCalledWith(1, TAURI_TCP_MAVLINK_OPEN_COMMAND, {
      config: {
        label: 'TCP 5760',
        protocol: 'tcp',
        endpoint: '127.0.0.1:5760',
      },
    })
    expect(invoke).toHaveBeenNthCalledWith(2, TAURI_TCP_MAVLINK_CLOSE_COMMAND)
  })

  it('throws a clear error when tauri invoke is unavailable', async () => {
    const bridge = createTauriTcpMavlinkBridge()

    await expect(
      bridge.open({
        label: 'TCP 5760',
        protocol: 'tcp',
        endpoint: '127.0.0.1:5760',
      }),
    ).rejects.toThrow('Tauri TCP MAVLink bridge is not available in this runtime yet')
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

    const bridge = createTauriTcpMavlinkBridge({ invoke, listen })
    const onPacket = vi.fn()

    expect(bridge.subscribePackets).toBeTypeOf('function')
    const unsubscribe = await bridge.subscribePackets!(onPacket)

    expect(listen).toHaveBeenCalledOnce()
    expect(listen).toHaveBeenCalledWith(TAURI_TCP_MAVLINK_PACKET_EVENT, expect.any(Function))

    packetListener?.({
      payload: {
        size: 4,
        payloadHex: 'fe090102',
        peer: '127.0.0.1:5760',
      },
    })

    expect(onPacket).toHaveBeenCalledWith({
      size: 4,
      payloadHex: 'fe090102',
      peer: '127.0.0.1:5760',
    })

    unsubscribe()
    expect(unlisten).toHaveBeenCalledOnce()
  })
})
