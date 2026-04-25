import { NotesStack } from '../components/NotesStack'
import { PanelHeader } from '../components/PanelHeader'
import { StatGrid } from '../components/StatGrid'
import { VirtualRcPanel } from '../components/VirtualRcPanel'
import type { GroundStationState } from '../types/ground-station'
import type { createManualControlRuntime } from '../services/manualControlRuntime'
import {
  buildActuatorBusDiagnostics,
  buildRcActuatorGate,
  buildRcSignalSummary,
} from '../view-models/rcActuator'

interface RcActuatorPageProps {
  state: GroundStationState
  manualControl: ReturnType<typeof createManualControlRuntime>
}

export function RcActuatorPage({ state, manualControl }: RcActuatorPageProps) {
  const rcSignalSummary = buildRcSignalSummary(state)
  const rcActuatorGate = buildRcActuatorGate(state)
  const busDiagnostics = buildActuatorBusDiagnostics(state)

  return (
    <>
      {!rcActuatorGate.monitor.rcFresh && !rcActuatorGate.monitor.servoFresh ? (
        <section className="rc-monitor-banner">
          <strong>Monitor only</strong>
          <span>{rcActuatorGate.monitor.detail}</span>
        </section>
      ) : null}

      <section className="rc-header-grid">
        <article className="panel rc-summary-card">
          <PanelHeader
            label="RC Input"
            title="Operator Command Surface"
            aside={
              <span
                className={`chip ${
                  state.rcActuator.rcLinkState === 'healthy' ? 'chip-good' : 'chip-warn'
                }`}
              >
                {state.rcActuator.rcLinkState}
              </span>
            }
          />
          <StatGrid
            className="rc-kpi-grid"
            items={[
              { label: 'Input Mode', value: state.rcActuator.inputMode },
              { label: 'Mixer', value: state.rcActuator.mixerState },
              {
                label: 'Outputs',
                value: state.rcActuator.outputsEnabled ? 'enabled' : 'standby',
              },
              { label: 'Safety Gate', value: state.rcActuator.safetyGate },
            ]}
          />
        </article>

        <article className="panel rc-safety-card">
          <PanelHeader label="Safety" title="Live Interlocks" />
          <NotesStack
            notes={[
              { title: 'Arm state', body: state.vehicle.armState },
              {
                title: 'Command source',
                body: `${state.rcActuator.inputMode} control path active.`,
              },
              {
                title: 'Write discipline',
                body: 'Only enable actuator test flows when the vehicle is physically secured.',
              },
              {
                title: 'Virtual RC',
                body: rcActuatorGate.virtualRc.allowed
                  ? 'Virtual RC can be enabled while the vehicle remains disarmed.'
                  : rcActuatorGate.virtualRc.reason ?? 'Virtual RC unavailable.',
              },
            ]}
          />
        </article>
      </section>

      <section className="rc-diagnostics-grid">
        <article className="panel rc-signal-panel">
          <PanelHeader
            label="Signal Quality"
            title="RC Link Diagnostic Summary"
            aside={
              <span
                className={`chip chip-${
                  rcSignalSummary.tone === 'good'
                    ? 'good'
                    : rcSignalSummary.tone === 'warn'
                      ? 'warn'
                      : 'info'
                }`}
              >
                {rcSignalSummary.tone}
              </span>
            }
          />
          <StatGrid className="rc-kpi-grid" items={rcSignalSummary.metrics} />
          <p className="section-note">{rcSignalSummary.detail}</p>
        </article>

        <article className="panel rc-bus-panel">
          <PanelHeader label="Bus Health" title="Main and Aux Output Diagnostics" />
          <div className="rc-bus-diagnostics">
            {busDiagnostics.map((diagnostic) => (
              <div key={diagnostic.bus} className="rc-bus-card">
                <div className="rc-bus-card-head">
                  <strong>{diagnostic.label}</strong>
                  <span className={`status-text ${diagnostic.tone === 'warn' ? 'changed' : 'default'}`}>
                    {diagnostic.tone}
                  </span>
                </div>
                <div className="rc-bus-card-metrics">
                  <span>Active {diagnostic.activeCount}</span>
                  <span>Limited {diagnostic.limitedCount}</span>
                  <span>Standby {diagnostic.standbyCount}</span>
                  <span>Peak {diagnostic.peakNormalized.toFixed(2)}</span>
                  <span>Avg {diagnostic.averageNormalized.toFixed(2)}</span>
                </div>
                {diagnostic.limitedOutputs.length > 0 ? (
                  <div className="rc-bus-card-tags">
                    {diagnostic.limitedOutputs.map((outputName) => (
                      <span key={outputName} className="chip chip-warn">
                        {outputName}
                      </span>
                    ))}
                  </div>
                ) : null}
                <p>{diagnostic.detail}</p>
              </div>
            ))}
          </div>
        </article>
      </section>

      <section className="rc-layout">
        <article className="panel">
          <PanelHeader label="RC Channels" title="Pilot and Mode Inputs" />
          <div className="channel-stack">
            {state.rcActuator.rcChannels.map((channel) => (
              <div key={channel.name} className="channel-card">
                <div className="channel-head">
                  <div>
                    <strong>{channel.name}</strong>
                    <span>{channel.source}</span>
                  </div>
                  <code>{channel.value}</code>
                </div>
                <div className="channel-bar">
                  <div
                    className="channel-fill"
                    style={{ width: `${Math.max(8, (channel.normalized + 1) * 50)}%` }}
                  />
                </div>
                <div className="channel-meta">
                  <span>Norm {channel.normalized.toFixed(2)}</span>
                  <span>Trim {channel.trim}</span>
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="panel">
          <PanelHeader label="Actuator Outputs" title="Main and Aux Buses" />
          <div className="channel-stack">
            {state.rcActuator.actuatorOutputs.map((output) => (
              <div key={output.name} className="channel-card">
                <div className="channel-head">
                  <div>
                    <strong>{output.name}</strong>
                    <span>
                      {output.bus} / {output.functionLabel}
                    </span>
                  </div>
                  <code>{output.value}</code>
                </div>
                <div className="channel-bar output-bar">
                  <div
                    className={`channel-fill output-fill output-${output.status}`}
                    style={{ width: `${Math.max(8, output.normalized * 100)}%` }}
                  />
                </div>
                <div className="channel-meta">
                  <span>Norm {output.normalized.toFixed(2)}</span>
                  <span
                    className={`status-text ${
                      output.status === 'standby' ? 'default' : 'changed'
                    }`}
                  >
                    {output.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </article>
      </section>

      <section className="rc-virtual-rc-section">
        <article className="panel">
          <PanelHeader
            label="Virtual RC"
            title="Capability-Gated Manual Control"
            aside={
              <span className={`chip ${rcActuatorGate.virtualRc.allowed ? 'chip-good' : 'chip-warn'}`}>
                {rcActuatorGate.virtualRc.allowed ? 'available' : 'monitor only'}
              </span>
            }
          />
          <VirtualRcPanel
            virtualControl={state.rcActuator.virtualControl}
            disabled={!rcActuatorGate.virtualRc.allowed}
            disabledReason={rcActuatorGate.virtualRc.reason}
            arbitration={rcActuatorGate.arbitration}
            onAxisChange={manualControl.updateAxis}
            onEnableChange={manualControl.setEnabled}
            onCenter={manualControl.centerAxes}
          />
        </article>
      </section>
    </>
  )
}
