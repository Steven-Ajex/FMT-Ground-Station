import { AircraftMarker } from './AircraftMarker'
import type { MissionPlotModel } from '../view-models/mission'

interface MissionPlotProps {
  model: MissionPlotModel
  onSelectWaypoint?: (waypointId: string) => void
  interactive?: boolean
  vehicleHeadingDeg?: number
}

export function MissionPlot({
  model,
  onSelectWaypoint,
  interactive = true,
  vehicleHeadingDeg = 0,
}: MissionPlotProps) {
  return (
    <div className={`mission-plot ${interactive ? '' : 'mission-plot-readonly'}`} aria-label="Mission plan plot">
      <div className="grid-overlay" />
      <svg className="mission-plot-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
        {model.trailPath ? <path className="mission-trail-path" d={model.trailPath} /> : null}
        {model.routePath ? <path className="mission-route-path" d={model.routePath} /> : null}
        {model.guidancePath ? <path className="mission-guidance-path" d={model.guidancePath} /> : null}
        {model.targetBearingPath ? (
          <path className="mission-target-bearing-path" d={model.targetBearingPath} />
        ) : null}
        {model.headingPath ? <path className="mission-heading-path" d={model.headingPath} /> : null}
      </svg>

      {model.homeMarker ? (
        <div
          className={`mission-pin mission-pin-${model.homeMarker.tone}`}
          style={{ left: `${model.homeMarker.x}%`, top: `${model.homeMarker.y}%` }}
          title="Home position"
        >
          {model.homeMarker.label}
        </div>
      ) : null}

      <div
        className={`mission-pin mission-pin-${model.vehicleMarker.tone} mission-pin-aircraft`}
        style={{ left: `${model.vehicleMarker.x}%`, top: `${model.vehicleMarker.y}%` }}
        title={`Vehicle position, heading ${Math.round(vehicleHeadingDeg)}°`}
      >
        <AircraftMarker
          headingDeg={vehicleHeadingDeg}
          tone="info"
          size={30}
          title={`Vehicle heading ${Math.round(vehicleHeadingDeg)}°`}
        />
        <span className="mission-pin-aircraft-label">{model.vehicleMarker.label}</span>
      </div>

      {model.waypointMarkers.map((marker) => (
        <button
          key={marker.id}
          className={`mission-node mission-node-${marker.tone} ${marker.selected ? 'selected' : ''}`}
          style={{ left: `${marker.x}%`, top: `${marker.y}%` }}
          onClick={() => onSelectWaypoint?.(marker.id)}
          disabled={!interactive}
          title={`${marker.waypoint?.type ?? 'WAYPOINT'} ${marker.label}`}
        >
          {marker.label}
        </button>
      ))}
    </div>
  )
}
