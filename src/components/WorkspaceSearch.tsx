import { useEffect, useRef, useState } from 'react'
import type { NavItem } from '../types/ground-station'
import { searchWorkspacePages } from '../view-models/operatorWorkspace'
import { WorkspaceIcon } from './WorkspaceIcon'

export function WorkspaceSearch({
  onSelectPage,
  onClose,
}: {
  onSelectPage: (page: NavItem) => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const pages = searchWorkspacePages(query)
  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    dialog?.querySelector('input')?.focus()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={dialogRef}
      className="workspace-search-dialog"
      aria-labelledby="workspace-search-title"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="search-dialog-inner">
        <header>
          <h2 id="workspace-search-title">Go to workspace</h2>
          <button
            className="workspace-icon-button"
            onClick={onClose}
            aria-label="Close page search"
          >
            <WorkspaceIcon name="close" />
          </button>
        </header>
        <label className="search-dialog-input">
          <WorkspaceIcon name="search" />
          <input
            autoFocus
            aria-label="Search pages"
            placeholder="Search pages, telemetry, settings…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && pages[0]) {
                onSelectPage(pages[0].id)
                onClose()
              }
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                dialogRef.current
                  ?.querySelector<HTMLButtonElement>('.search-result')
                  ?.focus()
              }
            }}
          />
        </label>
        <div
          className="search-results"
          aria-label="Search results"
          onKeyDown={(event) => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
            event.preventDefault()
            const buttons = Array.from(
              event.currentTarget.querySelectorAll<HTMLButtonElement>('button'),
            )
            const current = buttons.indexOf(
              document.activeElement as HTMLButtonElement,
            )
            buttons[
              (current +
                (event.key === 'ArrowDown' ? 1 : -1) +
                buttons.length) %
                buttons.length
            ]?.focus()
          }}
        >
          {pages.map((page) => (
            <button
              className="search-result"
              key={page.id}
              onClick={() => {
                onSelectPage(page.id)
                onClose()
              }}
            >
              <WorkspaceIcon name={page.icon} />
              <span>
                <strong>{page.label}</strong>
                <small>{page.description}</small>
              </span>
              <span className="search-result-group">{page.group}</span>
            </button>
          ))}
          {!pages.length && (
            <p className="search-empty" role="status">
              No matching pages. Try “GPS”, “parameters” or “连接”.
            </p>
          )}
        </div>
        <footer>
          ↑ ↓ Navigate <span>Enter Open</span>
          <span>Esc Close</span>
        </footer>
      </div>
    </dialog>
  )
}
