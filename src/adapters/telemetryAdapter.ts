import type { GroundStationState } from '../types/ground-station'

export type GroundStationStateUpdater = (
  state: GroundStationState,
) => GroundStationState

export interface GroundStationTelemetrySink {
  pushUpdate: (updater: GroundStationStateUpdater) => void
}

export interface GroundStationTelemetryAdapter {
  id: string
  start: (sink: GroundStationTelemetrySink) => void
  stop: () => void
}
