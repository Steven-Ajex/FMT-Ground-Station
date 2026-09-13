import { useDismissibleDetails } from './useDismissibleDetails'
import { WorkspaceNavigation } from './WorkspaceNavigation'
import type { GroundStationState, NavItem } from '../types/ground-station'
import { buildQuickActions } from '../view-models/appShell'
import { hasTauriRuntime } from '../bridges/tauriRuntime'
import { WorkspaceIcon } from './WorkspaceIcon'

interface AppTopbarProps {
  state: GroundStationState
  activePage: NavItem
  onSelectPage: (page: NavItem) => void
  onSearch: () => void
  onQuickAction: (id: string) => void
  onOpenSettings: () => void
}

const modes = [
  'Manual',
  'Stabilize',
  'Altitude',
  'Position',
  'Mission',
  'Offboard',
]

export function AppTopbar({
  state,
  activePage,
  onSelectPage,
  onSearch,
  onQuickAction,
  onOpenSettings,
}: AppTopbarProps) {
  const controlsRef = useDismissibleDetails()
  const actions = buildQuickActions(state)
  const link = actions[0]
  const live =
    state.link.sessionState === 'connected' &&
    state.link.vehicleDiscoveryState === 'discovered'
  const ready = live && state.vehicleActionFeedback.status !== 'pending'
  return (
    <header className="workspace-topbar">
      <WorkspaceNavigation
        activePage={activePage}
        onSelectPage={onSelectPage}
        onSearch={onSearch}
      />
      <div className="workspace-connection-island">
        <button
          className="workspace-vehicle"
          onClick={onOpenSettings}
          title="Connection settings"
        >
          <span className={`connection-dot ${live ? 'is-live' : ''}`} />
          <span>
            <strong>
              {state.vehicle.discovered
                ? state.vehicle.vehicleName
                : 'No vehicle connected'}
            </strong>
            <small>
              {state.vehicle.linkLabel}{' '}
              <span> / {state.link.sessionState}</span>
            </small>
          </span>
          <WorkspaceIcon name="chevron" size={14} />
        </button>
        <div className="workspace-vehicle-state">
          <span className="workspace-mode">
            {live ? state.vehicle.mode : 'Awaiting heartbeat'}
          </span>
          {live && (
            <span
              className={`workspace-arm ${state.vehicle.armState === 'ARMED' ? 'is-armed' : ''}`}
            >
              {state.vehicle.armState}
            </span>
          )}
        </div>
      </div>
      <div className="workspace-topbar-actions">
        <details ref={controlsRef} className="flight-controls">
          <summary className="workspace-button">
            <WorkspaceIcon name="sliders" size={17} />
            Flight controls
          </summary>
          <div className="flight-controls-panel">
            <header>
              <strong>Vehicle commands</strong>
              <small>
                {ready
                  ? 'Sent to the active vehicle'
                  : 'Waiting for a live vehicle or command result'}
              </small>
            </header>
            <div className="flight-control-grid">
              {actions.slice(1).map((action) => (
                <button
                  key={action.id}
                  className={`workspace-button ${action.id === 'arm-toggle' ? 'workspace-button-danger' : ''}`}
                  disabled={action.disabled}
                  onClick={() => onQuickAction(action.id)}
                >
                  {action.label}
                </button>
              ))}
            </div>
            <p className="workspace-field-label">Flight mode</p>
            <div className="flight-control-grid">
              {modes.map((mode) => (
                <button
                  key={mode}
                  className="workspace-button"
                  disabled={!ready}
                  onClick={() => onQuickAction(`mode-${mode.toLowerCase()}`)}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
        </details>
        <button
          className="workspace-button workspace-button-primary"
          disabled={link.disabled || !hasTauriRuntime()}
          title={
            !hasTauriRuntime()
              ? 'Open the desktop app to connect to a vehicle'
              : undefined
          }
          onClick={() => onQuickAction('link')}
        >
          <WorkspaceIcon name="connection" size={17} />
          {link.label}
        </button>
      </div>
    </header>
  )
}
