import { useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react'

import { MissionGeoMap } from '../components/MissionGeoMap'
import type { GroundStationState } from '../types/ground-station'
import { MetricList } from '../components/MetricList'
import { NotesStack } from '../components/NotesStack'
import { OperationFeedbackBanner } from '../components/OperationFeedbackBanner'
import { PanelHeader } from '../components/PanelHeader'
import { StatGrid } from '../components/StatGrid'
import { StructuredTable } from '../components/StructuredTable'
import {
  buildMissionStagingSummary,
  buildMissionPlotModel,
  getMissionWaypointActions,
  selectMissionWaypoint,
  type MissionWaypointActionId,
  type MissionWaypointDraft,
} from '../view-models/mission'

interface MissionPageProps {
  state: GroundStationState
  selectedWaypointId: string
  onSelectWaypoint: (waypointId: string) => void
  onValidateMission: () => void
  onDownloadMission: () => void
  onUploadMission: () => void
  onClearLocalMission: () => void
  onEditWaypoint: (waypointId: string, draft: MissionWaypointDraft) => void
  onAddWaypoint: (waypointId: string) => void
  onAddWaypointAt: (waypointId: string, lat: number, lon: number) => void
  onDeleteWaypoint: (waypointId: string) => void
  onBulkDeleteWaypoints: (waypointIds: string[]) => void
  onMoveWaypoint: (waypointId: string, direction: 'up' | 'down') => void
  onMoveWaypointTo: (waypointId: string, lat: number, lon: number) => void
  onMoveWaypointSelectionTo: (waypointIds: string[], lat: number, lon: number) => void
  onOffsetWaypointAltitude: (waypointIds: string[], deltaAlt: number) => void
  onDuplicateWaypoint: (waypointId: string) => void
  onConfirmMissionGuard: () => void
  onDismissMissionGuard: () => void
  onKeepDownloadedMission: () => void
  onRestoreLocalMissionDraft: () => void
  onUseLocalMissionDiffRow: (index: number) => void
  onKeepVehicleMissionDiffRow: (index: number) => void
  onUseLocalMissionDiffField: (
    index: number,
    field: GroundStationState['missionDiff']['rows'][number]['fieldDiffs'][number]['key'],
  ) => void
  onKeepVehicleMissionDiffField: (
    index: number,
    field: GroundStationState['missionDiff']['rows'][number]['fieldDiffs'][number]['key'],
  ) => void
}

interface MissionWaypointContextMenuState {
  waypointId: string
  x: number
  y: number
}

function buildWaypointDraft(waypoint: GroundStationState['mission']['waypoints'][number]): Required<MissionWaypointDraft> {
  return {
    lat: waypoint.lat.toFixed(5),
    lon: waypoint.lon.toFixed(5),
    alt: waypoint.alt.toFixed(0),
    action: waypoint.action,
    acceptanceRadius: String(waypoint.acceptanceRadius),
    type: waypoint.type,
  }
}

export function MissionPage({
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
  onKeepDownloadedMission,
  onRestoreLocalMissionDraft,
  onUseLocalMissionDiffRow,
  onKeepVehicleMissionDiffRow,
  onUseLocalMissionDiffField,
  onKeepVehicleMissionDiffField,
}: MissionPageProps) {
  const selectedWaypoint = selectMissionWaypoint(state.mission, selectedWaypointId)
  const missionPlotModel = buildMissionPlotModel(state, selectedWaypointId)
  const missionStaging = buildMissionStagingSummary(state)
  const validationTone =
    state.missionValidation.status === 'valid'
      ? 'good'
      : state.missionValidation.status === 'warn'
        ? 'warn'
        : state.missionValidation.status === 'invalid'
          ? 'warn'
          : 'info'
  const diffTone =
    state.missionDiff.status === 'same'
      ? 'good'
      : state.missionDiff.status === 'changed'
        ? 'warn'
        : 'info'
  const [draft, setDraft] = useState(() => buildWaypointDraft(selectedWaypoint))
  const [selectedWaypointIds, setSelectedWaypointIds] = useState<string[]>([])
  const [contextMenu, setContextMenu] = useState<MissionWaypointContextMenuState | null>(null)
  const [focusWaypointRequest, setFocusWaypointRequest] = useState<{ waypointId: string; nonce: number } | null>(null)

  useEffect(() => {
    setDraft(buildWaypointDraft(selectedWaypoint))
  }, [selectedWaypoint.id, selectedWaypoint.lat, selectedWaypoint.lon, selectedWaypoint.alt, selectedWaypoint.action, selectedWaypoint.acceptanceRadius, selectedWaypoint.type])

  useEffect(() => {
    setSelectedWaypointIds((current) =>
      current.filter((waypointId) => state.mission.waypoints.some((waypoint) => waypoint.id === waypointId)),
    )
  }, [state.mission.waypoints])

  useEffect(() => {
    if (!contextMenu) {
      return
    }

    const handlePointerDown = () => {
      setContextMenu(null)
    }
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setContextMenu(null)
      }
    }

    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleEscape)
    window.addEventListener('scroll', handlePointerDown, true)

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleEscape)
      window.removeEventListener('scroll', handlePointerDown, true)
    }
  }, [contextMenu])

  const openWaypointContextMenu = (waypointId: string, x: number, y: number) => {
    onSelectWaypoint(waypointId)
    setContextMenu({ waypointId, x, y })
  }

  const selectedContextWaypoint =
    contextMenu != null
      ? state.mission.waypoints.find((waypoint) => waypoint.id === contextMenu.waypointId) ?? selectedWaypoint
      : null

  const hoverWaypointActions = getMissionWaypointActions('hover')
  const contextMenuActions = getMissionWaypointActions('context-menu')
  const selectedContextWaypointIndex =
    selectedContextWaypoint != null
      ? state.mission.waypoints.findIndex((waypoint) => waypoint.id === selectedContextWaypoint.id)
      : -1
  const hasDraftChangesForSelectedWaypoint =
    selectedContextWaypoint?.id === selectedWaypoint.id &&
    JSON.stringify(buildWaypointDraft(selectedWaypoint)) !== JSON.stringify(draft)

  const isContextActionDisabled = (actionId: MissionWaypointActionId) => {
    if (!selectedContextWaypoint) {
      return true
    }

    switch (actionId) {
      case 'move-up':
        return selectedContextWaypointIndex <= 0
      case 'move-down':
        return selectedContextWaypointIndex < 0 || selectedContextWaypointIndex >= state.mission.waypoints.length - 1
      case 'apply-local-edit':
        return !hasDraftChangesForSelectedWaypoint
      default:
        return false
    }
  }

  const runWaypointAction = (
    actionId: MissionWaypointActionId,
    waypoint: GroundStationState['mission']['waypoints'][number],
  ) => {
    onSelectWaypoint(waypoint.id)

    switch (actionId) {
      case 'focus-selected':
        setFocusWaypointRequest({ waypointId: waypoint.id, nonce: Date.now() })
        break
      case 'add-after':
        onAddWaypoint(waypoint.id)
        break
      case 'duplicate':
        onDuplicateWaypoint(waypoint.id)
        break
      case 'apply-local-edit':
        onEditWaypoint(waypoint.id, draft)
        break
      case 'move-up':
        onMoveWaypoint(waypoint.id, 'up')
        break
      case 'move-down':
        onMoveWaypoint(waypoint.id, 'down')
        break
      case 'reset-draft':
        setDraft(buildWaypointDraft(waypoint))
        break
      case 'delete':
        onDeleteWaypoint(waypoint.id)
        break
    }
  }

  const runContextAction = (actionId: MissionWaypointActionId, waypoint: GroundStationState['mission']['waypoints'][number]) => {
    if (isContextActionDisabled(actionId)) {
      return
    }

    runWaypointAction(actionId, waypoint)
    setContextMenu(null)
  }

  const contextMenuSections = contextMenuActions.reduce<
    Array<{ group: (typeof contextMenuActions)[number]['group']; actions: typeof contextMenuActions }>
  >((sections, action) => {
    const lastSection = sections.at(-1)
    if (lastSection?.group === action.group) {
      lastSection.actions.push(action)
      return sections
    }

    sections.push({ group: action.group, actions: [action] })
    return sections
  }, [])

  const transferPercent =
    state.missionTransfer.total > 0
      ? Math.round((state.missionTransfer.completed / state.missionTransfer.total) * 100)
      : 0

  const hasBulkSelection = selectedWaypointIds.length > 0

  const toggleWaypointSelection = (waypointId: string) => {
    setSelectedWaypointIds((current) =>
      current.includes(waypointId)
        ? current.filter((item) => item !== waypointId)
        : [...current, waypointId],
    )
  }

  return (
    <>
      <section className="mission-header-grid">
        <article className="panel mission-plan-card">
          <PanelHeader
            label="Mission Workspace"
            title={state.mission.planName}
            aside={
              <span
                className={`chip ${
                  state.mission.syncState === 'synced'
                    ? 'chip-good'
                    : state.mission.syncState === 'pending'
                      ? 'chip-warn'
                      : 'chip-info'
                }`}
              >
                {state.mission.syncState}
              </span>
            }
          />
          <StatGrid
            className="mission-kpi-grid"
            items={[
              { label: 'Progress', value: `${state.mission.progressPercent}%` },
              {
                label: 'Distance',
                value: `${state.mission.totalDistanceKm.toFixed(1)} km`,
              },
              { label: 'ETA', value: `${state.mission.estimatedTimeMin} min` },
              { label: 'Active Cmd', value: state.mission.activeCommand },
            ]}
          />
        </article>

        <article className="panel mission-action-card">
          <PanelHeader label="Mission Actions" title="Plan Transfer Controls" />
          <OperationFeedbackBanner feedback={state.missionFeedback} className="mission-feedback-banner" />
          {state.missionGuard.active ? (
            <div className="mission-guard-banner">
              <strong>{state.missionGuard.title}</strong>
              <span>{state.missionGuard.detail}</span>
              <div className="mission-guard-actions">
                <button className="ghost-btn" onClick={onConfirmMissionGuard}>
                  Confirm
                </button>
                <button className="ghost-btn" onClick={onDismissMissionGuard}>
                  Keep Editing
                </button>
              </div>
            </div>
          ) : null}
          <div className="mission-action-grid">
            <button className="ghost-btn" onClick={onValidateMission}>Validate</button>
            <button className="ghost-btn" onClick={onDownloadMission}>Download</button>
            <button className="ghost-btn" onClick={onUploadMission}>Upload</button>
            <button className="ghost-btn" onClick={onClearLocalMission}>Clear Local</button>
          </div>
          {/* Hide secondary status banners until they have meaningful content
            * — on a fresh launch all of these are idle and were stretching the
            * page vertically with placeholder copy. They reappear automatically
            * once a transfer starts, the user runs Validate, or a download
            * produces a diff. */}
          {state.missionTransfer.active || state.missionTransfer.total > 0 ? (
            <div className="mission-transfer-block">
              <div className="mission-transfer-meta">
                <strong>{state.missionTransfer.active ? `${state.missionTransfer.direction} active` : 'idle'}</strong>
                <span>
                  {state.missionTransfer.completed}/{state.missionTransfer.total || 0} items
                </span>
              </div>
              <div className="mission-transfer-bar">
                <span style={{ width: `${transferPercent}%` }} />
              </div>
              <p className="mission-helper-text">{state.missionTransfer.phase}</p>
            </div>
          ) : null}
          {missionStaging.tone !== 'good' ? (
            <div className={`mission-staging-banner tone-${missionStaging.tone}`}>
              <strong>{missionStaging.label}</strong>
              <span>{missionStaging.detail}</span>
            </div>
          ) : null}
          {state.missionValidation.status !== 'idle' ? (
            <div className={`mission-validation-banner tone-${validationTone}`}>
              <div className="mission-validation-head">
                <strong>{state.missionValidation.summary}</strong>
                <span>Checked {state.missionValidation.checkedAt}</span>
              </div>
              <div className="mission-validation-list">
                {state.missionValidation.items.map((item, index) => (
                  <div key={`${item.text}-${index}`} className={`mission-validation-item ${item.level}`}>
                    <span>{item.level}</span>
                    <p>{item.text}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          {state.missionDiff.status !== 'idle' || state.missionDiff.rows.length > 0 ? (
          <div className={`mission-diff-banner tone-${diffTone}`}>
            <div className="mission-validation-head">
              <strong>{state.missionDiff.summary}</strong>
              <span>Compared {state.missionDiff.comparedAt}</span>
            </div>
            <div className="mission-validation-list">
              {state.missionDiff.items.map((item, index) => (
                <div key={`${item.text}-${index}`} className={`mission-validation-item ${item.level}`}>
                  <span>{item.level}</span>
                  <p>{item.text}</p>
                </div>
              ))}
            </div>
            {state.missionDiff.canRestore ? (
              <div className="mission-diff-actions">
                <button className="ghost-btn" onClick={onRestoreLocalMissionDraft}>
                  Restore Local Draft
                </button>
                <button className="ghost-btn" onClick={onKeepDownloadedMission}>
                  Keep Downloaded
                </button>
              </div>
            ) : null}
            {state.missionDiff.rows.length > 0 ? (
              <StructuredTable
                className="mission-diff-table"
                headClassName="mission-row mission-head"
                headers={[
                  <span>#</span>,
                  <span>Status</span>,
                  <span>Local</span>,
                  <span>Vehicle</span>,
                  <span>Actions</span>,
                ]}
                rows={state.missionDiff.rows.map((row) => ({
                  key: `mission-diff-${row.index}`,
                  className: 'mission-row mission-entry',
                  cells: [
                    <span>{row.index}</span>,
                    <span className={`status-text ${row.status === 'same' ? 'default' : 'changed'}`}>
                      {row.status}
                    </span>,
                    <span>{row.localLabel}</span>,
                    <span>{row.vehicleLabel}</span>,
                    row.status === 'same' ? (
                      <span className="mission-diff-action-placeholder">Aligned</span>
                    ) : (
                      <div className="mission-diff-row-actions">
                        <button className="ghost-btn" onClick={() => onUseLocalMissionDiffRow(row.index)}>
                          Use Local
                        </button>
                        <button className="ghost-btn" onClick={() => onKeepVehicleMissionDiffRow(row.index)}>
                          Keep Vehicle
                        </button>
                        {row.fieldDiffs.map((field) => (
                          <div key={`${row.index}-${field.key}`} className="mission-diff-field-action">
                            <span>{field.label}</span>
                            <button className="ghost-btn" onClick={() => onUseLocalMissionDiffField(row.index, field.key)}>
                              Use Local
                            </button>
                            <button className="ghost-btn" onClick={() => onKeepVehicleMissionDiffField(row.index, field.key)}>
                              Keep Vehicle
                            </button>
                          </div>
                        ))}
                      </div>
                    ),
                  ],
                }))}
              />
            ) : null}
          </div>
          ) : null}
        </article>
      </section>

      <section className="mission-layout">
        <article className="panel mission-map-panel">
          <PanelHeader
            label="Mission Map"
            title="Geographic Navigation View"
            aside={<span className="chip chip-info">{state.waypointCount} items</span>}
          />

          <div className="mission-map-surface">
            <MissionGeoMap
              state={state}
              selectedWaypointId={selectedWaypointId}
              selectedWaypointIds={selectedWaypointIds}
              focusWaypointRequest={focusWaypointRequest}
              onSelectWaypoint={onSelectWaypoint}
              onToggleWaypointSelection={toggleWaypointSelection}
              onSetWaypointSelection={setSelectedWaypointIds}
              onOpenWaypointContextMenu={openWaypointContextMenu}
              hoverWaypointActions={hoverWaypointActions}
              onHoverWaypointAction={(actionId, waypointId) => {
                const waypoint = state.mission.waypoints.find((item) => item.id === waypointId)
                if (!waypoint) {
                  return
                }

                runWaypointAction(actionId, waypoint)
              }}
              selectableWaypoints
              planningEnabled
              showStatusBar={false}
              showSourceBadge={false}
              onAddWaypointAt={onAddWaypointAt}
              onMoveWaypointTo={onMoveWaypointTo}
              onMoveWaypointSelectionTo={onMoveWaypointSelectionTo}
            />
          </div>

          <div className="map-footer">
            <span>WP #{selectedWaypoint.index}</span>
            <span>{state.mission.activeCommand}</span>
            <span>{missionPlotModel.mapFooterLabel}</span>
            {hasBulkSelection ? (
              <span className="map-footer-selection">
                {selectedWaypointIds.length} selected
              </span>
            ) : null}
          </div>
        </article>

        <article className="panel mission-list-panel">
          <PanelHeader label="Mission List" title="Ordered Commands" />
          {state.mission.waypoints.length > 0 ? (
          <div className="mission-bulk-toolbar">
            {hasBulkSelection ? (
              <div className="mission-staging-banner tone-info">
                <strong>
                  {`${selectedWaypointIds.length} waypoint${selectedWaypointIds.length > 1 ? 's' : ''} selected`}
                </strong>
                <span>Use bulk altitude and delete tools for route shaping.</span>
              </div>
            ) : null}
            <div className="mission-bulk-actions">
              <button
                className="ghost-btn"
                onClick={() => setSelectedWaypointIds(state.mission.waypoints.map((waypoint) => waypoint.id))}
              >
                Select All
              </button>
              <button className="ghost-btn" onClick={() => setSelectedWaypointIds([])}>
                Clear
              </button>
              <button
                className="ghost-btn"
                disabled={!hasBulkSelection}
                onClick={() => onOffsetWaypointAltitude(selectedWaypointIds, 10)}
              >
                Alt +10m
              </button>
              <button
                className="ghost-btn"
                disabled={!hasBulkSelection}
                onClick={() => onOffsetWaypointAltitude(selectedWaypointIds, -10)}
              >
                Alt -10m
              </button>
              <button
                className="ghost-btn"
                disabled={!hasBulkSelection}
                onClick={() => {
                  onBulkDeleteWaypoints(selectedWaypointIds)
                  setSelectedWaypointIds([])
                }}
              >
                Bulk Delete
              </button>
            </div>
          </div>
          ) : null}

          {state.mission.waypoints.length === 0 ? (
            <div className="mission-empty-hint">
              <strong>No waypoints yet</strong>
              <p>Click on the map to drop the first waypoint, or use Download to fetch a mission from the vehicle.</p>
            </div>
          ) : null}

          <StructuredTable
            className="mission-table"
            headClassName="mission-row mission-head"
            headers={[
              <span>Select</span>,
              <span>#</span>,
              <span>Type</span>,
              <span>Altitude</span>,
              <span>Status</span>,
              <span>ETA</span>,
            ]}
            rows={state.mission.waypoints.map((waypoint) => ({
              key: waypoint.id,
              className: `mission-row mission-entry ${
                selectedWaypoint.id === waypoint.id ? 'selected' : ''
              }`,
              onClick: () => onSelectWaypoint(waypoint.id),
              onContextMenu: (event: ReactMouseEvent) => {
                event.preventDefault()
                openWaypointContextMenu(waypoint.id, event.clientX, event.clientY)
              },
              cells: [
                <label
                  className="mission-row-check"
                  onClick={(event) => event.stopPropagation()}
                >
                  <input
                    type="checkbox"
                    checked={selectedWaypointIds.includes(waypoint.id)}
                    onChange={() => toggleWaypointSelection(waypoint.id)}
                  />
                </label>,
                <span>{waypoint.index}</span>,
                <span>{waypoint.type}</span>,
                <span>{waypoint.alt.toFixed(0)} m</span>,
                <span
                  className={`status-text ${
                    waypoint.status === 'queued' ? 'default' : 'changed'
                  }`}
                >
                  {waypoint.status}
                </span>,
                <span>{waypoint.etaSec}s</span>,
              ],
            }))}
          />
        </article>
      </section>

      {state.mission.waypoints.length > 0 ? (
      <section className="mission-detail-grid">
        <article className="panel">
          <PanelHeader
            label="Selected Item"
            title={`Waypoint ${selectedWaypoint.index} / ${selectedWaypoint.type}`}
            aside={<span className="chip chip-info">{selectedWaypoint.status}</span>}
          />
          <div className="mission-editor-grid">
            <label className="mission-editor-field">
              <span>Type</span>
              <select
                value={draft.type}
                onChange={(event) => setDraft((current) => ({ ...current, type: event.target.value as Required<MissionWaypointDraft>['type'] }))}
              >
                <option value="TAKEOFF">TAKEOFF</option>
                <option value="WAYPOINT">WAYPOINT</option>
                <option value="LOITER">LOITER</option>
                <option value="VTOL_TRANSITION">VTOL_TRANSITION</option>
                <option value="LAND">LAND</option>
              </select>
            </label>
            <label className="mission-editor-field">
              <span>Latitude</span>
              <input value={draft.lat} onChange={(event) => setDraft((current) => ({ ...current, lat: event.target.value }))} />
            </label>
            <label className="mission-editor-field">
              <span>Longitude</span>
              <input value={draft.lon} onChange={(event) => setDraft((current) => ({ ...current, lon: event.target.value }))} />
            </label>
            <label className="mission-editor-field">
              <span>Altitude</span>
              <input value={draft.alt} onChange={(event) => setDraft((current) => ({ ...current, alt: event.target.value }))} />
            </label>
            <label className="mission-editor-field">
              <span>Acceptance Radius</span>
              <input
                value={draft.acceptanceRadius}
                onChange={(event) => setDraft((current) => ({ ...current, acceptanceRadius: event.target.value }))}
              />
            </label>
            <label className="mission-editor-field mission-editor-wide">
              <span>Action</span>
              <input value={draft.action} onChange={(event) => setDraft((current) => ({ ...current, action: event.target.value }))} />
            </label>
          </div>
          <div className="mission-editor-actions">
            <button className="ghost-btn" onClick={() => onAddWaypoint(selectedWaypoint.id)}>
              Add After
            </button>
            <button className="ghost-btn" onClick={() => onDuplicateWaypoint(selectedWaypoint.id)}>
              Duplicate
            </button>
            <button className="ghost-btn" onClick={() => onMoveWaypoint(selectedWaypoint.id, 'up')}>
              Move Up
            </button>
            <button className="ghost-btn" onClick={() => onMoveWaypoint(selectedWaypoint.id, 'down')}>
              Move Down
            </button>
            <button className="ghost-btn" onClick={() => onDeleteWaypoint(selectedWaypoint.id)}>
              Delete
            </button>
            <button className="ghost-btn" onClick={() => onEditWaypoint(selectedWaypoint.id, draft)}>
              Apply Local Edit
            </button>
            <button className="ghost-btn" onClick={() => setDraft(buildWaypointDraft(selectedWaypoint))}>
              Reset Draft
            </button>
          </div>
          <MetricList
            className="mission-detail-list"
            items={[
              { label: 'Status', value: selectedWaypoint.status },
              { label: 'Stored Lat', value: selectedWaypoint.lat.toFixed(5) },
              { label: 'Stored Lon', value: selectedWaypoint.lon.toFixed(5) },
              { label: 'Stored Alt', value: `${selectedWaypoint.alt.toFixed(0)} m` },
            ]}
          />
        </article>

        <article className="panel">
          <PanelHeader label="Execution Notes" title="Mission Runtime State" />
          <NotesStack
            notes={[
              { title: 'Current objective', body: state.mission.activeCommand },
              {
                title: 'Guidance',
                body: `Bearing ${state.mission.guidance.navBearingDeg.toFixed(0)} deg -> target ${state.mission.guidance.targetBearingDeg.toFixed(0)} deg, WP dist ${state.mission.guidance.waypointDistanceM.toFixed(0)} m`,
              },
              {
                title: 'Tracking error',
                body: `XTrack ${state.mission.guidance.crossTrackErrorM.toFixed(1)} m, Alt err ${state.mission.guidance.altitudeErrorM.toFixed(1)} m, Airspeed err ${state.mission.guidance.airspeedErrorMps.toFixed(1)} m/s`,
              },
              { title: 'Mission sync', body: state.missionSyncLabel },
              {
                title: 'Write discipline',
                body: 'Validate, then upload in one transaction, and wait for ack before arm.',
              },
            ]}
          />
        </article>
      </section>
      ) : null}

      {contextMenu && selectedContextWaypoint ? (
        <div
          className="mission-context-menu"
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div className="mission-context-menu-header">
            <strong>{`Waypoint ${selectedContextWaypoint.index}`}</strong>
            <span>{selectedContextWaypoint.type}</span>
          </div>
          {contextMenuSections.map((section, sectionIndex) => (
            <div key={section.group} className="mission-context-menu-section">
              {sectionIndex > 0 ? <div className="mission-context-menu-separator" /> : null}
              {section.actions.map((action) => {
                const disabled = isContextActionDisabled(action.id)
                return (
                  <button
                    key={action.id}
                    className={`mission-context-menu-item ${
                      action.tone === 'danger' ? 'mission-context-menu-item-danger' : ''
                    }`}
                    disabled={disabled}
                    onClick={() => runContextAction(action.id, selectedContextWaypoint)}
                  >
                    <span className="mission-context-menu-item-icon">{action.icon ?? '•'}</span>
                    <span className="mission-context-menu-item-copy">
                      <strong>{action.label}</strong>
                      {action.detail ? <span>{action.detail}</span> : null}
                    </span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      ) : null}
    </>
  )
}
