import type { OperationFeedback } from '../types/ground-station'

interface OperationFeedbackBannerProps {
  feedback: OperationFeedback
  className?: string
}

export function OperationFeedbackBanner({
  feedback,
  className = '',
}: OperationFeedbackBannerProps) {
  if (feedback.status === 'idle') {
    return null
  }

  return (
    <div className={`operation-feedback operation-feedback-${feedback.status} ${className}`.trim()}>
      <strong>{feedback.label}</strong>
      <span>{feedback.detail}</span>
      <small>{feedback.updatedAt}</small>
    </div>
  )
}
