import { expect, it } from 'vitest'
import { GroundStationStore } from '../stores/groundStationStore'
import { getMapBounds } from './mapViewport'

const state = () => {
  const value = new GroundStationStore().getSnapshot()
  value.gps = { ...value.gps, lon: -122, lat: 37, track: [], homeValid: false }
  value.mission.waypoints = [{ ...value.mission.waypoints[0], lat: 55, lon: 9 }]
  return value
}
it('excludes hidden mission geometry from a live aircraft viewport', () => {
  expect(getMapBounds(state(), true, [], false)).toEqual([
    [-122, 37],
    [-122, 37],
  ])
  expect(getMapBounds(state(), true)).toEqual([
    [-122, 37],
    [9, 55],
  ])
})
it('does not fit a hidden mission or retained aircraft coordinates while offline', () => {
  expect(getMapBounds(state(), false, [], false)).toBeNull()
  expect(getMapBounds(state(), false)).toEqual([
    [9, 55],
    [9, 55],
  ])
})
it('includes planning previews and valid home or track coordinates when visible', () => {
  const value = state()
  value.gps.homeValid = true
  value.gps.homeLon = -123
  value.gps.homeLat = 36
  expect(getMapBounds(value, true, [{ lat: 60, lon: 10, alt: 50 }])).toEqual([
    [-123, 36],
    [10, 60],
  ])
})
