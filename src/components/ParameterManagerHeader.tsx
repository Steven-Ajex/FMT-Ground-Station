import type { OperationFeedback } from '../types/ground-station'
import type { ParameterFilterMode } from '../view-models/parameters'
import { OperationFeedbackBanner } from './OperationFeedbackBanner'
import { PanelHeader } from './PanelHeader'
import { StatGrid } from './StatGrid'

interface ParameterManagerHeaderProps {
  feedback: OperationFeedback
  parameterSyncPercent: number
  groupCount: number
  highlightCount: number
  changedCount: number
  pendingCount: number
  ackPending: number
  searchTerm: string
  filterMode: ParameterFilterMode
  onSearchChange: (value: string) => void
  onFilterChange: (mode: ParameterFilterMode) => void
  onApplyChanged: () => void
  onRefreshChanged: () => void
  onRequestAll: () => void
  onRestoreChangedDefaults: () => void
  onRestoreAllDefaults: () => void
}

export function ParameterManagerHeader({
  feedback,
  parameterSyncPercent,
  groupCount,
  highlightCount,
  changedCount,
  pendingCount,
  ackPending,
  searchTerm,
  filterMode,
  onSearchChange,
  onFilterChange,
  onApplyChanged,
  onRefreshChanged,
  onRequestAll,
  onRestoreChangedDefaults,
  onRestoreAllDefaults,
}: ParameterManagerHeaderProps) {
  return (
    <section className="parameter-header-grid">
      <article className="panel parameter-overview-card">
        <PanelHeader
          label="Parameter Manager"
          title="Runtime Tuning Surface"
          aside={
            <div className="parameter-header-actions">
              <span className="chip chip-info">{parameterSyncPercent}% synced</span>
              <button className="ghost-btn" disabled={changedCount === 0} onClick={onRefreshChanged}>
                Read Changed
              </button>
              <button className="ghost-btn" disabled={changedCount === 0} onClick={onApplyChanged}>
                Apply Changed
              </button>
              <button className="ghost-btn" onClick={onRequestAll}>
                Sync All
              </button>
              <button className="ghost-btn" disabled={changedCount === 0} onClick={onRestoreChangedDefaults}>
                Restore Changed
              </button>
              <button className="ghost-btn tone-danger" onClick={onRestoreAllDefaults}>
                Restore All Defaults
              </button>
            </div>
          }
        />
        <StatGrid
          className="parameter-kpi-grid"
          items={[
            { label: 'Groups', value: String(groupCount) },
            { label: 'Highlights', value: String(highlightCount) },
            { label: 'Changed', value: String(changedCount) },
            { label: 'Pending', value: String(pendingCount) },
            { label: 'Write Queue', value: String(ackPending) },
          ]}
        />
        <p className="parameter-sync-summary">
          {pendingCount > 0
            ? `Telemetry confirmation pending for ${pendingCount} parameter(s).`
            : changedCount > 0
              ? `Local edits staged for ${changedCount} parameter(s).`
              : parameterSyncPercent < 100
                ? `Full parameter sync in progress at ${parameterSyncPercent}%.`
                : 'Parameter surface is fully synchronized.'}
        </p>
        <OperationFeedbackBanner feedback={feedback} className="parameter-feedback-banner" />
      </article>

      <article className="panel parameter-search-card">
        <PanelHeader label="Search" title="Find by Group, Name, or Note" />
        <label className="search-field">
          <span>Parameter Query</span>
          <input
            type="text"
            placeholder="CONTROL ROLL, VTOL, battery..."
            value={searchTerm}
            onChange={(event) => onSearchChange(event.target.value)}
          />
        </label>
        <div className="parameter-filter-row">
          {([
            ['all', 'All'],
            ['changed', 'Changed'],
            ['pending', 'Pending'],
          ] as const).map(([mode, label]) => (
            <button
              key={mode}
              className={`ghost-btn parameter-filter-chip ${filterMode === mode ? 'active' : ''}`}
              onClick={() => onFilterChange(mode)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
      </article>
    </section>
  )
}
