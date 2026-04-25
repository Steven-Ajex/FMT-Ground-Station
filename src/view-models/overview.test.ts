import { describe, expect, it } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import {
  buildOverviewCompassTicks,
  buildOverviewFlightIndicatorModel,
  buildOverviewFlightOverlayStats,
  buildOverviewStatusChips,
  buildOverviewHeroStats,
  buildOverviewTelemetryCards,
  buildOverviewTimeline,
  shortestAngleDelta,
} from './overview'

describe('overview view-models', () => {
  it('builds overview hero stats from flight and vehicle state', () => {
    const state = groundStationStore.getSnapshot()

    expect(buildOverviewHeroStats(state)).toEqual([
      { label: 'Roll', value: `${state.flight.rollDeg.toFixed(1)} deg` },
      { label: 'Pitch', value: `${state.flight.pitchDeg.toFixed(1)} deg` },
      { label: 'Yaw', value: `${state.flight.yawDeg.toFixed(0)} deg` },
      { label: 'VTOL State', value: state.vehicle.vtolState },
    ])
  })

  it('builds telemetry cards and timeline summary for the overview page', () => {
    const state = groundStationStore.getSnapshot()

    expect(buildOverviewTelemetryCards(state)).toHaveLength(4)
    expect(buildOverviewTelemetryCards(state)[0]?.title).toBe('Flight State')
    expect(buildOverviewTelemetryCards(state)[3]?.items.at(-1)?.label).toBe('Heading')
    expect(buildOverviewTimeline(state)[0]).toMatchObject({
      id: expect.any(String),
      level: expect.any(String),
      meta: expect.any(String),
      text: expect.any(String),
    })
  })

  it('builds right-side overview status chips separately from the map HUD', () => {
    const disconnectedState = groundStationStore.getSnapshot()
    expect(buildOverviewStatusChips(disconnectedState)).toEqual([
      { label: 'AWAITING HEARTBEAT', className: 'chip chip-warn' },
      { label: 'UNAVAILABLE', className: 'chip chip-warn' },
      { label: 'Vehicle not discovered', className: 'chip chip-info' },
    ])

    const liveState = {
      ...disconnectedState,
      link: {
        ...disconnectedState.link,
        vehicleDiscoveryState: 'discovered' as const,
      },
      vehicle: {
        ...disconnectedState.vehicle,
        discovered: true,
        mode: 'MISSION',
        armState: 'ARMED',
        gpsLabel: 'RTK Fixed',
      },
    }

    expect(buildOverviewStatusChips(liveState)).toEqual([
      { label: 'MISSION', className: 'chip chip-info' },
      { label: 'ARMED', className: 'chip chip-good' },
      { label: 'RTK Fixed', className: 'chip chip-info' },
    ])
  })

  it('keeps the overview flight sidebar compact and focused on non-duplicate telemetry', () => {
    const state = {
      ...groundStationStore.getSnapshot(),
      flight: {
        ...groundStationStore.getSnapshot().flight,
        headingDeg: 92.4,
        groundSpeed: 23.6,
        verticalSpeed: 1.8,
        relativeAltitude: 126.4,
      },
      gps: {
        ...groundStationStore.getSnapshot().gps,
        alt: 248.3,
      },
    }

    expect(buildOverviewFlightOverlayStats(state)).toEqual([
      { label: 'Alt', value: '126.4 m', tone: 'info' },
      { label: 'GS', value: '23.6 m/s', tone: 'neutral' },
      { label: 'VS', value: '+1.8 m/s', tone: 'neutral' },
      { label: 'HDG', value: '092°', tone: 'good' },
    ])
  })

  it('builds an animated flight indicator model for aircraft orientation cues', () => {
    const state = {
      ...groundStationStore.getSnapshot(),
      flight: {
        ...groundStationStore.getSnapshot().flight,
        rollDeg: 18.4,
        pitchDeg: -7.6,
        yawDeg: 278.2,
        headingDeg: 92.4,
        groundSpeed: 23.6,
        verticalSpeed: 1.8,
      },
    }

    expect(buildOverviewFlightIndicatorModel(state)).toMatchObject({
      headingLabel: '092°',
      headingCardinal: 'E',
      yawLabel: '278°',
      groundSpeedLabel: '23.6 m/s',
      verticalSpeedLabel: '+1.8 m/s',
      climbTrend: 'climb',
      aircraftRotationDeg: 92.4,
      horizonTransform: 'translateY(16.7px) rotate(-18.4deg)',
      pitchLadderOffsetPx: 16.7,
      rollAngleLabel: '18.4° bank',
    })

    expect(buildOverviewFlightOverlayStats(state)).toEqual([
      { label: 'Alt', value: '0.0 m', tone: 'info' },
      { label: 'GS', value: '23.6 m/s', tone: 'neutral' },
      { label: 'VS', value: '+1.8 m/s', tone: 'neutral' },
      { label: 'HDG', value: '092°', tone: 'good' },
    ])
  })

  it('normalizes heading wraparound and clamps extreme pitch motion', () => {
    const state = {
      ...groundStationStore.getSnapshot(),
      flight: {
        ...groundStationStore.getSnapshot().flight,
        rollDeg: -42.2,
        pitchDeg: 39,
        yawDeg: -12,
        headingDeg: 725.2,
        verticalSpeed: -3.2,
      },
    }

    expect(buildOverviewFlightIndicatorModel(state)).toMatchObject({
      headingLabel: '005°',
      headingCardinal: 'N',
      yawLabel: '348°',
      climbTrend: 'descend',
      horizonTransform: 'translateY(-42px) rotate(42.2deg)',
      pitchLadderOffsetPx: -42,
      rollAngleLabel: '42.2° left bank',
    })
  })

  it('uses shortest-path wraparound math for heading interpolation boundaries', () => {
    expect(shortestAngleDelta(359, 1)).toBe(2)
    expect(shortestAngleDelta(1, 359)).toBe(-2)
    expect(shortestAngleDelta(270, 90)).toBe(-180)
    expect(shortestAngleDelta(90, 270)).toBe(180)
  })

  it('keeps normalized labels while allowing unwrapped display heading rotations', () => {
    const state = {
      ...groundStationStore.getSnapshot(),
      flight: {
        ...groundStationStore.getSnapshot().flight,
        headingDeg: 1.2,
        yawDeg: 1.2,
      },
    }

    expect(
      buildOverviewFlightIndicatorModel(state, {
        headingDeg: 361.2,
        yawDeg: 361.2,
      }),
    ).toMatchObject({
      headingLabel: '001°',
      yawLabel: '001°',
      aircraftRotationDeg: 361.2,
      headingRotationDeg: 361.2,
    })
  })

  it('builds a continuous compass tape across wraparound boundaries', () => {
    const ticks = buildOverviewCompassTicks()
    const firstNorth = ticks.find((tick) => tick.key === '-1-0')
    const centerNorth = ticks.find((tick) => tick.key === '0-0')
    const trailingNorth = ticks.find((tick) => tick.key === '1-0')
    const eastTick = ticks.find((tick) => tick.key === '0-90')
    const fifteenTick = ticks.find((tick) => tick.key === '0-15')

    expect(ticks).toHaveLength(72)
    expect(firstNorth).toMatchObject({ label: 'N', kind: 'cardinal', positionPx: -360 })
    expect(centerNorth).toMatchObject({ label: 'N', kind: 'cardinal', positionPx: 0 })
    expect(trailingNorth).toMatchObject({ label: 'N', kind: 'cardinal', positionPx: 360 })
    expect(eastTick).toMatchObject({ label: 'E', kind: 'cardinal', positionPx: 90 })
    expect(fifteenTick).toMatchObject({ label: '15', kind: 'minor', positionPx: 15 })
  })
})
