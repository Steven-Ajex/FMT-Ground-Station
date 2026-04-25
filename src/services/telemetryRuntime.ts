import { mockTelemetryAdapter } from '../adapters/mockTelemetryAdapter'
import type { GroundStationTelemetryAdapter } from '../adapters/telemetryAdapter'
import { groundStationStore } from '../stores/groundStationStore'

let activeAdapter: GroundStationTelemetryAdapter = mockTelemetryAdapter

const runtimeSink = {
  pushUpdate: groundStationStore.setState,
}

export function getTelemetryAdapter() {
  return activeAdapter
}

export function setTelemetryAdapter(adapter: GroundStationTelemetryAdapter) {
  if (activeAdapter === adapter) {
    return
  }

  activeAdapter.stop()
  activeAdapter = adapter
}

export function startTelemetrySession(adapter: GroundStationTelemetryAdapter = activeAdapter) {
  adapter.start(runtimeSink)
}

export function stopTelemetrySession(adapter: GroundStationTelemetryAdapter = activeAdapter) {
  adapter.stop()
}
