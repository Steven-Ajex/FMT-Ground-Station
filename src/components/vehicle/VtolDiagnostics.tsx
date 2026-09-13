import { useEffect, useState } from 'react'
import type { GroundStationState } from '../../types/ground-station'
import { hasVtolCapability } from '../../view-models/capabilities'
import { buildVtolTruthModel } from '../../view-models/vtolTransition'
import { DetailDisclosure } from '../DetailDisclosure'
import { NotesStack } from '../NotesStack'

export function VtolDiagnostics({
  state,
  onOpenParameters,
}: {
  state: GroundStationState
  onOpenParameters: () => void
}) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  if (!state.vehicle.discovered || !hasVtolCapability(state)) return null
  // Retained timestamps must not make disconnected telemetry look live.
  const connected =
    state.link.sessionState === 'connected' &&
    state.link.vehicleDiscoveryState === 'discovered'
  const truth = buildVtolTruthModel(
    connected ? state : { ...state, messageFreshness: {} },
    now,
  )
  return (
    <article className="panel aircraft-diagnostics">
      <div className="aircraft-diagnostics-heading">
        <div>
          <span className="workspace-field-label">Aircraft capabilities</span>
          <h2>VTOL transition</h2>
        </div>
        <span className="chip chip-info">{state.vehicle.mavTypeLabel}</span>
      </div>
      <p className="aircraft-source-hint">
        Flight deck contains transition controls. Inspect telemetry sources,
        command support and capability limits here.
      </p>
      <DetailDisclosure title="Transition telemetry & command support">
        <dl className="aircraft-evidence-list">
          {truth.coordinationMetrics.map((metric) => (
            <div key={metric.label}>
              <dt>
                {metric.label}
                <span
                  className={`aircraft-source-tag ${metric.stale ? 'is-stale' : ''}`}
                >
                  {metric.stale ? 'unavailable' : metric.source}
                </span>
              </dt>
              <dd>
                <strong>{metric.value}</strong>
                <p>{metric.detail}</p>
              </dd>
            </div>
          ))}
        </dl>
      </DetailDisclosure>
      <DetailDisclosure title="Runtime context">
        <NotesStack notes={truth.coordinationNotes} />
      </DetailDisclosure>
      <DetailDisclosure title="Tuning & transition telemetry limits">
        <NotesStack notes={[...truth.tuningNotes, ...truth.checklistNotes]} />
        <button className="workspace-text-button" onClick={onOpenParameters}>
          Open parameter manager ↗
        </button>
      </DetailDisclosure>
    </article>
  )
}
