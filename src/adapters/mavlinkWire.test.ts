import golden from '../../tests/fixtures/mavlink-golden.txt?raw'
import { describe, expect, it } from 'vitest'
import { createMavlinkPacketParser, parseMavlinkPacketFrame } from './mavlinkPacketParser'
const fixtures = golden.trim().split('\n').map(line => line.split(' '))
const parse = (payloadHex: string) => parseMavlinkPacketFrame({ payloadHex, size: payloadHex.length / 2, peer: 'test' })
const expected: Record<string, object> = {
  heartbeat: { type: 'heartbeat', mavType: 2 },
  battery_status: { voltage: 24.6, current: 12.34, remainingPercent: 73 },
  vfr_hud: { airspeed: 12.5, groundSpeed: 10.5, alt: 123.5, climb: -2.5, headingDeg: 270, throttlePercent: 42 },
  nav_controller_output: { navRollDeg: 1.5, navPitchDeg: -2.5, navBearingDeg: 90, targetBearingDeg: 120, waypointDistanceM: 345, altitudeErrorM: 6.5, airspeedErrorMps: -1.5, crossTrackErrorM: 2.5 },
  power_status: { logicRailVoltage: 5, servoRailVoltage: 6, flags: 3 },
  autopilot_version: { firmwareLabel: 'FW 1.10.0', vendorId: 43981, productId: 291 },
  mission_ack: { type: 'missionAck', result: 0 },
}
describe('official C-library wire fixtures', () => {
  for (const [name, hex] of fixtures) {
    it(`decodes ${name} ${hex.slice(-4)}`, () => {
      const fields = name.startsWith('sys_status') ? name.startsWith('sys_status_unknown') ? { remainingPercent: -1 } : { loadPercent: 32.1, voltage: 24.6, current: 12.34, remainingPercent: 73 } : expected[name.split('-v')[0]]
      expect(parse(hex)[0]).toMatchObject(fields)
    })
    it(`rejects corrupted ${name} ${hex.slice(-4)}`, () => {
      const bytes = hex.match(/../g)!.map(byte => parseInt(byte, 16)); bytes[bytes.length - 3] ^= 1
      expect(parse(bytes.map(byte => byte.toString(16).padStart(2, '0')).join(''))).toEqual([])
    })
  }
  it('decodes concatenated frames and resumes after a corrupt frame', () => {
    const good = fixtures[0][1]
    expect(parse(good + good)).toHaveLength(2)
    expect(parse(good.slice(0, -4) + '0000' + good)).toHaveLength(1)
  })
})

it('keeps peer fragment streams separate and pins fallback telemetry to the discovered vehicle', () => {
  const parser = createMavlinkPacketParser()
  const heartbeat = fixtures[0][1]
  const ack = fixtures.find(([name]) => name === 'mission_ack-v2')![1]
  const packet = (payloadHex: string, peer: string) => ({ payloadHex, size: payloadHex.length / 2, peer })
  expect(parser(packet(heartbeat.slice(0, 16), 'vehicle'))).toEqual([])
  expect(parser(packet(heartbeat.slice(16), 'other'))).toEqual([])
  expect(parser(packet(heartbeat.slice(16), 'vehicle'))[0]).toMatchObject({ type: 'heartbeat' })
  expect(parser(packet(ack, 'other'))).toEqual([])
  expect(parser(packet(ack, 'vehicle'))[0]).toMatchObject({ type: 'missionAck', result: 0 })
})
