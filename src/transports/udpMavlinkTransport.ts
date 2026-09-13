import { createMavlinkTransportLifecycle } from './mavlinkTransportLifecycle'
import type {
  MavlinkPacketFrame,
  MavlinkSemanticEvent,
  MavlinkTelemetryConfig,
  MavlinkTelemetryTransport,
} from '../adapters/mavlinkTelemetryAdapter'
import { createTauriUdpMavlinkBridge } from '../bridges/tauriUdpMavlinkBridge'

export interface UdpMavlinkBridge {
  open: (config: MavlinkTelemetryConfig) => void | Promise<void>
  close: () => void | Promise<void>
  subscribePackets?: (
    onPacket: (packet: MavlinkPacketFrame) => void,
  ) => Promise<() => void> | (() => void)
  subscribeSemanticEvents?: (
    onEvent: (event: MavlinkSemanticEvent) => void,
  ) => Promise<() => void> | (() => void)
}

export function createUdpMavlinkTransport({
  bridge = createTauriUdpMavlinkBridge(),
}: {
  bridge?: UdpMavlinkBridge
} = {}): MavlinkTelemetryTransport {
  return createMavlinkTransportLifecycle(bridge, 'udp')
}
