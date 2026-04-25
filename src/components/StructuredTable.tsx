import { Fragment, type MouseEventHandler, type ReactNode } from 'react'

interface StructuredTableRow {
  key: string
  cells: ReactNode[]
  className: string
  onClick?: () => void
  onContextMenu?: MouseEventHandler<HTMLElement>
}

interface StructuredTableProps {
  className?: string
  headClassName: string
  headers: ReactNode[]
  rows: StructuredTableRow[]
}

export function StructuredTable({
  className,
  headClassName,
  headers,
  rows,
}: StructuredTableProps) {
  return (
    <div className={className}>
      <div className={headClassName}>
        {headers.map((header, index) => (
          <Fragment key={`head-${index}`}>{header}</Fragment>
        ))}
      </div>
      {rows.map((row) =>
        row.onClick ? (
          <button key={row.key} type="button" className={row.className} onClick={row.onClick} onContextMenu={row.onContextMenu}>
            {row.cells.map((cell, index) => (
              <Fragment key={`${row.key}-${index}`}>{cell}</Fragment>
            ))}
          </button>
        ) : (
          <div key={row.key} className={row.className} onContextMenu={row.onContextMenu}>
            {row.cells.map((cell, index) => (
              <Fragment key={`${row.key}-${index}`}>{cell}</Fragment>
            ))}
          </div>
        ),
      )}
    </div>
  )
}
