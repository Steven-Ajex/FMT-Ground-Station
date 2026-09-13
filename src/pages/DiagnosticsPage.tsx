import { VtolDiagnostics } from '../components/vehicle/VtolDiagnostics'
import { hasVtolCapability } from '../view-models/capabilities'
import type { GroundStationState } from '../types/ground-station'
import { SectionTabs } from '../components/SectionTabs'
import { DetailDisclosure } from '../components/DetailDisclosure'
import { NotesStack } from '../components/NotesStack'
import { PanelHeader } from '../components/PanelHeader'
import { StatGrid } from '../components/StatGrid'
import {
  buildBoardRuntimeMetadata,
  buildCommandRoutingSummary,
  buildDiagnosticsTruthModel,
  buildRuntimeIntegritySummary,
  buildTransportRecoveryPlaybook,
  buildTransportPathSummary,
} from '../view-models/diagnostics'
import { buildFmtRuntimeModel } from '../view-models/fmtRuntime'

interface DiagnosticsPageProps {
  state: GroundStationState
  onOpenParameters: () => void
}

export function DiagnosticsPage({
  state,
  onOpenParameters,
}: DiagnosticsPageProps) {
  const runtimeIntegrity = buildRuntimeIntegritySummary(state)
  const truthModel = buildDiagnosticsTruthModel(state)
  const boardRuntimeMetadata = buildBoardRuntimeMetadata(state)
  const transportPaths = buildTransportPathSummary(state)
  const commandRouting = buildCommandRoutingSummary(state)
  const recoveryPlaybook = buildTransportRecoveryPlaybook(state)
  const fmtRuntime = buildFmtRuntimeModel(state)

  return (
    <SectionTabs
      label="Diagnostics sections"
      tabs={[
        {
          id: 'health',
          label: 'System health',
          content: (
            <>
              <VtolDiagnostics
                state={state}
                onOpenParameters={onOpenParameters}
              />
              <section className="diagnostics-header-grid">
                <article className="panel diagnostics-health-card">
                  <PanelHeader
                    label="System Health"
                    title={state.diagnostics.overallHealth}
                    aside={
                      <span
                        className={`chip ${
                          state.diagnostics.overallHealth === 'healthy'
                            ? 'chip-good'
                            : state.diagnostics.overallHealth === 'watch'
                              ? 'chip-warn'
                              : 'chip-info'
                        }`}
                      >
                        {truthModel.estimatorLabel}
                      </span>
                    }
                  />
                  <div className="truth-metric-grid diagnostics-truth-grid">
                    {truthModel.healthMetrics.map((metric) => (
                      <div key={metric.label} className="truth-metric-card">
                        <div className="truth-metric-head">
                          <span>{metric.label}</span>
                          <span
                            className={`truth-source-chip truth-source-chip-${metric.source}`}
                          >
                            {metric.stale
                              ? `${metric.source} stale`
                              : metric.source}
                          </span>
                        </div>
                        <strong>{metric.value}</strong>
                        <p>{metric.detail}</p>
                      </div>
                    ))}
                  </div>
                  <DetailDisclosure>
                    <NotesStack notes={truthModel.systemHealthNotes} />
                  </DetailDisclosure>
                </article>

                <article className="panel">
                  <PanelHeader
                    label="Failsafe Watch"
                    title="Truth status for current policy surface"
                  />
                  <NotesStack notes={truthModel.failsafeNotes} />
                </article>
              </section>{' '}
              <section className="diagnostics-layout">
                <article className="panel">
                  <PanelHeader
                    label="Sensors"
                    title="Truth status for runtime data producers"
                  />
                  <NotesStack notes={truthModel.sensorNotes} />
                </article>

                <article className="panel">
                  <PanelHeader
                    label="Recovery Playbook"
                    title={recoveryPlaybook.label}
                    aside={
                      <span
                        className={`chip ${
                          recoveryPlaybook.tone === 'good'
                            ? 'chip-good'
                            : recoveryPlaybook.tone === 'warn'
                              ? 'chip-warn'
                              : 'chip-info'
                        }`}
                      >
                        {recoveryPlaybook.tone}
                      </span>
                    }
                  />
                  <StatGrid
                    className="diagnostics-runtime-kpis"
                    items={recoveryPlaybook.metrics}
                  />
                  <NotesStack notes={recoveryPlaybook.notes} />
                  <NotesStack
                    notes={[
                      { title: 'Estimator', body: truthModel.estimatorLabel },
                      {
                        title: 'Telemetry link',
                        body: state.link.telemetryStable
                          ? 'Stable'
                          : 'Degraded',
                      },
                      ...(hasVtolCapability(state)
                        ? [
                            {
                              title: 'Transition caution',
                              body: `${state.vtol.transitionGate} (Ground Station derived transition gate)`,
                            },
                          ]
                        : []),
                    ]}
                  />
                </article>
              </section>
            </>
          ),
        },
        {
          id: 'runtime',
          label: 'Board & runtime',
          content: (
            <>
              {' '}
              <section className="diagnostics-runtime-grid">
                <article className="panel">
                  <PanelHeader
                    label="Runtime Integrity"
                    title={runtimeIntegrity.label}
                    aside={
                      <span
                        className={`chip ${
                          runtimeIntegrity.tone === 'good'
                            ? 'chip-good'
                            : runtimeIntegrity.tone === 'warn'
                              ? 'chip-warn'
                              : 'chip-info'
                        }`}
                      >
                        {runtimeIntegrity.tone}
                      </span>
                    }
                  />
                  <StatGrid
                    className="diagnostics-runtime-kpis"
                    items={runtimeIntegrity.metrics}
                  />
                  <DetailDisclosure>
                    <NotesStack notes={runtimeIntegrity.notes} />
                  </DetailDisclosure>
                </article>

                <article className="panel">
                  <PanelHeader
                    label="Board / Runtime"
                    title="Platform Metadata Surface"
                  />
                  <StatGrid
                    className="diagnostics-runtime-kpis"
                    items={boardRuntimeMetadata.metrics}
                  />
                  <DetailDisclosure>
                    <NotesStack notes={boardRuntimeMetadata.notes} />
                  </DetailDisclosure>
                </article>
              </section>
              <section className="diagnostics-runtime-grid">
                {' '}
                <article className="panel fmt-runtime-panel">
                  <PanelHeader
                    label="FMT Runtime"
                    title={
                      fmtRuntime.buildTag ?? 'Runtime build tag unreported'
                    }
                    aside={
                      <span
                        className={`chip ${
                          fmtRuntime.overall === 'live'
                            ? 'chip-good'
                            : fmtRuntime.overall === 'stale'
                              ? 'chip-warn'
                              : 'chip-info'
                        }`}
                      >
                        {fmtRuntime.overall}
                      </span>
                    }
                  />
                  <p className="fmt-runtime-summary">{fmtRuntime.summary}</p>
                  <div className="fmt-runtime-metric-grid">
                    {fmtRuntime.metrics.map((metric) => (
                      <div
                        key={metric.label}
                        className={`fmt-runtime-metric fmt-runtime-metric-${metric.freshness}`}
                      >
                        <div className="fmt-runtime-metric-head">
                          <span>{metric.label}</span>
                          <span
                            className={`chip fmt-runtime-chip-${metric.freshness}`}
                          >
                            {metric.freshness}
                          </span>
                        </div>
                        <strong>{metric.value}</strong>
                        <p>{metric.detail}</p>
                      </div>
                    ))}
                  </div>
                  <DetailDisclosure>
                    <NotesStack
                      notes={[
                        {
                          title: 'Build tag source',
                          body: fmtRuntime.buildTag
                            ? `AUTOPILOT_VERSION.flight_custom_version reports \`${fmtRuntime.buildTag}\`.`
                            : 'AUTOPILOT_VERSION has not been received yet; the build tag will populate once firmware responds to REQUEST_AUTOPILOT_CAPABILITIES.',
                        },
                        {
                          title: 'Dynamic metrics',
                          body: 'Uptime / CPU / tick rate come from the rotating `frt.*` NAMED_VALUE_INT emission defined in docs/protocol-contract.md. Each key refreshes every ~3 seconds.',
                        },
                      ]}
                    />
                  </DetailDisclosure>
                </article>
              </section>
            </>
          ),
        },
        {
          id: 'transport',
          label: 'Transport & routing',
          content: (
            <>
              <section className="diagnostics-runtime-grid">
                {' '}
                <article className="panel">
                  <PanelHeader
                    label="Transport Paths"
                    title="Live Telemetry / Shell Routes"
                  />
                  <div className="diagnostics-transport-grid">
                    {transportPaths.cards.map((card) => (
                      <div
                        key={card.label}
                        className="diagnostics-transport-card"
                      >
                        <div className="diagnostics-transport-head">
                          <div>
                            <strong>{card.label}</strong>
                            <p>{card.transport}</p>
                          </div>
                          <span
                            className={`chip ${
                              card.tone === 'good'
                                ? 'chip-good'
                                : card.tone === 'warn'
                                  ? 'chip-warn'
                                  : 'chip-info'
                            }`}
                          >
                            {card.statusLabel}
                          </span>
                        </div>
                        <div className="diagnostics-transport-body">
                          <span>{card.endpointDetail}</span>
                          <span>
                            {card.active
                              ? 'Active telemetry route'
                              : card.shellBridge
                                ? 'Reserved shell route'
                                : 'Standby route'}
                          </span>
                        </div>
                        <p>{card.detail}</p>
                      </div>
                    ))}
                  </div>
                  <DetailDisclosure>
                    <NotesStack notes={transportPaths.notes} />
                  </DetailDisclosure>
                </article>{' '}
                <article className="panel">
                  <PanelHeader
                    label="Command Routing"
                    title="Write-Back Route Summary"
                  />
                  <StatGrid
                    className="diagnostics-runtime-kpis"
                    items={commandRouting.metrics}
                  />
                  <DetailDisclosure>
                    <NotesStack notes={commandRouting.notes} />
                  </DetailDisclosure>
                </article>
              </section>
            </>
          ),
        },
      ]}
    />
  )
}
