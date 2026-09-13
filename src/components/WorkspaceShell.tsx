import { useEffect, useState, type ReactNode } from 'react'
import type { GroundStationState, NavItem } from '../types/ground-station'
import { hasTauriRuntime } from '../bridges/tauriRuntime'
import { workspacePages } from '../view-models/operatorWorkspace'
import { AppTopbar } from './AppTopbar'
import { WorkspaceSearch } from './WorkspaceSearch'
import { PageErrorBoundary } from './PageErrorBoundary'
import '../styles/workspace.css'
import '../styles/map-workspace.css'

export function WorkspaceShell({
  state,
  onSelectPage,
  onQuickAction,
  onPageError,
  children,
}: {
  state: GroundStationState
  onSelectPage: (page: NavItem) => void
  onQuickAction: (id: string) => void
  onPageError: () => void
  children: ReactNode
}) {
  const [searchOpen, setSearchOpen] = useState(false)
  // A retained pre-migration VTOL route resolves to the flight deck.
  const page =
    workspacePages.find((item) => item.id === state.activePage) ??
    workspacePages[0]
  const overview = page.id === 'Overview'
  const mapWorkspace = overview || state.activePage === 'Mission'
  const feedback = state.vehicleActionFeedback
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen((value) => !value)
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [])
  return (
    <div
      className={`operator-workspace workspace-with-top-navigation ${overview ? 'workspace-map-home' : ''}`}
    >
      <a href="#workspace-content" className="workspace-skip-link">
        Skip to page content
      </a>
      <div className="workspace-stage">
        <AppTopbar
          state={state}
          activePage={page.id}
          onSelectPage={onSelectPage}
          onSearch={() => setSearchOpen(true)}
          onQuickAction={onQuickAction}
          onOpenSettings={() => onSelectPage('Settings')}
        />
        {feedback.status !== 'idle' && (
          <div
            className={`workspace-feedback workspace-feedback-${feedback.status}`}
            role={
              feedback.status === 'rejected' || feedback.status === 'timeout'
                ? 'alert'
                : 'status'
            }
          >
            <strong>{feedback.label}</strong>
            <span>{feedback.detail}</span>
          </div>
        )}
        <main
          id="workspace-content"
          tabIndex={-1}
          className={`workspace-content ${mapWorkspace ? 'workspace-content-flight' : ''}`}
        >
          {!mapWorkspace && (
            <div className="workspace-page-heading">
              <div>
                <p>
                  {page.group} <span>/</span> {page.label}
                </p>
                <h1>{page.label}</h1>
                <span>{page.description}</span>
              </div>
              <button
                className="workspace-text-button"
                onClick={() => onSelectPage('Overview')}
              >
                ↗ Flight deck
              </button>
            </div>
          )}
          <PageErrorBoundary key={state.activePage} onError={onPageError}>
            <div
              className={`workspace-page workspace-page-${mapWorkspace ? 'flight' : 'tools'}`}
              key={state.activePage}
            >
              {children}
            </div>
          </PageErrorBoundary>
        </main>
        {!overview && (
          <footer className="workspace-statusbar">
            {!hasTauriRuntime() && <span>Browser preview</span>}
            <span>
              <span
                className={`connection-dot ${state.link.sessionState === 'connected' ? 'is-live' : ''}`}
              />
              {state.link.sessionState === 'connected'
                ? 'Transport connected'
                : 'Transport offline'}
            </span>
            <span>
              {state.link.vehicleDiscoveryState === 'discovered'
                ? 'Vehicle discovered'
                : state.link.vehicleDiscoveryState === 'stale'
                  ? 'Vehicle data stale'
                  : 'Waiting for vehicle'}
            </span>
            <button onClick={() => onSelectPage('Diagnostics')}>
              Diagnostics ↗
            </button>
          </footer>
        )}
      </div>
      {searchOpen && (
        <WorkspaceSearch
          onSelectPage={onSelectPage}
          onClose={() => setSearchOpen(false)}
        />
      )}
    </div>
  )
}
