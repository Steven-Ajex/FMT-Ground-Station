import { useEffect, useMemo, useRef, useState } from 'react'

import { AircraftMarker } from '../components/AircraftMarker'
import { MissionGeoMap } from '../components/MissionGeoMap'
import type { GroundStationState } from '../types/ground-station'
import {
  buildOverviewCompassTicks,
  buildOverviewFlightIndicatorModel,
  buildOverviewFlightOverlayStats,
  buildOverviewStatusChips,
  shortestAngleDelta,
} from '../view-models/overview'

interface OverviewPageProps {
  state: GroundStationState
}

interface OverviewDisplayFlightState {
  headingDeg: number
  yawDeg: number
  pitchDeg: number
  rollDeg: number
}

function buildOverviewDisplayFlightState(state: GroundStationState): OverviewDisplayFlightState {
  return {
    headingDeg: state.flight.headingDeg,
    yawDeg: state.flight.yawDeg,
    pitchDeg: state.flight.pitchDeg,
    rollDeg: state.flight.rollDeg,
  }
}

function settleDisplayFlightState(
  current: OverviewDisplayFlightState,
  target: OverviewDisplayFlightState,
  blend: number,
): OverviewDisplayFlightState {
  return {
    headingDeg: current.headingDeg + shortestAngleDelta(current.headingDeg, target.headingDeg) * blend,
    yawDeg: current.yawDeg + shortestAngleDelta(current.yawDeg, target.yawDeg) * blend,
    pitchDeg: current.pitchDeg + (target.pitchDeg - current.pitchDeg) * blend,
    rollDeg: current.rollDeg + (target.rollDeg - current.rollDeg) * blend,
  }
}

function hasSettledDisplayFlightState(
  current: OverviewDisplayFlightState,
  target: OverviewDisplayFlightState,
) {
  return (
    Math.abs(shortestAngleDelta(current.headingDeg, target.headingDeg)) < 0.12 &&
    Math.abs(shortestAngleDelta(current.yawDeg, target.yawDeg)) < 0.12 &&
    Math.abs(current.pitchDeg - target.pitchDeg) < 0.08 &&
    Math.abs(current.rollDeg - target.rollDeg) < 0.08
  )
}

export function OverviewPage({ state }: OverviewPageProps) {
  const rawDisplayFlight = useMemo(() => buildOverviewDisplayFlightState(state), [state])
  const [displayFlight, setDisplayFlight] = useState<OverviewDisplayFlightState>(rawDisplayFlight)
  const displayFlightRef = useRef(displayFlight)

  useEffect(() => {
    displayFlightRef.current = displayFlight
  }, [displayFlight])

  useEffect(() => {
    if (state.link.vehicleDiscoveryState !== 'discovered') {
      displayFlightRef.current = rawDisplayFlight
      setDisplayFlight(rawDisplayFlight)
      return
    }

    let frameId = 0
    let lastTimestamp = 0

    const step = (timestamp: number) => {
      const deltaMs = lastTimestamp === 0 ? 16.67 : timestamp - lastTimestamp
      lastTimestamp = timestamp
      const blend = 1 - Math.pow(0.78, deltaMs / 16.67)
      const next = settleDisplayFlightState(displayFlightRef.current, rawDisplayFlight, blend)

      if (hasSettledDisplayFlightState(next, rawDisplayFlight)) {
        displayFlightRef.current = rawDisplayFlight
        setDisplayFlight(rawDisplayFlight)
        return
      }

      displayFlightRef.current = next
      setDisplayFlight(next)
      frameId = window.requestAnimationFrame(step)
    }

    frameId = window.requestAnimationFrame(step)
    return () => {
      window.cancelAnimationFrame(frameId)
    }
  }, [rawDisplayFlight, state.link.vehicleDiscoveryState])

  const flightIndicator = useMemo(
    () => buildOverviewFlightIndicatorModel(state, displayFlight),
    [displayFlight, state],
  )
  const flightOverlayStats = useMemo(
    () =>
      buildOverviewFlightOverlayStats(state).map((item) =>
        item.label === 'HDG' ? { ...item, value: flightIndicator.headingLabel } : item,
      ),
    [flightIndicator.headingLabel, state],
  )
  const compassTicks = useMemo(() => buildOverviewCompassTicks(), [])
  const statusChips = buildOverviewStatusChips(state)

  return (
    <section className="overview-map-layout overview-map-layout-immersive">
      <div className="overview-map-surface overview-map-surface-immersive">
        <div className="overview-flight-overlay">
          <div className="overview-attitude-panel">
            <div className="overview-attitude-status-row">
              {statusChips.map((chip) => (
                <span key={chip.label} className={`${chip.className} overview-attitude-chip`}>
                  {chip.label}
                </span>
              ))}
            </div>

            <div className="overview-attitude-hud">
              <div className="overview-attitude-heading-badge">
                <AircraftMarker
                  className="overview-attitude-heading-aircraft"
                  headingDeg={flightIndicator.aircraftRotationDeg}
                  tone="info"
                  size={22}
                  title={`Aircraft heading ${flightIndicator.headingLabel}`}
                />
                <span>{`${flightIndicator.headingLabel} ${flightIndicator.headingCardinal}`}</span>
              </div>

              <div className="overview-attitude-compass-band">
                <div className="overview-attitude-compass-edge overview-attitude-compass-edge-left" />
                <div className="overview-attitude-compass-edge overview-attitude-compass-edge-right" />
                <div
                  className="overview-attitude-compass-track"
                  style={{ transform: `translateX(calc(50% - ${flightIndicator.headingRotationDeg}px))` }}
                >
                  {compassTicks.map((tick) => (
                    <div
                      key={tick.key}
                      className={`overview-attitude-compass-tick overview-attitude-compass-tick-${tick.kind}`}
                      style={{ left: `${tick.positionPx}px` }}
                    >
                      {tick.kind !== 'minor' ? <span>{tick.label}</span> : null}
                    </div>
                  ))}
                </div>
                <div className="overview-attitude-compass-window">
                  <strong>{flightIndicator.headingLabel}</strong>
                  <span>{flightIndicator.headingCardinal}</span>
                </div>
                <div className="overview-attitude-compass-marker" />
              </div>

              <div className="overview-attitude-sphere-shell">
                <div className="overview-attitude-sphere" style={{ transform: flightIndicator.horizonTransform }}>
                  <div className="overview-attitude-sky" />
                  <div className="overview-attitude-horizon-line" />
                  <div className="overview-attitude-ground" />
                  <div className="overview-attitude-pitch-ladder">
                    {[-20, -10, 0, 10, 20].map((pitch) => (
                      <div
                        key={pitch}
                        className={`overview-attitude-pitch-mark ${pitch === 0 ? 'zero' : ''}`}
                        style={{ top: `${50 + pitch * 2.2}%` }}
                      >
                        {pitch !== 0 ? <span>{Math.abs(pitch)}</span> : null}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="overview-attitude-aircraft-reference">
                  <div className="overview-attitude-center-dot" />
                  <div className="overview-attitude-wing overview-attitude-wing-left" />
                  <div className="overview-attitude-wing overview-attitude-wing-right" />
                  <div className="overview-attitude-nose" />
                </div>
                <div className="overview-attitude-roll-arc" />
              </div>
            </div>

            <div className="overview-attitude-readouts">
              <article className="overview-attitude-readout">
                <span>Heading</span>
                <strong>{flightIndicator.headingLabel}</strong>
                <em>{flightIndicator.headingCardinal}</em>
              </article>
              <article className="overview-attitude-readout">
                <span>Yaw</span>
                <strong>{flightIndicator.yawLabel}</strong>
                <em>{flightIndicator.rollAngleLabel}</em>
              </article>
              <article className={`overview-attitude-readout overview-attitude-readout-${flightIndicator.climbTrend}`}>
                <span>V/S Trend</span>
                <strong>{flightIndicator.verticalSpeedLabel}</strong>
                <em>{flightIndicator.groundSpeedLabel}</em>
              </article>
            </div>
          </div>

          <div className="overview-flight-sidebar">
            {flightOverlayStats.map((item) => (
              <article
                key={item.label}
                className={`overview-flight-card overview-flight-card-${item.tone}`}
              >
                <span>{item.label}</span>
                <strong>{item.value}</strong>
              </article>
            ))}
          </div>
        </div>

        <MissionGeoMap
          state={state}
          selectedWaypointId={state.mission.currentWaypointId}
          selectableWaypoints={false}
          compact
          defaultFollowVehicle
          showStatusBar={false}
          showControls={false}
          showSourceBadge={false}
          showNavigationControl={false}
        />
      </div>
    </section>
  )
}
