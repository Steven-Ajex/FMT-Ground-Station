import type { NavItem } from '../types/ground-station'
import { workspacePages } from '../view-models/operatorWorkspace'
import { WorkspaceIcon } from './WorkspaceIcon'
import { useDismissibleDetails } from './useDismissibleDetails'

export function WorkspaceNavigation({
  activePage,
  onSelectPage,
  onSearch,
}: {
  activePage: NavItem
  onSelectPage: (page: NavItem) => void
  onSearch: () => void
}) {
  const ref = useDismissibleDetails()
  const close = () => {
    if (ref.current) ref.current.open = false
    ref.current?.querySelector('summary')?.focus()
  }
  return (
    <div className="workspace-navigation-island">
      <details ref={ref} className="workspace-menu">
        <summary
          aria-label="Open workspace menu"
          className="workspace-menu-trigger"
        >
          <span className="workspace-monogram">
            M<span>/</span>
          </span>
          <WorkspaceIcon name="chevron" size={12} />
        </summary>
        <div className="workspace-menu-panel">
          <header>
            <strong>Workspace</strong>
            <small>Mars Ground Station</small>
          </header>
          <nav aria-label="Workspace navigation">
            {(['Operate', 'Configure', 'Inspect'] as const).map((group) => (
              <div key={group} className="workspace-menu-group">
                <p>{group}</p>
                {workspacePages
                  .filter((page) => page.group === group)
                  .map((page) => (
                    <button
                      key={page.id}
                      aria-current={activePage === page.id ? 'page' : undefined}
                      onClick={() => {
                        close()
                        onSelectPage(page.id)
                      }}
                    >
                      <WorkspaceIcon name={page.icon} size={18} />
                      <span>{page.label}</span>
                      {activePage === page.id && (
                        <span
                          className="workspace-menu-current"
                          aria-hidden="true"
                        >
                          ●
                        </span>
                      )}
                    </button>
                  ))}
              </div>
            ))}
          </nav>
          <button
            className="workspace-menu-search"
            onClick={() => {
              close()
              onSearch()
            }}
          >
            <WorkspaceIcon name="search" size={16} />
            <span>Find a page</span>
            <kbd>⌘ K</kbd>
          </button>
        </div>
      </details>
      <nav className="workspace-primary-nav" aria-label="Primary navigation">
        <button
          aria-label="Flight deck"
          aria-current={activePage === 'Overview' ? 'page' : undefined}
          onClick={() => onSelectPage('Overview')}
        >
          Fly
        </button>
        <button
          aria-label="Mission"
          aria-current={activePage === 'Mission' ? 'page' : undefined}
          onClick={() => onSelectPage('Mission')}
        >
          Plan
        </button>
      </nav>
      {!['Overview', 'Mission'].includes(activePage) && (
        <span className="workspace-current-tool">
          {workspacePages.find((page) => page.id === activePage)?.label}
        </span>
      )}
    </div>
  )
}
