import type { ReactNode } from 'react'

export function DetailDisclosure({
  title = 'Details & sources',
  children,
  open = false,
}: {
  title?: string
  children: ReactNode
  open?: boolean
}) {
  return (
    <details className="detail-disclosure" open={open}>
      <summary>
        {title}
        <span aria-hidden="true">+</span>
      </summary>
      <div className="disclosure-content">{children}</div>
    </details>
  )
}
