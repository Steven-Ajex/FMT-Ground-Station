interface MetricItem {
  label: string
  value: string
}

interface MetricListProps {
  items: MetricItem[]
  className?: string
}

export function MetricList({ items, className }: MetricListProps) {
  return (
    <div className={className}>
      {items.map((item) => (
        <div key={item.label} className="metric-row">
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </div>
      ))}
    </div>
  )
}
