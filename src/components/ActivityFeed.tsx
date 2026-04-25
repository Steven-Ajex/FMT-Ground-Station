interface ActivityItem {
  id: string
  level: 'info' | 'good' | 'warn'
  meta: string
  text: string
}

interface ActivityFeedProps {
  items: ActivityItem[]
  className?: string
  itemClassName?: string
}

export function ActivityFeed({
  items,
  className,
  itemClassName,
}: ActivityFeedProps) {
  const feedClassName = className ? `activity-feed ${className}` : 'activity-feed'
  const resolvedItemClassName = itemClassName ? `activity-item ${itemClassName}` : 'activity-item'

  return (
    <div className={feedClassName}>
      {items.map((item) => (
        <div key={item.id} className={resolvedItemClassName}>
          <div className={`timeline-dot tone-${item.level}`} />
          <div>
            <p className="timeline-time">{item.meta}</p>
            <p className="timeline-text">{item.text}</p>
          </div>
        </div>
      ))}
    </div>
  )
}
