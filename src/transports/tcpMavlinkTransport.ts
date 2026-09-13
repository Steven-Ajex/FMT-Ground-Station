import { createMavlinkTransportLifecycle } from './mavlinkTransportLifecycle'
import type {
  MavlinkPacketFrame,
  MavlinkSemanticEvent,
  MavlinkTelemetryConfig,
  MavlinkTelemetryTransport,
} from '../adapters/mavlinkTelemetryAdapter'
import { createTauriTcpMavlinkBridge } from '../bridges/tauriTcpMavlinkBridge'

export interface TcpMavlinkBridge {
  open: (config: MavlinkTelemetryConfig) => void | Promise<void>
  close: () => void | Promise<void>
  subscribePackets?: (
    onPacket: (packet: MavlinkPacketFrame) => void,
  ) => Promise<() => void> | (() => void)
  subscribeSemanticEvents?: (
    onEvent: (event: MavlinkSemanticEvent) => void,
  ) => Promise<() => void> | (() => void)
}

export function createTcpMavlinkTransport({
  bridge = createTauriTcpMavlinkBridge(),
}: {
  bridge?: TcpMavlinkBridge
} = {}): MavlinkTelemetryTransport {
  return createMavlinkTransportLifecycle(bridge, 'tcp')
}
