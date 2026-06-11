import type { SVGProps } from 'react'

/* Hand-drawn 24x24 stroke icon set (lucide-style geometry, no dependency).
 * All icons inherit `currentColor` so tones come from the surrounding text
 * color, and accept size via the `size` prop (defaults to 18px). */

export interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number
}

function base({ size = 18, ...props }: IconProps): SVGProps<SVGSVGElement> {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    focusable: false,
    ...props,
  }
}

/* ---------------- navigation ---------------- */

export function IconGauge(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 14l3.5-3.5" />
      <path d="M20.2 17a9 9 0 1 0-16.4 0" />
      <circle cx="12" cy="14" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconRoute(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="6" cy="19" r="2.2" />
      <circle cx="18" cy="5" r="2.2" />
      <path d="M8.2 19H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.8" />
    </svg>
  )
}

export function IconSliders(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h7M15 18h5" />
      <circle cx="16" cy="6" r="2" />
      <circle cx="8" cy="12" r="2" />
      <circle cx="13" cy="18" r="2" />
    </svg>
  )
}

export function IconCompass(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </svg>
  )
}

export function IconJoystick(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="7" r="3" />
      <path d="M12 10v5" />
      <path d="M7 18.5c0-1.4 2.2-2.5 5-2.5s5 1.1 5 2.5S14.8 21 12 21s-5-1.1-5-2.5z" />
    </svg>
  )
}

export function IconTerminal(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3" y="4.5" width="18" height="15" rx="2" />
      <path d="M7 9l3 3-3 3M12.5 15.5H17" />
    </svg>
  )
}

export function IconActivity(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 12h4l2.5-7 4 14 2.5-7H21" />
    </svg>
  )
}

export function IconTransition(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 15.5C7 14 9.5 13 12 13s5 1 8 2.5" />
      <path d="M12 13V6.5" />
      <path d="M8.5 8.5L12 5l3.5 3.5" />
      <circle cx="5.5" cy="18.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="17.4" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="18.5" cy="18.5" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconGear(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2L5.5 5.5" />
    </svg>
  )
}

/* ---------------- status ---------------- */

export function IconLink(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M9.5 14.5l5-5" />
      <path d="M11 17.5l-1.8 1.8a3.5 3.5 0 0 1-5-5L6 12.5" />
      <path d="M13 6.5l1.8-1.8a3.5 3.5 0 0 1 5 5L18 11.5" />
    </svg>
  )
}

export function IconLinkOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M11 17.5l-1.8 1.8a3.5 3.5 0 0 1-5-5L6 12.5" />
      <path d="M13 6.5l1.8-1.8a3.5 3.5 0 0 1 5 5L18 11.5" />
      <path d="M4 4l16 16" />
    </svg>
  )
}

export function IconBattery(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="2.5" y="8" width="16" height="8" rx="1.6" />
      <path d="M21.5 11v2" />
      <path d="M5.5 11v2M8.5 11v2M11.5 11v2" />
    </svg>
  )
}

export function IconSatellite(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M13 7l4 4" />
      <path d="M9.5 10.5L7 8l4-4 2.5 2.5" />
      <path d="M13.5 14.5L16 17l4-4-2.5-2.5" />
      <path d="M9 12l3 3-4.5 4.5a2.1 2.1 0 1 1-3-3z" />
    </svg>
  )
}

export function IconShield(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3l7 2.8v5.4c0 4.5-3 8.2-7 9.8-4-1.6-7-5.3-7-9.8V5.8z" />
    </svg>
  )
}

export function IconAlert(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 4L2.8 19.5h18.4z" />
      <path d="M12 10v4.2" />
      <circle cx="12" cy="16.8" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconCheck(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4.5 12.5l5 5 10-11" />
    </svg>
  )
}

export function IconClock(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2.5" />
    </svg>
  )
}

/* ---------------- flight actions ---------------- */

export function IconPower(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3.5v7" />
      <path d="M6.8 6.6a7.5 7.5 0 1 0 10.4 0" />
    </svg>
  )
}

export function IconTakeoff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 19.5h18" />
      <path d="M3.5 13.5l5.5 1.8 10.2-5.3a2 2 0 0 0-1.6-3.6L13 8.2 6.5 6 4.8 7l4.6 3.2-3.4 1.6-2-.8z" />
    </svg>
  )
}

export function IconLand(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 19.5h18" />
      <path d="M4.5 5l2.2.9 1 4.4 4.2 1.7 1-5.5 1.9.8.7 6.4 4.4 1.8a2 2 0 0 1-1.5 3.7L4.6 13.4z" />
    </svg>
  )
}

export function IconPause(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M9 5.5v13M15 5.5v13" />
    </svg>
  )
}

export function IconHome(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 11l8-7 8 7" />
      <path d="M6 9.5V20h12V9.5" />
      <path d="M10 20v-5h4v5" />
    </svg>
  )
}

export function IconChevronDown(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6 9.5l6 6 6-6" />
    </svg>
  )
}

export function IconRefresh(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M20 12a8 8 0 1 1-2.3-5.6" />
      <path d="M20 3.5V8h-4.5" />
    </svg>
  )
}

export function IconFolder(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3.5 6.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
    </svg>
  )
}

export function IconFile(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6 3.5h8l4 4V20.5H6z" />
      <path d="M14 3.5v4h4" />
    </svg>
  )
}

export function IconDownload(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 4v10" />
      <path d="M7.5 10.5L12 15l4.5-4.5" />
      <path d="M4.5 19.5h15" />
    </svg>
  )
}

export function IconArrowUp(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 19V5" />
      <path d="M6.5 10.5L12 5l5.5 5.5" />
    </svg>
  )
}
