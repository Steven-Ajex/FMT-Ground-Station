import type { GroundStationState, SettingEntry, SettingsSnapshot } from '../types/ground-station'

// Stable across the Mars Ground Station rename so existing settings remain available.
const STORAGE_KEY = 'fmt-ground-station.session-preferences'

interface SessionPreferences {
  activeProfile?: string
  themeMode?: string
  loggingPolicy?: string
  primaryLink?: string
  shellBridge?: string
  autoReconnect?: string
  reconnectDelay?: string
  reconnectAttempts?: string
  cuavWlinkEndpoint?: string
  telemetryRadioPort?: string
  telemetryRadioBaud?: string
  usbFcPort?: string
  usbFcBaud?: string
  tcpRelayEndpoint?: string
  mapSource?: string
  mapStyleUrl?: string
  offlineTileUrl?: string
}

function hasLocalStorage() {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
}

function updateEntry(entries: SettingEntry[], name: string, value: string) {
  return entries.map((entry) => (entry.name === name ? { ...entry, value } : entry))
}

export function loadSessionPreferences(): SessionPreferences | null {
  if (!hasLocalStorage()) {
    return null
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return null
    }

    const parsed = JSON.parse(raw) as SessionPreferences
    return parsed
  } catch {
    return null
  }
}

export function applySessionPreferences(settings: SettingsSnapshot): SettingsSnapshot {
  const preferences = loadSessionPreferences()

  if (!preferences) {
    return settings
  }

  let entries = settings.entries

  if (preferences.primaryLink) {
    entries = updateEntry(entries, 'Primary Link', preferences.primaryLink)
  }

  if (preferences.shellBridge) {
    entries = updateEntry(entries, 'Shell Bridge', preferences.shellBridge)
  }

  if (preferences.autoReconnect) {
    entries = updateEntry(entries, 'Auto Reconnect', preferences.autoReconnect)
  }

  if (preferences.reconnectDelay) {
    entries = updateEntry(entries, 'Reconnect Delay', preferences.reconnectDelay)
  }

  if (preferences.reconnectAttempts) {
    entries = updateEntry(entries, 'Reconnect Attempts', preferences.reconnectAttempts)
  }

  if (preferences.cuavWlinkEndpoint) {
    entries = updateEntry(entries, 'CUAV WLink Endpoint', preferences.cuavWlinkEndpoint)
  }

  if (preferences.telemetryRadioPort) {
    entries = updateEntry(entries, 'Telemetry Radio Port', preferences.telemetryRadioPort)
  }

  if (preferences.telemetryRadioBaud) {
    entries = updateEntry(entries, 'Telemetry Radio Baud', preferences.telemetryRadioBaud)
  }

  if (preferences.usbFcPort) {
    entries = updateEntry(entries, 'USB FC Port', preferences.usbFcPort)
  }

  if (preferences.usbFcBaud) {
    entries = updateEntry(entries, 'USB FC Baud', preferences.usbFcBaud)
  }

  if (preferences.tcpRelayEndpoint) {
    entries = updateEntry(entries, 'TCP Relay Endpoint', preferences.tcpRelayEndpoint)
  }

  if (preferences.mapSource) {
    // Safety: previous builds may have persisted `Offline Tiles` while the
    // offline tile URL still points at the unreachable default
    // (`http://127.0.0.1:8080/...`). Coerce back to `Online Streets` so the
    // landing map is not permanently blank for operators who never changed
    // the Map Source setting but who did trigger a persist cycle.
    const persistedOfflineUrl = preferences.offlineTileUrl?.trim() ?? ''
    const isDefaultOfflineUrl =
      persistedOfflineUrl.length === 0
      || persistedOfflineUrl.startsWith('http://127.0.0.1:8080/')
      || persistedOfflineUrl.startsWith('http://localhost:8080/')
    const nextMapSource =
      preferences.mapSource === 'Offline Tiles' && isDefaultOfflineUrl
        ? 'Online Streets'
        : preferences.mapSource
    entries = updateEntry(entries, 'Map Source', nextMapSource)
  }

  if (preferences.mapStyleUrl) {
    entries = updateEntry(entries, 'Map Style URL', preferences.mapStyleUrl)
  }

  if (preferences.offlineTileUrl) {
    entries = updateEntry(entries, 'Offline Tile URL', preferences.offlineTileUrl)
  }

  return {
    ...settings,
    activeProfile: preferences.activeProfile ?? settings.activeProfile,
    themeMode: preferences.themeMode ?? settings.themeMode,
    loggingPolicy: preferences.loggingPolicy ?? settings.loggingPolicy,
    entries,
  }
}

export function persistSessionPreferences(state: GroundStationState) {
  if (!hasLocalStorage()) {
    return
  }

  const getEntryValue = (name: string) =>
    state.settings.entries.find((entry) => entry.name === name)?.value

  const payload: SessionPreferences = {
    activeProfile: state.settings.activeProfile,
    themeMode: state.settings.themeMode,
    loggingPolicy: state.settings.loggingPolicy,
    primaryLink: getEntryValue('Primary Link'),
    shellBridge: getEntryValue('Shell Bridge'),
    autoReconnect: getEntryValue('Auto Reconnect'),
    reconnectDelay: getEntryValue('Reconnect Delay'),
    reconnectAttempts: getEntryValue('Reconnect Attempts'),
    cuavWlinkEndpoint: getEntryValue('CUAV WLink Endpoint'),
    telemetryRadioPort: getEntryValue('Telemetry Radio Port'),
    telemetryRadioBaud: getEntryValue('Telemetry Radio Baud'),
    usbFcPort: getEntryValue('USB FC Port'),
    usbFcBaud: getEntryValue('USB FC Baud'),
    tcpRelayEndpoint: getEntryValue('TCP Relay Endpoint'),
    mapSource: getEntryValue('Map Source'),
    mapStyleUrl: getEntryValue('Map Style URL'),
    offlineTileUrl: getEntryValue('Offline Tile URL'),
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // Ignore persistence failures in restricted runtimes.
  }
}
