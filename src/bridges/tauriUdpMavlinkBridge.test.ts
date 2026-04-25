import { describe, expect, it, vi } from 'vitest'

import {
  TAURI_UDP_MAVLINK_CLOSE_COMMAND,
  TAURI_UDP_MAVLINK_OPEN_COMMAND,
  TAURI_UDP_MAVLINK_PACKET_EVENT,
} from './tauriCommands'
import { createTauriUdpMavlinkBridge } from './tauriUdpMavlinkBridge'

describe('createTauriUdpMavlinkBridge', () => {
  it('calls tauri invoke to open and close the UDP backend bridge', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    const bridge = createTauriUdpMavlinkBridge({ invoke })

    await bridge.open({
      label: 'UDP 14550',
      protocol: 'udp',
      endpoint: '127.0.0.1:14550',
    })
    await bridge.close()

    expect(invoke).toHaveBeenNthCalledWith(1, TAURI_UDP_MAVLINK_OPEN_COMMAND, {
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
    })
    expect(invoke).toHaveBeenNthCalledWith(2, TAURI_UDP_MAVLINK_CLOSE_COMMAND)
  })

  it('throws a clear error when tauri invoke is unavailable', async () => {
    const bridge = createTauriUdpMavlinkBridge()

    await expect(
      bridge.open({
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      }),
    ).rejects.toThrow('Tauri UDP bridge is not available in this runtime yet')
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

    const bridge = createTauriUdpMavlinkBridge({ invoke, listen })
    const onPacket = vi.fn()

    expect(bridge.subscribePackets).toBeTypeOf('function')
    const unsubscribe = await bridge.subscribePackets!(onPacket)

    expect(listen).toHaveBeenCalledOnce()
    expect(listen).toHaveBeenCalledWith(TAURI_UDP_MAVLINK_PACKET_EVENT, expect.any(Function))

    packetListener?.({
      payload: {
        size: 4,
        payloadHex: 'fe090102',
        peer: '127.0.0.1:54020',
      },
    })

    expect(onPacket).toHaveBeenCalledWith({
      size: 4,
      payloadHex: 'fe090102',
      peer: '127.0.0.1:54020',
    })

    unsubscribe()
    expect(unlisten).toHaveBeenCalledOnce()
  })
})
