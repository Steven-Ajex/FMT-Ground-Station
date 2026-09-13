import { useState } from 'react'
import type { GroundStationState } from '../types/ground-station'
import { NotesStack } from '../components/NotesStack'
import { PanelHeader } from '../components/PanelHeader'
import { StatGrid } from '../components/StatGrid'
import { DetailDisclosure } from '../components/DetailDisclosure'
import { SectionTabs } from '../components/SectionTabs'
import { WorkspaceIcon } from '../components/WorkspaceIcon'
import {
  buildMapSourceSummary,
  buildTelemetryRecoverySummary,
} from '../view-models/settings'
import { hasTauriRuntime } from '../bridges/tauriRuntime'

interface SettingsPageProps {
  state: GroundStationState
  primaryLink: string
  onActivateLink: (linkLabel: string) => void
  onUpdateSetting: (name: string, value: string) => void
  onConnect: () => void
  onDisconnect: () => void
}

type SettingEntry = GroundStationState['settings']['entries'][number]
const choices: Record<string, string[]> = {
  Theme: ['Dark Avionics', 'Light Deck', 'Night Ops'],
  'Log Policy': ['Auto log on arm', 'Manual only', 'Always on while linked'],
  'Session Profile': ['sieon-s1-gcs', 'sieon-s1-flight-test', 'fmt-lab-debug'],
  'Map Source': ['Online Streets', 'Custom Style', 'Offline Tiles'],
  'Auto Reconnect': ['Enabled', 'Disabled'],
  'Reconnect Delay': ['3 s', '5 s', '10 s'],
  'Reconnect Attempts': ['1', '3', '5'],
}

function SettingField({
  entry,
  options,
  onUpdate,
}: {
  entry: SettingEntry
  options?: string[]
  onUpdate: (name: string, value: string) => void
}) {
  const [edit, setEdit] = useState({ base: entry.value, value: entry.value })
  if (edit.base !== entry.value)
    setEdit({ base: entry.value, value: entry.value })
  const draft = edit.base === entry.value ? edit.value : entry.value
  const modified = draft.trim() !== entry.value
  const isBaud = entry.name.endsWith('Baud')
  return (
    <div className="workspace-setting-row">
      <div>
        <strong>{entry.name}</strong>
        <p>{entry.detail}</p>
      </div>
      {options ? (
        <select
          aria-label={entry.name}
          value={entry.value}
          onChange={(event) => onUpdate(entry.name, event.target.value)}
        >
          {!options.includes(entry.value) && (
            <option value={entry.value}>{entry.value}</option>
          )}
          {options.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (draft.trim()) {
              onUpdate(entry.name, draft.trim())
              event.currentTarget.querySelector('input')?.focus()
            }
          }}
        >
          <input
            aria-label={entry.name}
            type={isBaud ? 'number' : 'text'}
            min={isBaud ? 1 : undefined}
            max={isBaud ? 4000000 : undefined}
            required
            value={draft}
            onChange={(event) =>
              setEdit({ base: entry.value, value: event.target.value })
            }
          />
          <button
            className="workspace-button"
            disabled={!modified || !draft.trim()}
            type="submit"
            aria-label={`Save ${entry.name}`}
          >
            Save
          </button>
        </form>
      )}
    </div>
  )
}

export function SettingsPage({
  state,
  primaryLink,
  onActivateLink,
  onUpdateSetting,
  onConnect,
  onDisconnect,
}: SettingsPageProps) {
  const recovery = buildTelemetryRecoverySummary(state)
  const map = buildMapSourceSummary(state)
  const [search, setSearch] = useState('')
  const desktop = hasTauriRuntime()
  const field = (entry: SettingEntry) => (
    <SettingField
      key={entry.name}
      entry={entry}
      options={
        entry.name === 'Primary Link'
          ? undefined
          : entry.name === 'Shell Bridge'
            ? state.settings.links.filter(
                (link) => link !== primaryLink && !link.startsWith('Future'),
              )
            : choices[entry.name]
      }
      onUpdate={onUpdateSetting}
    />
  )
  const entries = (categories: string[]) =>
    [...state.settings.entries]
      .sort((a, b) => Number(b.name === 'Theme') - Number(a.name === 'Theme'))
      .filter(
        (entry) =>
          categories.includes(entry.category) && entry.name !== 'Primary Link',
      )
      .map(field)
  return (
    <SectionTabs
      label="Settings sections"
      tabs={[
        {
          id: 'connections',
          label: 'Connections',
          content: (
            <div className="settings-workspace-grid">
              <section className="panel settings-connections-panel">
                <PanelHeader
                  label="Telemetry"
                  title="Choose your connection"
                  aside={
                    <span
                      className={`chip ${state.link.sessionState === 'connected' ? 'chip-good' : 'chip-info'}`}
                    >
                      {state.link.sessionState}
                    </span>
                  }
                />
                {!desktop && (
                  <p className="workspace-inline-note">
                    Browser preview · Open the desktop app to connect to a
                    vehicle.
                  </p>
                )}
                <div className="workspace-link-list">
                  {state.settings.links.map((link) => {
                    const active = link === primaryLink
                    const planned = link.startsWith('Future')
                    return (
                      <div
                        className={`workspace-link-row ${active ? 'is-active' : ''}`}
                        key={link}
                      >
                        <WorkspaceIcon
                          name={
                            link.includes('USB') ? 'terminal' : 'connection'
                          }
                        />
                        <div>
                          <strong>{link}</strong>
                          <small>
                            {planned
                              ? 'Planned transport'
                              : active
                                ? 'Selected telemetry source'
                                : link.includes('QEMU')
                                  ? 'TCP · Simulation or relay'
                                  : link.includes('WiFi')
                                    ? 'UDP · Wireless telemetry'
                                    : 'Serial · Direct connection'}
                          </small>
                        </div>
                        <button
                          className={`workspace-button ${active ? 'is-selected' : ''}`}
                          disabled={active || planned}
                          onClick={() => onActivateLink(link)}
                        >
                          {active ? 'Selected' : planned ? 'Planned' : 'Select'}
                        </button>
                      </div>
                    )
                  })}
                </div>
                <div className="workspace-link-footer">
                  <span>{primaryLink}</span>
                  <button
                    className="workspace-button workspace-button-primary"
                    disabled={!desktop}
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
                </div>
                <DetailDisclosure title="Connection recovery & details">
                  <p className="workspace-inline-note">{recovery.detail}</p>
                  <StatGrid
                    className="settings-kpi-grid"
                    items={recovery.metrics}
                  />
                  <NotesStack notes={recovery.notes} />
                  {state.link.lastError && (
                    <p className="workspace-error-detail">
                      {state.link.lastError}
                    </p>
                  )}
                </DetailDisclosure>
              </section>
              <section className="panel">
                <PanelHeader label="Configuration" title="Endpoints & ports" />
                <div className="workspace-setting-list">
                  {entries(['link'])}
                </div>
                <p className="workspace-inline-note">
                  Save an endpoint before connecting. Changing the selected
                  source reconnects an active session.
                </p>
              </section>
            </div>
          ),
        },
        {
          id: 'appearance',
          label: 'Appearance & map',
          content: (
            <section className="panel">
              <PanelHeader label="Display" title="Make the workspace yours" />
              <div className="workspace-setting-list">{entries(['ui'])}</div>
              <DetailDisclosure title="Map source details">
                <p className="workspace-inline-note">{map.detail}</p>
                <NotesStack notes={map.notes} />
              </DetailDisclosure>
            </section>
          ),
        },
        {
          id: 'session',
          label: 'Session & logging',
          content: (
            <section className="panel">
              <PanelHeader label="Preferences" title="Session behavior" />
              <div className="workspace-setting-list">
                {entries(['session', 'logging'])}
              </div>
            </section>
          ),
        },
        {
          id: 'all',
          label: 'All settings',
          content: (
            <section className="panel">
              <PanelHeader
                label="Reference"
                title="Every setting, in one place"
              />
              <label className="workspace-settings-search">
                <WorkspaceIcon name="search" size={17} />
                <input
                  type="search"
                  aria-label="Search settings"
                  placeholder="Search by name, value or description…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <div className="workspace-setting-list">
                {state.settings.entries
                  .filter((entry) =>
                    `${entry.name} ${entry.value} ${entry.detail}`
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                  )
                  .map((entry) =>
                    entry.name === 'Primary Link' ? (
                      <div className="workspace-setting-row" key={entry.name}>
                        <div>
                          <strong>{entry.name}</strong>
                          <p>Choose the primary source in Connections.</p>
                        </div>
                        <strong>{entry.value}</strong>
                      </div>
                    ) : (
                      field(entry)
                    ),
                  )}
              </div>
              {!state.settings.entries.some((entry) =>
                `${entry.name} ${entry.value} ${entry.detail}`
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              ) && (
                <p className="workspace-inline-note" role="status">
                  No matching settings.
                </p>
              )}
            </section>
          ),
        },
      ]}
    />
  )
}
