import { describe, expect, it } from 'vitest'
import { createUdpMavlinkTransport } from './udpMavlinkTransport'
import { createSerialMavlinkTransport } from './serialMavlinkTransport'
import { createTcpMavlinkTransport } from './tcpMavlinkTransport'
import type { MavlinkSemanticEvent, MavlinkTelemetryEvent } from '../adapters/mavlinkTelemetryAdapter'
for (const factory of [createUdpMavlinkTransport, createSerialMavlinkTransport, createTcpMavlinkTransport]) {
  describe(factory.name, () => {
    it('subscribes before open so the first heartbeat is delivered', async () => {
      let listener: ((event: MavlinkSemanticEvent) => void) | undefined
      const events: MavlinkTelemetryEvent[] = []
      const transport = factory({ bridge: {
        subscribeSemanticEvents: cb => { listener = cb; return () => { listener = undefined } },
        open: () => { listener?.({ type: 'heartbeat', mode: 'MANUAL', armState: 'DISARMED', mavType: 2 }) },
        close: () => {},
      } })
      await transport.connect({ label: 'test', protocol: 'udp', endpoint: 'test' }, e => events.push(e))
      expect(events.some(e => e.type === 'heartbeat')).toBe(true)
      await transport.disconnect()
    })
    it('disconnect cancels in-flight open and suppresses stale events', async () => {
      let finish!: () => void
      let begun!: () => void
      const entered = new Promise<void>(r => { begun = r })
      const opening = new Promise<void>(r => { finish = r })
      let active = false
      let listener: ((event: MavlinkSemanticEvent) => void) | undefined
      let unlistened = false
      const events: MavlinkTelemetryEvent[] = []
      const transport = factory({ bridge: {
        open: async () => { begun(); await opening; active = true },
        close: () => { active = false },
        subscribeSemanticEvents: cb => { listener = cb; return () => { unlistened = true } },
      } })
      const connect = transport.connect({ label: 'test', protocol: 'udp', endpoint: 'test' }, e => events.push(e))
      await entered
      const closing = transport.disconnect()
      listener?.({ type: 'missionAck', result: 0 })
      finish()
      await connect; await closing
      expect(active).toBe(false)
      expect(unlistened).toBe(true)
      expect(events.some(e => e.type === 'missionAck' || (e.type === 'status' && e.status === 'connected'))).toBe(false)
    })
  })
}
