import { mavlinkChecksum } from '../protocol/mavlinkStream'
import metadata from '../protocol/mavlink-metadata.json'
import { describe, expect, it } from 'vitest'

import { parseMavlinkPacketFrame } from './mavlinkPacketParser'

function toHex(bytes: number[]) {
  return bytes.map((value) => value.toString(16).padStart(2, '0')).join('')
}

function encodeMavlinkV1Packet(messageId: number, payload: number[]) {
  const meta = (metadata as Record<number, number[]>)[messageId]
  payload = [...payload]
  if (meta) { while (payload.length < meta[1]) payload.push(0); payload = payload.slice(0, meta[1]) }
  const header = [0xfe, payload.length, 0x01, 0x01, 0x01, messageId]
  const crc = mavlinkChecksum([...header.slice(1), ...payload], meta?.[0] ?? 0)
  const checksum = [crc & 255, crc >> 8]

  return toHex([...header, ...payload, ...checksum])
}

function encodeStatustextPayload(severity: number, text: string) {
  const textBytes = Array.from(new TextEncoder().encode(text)).slice(0, 50)
  const paddedBytes = [...textBytes, ...Array.from({ length: 50 - textBytes.length }, () => 0x00)]

  return [severity, ...paddedBytes]
}

function encodeUint16(value: number) {
  return [value & 0xff, (value >> 8) & 0xff]
}

function encodeInt16(value: number) {
  const normalized = value < 0 ? 0x10000 + value : value
  return encodeUint16(normalized)
}

function encodeInt32(value: number) {
  const normalized = value < 0 ? 0x100000000 + value : value

  return [
    normalized & 0xff,
    (normalized >> 8) & 0xff,
    (normalized >> 16) & 0xff,
    (normalized >> 24) & 0xff,
  ]
}

function encodeFloat32(value: number) {
  const buffer = new ArrayBuffer(4)
  const view = new DataView(buffer)
  view.setFloat32(0, value, true)
  return Array.from(new Uint8Array(buffer))
}

function encodeCharArray(text: string, length: number) {
  const bytes = Array.from(new TextEncoder().encode(text)).slice(0, length)
  return [...bytes, ...Array.from({ length: length - bytes.length }, () => 0x00)]
}

function encodeUint64(value: number) {
  const buffer = new ArrayBuffer(8)
  const view = new DataView(buffer)
  view.setBigUint64(0, BigInt(value), true)
  return Array.from(new Uint8Array(buffer))
}

describe('parseMavlinkPacketFrame', () => {
  it('parses MAVLink v1 heartbeat frames into heartbeat telemetry events', () => {
    const payload = [
      0x00,
      0x00,
      0x00,
      0x00,
      0x02,
      0x03,
      0x84,
      0x04,
      0x03,
    ]

    const events = parseMavlinkPacketFrame({
      size: 17,
      payloadHex: encodeMavlinkV1Packet(0x00, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'heartbeat',
        mode: 'AUTO',
        armState: 'ARMED',
        mavType: 2,
      },
    ])
  })

  it('parses PX4 custom mode heartbeats into richer mode labels', () => {
    const customMode = (3 << 16) >>> 0
    const payload = [
      customMode & 0xff,
      (customMode >> 8) & 0xff,
      (customMode >> 16) & 0xff,
      (customMode >> 24) & 0xff,
      0x02,
      0x03,
      0x81,
      0x04,
      0x03,
    ]

    const events = parseMavlinkPacketFrame({
      size: 17,
      payloadHex: encodeMavlinkV1Packet(0x00, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'heartbeat',
        mode: 'POSCTL',
        armState: 'ARMED',
        mavType: 2,
      },
    ])
  })

  it('parses MAVLink v1 statustext frames into text telemetry events', () => {
    const events = parseMavlinkPacketFrame({
      size: 59,
      payloadHex: encodeMavlinkV1Packet(
        0xfd,
        encodeStatustextPayload(0x04, 'EKF variance warning'),
      ),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'text',
        severity: 'warn',
        source: 'mavlink',
        text: 'EKF variance warning',
      },
    ])
  })

  it('parses MAVLink v1 serial_control frames into console output events', () => {
    const text = 'fmt> status\r\n'
    const data = Array.from(new TextEncoder().encode(text))
    const payload = [
      ...encodeInt32(0),
      ...encodeUint16(0),
      10,
      1,
      data.length,
      ...data,
      ...Array.from({ length: 70 - data.length }, () => 0x00),
    ]

    const events = parseMavlinkPacketFrame({
      size: 87,
      payloadHex: encodeMavlinkV1Packet(126, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'serialControl',
        device: 10,
        flags: 1,
        text: 'fmt> status\r\n',
      },
    ])
  })

  it('parses MAVLink v1 sys_status frames into power telemetry events', () => {
    const payload = [
      ...encodeInt32(0),
      ...encodeInt32(0),
      ...encodeInt32(0),
      ...encodeUint16(385),
      ...encodeUint16(22800),
      ...encodeInt16(1120),
      ...Array(12).fill(0),
       74,
    ]

    const events = parseMavlinkPacketFrame({
      size: 39,
      payloadHex: encodeMavlinkV1Packet(0x01, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'sysStatus',
        loadPercent: 38.5,
        voltage: 22.8,
        current: 11.2,
        remainingPercent: 74,
      },
    ])
  })

  it('parses MAVLink v1 global_position_int frames into position telemetry events', () => {
    const payload = [
      ...encodeInt32(0),
      ...encodeInt32(312304200),
      ...encodeInt32(1214737000),
      ...encodeInt32(128400),
      ...encodeInt32(43200),
      ...encodeInt16(1200),
      ...encodeInt16(390),
      ...encodeInt16(30),
      ...encodeUint16(8600),
    ]

    const events = parseMavlinkPacketFrame({
      size: 36,
      payloadHex: encodeMavlinkV1Packet(0x21, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      type: 'globalPosition',
      lat: 31.23042,
      lon: 121.4737,
      alt: 128.4,
      relativeAlt: 43.2,
      verticalSpeed: -0.3,
      headingDeg: 86,
    })
    expect(events[0]?.type).toBe('globalPosition')
    if (events[0]?.type === 'globalPosition') {
      expect(events[0].groundSpeed).toBeCloseTo(12.62, 2)
    }
  })

  it('parses MAVLink v1 attitude frames into flight attitude telemetry events', () => {
    const payload = [
      ...encodeInt32(0),
      ...encodeFloat32(0.1),
      ...encodeFloat32(-0.05),
      ...encodeFloat32(1.5),
      ...encodeFloat32(0),
      ...encodeFloat32(0),
      ...encodeFloat32(0),
    ]

    const events = parseMavlinkPacketFrame({
      size: 36,
      payloadHex: encodeMavlinkV1Packet(0x1e, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      type: 'attitude',
    })
    expect(events[0]?.type).toBe('attitude')
    if (events[0]?.type === 'attitude') {
      expect(events[0].rollDeg).toBeCloseTo(5.73, 2)
      expect(events[0].pitchDeg).toBeCloseTo(-2.86, 2)
      expect(events[0].yawDeg).toBeCloseTo(85.94, 2)
    }
  })

  it('parses MAVLink v1 rc_channels_raw frames into RC channel telemetry events', () => {
    const payload = [
      ...encodeInt32(0),
      ...encodeUint16(1510),
      ...encodeUint16(1490),
      ...encodeUint16(1185),
      ...encodeUint16(1520),
      ...encodeUint16(1620),
      ...encodeUint16(1395),
      ...encodeUint16(1500),
      ...encodeUint16(1500),
      0x00,
      200,
    ]

    const events = parseMavlinkPacketFrame({
      size: 30,
      payloadHex: encodeMavlinkV1Packet(35, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'rcChannelsRaw',
        port: 0,
        rssi: 200,
        channels: [1510, 1490, 1185, 1520, 1620, 1395, 1500, 1500],
      },
    ])
  })

  it('parses MAVLink v1 rc_channels (id 65) frames into the same rcChannelsRaw semantic as id 35', () => {
    /* Firmware emits RC_CHANNELS (id 65) by default on the GCS channel per
     * protocol-contract.md; this test locks the adapter parity so the RC page
     * renders identically whether the frame is id 65 or id 35. */
    const payload = [
      ...encodeInt32(0),
      ...encodeUint16(1510),
      ...encodeUint16(1490),
      ...encodeUint16(1185),
      ...encodeUint16(1520),
      ...encodeUint16(1620),
      ...encodeUint16(1395),
      ...encodeUint16(1500),
      ...encodeUint16(1500),
      ...Array.from({ length: 10 }, () => encodeUint16(900)).flat(),
      8,
      220,
    ]

    const events = parseMavlinkPacketFrame({
      size: payload.length,
      payloadHex: encodeMavlinkV1Packet(65, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      type: 'rcChannelsRaw',
      port: 0,
      rssi: 220,
      channels: [1510, 1490, 1185, 1520, 1620, 1395, 1500, 1500],
    })
  })

  it('parses MAVLink v1 servo_output_raw frames into actuator output telemetry events', () => {
    const payload = [
      ...encodeInt32(0),
      ...encodeUint16(1095),
      ...encodeUint16(1092),
      ...encodeUint16(1088),
      ...encodeUint16(1091),
      ...encodeUint16(1500),
      ...encodeUint16(1500),
      ...encodeUint16(0),
      ...encodeUint16(0),
      0x00,
    ]

    const events = parseMavlinkPacketFrame({
      size: 29,
      payloadHex: encodeMavlinkV1Packet(36, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'servoOutputRaw',
        port: 0,
        outputs: [1095, 1092, 1088, 1091, 1500, 1500, 0, 0],
      },
    ])
  })

  it('parses MAVLink v1 mission_count frames into mission count telemetry events', () => {
    const payload = [...encodeUint16(7), 0x01, 0x01, 0x00]

    const events = parseMavlinkPacketFrame({
      size: 13,
      payloadHex: encodeMavlinkV1Packet(0x2c, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'missionCount',
        count: 7,
      },
    ])
  })

  it('parses MAVLink v1 mission_request_int frames into mission item request events', () => {
    const payload = [...encodeUint16(3), 0x01, 0x01, 0x00]

    const events = parseMavlinkPacketFrame({
      size: 13,
      payloadHex: encodeMavlinkV1Packet(0x33, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'missionRequestInt',
        sequence: 3,
      },
    ])
  })

  it('parses MAVLink v1 mission_item_int frames into mission item telemetry events', () => {
    const payload = [
      ...encodeFloat32(0),
      ...encodeFloat32(12),
      ...encodeFloat32(0),
      ...encodeFloat32(0),
      ...encodeInt32(312304200),
      ...encodeInt32(1214737000),
      ...encodeFloat32(45),
      ...encodeUint16(2),
      ...encodeUint16(16),
      0x01,
      0x01,
      0x06,
      0x01,
      0x01,
      0x00,
    ]

    const events = parseMavlinkPacketFrame({
      size: 46,
      payloadHex: encodeMavlinkV1Packet(0x49, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'missionItemInt',
        sequence: 2,
        command: 16,
        frame: 6,
        current: true,
        autocontinue: true,
        lat: 31.23042,
        lon: 121.4737,
        alt: 45,
        param1: 0,
        param2: 12,
        param3: 0,
        param4: 0,
      },
    ])
  })

  it('parses MAVLink v1 mission_ack frames into mission acknowledgement telemetry events', () => {
    const payload = [0x01, 0x01, 0x00, 0x00]

    const events = parseMavlinkPacketFrame({
      size: 12,
      payloadHex: encodeMavlinkV1Packet(0x2f, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'missionAck',
        result: 0,
      },
    ])
  })

  it('parses MAVLink v1 command_ack frames into command acknowledgement telemetry events', () => {
    const payload = [...encodeUint16(22), 0x00, 0x00]

    const events = parseMavlinkPacketFrame({
      size: 11,
      payloadHex: encodeMavlinkV1Packet(0x4d, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'commandAck',
        command: 22,
        result: 0,
      },
    ])
  })

  it('parses MAVLink v1 gps_raw_int frames into GPS telemetry events', () => {
    const payload = [
      ...encodeUint64(0),
      ...encodeInt32(312304200),
      ...encodeInt32(1214737000),
      ...encodeInt32(128400),
      ...encodeUint16(120),
      ...encodeUint16(180),
      ...encodeUint16(1250),
      ...encodeUint16(8600),
      0x03,
      18,
    ]

    const events = parseMavlinkPacketFrame({
      size: 38,
      payloadHex: encodeMavlinkV1Packet(0x18, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'gpsRaw',
        fixLabel: '3D FIX',
        satellites: 18,
        lat: 31.23042,
        lon: 121.4737,
        alt: 128.4,
      },
    ])
  })

  it('parses MAVLink v1 param_value frames into parameter telemetry events', () => {
    const payload = [
      ...encodeFloat32(4.2),
      ...encodeUint16(1284),
      ...encodeUint16(41),
      ...encodeCharArray('CONTROL.ROLL_P', 16),
      0x09,
    ]

    const events = parseMavlinkPacketFrame({
      size: 33,
      payloadHex: encodeMavlinkV1Packet(0x16, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      type: 'paramValue',
      paramId: 'CONTROL.ROLL_P',
      index: 41,
      count: 1284,
      paramType: 0x09,
    })
    expect(events[0]?.type).toBe('paramValue')
    if (events[0]?.type === 'paramValue') {
      expect(events[0].value).toBeCloseTo(4.2, 4)
    }
  })

  it('parses MAVLink v1 local_position_ned frames into local motion telemetry events', () => {
    const payload = [
      ...encodeInt32(0),
      ...encodeFloat32(120.4),
      ...encodeFloat32(-45.2),
      ...encodeFloat32(-43.2),
      ...encodeFloat32(12.3),
      ...encodeFloat32(3.4),
      ...encodeFloat32(0.4),
    ]

    const events = parseMavlinkPacketFrame({
      size: 36,
      payloadHex: encodeMavlinkV1Packet(0x20, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      type: 'localPositionNed',
    })
    expect(events[0]?.type).toBe('localPositionNed')
    if (events[0]?.type === 'localPositionNed') {
      expect(events[0].x).toBeCloseTo(120.4, 2)
      expect(events[0].y).toBeCloseTo(-45.2, 2)
      expect(events[0].z).toBeCloseTo(-43.2, 2)
      expect(events[0].vx).toBeCloseTo(12.3, 2)
      expect(events[0].vy).toBeCloseTo(3.4, 2)
      expect(events[0].vz).toBeCloseTo(0.4, 2)
    }
  })

  it('parses MAVLink v1 home_position frames into home reference telemetry events', () => {
    const payload = [
      ...encodeInt32(312300100),
      ...encodeInt32(1214733200),
      ...encodeInt32(35200),
    ]

    const events = parseMavlinkPacketFrame({
      size: 20,
      payloadHex: encodeMavlinkV1Packet(0xf2, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'homePosition',
        lat: 31.23001,
        lon: 121.47332,
        alt: 35.2,
      },
    ])
  })

  it('parses MAVLink v1 battery_status frames into detailed battery telemetry events', () => {
    const payload = [
      ...encodeInt32(0),
      ...encodeInt32(0),
      ...encodeInt16(2500),
      ...encodeUint16(3800),
      ...encodeUint16(3810),
      ...encodeUint16(3790),
      ...encodeUint16(3800),
      ...encodeUint16(3795),
      ...encodeUint16(3805),
      ...encodeUint16(0xffff),
      ...encodeUint16(0xffff),
      ...encodeUint16(0xffff),
      ...encodeUint16(0xffff),
      ...encodeInt16(1120),
       0, 0, 0, 74,
    ]

    const events = parseMavlinkPacketFrame({
      size: 43,
      payloadHex: encodeMavlinkV1Packet(0x93, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'batteryStatus',
        voltage: 22.8,
        current: 11.2,
        remainingPercent: 74,
        cellsLabel: '6S telemetry',
      },
    ])
  })

  it('parses MAVLink v1 mission_current frames into mission index telemetry events', () => {
    const events = parseMavlinkPacketFrame({
      size: 10,
      payloadHex: encodeMavlinkV1Packet(0x2a, [...encodeUint16(3)]),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'missionCurrent',
        sequence: 3,
      },
    ])
  })

  it('parses MAVLink v1 mission_item_reached frames into mission completion telemetry events', () => {
    const events = parseMavlinkPacketFrame({
      size: 10,
      payloadHex: encodeMavlinkV1Packet(0x2e, [...encodeUint16(3)]),
      peer: '127.0.0.1:14550',
    })

    expect(events).toEqual([
      {
        type: 'missionItemReached',
        sequence: 3,
      },
    ])
  })

  it('parses MAVLink v1 vfr_hud frames into airspeed and climb telemetry events', () => {
    const payload = [
      ...encodeFloat32(14.8),
      ...encodeFloat32(12.6),
      ...encodeFloat32(43.2),
      ...encodeFloat32(-0.4),
      ...encodeInt16(86),
      ...encodeUint16(42),
    ]

    const events = parseMavlinkPacketFrame({
      size: 28,
      payloadHex: encodeMavlinkV1Packet(0x4a, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      type: 'vfrHud',
      headingDeg: 86,
      throttlePercent: 42,
    })
    expect(events[0]?.type).toBe('vfrHud')
    if (events[0]?.type === 'vfrHud') {
      expect(events[0].airspeed).toBeCloseTo(14.8, 2)
      expect(events[0].groundSpeed).toBeCloseTo(12.6, 2)
      expect(events[0].alt).toBeCloseTo(43.2, 2)
      expect(events[0].climb).toBeCloseTo(-0.4, 2)
    }
  })

  it('parses MAVLink v1 ekf_status_report frames into estimator telemetry events', () => {
    const payload = [
      ...encodeFloat32(0.18),
      ...encodeFloat32(0.24),
      ...encodeFloat32(0.11),
      ...encodeFloat32(0.08),
      ...encodeFloat32(0.15),
      ...encodeUint16(0x0400),
      ...encodeFloat32(0.2),
    ]

    const events = parseMavlinkPacketFrame({
      size: 34,
      payloadHex: encodeMavlinkV1Packet(0xc1, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      type: 'ekfStatus',
      flags: 0x0400,
    })
    expect(events[0]?.type).toBe('ekfStatus')
    if (events[0]?.type === 'ekfStatus') {
      expect(events[0].velocityVariance).toBeCloseTo(0.18, 3)
      expect(events[0].positionHorizontalVariance).toBeCloseTo(0.24, 3)
      expect(events[0].positionVerticalVariance).toBeCloseTo(0.11, 3)
      expect(events[0].compassVariance).toBeCloseTo(0.08, 3)
      expect(events[0].terrainAltitudeVariance).toBeCloseTo(0.15, 3)
      expect(events[0].airspeedVariance).toBe(0) // MAVLink 1 excludes extension fields.
    }
  })

  it('parses MAVLink v1 nav_controller_output frames into mission guidance telemetry events', () => {
    const payload = [
      ...encodeFloat32(4.2),
      ...encodeFloat32(-1.5),
      ...encodeFloat32(-3.4),
      ...encodeFloat32(1.1),
      ...encodeFloat32(5.6),
      ...encodeInt16(84),
      ...encodeInt16(88),
      ...encodeUint16(142),
    ]

    const events = parseMavlinkPacketFrame({
      size: 34,
      payloadHex: encodeMavlinkV1Packet(0x3e, payload),
      peer: '127.0.0.1:14550',
    })

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      type: 'navControllerOutput',
      navBearingDeg: 84,
      targetBearingDeg: 88,
      waypointDistanceM: 142,
    })
    expect(events[0]?.type).toBe('navControllerOutput')
    if (events[0]?.type === 'navControllerOutput') {
      expect(events[0].navRollDeg).toBeCloseTo(4.2, 2)
      expect(events[0].navPitchDeg).toBeCloseTo(-1.5, 2)
      expect(events[0].altitudeErrorM).toBeCloseTo(-3.4, 2)
      expect(events[0].airspeedErrorMps).toBeCloseTo(1.1, 2)
      expect(events[0].crossTrackErrorM).toBeCloseTo(5.6, 2)
    }
  })
})
