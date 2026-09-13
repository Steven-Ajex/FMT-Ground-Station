import type { GroundStationState, NavItem } from '../types/ground-station'
import { hasVtolCapability } from './capabilities'

export interface WorkspacePage {
  id: NavItem
  label: string
  group: 'Operate' | 'Configure' | 'Inspect'
  description: string
  keywords: string
  icon: string
}

export interface OperatorMetric {
  label: string
  value: string
  unit: string
  tone: 'neutral' | 'warn'
}

export function shouldReconnectSelectedProfile(
  session: GroundStationState['link']['sessionState'],
  desktop: boolean,
) {
  return desktop && session !== 'disconnected'
}

export const workspacePages: WorkspacePage[] = [
  {
    id: 'Overview',
    label: 'Flight deck',
    group: 'Operate',
    description: 'Aircraft, map and live telemetry',
    keywords:
      'flight battery gps attitude vtol transition hover fixed wing 飞行 总览 电池 遥测 垂直起降 转换',
    icon: 'flight',
  },
  {
    id: 'Mission',
    label: 'Mission',
    group: 'Operate',
    description: 'Plan, validate and transfer waypoints',
    keywords: 'route waypoint upload download 航线 任务 航点',
    icon: 'route',
  },
  {
    id: 'Parameters',
    label: 'Parameters',
    group: 'Configure',
    description: 'Search, compare and edit parameters',
    keywords: 'tuning control gains vtol 参数 调参',
    icon: 'sliders',
  },
  {
    id: 'Calibration',
    label: 'Calibration',
    group: 'Configure',
    description: 'Guided sensor calibration',
    keywords: 'sensor accelerometer gyro magnetometer 传感器 校准',
    icon: 'compass',
  },
  {
    id: 'RC / Actuator',
    label: 'RC & outputs',
    group: 'Inspect',
    description: 'Radio channels and actuator monitoring',
    keywords: 'manual joystick motor rc actuator 遥控 输出 电机',
    icon: 'radio',
  },
  {
    id: 'Console',
    label: 'Console',
    group: 'Inspect',
    description: 'Commands, logs and topic monitoring',
    keywords: 'shell terminal log 命令 终端 日志',
    icon: 'terminal',
  },
  {
    id: 'Diagnostics',
    label: 'Diagnostics',
    group: 'Inspect',
    description: 'System health, runtime and transport evidence',
    keywords: 'sensor cpu failsafe health vtol transition 诊断 健康 故障 转换',
    icon: 'activity',
  },
  {
    id: 'Settings',
    label: 'Settings',
    group: 'Configure',
    description: 'Connections, appearance and workspace',
    keywords: 'link recovery connect theme map profile 设置 连接 主题 地图',
    icon: 'settings',
  },
]

export function searchWorkspacePages(query: string): WorkspacePage[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return workspacePages.filter((page) => {
    const searchable =
      `${page.id} ${page.label} ${page.description} ${page.keywords}`.toLocaleLowerCase()
    return terms.every((term) => searchable.includes(term))
  })
}

export function buildOperatorTelemetry(
  state: GroundStationState,
  nowMs: number,
) {
  const live =
    state.link.sessionState === 'connected' &&
    state.link.vehicleDiscoveryState === 'discovered'
  // A heartbeat is not evidence that each telemetry source is still updating.
  const reported = (...sources: string[]) =>
    live &&
    sources.some((source) => {
      const receivedAt = state.messageFreshness[source]
      return receivedAt !== undefined && nowMs - receivedAt <= 5000
    })
  const position = reported('globalPosition')
  const flight = reported('globalPosition', 'vfrHud')
  const attitudeAvailable = reported('attitude')
  const power = reported('sysStatus', 'batteryStatus')
  const gps = reported('gpsRaw', 'globalPosition')
  const reading = (available: boolean, value: number, digits = 1) =>
    available && Number.isFinite(value) ? value.toFixed(digits) : '—'
  const detail = (available: boolean, value: string) =>
    available ? value : '—'
  const battery =
    power &&
    state.power.remainingPercent >= 0 &&
    state.power.remainingPercent <= 100
  const validAttitude =
    Number.isFinite(state.flight.rollDeg) &&
    Number.isFinite(state.flight.pitchDeg) &&
    Math.abs(state.flight.pitchDeg) <= 90
  // GLOBAL_POSITION_INT stores MSL altitude in gps.alt. GPS_RAW_INT does
  // not update coordinates after a global-position track exists.
  // The legacy relativeAltitude field also receives VFR_HUD.alt (MSL), so it
  // is only a safe MSL fallback when no fresh position report is available.
  const altitudeMsl = position ? state.gps.alt : state.flight.relativeAltitude
  const navigation = {
    battery: reading(battery, state.power.remainingPercent, 0),
    batteryLow: battery && state.power.remainingPercent <= 20,
    attitude: attitudeAvailable && validAttitude
      ? { rollDeg: state.flight.rollDeg, pitchDeg: state.flight.pitchDeg }
      : null,
    attitudeStatus: attitudeAvailable
      ? validAttitude ? 'Live attitude' : 'Attitude invalid'
      : live && state.messageFreshness.attitude !== undefined
        ? 'Attitude stale' : 'No attitude',
    groundSpeed: reading(flight && state.flight.groundSpeed >= 0, state.flight.groundSpeed),
    altitude: reading(position || reported('vfrHud'), altitudeMsl),
    verticalSpeed: reading(flight, state.flight.verticalSpeed),
    heading: flight && Number.isFinite(state.flight.headingDeg) && state.flight.headingDeg >= 0 && state.flight.headingDeg <= 360
      ? String(Math.round(state.flight.headingDeg) % 360).padStart(3, '0') : '—',
    latitude: position && Number.isFinite(state.gps.lat) && Math.abs(state.gps.lat) <= 90
      ? `${Math.abs(state.gps.lat).toFixed(5)}° ${state.gps.lat < 0 ? 'S' : 'N'}` : '—',
    longitude: position && Number.isFinite(state.gps.lon) && Math.abs(state.gps.lon) <= 180
      ? `${Math.abs(state.gps.lon).toFixed(5)}° ${state.gps.lon < 0 ? 'W' : 'E'}` : '—',
  }
  const metrics: OperatorMetric[] = [
    {
      label: 'Altitude',
      value: reading(flight, state.flight.relativeAltitude),
      unit: 'm',
      tone: 'neutral',
    },
    {
      label: 'Ground speed',
      value: reading(flight, state.flight.groundSpeed),
      unit: 'm/s',
      tone: 'neutral',
    },
    {
      label: 'Vertical speed',
      value: reading(flight, state.flight.verticalSpeed),
      unit: 'm/s',
      tone: 'neutral',
    },
    {
      label: 'Battery',
      value: reading(battery, state.power.remainingPercent, 0),
      unit: '%',
      tone: battery && state.power.remainingPercent <= 20 ? 'warn' : 'neutral',
    },
    {
      label: 'Home distance',
      value: reading(
        position && state.gps.homeValid,
        state.gps.homeDistanceM,
        0,
      ),
      unit: 'm',
      tone: 'neutral',
    },
  ]
  return {
    live,
    navigation,
    attitudeAvailable,
    positionAvailable: position,
    metrics,
    details: [
      {
        title: 'Attitude',
        items: [
          {
            label: 'Roll',
            value: detail(
              attitudeAvailable,
              `${state.flight.rollDeg.toFixed(1)}°`,
            ),
          },
          {
            label: 'Pitch',
            value: detail(
              attitudeAvailable,
              `${state.flight.pitchDeg.toFixed(1)}°`,
            ),
          },
          {
            label: 'Yaw',
            value: detail(
              attitudeAvailable,
              `${state.flight.yawDeg.toFixed(1)}°`,
            ),
          },
          {
            label: 'Heading',
            value: detail(flight, `${state.flight.headingDeg.toFixed(0)}°`),
          },
        ],
      },
      {
        title: 'Power',
        items: [
          {
            label: 'Voltage',
            value: detail(power, `${state.power.voltage.toFixed(1)} V`),
          },
          {
            label: 'Current',
            value: detail(power, `${state.power.current.toFixed(1)} A`),
          },
          {
            label: 'Remaining',
            value: detail(battery, `${state.power.remainingPercent}%`),
          },
          { label: 'Cells', value: detail(power, state.power.cellsLabel) },
        ],
      },
      {
        title: 'Position',
        items: [
          {
            label: 'GPS fix',
            value: detail(reported('gpsRaw'), state.vehicle.gpsLabel),
          },
          { label: 'Latitude', value: detail(gps, state.gps.lat.toFixed(6)) },
          { label: 'Longitude', value: detail(gps, state.gps.lon.toFixed(6)) },
          {
            label: 'GPS altitude',
            value: detail(gps, `${state.gps.alt.toFixed(1)} m`),
          },
          {
            label: 'Satellites',
            value: detail(reported('gpsRaw'), String(state.gps.satellites)),
          },
          {
            label: 'Home',
            value: detail(
              position,
              state.gps.homeValid
                ? `${state.gps.homeDistanceM.toFixed(0)} m`
                : 'Not set',
            ),
          },
        ],
      },
      {
        title: 'Vehicle',
        items: [
          { label: 'Mode', value: detail(live, state.vehicle.mode) },
          { label: 'Arm state', value: detail(live, state.vehicle.armState) },
          ...(hasVtolCapability(state)
            ? [
                {
                  label: 'VTOL state',
                  value: detail(
                    reported('extendedSysState'),
                    state.vehicle.vtolState,
                  ),
                },
              ]
            : []),
          {
            label: 'Mission',
            value: detail(live, state.vehicle.missionStatus),
          },
        ],
      },
    ],
  }
}
