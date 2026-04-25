import type { CSSProperties } from 'react'

import {
  AIRCRAFT_MARKER_FILL,
  AIRCRAFT_MARKER_NOSE,
  AIRCRAFT_MARKER_STROKE,
  type AircraftMarkerTone,
} from './aircraftMarkerAsset'

export type { AircraftMarkerTone } from './aircraftMarkerAsset'

export type AircraftMarkerVariant = 'topdown' | 'compact'

interface AircraftMarkerProps {
  headingDeg?: number
  tone?: AircraftMarkerTone
  variant?: AircraftMarkerVariant
  size?: number
  title?: string
  className?: string
  style?: CSSProperties
}

export function AircraftMarker({
  headingDeg = 0,
  tone = 'info',
  variant = 'topdown',
  size = 40,
  title,
  className,
  style,
}: AircraftMarkerProps) {
  const stroke = AIRCRAFT_MARKER_STROKE[tone]
  const fill = AIRCRAFT_MARKER_FILL[tone]
  const nose = AIRCRAFT_MARKER_NOSE[tone]

  const rotation = Number.isFinite(headingDeg) ? headingDeg : 0

  const combinedStyle: CSSProperties = {
    width: size,
    height: size,
    display: 'inline-block',
    transform: `rotate(${rotation}deg)`,
    transformOrigin: '50% 50%',
    transition: 'transform 160ms linear',
    ...style,
  }

  return (
    <svg
      className={['aircraft-marker', `aircraft-marker-${variant}`, className]
        .filter(Boolean)
        .join(' ')}
      style={combinedStyle}
      viewBox="0 0 40 40"
      role={title ? 'img' : 'presentation'}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {variant === 'topdown' ? (
        <g>
          <path
            d="M20 2.4 L22 13.2 L36 20.2 L36 22.6 L22 19.8 L21.6 28.6 L27 31.8 L27 33.4 L20 31.4 L13 33.4 L13 31.8 L18.4 28.6 L18 19.8 L4 22.6 L4 20.2 L18 13.2 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <path
            d="M20 2.4 L22 9.4 L18 9.4 Z"
            fill={nose}
            stroke={stroke}
            strokeWidth={1}
            strokeLinejoin="round"
          />
          <circle cx="20" cy="20.4" r="1.8" fill={stroke} opacity={0.85} />
        </g>
      ) : (
        <g>
          <path
            d="M20 3 L30 28 L20 24 L10 28 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          <path
            d="M20 3 L23 11 L17 11 Z"
            fill={nose}
            stroke={stroke}
            strokeWidth={1}
            strokeLinejoin="round"
          />
        </g>
      )}
    </svg>
  )
}
