import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { PanelHeader } from './PanelHeader'
import {
  createOnboardLogsRuntime,
  formatDownloadProgress,
  formatLogSize,
  ONBOARD_LOG_ROOT,
  type OnboardLogsRuntime,
} from '../services/onboardLogsRuntime'

interface OnboardLogsPanelProps {
  /** Injectable for tests; defaults to a Tauri-backed runtime. */
  runtime?: OnboardLogsRuntime
}

export function OnboardLogsPanel({ runtime: providedRuntime }: OnboardLogsPanelProps) {
  const runtime = useMemo(() => providedRuntime ?? createOnboardLogsRuntime(), [providedRuntime])

  useEffect(() => {
    return () => {
      if (!providedRuntime) {
        runtime.dispose()
      }
    }
  }, [providedRuntime, runtime])

  const state = useSyncExternalStore(runtime.subscribe, runtime.getState, runtime.getState)
  const download = state.download
  const busy = state.status === 'listing' || download?.status === 'downloading'

  return (
    <article className="panel">
      <PanelHeader
        label="Onboard Logs"
        title="MAVLink FTP log browser"
        aside={
          <span className={`chip ${state.status === 'error' ? 'chip-warn' : 'chip-info'}`}>
            {state.path}
          </span>
        }
      />

      <div className="parameter-header-actions">
        <button
          className="ghost-btn"
          disabled={busy}
          onClick={() => void runtime.refresh()}
        >
          {state.status === 'listing' ? 'Listing…' : state.status === 'idle' ? 'Browse logs' : 'Refresh'}
        </button>
        <button
          className="ghost-btn"
          disabled={busy || state.path === ONBOARD_LOG_ROOT || state.status === 'idle'}
          onClick={() => void runtime.navigateUp()}
        >
          Up
        </button>
      </div>

      {state.status === 'error' ? (
        <p className="section-note">{state.error}</p>
      ) : null}

      {state.status === 'ready' && state.entries.length === 0 ? (
        <p className="section-note">Directory is empty.</p>
      ) : null}

      {state.entries.length > 0 ? (
        <ul className="onboard-log-list">
          {state.entries.map((entry) => (
            <li key={entry.name} className="onboard-log-row">
              <span className="onboard-log-name">
                {entry.isDirectory ? '📁 ' : ''}
                {entry.name}
              </span>
              <span className="onboard-log-size">{formatLogSize(entry.sizeBytes)}</span>
              {entry.isDirectory ? (
                <button
                  className="ghost-btn"
                  disabled={busy}
                  onClick={() => void runtime.enterDirectory(entry.name)}
                >
                  Open
                </button>
              ) : (
                <button
                  className="ghost-btn"
                  disabled={busy}
                  onClick={() => void runtime.downloadFile(entry.name)}
                >
                  Download
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {download ? (
        <p className={`section-note ${download.status === 'error' ? 'tone-danger' : ''}`}>
          {download.fileName}: {formatDownloadProgress(download)}
        </p>
      ) : null}
    </article>
  )
}
