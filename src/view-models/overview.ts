import type { GroundStationState } from '../types/ground-station'

export interface OverviewFlightIndicatorOverrides {
  headingDeg?: number
  yawDeg?: number
  pitchDeg?: number
  rollDeg?: number
}

export function normalizeDegrees(value: number) {
  const normalized = value % 360
  return normalized < 0 ? normalized + 360 : normalized
}

export function shortestAngleDelta(fromDeg: number, toDeg: number) {
  const normalizedFrom = normalizeDegrees(fromDeg)
  const normalizedTo = normalizeDegrees(toDeg)
  let delta = normalizedTo - normalizedFrom

  if (delta > 180) {
    delta -= 360
  } else if (delta < -180) {
    delta += 360
  }

  return delta
}

export function formatDegreesLabel(value: number, digits = 0) {
  const rounded = Math.round(normalizeDegrees(value))
  return `${rounded.toString().padStart(digits, '0')}°`
}

function resolveCardinalLabel(headingDeg: number) {
  const heading = normalizeDegrees(headingDeg)
  if (heading >= 337.5 || heading < 22.5) {
    return 'N'
  }
  if (heading < 67.5) {
    return 'NE'
  }
  if (heading < 112.5) {
    return 'E'
  }
  if (heading < 157.5) {
    return 'SE'
  }
  if (heading < 202.5) {
    return 'S'
  }
  if (heading < 247.5) {
    return 'SW'
  }
  if (heading < 292.5) {
    return 'W'
  }
  return 'NW'
}

export interface OverviewCompassTick {
  key: string
  value: number
  positionPx: number
  label: string
  kind: 'cardinal' | 'major' | 'minor'
}

function resolveCompassTickLabel(value: number) {
  const normalized = normalizeDegrees(value)
  if (normalized === 0) {
    return 'N'
  }
  if (normalized === 90) {
    return 'E'
  }
  if (normalized === 180) {
    return 'S'
  }
  if (normalized === 270) {
    return 'W'
  }
  return `${normalized}`
}

export function buildOverviewCompassTicks() {
  const ticks: OverviewCompassTick[] = []

  for (let repetition = -1; repetition <= 1; repetition += 1) {
    for (let value = 0; value < 360; value += 15) {
      const normalized = normalizeDegrees(value)
      const kind: OverviewCompassTick['kind'] =
        normalized % 90 === 0 ? 'cardinal' : normalized % 30 === 0 ? 'major' : 'minor'

      ticks.push({
        key: `${repetition}-${value}`,
        value: normalized,
        positionPx: repetition * 360 + value,
        label: resolveCompassTickLabel(normalized),
        kind,
      })
    }
  }

  return ticks
}

export function buildOverviewFlightIndicatorModel(
  state: GroundStationState,
  overrides: OverviewFlightIndicatorOverrides = {},
) {
  const displayHeading = overrides.headingDeg ?? state.flight.headingDeg
  const displayYaw = overrides.yawDeg ?? state.flight.yawDeg
  const displayPitch = overrides.pitchDeg ?? state.flight.pitchDeg
  const displayRoll = overrides.rollDeg ?? state.flight.rollDeg

  const normalizedHeading = Number(normalizeDegrees(displayHeading).toFixed(1))
  const normalizedYaw = Number(normalizeDegrees(displayYaw).toFixed(1))
  const displayHeadingRotation = Number(displayHeading.toFixed(1))
  const pitchLadderOffsetPx = Number(Math.max(-42, Math.min(42, -(displayPitch * 2.2))).toFixed(1))
  const roundedPitchOffsetPx = Number.isInteger(pitchLadderOffsetPx)
    ? pitchLadderOffsetPx
    : Number(pitchLadderOffsetPx.toFixed(1))
  const roundedRoll = Number(Math.abs(displayRoll).toFixed(1))

  return {
    headingLabel: formatDegreesLabel(normalizedHeading, 3),
    headingCardinal: resolveCardinalLabel(normalizedHeading),
    yawLabel: formatDegreesLabel(normalizedYaw, 3),
    groundSpeedLabel: `${state.flight.groundSpeed.toFixed(1)} m/s`,
    verticalSpeedLabel: `${state.flight.verticalSpeed >= 0 ? '+' : ''}${state.flight.verticalSpeed.toFixed(1)} m/s`,
    climbTrend:
      state.flight.verticalSpeed > 0.3
        ? 'climb'
        : state.flight.verticalSpeed < -0.3
          ? 'descend'
          : 'level',
    aircraftRotationDeg: displayHeadingRotation,
    headingRotationDeg: displayHeadingRotation,
    horizonTransform: `translateY(${roundedPitchOffsetPx}px) rotate(${(-displayRoll).toFixed(1)}deg)`,
    pitchLadderOffsetPx: roundedPitchOffsetPx,
    rollAngleLabel:
      displayRoll < -1
        ? `${roundedRoll.toFixed(1)}° left bank`
        : displayRoll > 1
          ? `${roundedRoll.toFixed(1)}° bank`
          : 'Wings level',
  }
}

export function buildOverviewStatusChips(state: GroundStationState) {
  return [
    {
      label:
        state.link.vehicleDiscoveryState === 'discovered'
          ? state.vehicle.mode
          : state.link.vehicleDiscoveryState === 'stale'
            ? 'STALE VEHICLE'
            : 'AWAITING HEARTBEAT',
      className:
        state.link.vehicleDiscoveryState === 'discovered' ? 'chip chip-info' : 'chip chip-warn',
    },
    {
      label: state.vehicle.discovered ? state.vehicle.armState : 'UNAVAILABLE',
      className: `chip ${
        state.vehicle.armState === 'ARMED' && state.vehicle.discovered ? 'chip-good' : 'chip-warn'
      }`,
    },
    {
      label: state.vehicle.discovered ? state.vehicle.gpsLabel : 'Vehicle not discovered',
      className: 'chip chip-info',
    },
  ]
}

export function buildOverviewFlightOverlayStats(state: GroundStationState) {
  return [
    {
      label: 'Alt',
      value: `${state.flight.relativeAltitude.toFixed(1)} m`,
      tone: 'info',
    },
    {
      label: 'GS',
      value: `${state.flight.groundSpeed.toFixed(1)} m/s`,
      tone: 'neutral',
    },
    {
      label: 'VS',
      value: `${state.flight.verticalSpeed >= 0 ? '+' : ''}${state.flight.verticalSpeed.toFixed(1)} m/s`,
      tone: 'neutral',
    },
    {
      label: 'HDG',
      value: formatDegreesLabel(state.flight.headingDeg, 3),
      tone: 'good',
    },
  ]
}

export function buildOverviewHeroStats(state: GroundStationState) {
  return [
    { label: 'Roll', value: `${state.flight.rollDeg.toFixed(1)} deg` },
    { label: 'Pitch', value: `${state.flight.pitchDeg.toFixed(1)} deg` },
    { label: 'Yaw', value: `${state.flight.yawDeg.toFixed(0)} deg` },
    { label: 'VTOL State', value: state.vehicle.vtolState },
  ]
}

export function buildOverviewTelemetryCards(state: GroundStationState) {
  return [
    {
      title: 'Flight State',
      items: [
        { label: 'Mission', value: state.vehicle.missionStatus },
        { label: 'Health', value: state.vehicle.readiness },
        { label: 'Heartbeat Age', value: `${state.vehicle.heartbeatAgeMs} ms` },
        {
          label: 'Failsafe',
          value: state.link.telemetryStable ? 'CLEAR' : 'LINK WATCH',
        },
      ],
    },
    {
      title: 'Power',
      items: [
        { label: 'Voltage', value: `${state.power.voltage.toFixed(1)} V` },
        { label: 'Current', value: `${state.power.current.toFixed(1)} A` },
        { label: 'Remaining', value: `${state.power.remainingPercent} %` },
        { label: 'Cells', value: state.power.cellsLabel },
      ],
    },
    {
      title: 'GPS / Position',
      items: [
        { label: 'Lat', value: state.gps.lat.toFixed(5) },
        { label: 'Lon', value: state.gps.lon.toFixed(5) },
        { label: 'Alt', value: `${state.gps.alt.toFixed(1)} m` },
        {
          label: 'Home',
          value: state.gps.homeValid
            ? `set / ${state.gps.homeDistanceM.toFixed(0)} m`
            : 'unset',
        },
      ],
    },
    {
      title: 'Velocity / Altitude',
      items: [
        { label: 'Ground Speed', value: `${state.flight.groundSpeed.toFixed(1)} m/s` },
        { label: 'Vertical Speed', value: `${state.flight.verticalSpeed.toFixed(1)} m/s` },
        { label: 'Relative Alt', value: `${state.flight.relativeAltitude.toFixed(1)} m` },
        { label: 'Heading', value: `${state.flight.headingDeg.toFixed(0)} deg` },
      ],
    },
  ]
}

export function buildOverviewTimeline(state: GroundStationState) {
  return state.timeline.map((event) => ({
    id: `${event.time}-${event.text}`,
    level: event.level,
    meta: event.time,
    text: event.text,
  }))
}
