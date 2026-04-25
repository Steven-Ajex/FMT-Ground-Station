export type AircraftMarkerTone =
  | 'info'
  | 'good'
  | 'warn'
  | 'bad'
  | 'stale'
  | 'ghost'

export const AIRCRAFT_MARKER_STROKE: Record<AircraftMarkerTone, string> = {
  info: '#7dd3fc',
  good: '#86efac',
  warn: '#fbbf24',
  bad: '#f87171',
  stale: '#94a3b8',
  ghost: 'rgba(226, 232, 240, 0.55)',
}

export const AIRCRAFT_MARKER_FILL: Record<AircraftMarkerTone, string> = {
  info: 'rgba(14, 165, 233, 0.28)',
  good: 'rgba(34, 197, 94, 0.28)',
  warn: 'rgba(245, 158, 11, 0.3)',
  bad: 'rgba(239, 68, 68, 0.32)',
  stale: 'rgba(148, 163, 184, 0.25)',
  ghost: 'rgba(148, 163, 184, 0.15)',
}

export const AIRCRAFT_MARKER_NOSE: Record<AircraftMarkerTone, string> = {
  info: '#f0f9ff',
  good: '#f0fdf4',
  warn: '#fffbeb',
  bad: '#fef2f2',
  stale: '#f8fafc',
  ghost: '#e2e8f0',
}

// Reusable SVG string for MapLibre symbol layers. Rotation is applied by
// MapLibre's icon-rotate paint, not by the SVG itself, so this asset is always
// heading-zero and squared for clean raster scaling.
export function buildAircraftMarkerSvgString(options: {
  tone?: AircraftMarkerTone
  size?: number
} = {}): string {
  const tone = options.tone ?? 'info'
  const size = options.size ?? 64
  const stroke = AIRCRAFT_MARKER_STROKE[tone]
  const nose = AIRCRAFT_MARKER_NOSE[tone]

  // Map-rendered marker uses a more opaque fill + heavier dark outline so the
  // icon reads clearly against both light streets and dark aerial imagery.
  const mapFill = 'rgba(14, 165, 233, 0.92)'
  const mapOutline = 'rgba(8, 47, 73, 0.95)'
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 40 40">
  <path d="M20 2.4 L22 13.2 L36 20.2 L36 22.6 L22 19.8 L21.6 28.6 L27 31.8 L27 33.4 L20 31.4 L13 33.4 L13 31.8 L18.4 28.6 L18 19.8 L4 22.6 L4 20.2 L18 13.2 Z" fill="${mapFill}" stroke="${mapOutline}" stroke-width="2" stroke-linejoin="round"/>
  <path d="M20 2.4 L23 11.4 L17 11.4 Z" fill="${nose}" stroke="${mapOutline}" stroke-width="1.4" stroke-linejoin="round"/>
  <circle cx="20" cy="20.4" r="2.4" fill="${stroke}" stroke="${mapOutline}" stroke-width="1"/>
</svg>`
}
