import type { GroundStationState, Tone } from '../types/ground-station'

export function getSettingEntryValue(state: GroundStationState, name: string, fallback = '') {
  return state.settings.entries.find((entry) => entry.name === name)?.value ?? fallback
}

export type MapSourceMode = 'Online Streets' | 'Custom Style' | 'Offline Tiles'

export interface MapSourceSummary {
  sourceMode: MapSourceMode
  styleUrl: string
  offlineTileUrl: string
  label: string
  detail: string
  notes: Array<{
    title: string
    body: string
  }>
}

export function buildTelemetryRecoverySummary(state: GroundStationState) {
  const autoReconnect = getSettingEntryValue(state, 'Auto Reconnect', 'Disabled')
  const reconnectDelay = getSettingEntryValue(state, 'Reconnect Delay', '3 s')
  const reconnectAttempts = getSettingEntryValue(state, 'Reconnect Attempts', '3')

  const tone: Tone =
    state.link.sessionState === 'connected'
      ? 'good'
      : state.link.sessionState === 'connecting'
        ? 'info'
        : state.link.lastError
          ? 'warn'
          : 'neutral'

  const recommendation =
    state.link.sessionState === 'connected'
      ? 'Telemetry session is healthy. Keep the current transport active.'
      : state.link.sessionState === 'connecting'
        ? 'Transport is opening now. Wait for heartbeat before sending new commands.'
        : state.link.lastError
          ? 'Review the error, then reconnect or switch transport if the endpoint is unavailable.'
          : 'Session is idle. Connect the active transport to resume telemetry.'

  return {
    tone,
    label:
      state.link.sessionState === 'connected'
        ? 'Telemetry session nominal'
        : state.link.sessionState === 'connecting'
          ? 'Opening telemetry session'
          : state.link.sessionState === 'degraded'
            ? 'Telemetry session degraded'
            : 'Telemetry session idle',
    detail:
      state.link.lastError ||
      `Auto reconnect ${autoReconnect.toLowerCase()} with ${reconnectAttempts} attempts and ${reconnectDelay} delay.`,
    metrics: [
      { label: 'Session', value: state.link.sessionState },
      { label: 'Primary Link', value: state.vehicle.linkLabel },
      { label: 'Retry', value: `${state.link.reconnectAttempt}/${reconnectAttempts}` },
      { label: 'Delay', value: reconnectDelay },
    ],
    notes: [
      {
        title: 'Failure reason',
        body: state.link.lastError || 'No active transport error reported.',
      },
      {
        title: 'Recovery policy',
        body: `Auto reconnect is ${autoReconnect.toLowerCase()} and will retry after ${reconnectDelay}.`,
      },
      {
        title: 'Recommended next step',
        body: recommendation,
      },
    ],
  }
}

export function buildMapSourceSummary(state: GroundStationState): MapSourceSummary {
  const sourceMode = getSettingEntryValue(state, 'Map Source', 'Online Streets') as MapSourceMode
  const styleUrl = getSettingEntryValue(state, 'Map Style URL', 'https://demotiles.maplibre.org/style.json')
  const offlineTileUrl = getSettingEntryValue(
    state,
    'Offline Tile URL',
    'http://127.0.0.1:8080/tiles/{z}/{x}/{y}.png',
  )

  const detail =
    sourceMode === 'Offline Tiles'
      ? offlineTileUrl
        ? `Using offline raster tiles from ${offlineTileUrl}.`
        : 'Offline tile mode selected, but no local tile template is configured yet.'
      : sourceMode === 'Custom Style'
        ? styleUrl
          ? `Using custom style ${styleUrl}.`
          : 'Custom style mode selected, but no style URL is configured yet.'
        : 'Using the built-in online streets base map.'

  return {
    sourceMode,
    styleUrl,
    offlineTileUrl,
    label:
      sourceMode === 'Offline Tiles'
        ? 'Offline map mode'
        : sourceMode === 'Custom Style'
          ? 'Custom style mode'
          : 'Online streets mode',
    detail,
    notes: [
      {
        title: 'Offline support',
        body:
          'Offline tiles work through a local or LAN tile endpoint. Point the tile template at your offline map service to keep navigation available without internet.',
      },
      {
        title: 'Drag and zoom',
        body:
          'The map now uses a real map engine, so pan, zoom, and waypoint overlays follow real latitude and longitude instead of a synthetic 2D projection.',
      },
      {
        title: 'Recommended source',
        body:
          sourceMode === 'Offline Tiles'
            ? 'Keep a local tile server or offline raster endpoint running before field ops.'
            : 'Switch to Offline Tiles before field deployment if internet access is uncertain.',
      },
    ],
  }
}
