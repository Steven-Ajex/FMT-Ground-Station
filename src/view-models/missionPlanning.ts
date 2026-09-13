export type MissionPatternKind = 'rectangle' | 'circle' | 'survey'
export interface PlannedWaypoint {
  lat: number
  lon: number
  alt: number
}
export interface MissionPatternOptions {
  kind: MissionPatternKind
  center: { lat: number; lon: number }
  width: number
  length: number
  radius: number
  spacing: number
  bearing: number
  altitude: number
  vertices: number
}

const degrees = Math.PI / 180

export function validateWaypointField(
  field: string,
  value: string,
): string | null {
  if (field === 'action' || field === 'type') return null
  const number = Number(value)
  if (!value.trim() || !Number.isFinite(number)) return 'Enter a finite number.'
  const bounds: Record<string, [number, number]> = {
    lat: [-90, 90],
    lon: [-180, 180],
    alt: [-1000, 10000],
    acceptanceRadius: [0, 10000],
  }
  const range = bounds[field]
  return range && (number < range[0] || number > range[1])
    ? `Use a value between ${range[0]} and ${range[1]}.`
    : null
}

export function generateMissionPattern(
  options: MissionPatternOptions,
): PlannedWaypoint[] {
  const {
    kind,
    center,
    width,
    length,
    radius,
    spacing,
    bearing,
    altitude,
    vertices,
  } = options
  if (
    validateWaypointField('lat', String(center.lat)) ||
    validateWaypointField('lon', String(center.lon)) ||
    validateWaypointField('alt', String(altitude)) ||
    !Number.isFinite(bearing)
  ) {
    throw new Error('Choose a valid center, altitude and bearing.')
  }
  const positiveDimension = (value: number) =>
    Number.isFinite(value) && value >= 1 && value <= 5000
  let offsets: Array<[number, number]>
  if (kind === 'circle') {
    if (
      !positiveDimension(radius) ||
      !Number.isInteger(vertices) ||
      vertices < 4 ||
      vertices > 64
    ) {
      throw new Error('Use a radius of 1–5000 m and 4–64 vertices.')
    }
    offsets = Array.from({ length: vertices }, (_, index) => {
      const angle = (index / vertices) * 2 * Math.PI
      return [Math.sin(angle) * radius, Math.cos(angle) * radius]
    })
    offsets.push(offsets[0])
  } else {
    if (!positiveDimension(width) || !positiveDimension(length))
      throw new Error('Use dimensions of 1–5000 m.')
    if (kind === 'rectangle') {
      offsets = [
        [-width / 2, -length / 2],
        [-width / 2, length / 2],
        [width / 2, length / 2],
        [width / 2, -length / 2],
        [-width / 2, -length / 2],
      ]
    } else {
      if (!positiveDimension(spacing))
        throw new Error('Use a lane spacing of 1–5000 m.')
      const intervals = Math.ceil(width / spacing)
      if ((intervals + 1) * 2 > 100)
        throw new Error(
          'This route exceeds 100 points. Increase lane spacing or reduce width.',
        )
      offsets = Array.from({ length: intervals + 1 }, (_, index) => {
        const east = -width / 2 + (width * index) / intervals
        const north = index % 2 ? length / 2 : -length / 2
        return [
          [east, north],
          [east, -north],
        ] as Array<[number, number]>
      }).flat()
    }
  }
  return offsets.map(([east, north]) => {
    // Spherical destination from a metric offset; avoids a latitude-dependent scale and wraps longitude.
    const distance = Math.hypot(east, north) / 6371000
    const angle = Math.atan2(east, north) + bearing * degrees
    const latitude = center.lat * degrees
    const longitude = center.lon * degrees
    const lat = Math.asin(
      Math.sin(latitude) * Math.cos(distance) +
        Math.cos(latitude) * Math.sin(distance) * Math.cos(angle),
    )
    const lon =
      longitude +
      Math.atan2(
        Math.sin(angle) * Math.sin(distance) * Math.cos(latitude),
        Math.cos(distance) - Math.sin(latitude) * Math.sin(lat),
      )
    return {
      lat: lat / degrees,
      lon: ((lon / degrees + 540) % 360) - 180,
      alt: altitude,
    }
  })
}
