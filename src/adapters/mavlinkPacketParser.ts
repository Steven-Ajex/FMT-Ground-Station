import { MavlinkStreamDecoder } from '../protocol/mavlinkStream'

export interface MavlinkPacketFrameInput {
  size: number
  payloadHex: string
  peer: string
}

export type ParsedMavlinkSemanticEvent =
  | { type: 'autopilotVersion'; firmwareLabel: string; boardLabel: string; vendorId: number; productId: number; capabilitiesHex: string; flightCustomVersion: string }
  | {
      type: 'heartbeat'
      mode: string
      armState: string
      mavType: number
    }
  | {
      type: 'text'
      severity: 'info' | 'warn' | 'error'
      source: 'mavlink'
      text: string
    }
  | {
      type: 'serialControl'
      device: number
      flags: number
      text: string
    }
  | {
      type: 'sysStatus'
      loadPercent: number
      voltage: number
      current: number
      remainingPercent: number
    }
  | {
      type: 'systemTime'
      bootTimeMs: number
      unixTimeValid: boolean
      unixTimeIso: string
    }
  | {
      type: 'globalPosition'
      lat: number
      lon: number
      alt: number
      relativeAlt: number
      groundSpeed: number
      verticalSpeed: number
      headingDeg: number
    }
  | {
      type: 'attitude'
      rollDeg: number
      pitchDeg: number
      yawDeg: number
    }
  | {
      type: 'rcChannelsRaw'
      port: number
      rssi: number
      channels: number[]
    }
  | {
      type: 'servoOutputRaw'
      port: number
      outputs: number[]
    }
  | {
      type: 'gpsRaw'
      fixLabel: string
      satellites: number
      lat: number
      lon: number
      alt: number
    }
  | {
      type: 'localPositionNed'
      x: number
      y: number
      z: number
      vx: number
      vy: number
      vz: number
    }
  | {
      type: 'homePosition'
      lat: number
      lon: number
      alt: number
    }
  | {
      type: 'batteryStatus'
      voltage: number
      current: number
      remainingPercent: number
      cellsLabel: string
    }
  | {
      type: 'missionCurrent'
      sequence: number
    }
  | {
      type: 'missionCount'
      count: number
    }
  | {
      type: 'missionRequestInt'
      sequence: number
    }
  | {
      type: 'missionItemInt'
      sequence: number
      command: number
      frame: number
      current: boolean
      autocontinue: boolean
      lat: number
      lon: number
      alt: number
      param1: number
      param2: number
      param3: number
      param4: number
    }
  | {
      type: 'missionItemReached'
      sequence: number
    }
  | {
      type: 'missionAck'
      result: number
    }
  | {
      type: 'commandAck'
      command: number
      result: number
    }
  | {
      type: 'timesync'
      syncActive: boolean
      skewMs: number
    }
  | {
      type: 'powerStatus'
      logicRailVoltage: number
      servoRailVoltage: number
      flags: number
      flagsLabel: string
    }
  | {
      type: 'vfrHud'
      airspeed: number
      groundSpeed: number
      headingDeg: number
      throttlePercent: number
      alt: number
      climb: number
    }
  | {
      type: 'ekfStatus'
      velocityVariance: number
      positionHorizontalVariance: number
      positionVerticalVariance: number
      compassVariance: number
      terrainAltitudeVariance: number
      airspeedVariance: number
      flags: number
    }
  | {
      type: 'navControllerOutput'
      navRollDeg: number
      navPitchDeg: number
      navBearingDeg: number
      targetBearingDeg: number
      waypointDistanceM: number
      altitudeErrorM: number
      airspeedErrorMps: number
      crossTrackErrorM: number
    }
  | {
      type: 'paramValue'
      paramId: string
      value: number
      index: number
      count: number
      paramType: number
    }
  | {
      type: 'extendedSysState'
      vtolState: string
      landedState: string
    }

const MAVLINK_MSG_ID_HEARTBEAT = 0
const MAVLINK_MSG_ID_SYS_STATUS = 1
const MAVLINK_MSG_ID_SYSTEM_TIME = 2
const MAVLINK_MSG_ID_ATTITUDE = 30
const MAVLINK_MSG_ID_RC_CHANNELS = 65
const MAVLINK_MSG_ID_RC_CHANNELS_RAW = 35
const MAVLINK_MSG_ID_SERVO_OUTPUT_RAW = 36
const MAVLINK_MSG_ID_LOCAL_POSITION_NED = 32
const MAVLINK_MSG_ID_GLOBAL_POSITION_INT = 33
const MAVLINK_MSG_ID_GPS_RAW_INT = 24
const MAVLINK_MSG_ID_PARAM_VALUE = 22
const MAVLINK_MSG_ID_BATTERY_STATUS = 147
const MAVLINK_MSG_ID_SERIAL_CONTROL = 126
const MAVLINK_MSG_ID_MISSION_CURRENT = 42
const MAVLINK_MSG_ID_MISSION_COUNT = 44
const MAVLINK_MSG_ID_MISSION_ACK = 47
const MAVLINK_MSG_ID_COMMAND_ACK = 77
const MAVLINK_MSG_ID_TIMESYNC = 111
const MAVLINK_MSG_ID_POWER_STATUS = 125
const MAVLINK_MSG_ID_MISSION_REQUEST_INT = 51
const MAVLINK_MSG_ID_MISSION_ITEM_REACHED = 46
const MAVLINK_MSG_ID_MISSION_ITEM_INT = 73
const MAVLINK_MSG_ID_VFR_HUD = 74
const MAVLINK_MSG_ID_EKF_STATUS_REPORT = 193
const MAVLINK_MSG_ID_NAV_CONTROLLER_OUTPUT = 62
const MAVLINK_MSG_ID_HOME_POSITION = 242
const MAVLINK_MSG_ID_EXTENDED_SYS_STATE = 245
const MAVLINK_MSG_ID_STATUSTEXT = 253
const RAD_TO_DEG = 180 / Math.PI

function hexToBytes(payloadHex: string) {
  if (payloadHex.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(payloadHex)) {
    return []
  }

  const bytes: number[] = []

  for (let index = 0; index < payloadHex.length; index += 2) {
    const value = Number.parseInt(payloadHex.slice(index, index + 2), 16)

    if (Number.isNaN(value)) {
      return []
    }

    bytes.push(value)
  }

  return bytes
}

function readUint16Le(bytes: number[], offset: number) {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8)
}

function readInt16Le(bytes: number[], offset: number) {
  const value = readUint16Le(bytes, offset)
  return value >= 0x8000 ? value - 0x10000 : value
}

function readInt32Le(bytes: number[], offset: number) {
  const view = new DataView(Uint8Array.from(bytes.slice(offset, offset + 4)).buffer)
  return view.getInt32(0, true)
}

function readFloat32Le(bytes: number[], offset: number) {
  const view = new DataView(Uint8Array.from(bytes.slice(offset, offset + 4)).buffer)
  return view.getFloat32(0, true)
}

function readUint32Le(bytes: number[], offset: number) {
  const view = new DataView(Uint8Array.from(bytes.slice(offset, offset + 4)).buffer)
  return view.getUint32(0, true)
}

function readUint64Le(bytes: number[], offset: number) {
  let value = 0n

  for (let index = 0; index < 8; index += 1) {
    value |= BigInt(bytes[offset + index] ?? 0) << BigInt(index * 8)
  }

  return value
}

function readInt64Le(bytes: number[], offset: number) {
  const unsignedValue = readUint64Le(bytes, offset)
  return unsignedValue >= 0x8000000000000000n
    ? unsignedValue - 0x10000000000000000n
    : unsignedValue
}

function decodeHeartbeatMode(baseMode: number, customMode: number) {
  if ((baseMode & 0x01) !== 0 && customMode !== 0) {
    const mainMode = (customMode >> 16) & 0xff
    const subMode = (customMode >> 24) & 0xff

    if (mainMode === 1) {
      return 'MANUAL'
    }

    if (mainMode === 2) {
      return 'ALTCTL'
    }

    if (mainMode === 3) {
      return 'POSCTL'
    }

    if (mainMode === 4) {
      if (subMode === 2) {
        return 'AUTO TAKEOFF'
      }
      if (subMode === 3) {
        return 'AUTO LOITER'
      }
      if (subMode === 4) {
        return 'AUTO MISSION'
      }
      if (subMode === 5) {
        return 'AUTO RTL'
      }
      if (subMode === 6) {
        return 'AUTO LAND'
      }
      return 'AUTO'
    }

    if (mainMode === 6) {
      return 'OFFBOARD'
    }

    if (mainMode === 7) {
      return 'STABILIZED'
    }
  }

  if ((baseMode & 0x04) !== 0) {
    return 'AUTO'
  }

  if ((baseMode & 0x08) !== 0) {
    return 'GUIDED'
  }

  if ((baseMode & 0x10) !== 0) {
    return 'STABILIZED'
  }

  if ((baseMode & 0x40) !== 0) {
    return 'MANUAL'
  }

  if (customMode !== 0) {
    return `CUSTOM 0x${customMode.toString(16).toUpperCase().padStart(8, '0')}`
  }

  return 'UNKNOWN'
}

function parseHeartbeat(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 9) {
    return []
  }

  const customMode =
    payload[0]! |
    (payload[1]! << 8) |
    (payload[2]! << 16) |
    (payload[3]! << 24)
  const baseMode = payload[6]!

  return [
    {
      type: 'heartbeat',
      mode: decodeHeartbeatMode(baseMode, customMode >>> 0),
      armState: (baseMode & 0x80) !== 0 ? 'ARMED' : 'DISARMED',
      mavType: payload[4] ?? 0,
    },
  ]
}

function decodeStatusTextSeverity(severity: number): 'info' | 'warn' | 'error' {
  if (severity <= 3) {
    return 'error'
  }

  if (severity <= 5) {
    return 'warn'
  }

  return 'info'
}

function parseStatustext(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 2) {
    return []
  }

  const textBytes = payload.slice(1, 51)
  const nullIndex = textBytes.indexOf(0)
  const trimmedBytes = nullIndex >= 0 ? textBytes.slice(0, nullIndex) : textBytes
  const text = new TextDecoder().decode(Uint8Array.from(trimmedBytes)).trim()

  if (!text) {
    return []
  }

  return [
    {
      type: 'text',
      severity: decodeStatusTextSeverity(payload[0]!),
      source: 'mavlink',
      text,
    },
  ]
}

function parseSerialControl(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 79) {
    return []
  }

  const device = payload[6] ?? 0
  const flags = payload[7] ?? 0
  const count = Math.min(payload[8] ?? 0, 70)
  const text = new TextDecoder().decode(Uint8Array.from(payload.slice(9, 9 + count)))

  if (!text) {
    return []
  }

  return [
    {
      type: 'serialControl',
      device,
      flags,
      text,
    },
  ]
}

function parseSysStatus(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 31) {
    return []
  }

  const loadPercent = readUint16Le(payload, 12) / 10
  const voltage = readUint16Le(payload, 14) / 1000
  const currentRaw = readInt16Le(payload, 16)
  const remainingRaw = (payload[30]! << 24) >> 24

  return [
    {
      type: 'sysStatus',
      loadPercent,
      voltage,
      current: currentRaw < 0 ? 0 : currentRaw / 100,
      remainingPercent: remainingRaw,
    },
  ]
}

function formatUnixTimeIso(unixUsec: bigint) {
  if (unixUsec <= 0n) {
    return 'UTC unavailable'
  }

  return `unix ${Number(unixUsec / 1000000n)}`
}

function parseSystemTime(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 12) {
    return []
  }

  const unixTime = readUint64Le(payload, 0)

  return [
    {
      type: 'systemTime',
      bootTimeMs: readUint32Le(payload, 8),
      unixTimeValid: unixTime > 0n,
      unixTimeIso: formatUnixTimeIso(unixTime),
    },
  ]
}

function parseGlobalPosition(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 28) {
    return []
  }

  const lat = readInt32Le(payload, 4) / 1e7
  const lon = readInt32Le(payload, 8) / 1e7
  const alt = readInt32Le(payload, 12) / 1000
  const relativeAlt = readInt32Le(payload, 16) / 1000
  const vx = readInt16Le(payload, 20) / 100
  const vy = readInt16Le(payload, 22) / 100
  const vz = readInt16Le(payload, 24) / 100
  const headingRaw = readUint16Le(payload, 26)

  return [
    {
      type: 'globalPosition',
      lat,
      lon,
      alt,
      relativeAlt,
      groundSpeed: Math.hypot(vx, vy),
      verticalSpeed: -vz,
      headingDeg: headingRaw === 0xffff ? 0 : headingRaw / 100,
    },
  ]
}

function normalizeAngleDeg(angleDeg: number) {
  if (angleDeg < 0) {
    return angleDeg + 360
  }

  if (angleDeg >= 360) {
    return angleDeg - 360
  }

  return angleDeg
}

function parseAttitude(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 16) {
    return []
  }

  const rollDeg = readFloat32Le(payload, 4) * RAD_TO_DEG
  const pitchDeg = readFloat32Le(payload, 8) * RAD_TO_DEG
  const yawDeg = normalizeAngleDeg(readFloat32Le(payload, 12) * RAD_TO_DEG)

  return [
    {
      type: 'attitude',
      rollDeg,
      pitchDeg,
      yawDeg,
    },
  ]
}

function parseRcChannels(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 42) {
    return []
  }

  const channelCount = Math.min(payload[40] ?? 0, 16)

  return [
    {
      type: 'rcChannelsRaw',
      port: 0,
      rssi: payload[41] ?? 0,
      channels: Array.from({ length: channelCount }, (_, index) => readUint16Le(payload, 4 + index * 2)),
    },
  ]
}

function parseRcChannelsRaw(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 22) {
    return []
  }

  return [
    {
      type: 'rcChannelsRaw',
      port: payload[20] ?? 0,
      rssi: payload[21] ?? 0,
      channels: Array.from({ length: 8 }, (_, index) => readUint16Le(payload, 4 + index * 2)),
    },
  ]
}

function parseServoOutputRaw(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 21) {
    return []
  }

  return [
    {
      type: 'servoOutputRaw',
      port: payload[20] ?? 0,
      outputs: Array.from({ length: 8 }, (_, index) => readUint16Le(payload, 4 + index * 2)),
    },
  ]
}

function decodeGpsFixLabel(fixType: number) {
  if (fixType >= 6) {
    return 'RTK FIX'
  }

  if (fixType === 5) {
    return 'RTK FLOAT'
  }

  if (fixType === 4) {
    return 'DGPS'
  }

  if (fixType === 3) {
    return '3D FIX'
  }

  if (fixType === 2) {
    return '2D FIX'
  }

  if (fixType === 1) {
    return 'NO FIX'
  }

  return 'GPS OFF'
}

function parseGpsRaw(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 30) {
    return []
  }

  return [
    {
      type: 'gpsRaw',
      fixLabel: decodeGpsFixLabel(payload[28] ?? 0),
      satellites: payload[29] ?? 0,
      lat: readInt32Le(payload, 8) / 1e7,
      lon: readInt32Le(payload, 12) / 1e7,
      alt: readInt32Le(payload, 16) / 1000,
    },
  ]
}

function parseLocalPositionNed(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 28) {
    return []
  }

  return [
    {
      type: 'localPositionNed',
      x: readFloat32Le(payload, 4),
      y: readFloat32Le(payload, 8),
      z: readFloat32Le(payload, 12),
      vx: readFloat32Le(payload, 16),
      vy: readFloat32Le(payload, 20),
      vz: readFloat32Le(payload, 24),
    },
  ]
}

function parseHomePosition(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 12) {
    return []
  }

  return [
    {
      type: 'homePosition',
      lat: readInt32Le(payload, 0) / 1e7,
      lon: readInt32Le(payload, 4) / 1e7,
      alt: readInt32Le(payload, 8) / 1000,
    },
  ]
}

function decodeVtolState(value: number) {
  if (value === 1) {
    return 'Transition Forward'
  }

  if (value === 2) {
    return 'Transition Backward'
  }

  if (value === 3) {
    return 'Multicopter'
  }

  if (value === 4) {
    return 'Fixwing'
  }

  return 'Unknown'
}

function decodeLandedState(value: number) {
  if (value === 1) {
    return 'ON_GROUND'
  }

  if (value === 2) {
    return 'IN_AIR'
  }

  if (value === 3) {
    return 'TAKEOFF'
  }

  if (value === 4) {
    return 'LANDING'
  }

  return 'UNKNOWN'
}

function parseExtendedSysState(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 2) {
    return []
  }

  return [
    {
      type: 'extendedSysState',
      vtolState: decodeVtolState(payload[0] ?? 0),
      landedState: decodeLandedState(payload[1] ?? 0),
    },
  ]
}

function parseBatteryStatus(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 36) {
    return []
  }

  const cellVoltages: number[] = []
  for (let offset = 10; offset < 30; offset += 2) {
    const cellVoltage = readUint16Le(payload, offset)
    if (cellVoltage !== 0xffff && cellVoltage > 0) {
      cellVoltages.push(cellVoltage)
    }
  }

  const voltage = cellVoltages.reduce((sum, cellVoltage) => sum + cellVoltage, 0) / 1000
  const currentRaw = readInt16Le(payload, 30)
  const remainingRaw = (payload[35]! << 24) >> 24

  return [
    {
      type: 'batteryStatus',
      voltage,
      current: currentRaw < 0 ? 0 : currentRaw / 100,
      remainingPercent: remainingRaw,
      cellsLabel: `${cellVoltages.length}S telemetry`,
    },
  ]
}

function parseParamValue(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 25) {
    return []
  }

  const textBytes = payload.slice(8, 24)
  const nullIndex = textBytes.indexOf(0)
  const trimmedBytes = nullIndex >= 0 ? textBytes.slice(0, nullIndex) : textBytes
  const paramId = new TextDecoder().decode(Uint8Array.from(trimmedBytes)).trim()

  if (!paramId) {
    return []
  }

  return [
    {
      type: 'paramValue',
      paramId,
      value: readFloat32Le(payload, 0),
      count: readUint16Le(payload, 4),
      index: readUint16Le(payload, 6),
      paramType: payload[24] ?? 0,
    },
  ]
}

function parseMissionCurrent(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 2) {
    return []
  }

  return [
    {
      type: 'missionCurrent',
      sequence: readUint16Le(payload, 0),
    },
  ]
}

function parseMissionCount(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 2) {
    return []
  }

  return [
    {
      type: 'missionCount',
      count: readUint16Le(payload, 0),
    },
  ]
}

function parseMissionAck(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 3) {
    return []
  }

  return [
    {
      type: 'missionAck',
      result: payload[2] ?? 0,
    },
  ]
}

function parseCommandAck(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 3) {
    return []
  }

  return [
    {
      type: 'commandAck',
      command: readUint16Le(payload, 0),
      result: payload[2] ?? 0,
    },
  ]
}

function decodePowerFlags(flags: number) {
  const labels: string[] = []

  if ((flags & 0x01) !== 0) {
    labels.push('brick-valid')
  }
  if ((flags & 0x02) !== 0) {
    labels.push('servo-valid')
  }
  if ((flags & 0x04) !== 0) {
    labels.push('usb-connected')
  }
  if ((flags & 0x08) !== 0) {
    labels.push('periph-overcurrent')
  }
  if ((flags & 0x10) !== 0) {
    labels.push('hipower-overcurrent')
  }
  if ((flags & 0x20) !== 0) {
    labels.push('state-changed')
  }

  return labels.length > 0 ? labels.join(', ') : 'no power flags'
}

function parseTimesync(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 16) {
    return []
  }

  const tc1 = readInt64Le(payload, 0)
  const ts1 = readInt64Le(payload, 8)
  const syncActive = tc1 > 0n && ts1 > 0n

  return [
    {
      type: 'timesync',
      syncActive,
      skewMs: syncActive ? Number((tc1 - ts1) / 1000000n) : 0,
    },
  ]
}

function parsePowerStatus(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 6) {
    return []
  }

  const flags = readUint16Le(payload, 4)

  return [
    {
      type: 'powerStatus',
      logicRailVoltage: readUint16Le(payload, 0) / 1000,
      servoRailVoltage: readUint16Le(payload, 2) / 1000,
      flags,
      flagsLabel: decodePowerFlags(flags),
    },
  ]
}

function parseMissionRequestInt(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 4) {
    return []
  }

  return [
    {
      type: 'missionRequestInt',
      sequence: readUint16Le(payload, 0),
    },
  ]
}

function parseMissionItemInt(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 37) {
    return []
  }

  return [
    {
      type: 'missionItemInt',
      sequence: readUint16Le(payload, 28),
      command: readUint16Le(payload, 30),
      frame: payload[34] ?? 0,
      current: (payload[35] ?? 0) === 1,
      autocontinue: (payload[36] ?? 0) === 1,
      lat: readInt32Le(payload, 16) / 1e7,
      lon: readInt32Le(payload, 20) / 1e7,
      alt: readFloat32Le(payload, 24),
      param1: readFloat32Le(payload, 0),
      param2: readFloat32Le(payload, 4),
      param3: readFloat32Le(payload, 8),
      param4: readFloat32Le(payload, 12),
    },
  ]
}

function parseMissionItemReached(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 2) {
    return []
  }

  return [
    {
      type: 'missionItemReached',
      sequence: readUint16Le(payload, 0),
    },
  ]
}

function parseVfrHud(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 20) {
    return []
  }

  return [
    {
      type: 'vfrHud',
      airspeed: readFloat32Le(payload, 0),
      groundSpeed: readFloat32Le(payload, 4),
      headingDeg: readInt16Le(payload, 16),
      throttlePercent: readUint16Le(payload, 18),
      alt: readFloat32Le(payload, 8),
      climb: readFloat32Le(payload, 12),
    },
  ]
}

function parseEkfStatus(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 26) {
    return []
  }

  return [
    {
      type: 'ekfStatus',
      velocityVariance: readFloat32Le(payload, 0),
      positionHorizontalVariance: readFloat32Le(payload, 4),
      positionVerticalVariance: readFloat32Le(payload, 8),
      compassVariance: readFloat32Le(payload, 12),
      terrainAltitudeVariance: readFloat32Le(payload, 16),
      flags: readUint16Le(payload, 20),
      airspeedVariance: readFloat32Le(payload, 22),
    },
  ]
}

function parseNavControllerOutput(payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (payload.length < 26) {
    return []
  }

  return [
    {
      type: 'navControllerOutput',
      navRollDeg: readFloat32Le(payload, 0),
      navPitchDeg: readFloat32Le(payload, 4),
      navBearingDeg: readInt16Le(payload, 20),
      targetBearingDeg: readInt16Le(payload, 22),
      waypointDistanceM: readUint16Le(payload, 24),
      altitudeErrorM: readFloat32Le(payload, 8),
      airspeedErrorMps: readFloat32Le(payload, 12),
      crossTrackErrorM: readFloat32Le(payload, 16),
    },
  ]
}

export function parseMavlinkPacketFrame(frame: MavlinkPacketFrameInput): ParsedMavlinkSemanticEvent[] {
  return new MavlinkStreamDecoder().push(hexToBytes(frame.payloadHex)).flatMap(({ messageId, payload }) => parsePayload(messageId, payload))
}

export function createMavlinkPacketParser() {
  const peers = new Map<string, { decoder: MavlinkStreamDecoder; seen: number }>()
  let target: { peer: string; systemId: number; componentId: number } | undefined
  return (packet: MavlinkPacketFrameInput) => {
    if (target && target.peer !== packet.peer) return []
    const now = Date.now()
    for (const [peer, entry] of peers) if (now - entry.seen >= 5000) peers.delete(peer)
    if (!peers.has(packet.peer)) {
      if (peers.size >= 8) peers.delete(peers.keys().next().value!)
      peers.set(packet.peer, { decoder: new MavlinkStreamDecoder(), seen: now })
    }
    const entry = peers.get(packet.peer)!
    entry.seen = now
    return entry.decoder.push(hexToBytes(packet.payloadHex)).flatMap(frame => {
      const { messageId, payload, systemId, componentId } = frame
      const heartbeat = messageId === 0 && payload[5] !== 8 && payload[4] !== 6 && systemId !== 0
      if (messageId === 0 && !heartbeat) return []
      if (!target && heartbeat) target = { peer: packet.peer, systemId, componentId }
      if (!target || systemId !== target.systemId) return []
      if ([0, 22, 44, 47, 51, 73, 77].includes(messageId) && componentId !== target.componentId) return []
      const address: Record<number, number[]> = { 47: [0, 1, 3], 44: [2, 3, 4], 51: [2, 3, 4], 73: [32, 33, 37], 77: [8, 9] }
      const offsets = address[messageId]
      if (offsets && (![0, 255].includes(payload[offsets[0]] ?? 0)
        || ![0, 190].includes(payload[offsets[1]] ?? 0)
        || (offsets[2] !== undefined && (payload[offsets[2]] ?? 0) !== 0))) return []
      return parsePayload(messageId, payload)
    })
  }
}

function parsePayload(messageId: number, payload: number[]): ParsedMavlinkSemanticEvent[] {
  if (messageId === 148) {
    const version = readUint32Le(payload, 16)
    const vendorId = readUint16Le(payload, 32)
    const productId = readUint16Le(payload, 34)
    const hex = (value: number, width: number) => value.toString(16).toUpperCase().padStart(width, '0')
    return [{ type: 'autopilotVersion', firmwareLabel: `FW ${version >>> 24}.${(version >>> 16) & 255}.${(version >>> 8) & 255}`,
      boardLabel: `board 0x${hex(readUint32Le(payload, 28), 8)} / ${hex(vendorId, 4)}:${hex(productId, 4)}`,
      vendorId, productId, capabilitiesHex: `0x${readUint64Le(payload, 0).toString(16).toUpperCase().padStart(16, '0')}`,
      flightCustomVersion: String.fromCharCode(...payload.slice(36, 44)).replace(/\0.*$/, '') }]
  }
  if (messageId === MAVLINK_MSG_ID_HEARTBEAT) {
    return parseHeartbeat(payload)
  }

  if (messageId === MAVLINK_MSG_ID_STATUSTEXT) {
    return parseStatustext(payload)
  }

  if (messageId === MAVLINK_MSG_ID_SERIAL_CONTROL) {
    return parseSerialControl(payload)
  }

  if (messageId === MAVLINK_MSG_ID_SYS_STATUS) {
    return parseSysStatus(payload)
  }

  if (messageId === MAVLINK_MSG_ID_SYSTEM_TIME) {
    return parseSystemTime(payload)
  }

  if (messageId === MAVLINK_MSG_ID_GLOBAL_POSITION_INT) {
    return parseGlobalPosition(payload)
  }

  if (messageId === MAVLINK_MSG_ID_ATTITUDE) {
    return parseAttitude(payload)
  }

  if (messageId === MAVLINK_MSG_ID_RC_CHANNELS_RAW) {
    return parseRcChannelsRaw(payload)
  }

  if (messageId === MAVLINK_MSG_ID_RC_CHANNELS) {
    return parseRcChannels(payload)
  }

  if (messageId === MAVLINK_MSG_ID_SERVO_OUTPUT_RAW) {
    return parseServoOutputRaw(payload)
  }

  if (messageId === MAVLINK_MSG_ID_GPS_RAW_INT) {
    return parseGpsRaw(payload)
  }

  if (messageId === MAVLINK_MSG_ID_PARAM_VALUE) {
    return parseParamValue(payload)
  }

  if (messageId === MAVLINK_MSG_ID_LOCAL_POSITION_NED) {
    return parseLocalPositionNed(payload)
  }

  if (messageId === MAVLINK_MSG_ID_BATTERY_STATUS) {
    return parseBatteryStatus(payload)
  }

  if (messageId === MAVLINK_MSG_ID_MISSION_CURRENT) {
    return parseMissionCurrent(payload)
  }

  if (messageId === MAVLINK_MSG_ID_MISSION_COUNT) {
    return parseMissionCount(payload)
  }

  if (messageId === MAVLINK_MSG_ID_MISSION_ACK) {
    return parseMissionAck(payload)
  }

  if (messageId === MAVLINK_MSG_ID_COMMAND_ACK) {
    return parseCommandAck(payload)
  }

  if (messageId === MAVLINK_MSG_ID_TIMESYNC) {
    return parseTimesync(payload)
  }

  if (messageId === MAVLINK_MSG_ID_POWER_STATUS) {
    return parsePowerStatus(payload)
  }

  if (messageId === MAVLINK_MSG_ID_MISSION_REQUEST_INT) {
    return parseMissionRequestInt(payload)
  }

  if (messageId === MAVLINK_MSG_ID_MISSION_ITEM_REACHED) {
    return parseMissionItemReached(payload)
  }

  if (messageId === MAVLINK_MSG_ID_MISSION_ITEM_INT) {
    return parseMissionItemInt(payload)
  }

  if (messageId === MAVLINK_MSG_ID_VFR_HUD) {
    return parseVfrHud(payload)
  }

  if (messageId === MAVLINK_MSG_ID_EKF_STATUS_REPORT) {
    return parseEkfStatus(payload)
  }

  if (messageId === MAVLINK_MSG_ID_NAV_CONTROLLER_OUTPUT) {
    return parseNavControllerOutput(payload)
  }

  if (messageId === MAVLINK_MSG_ID_HOME_POSITION) {
    return parseHomePosition(payload)
  }

  if (messageId === MAVLINK_MSG_ID_EXTENDED_SYS_STATE) {
    return parseExtendedSysState(payload)
  }

  return []
}
