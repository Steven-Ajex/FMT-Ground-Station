import { createMavlinkTelemetryAdapter, type MavlinkTelemetryConfig } from '../adapters/mavlinkTelemetryAdapter'
import { mockTelemetryAdapter } from '../adapters/mockTelemetryAdapter'
import type { GroundStationTelemetryAdapter } from '../adapters/telemetryAdapter'
import type { GroundStationState, SettingsSnapshot } from '../types/ground-station'
import { createSerialMavlinkTransport } from '../transports/serialMavlinkTransport'
import { createTcpMavlinkTransport } from '../transports/tcpMavlinkTransport'
import { createUdpMavlinkTransport } from '../transports/udpMavlinkTransport'
import { hasTauriRuntime } from '../bridges/tauriRuntime'

type SettingsLike = Pick<GroundStationState, 'settings'> | SettingsSnapshot | undefined

function resolveSettingsSnapshot(settings: SettingsLike) {
  if (!settings) {
    return undefined
  }

  return 'settings' in settings ? settings.settings : settings
}

function getSettingValue(settings: SettingsLike, name: string, fallback: string) {
  const snapshot = resolveSettingsSnapshot(settings)
  return snapshot?.entries.find((entry) => entry.name === name)?.value ?? fallback
}

export function resolveTelemetryConfigForLink(
  linkLabel: string,
  settings?: SettingsLike,
): MavlinkTelemetryConfig | null {
  if (linkLabel === 'CUAV WLink WiFi' || linkLabel === 'UDP 14550') {
    return {
      label: linkLabel,
      protocol: 'udp',
      endpoint: getSettingValue(settings, 'CUAV WLink Endpoint', '0.0.0.0:14550'),
    }
  }

  if (linkLabel === 'Telemetry Radio') {
    return {
      label: linkLabel,
      protocol: 'serial',
      endpoint: getSettingValue(settings, 'Telemetry Radio Port', '/dev/tty.usbserial-telemetry'),
      baudRate: Number.parseInt(
        getSettingValue(settings, 'Telemetry Radio Baud', '57600'),
        10,
      ),
    }
  }

  if (linkLabel === 'USB Flight Controller' || linkLabel === 'USB Console') {
    return {
      label: linkLabel,
      protocol: 'serial',
      endpoint: getSettingValue(settings, 'USB FC Port', '/dev/tty.usbmodemfmt'),
      baudRate: Number.parseInt(getSettingValue(settings, 'USB FC Baud', '921600'), 10),
    }
  }

  if (
    linkLabel === 'QEMU Simulation'
    || linkLabel === 'TCP Relay 5760'
    || linkLabel === 'TCP 5760'
  ) {
    return {
      label: linkLabel,
      protocol: 'tcp',
      endpoint: getSettingValue(settings, 'TCP Relay Endpoint', '127.0.0.1:5760'),
    }
  }

  return null
}

export function createTelemetryAdapterForLink(
  linkLabel: string,
  {
    runtimeAvailable,
    settings,
  }: { runtimeAvailable?: boolean; settings?: SettingsLike } = {},
): GroundStationTelemetryAdapter {
  const config = resolveTelemetryConfigForLink(linkLabel, settings)

  if (!config) {
    return mockTelemetryAdapter
  }

  /*
   * Prefer the real transport whenever we have a concrete link profile.
   * Falling back to mock data in a packaged desktop build makes broken
   * communication look superficially healthy, which is much worse than
   * surfacing a real transport error.
   */
  if (runtimeAvailable === false && !hasTauriRuntime()) {
    return mockTelemetryAdapter
  }

  const transport =
    config.protocol === 'serial'
      ? createSerialMavlinkTransport()
      : config.protocol === 'tcp'
        ? createTcpMavlinkTransport()
        : createUdpMavlinkTransport()

  return createMavlinkTelemetryAdapter({
    config,
    transport,
  })
}
