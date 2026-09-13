import type { GroundStationState } from '../../types/ground-station'
import type { buildVtolFlightModel } from '../../view-models/vtolFlight'
import { WorkspaceIcon } from '../WorkspaceIcon'

export interface VtolControlActions {
  onVtolAction: (action: 'vtol-transition' | 'vtol-retransition') => void
  onVtolOverrideToggle: (armed: boolean) => void
}

export function VtolFlightControls({
  state,
  model,
  onVtolAction,
  onVtolOverrideToggle,
  onClose,
  onOpenDiagnostics,
}: VtolControlActions & {
  state: GroundStationState
  model: ReturnType<typeof buildVtolFlightModel>
  onClose: () => void
  onOpenDiagnostics: () => void
}) {
  return (
    <section
      className="telemetry-inspector aircraft-inspector"
      id="vtol-flight-controls"
      aria-label="VTOL transition controls"
    >
      <header>
        <div>
          <span>AIRCRAFT CONTROLS</span>
          <h2>VTOL transition</h2>
        </div>
        <button
          className="workspace-icon-button"
          aria-label="Close VTOL controls"
          onClick={onClose}
        >
          <WorkspaceIcon name="close" size={18} />
        </button>
      </header>
      <div
        className={`aircraft-mode-state ${model.transitioning ? 'is-transitioning' : ''}`}
      >
        <span className="workspace-field-label">Current mode</span>
        <strong>{model.currentMode}</strong>
        <span className="aircraft-mode-status">
          <i aria-hidden="true" />
          {model.phase}
        </span>
      </div>
      <dl className="inspector-readings aircraft-flight-readings">
        <div>
          <dt>Airspeed</dt>
          <dd>
            {model.airspeed} <span>m/s</span>
          </dd>
        </div>
        <div>
          <dt title="Operator request; completion is confirmed only by current mode telemetry.">
            Last requested mode
          </dt>
          <dd>{model.requestedMode}</dd>
        </div>
      </dl>
      <div className="aircraft-transition-actions">
        <label
          className={`aircraft-authorization ${state.vtol.operatorOverride.armed ? 'is-authorized' : ''}`}
        >
          <input
            type="checkbox"
            checked={state.vtol.operatorOverride.armed}
            disabled={!model.canArm && !state.vtol.operatorOverride.armed}
            onChange={(event) => onVtolOverrideToggle(event.target.checked)}
            aria-describedby="vtol-authorization-hint"
          />
          <span>
            <strong>Authorize one transition</strong>
            <small id="vtol-authorization-hint">
              Clears after the next transition command.
            </small>
          </span>
        </label>
        <div className="aircraft-direction-buttons">
          <button
            className="workspace-button"
            disabled={!model.canTransitionForward}
            onClick={() => onVtolAction('vtol-transition')}
            aria-describedby="vtol-gate-reason"
          >
            <WorkspaceIcon name="flight" size={17} />
            <span>To fixed wing</span>
            <span aria-hidden="true">↗</span>
          </button>
          <button
            className="workspace-button"
            disabled={!model.canTransitionBack}
            onClick={() => onVtolAction('vtol-retransition')}
            aria-describedby="vtol-gate-reason"
          >
            <WorkspaceIcon name="vtol" size={17} />
            <span>To multicopter</span>
            <span aria-hidden="true">↙</span>
          </button>
        </div>
        <p className="aircraft-gate-reason" id="vtol-gate-reason" role="status">
          {model.reason}
        </p>
      </div>
      <div className="aircraft-support-note">
        <span className="workspace-field-label">Command support</span>
        <strong>{model.confidence.label}</strong>
      </div>
      <button
        className="workspace-text-button aircraft-diagnostics-link"
        onClick={onOpenDiagnostics}
      >
        Transition diagnostics <span aria-hidden="true">↗</span>
      </button>
    </section>
  )
}
