import { mockTelemetryAdapter } from '../adapters/mockTelemetryAdapter'
import { startTelemetrySession, stopTelemetrySession } from './telemetryRuntime'

export function startMockTelemetry() {
  startTelemetrySession(mockTelemetryAdapter)
}

export function stopMockTelemetry() {
  stopTelemetrySession(mockTelemetryAdapter)
}
