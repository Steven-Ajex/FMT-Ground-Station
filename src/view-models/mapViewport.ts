import type { GroundStationState } from '../types/ground-station'
import type { PlannedWaypoint } from './missionPlanning'

export function getMapBounds(
  state: GroundStationState,
  vehiclePositionAvailable = true,
  preview: PlannedWaypoint[] = [],
  showMission = true,
): [[number, number], [number, number]] | null {
  const coordinates: Array<[number, number]> = [
    ...(showMission
      ? preview.map((point) => [point.lon, point.lat] as [number, number])
      : []),
    ...(vehiclePositionAvailable
      ? [
          [state.gps.lon, state.gps.lat] as [number, number],
          ...state.gps.track.map(
            (point) => [point.lon, point.lat] as [number, number],
          ),
        ]
      : []),
    ...(showMission
      ? state.mission.waypoints.map(
          (waypoint) => [waypoint.lon, waypoint.lat] as [number, number],
        )
      : []),
  ]

  if (
    vehiclePositionAvailable &&
    state.gps.homeValid &&
    state.gps.homeLon != null &&
    state.gps.homeLat != null
  ) {
    coordinates.push([state.gps.homeLon, state.gps.homeLat])
  }

  if (coordinates.length === 0) {
    return null
  }

  const lons = coordinates.map(([lon]) => lon)
  const lats = coordinates.map(([, lat]) => lat)

  return [
    [Math.min(...lons), Math.min(...lats)],
    [Math.max(...lons), Math.max(...lats)],
  ]
}
