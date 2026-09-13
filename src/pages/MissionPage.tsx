import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MissionGeoMap, type PlanningMode } from '../components/MissionGeoMap'
import { MissionWaypointInspector } from '../components/mission/MissionWaypointInspector'
import { MissionPatternPanel } from '../components/mission/MissionPatternPanel'
import { MissionReviewPanel } from '../components/mission/MissionReviewPanel'
import type { MissionPageProps } from '../components/mission/types'
import {
  getMissionWaypointActions,
  type MissionWaypointActionId,
} from '../view-models/mission'
import {
  generateMissionPattern,
  type MissionPatternKind,
  type MissionPatternOptions,
} from '../view-models/missionPlanning'
import { buildOperatorTelemetry } from '../view-models/operatorWorkspace'
import '../styles/mission-planner.css'

type InspectorPanel = 'waypoint' | 'route' | 'review' | 'pattern' | null
const defaultPattern: MissionPatternOptions = {
  kind: 'rectangle',
  center: { lat: 0, lon: 0 },
  width: 200,
  length: 300,
  radius: 100,
  spacing: 40,
  bearing: 0,
  altitude: 50,
  vertices: 12,
}

export function MissionPage(props: MissionPageProps) {
  const {
    state,
    selectedWaypointId,
    onSelectWaypoint,
    onValidateMission,
    onDownloadMission,
    onUploadMission,
    onClearLocalMission,
    onEditWaypoint,
    onAddWaypoint,
    onAddWaypointAt,
    onDeleteWaypoint,
    onBulkDeleteWaypoints,
    onMoveWaypoint,
    onMoveWaypointTo,
    onMoveWaypointSelectionTo,
    onOffsetWaypointAltitude,
    onDuplicateWaypoint,
    onConfirmMissionGuard,
    onDismissMissionGuard,
    onInsertPattern,
  } = props
  const [panel, setPanel] = useState<InspectorPanel>('waypoint')
  const [mode, setMode] = useState<PlanningMode>('browse')
  const [patternsOpen, setPatternsOpen] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [pattern, setPattern] = useState<MissionPatternOptions>(defaultPattern)
  const [centerChosen, setCenterChosen] = useState(false)
  const [fitRequest, setFitRequest] = useState(0)
  const [focusRequest, setFocusRequest] = useState<{
    waypointId: string
    nonce: number
  } | null>(null)
  const [contextMenu, setContextMenu] = useState<{
    waypointId: string
    x: number
    y: number
  } | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [now, setNow] = useState(Date.now)
  const guardRef = useRef<HTMLDivElement>(null)
  const patternsRef = useRef<HTMLDivElement>(null)
  const focusCounter = useRef(0)
  const waypoints = state.mission.waypoints
  const selected =
    waypoints.find((point) => point.id === selectedWaypointId) ?? waypoints[0]
  const selectedIndex = selected
    ? waypoints.findIndex((point) => point.id === selected.id)
    : -1
  const selection = selectedIds.filter((id) =>
    waypoints.some((point) => point.id === id),
  )
  const busy = state.missionTransfer.active
  const telemetry = buildOperatorTelemetry(state, now)
  const preview = useMemo(() => {
    if (panel !== 'pattern' || !centerChosen) return { points: [], error: '' }
    try {
      return { points: generateMissionPattern(pattern), error: '' }
    } catch (error) {
      return {
        points: [],
        error:
          error instanceof Error ? error.message : 'Invalid route pattern.',
      }
    }
  }, [panel, centerChosen, pattern])
  const selectWaypoint = useCallback(
    (id: string) => {
      onSelectWaypoint(id)
      setPanel('waypoint')
      setAdvancedOpen(false)
    },
    [onSelectWaypoint],
  )
  const focusWaypoint = (id: string) =>
    setFocusRequest({ waypointId: id, nonce: ++focusCounter.current })
  const toggleSelection = (id: string) =>
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    )
  const startPattern = (kind: MissionPatternKind) => {
    setPattern((current) => ({
      ...current,
      kind,
      altitude: selected?.alt ?? 50,
    }))
    setCenterChosen(false)
    setPanel('pattern')
    setMode('place-pattern')
    setPatternsOpen(false)
    setAdvancedOpen(false)
  }
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    if (state.missionGuard.active || confirmClear)
      guardRef.current?.focus({ preventScroll: true })
  }, [state.missionGuard.active, confirmClear])
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!patternsRef.current?.contains(event.target as Node))
        setPatternsOpen(false)
      setContextMenu(null)
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMode('browse')
        setPatternsOpen(false)
        setAdvancedOpen(false)
        setContextMenu(null)
        setConfirmClear(false)
      }
      const target = event.target as HTMLElement
      if (
        target.closest('input, textarea, select, button, dialog') ||
        target.isContentEditable ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        busy
      )
        return
      if (event.key.toLowerCase() === 'a') {
        setMode('add-after')
        setPanel('waypoint')
      }
      if (event.key.toLowerCase() === 'v') setMode('browse')
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', key)
    }
  }, [busy])
  const runAction = (action: MissionWaypointActionId, id: string) => {
    selectWaypoint(id)
    if (action === 'focus-selected') focusWaypoint(id)
    if (!busy) {
      if (action === 'add-after') onAddWaypoint(id)
      if (action === 'duplicate') onDuplicateWaypoint(id)
      if (action === 'delete') onDeleteWaypoint(id)
      if (action === 'move-up') onMoveWaypoint(id, 'up')
      if (action === 'move-down') onMoveWaypoint(id, 'down')
    }
    setContextMenu(null)
  }
  const openReview = () => {
    setPanel('review')
    setMode('browse')
  }
  const switchPanel = (next: InspectorPanel) => {
    setPanel(next)
    setMode('browse')
  }
  const modeHint =
    mode === 'add-after'
      ? `Click map to add ${selected ? `after waypoint ${selected.index}` : 'the first waypoint'}. Esc to finish.`
      : mode === 'place-pattern'
        ? 'Click anywhere on the map to place the pattern center.'
        : mode === 'box-select'
          ? 'Drag a box around waypoints to select them.'
          : mode === 'insert-on-route'
            ? 'Click a route segment to insert a waypoint.'
            : mode === 'move-selected'
              ? 'Click map to move the selected waypoint.'
              : mode === 'move-selection'
                ? 'Click map to move the selected group.'
                : 'Select a point to edit · Drag the selected point to move it'
  const contextPoint = contextMenu
    ? waypoints.find((point) => point.id === contextMenu.waypointId)
    : null

  return (
    <section
      className={`mission-planner ${panel ? 'mission-inspector-open' : ''}`}
      aria-label="Mission planner"
    >
      <header className="mission-planner-toolbar">
        <div className="mission-planner-name">
          <h1>Mission</h1>
          <span
            className={`mission-sync-dot ${state.mission.syncState}`}
            title={state.mission.syncState}
          />
        </div>
        <div
          className="mission-primary-tools"
          role="group"
          aria-label="Map editing tools"
        >
          <button
            className={`mission-tool ${mode === 'browse' ? 'is-active' : ''}`}
            disabled={busy}
            aria-pressed={mode === 'browse'}
            onClick={() => setMode('browse')}
            title="Select and move points (V)"
          >
            <span>↖</span>Select
          </button>
          <button
            className={`mission-tool ${mode === 'add-after' ? 'is-active' : ''}`}
            disabled={busy}
            aria-pressed={mode === 'add-after'}
            onClick={() => {
              setMode(mode === 'add-after' ? 'browse' : 'add-after')
              setPanel('waypoint')
            }}
            title="Add waypoints on the map (A)"
          >
            <span>＋</span>Add point
          </button>
          <div className="mission-pattern-menu" ref={patternsRef}>
            <button
              className={`mission-tool ${panel === 'pattern' ? 'is-active' : ''}`}
              disabled={busy}
              aria-expanded={patternsOpen}
              onClick={() => setPatternsOpen((open) => !open)}
            >
              <span>◇</span>Patterns <small>⌄</small>
            </button>
            {patternsOpen && (
              <div className="mission-pattern-options">
                <button onClick={() => startPattern('rectangle')}>
                  <span>▱</span>
                  <div>
                    <strong>Rectangle</strong>
                    <small>Four corners, closed route</small>
                  </div>
                </button>
                <button onClick={() => startPattern('circle')}>
                  <span>◯</span>
                  <div>
                    <strong>Circle</strong>
                    <small>Radius and waypoint count</small>
                  </div>
                </button>
                <button onClick={() => startPattern('survey')}>
                  <span>≋</span>
                  <div>
                    <strong>Survey lanes</strong>
                    <small>Alternating passes with spacing</small>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
        <button
          className={`mission-tool ${advancedOpen ? 'is-active' : ''}`}
          aria-label="More map tools"
          aria-expanded={advancedOpen}
          onClick={() => {
            setAdvancedOpen((open) => !open)
            if (!advancedOpen) setPanel(null)
          }}
        >
          ···
        </button>
        <div
          className="mission-transfer-tools"
          role="group"
          aria-label="Mission transfer"
        >
          <button
            className="mission-tool"
            disabled={busy}
            onClick={() => {
              onValidateMission()
              openReview()
            }}
          >
            Validate
          </button>
          <button
            className="mission-tool"
            disabled={busy}
            onClick={() => {
              onDownloadMission()
              openReview()
            }}
          >
            Download
          </button>
          <button
            className="workspace-button workspace-button-primary"
            disabled={busy || !waypoints.length}
            onClick={() => {
              onUploadMission()
              openReview()
            }}
          >
            Upload <span>↑</span>
          </button>
        </div>
        <button
          className={`mission-tool mission-route-toggle ${panel === 'route' ? 'is-active' : ''}`}
          onClick={() => switchPanel(panel === 'route' ? null : 'route')}
          aria-expanded={panel === 'route'}
        >
          ☷{' '}
          <span>
            {waypoints.length} {waypoints.length === 1 ? 'point' : 'points'}
          </span>
        </button>
      </header>
      {(state.missionGuard.active || confirmClear) && (
        <div
          className="mission-planner-guard"
          role="alert"
          ref={guardRef}
          tabIndex={-1}
        >
          <div>
            <strong>
              {state.missionGuard.active
                ? state.missionGuard.title
                : 'Clear the local route?'}
            </strong>
            <p>
              {state.missionGuard.active
                ? state.missionGuard.detail
                : 'This removes local waypoints. The vehicle mission is unchanged.'}
            </p>
          </div>
          <button
            className="workspace-button"
            onClick={() => {
              onDismissMissionGuard()
              setConfirmClear(false)
            }}
          >
            Keep editing
          </button>
          <button
            className="workspace-button mission-danger"
            disabled={busy}
            onClick={() => {
              if (busy) return
              if (state.missionGuard.active) onConfirmMissionGuard()
              else {
                onClearLocalMission()
                setConfirmClear(false)
                setMode('add-after')
                setPanel('route')
              }
            }}
          >
            {state.missionGuard.active
              ? state.missionGuard.reason === 'leave-page'
                ? 'Leave page'
                : 'Download & replace'
              : 'Clear local route'}
          </button>
        </div>
      )}
      {state.missionFeedback.status !== 'idle' && (
        <button
          className={`mission-planner-feedback feedback-${state.missionFeedback.status}`}
          onClick={openReview}
        >
          <strong>{state.missionFeedback.label}</strong>
          <span>{state.missionFeedback.detail}</span>
          <small>Details ↗</small>
        </button>
      )}
      <div className="mission-planner-body">
        <div className="mission-planner-map">
          <MissionGeoMap
            state={state}
            selectedWaypointId={selected?.id ?? ''}
            selectedWaypointIds={selection}
            focusWaypointRequest={focusRequest}
            onSelectWaypoint={selectWaypoint}
            onToggleWaypointSelection={toggleSelection}
            onSetWaypointSelection={(ids) => {
              setSelectedIds(ids)
              setPanel('route')
            }}
            onOpenWaypointContextMenu={(id, x, y) => {
              selectWaypoint(id)
              setContextMenu({ waypointId: id, x, y })
            }}
            hoverWaypointActions={getMissionWaypointActions('hover')}
            onHoverWaypointAction={runAction}
            selectableWaypoints
            planningEnabled={!busy}
            planningMode={busy ? 'browse' : mode}
            onPlanningModeChange={setMode}
            patternPreview={preview.points}
            onPatternCenterPick={(lat, lon) => {
              setPattern((current) => ({ ...current, center: { lat, lon } }))
              setCenterChosen(true)
              setMode('browse')
            }}
            fitRequest={fitRequest}
            vehiclePositionAvailable={telemetry.positionAvailable}
            onAddWaypointAt={(id, lat, lon) => {
              onAddWaypointAt(id, lat, lon)
              setPanel('waypoint')
            }}
            onMoveWaypointTo={onMoveWaypointTo}
            onMoveWaypointSelectionTo={onMoveWaypointSelectionTo}
            showStatusBar={false}
            showSourceBadge={false}
            showControls={false}
            showToolsPanel={advancedOpen}
          />
          <div className="mission-map-top-tools">
            <button
              className="workspace-button"
              onClick={() => setFitRequest((value) => value + 1)}
            >
              Fit route
            </button>
            {!panel && (
              <button
                className="workspace-button"
                onClick={() => setPanel('waypoint')}
              >
                Show inspector
              </button>
            )}
          </div>
          <div
            className={`mission-map-instruction ${mode !== 'browse' ? 'is-editing' : ''}`}
          >
            <span className="mission-instruction-dot" />
            <span>
              {busy
                ? 'Mission transfer in progress. Editing is paused.'
                : modeHint}
            </span>
            {mode !== 'browse' && (
              <button onClick={() => setMode('browse')}>Done</button>
            )}
          </div>
        </div>
        {panel && (
          <aside className="mission-inspector" aria-label="Mission inspector">
            <div
              className="mission-inspector-tabs"
              role="group"
              aria-label="Inspector views"
            >
              {(['waypoint', 'route', 'review'] as const).map((item) => (
                <button
                  key={item}
                  className={panel === item ? 'is-active' : ''}
                  aria-pressed={panel === item}
                  onClick={() => switchPanel(item)}
                >
                  {item === 'waypoint'
                    ? 'Waypoint'
                    : item === 'route'
                      ? 'Route'
                      : 'Review'}
                  {item === 'review' &&
                    state.missionValidation.status === 'invalid' && <i />}
                </button>
              ))}
              <button
                className="mission-inspector-close"
                aria-label="Close mission inspector"
                onClick={() => switchPanel(null)}
              >
                ×
              </button>
            </div>
            <div className="mission-inspector-scroll">
              {panel === 'waypoint' &&
                (selected ? (
                  <MissionWaypointInspector
                    key={selected.id}
                    waypoint={selected}
                    disabled={busy}
                    onEdit={onEditWaypoint}
                    onFocus={() => focusWaypoint(selected.id)}
                    onDuplicate={() => onDuplicateWaypoint(selected.id)}
                    onDelete={() => onDeleteWaypoint(selected.id)}
                    onMove={(direction) =>
                      onMoveWaypoint(selected.id, direction)
                    }
                    canMoveUp={selectedIndex > 0}
                    canMoveDown={selectedIndex < waypoints.length - 1}
                  />
                ) : (
                  <div className="mission-empty-state">
                    <span>＋</span>
                    <h2>Your route starts on the map</h2>
                    <p>
                      Choose Add point and click its location, or start with a
                      route pattern.
                    </p>
                    <button
                      className="workspace-button workspace-button-primary"
                      disabled={busy}
                      onClick={() => setMode('add-after')}
                    >
                      Add first point
                    </button>
                  </div>
                ))}
              {panel === 'pattern' && (
                <MissionPatternPanel
                  options={pattern}
                  centerChosen={centerChosen}
                  pickingCenter={mode === 'place-pattern'}
                  onChange={setPattern}
                  onPickCenter={() => setMode('place-pattern')}
                  preview={preview.points}
                  error={preview.error}
                  insertionLabel={
                    selected ? `after point ${selected.index}` : 'new route'
                  }
                  disabled={busy}
                  onInsert={() => {
                    onInsertPattern(selected?.id ?? '', preview.points)
                    setPanel('waypoint')
                    setMode('browse')
                  }}
                  onCancel={() => switchPanel('waypoint')}
                />
              )}
              {panel === 'route' && (
                <>
                  <div className="mission-inspector-title">
                    <div>
                      <h2>Route sequence</h2>
                      <p>
                        {waypoints.length} waypoints · {state.mission.syncState}
                      </p>
                    </div>
                  </div>
                  <div className="mission-route-bulk">
                    <button
                      className="workspace-button"
                      disabled={busy}
                      onClick={() =>
                        setMode(mode === 'box-select' ? 'browse' : 'box-select')
                      }
                    >
                      Box select
                    </button>
                    <button
                      className="workspace-text-button"
                      onClick={() =>
                        setSelectedIds(
                          selection.length === waypoints.length
                            ? []
                            : waypoints.map((point) => point.id),
                        )
                      }
                    >
                      {selection.length === waypoints.length && waypoints.length
                        ? 'Deselect all'
                        : 'Select all'}
                    </button>
                  </div>
                  {selection.length > 0 && (
                    <div className="mission-selection-actions">
                      <strong>{selection.length} selected</strong>
                      <div>
                        <button
                          disabled={busy}
                          onClick={() =>
                            onOffsetWaypointAltitude(selection, 10)
                          }
                        >
                          Alt +10 m
                        </button>
                        <button
                          disabled={busy}
                          onClick={() =>
                            onOffsetWaypointAltitude(selection, -10)
                          }
                        >
                          Alt −10 m
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => setMode('move-selection')}
                        >
                          Move group
                        </button>
                        <button
                          disabled={busy}
                          className="mission-danger"
                          onClick={() => {
                            onBulkDeleteWaypoints(selection)
                            setSelectedIds([])
                          }}
                        >
                          Delete selected
                        </button>
                      </div>
                    </div>
                  )}
                  {!waypoints.length && (
                    <p className="mission-panel-help">
                      No local waypoints. Click Add point to start on the map.
                    </p>
                  )}
                  <ol className="mission-route-list">
                    {waypoints.map((point) => (
                      <li
                        key={point.id}
                        className={
                          selected?.id === point.id ? 'is-selected' : ''
                        }
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select waypoint ${point.index} for bulk edit`}
                          checked={selection.includes(point.id)}
                          onChange={() => toggleSelection(point.id)}
                        />
                        <button
                          onClick={() => selectWaypoint(point.id)}
                          onDoubleClick={() => focusWaypoint(point.id)}
                          onContextMenu={(event) => {
                            event.preventDefault()
                            setContextMenu({
                              waypointId: point.id,
                              x: event.clientX,
                              y: event.clientY,
                            })
                          }}
                        >
                          <span className="mission-point-number">
                            {point.index}
                          </span>
                          <span>
                            <strong>{point.type.replaceAll('_', ' ')}</strong>
                            <small>
                              {point.status} · {point.etaSec}s
                            </small>
                          </span>
                          <b>
                            {point.alt.toFixed(0)} <small>m</small>
                          </b>
                        </button>
                      </li>
                    ))}
                  </ol>
                  <button
                    className="workspace-text-button mission-danger mission-clear-route"
                    disabled={busy || !waypoints.length}
                    onClick={() => setConfirmClear(true)}
                  >
                    Clear local route…
                  </button>
                </>
              )}
              {panel === 'review' && <MissionReviewPanel {...props} />}
            </div>
          </aside>
        )}
      </div>
      {contextMenu && contextPoint && (
        <div
          className="mission-context-menu"
          style={{
            left: Math.max(8, Math.min(contextMenu.x, window.innerWidth - 270)),
            top: Math.max(8, Math.min(contextMenu.y, window.innerHeight - 370)),
          }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div className="mission-context-menu-header">
            <strong>Waypoint {contextPoint.index}</strong>
            <span>{contextPoint.type}</span>
          </div>
          {getMissionWaypointActions('context-menu')
            .filter(
              (action) =>
                action.id !== 'apply-local-edit' && action.id !== 'reset-draft',
            )
            .map((action) => (
              <button
                key={action.id}
                className={`mission-context-menu-item ${action.tone === 'danger' ? 'mission-context-menu-item-danger' : ''}`}
                disabled={
                  (busy && action.id !== 'focus-selected') ||
                  (action.id === 'move-up' && contextPoint.index === 1) ||
                  (action.id === 'move-down' &&
                    contextPoint.index === waypoints.length)
                }
                onClick={() => runAction(action.id, contextPoint.id)}
              >
                <span>{action.icon}</span>
                <span>{action.label}</span>
              </button>
            ))}
        </div>
      )}
    </section>
  )
}
