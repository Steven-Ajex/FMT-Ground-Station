import { describe, expect, it } from 'vitest'

import { mockTelemetryAdapter } from '../adapters/mockTelemetryAdapter'
import { createTelemetryAdapterForLink, resolveTelemetryConfigForLink } from './telemetryProfiles'

describe('telemetryProfiles', () => {
  it('resolves the default udp link profile', () => {
    expect(resolveTelemetryConfigForLink('UDP 14550')).toEqual({
      label: 'UDP 14550',
      protocol: 'udp',
      endpoint: '0.0.0.0:14550',
    })
  })

  it('resolves the usb serial link profile', () => {
    expect(resolveTelemetryConfigForLink('USB Console')).toEqual({
      label: 'USB Console',
      protocol: 'serial',
      endpoint: '/dev/tty.usbmodemfmt',
      baudRate: 921600,
    })
  })

  it('resolves the tcp link profile', () => {
    expect(resolveTelemetryConfigForLink('TCP 5760')).toEqual({
      label: 'TCP 5760',
      protocol: 'tcp',
      endpoint: '127.0.0.1:5760',
    })
  })

  it('falls back to the mock adapter when runtime access is unavailable', () => {
    expect(createTelemetryAdapterForLink('USB Console', { runtimeAvailable: false })).toBe(
      mockTelemetryAdapter,
    )
  })

  it('creates a real serial adapter when runtime access is available', () => {
    const adapter = createTelemetryAdapterForLink('USB Console', { runtimeAvailable: true })

    expect(adapter.id).toBe('mavlink-serial-/dev/tty.usbmodemfmt')
  })

  it('creates a real tcp adapter when runtime access is available', () => {
    const adapter = createTelemetryAdapterForLink('TCP 5760', { runtimeAvailable: true })

    expect(adapter.id).toBe('mavlink-tcp-127.0.0.1:5760')
  })
})
