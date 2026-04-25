import { useEffect, useRef, useState } from 'react'
import { OperationFeedbackBanner } from '../components/OperationFeedbackBanner'
import type { GroundStationState } from '../types/ground-station'
import { countChangedParameters, countPendingParameters } from '../view-models/appShell'
import {
  filterParameterGroups,
  isParameterReadOnly,
  resolveEffectiveStatus,
  resolveParameterDefaultValue,
  type ParameterFilterMode,
} from '../view-models/parameters'

interface ParametersPageProps {
  state: GroundStationState
  onEditParameter: (name: string, value: string) => void
  onRestoreDefault: (name: string) => void
  onApplyChanged: () => void
  onRefreshChanged: () => void
  onRequestAll: () => void
  onRestoreChangedDefaults: () => void
  onRestoreAllDefaults: () => void
}

export function ParametersPage({
  state,
  onEditParameter,
  onRestoreDefault,
  onApplyChanged,
  onRefreshChanged,
  onRequestAll,
  onRestoreChangedDefaults,
  onRestoreAllDefaults,
}: ParametersPageProps) {
  const [search, setSearch] = useState('')
  const [filterMode, setFilterMode] = useState<ParameterFilterMode>('all')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const autoSyncTriggered = useRef(false)

  const changedCount = countChangedParameters(state)
  const pendingCount = countPendingParameters(state)
  const { filteredGroups } = filterParameterGroups(state.parameterGroups, search, filterMode)
  const totalParams = filteredGroups.reduce((n, g) => n + g.records.length, 0)
  const hasAnyParameters = state.parameterGroups.some((g) => g.records.length > 0)
  const isLinkConnected = state.link.sessionState === 'connected'

  /* Auto-trigger Sync All the first time we land on this page with a live
   * link but no parameters loaded yet — saves the user from clicking "Sync
   * All" by hand on every fresh session. */
  useEffect(() => {
    if (autoSyncTriggered.current) return
    if (!isLinkConnected) return
    if (hasAnyParameters) return
    autoSyncTriggered.current = true
    onRequestAll()
  }, [isLinkConnected, hasAnyParameters, onRequestAll])

  const toggleGroup = (name: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(name)) {
        next.delete(name)
      } else {
        next.add(name)
      }
      return next
    })
  }

  return (
    <div className="param-page">
      <div className="param-toolbar">
        <div className="param-search-wrap">
          <input
            className="param-search-input"
            type="search"
            placeholder="Search by name, group, or note…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="param-filter-pills">
          {(['all', 'changed', 'pending'] as const).map((mode) => {
            const badge = mode === 'changed' ? changedCount : mode === 'pending' ? pendingCount : 0
            return (
              <button
                key={mode}
                className={`param-filter-pill ${filterMode === mode ? 'active' : ''}`}
                onClick={() => setFilterMode(mode)}
                type="button"
              >
                {mode === 'all' ? 'All' : mode === 'changed' ? 'Changed' : 'Pending'}
                {badge > 0 ? <span className="param-pill-badge">{badge}</span> : null}
              </button>
            )
          })}
        </div>

        <div className="param-toolbar-divider" />

        <span className={`param-sync-badge ${state.parameterSyncPercent < 100 ? 'syncing' : 'done'}`}>
          {state.parameterSyncPercent < 100 ? `${state.parameterSyncPercent}%` : '✓'} synced
        </span>

        <div className="param-toolbar-actions">
          <button
            className="ghost-btn"
            disabled={changedCount === 0}
            onClick={onRefreshChanged}
            type="button"
          >
            Read
          </button>
          <button
            className="ghost-btn"
            disabled={changedCount === 0}
            onClick={onApplyChanged}
            type="button"
          >
            Apply
          </button>
          <button className="ghost-btn" onClick={onRequestAll} type="button">
            Sync All
          </button>
          <button
            className="ghost-btn"
            disabled={changedCount === 0}
            onClick={onRestoreChangedDefaults}
            type="button"
          >
            Restore Changed
          </button>
          <button className="ghost-btn tone-danger" onClick={onRestoreAllDefaults} type="button">
            Restore All
          </button>
        </div>
      </div>

      {state.parameterFeedback.status !== 'idle' ? (
        <OperationFeedbackBanner feedback={state.parameterFeedback} />
      ) : null}

      <div className="param-meta-bar">
        <span className="param-meta-text">
          {filteredGroups.length} group{filteredGroups.length !== 1 ? 's' : ''} · {totalParams} parameters
        </span>
        <div className="param-expand-controls">
          <button
            className="ghost-btn param-expand-btn"
            onClick={() => setCollapsed(new Set())}
            type="button"
          >
            Expand all
          </button>
          <button
            className="ghost-btn param-expand-btn"
            onClick={() => setCollapsed(new Set(filteredGroups.map((g) => g.name)))}
            type="button"
          >
            Collapse all
          </button>
        </div>
      </div>

      <div className="param-groups">
        {filteredGroups.map((group) => {
          const isCollapsed = collapsed.has(group.name)
          /* Use the effective status (derived from value vs defaultValue) so
           * the group chip recovers from any stale stored "changed" tags. */
          const recordStatuses = group.records.map((r) => resolveEffectiveStatus(r))
          const liveSyncState = recordStatuses.includes('pending')
            ? 'pending'
            : recordStatuses.includes('changed')
              ? 'changed'
              : 'synced'
          return (
            <div key={group.name} className="param-group">
              <button
                className={`param-group-hd ${isCollapsed ? 'is-collapsed' : ''}`}
                onClick={() => toggleGroup(group.name)}
                type="button"
              >
                <span className="param-group-chevron" aria-hidden="true">
                  {isCollapsed ? '▶' : '▼'}
                </span>
                <span className="param-group-name">{group.name}</span>
                <span className="param-group-summary">{group.summary}</span>
                <span className="param-group-count">{group.records.length}</span>
                <span
                  className={`chip chip-${
                    liveSyncState === 'synced'
                      ? 'good'
                      : liveSyncState === 'pending'
                        ? 'warn'
                        : 'info'
                  }`}
                >
                  {liveSyncState}
                </span>
              </button>

              {!isCollapsed && (
                <div className="param-group-body">
                  <div className="param-record param-record-head">
                    <span>Name</span>
                    <span>Value</span>
                    <span>Default</span>
                    <span>Status</span>
                    <span />
                  </div>

                  {group.records.map((record) => {
                    const fullName = `${group.name}.${record.name}`
                    const readOnly = isParameterReadOnly(record)
                    /* Always render via the effective status so a stale stored
                     * "changed" status auto-corrects when value matches the
                     * captured firmware default. */
                    const effectiveStatus = resolveEffectiveStatus(record)
                    const isChanged = effectiveStatus === 'changed'
                    const isPending = effectiveStatus === 'pending'

                    return (
                      <div
                        key={fullName}
                        className={`param-record${readOnly ? ' is-readonly' : ''}${isChanged ? ' is-changed' : ''}${isPending ? ' is-pending' : ''}`}
                      >
                        <div className="param-name-cell">
                          <code className="param-name-code">{record.name}</code>
                          {record.notes ? (
                            <span className="param-name-note">{record.notes}</span>
                          ) : null}
                        </div>

                        <label className="param-val-field">
                          <input
                            type="text"
                            value={record.value}
                            disabled={readOnly}
                            onChange={(e) => onEditParameter(fullName, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                ;(e.currentTarget as HTMLInputElement).blur()
                                onApplyChanged()
                              }
                            }}
                            title="Press Enter to apply"
                          />
                          {record.unit ? (
                            <span className="param-unit">{record.unit}</span>
                          ) : null}
                        </label>

                        <span className="param-default-cell">
                          {resolveParameterDefaultValue(record)}
                        </span>

                        <span
                          className={`status-text ${
                            effectiveStatus === 'volatile' ? 'changed' : effectiveStatus
                          }`}
                        >
                          {effectiveStatus}
                        </span>

                        <button
                          className="ghost-btn param-restore-btn"
                          style={{ visibility: isChanged && !readOnly ? 'visible' : 'hidden' }}
                          disabled={readOnly || !isChanged}
                          onClick={() => onRestoreDefault(fullName)}
                          type="button"
                          title="Restore default"
                        >
                          ↺
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}

        {filteredGroups.length === 0 ? (
          <div className="parameter-empty">
            {!hasAnyParameters ? (
              <>
                <h4>No parameters loaded yet</h4>
                <p>
                  {isLinkConnected
                    ? 'Click "Sync All" to download the parameter list from the vehicle. Until then, there is nothing to edit.'
                    : 'Connect to a vehicle, then click "Sync All" to download its parameter list.'}
                </p>
              </>
            ) : (
              <>
                <h4>No matching parameters</h4>
                <p>Try a broader query or switch to "All".</p>
              </>
            )}
          </div>
        ) : null}
      </div>
    </div>
  )
}
