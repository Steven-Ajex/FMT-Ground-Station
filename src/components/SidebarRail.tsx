import type { ComponentType } from 'react'
import type { NavItem } from '../types/ground-station'
import {
  IconActivity,
  IconCompass,
  IconGauge,
  IconGear,
  IconJoystick,
  IconRoute,
  IconSliders,
  IconTerminal,
  IconTransition,
  type IconProps,
} from './icons'

interface SidebarRailProps {
  navItems: NavItem[]
  activePage: NavItem
  onSelectPage: (page: NavItem) => void
  linkTone: 'good' | 'info' | 'warn'
  linkTitle: string
}

const NAV_ICONS: Record<NavItem, ComponentType<IconProps>> = {
  Overview: IconGauge,
  Mission: IconRoute,
  Parameters: IconSliders,
  Calibration: IconCompass,
  'RC / Actuator': IconJoystick,
  Console: IconTerminal,
  Diagnostics: IconActivity,
  VTOL: IconTransition,
  Settings: IconGear,
}

const NAV_SHORT_LABELS: Record<NavItem, string> = {
  Overview: 'Fly',
  Mission: 'Mission',
  Parameters: 'Params',
  Calibration: 'Calib',
  'RC / Actuator': 'RC',
  Console: 'Console',
  Diagnostics: 'Diag',
  VTOL: 'VTOL',
  Settings: 'Settings',
}

export function SidebarRail({
  navItems,
  activePage,
  onSelectPage,
  linkTone,
  linkTitle,
}: SidebarRailProps) {
  return (
    <aside className="gs-rail">
      <div className="gs-rail-brand" title="FMT Ground Station">
        FG
      </div>

      <nav className="gs-rail-nav" aria-label="Pages">
        {navItems.map((item) => {
          const Icon = NAV_ICONS[item] ?? IconGauge

          return (
            <button
              key={item}
              type="button"
              className={`gs-rail-item ${activePage === item ? 'active' : ''}`}
              title={item}
              aria-label={item}
              aria-current={activePage === item ? 'page' : undefined}
              onClick={() => onSelectPage(item)}
            >
              <Icon size={20} />
              <span>{NAV_SHORT_LABELS[item] ?? item}</span>
            </button>
          )
        })}
      </nav>

      <div className="gs-rail-foot">
        <span className={`gs-rail-dot tone-${linkTone}`} title={linkTitle} aria-label={linkTitle} />
      </div>
    </aside>
  )
}
