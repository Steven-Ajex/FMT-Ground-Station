import type { GroundStationState } from '../types/ground-station'
import { NotesStack } from '../components/NotesStack'
import { PanelHeader } from '../components/PanelHeader'
import { buildVtolTransitionGate, buildVtolTruthModel } from '../view-models/vtolTransition'

interface VtolPageProps {
  state: GroundStationState
  onVehicleAction: (actionId: 'vtol-transition' | 'vtol-retransition') => void
  onOverrideToggle: (armed: boolean) => void
}

export function VtolPage({ state, onVehicleAction, onOverrideToggle }: VtolPageProps) {
  const gate = buildVtolTransitionGate(state)
  const truthModel = buildVtolTruthModel(state)
  const actionPending = state.vehicleActionFeedback.status === 'pending'
  const transitionDisabled = actionPending || !gate.canTransitionForward
  const retransitionDisabled = actionPending || !gate.canTransitionBack
  const showActionFeedback =
    state.vehicleActionFeedback.actionId === 'vtol-transition' ||
    state.vehicleActionFeedback.actionId === 'vtol-retransition'

  return (
    <>
      <section className="vtol-header-grid">
        <article className="panel vtol-mode-card">
          <PanelHeader
            label="VTOL Coordination"
            title={truthModel.title}
            aside={
              <span
                className={`chip ${
                  state.vtol.transitionState === 'idle' ? 'chip-good' : 'chip-warn'
                }`}
              >
                {state.vtol.transitionState}
              </span>
            }
          />
          <div className="truth-metric-grid">
            {truthModel.coordinationMetrics.map((metric) => (
              <div key={metric.label} className="truth-metric-card">
                <div className="truth-metric-head">
                  <span>{metric.label}</span>
                  <span className={`truth-source-chip truth-source-chip-${metric.source}`}>
                    {metric.stale ? `${metric.source} stale` : metric.source}
                  </span>
                </div>
                <strong>{metric.value}</strong>
                <p>{metric.detail}</p>
              </div>
            ))}
          </div>
          <label className="vtol-override-toggle">
            <input
              type="checkbox"
              checked={state.vtol.operatorOverride.armed}
              disabled={!gate.canArm && !state.vtol.operatorOverride.armed}
              onChange={(event) => onOverrideToggle(event.target.checked)}
            />
            <span>Operator override armed</span>
          </label>
          {!gate.canArm && gate.primaryReason ? (
            <p className="vtol-gate-hint">{gate.primaryReason}</p>
          ) : state.vtol.operatorOverride.armed ? (
            <p className="vtol-gate-hint">VTOL override is armed. Next transition command will auto-clear it.</p>
          ) : (
            <p className="vtol-gate-hint">Arm the override before sending a VTOL transition command.</p>
          )}
          <div className="vtol-action-row">
            <button
              type="button"
              className="ghost-btn tone-primary"
              disabled={transitionDisabled}
              onClick={() => onVehicleAction('vtol-transition')}
            >
              Transition to Fixwing
            </button>
            <button
              type="button"
              className="ghost-btn"
              disabled={retransitionDisabled}
              onClick={() => onVehicleAction('vtol-retransition')}
            >
              Retransition to Multicopter
            </button>
          </div>
          {showActionFeedback ? (
            <div className={`operation-feedback operation-feedback-${state.vehicleActionFeedback.status}`}>
              <strong>{state.vehicleActionFeedback.label}</strong>
              <span>{state.vehicleActionFeedback.detail}</span>
              <small>{state.vehicleActionFeedback.updatedAt}</small>
            </div>
          ) : null}
        </article>

        <article className="panel vtol-tuning-card">
          <PanelHeader label="Key Tuning Surface" title="Unsupported until live parameter backing exists" />
          <NotesStack notes={truthModel.tuningNotes} />
        </article>
      </section>

      <section className="vtol-layout">
        <article className="panel">
          <PanelHeader label="Transition Checklist" title="Demoted until firmware exports live transition steps" />
          <NotesStack notes={truthModel.checklistNotes} />
        </article>

        <article className="panel">
          <PanelHeader label="Coordination Notes" title="FMS / Control / Mixer" />
          <NotesStack notes={truthModel.coordinationNotes} />
        </article>
      </section>
    </>
  )
}
