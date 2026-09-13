import { createMavlinkTransportLifecycle } from './mavlinkTransportLifecycle'
import type {
  MavlinkPacketFrame,
  MavlinkSemanticEvent,
  MavlinkTelemetryConfig,
  MavlinkTelemetryTransport,
} from '../adapters/mavlinkTelemetryAdapter'
import { createTauriSerialMavlinkBridge } from '../bridges/tauriSerialMavlinkBridge'

export interface SerialMavlinkBridge {
  open: (config: MavlinkTelemetryConfig) => void | Promise<void>
  close: () => void | Promise<void>
  subscribePackets?: (
    onPacket: (packet: MavlinkPacketFrame) => void,
  ) => Promise<() => void> | (() => void)
  subscribeSemanticEvents?: (
    onEvent: (event: MavlinkSemanticEvent) => void,
  ) => Promise<() => void> | (() => void)
}

export function createSerialMavlinkTransport({
  bridge = createTauriSerialMavlinkBridge(),
}: {
  bridge?: SerialMavlinkBridge
} = {}): MavlinkTelemetryTransport {
  return createMavlinkTransportLifecycle(bridge, 'serial')
}
