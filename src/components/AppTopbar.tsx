interface StatusPill {
  label: string
  value: string
  tone: string
}

interface QuickAction {
  id: string
  label: string
  tone: string
  disabled?: boolean
}

interface AppTopbarProps {
  activePage: string
  primaryStats: StatusPill[]
  quickActions: QuickAction[]
  actionFeedback?: {
    status: 'idle' | 'pending' | 'accepted' | 'rejected' | 'timeout'
    label: string
    detail: string
  }
  onQuickAction: (actionId: string) => void
}

export function AppTopbar({
  activePage,
  primaryStats,
  quickActions,
  actionFeedback,
  onQuickAction,
}: AppTopbarProps) {
  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark">FG</div>
        <div>
          <p className="eyebrow">FMT Ground Station</p>
          <h1>{activePage}</h1>
        </div>
      </div>

      <div className="status-strip">
        {primaryStats.map((stat) => (
          <div key={stat.label} className={`status-pill tone-${stat.tone}`}>
            <span>{stat.label}</span>
            <strong>{stat.value}</strong>
          </div>
        ))}
      </div>

      <div className="action-row">
        {quickActions.map((action) => (
          <button
            key={action.id}
            className={`action-btn tone-${action.tone}`}
            disabled={action.disabled}
            onClick={() => onQuickAction(action.id)}
          >
            {action.label}
          </button>
        ))}
      </div>

      {actionFeedback && actionFeedback.status !== 'idle' ? (
        <div className={`action-feedback action-feedback-${actionFeedback.status}`}>
          <strong>{actionFeedback.label}</strong>
          <span>{actionFeedback.detail}</span>
        </div>
      ) : null}
    </header>
  )
}
