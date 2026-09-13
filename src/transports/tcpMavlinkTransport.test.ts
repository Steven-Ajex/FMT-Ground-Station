import { describe, expect, it, vi } from 'vitest'

import type { MavlinkTelemetryEvent } from '../adapters/mavlinkTelemetryAdapter'
import { createTcpMavlinkTransport } from './tcpMavlinkTransport'

describe('createTcpMavlinkTransport', () => {
  it('emits connecting and connected when the bridge opens successfully', async () => {
    const events: MavlinkTelemetryEvent[] = []
    const bridge = {
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    }

    const transport = createTcpMavlinkTransport({ bridge })

    await transport.connect(
      {
        label: 'TCP 5760',
        protocol: 'tcp',
        endpoint: '127.0.0.1:5760',
      },
      (event) => events.push(event),
    )

    expect(bridge.open).toHaveBeenCalledOnce()
    expect(events).toEqual([
      { type: 'status', status: 'connecting' },
      { type: 'status', status: 'connected' },
    ])

    await transport.disconnect()
    expect(bridge.close).toHaveBeenCalledOnce()
  })

  it('emits an error status when the bridge open fails', async () => {
    const events: MavlinkTelemetryEvent[] = []
    const bridge = {
      open: vi.fn().mockRejectedValue(new Error('TCP bridge unavailable')),
      close: vi.fn().mockResolvedValue(undefined),
    }

    const transport = createTcpMavlinkTransport({ bridge })

    await transport.connect(
      {
        label: 'TCP 5760',
        protocol: 'tcp',
        endpoint: '127.0.0.1:5760',
      },
      (event) => events.push(event),
    )

    expect(events).toEqual([
      { type: 'status', status: 'connecting' },
      {
        type: 'status',
        status: 'error',
        detail: 'TCP bridge unavailable',
      },
    ])
  })

  it('does not reopen the bridge when connect is called twice', async () => {
    const bridge = {
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      subscribePackets: vi.fn().mockResolvedValue(() => undefined),
    }

    const transport = createTcpMavlinkTransport({ bridge })
    const onEvent = vi.fn()

    await transport.connect(
      {
        label: 'TCP 5760',
        protocol: 'tcp',
        endpoint: '127.0.0.1:5760',
      },
      onEvent,
    )
    await transport.connect(
      {
        label: 'TCP 5760',
        protocol: 'tcp',
        endpoint: '127.0.0.1:5760',
      },
      onEvent,
    )

    expect(bridge.open).toHaveBeenCalledOnce()
  })

  it('uses the default tauri bridge when no bridge override is provided', async () => {
    const events: MavlinkTelemetryEvent[] = []
    const transport = createTcpMavlinkTransport()

    await transport.connect(
      {
        label: 'TCP 5760',
        protocol: 'tcp',
        endpoint: '127.0.0.1:5760',
      },
      (event) => events.push(event),
    )

    expect(events).toEqual([
      { type: 'status', status: 'connecting' },
      {
        type: 'status',
        status: 'error',
        detail: 'Tauri TCP MAVLink packet listener is not available in this runtime yet',
      },
    ])
  })

  it('forwards bridge packet events as raw packet telemetry events', async () => {
    const events: MavlinkTelemetryEvent[] = []
    let packetListener:
      | ((packet: { size: number; payloadHex: string; peer: string }) => void)
      | undefined
    const bridge = {
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      subscribePackets: vi.fn(async (handler) => {
        packetListener = handler
        return () => undefined
      }),
    }

    const transport = createTcpMavlinkTransport({ bridge })

    await transport.connect(
      {
        label: 'TCP 5760',
        protocol: 'tcp',
        endpoint: '127.0.0.1:5760',
      },
      (event) => events.push(event),
    )

    packetListener?.({
      size: 8,
      payloadHex: 'fe09010203040506',
      peer: '127.0.0.1:5760',
    })

    expect(events).toContainEqual({
      type: 'packet',
      size: 8,
      payloadHex: 'fe09010203040506',
      peer: '127.0.0.1:5760',
    })
  })
})
