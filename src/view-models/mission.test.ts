import { describe, expect, it } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import {
  addMissionWaypoint,
  applyMissionWaypointEdit,
  buildMissionDiffSummary,
  clearMissionGuard,
  createMissionDownloadGuard,
  createMissionLeavePageGuard,
  buildMissionStagingSummary,
  buildMissionPlotModel,
  duplicateMissionWaypoint,
  getMissionWaypointActions,
  moveMissionWaypoint,
  removeMissionWaypoint,
  resolveMissionMapInsertAfterWaypoint,
  selectMissionWaypoint,
  shouldAllowDirectWaypointDrag,
  shouldShowMissionWaypointHoverActions,
} from './mission'

describe('mission view-models', () => {
  it('selects the requested mission waypoint and falls back to the first item', () => {
    const mission = groundStationStore.getSnapshot().mission

    expect(selectMissionWaypoint(mission, 'wp-4').id).toBe('wp-4')
    expect(selectMissionWaypoint(mission, 'missing-waypoint').id).toBe('wp-1')
  })

  it('resolves direct mission-map interactions without requiring toolbar mode switches', () => {
    const state = groundStationStore.getSnapshot()

    expect(resolveMissionMapInsertAfterWaypoint(state, 31.2317, 121.47495)).toBe('wp-3')
    expect(shouldAllowDirectWaypointDrag('browse', 'wp-4', 'wp-4')).toBe(true)
    expect(shouldAllowDirectWaypointDrag('move-selected', 'wp-4', 'wp-4')).toBe(true)
    expect(shouldAllowDirectWaypointDrag('box-select', 'wp-4', 'wp-4')).toBe(false)
    expect(shouldAllowDirectWaypointDrag('browse', 'wp-4', 'wp-3')).toBe(false)
    expect(shouldShowMissionWaypointHoverActions('browse', 'wp-4')).toBe(true)
    expect(shouldShowMissionWaypointHoverActions('move-selection', 'wp-4')).toBe(false)
    expect(shouldShowMissionWaypointHoverActions('browse', undefined)).toBe(false)
  })

  it('builds unified waypoint action definitions for hover shortcuts and context menus', () => {
    expect(getMissionWaypointActions('hover')).toMatchObject([
      {
        id: 'add-after',
        label: 'Add After',
        icon: '+',
        ariaLabel: 'Add waypoint after hovered item',
        group: 'edit',
        tone: 'default',
      },
      {
        id: 'duplicate',
        label: 'Duplicate',
        icon: '⧉',
        ariaLabel: 'Duplicate hovered waypoint',
        group: 'edit',
        tone: 'default',
      },
      {
        id: 'delete',
        label: 'Delete',
        icon: '×',
        ariaLabel: 'Delete hovered waypoint',
        group: 'danger',
        tone: 'danger',
      },
    ])

    expect(getMissionWaypointActions('context-menu').map((action) => action.id)).toEqual([
      'focus-selected',
      'add-after',
      'duplicate',
      'apply-local-edit',
      'reset-draft',
      'move-up',
      'move-down',
      'delete',
    ])
    expect(getMissionWaypointActions('context-menu').find((action) => action.id === 'focus-selected')).toMatchObject({
      label: 'Focus Selected',
      icon: '⌖',
      group: 'navigate',
      tone: 'default',
    })
    expect(getMissionWaypointActions('context-menu').find((action) => action.id === 'apply-local-edit')).toMatchObject({
      label: 'Apply Local Edit',
      icon: '✓',
      group: 'edit',
      tone: 'default',
    })
    expect(getMissionWaypointActions('context-menu').at(-1)?.tone).toBe('danger')
  })

  it('builds a mission plot model with route, vehicle, home, and active guidance points', () => {
    const state = {
      ...groundStationStore.getSnapshot(),
      gps: {
        ...groundStationStore.getSnapshot().gps,
        track: [
          { lat: 31.2312, lon: 121.4746 },
          { lat: 31.2318, lon: 121.4751 },
        ],
      },
      mission: {
        ...groundStationStore.getSnapshot().mission,
        currentWaypointId: 'wp-4',
      },
    }

    const model = buildMissionPlotModel(state, 'wp-4')

    expect(model.trailPath).toContain('M ')
    expect(model.trailPath).toContain(' L ')
    expect(model.routePath).toContain('M ')
    expect(model.routePath).toContain(' L ')
    expect(model.headingPath).toContain('M ')
    expect(model.targetBearingPath).toContain('L ')
    expect(model.homeMarker?.label).toBe('H')
    expect(model.vehicleMarker.label).toBe('V')
    expect(model.activeWaypointMarker?.label).toBe('4')
    expect(model.waypointMarkers).toHaveLength(state.mission.waypoints.length)
    expect(model.mapFooterLabel).toContain('Home')
    expect(model.mapFooterLabel).toContain('Vehicle')
    expect(model.vehicleMarker.x).toBeGreaterThanOrEqual(0)
    expect(model.vehicleMarker.x).toBeLessThanOrEqual(100)
    expect(model.vehicleMarker.y).toBeGreaterThanOrEqual(0)
    expect(model.vehicleMarker.y).toBeLessThanOrEqual(100)
  })

  it('falls back to the takeoff waypoint when home coordinates are invalid or not confirmed', () => {
    const state = groundStationStore.getSnapshot()
    const takeoffWaypoint = state.mission.waypoints.find((waypoint) => waypoint.type === 'TAKEOFF')

    expect(takeoffWaypoint).toBeDefined()

    const nextState = {
      ...state,
      gps: {
        ...state.gps,
        homeValid: false,
        homeLat: 0,
        homeLon: 0,
      },
    }

    const model = buildMissionPlotModel(nextState, 'wp-4')

    expect(model.homeMarker).not.toBeNull()
    expect(model.homeMarker?.label).toBe('H')
    expect(model.mapFooterLabel).toContain('Home estimated')

    const takeoffMarker = model.waypointMarkers.find((marker) => marker.label === '1')
    expect(takeoffMarker).toBeDefined()
    expect(model.homeMarker?.x).toBeCloseTo(takeoffMarker?.x ?? -1, 5)
    expect(model.homeMarker?.y).toBeCloseTo(takeoffMarker?.y ?? -1, 5)
  })

  it('applies a local waypoint edit and marks mission sync as dirty', () => {
    const baseState = groundStationStore.getSnapshot()
    const state = {
      ...baseState,
      mission: {
        ...baseState.mission,
        currentWaypointId: 'wp-4',
      },
    }

    const nextState = applyMissionWaypointEdit(state, 'wp-4', {
      lat: '31.24000',
      lon: '121.48000',
      alt: '92',
      action: 'Inspection offset line',
      acceptanceRadius: '14',
      type: 'LOITER',
    })

    const updatedWaypoint = nextState.mission.waypoints.find((waypoint) => waypoint.id === 'wp-4')

    expect(updatedWaypoint).toMatchObject({
      lat: 31.24,
      lon: 121.48,
      alt: 92,
      action: 'Inspection offset line',
      acceptanceRadius: 14,
      type: 'LOITER',
    })
    expect(nextState.mission.syncState).toBe('dirty')
    expect(nextState.missionSyncLabel).toContain('Waypoint 4 edited locally')
    expect(nextState.mission.activeCommand).toBe('Inspection offset line')
    expect(nextState.timeline[0]?.text).toContain('Waypoint 4 edited locally')
  })

  it('adds a new waypoint after the selected item and reindexes the mission', () => {
    const state = groundStationStore.getSnapshot()

    const nextState = addMissionWaypoint(state, 'wp-4')

    expect(nextState.mission.waypoints).toHaveLength(state.mission.waypoints.length + 1)
    expect(nextState.waypointCount).toBe(nextState.mission.waypoints.length)
    expect(nextState.mission.waypoints[4]).toMatchObject({
      index: 5,
      type: 'WAYPOINT',
      status: 'queued',
    })
    expect(nextState.mission.waypoints.map((waypoint) => waypoint.index)).toEqual(
      nextState.mission.waypoints.map((_, index) => index + 1),
    )
    expect(nextState.mission.syncState).toBe('dirty')
    expect(nextState.missionSyncLabel).toContain('Waypoint added locally')
  })

  it('removes a waypoint and keeps mission indexing contiguous', () => {
    const baseState = groundStationStore.getSnapshot()
    const state = {
      ...baseState,
      mission: {
        ...baseState.mission,
        currentWaypointId: 'wp-4',
      },
    }

    const nextState = removeMissionWaypoint(state, 'wp-4')

    expect(nextState.mission.waypoints).toHaveLength(state.mission.waypoints.length - 1)
    expect(nextState.waypointCount).toBe(nextState.mission.waypoints.length)
    expect(nextState.mission.waypoints.find((waypoint) => waypoint.id === 'wp-4')).toBeUndefined()
    expect(nextState.mission.waypoints.map((waypoint) => waypoint.index)).toEqual(
      nextState.mission.waypoints.map((_, index) => index + 1),
    )
    expect(nextState.mission.currentWaypointId).toBe('wp-5')
    expect(nextState.mission.syncState).toBe('dirty')
  })

  it('moves a waypoint upward and preserves a single active mission item', () => {
    const baseState = groundStationStore.getSnapshot()
    const state = {
      ...baseState,
      mission: {
        ...baseState.mission,
        currentWaypointId: 'wp-4',
      },
    }

    const nextState = moveMissionWaypoint(state, 'wp-5', 'up')

    expect(nextState.mission.waypoints[3]?.id).toBe('wp-5')
    expect(nextState.mission.waypoints[4]?.id).toBe('wp-4')
    expect(nextState.mission.waypoints.map((waypoint) => waypoint.index)).toEqual(
      nextState.mission.waypoints.map((_, index) => index + 1),
    )
    expect(nextState.mission.waypoints.filter((waypoint) => waypoint.status === 'active')).toHaveLength(1)
    expect(nextState.mission.syncState).toBe('dirty')
    expect(nextState.missionSyncLabel).toContain('reordered locally')
  })

  it('duplicates a waypoint after the selected item and keeps indexing contiguous', () => {
    const state = groundStationStore.getSnapshot()

    const nextState = duplicateMissionWaypoint(state, 'wp-5')

    expect(nextState.mission.waypoints).toHaveLength(state.mission.waypoints.length + 1)
    expect(nextState.waypointCount).toBe(nextState.mission.waypoints.length)
    expect(nextState.mission.waypoints[4]).toMatchObject({
      type: 'LOITER',
      action: 'Loiter for camera sweep',
    })
    expect(nextState.mission.waypoints[5]).toMatchObject({
      type: 'LOITER',
      action: 'Loiter for camera sweep',
    })
    expect(nextState.mission.waypoints.map((waypoint) => waypoint.index)).toEqual(
      nextState.mission.waypoints.map((_, index) => index + 1),
    )
    expect(nextState.mission.syncState).toBe('dirty')
    expect(nextState.missionSyncLabel).toContain('duplicated locally')
  })

  it('builds a staging summary for unsaved local mission changes', () => {
    const state = groundStationStore.getSnapshot()

    const dirtyState = duplicateMissionWaypoint(state, 'wp-5')
    const summary = buildMissionStagingSummary(dirtyState)

    expect(summary.tone).toBe('warn')
    expect(summary.label).toContain('unsaved')
    expect(summary.detail).toContain('Upload mission')

    const cleanSummary = buildMissionStagingSummary(state)
    expect(cleanSummary.tone).toBe('good')
    expect(cleanSummary.label).toContain('synced')
  })

  it('creates and clears mission guard states for download overwrite and page leave', () => {
    const state = groundStationStore.getSnapshot()
    const dirtyState = duplicateMissionWaypoint(state, 'wp-5')

    const downloadGuardState = createMissionDownloadGuard(dirtyState)
    expect(downloadGuardState.missionGuard).toMatchObject({
      active: true,
      reason: 'download-overwrite',
      pendingPage: null,
    })
    expect(downloadGuardState.missionGuard.detail).toContain('overwrite')

    const leaveGuardState = createMissionLeavePageGuard(dirtyState, 'Overview')
    expect(leaveGuardState.missionGuard).toMatchObject({
      active: true,
      reason: 'leave-page',
      pendingPage: 'Overview',
    })
    expect(leaveGuardState.missionGuard.detail).toContain('Overview')

    const clearedState = clearMissionGuard(leaveGuardState)
    expect(clearedState.missionGuard).toMatchObject({
      active: false,
      reason: 'none',
      pendingPage: null,
    })
  })

  it('builds a changed mission diff summary when vehicle mission differs from local staging', () => {
    const state = groundStationStore.getSnapshot()
    const vehicleWaypoints = state.mission.waypoints.slice(0, 2).map((waypoint, index) => ({
      ...waypoint,
      index: index + 1,
      status: index === 0 ? ('active' as const) : ('queued' as const),
    }))

    const summary = buildMissionDiffSummary(state.mission.waypoints, vehicleWaypoints)

    expect(summary.status).toBe('changed')
    expect(summary.canRestore).toBe(true)
    expect(summary.summary).toContain('differs')
    expect(summary.rows.length).toBeGreaterThan(0)
    expect(summary.rows.some((row) => row.status !== 'same')).toBe(true)
    expect(summary.items.some((item) => item.text.includes('Waypoint count'))).toBe(true)
    expect(summary.comparedAt).not.toBe('--:--:--')
  })
})
