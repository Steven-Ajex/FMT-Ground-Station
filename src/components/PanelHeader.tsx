import type { ReactNode } from 'react'

interface PanelHeaderProps {
  label: string
  title: string
  aside?: ReactNode
  compact?: boolean
}

export function PanelHeader({
  label,
  title,
  aside,
  compact = true,
}: PanelHeaderProps) {
  return (
    <div className={`panel-head ${compact ? 'compact' : ''}`}>
      <div>
        <p className="panel-label">{label}</p>
        <h3>{title}</h3>
      </div>
      {aside}
    </div>
  )
}
