interface StatItem {
  label: string
  value: string
}

interface StatGridProps {
  items: StatItem[]
  className?: string
  itemClassName?: string
}

export function StatGrid({ items, className, itemClassName }: StatGridProps) {
  const gridClassName = className ? `stat-grid ${className}` : 'stat-grid'
  const cardClassName = itemClassName ? `stat-card ${itemClassName}` : 'stat-card'

  return (
    <div className={gridClassName}>
      {items.map((item) => (
        <div key={item.label} className={cardClassName}>
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </div>
      ))}
    </div>
  )
}
