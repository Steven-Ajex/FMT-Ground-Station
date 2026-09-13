import { useEffect, useRef, useState } from 'react'
import {
  VtolFlightControls,
  type VtolControlActions,
} from '../components/vehicle/VtolFlightControls'
import { FlightNavigationHud } from '../components/FlightNavigationHud'
import { buildVtolFlightModel } from '../view-models/vtolFlight'
import '../styles/aircraft-controls.css'
import { WorkspaceIcon } from '../components/WorkspaceIcon'
import { DetailDisclosure } from '../components/DetailDisclosure'
import { ActivityFeed } from '../components/ActivityFeed'
import { buildOperatorTelemetry } from '../view-models/operatorWorkspace'
import { buildOverviewTimeline } from '../view-models/overview'
import { MissionGeoMap } from '../components/MissionGeoMap'
import type { GroundStationState } from '../types/ground-station'

interface OverviewPageProps extends VtolControlActions {
  state: GroundStationState
  onOpenSettings: () => void
  onOpenMission: () => void
  onOpenDiagnostics: () => void
}

export function OverviewPage({
  state,
  onOpenSettings,
  onOpenDiagnostics,
  onVtolAction,
  onVtolOverrideToggle,
}: OverviewPageProps) {
  const [showRoute, setShowRoute] = useState(false)
  const [fitRouteRequest, setFitRouteRequest] = useState(0)
  const [panel, setPanel] = useState<'telemetry' | 'vtol' | null>(null)
  const telemetryToggle = useRef<HTMLButtonElement>(null)
  const vtolToggle = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const closePanel = () => {
    setPanel(null)
    ;(panel === 'vtol' ? vtolToggle : telemetryToggle).current?.focus()
  }
  useEffect(() => {
    if (!panel) return
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPanel(null)
        ;(panel === 'vtol' ? vtolToggle : telemetryToggle).current?.focus()
      }
    }
    const dismiss = (event: PointerEvent) => {
      const target = event.target as Node
      if (
        !panelRef.current?.contains(target) &&
        !telemetryToggle.current?.contains(target) &&
        !vtolToggle.current?.contains(target)
      )
        setPanel(null)
    }
    document.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', dismiss)
    return () => {
      document.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', dismiss)
    }
  }, [panel])
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const telemetry = buildOperatorTelemetry(state, now)
  const vtol = buildVtolFlightModel(state, now)
  const activePanel = panel === 'vtol' && !vtol.visible ? null : panel
  const latestWarning = state.timeline.find((event) => event.level === 'warn')
  return (
    <section className={`map-home ${activePanel ? 'has-open-panel' : ''}`} aria-label="Flight deck">
      <h1 className="visually-hidden">Flight deck</h1>
      <MissionGeoMap
        state={state}
        vehiclePositionAvailable={telemetry.positionAvailable}
        selectedWaypointId={state.mission.currentWaypointId}
        selectableWaypoints={false}
        compact
        defaultFollowVehicle
        fitRequest={fitRouteRequest}
        showMissionOverlay={showRoute}
        showStatusBar={false}
        showControls
        showSourceBadge={false}
        showNavigationControl
      />
      <FlightNavigationHud navigation={telemetry.navigation} />
      <div className="map-home-overlays">
        <div className="map-home-dock" aria-label="Map information">
          <button
            ref={telemetryToggle}
            className={`map-dock-button ${panel === 'telemetry' ? 'is-selected' : ''}`}
            aria-expanded={panel === 'telemetry'}
            aria-controls="flight-data-popover"
            onClick={() =>
              setPanel((value) => (value === 'telemetry' ? null : 'telemetry'))
            }
          >
            <WorkspaceIcon name="activity" size={18} />
            <span>Flight data</span>
            {latestWarning && (
              <i
                className="map-event-dot"
                aria-label="Session warning available"
              />
            )}
          </button>
          <button
            className={`map-dock-button ${showRoute ? 'is-selected' : ''}`}
            aria-label="Show mission route"
            aria-pressed={showRoute}
            onClick={() => {
              setShowRoute(!showRoute)
              if (!showRoute) setFitRouteRequest((value) => value + 1)
            }}
          >
            <WorkspaceIcon name="route" size={18} />
            <span>Route</span>
          </button>
          {vtol.visible && (
            <button
              ref={vtolToggle}
              className={`map-dock-button ${panel === 'vtol' ? 'is-selected' : ''}`}
              aria-expanded={panel === 'vtol'}
              aria-controls="vtol-flight-controls"
              onClick={() =>
                setPanel((value) => (value === 'vtol' ? null : 'vtol'))
              }
            >
              <WorkspaceIcon name="vtol" size={18} />
              <span>VTOL</span>
            </button>
          )}
        </div>
        {activePanel && (
          <div ref={panelRef} className="map-home-popover-anchor">
            {panel === 'vtol' && vtol.visible && (
              <VtolFlightControls
                state={state}
                model={vtol}
                onVtolAction={onVtolAction}
                onVtolOverrideToggle={onVtolOverrideToggle}
                onClose={closePanel}
                onOpenDiagnostics={onOpenDiagnostics}
              />
            )}
            {panel === 'telemetry' && (
              <section
                className="flight-data-popover"
                id="flight-data-popover"
                aria-label="Flight data and session events"
              >
                <header>
                  <div>
                    <h2>Flight data</h2>
                    <span>
                      {telemetry.live
                        ? 'Live aircraft telemetry'
                        : 'Waiting for a vehicle'}
                    </span>
                  </div>
                  <button
                    className="workspace-icon-button"
                    aria-label="Close flight data"
                    onClick={closePanel}
                  >
                    <WorkspaceIcon name="close" size={18} />
                  </button>
                </header>
                {!telemetry.live && (
                  <p className="flight-data-empty">
                    Connect an aircraft to see live readings.{' '}
                    <button
                      className="workspace-text-button"
                      onClick={onOpenSettings}
                    >
                      Connection settings ↗
                    </button>
                  </p>
                )}
                <div
                  className="flight-data-metrics"
                  aria-label="Essential telemetry"
                >
                  {telemetry.metrics.map((metric) => (
                    <div
                      key={metric.label}
                      className={metric.tone === 'warn' ? 'metric-warn' : ''}
                    >
                      <span>{metric.label}</span>
                      <strong>
                        {metric.value}
                        <small>{metric.unit}</small>
                      </strong>
                    </div>
                  ))}
                </div>
                <p className="inspector-source-note">
                  Unreported or stale readings appear as a dash.
                </p>
                {telemetry.details.map((group) => (
                  <DetailDisclosure key={group.title} title={group.title}>
                    <dl className="inspector-readings">
                      {group.items.map((item) => (
                        <div key={item.label}>
                          <dt>{item.label}</dt>
                          <dd>{item.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </DetailDisclosure>
                ))}
                <DetailDisclosure
                  title={`Session events · ${state.timeline.length}`}
                  open={Boolean(latestWarning)}
                >
                  <ActivityFeed items={buildOverviewTimeline(state)} />
                </DetailDisclosure>
                <button
                  className="workspace-text-button"
                  onClick={onOpenDiagnostics}
                >
                  Diagnostics & sources ↗
                </button>
              </section>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
