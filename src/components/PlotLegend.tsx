interface PlotLegendItem {
  label: string
  tone: 'trail' | 'route' | 'guidance' | 'heading' | 'target' | 'home' | 'vehicle'
}

interface PlotLegendProps {
  items: PlotLegendItem[]
  className?: string
}

export function PlotLegend({ items, className }: PlotLegendProps) {
  return (
    <div className={`plot-legend ${className ?? ''}`.trim()}>
      {items.map((item) => (
        <div key={item.label} className="plot-legend-item">
          <span className={`plot-legend-swatch tone-${item.tone}`} />
          <span>{item.label}</span>
        </div>
      ))}
    </div>
  )
}
