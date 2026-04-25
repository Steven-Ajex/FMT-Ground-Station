import type { NavItem } from '../types/ground-station'

interface SidebarMetric {
  label: string
  value: string
}

interface SidebarRailProps {
  navItems: NavItem[]
  activePage: NavItem
  healthLabel: string
  metrics: SidebarMetric[]
  onSelectPage: (page: NavItem) => void
}

export function SidebarRail({
  navItems,
  activePage,
  healthLabel,
  metrics,
  onSelectPage,
}: SidebarRailProps) {
  return (
    <aside className="sidebar">
      <div className="panel panel-nav">
        <p className="panel-label">Navigation</p>
        <nav>
          {navItems.map((item) => (
            <button
              key={item}
              className={`nav-item ${activePage === item ? 'active' : ''}`}
              onClick={() => onSelectPage(item)}
            >
              {item}
            </button>
          ))}
        </nav>
      </div>

      <div className="panel mini-panel">
        <p className="panel-label">{healthLabel}</p>
        {metrics.map((metric) => (
          <div key={metric.label} className="metric-row">
            <span>{metric.label}</span>
            <strong>{metric.value}</strong>
          </div>
        ))}
      </div>
    </aside>
  )
}
