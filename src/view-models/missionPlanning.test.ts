import { describe, expect, it } from 'vitest'
import { groundStationStore } from '../stores/groundStationStore'
import {
  addMissionWaypointAt,
  applyMissionWaypointEdit,
  insertMissionWaypoints,
} from './mission'
import {
  generateMissionPattern,
  validateWaypointField,
} from './missionPlanning'

const options = {
  kind: 'rectangle' as const,
  center: { lat: 0, lon: 0 },
  width: 200,
  length: 300,
  radius: 100,
  spacing: 100,
  bearing: 0,
  altitude: 50,
  vertices: 12,
}

describe('map mission planning', () => {
  it('closes a rectangle with four ordered corners and retains altitude', () => {
    const points = generateMissionPattern(options)
    expect(points).toHaveLength(5)
    expect(points[0]).toEqual(points[4])
    expect(points[0].lat).toBeLessThan(0)
    expect(points[0].lon).toBeLessThan(0)
    expect(points[1].lat).toBeGreaterThan(0)
    expect(points[1].lon).toBeLessThan(0)
    expect(points.every((point) => point.alt === 50)).toBe(true)
  })
  it('rotates a route clockwise and creates a closed circular route of the requested radius', () => {
    const rectangle = generateMissionPattern({ ...options, bearing: 90 })
    expect(rectangle[0].lat).toBeGreaterThan(0)
    expect(rectangle[0].lon).toBeLessThan(0)
    const circle = generateMissionPattern({
      ...options,
      kind: 'circle',
      vertices: 8,
    })
    expect(circle).toHaveLength(9)
    expect(circle[0]).toEqual(circle[8])
    expect(circle[0].lat).toBeCloseTo(0.00089932, 7)
    expect(circle[0].lon).toBeCloseTo(0, 7)
    expect(circle[2].lon).toBeCloseTo(0.00089932, 7)
  })
  it('uses alternating survey legs and never exceeds the requested lane spacing', () => {
    const points = generateMissionPattern({
      ...options,
      kind: 'survey',
      width: 200,
      spacing: 100,
    })
    expect(points).toHaveLength(6)
    expect(points.map((point) => Math.sign(point.lat))).toEqual([
      -1, 1, 1, -1, -1, 1,
    ])
    expect(points[2].lon).toBeCloseTo(0, 7)
    expect(points[4].lon).toBeGreaterThan(points[2].lon)
  })
  it('rejects invalid or excessive geometry and normalizes antimeridian coordinates', () => {
    expect(() =>
      generateMissionPattern({ ...options, spacing: 0, kind: 'survey' }),
    ).toThrow()
    expect(() =>
      generateMissionPattern({
        ...options,
        width: 5000,
        spacing: 1,
        kind: 'survey',
      }),
    ).toThrow()
    expect(() =>
      generateMissionPattern({ ...options, center: { lat: NaN, lon: 0 } }),
    ).toThrow()
    const points = generateMissionPattern({
      ...options,
      center: { lat: 0, lon: 179.9999 },
    })
    expect(points.every((point) => point.lon >= -180 && point.lon <= 180)).toBe(
      true,
    )
  })
  it('inserts a pattern atomically without replacing the local route or retaining old validation', () => {
    const state = structuredClone(groundStationStore.getSnapshot())
    const before = structuredClone(state)
    const result = insertMissionWaypoints(
      state,
      state.mission.waypoints[0].id,
      [
        { lat: 31, lon: 121, alt: 60 },
        { lat: 31.01, lon: 121, alt: 60 },
      ],
    )
    expect(state).toEqual(before)
    expect(result.mission.waypoints).toHaveLength(
      state.mission.waypoints.length + 2,
    )
    expect(result.mission.waypoints[1]).toMatchObject({
      lat: 31,
      lon: 121,
      alt: 60,
      type: 'WAYPOINT',
      index: 2,
    })
    expect(result.mission.waypoints[3].id).toBe(state.mission.waypoints[1].id)
    expect(
      new Set(result.mission.waypoints.map((point) => point.id)).size,
    ).toBe(result.mission.waypoints.length)
    expect(result.mission.syncState).toBe('dirty')
    expect(result.missionValidation.status).toBe('idle')
    expect(result.waypointCount).toBe(result.mission.waypoints.length)
  })
  it('adds the first map waypoint to an empty mission and rejects an invalid batch without partial changes', () => {
    const state = structuredClone(groundStationStore.getSnapshot())
    state.mission.waypoints = []
    state.mission.currentWaypointId = ''
    const result = addMissionWaypointAt(state, '', 31.2, 121.4)
    expect(result.mission.waypoints).toHaveLength(1)
    expect(result.mission.waypoints[0]).toMatchObject({
      lat: 31.2,
      lon: 121.4,
      index: 1,
    })
    expect(
      insertMissionWaypoints(state, '', [
        { lat: 31, lon: 121, alt: 50 },
        { lat: 95, lon: 0, alt: 50 },
      ]),
    ).toBe(state)
    state.missionTransfer.active = true
    expect(
      insertMissionWaypoints(state, '', [{ lat: 31, lon: 121, alt: 50 }]),
    ).toBe(state)
  })
  it('validates editable coordinates and units without accepting blank or nonfinite input', () => {
    expect(validateWaypointField('lat', '')).toBeTruthy()
    expect(validateWaypointField('lat', '91')).toBeTruthy()
    expect(validateWaypointField('lon', 'Infinity')).toBeTruthy()
    expect(validateWaypointField('acceptanceRadius', '-1')).toBeTruthy()
    expect(validateWaypointField('lat', '0')).toBeNull()
    expect(validateWaypointField('alt', '-20')).toBeNull()
  })
  it('allows removing an action note from the local waypoint instead of silently retaining the old note', () => {
    const state = structuredClone(groundStationStore.getSnapshot())
    const point = state.mission.waypoints[0]
    expect(
      applyMissionWaypointEdit(state, point.id, { action: '' }).mission
        .waypoints[0].action,
    ).toBe('')
  })
})
