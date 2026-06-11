import type { StatusBarModel } from '../view-models/appShell'
import { IconAlert, IconCheck, IconClock } from './icons'

interface StatusBarProps {
  model: StatusBarModel
}

/** Bottom status line. Occupies a dedicated layout row (never overlays page
 * content): action feedback on the left, page context in the middle, global
 * link facts on the right. */
export function StatusBar({ model }: StatusBarProps) {
  const { feedback } = model
  const feedbackTone =
    feedback.status === 'accepted'
      ? 'good'
      : feedback.status === 'pending'
        ? 'info'
        : feedback.status === 'idle'
          ? 'neutral'
          : 'warn'

  return (
    <footer className="gs-statusbar">
      <div className={`gs-statusbar-feedback tone-${feedbackTone}`} role="status">
        {feedback.status === 'idle' ? (
          <span className="gs-statusbar-ready">Ready</span>
        ) : (
          <>
            {feedback.status === 'accepted' ? (
              <IconCheck size={13} />
            ) : feedback.status === 'pending' ? (
              <IconClock size={13} />
            ) : (
              <IconAlert size={13} />
            )}
            <strong>{feedback.label}</strong>
            <span className="gs-statusbar-detail">{feedback.detail}</span>
          </>
        )}
      </div>

      <div className="gs-statusbar-context" title={model.contextLabel}>
        {model.contextMetrics.map((metric) => (
          <span key={metric.label}>
            {metric.label} <strong>{metric.value}</strong>
          </span>
        ))}
      </div>

      <div className="gs-statusbar-global">
        {model.globalItems.map((item) => (
          <span key={item}>{item}</span>
        ))}
      </div>
    </footer>
  )
}
