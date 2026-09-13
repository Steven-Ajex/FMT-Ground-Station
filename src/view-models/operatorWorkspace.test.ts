import { describe, expect, it } from 'vitest'
import { GroundStationStore } from '../stores/groundStationStore'
import {
  buildOperatorTelemetry,
  searchWorkspacePages,
  shouldReconnectSelectedProfile,
} from './operatorWorkspace'
import { buildQuickActions } from './appShell'

const snapshot = () => new GroundStationStore().getSnapshot()

describe('operator workspace', () => {
  it('keeps profile selection offline until Connect and only reconnects a desktop session already in use', () => {
    expect(shouldReconnectSelectedProfile('disconnected', true)).toBe(false)
    expect(shouldReconnectSelectedProfile('connected', true)).toBe(true)
    expect(shouldReconnectSelectedProfile('connecting', true)).toBe(true)
    expect(shouldReconnectSelectedProfile('degraded', true)).toBe(true)
    expect(shouldReconnectSelectedProfile('connected', false)).toBe(false)
  })
  it('finds pages by operator intent, including Chinese search and whitespace', () => {
    expect(
      searchWorkspacePages('  battery  ').map((page) => page.id),
    ).toContain('Overview')
    expect(searchWorkspacePages('传感器').map((page) => page.id)).toContain(
      'Calibration',
    )
    expect(
      searchWorkspacePages('link recovery').map((page) => page.id),
    ).toContain('Settings')
    expect(searchWorkspacePages('does-not-exist')).toEqual([])
  })

  it('masks retained flight and power readings after disconnect', () => {
    const state = snapshot()
    state.vehicle.discovered = true
    state.flight.relativeAltitude = 84
    state.power.remainingPercent = 73
    const model = buildOperatorTelemetry(state, 1000)
    expect(model.live).toBe(false)
    expect(model.metrics.length).toBeGreaterThan(0)
    expect(model.metrics.every((metric) => metric.value === '—')).toBe(true)
    expect(
      model.details
        .flatMap((group) => group.items)
        .every((item) => item.value === '—'),
    ).toBe(true)
  })

  it('does not turn a heartbeat into evidence for unreported telemetry', () => {
    const state = snapshot()
    state.link.sessionState = 'connected'
    state.link.vehicleDiscoveryState = 'discovered'
    state.vehicle.discovered = true
    const model = buildOperatorTelemetry(state, 1000)
    expect(model.live).toBe(true)
    expect(model.attitudeAvailable).toBe(false)
    expect(
      model.metrics.find((metric) => metric.label === 'Battery')?.value,
    ).toBe('—')
    expect(
      model.metrics.find((metric) => metric.label === 'Altitude')?.value,
    ).toBe('—')
  })

  it('keeps a real zero altitude and low battery visible when their sources were received', () => {
    const state = snapshot()
    state.link.sessionState = 'connected'
    state.link.vehicleDiscoveryState = 'discovered'
    state.vehicle.discovered = true
    state.messageFreshness = {
      globalPosition: 123,
      attitude: 123,
      sysStatus: 123,
    }
    state.power.remainingPercent = 12
    const model = buildOperatorTelemetry(state, 1000)
    expect(model.attitudeAvailable).toBe(true)
    expect(
      model.metrics.find((metric) => metric.label === 'Altitude')?.value,
    ).toBe('0.0')
    expect(
      model.metrics.find((metric) => metric.label === 'Battery'),
    ).toMatchObject({ value: '12', tone: 'warn' })
  })

  it('disables vehicle commands when the transport is gone even if discovery was retained', () => {
    const state = snapshot()
    state.link.vehicleDiscoveryState = 'discovered'
    expect(
      buildQuickActions(state)
        .filter((action) => action.id !== 'link')
        .every((action) => action.disabled),
    ).toBe(true)
  })

  it('masks expired source readings while the connection remains established', () => {
    const state = snapshot()
    state.link.sessionState = 'connected'
    state.link.vehicleDiscoveryState = 'discovered'
    state.messageFreshness = {
      globalPosition: 1000,
      attitude: 1000,
      sysStatus: 1000,
    }
    const model = buildOperatorTelemetry(state, 7000)
    expect(model.attitudeAvailable).toBe(false)
    expect(model.metrics.every((metric) => metric.value === '—')).toBe(true)
  })

  it('reads GPS satellites from the adapter gpsRaw event', () => {
    const state = snapshot()
    state.link.sessionState = 'connected'
    state.link.vehicleDiscoveryState = 'discovered'
    state.messageFreshness = { gpsRaw: 1000 }
    state.gps.satellites = 14
    state.vehicle.gpsLabel = 'RTK Fixed / 14 sats'
    expect(
      buildOperatorTelemetry(state, 1000)
        .details.find((group) => group.title === 'Position')
        ?.items.find((item) => item.label === 'Satellites')?.value,
    ).toBe('14')
    expect(
      buildOperatorTelemetry(state, 1000)
        .details.find((group) => group.title === 'Position')
        ?.items.find((item) => item.label === 'GPS fix')?.value,
    ).toBe('RTK Fixed / 14 sats')
  })
  it('only exposes a map position from fresh global position data, including valid zero coordinates', () => {
    const state = snapshot()
    state.link.sessionState = 'connected'
    state.link.vehicleDiscoveryState = 'discovered'
    state.messageFreshness = { gpsRaw: 1000 }
    expect(buildOperatorTelemetry(state, 1000).positionAvailable).toBe(false)
    state.messageFreshness.globalPosition = 1000
    expect(buildOperatorTelemetry(state, 1000).positionAvailable).toBe(true)
    expect(buildOperatorTelemetry(state, 7000).positionAvailable).toBe(false)
    state.link.sessionState = 'disconnected'
    expect(buildOperatorTelemetry(state, 1000).positionAvailable).toBe(false)
  })
})

describe('persistent navigation readings', () => {
  const liveSnapshot = () => {
    const state = snapshot()
    state.link.sessionState = 'connected'
    state.link.vehicleDiscoveryState = 'discovered'
    return state
  }

  it('keeps attitude independent of position/velocity sources and preserves real zeroes', () => {
    const state = liveSnapshot()
    state.messageFreshness = { attitude: 1000 }
    const nav = buildOperatorTelemetry(state, 1000).navigation
    expect(nav.attitude).toEqual({ rollDeg: 0, pitchDeg: 0 })
    expect(nav.groundSpeed).toBe('—')
    expect(nav.heading).toBe('—')
    expect(nav.latitude).toBe('—')
    state.messageFreshness.globalPosition = 1000
    const located = buildOperatorTelemetry(state, 1000).navigation
    expect(located.groundSpeed).toBe('0.0')
    expect(located.latitude).toBe('0.00000° N')
    expect(located.longitude).toBe('0.00000° E')
  })

  it('uses a consistent MSL altitude even when relative and absolute reports interleave', () => {
    const state = liveSnapshot()
    state.messageFreshness = { globalPosition: 1000, vfrHud: 900 }
    state.gps.alt = 245
    state.flight.relativeAltitude = 45
    expect(buildOperatorTelemetry(state, 1000).navigation.altitude).toBe('245.0')
    state.messageFreshness.vfrHud = 1100
    state.flight.relativeAltitude = 246 // VFR_HUD.alt is MSL in the current adapter.
    expect(buildOperatorTelemetry(state, 1100).navigation.altitude).toBe('245.0')
    state.messageFreshness = { vfrHud: 1100 }
    expect(buildOperatorTelemetry(state, 1100).navigation.altitude).toBe('246.0')
  })

  it('masks stale attitude while keeping fresh position, and masks all readings offline', () => {
    const state = liveSnapshot()
    state.messageFreshness = { attitude: 1000, globalPosition: 7000 }
    let nav = buildOperatorTelemetry(state, 7000).navigation
    expect(nav.attitude).toBeNull()
    expect(nav.attitudeStatus).toBe('Attitude stale')
    expect(nav.groundSpeed).toBe('0.0')
    state.link.sessionState = 'disconnected'
    nav = buildOperatorTelemetry(state, 7000).navigation
    expect(nav.attitudeStatus).toBe('No attitude')
    expect([nav.groundSpeed, nav.altitude, nav.verticalSpeed, nav.heading, nav.latitude, nav.longitude]).toEqual(Array(6).fill('—'))
  })

  it('does not let raw GPS freshness revive a retained global position', () => {
    const state = liveSnapshot()
    state.messageFreshness = { globalPosition: 1000, gpsRaw: 7000 }
    state.gps.track = [{ lat: 47.4, lon: 8.5 }]
    const nav = buildOperatorTelemetry(state, 7000).navigation
    expect([nav.latitude, nav.longitude, nav.altitude]).toEqual(['—', '—', '—'])
  })

  it('shows fresh battery percentage and warns for low charge, including a real zero', () => {
    const state = liveSnapshot()
    state.messageFreshness = { batteryStatus: 1000 }
    state.power.remainingPercent = 65
    expect(buildOperatorTelemetry(state, 1000).navigation).toMatchObject({ battery: '65', batteryLow: false })
    state.power.remainingPercent = 0
    expect(buildOperatorTelemetry(state, 1000).navigation).toMatchObject({ battery: '0', batteryLow: true })
  })

  it('masks expired, offline and unknown battery data without raising a low-charge indication', () => {
    const state = liveSnapshot()
    state.messageFreshness = { batteryStatus: 1000, globalPosition: 7000 }
    state.power.remainingPercent = 5
    expect(buildOperatorTelemetry(state, 7000).navigation).toMatchObject({ battery: '—', batteryLow: false })
    state.messageFreshness.sysStatus = 7000
    state.power.remainingPercent = -1
    expect(buildOperatorTelemetry(state, 7000).navigation).toMatchObject({ battery: '—', batteryLow: false })
    state.power.remainingPercent = 50
    state.link.sessionState = 'disconnected'
    expect(buildOperatorTelemetry(state, 7000).navigation).toMatchObject({ battery: '—', batteryLow: false })
  })

  it('rejects invalid attitude, coordinates and numeric values; wraps north to 000 degrees', () => {
    const state = liveSnapshot()
    state.messageFreshness = { attitude: 1000, globalPosition: 1000 }
    state.flight.rollDeg = NaN
    state.flight.groundSpeed = Infinity
    state.flight.headingDeg = 359.9
    state.gps.lat = 91
    state.gps.lon = -181
    const nav = buildOperatorTelemetry(state, 1000).navigation
    expect(nav.attitude).toBeNull()
    expect(nav.attitudeStatus).toBe('Attitude invalid')
    expect(nav.groundSpeed).toBe('—')
    expect(nav.heading).toBe('000')
    expect(nav.latitude).toBe('—')
    expect(nav.longitude).toBe('—')
  })
})

it('routes VTOL intent to flight and diagnostics without an aircraft-specific workspace page', () => {
  expect(searchWorkspacePages('').map((page) => page.id)).not.toContain('VTOL')
  expect(searchWorkspacePages('VTOL').map((page) => page.id)).toEqual([
    'Overview',
    'Parameters',
    'Diagnostics',
  ])
  expect(searchWorkspacePages('垂直起降')[0]?.id).toBe('Overview')
})
