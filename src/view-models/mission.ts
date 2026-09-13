import { validateWaypointField, type PlannedWaypoint } from './missionPlanning'
import type {
  MissionDiffFieldDiff,
  GroundStationState,
  MissionDiffState,
  MissionSnapshot,
  MissionWaypoint,
  NavItem,
} from '../types/ground-station'

export interface MissionWaypointDraft {
  lat?: string
  lon?: string
  alt?: string
  action?: string
  acceptanceRadius?: string
  type?: MissionWaypoint['type']
}

export interface MissionStagingSummary {
  tone: 'good' | 'warn' | 'info'
  label: string
  detail: string
}

function resolveMissionPlanName(
  currentPlanName: string,
  waypointCount: number,
  source: 'local' | 'vehicle' = 'local',
) {
  if (waypointCount === 0) {
    return 'No mission loaded'
  }

  if (currentPlanName && currentPlanName !== 'No mission loaded') {
    return currentPlanName
  }

  return source === 'vehicle'
    ? `Vehicle mission · ${waypointCount} item(s)`
    : `Local mission · ${waypointCount} item(s)`
}

function withMissionGuard(
  state: GroundStationState,
  reason: GroundStationState['missionGuard']['reason'],
  title: string,
  detail: string,
  pendingPage: NavItem | null = null,
): GroundStationState {
  return {
    ...state,
    missionGuard: {
      active: true,
      reason,
      pendingPage,
      title,
      detail,
    },
  }
}

type MissionActionLevel = 'info' | 'good' | 'warn'

function makeMissionTimeLabel() {
  return new Date().toLocaleTimeString('en-US', { hour12: false })
}

function buildMissionTimelineEntry(text: string, level: MissionActionLevel = 'info') {
  return {
    id: `mission-${Date.now()}`,
    time: makeMissionTimeLabel(),
    level,
    text,
  } as const
}

function buildMissionLogEntry(text: string, level: 'info' | 'warn' | 'error' = 'info') {
  return {
    id: `mission-log-${Date.now()}`,
    time: makeMissionTimeLabel(),
    level,
    source: 'mission',
    text,
  } as const
}

function withMissionFeedback(
  state: GroundStationState,
  mission: GroundStationState['mission'],
  missionSyncLabel: string,
  logText: string,
) {
  const missionWithResolvedName = {
    ...mission,
    planName: resolveMissionPlanName(mission.planName, mission.waypoints.length, 'local'),
  }

  return {
    ...state,
    waypointCount: missionWithResolvedName.waypoints.length,
    mission: missionWithResolvedName,
    missionFeedback: {
      status: 'idle' as const,
      label: 'Mission flow idle',
      detail: 'Local mission edits staged. Validate or upload to continue.',
      updatedAt: '--:--:--',
    },
    missionSyncLabel,
    missionValidation: {
      status: 'idle' as const,
      summary: 'Mission changed locally. Validate before upload.',
      checkedAt: '--:--:--',
      items: [
        {
          level: 'info' as const,
          text: 'Local mission changed. Re-run Validate before upload to refresh structural checks.',
        },
      ],
    },
    missionDiff: {
      status: 'idle' as const,
      summary: 'Download a vehicle mission to compare it against local staging.',
      comparedAt: '--:--:--',
      canRestore: false,
      rows: [],
      items: [
        {
          level: 'info' as const,
          text: 'The diff summary resets after local mission edits. Download again to compare the latest vehicle plan.',
        },
      ],
    },
    timeline: [buildMissionTimelineEntry(missionSyncLabel), ...state.timeline].slice(0, 6),
    console: {
      ...state.console,
      logs: [buildMissionLogEntry(logText), ...state.console.logs].slice(0, 8),
    },
  }
}

function reindexMissionWaypoints(
  waypoints: MissionWaypoint[],
  currentWaypointId: string,
): MissionWaypoint[] {
  let activeAssigned = false

  return waypoints.map((waypoint, index) => {
    let status = waypoint.status

    if (waypoint.id === currentWaypointId) {
      status = 'active'
      activeAssigned = true
    } else if (status === 'active') {
      status = 'queued'
    }

    return {
      ...waypoint,
      index: index + 1,
      status,
    }
  }).map((waypoint, index) => {
    if (activeAssigned || waypoint.status !== 'active') {
      return waypoint
    }

    return index === 0 ? { ...waypoint, status: 'active' } : waypoint
  })
}

function clampReferenceWaypoint(
  waypoints: MissionWaypoint[],
  requestedWaypointId: string,
) {
  return waypoints.find((waypoint) => waypoint.id === requestedWaypointId) ?? waypoints[0]
}

function distanceToMissionSegmentSquared(
  point: [number, number],
  start: [number, number],
  end: [number, number],
) {
  const [px, py] = point
  const [x1, y1] = start
  const [x2, y2] = end
  const dx = x2 - x1
  const dy = y2 - y1

  if (dx === 0 && dy === 0) {
    return (px - x1) ** 2 + (py - y1) ** 2
  }

  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)))
  const projectionX = x1 + t * dx
  const projectionY = y1 + t * dy
  return (px - projectionX) ** 2 + (py - projectionY) ** 2
}

export function resolveMissionMapInsertAfterWaypoint(
  state: GroundStationState,
  lat: number,
  lon: number,
) {
  const waypoints = state.mission.waypoints
  if (waypoints.length === 0) {
    return null
  }

  if (waypoints.length === 1) {
    return waypoints[0]?.id ?? null
  }

  let bestWaypointId: string | null = waypoints[0]?.id ?? null
  let bestDistance = Number.POSITIVE_INFINITY

  for (let index = 0; index < waypoints.length - 1; index += 1) {
    const start = waypoints[index]
    const end = waypoints[index + 1]
    if (!start || !end) {
      continue
    }

    const distance = distanceToMissionSegmentSquared(
      [lon, lat],
      [start.lon, start.lat],
      [end.lon, end.lat],
    )

    if (distance < bestDistance) {
      bestDistance = distance
      bestWaypointId = start.id
    }
  }

  return bestWaypointId
}

export function shouldAllowDirectWaypointDrag(
  planningMode: 'browse' | 'add-after' | 'insert-on-route' | 'move-selected' | 'move-selection' | 'box-select' | 'place-pattern',
  selectedWaypointId: string,
  hitWaypointId?: string,
) {
  if (!hitWaypointId || selectedWaypointId !== hitWaypointId) {
    return false
  }

  return planningMode === 'browse' || planningMode === 'move-selected'
}

export function shouldShowMissionWaypointHoverActions(
  planningMode: 'browse' | 'add-after' | 'insert-on-route' | 'move-selected' | 'move-selection' | 'box-select' | 'place-pattern',
  hoveredWaypointId?: string,
) {
  if (!hoveredWaypointId) {
    return false
  }

  return planningMode === 'browse'
}

export type MissionWaypointActionId =
  | 'focus-selected'
  | 'add-after'
  | 'duplicate'
  | 'apply-local-edit'
  | 'reset-draft'
  | 'move-up'
  | 'move-down'
  | 'delete'

export type MissionWaypointActionSurface = 'hover' | 'context-menu'
export type MissionWaypointActionGroup = 'navigate' | 'edit' | 'order' | 'danger'

export interface MissionWaypointAction {
  id: MissionWaypointActionId
  label: string
  icon?: string
  ariaLabel?: string
  detail?: string
  group: MissionWaypointActionGroup
  tone: 'default' | 'danger'
}

interface MissionWaypointActionDefinition extends MissionWaypointAction {
  surfaces: MissionWaypointActionSurface[]
}

const MISSION_WAYPOINT_ACTIONS: MissionWaypointActionDefinition[] = [
  {
    id: 'focus-selected',
    label: 'Focus Selected',
    icon: '⌖',
    ariaLabel: 'Center map on selected waypoint',
    detail: 'Center the map on this waypoint',
    group: 'navigate',
    tone: 'default',
    surfaces: ['context-menu'],
  },
  {
    id: 'add-after',
    label: 'Add After',
    icon: '+',
    ariaLabel: 'Add waypoint after hovered item',
    detail: 'Insert a waypoint after this item',
    group: 'edit',
    tone: 'default',
    surfaces: ['hover', 'context-menu'],
  },
  {
    id: 'duplicate',
    label: 'Duplicate',
    icon: '⧉',
    ariaLabel: 'Duplicate hovered waypoint',
    detail: 'Clone this waypoint and append it after the current item',
    group: 'edit',
    tone: 'default',
    surfaces: ['hover', 'context-menu'],
  },
  {
    id: 'apply-local-edit',
    label: 'Apply Local Edit',
    icon: '✓',
    ariaLabel: 'Apply the local draft to the selected waypoint',
    detail: 'Commit the current detail-panel draft to this waypoint',
    group: 'edit',
    tone: 'default',
    surfaces: ['context-menu'],
  },
  {
    id: 'reset-draft',
    label: 'Reset Draft to Stored',
    icon: '↺',
    detail: 'Discard unsaved draft changes for this waypoint',
    group: 'edit',
    tone: 'default',
    surfaces: ['context-menu'],
  },
  {
    id: 'move-up',
    label: 'Move Up',
    icon: '↑',
    detail: 'Shift this waypoint earlier in the route order',
    group: 'order',
    tone: 'default',
    surfaces: ['context-menu'],
  },
  {
    id: 'move-down',
    label: 'Move Down',
    icon: '↓',
    detail: 'Shift this waypoint later in the route order',
    group: 'order',
    tone: 'default',
    surfaces: ['context-menu'],
  },
  {
    id: 'delete',
    label: 'Delete',
    icon: '×',
    ariaLabel: 'Delete hovered waypoint',
    detail: 'Remove this waypoint from the local mission draft',
    group: 'danger',
    tone: 'danger',
    surfaces: ['hover', 'context-menu'],
  },
]

export function getMissionWaypointActions(surface: MissionWaypointActionSurface): MissionWaypointAction[] {
  return MISSION_WAYPOINT_ACTIONS.filter((action) => action.surfaces.includes(surface)).map(
    ({ surfaces: _surfaces, ...action }) => action,
  )
}

const EMPTY_WAYPOINT_SENTINEL: MissionWaypoint = {
  id: '__empty__',
  index: 0,
  type: 'WAYPOINT',
  lat: 0,
  lon: 0,
  alt: 0,
  action: '',
  status: 'queued',
  acceptanceRadius: 0,
  etaSec: 0,
}

export function selectMissionWaypoint(
  mission: MissionSnapshot,
  selectedWaypointId: string,
): MissionWaypoint {
  return (
    mission.waypoints.find((waypoint) => waypoint.id === selectedWaypointId) ??
    mission.waypoints[0] ??
    EMPTY_WAYPOINT_SENTINEL
  )
}

function toFiniteNumber(value: string | undefined, fallback: number) {
  if (value == null) {
    return fallback
  }

  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

export function applyMissionWaypointEdit(
  state: GroundStationState,
  waypointId: string,
  draft: MissionWaypointDraft,
): GroundStationState {
  const targetWaypoint = state.mission.waypoints.find((waypoint) => waypoint.id === waypointId)
  if (!targetWaypoint) {
    return state
  }

  const updatedWaypoints = state.mission.waypoints.map((waypoint) =>
    waypoint.id === waypointId
      ? {
          ...waypoint,
          lat: toFiniteNumber(draft.lat, waypoint.lat),
          lon: toFiniteNumber(draft.lon, waypoint.lon),
          alt: toFiniteNumber(draft.alt, waypoint.alt),
          action: draft.action !== undefined ? draft.action : waypoint.action,
          acceptanceRadius: toFiniteNumber(draft.acceptanceRadius, waypoint.acceptanceRadius),
          type: draft.type ?? waypoint.type,
        }
      : waypoint,
  )

  const updatedWaypoint = updatedWaypoints.find((waypoint) => waypoint.id === waypointId) ?? targetWaypoint
  const label = `Waypoint ${updatedWaypoint.index} edited locally`
  return withMissionFeedback(
    state,
    {
      ...state.mission,
      syncState: 'dirty',
      activeCommand:
        state.mission.currentWaypointId === waypointId ? updatedWaypoint.action : state.mission.activeCommand,
      waypoints: updatedWaypoints,
    },
    label,
    `${label}: ${updatedWaypoint.type} @ ${updatedWaypoint.lat.toFixed(5)}, ${updatedWaypoint.lon.toFixed(5)}`,
  )
}

export function addMissionWaypoint(
  state: GroundStationState,
  afterWaypointId: string,
): GroundStationState {
  const referenceWaypoint = clampReferenceWaypoint(state.mission.waypoints, afterWaypointId)
  if (!referenceWaypoint) {
    return state
  }

  const insertIndex = state.mission.waypoints.findIndex((waypoint) => waypoint.id === referenceWaypoint.id) + 1
  const newWaypoint: MissionWaypoint = {
    id: `wp-${Date.now()}`,
    index: insertIndex + 1,
    type: 'WAYPOINT',
    lat: Number((referenceWaypoint.lat + 0.00035).toFixed(5)),
    lon: Number((referenceWaypoint.lon + 0.00035).toFixed(5)),
    alt: referenceWaypoint.alt,
    action: 'New mission item',
    status: 'queued',
    acceptanceRadius: referenceWaypoint.acceptanceRadius,
    etaSec: referenceWaypoint.etaSec + 45,
  }

  const nextWaypoints = [...state.mission.waypoints]
  nextWaypoints.splice(insertIndex, 0, newWaypoint)
  const reindexed = reindexMissionWaypoints(nextWaypoints, state.mission.currentWaypointId)
  const label = `Waypoint added locally after item ${referenceWaypoint.index}`

  return withMissionFeedback(
    state,
    {
      ...state.mission,
      syncState: 'dirty',
      waypoints: reindexed,
    },
    label,
    `${label}: ${newWaypoint.type} @ ${newWaypoint.lat.toFixed(5)}, ${newWaypoint.lon.toFixed(5)}`,
  )
}

export function addMissionWaypointAt(
  state: GroundStationState,
  afterWaypointId: string,
  lat: number,
  lon: number,
): GroundStationState {
  const reference = clampReferenceWaypoint(state.mission.waypoints, afterWaypointId)
  return insertMissionWaypoints(state, afterWaypointId, [{ lat, lon, alt: reference?.alt ?? 50 }])
}

export function removeMissionWaypoint(
  state: GroundStationState,
  waypointId: string,
): GroundStationState {
  const targetWaypoint = state.mission.waypoints.find((waypoint) => waypoint.id === waypointId)
  if (!targetWaypoint) {
    return state
  }

  const remainingWaypoints = state.mission.waypoints.filter((waypoint) => waypoint.id !== waypointId)
  const nextCurrentWaypointId =
    state.mission.currentWaypointId === waypointId
      ? remainingWaypoints.find((waypoint) => waypoint.status !== 'complete')?.id ?? remainingWaypoints[0]?.id ?? ''
      : state.mission.currentWaypointId

  const reindexed = reindexMissionWaypoints(remainingWaypoints, nextCurrentWaypointId)
  const activeWaypoint = reindexed.find((waypoint) => waypoint.id === nextCurrentWaypointId)
  const label = `Waypoint ${targetWaypoint.index} removed locally`

  return withMissionFeedback(
    state,
    {
      ...state.mission,
      syncState: 'dirty',
      currentWaypointId: nextCurrentWaypointId,
      activeCommand: activeWaypoint?.action ?? state.mission.activeCommand,
      waypoints: reindexed,
    },
    label,
    label,
  )
}

export function moveMissionWaypoint(
  state: GroundStationState,
  waypointId: string,
  direction: 'up' | 'down',
): GroundStationState {
  const currentIndex = state.mission.waypoints.findIndex((waypoint) => waypoint.id === waypointId)
  if (currentIndex < 0) {
    return state
  }

  const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1
  if (targetIndex < 0 || targetIndex >= state.mission.waypoints.length) {
    return state
  }

  const reordered = [...state.mission.waypoints]
  const [waypoint] = reordered.splice(currentIndex, 1)
  reordered.splice(targetIndex, 0, waypoint)

  const reindexed = reindexMissionWaypoints(reordered, state.mission.currentWaypointId)
  const movedWaypoint = reindexed.find((item) => item.id === waypointId) ?? waypoint
  const label = `Waypoint ${movedWaypoint.index} reordered locally`

  return withMissionFeedback(
    state,
    {
      ...state.mission,
      syncState: 'dirty',
      waypoints: reindexed,
    },
    label,
    `${label}: moved ${direction}`,
  )
}

export function moveMissionWaypointTo(
  state: GroundStationState,
  waypointId: string,
  lat: number,
  lon: number,
): GroundStationState {
  const targetWaypoint = state.mission.waypoints.find((waypoint) => waypoint.id === waypointId)
  if (!targetWaypoint) {
    return state
  }

  const updatedWaypoints = state.mission.waypoints.map((waypoint) =>
    waypoint.id === waypointId
      ? {
          ...waypoint,
          lat: Number(lat.toFixed(5)),
          lon: Number(lon.toFixed(5)),
        }
      : waypoint,
  )

  const movedWaypoint = updatedWaypoints.find((waypoint) => waypoint.id === waypointId) ?? targetWaypoint
  const label = `Waypoint ${movedWaypoint.index} repositioned from map`

  return withMissionFeedback(
    state,
    {
      ...state.mission,
      syncState: 'dirty',
      waypoints: updatedWaypoints,
    },
    label,
    `${label}: ${movedWaypoint.lat.toFixed(5)}, ${movedWaypoint.lon.toFixed(5)}`,
  )
}

export function removeMissionWaypoints(
  state: GroundStationState,
  waypointIds: string[],
): GroundStationState {
  const uniqueIds = Array.from(new Set(waypointIds))
  if (uniqueIds.length === 0) {
    return state
  }

  const removableIds =
    uniqueIds.length >= state.mission.waypoints.length
      ? uniqueIds.slice(0, uniqueIds.length - 1)
      : uniqueIds

  if (removableIds.length === 0) {
    return state
  }

  const remainingWaypoints = state.mission.waypoints.filter((waypoint) => !removableIds.includes(waypoint.id))
  const nextCurrentWaypointId =
    remainingWaypoints.find((waypoint) => waypoint.status !== 'complete')?.id ??
    remainingWaypoints[0]?.id ??
    ''
  const reindexed = reindexMissionWaypoints(remainingWaypoints, nextCurrentWaypointId)
  const activeWaypoint = reindexed.find((waypoint) => waypoint.id === nextCurrentWaypointId)
  const label = `${removableIds.length} waypoints removed locally`

  return withMissionFeedback(
    state,
    {
      ...state.mission,
      syncState: 'dirty',
      currentWaypointId: nextCurrentWaypointId,
      activeCommand: activeWaypoint?.action ?? state.mission.activeCommand,
      waypoints: reindexed,
    },
    label,
    label,
  )
}

export function offsetMissionWaypointAltitude(
  state: GroundStationState,
  waypointIds: string[],
  deltaAlt: number,
): GroundStationState {
  const uniqueIds = new Set(waypointIds)
  if (uniqueIds.size === 0 || deltaAlt === 0) {
    return state
  }

  const updatedWaypoints = state.mission.waypoints.map((waypoint) =>
    uniqueIds.has(waypoint.id)
      ? {
          ...waypoint,
          alt: Math.max(0, Number((waypoint.alt + deltaAlt).toFixed(1))),
        }
      : waypoint,
  )

  const label = `${uniqueIds.size} waypoints altitude ${deltaAlt > 0 ? 'raised' : 'lowered'} locally`

  return withMissionFeedback(
    state,
    {
      ...state.mission,
      syncState: 'dirty',
      waypoints: updatedWaypoints,
    },
    label,
    `${label} by ${Math.abs(deltaAlt).toFixed(0)} m`,
  )
}

export function moveMissionWaypointSelectionTo(
  state: GroundStationState,
  waypointIds: string[],
  targetLat: number,
  targetLon: number,
): GroundStationState {
  const selectedWaypoints = state.mission.waypoints.filter((waypoint) => waypointIds.includes(waypoint.id))
  if (selectedWaypoints.length === 0) {
    return state
  }

  const centroidLat =
    selectedWaypoints.reduce((sum, waypoint) => sum + waypoint.lat, 0) / selectedWaypoints.length
  const centroidLon =
    selectedWaypoints.reduce((sum, waypoint) => sum + waypoint.lon, 0) / selectedWaypoints.length
  const deltaLat = targetLat - centroidLat
  const deltaLon = targetLon - centroidLon

  const selectedIdSet = new Set(waypointIds)
  const updatedWaypoints = state.mission.waypoints.map((waypoint) =>
    selectedIdSet.has(waypoint.id)
      ? {
          ...waypoint,
          lat: Number((waypoint.lat + deltaLat).toFixed(5)),
          lon: Number((waypoint.lon + deltaLon).toFixed(5)),
        }
      : waypoint,
  )

  const label = `${selectedWaypoints.length} selected waypoints moved together`

  return withMissionFeedback(
    state,
    {
      ...state.mission,
      syncState: 'dirty',
      waypoints: updatedWaypoints,
    },
    label,
    `${label} to ${targetLat.toFixed(5)}, ${targetLon.toFixed(5)}`,
  )
}

export function duplicateMissionWaypoint(
  state: GroundStationState,
  waypointId: string,
): GroundStationState {
  const sourceWaypoint = state.mission.waypoints.find((waypoint) => waypoint.id === waypointId)
  if (!sourceWaypoint) {
    return state
  }

  const insertIndex = state.mission.waypoints.findIndex((waypoint) => waypoint.id === waypointId) + 1
  const duplicatedWaypoint: MissionWaypoint = {
    ...sourceWaypoint,
    id: `wp-${Date.now()}`,
    index: insertIndex + 1,
    lat: Number((sourceWaypoint.lat + 0.0002).toFixed(5)),
    lon: Number((sourceWaypoint.lon + 0.0002).toFixed(5)),
    status: sourceWaypoint.status === 'active' ? 'queued' : sourceWaypoint.status,
  }

  const nextWaypoints = [...state.mission.waypoints]
  nextWaypoints.splice(insertIndex, 0, duplicatedWaypoint)
  const reindexed = reindexMissionWaypoints(nextWaypoints, state.mission.currentWaypointId)
  const label = `Waypoint ${sourceWaypoint.index} duplicated locally`

  return withMissionFeedback(
    state,
    {
      ...state.mission,
      syncState: 'dirty',
      waypoints: reindexed,
    },
    label,
    `${label}: ${duplicatedWaypoint.type} @ ${duplicatedWaypoint.lat.toFixed(5)}, ${duplicatedWaypoint.lon.toFixed(5)}`,
  )
}

export function buildMissionStagingSummary(
  state: GroundStationState,
): MissionStagingSummary {
  if (state.mission.syncState === 'dirty') {
    return {
      tone: 'warn',
      label: 'Local mission changes unsaved',
      detail: 'Upload mission to vehicle and wait for ack before arming.',
    }
  }

  if (state.mission.syncState === 'pending') {
    return {
      tone: 'info',
      label: 'Mission transfer in progress',
      detail: state.missionTransfer.phase,
    }
  }

  return {
    tone: 'good',
    label: 'Mission staging synced',
    detail: 'Local plan matches the latest confirmed vehicle mission.',
  }
}

function missionWaypointSignature(waypoint: MissionWaypoint) {
  return [
    waypoint.type,
    waypoint.lat.toFixed(5),
    waypoint.lon.toFixed(5),
    waypoint.alt.toFixed(0),
    waypoint.action.trim(),
    waypoint.acceptanceRadius.toFixed(0),
  ].join('|')
}

function missionWaypointLabel(waypoint: MissionWaypoint | undefined) {
  if (!waypoint) {
    return '—'
  }

  return `${waypoint.type} @ ${waypoint.alt.toFixed(0)} m / ${waypoint.acceptanceRadius.toFixed(0)} m`
}

function buildMissionFieldDiffs(
  localWaypoint: MissionWaypoint,
  vehicleWaypoint: MissionWaypoint,
): MissionDiffFieldDiff[] {
  const candidates: MissionDiffFieldDiff[] = [
    {
      key: 'type',
      label: 'Type',
      localValue: localWaypoint.type,
      vehicleValue: vehicleWaypoint.type,
    },
    {
      key: 'lat',
      label: 'Latitude',
      localValue: localWaypoint.lat.toFixed(5),
      vehicleValue: vehicleWaypoint.lat.toFixed(5),
    },
    {
      key: 'lon',
      label: 'Longitude',
      localValue: localWaypoint.lon.toFixed(5),
      vehicleValue: vehicleWaypoint.lon.toFixed(5),
    },
    {
      key: 'alt',
      label: 'Altitude',
      localValue: `${localWaypoint.alt.toFixed(0)} m`,
      vehicleValue: `${vehicleWaypoint.alt.toFixed(0)} m`,
    },
    {
      key: 'action',
      label: 'Action',
      localValue: localWaypoint.action.trim() || '—',
      vehicleValue: vehicleWaypoint.action.trim() || '—',
    },
    {
      key: 'acceptanceRadius',
      label: 'Acceptance',
      localValue: `${localWaypoint.acceptanceRadius.toFixed(0)} m`,
      vehicleValue: `${vehicleWaypoint.acceptanceRadius.toFixed(0)} m`,
    },
  ]

  return candidates.filter((candidate) => candidate.localValue !== candidate.vehicleValue)
}

function makeMissionDiffTimeLabel() {
  return new Date().toLocaleTimeString('en-US', { hour12: false })
}

export function buildMissionDiffSummary(
  localWaypoints: MissionWaypoint[],
  vehicleWaypoints: MissionWaypoint[],
): MissionDiffState {
  const items: MissionDiffState['items'] = []
  const rows: MissionDiffState['rows'] = []

  if (localWaypoints.length !== vehicleWaypoints.length) {
    items.push({
      level: 'warn',
      text: `Waypoint count changed from ${localWaypoints.length} local item(s) to ${vehicleWaypoints.length} vehicle item(s).`,
    })
  }

  const changedRows = []
  const compareCount = Math.max(localWaypoints.length, vehicleWaypoints.length)

  for (let index = 0; index < compareCount; index += 1) {
    const localWaypoint = localWaypoints[index]
    const vehicleWaypoint = vehicleWaypoints[index]

    if (!localWaypoint && vehicleWaypoint) {
      rows.push({
        index: index + 1,
        status: 'vehicle-only',
        localLabel: '—',
        vehicleLabel: missionWaypointLabel(vehicleWaypoint),
        fieldDiffs: [],
      })
      continue
    }

    if (localWaypoint && !vehicleWaypoint) {
      rows.push({
        index: index + 1,
        status: 'local-only',
        localLabel: missionWaypointLabel(localWaypoint),
        vehicleLabel: '—',
        fieldDiffs: [],
      })
      continue
    }

    if (!localWaypoint || !vehicleWaypoint) {
      continue
    }

    if (missionWaypointSignature(localWaypoint) !== missionWaypointSignature(vehicleWaypoint)) {
      const fieldDiffs = buildMissionFieldDiffs(localWaypoint, vehicleWaypoint)
      changedRows.push({
        index: index + 1,
        local: localWaypoint,
        vehicle: vehicleWaypoint,
      })

      rows.push({
        index: index + 1,
        status: 'changed',
        localLabel: missionWaypointLabel(localWaypoint),
        vehicleLabel: missionWaypointLabel(vehicleWaypoint),
        fieldDiffs,
      })
      continue
    }

    rows.push({
      index: index + 1,
      status: 'same',
      localLabel: missionWaypointLabel(localWaypoint),
      vehicleLabel: missionWaypointLabel(vehicleWaypoint),
      fieldDiffs: [],
    })
  }

  changedRows.slice(0, 3).forEach(({ index, local, vehicle }) => {
    items.push({
      level: 'warn',
      text: `Waypoint ${index} changed from ${local.type} @ ${local.alt.toFixed(0)} m to ${vehicle.type} @ ${vehicle.alt.toFixed(0)} m.`,
    })
  })

  if (changedRows.length > 3) {
    items.push({
      level: 'info',
      text: `${changedRows.length - 3} additional waypoint difference(s) were omitted from the preview.`,
    })
  }

  if (items.length === 0) {
    items.push({
      level: 'info',
      text: `Vehicle mission matches the ${vehicleWaypoints.length}-item local staging plan.`,
    })

    return {
      status: 'same',
      summary: 'Downloaded vehicle mission matches local staging',
      comparedAt: makeMissionDiffTimeLabel(),
      canRestore: false,
      rows,
      items,
    }
  }

  items.push({
    level: 'info',
    text: 'Review changed local edits before replacing them with the downloaded vehicle mission.',
  })

  return {
    status: 'changed',
    summary: 'Downloaded vehicle mission differs from local staging',
    comparedAt: makeMissionDiffTimeLabel(),
    canRestore: true,
    rows,
    items,
  }
}

export function createMissionDownloadGuard(state: GroundStationState): GroundStationState {
  return withMissionGuard(
    state,
    'download-overwrite',
    'Local mission edits are not uploaded',
    'Downloading from vehicle now will overwrite the staged local mission. Confirm download only if you want to discard local edits.',
  )
}

export function createMissionLeavePageGuard(
  state: GroundStationState,
  pendingPage: NavItem,
): GroundStationState {
  return withMissionGuard(
    state,
    'leave-page',
    'Mission edits are still local',
    `Leave Mission for ${pendingPage} and keep working later, or upload mission first if you want the vehicle to match the staged plan.`,
    pendingPage,
  )
}

export function clearMissionGuard(state: GroundStationState): GroundStationState {
  return {
    ...state,
    missionGuard: {
      active: false,
      reason: 'none',
      pendingPage: null,
      title: 'No pending mission guard',
      detail: '',
    },
  }
}

interface PlotPointSource {
  lat: number
  lon: number
}

export interface MissionPlotMarker {
  id: string
  label: string
  x: number
  y: number
  tone: 'vehicle' | 'home' | 'active' | 'complete' | 'queued'
  selected?: boolean
  waypoint?: MissionWaypoint
}

export interface MissionPlotModel {
  trailPath: string
  routePath: string
  guidancePath: string | null
  headingPath: string
  targetBearingPath: string
  homeMarker: MissionPlotMarker | null
  vehicleMarker: MissionPlotMarker
  activeWaypointMarker: MissionPlotMarker | null
  waypointMarkers: MissionPlotMarker[]
  mapFooterLabel: string
}

function projectMeters(lat: number, lon: number, originLat: number, originLon: number) {
  const latScale = 110_540
  const lonScale = 111_320 * Math.cos((originLat * Math.PI) / 180)

  return {
    x: (lon - originLon) * lonScale,
    y: (lat - originLat) * latScale,
  }
}

function buildBounds(points: Array<{ x: number; y: number }>) {
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)

  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  }
}

function normalizePoint(
  point: { x: number; y: number },
  bounds: ReturnType<typeof buildBounds>,
  paddingPercent: number,
) {
  const width = Math.max(bounds.maxX - bounds.minX, 1)
  const height = Math.max(bounds.maxY - bounds.minY, 1)
  const innerWidth = 100 - paddingPercent * 2
  const innerHeight = 100 - paddingPercent * 2

  return {
    x: paddingPercent + ((point.x - bounds.minX) / width) * innerWidth,
    y: 100 - (paddingPercent + ((point.y - bounds.minY) / height) * innerHeight),
  }
}

function buildPath(points: Array<{ x: number; y: number }>) {
  if (points.length === 0) {
    return ''
  }

  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(' ')
}

function buildVectorPath(
  origin: { x: number; y: number },
  bearingDeg: number,
  lengthPercent: number,
) {
  const radians = ((bearingDeg - 90) * Math.PI) / 180
  const endpoint = {
    x: origin.x + Math.cos(radians) * lengthPercent,
    y: origin.y + Math.sin(radians) * lengthPercent,
  }

  return buildPath([origin, endpoint])
}

function buildHomeSource(state: GroundStationState): PlotPointSource | null {
  if (state.gps.homeValid && state.gps.homeLat != null && state.gps.homeLon != null) {
    return {
      lat: state.gps.homeLat,
      lon: state.gps.homeLon,
    }
  }

  const takeoffWaypoint = state.mission.waypoints.find((waypoint) => waypoint.type === 'TAKEOFF')
  if (takeoffWaypoint) {
    return takeoffWaypoint
  }

  return state.mission.waypoints[0] ?? null
}

export function buildMissionPlotModel(
  state: GroundStationState,
  selectedWaypointId: string,
): MissionPlotModel {
  const selectedWaypoint = selectMissionWaypoint(state.mission, selectedWaypointId)
  const activeWaypoint =
    state.mission.waypoints.find((waypoint) => waypoint.id === state.mission.currentWaypointId) ??
    selectedWaypoint
  const homeSource = buildHomeSource(state)

  const geoSources: PlotPointSource[] = [
    { lat: state.gps.lat, lon: state.gps.lon },
    ...state.gps.track,
    ...state.mission.waypoints.map((waypoint) => ({ lat: waypoint.lat, lon: waypoint.lon })),
  ]

  if (homeSource) {
    geoSources.push(homeSource)
  }

  const originLat = geoSources.reduce((sum, point) => sum + point.lat, 0) / geoSources.length
  const originLon = geoSources.reduce((sum, point) => sum + point.lon, 0) / geoSources.length

  const vehiclePoint = projectMeters(state.gps.lat, state.gps.lon, originLat, originLon)
  const waypointPoints = state.mission.waypoints.map((waypoint) => ({
    waypoint,
    ...projectMeters(waypoint.lat, waypoint.lon, originLat, originLon),
  }))
  const trailPoints = state.gps.track.map((point) => projectMeters(point.lat, point.lon, originLat, originLon))
  const homePoint = homeSource
    ? projectMeters(homeSource.lat, homeSource.lon, originLat, originLon)
    : null

  const bounds = buildBounds([
    vehiclePoint,
    ...trailPoints,
    ...waypointPoints,
    ...(homePoint ? [homePoint] : []),
  ])

  const waypointMarkers = waypointPoints.map(({ waypoint, x, y }) => {
    const normalized = normalizePoint({ x, y }, bounds, 8)

    return {
      id: waypoint.id,
      label: `${waypoint.index}`,
      x: normalized.x,
      y: normalized.y,
      tone:
        waypoint.status === 'active'
          ? 'active'
          : waypoint.status === 'complete'
            ? 'complete'
            : 'queued',
      selected: waypoint.id === selectedWaypoint.id,
      waypoint,
    } satisfies MissionPlotMarker
  })

  const routePath = buildPath(waypointMarkers.map(({ x, y }) => ({ x, y })))
  const trailPath = buildPath(
    trailPoints.map((point) => normalizePoint(point, bounds, 8)),
  )
  const activeWaypointMarker =
    waypointMarkers.find((marker) => marker.id === activeWaypoint?.id) ?? null
  const vehicleMarkerPoint = normalizePoint(vehiclePoint, bounds, 8)
  const vehicleMarker: MissionPlotMarker = {
    id: 'vehicle',
    label: 'V',
    x: vehicleMarkerPoint.x,
    y: vehicleMarkerPoint.y,
    tone: 'vehicle',
  }
  const homeMarker =
    homePoint == null
      ? null
      : ({
          id: 'home',
          label: 'H',
          ...normalizePoint(homePoint, bounds, 8),
          tone: 'home',
        } satisfies MissionPlotMarker)

  const guidancePath =
    activeWaypointMarker == null
      ? null
      : buildPath([
          { x: vehicleMarker.x, y: vehicleMarker.y },
          { x: activeWaypointMarker.x, y: activeWaypointMarker.y },
        ])
  const headingPath = buildVectorPath(vehicleMarker, state.flight.headingDeg, 10)
  const targetBearingPath = buildVectorPath(
    vehicleMarker,
    state.mission.guidance.targetBearingDeg,
    13,
  )

  return {
    trailPath,
    routePath,
    guidancePath,
    headingPath,
    targetBearingPath,
    homeMarker,
    vehicleMarker,
    activeWaypointMarker,
    waypointMarkers,
    mapFooterLabel: `Home ${state.gps.homeValid ? 'set' : 'estimated'} / Vehicle ${state.vehicle.mode}`,
  }
}

export function insertMissionWaypoints(
  state: GroundStationState,
  afterWaypointId: string,
  points: PlannedWaypoint[],
): GroundStationState {
  if (state.missionTransfer.active || points.length === 0 || points.length > 100 ||
      points.some(point => ['lat', 'lon', 'alt'].some(field => validateWaypointField(field, String(point[field as keyof PlannedWaypoint]))))) return state
  const reference = clampReferenceWaypoint(state.mission.waypoints, afterWaypointId)
  const insertIndex = reference ? state.mission.waypoints.findIndex(point => point.id === reference.id) + 1 : 0
  const added: MissionWaypoint[] = points.map((point, index) => ({
    ...point, id: `wp-${crypto.randomUUID()}`, index: insertIndex + index + 1,
    type: 'WAYPOINT', action: 'Map planned item', status: 'queued',
    acceptanceRadius: reference?.acceptanceRadius ?? 5, etaSec: 0,
  }))
  const waypoints = [...state.mission.waypoints]
  waypoints.splice(insertIndex, 0, ...added)
  const label = `${added.length} waypoint${added.length === 1 ? '' : 's'} added to the local mission`
  return withMissionFeedback(state, {
    ...state.mission, syncState: 'dirty',
    waypoints: reindexMissionWaypoints(waypoints, state.mission.currentWaypointId),
  }, label, label)
}
