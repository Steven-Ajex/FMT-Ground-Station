import { useEffect, useState } from 'react'

import type { GroundStationState } from '../types/ground-station'
import { NotesStack } from '../components/NotesStack'
import { PanelHeader } from '../components/PanelHeader'
import { StatGrid } from '../components/StatGrid'
import { buildMapSourceSummary, buildTelemetryRecoverySummary, type MapSourceMode } from '../view-models/settings'

interface SettingsPageProps {
  state: GroundStationState
  primaryLink: string
  onActivateLink: (linkLabel: string) => void
  onUpdateSetting: (name: string, value: string) => void
  onConnect: () => void
  onDisconnect: () => void
}

export function SettingsPage({
  state,
  primaryLink,
  onActivateLink,
  onUpdateSetting,
  onConnect,
  onDisconnect,
}: SettingsPageProps) {
  const recoverySummary = buildTelemetryRecoverySummary(state)
  const mapSourceSummary = buildMapSourceSummary(state)
  const cuavWlinkEndpoint =
    state.settings.entries.find((entry) => entry.name === 'CUAV WLink Endpoint')?.value ??
    '0.0.0.0:14550'
  const telemetryRadioPort =
    state.settings.entries.find((entry) => entry.name === 'Telemetry Radio Port')?.value ??
    '/dev/tty.usbserial-telemetry'
  const telemetryRadioBaud =
    state.settings.entries.find((entry) => entry.name === 'Telemetry Radio Baud')?.value ?? '57600'
  const usbFcPort =
    state.settings.entries.find((entry) => entry.name === 'USB FC Port')?.value ??
    '/dev/tty.usbmodemfmt'
  const usbFcBaud =
    state.settings.entries.find((entry) => entry.name === 'USB FC Baud')?.value ?? '921600'
  const tcpRelayEndpoint =
    state.settings.entries.find((entry) => entry.name === 'TCP Relay Endpoint')?.value ??
    '127.0.0.1:5760'
  const [mapStyleDraft, setMapStyleDraft] = useState(mapSourceSummary.styleUrl)
  const [offlineTileDraft, setOfflineTileDraft] = useState(mapSourceSummary.offlineTileUrl)
  const [cuavEndpointDraft, setCuavEndpointDraft] = useState(cuavWlinkEndpoint)
  const [radioPortDraft, setRadioPortDraft] = useState(telemetryRadioPort)
  const [radioBaudDraft, setRadioBaudDraft] = useState(telemetryRadioBaud)
  const [usbPortDraft, setUsbPortDraft] = useState(usbFcPort)
  const [usbBaudDraft, setUsbBaudDraft] = useState(usbFcBaud)
  const [tcpEndpointDraft, setTcpEndpointDraft] = useState(tcpRelayEndpoint)

  useEffect(() => {
    setMapStyleDraft(mapSourceSummary.styleUrl)
  }, [mapSourceSummary.styleUrl])

  useEffect(() => {
    setOfflineTileDraft(mapSourceSummary.offlineTileUrl)
  }, [mapSourceSummary.offlineTileUrl])

  useEffect(() => {
    setCuavEndpointDraft(cuavWlinkEndpoint)
  }, [cuavWlinkEndpoint])

  useEffect(() => {
    setRadioPortDraft(telemetryRadioPort)
  }, [telemetryRadioPort])

  useEffect(() => {
    setRadioBaudDraft(telemetryRadioBaud)
  }, [telemetryRadioBaud])

  useEffect(() => {
    setUsbPortDraft(usbFcPort)
  }, [usbFcPort])

  useEffect(() => {
    setUsbBaudDraft(usbFcBaud)
  }, [usbFcBaud])

  useEffect(() => {
    setTcpEndpointDraft(tcpRelayEndpoint)
  }, [tcpRelayEndpoint])

  const cycleTheme = () => {
    const modes = ['Dark Avionics', 'Light Deck', 'Night Ops']
    const currentIndex = modes.indexOf(state.settings.themeMode)
    const nextMode = modes[(currentIndex + 1) % modes.length] ?? modes[0]
    onUpdateSetting('Theme', nextMode)
  }

  const cycleLogPolicy = () => {
    const policies = ['Auto log on arm', 'Manual only', 'Always on while linked']
    const currentIndex = policies.indexOf(state.settings.loggingPolicy)
    const nextPolicy = policies[(currentIndex + 1) % policies.length] ?? policies[0]
    onUpdateSetting('Log Policy', nextPolicy)
  }

  const cycleSessionProfile = () => {
    const profiles = ['sieon-s1-gcs', 'sieon-s1-flight-test', 'fmt-lab-debug']
    const currentIndex = profiles.indexOf(state.settings.activeProfile)
    const nextProfile = profiles[(currentIndex + 1) % profiles.length] ?? profiles[0]
    onUpdateSetting('Session Profile', nextProfile)
  }

  const cycleShellBridge = () => {
    const shellCandidates =
      state.settings.links.filter((link) => link !== primaryLink) || state.settings.links
    const currentBridge =
      state.settings.entries.find((entry) => entry.name === 'Shell Bridge')?.value ??
      shellCandidates[0] ??
      'USB Flight Controller'
    const currentIndex = shellCandidates.indexOf(currentBridge)
    const nextBridge =
      shellCandidates[(currentIndex + 1) % shellCandidates.length] ??
      shellCandidates[0] ??
      currentBridge
    onUpdateSetting('Shell Bridge', nextBridge)
  }

  const cycleMapSource = () => {
    const modes: MapSourceMode[] = ['Online Streets', 'Custom Style', 'Offline Tiles']
    const currentIndex = modes.indexOf(mapSourceSummary.sourceMode)
    const nextMode = modes[(currentIndex + 1) % modes.length] ?? 'Online Streets'
    onUpdateSetting('Map Source', nextMode)
  }

  return (
    <>
      <section className="settings-header-grid">
        <article className="panel">
          <PanelHeader
            label="Workspace Profile"
            title={state.settings.activeProfile}
            aside={<span className="chip chip-info">{state.settings.themeMode}</span>}
          />
          <div className="settings-kpi-grid">
            <div className="settings-kpi">
              <span>Theme</span>
              <strong>{state.settings.themeMode}</strong>
            </div>
            <div className="settings-kpi">
              <span>Logging</span>
              <strong>{state.settings.loggingPolicy}</strong>
            </div>
            <div className="settings-kpi">
              <span>Links</span>
              <strong>{state.settings.links.length}</strong>
            </div>
            <div className="settings-kpi">
              <span>Session</span>
              <strong>{state.link.sessionState}</strong>
            </div>
          </div>
          <div className="settings-profile-actions">
            <button type="button" className="settings-link-button" onClick={cycleTheme}>
              Cycle Theme
            </button>
            <button type="button" className="settings-link-button" onClick={cycleLogPolicy}>
              Cycle Log Policy
            </button>
            <button type="button" className="settings-link-button" onClick={cycleSessionProfile}>
              Cycle Profile
            </button>
            <button type="button" className="settings-link-button" onClick={cycleShellBridge}>
              Cycle Shell Bridge
            </button>
          </div>
        </article>

        <article className="panel">
          <PanelHeader
            label="Transport Recovery"
            title={recoverySummary.label}
            aside={
              <span
                className={`chip ${
                  recoverySummary.tone === 'good'
                    ? 'chip-good'
                    : recoverySummary.tone === 'warn'
                      ? 'chip-warn'
                      : 'chip-info'
                }`}
              >
                {state.link.sessionState}
              </span>
            }
          />
          <p className="section-note settings-status-note">{recoverySummary.detail}</p>
          <StatGrid className="settings-kpi-grid settings-recovery-grid" items={recoverySummary.metrics} />
          <NotesStack notes={recoverySummary.notes} />
        </article>
      </section>

      <section className="settings-layout">
        <article className="panel">
          <PanelHeader label="Configured Links" title="Session Connectivity" />
          <div className="settings-link-stack">
            {state.settings.links.map((link) => {
              const isActive = link === primaryLink

              return (
                <div key={link} className="settings-link-item">
                  <div>
                    <strong>{link}</strong>
                    <p>
                      {isActive
                        ? `Active telemetry source. Session ${state.link.sessionState}, reconnect attempt ${state.link.reconnectAttempt}.`
                        : 'Available in the current operator profile.'}
                    </p>
                  </div>
                  <div className="settings-link-actions">
                    {isActive ? (
                      <>
                        <span className="chip chip-good">Active</span>
                        <button
                          type="button"
                          className="settings-link-button"
                          onClick={
                            state.link.sessionState === 'connected' ||
                            state.link.sessionState === 'connecting'
                              ? onDisconnect
                              : onConnect
                          }
                        >
                          {state.link.sessionState === 'connected' ||
                          state.link.sessionState === 'connecting'
                            ? 'Disconnect'
                            : 'Connect'}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="settings-link-button"
                        onClick={() => onActivateLink(link)}
                      >
                        Activate
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </article>

        <article className="panel">
          <PanelHeader label="Entries" title="Operator Defaults" />
          <div className="settings-entry-stack">
            {state.settings.entries.map((entry) => (
              <div key={entry.name} className="settings-entry-item">
                <div>
                  <strong>{entry.name}</strong>
                  <p>{entry.detail}</p>
                </div>
                <div className="settings-entry-meta">
                  <span>{entry.category}</span>
                  <strong>{entry.value}</strong>
                  {entry.name === 'Auto Reconnect' ? (
                    <button
                      type="button"
                      className="settings-link-button"
                      onClick={() =>
                        onUpdateSetting(
                          'Auto Reconnect',
                          entry.value === 'Enabled' ? 'Disabled' : 'Enabled',
                        )
                      }
                    >
                      {entry.value === 'Enabled' ? 'Disable' : 'Enable'}
                    </button>
                  ) : null}
                  {entry.name === 'Reconnect Delay' ? (
                    <button
                      type="button"
                      className="settings-link-button"
                      onClick={() => {
                        const nextValue =
                          entry.value === '3 s'
                            ? '5 s'
                            : entry.value === '5 s'
                              ? '10 s'
                              : '3 s'
                        onUpdateSetting('Reconnect Delay', nextValue)
                      }}
                    >
                      Cycle
                    </button>
                  ) : null}
                  {entry.name === 'Reconnect Attempts' ? (
                    <button
                      type="button"
                      className="settings-link-button"
                      onClick={() => {
                        const nextValue =
                          entry.value === '1'
                            ? '3'
                            : entry.value === '3'
                              ? '5'
                              : '1'
                        onUpdateSetting('Reconnect Attempts', nextValue)
                      }}
                    >
                      Cycle
                    </button>
                  ) : null}
                  {entry.name === 'Shell Bridge' ? (
                    <button
                      type="button"
                      className="settings-link-button"
                      onClick={cycleShellBridge}
                    >
                      Cycle
                    </button>
                  ) : null}
                  {entry.name === 'Theme' ? (
                    <button
                      type="button"
                      className="settings-link-button"
                      onClick={cycleTheme}
                    >
                      Cycle
                    </button>
                  ) : null}
                  {entry.name === 'Log Policy' ? (
                    <button
                      type="button"
                      className="settings-link-button"
                      onClick={cycleLogPolicy}
                    >
                      Cycle
                    </button>
                  ) : null}
                  {entry.name === 'Session Profile' ? (
                    <button
                      type="button"
                      className="settings-link-button"
                      onClick={cycleSessionProfile}
                    >
                      Cycle
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </article>
      </section>

      <section className="settings-layout">
        <article className="panel">
          <PanelHeader label="Transport Profiles" title="Live Link Endpoints" />
          <div className="settings-map-controls">
            <label className="settings-input-group">
              <span>CUAV WLink Endpoint</span>
              <input
                type="text"
                value={cuavEndpointDraft}
                onChange={(event) => setCuavEndpointDraft(event.target.value)}
                onBlur={() => onUpdateSetting('CUAV WLink Endpoint', cuavEndpointDraft.trim())}
                placeholder="0.0.0.0:14550"
              />
            </label>

            <label className="settings-input-group">
              <span>Telemetry Radio Port</span>
              <input
                type="text"
                value={radioPortDraft}
                onChange={(event) => setRadioPortDraft(event.target.value)}
                onBlur={() => onUpdateSetting('Telemetry Radio Port', radioPortDraft.trim())}
                placeholder="/dev/tty.usbserial-telemetry"
              />
            </label>

            <label className="settings-input-group">
              <span>Telemetry Radio Baud</span>
              <input
                type="text"
                value={radioBaudDraft}
                onChange={(event) => setRadioBaudDraft(event.target.value)}
                onBlur={() => onUpdateSetting('Telemetry Radio Baud', radioBaudDraft.trim())}
                placeholder="57600"
              />
            </label>

            <label className="settings-input-group">
              <span>USB Flight Controller Port</span>
              <input
                type="text"
                value={usbPortDraft}
                onChange={(event) => setUsbPortDraft(event.target.value)}
                onBlur={() => onUpdateSetting('USB FC Port', usbPortDraft.trim())}
                placeholder="/dev/tty.usbmodemfmt"
              />
            </label>

            <label className="settings-input-group">
              <span>USB Flight Controller Baud</span>
              <input
                type="text"
                value={usbBaudDraft}
                onChange={(event) => setUsbBaudDraft(event.target.value)}
                onBlur={() => onUpdateSetting('USB FC Baud', usbBaudDraft.trim())}
                placeholder="921600"
              />
            </label>

            <label className="settings-input-group">
              <span>QEMU / TCP Endpoint</span>
              <input
                type="text"
                value={tcpEndpointDraft}
                onChange={(event) => setTcpEndpointDraft(event.target.value)}
                onBlur={() => onUpdateSetting('TCP Relay Endpoint', tcpEndpointDraft.trim())}
                placeholder="127.0.0.1:5760"
              />
            </label>
          </div>
          <NotesStack
            notes={[
              {
                title: 'CUAV WLink WiFi',
                body: 'Use the UDP endpoint expected by the WiFi bridge module. This is the preferred bench and field laptop link when WiFi telemetry is available.',
              },
              {
                title: 'Telemetry radio',
                body: 'Point the serial port and baud rate at the external telemetry modem connected to the operator workstation.',
              },
              {
                title: 'USB direct',
                body: 'Use the flight-controller USB serial path for direct bench work, firmware bring-up, and high-bandwidth engineering sessions.',
              },
            ]}
          />
        </article>

        <article className="panel">
          <PanelHeader label="Link Coverage" title="Supported FMT Transport Paths" />
          <StatGrid
            className="settings-kpi-grid settings-recovery-grid"
            items={[
              { label: 'WiFi Link', value: 'CUAV WLink' },
              { label: 'Radio Link', value: 'Serial Telemetry' },
              { label: 'USB Direct', value: 'FC Console' },
              { label: 'Simulation', value: 'QEMU TCP' },
            ]}
          />
          <NotesStack
            notes={[
              {
                title: 'Guaranteed field paths',
                body: 'The app now treats CUAV WLink WiFi, external telemetry radio, and direct USB-to-flight-controller sessions as first-class telemetry profiles.',
              },
              {
                title: 'Write-back routing',
                body: 'Vehicle actions, mission, parameter, calibration, and console commands continue to use the active telemetry path with transport fallback when available.',
              },
              {
                title: 'Operator workflow',
                body: 'Set the primary profile, verify the endpoint or port here, then use Connect to start the chosen transport without changing code.',
              },
            ]}
          />
        </article>
      </section>

      <section className="settings-layout">
        <article className="panel">
          <PanelHeader
            label="Map Engine"
            title={mapSourceSummary.label}
            aside={<span className="chip chip-info">{mapSourceSummary.sourceMode}</span>}
          />
          <p className="section-note settings-status-note">{mapSourceSummary.detail}</p>
          <div className="settings-map-controls">
            <div className="settings-map-row">
              <div>
                <strong>Map Source</strong>
                <p>Choose built-in streets, a custom style URL, or an offline raster tile template.</p>
              </div>
              <button type="button" className="settings-link-button" onClick={cycleMapSource}>
                Cycle Source
              </button>
            </div>

            <label className="settings-input-group">
              <span>Custom Style URL</span>
              <input
                type="text"
                value={mapStyleDraft}
                onChange={(event) => setMapStyleDraft(event.target.value)}
                onBlur={() => onUpdateSetting('Map Style URL', mapStyleDraft.trim())}
                placeholder="https://example.com/style.json"
              />
            </label>

            <label className="settings-input-group">
              <span>Offline Tile URL</span>
              <input
                type="text"
                value={offlineTileDraft}
                onChange={(event) => setOfflineTileDraft(event.target.value)}
                onBlur={() => onUpdateSetting('Offline Tile URL', offlineTileDraft.trim())}
                placeholder="http://127.0.0.1:8080/tiles/{z}/{x}/{y}.png"
              />
            </label>
          </div>
          <NotesStack notes={mapSourceSummary.notes} />
        </article>
      </section>
    </>
  )
}
