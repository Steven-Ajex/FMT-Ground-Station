import { lazy, Suspense, useEffect, useRef, useState } from 'react'

import './App.css'
import { AppTopbar } from './components/AppTopbar'
import { SidebarRail } from './components/SidebarRail'
import { OverviewPage } from './pages/OverviewPage'

const CalibrationPage = lazy(() =>
  import('./pages/CalibrationPage').then((m) => ({ default: m.CalibrationPage })),
)
const ConsolePage = lazy(() =>
  import('./pages/ConsolePage').then((m) => ({ default: m.ConsolePage })),
)
const DiagnosticsPage = lazy(() =>
  import('./pages/DiagnosticsPage').then((m) => ({ default: m.DiagnosticsPage })),
)
import { MissionPage } from './pages/MissionPage'
const ParametersPage = lazy(() =>
  import('./pages/ParametersPage').then((m) => ({ default: m.ParametersPage })),
)
const RcActuatorPage = lazy(() =>
  import('./pages/RcActuatorPage').then((m) => ({ default: m.RcActuatorPage })),
)
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const VtolPage = lazy(() =>
  import('./pages/VtolPage').then((m) => ({ default: m.VtolPage })),
)
import { groundStationStore, useGroundStationStore, useNavItems } from './stores/groundStationStore'
import { createMissionRuntime, setActiveMissionRuntime } from './services/missionRuntime'
import { createCalibrationRuntime } from './services/calibrationRuntime'
import { createConsoleRuntime } from './services/consoleRuntime'
import { createManualControlRuntime } from './services/manualControlRuntime'
import { createParameterRuntime } from './services/parameterRuntime'
import { setTelemetryAdapter, startTelemetrySession, stopTelemetrySession } from './services/telemetryRuntime'
import { createTelemetryAdapterForLink, resolveTelemetryConfigForLink } from './services/telemetryProfiles'
import { persistSessionPreferences } from './services/sessionPreferences'
import { createVehicleActionRuntime, setActiveVehicleActionRuntime } from './services/vehicleActionRuntime'
import { debugRuntimeLog } from './bridges/tauriRuntime'
import {
  buildPrimaryStats,
  buildQuickActions,
  buildSidebarHealth,
  countChangedParameters,
} from './view-models/appShell'
import { applyParameterEdit } from './view-models/parameters'
import {
  addMissionWaypoint,
  addMissionWaypointAt,
  applyMissionWaypointEdit,
  clearMissionGuard,
  createMissionDownloadGuard,
  createMissionLeavePageGuard,
  duplicateMissionWaypoint,
  moveMissionWaypoint,
  moveMissionWaypointSelectionTo,
  moveMissionWaypointTo,
  offsetMissionWaypointAltitude,
  removeMissionWaypoint,
  removeMissionWaypoints,
  type MissionWaypointDraft,
} from './view-models/mission'

function App() {
  const navItems = useNavItems()
  const state = useGroundStationStore((snapshot) => snapshot)
  const [showOverviewPages, setShowOverviewPages] = useState(false)
  const [showOverviewFlightControls, setShowOverviewFlightControls] = useState(false)
  const [consoleDraft, setConsoleDraft] = useState('')
  const [consoleTopicDraft, setConsoleTopicDraft] = useState('')
  const [consoleHistoryCursor, setConsoleHistoryCursor] = useState<number | null>(null)
  const [selectedMissionWaypointId, setSelectedMissionWaypointId] = useState(
    groundStationStore.getSnapshot().mission.currentWaypointId,
  )
  const [missionRuntime] = useState(() =>
    createMissionRuntime({
      getState: groundStationStore.getSnapshot,
      setState: groundStationStore.setState,
    }),
  )
  const [vehicleActionRuntime] = useState(() =>
    createVehicleActionRuntime({
      getState: groundStationStore.getSnapshot,
      setState: groundStationStore.setState,
    }),
  )
  const [manualControlRuntime] = useState(() =>
    createManualControlRuntime({
      getState: groundStationStore.getSnapshot,
      setState: groundStationStore.setState,
    }),
  )

  const primaryLink =
    state.settings.entries.find((entry) => entry.name === 'Primary Link')?.value ?? 'CUAV WLink WiFi'
  const autoReconnect =
    state.settings.entries.find((entry) => entry.name === 'Auto Reconnect')?.value === 'Enabled'
  const reconnectDelayLabel =
    state.settings.entries.find((entry) => entry.name === 'Reconnect Delay')?.value ?? '3 s'
  const reconnectDelayMs = Number.parseInt(reconnectDelayLabel, 10) * 1000 || 3000
  const reconnectAttemptsLimit =
    Number.parseInt(
      state.settings.entries.find((entry) => entry.name === 'Reconnect Attempts')?.value ?? '3',
      10,
    ) || 3
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const userDisconnectedRef = useRef(false)
  const primaryLinkInitializedRef = useRef(false)
  const sessionAttemptedRef = useRef(false)
  const initialAutoConnectDoneRef = useRef(false)

  const connectPrimaryLink = () => {
    sessionAttemptedRef.current = true
    const resolvedConfig = resolveTelemetryConfigForLink(primaryLink, { settings: state.settings })
    const adapter = createTelemetryAdapterForLink(primaryLink, { settings: state.settings })

    void debugRuntimeLog(
      `[app] connectPrimaryLink primaryLink=${primaryLink} config=${resolvedConfig ? JSON.stringify(resolvedConfig) : 'null'} adapter=${adapter.id}`,
    )

    groundStationStore.setState((current) => ({
      ...current,
      vehicle: {
        ...current.vehicle,
        linkLabel: primaryLink,
      },
      link: {
        ...current.link,
        sessionState: 'connecting',
        lastError: '',
      },
      console: {
        ...current.console,
        connectionState: 'busy',
        sessionStage: 'offline',
        logs: [
          {
            id: `connect-${Date.now()}`,
            time: new Date().toLocaleTimeString('en-US', { hour12: false }),
            level: 'info' as const,
            source: 'settings',
            text: `Opening ${primaryLink} telemetry session.`,
          },
          ...current.console.logs,
        ].slice(0, 8),
      },
    }))
    setTelemetryAdapter(adapter)
    startTelemetrySession(adapter)
  }

  const disconnectPrimaryLink = () => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }
    userDisconnectedRef.current = true
    stopTelemetrySession()
    groundStationStore.setState((current) => ({
      ...current,
      link: {
        ...current.link,
        telemetryStable: false,
        sessionState: 'disconnected',
        vehicleDiscoveryState: current.link.vehicleDiscoveryState === 'discovered' ? 'stale' : 'searching',
        reconnectAttempt: 0,
      },
      console: {
        ...current.console,
        connectionState: 'degraded',
        sessionStage: 'offline',
        logs: [
          {
            id: `disconnect-${Date.now()}`,
            time: new Date().toLocaleTimeString('en-US', { hour12: false }),
            level: 'warn' as const,
            source: 'settings',
            text: `Telemetry session on ${primaryLink} disconnected by operator.`,
          },
          ...current.console.logs,
        ].slice(0, 8),
      },
      timeline: [
        {
          id: `disconnect-${Date.now()}`,
          time: new Date().toLocaleTimeString('en-US', { hour12: false }),
          level: 'warn' as const,
          text: `Operator disconnected ${primaryLink}.`,
        },
        ...current.timeline,
      ].slice(0, 6),
    }))
  }

  useEffect(() => {
    void debugRuntimeLog(`[app] primaryLink effect primaryLink=${primaryLink}`)

    if (!primaryLinkInitializedRef.current) {
      primaryLinkInitializedRef.current = true
      if (primaryLink === 'QEMU Simulation' && !initialAutoConnectDoneRef.current) {
        initialAutoConnectDoneRef.current = true
        userDisconnectedRef.current = false
        void debugRuntimeLog('[app] initial QEMU auto-connect triggered')
        connectPrimaryLink()
      }
      return
    }

    userDisconnectedRef.current = false
    groundStationStore.setState((current) => ({
      ...current,
      link: {
        ...current.link,
        reconnectAttempt: 0,
      },
    }))
    connectPrimaryLink()
  }, [primaryLink])

  useEffect(
    () => () => {
      stopTelemetrySession()
    },
    [],
  )

  useEffect(() => {
    persistSessionPreferences(state)
  }, [state.settings])

  useEffect(() => {
    if (state.link.sessionState === 'connected') {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current)
        reconnectTimerRef.current = null
      }
      if (state.link.reconnectAttempt !== 0) {
        groundStationStore.setState((current) => ({
          ...current,
          link: {
            ...current.link,
            reconnectAttempt: 0,
          },
        }))
      }
      return
    }

    if (
      !autoReconnect ||
      !sessionAttemptedRef.current ||
      userDisconnectedRef.current ||
      state.link.sessionState !== 'degraded' ||
      reconnectTimerRef.current ||
      state.link.reconnectAttempt >= reconnectAttemptsLimit
    ) {
      if (
        autoReconnect &&
        sessionAttemptedRef.current &&
        !userDisconnectedRef.current &&
        state.link.sessionState === 'degraded' &&
        state.link.reconnectAttempt >= reconnectAttemptsLimit &&
        !state.link.lastError.includes('Reconnect limit reached')
      ) {
        groundStationStore.setState((current) => ({
          ...current,
          link: {
            ...current.link,
            lastError: 'Reconnect limit reached',
          },
          console: {
            ...current.console,
            logs: [
              {
                id: `reconnect-limit-${Date.now()}`,
                time: new Date().toLocaleTimeString('en-US', { hour12: false }),
                level: 'error' as const,
                source: 'settings',
                text: `Auto reconnect stopped after ${reconnectAttemptsLimit} attempts on ${primaryLink}.`,
              },
              ...current.console.logs,
            ].slice(0, 8),
          },
        }))
      }
      return
    }

    const nextAttempt = state.link.reconnectAttempt + 1
    groundStationStore.setState((current) => ({
      ...current,
      link: {
        ...current.link,
        reconnectAttempt: nextAttempt,
      },
      console: {
        ...current.console,
        logs: [
          {
            id: `reconnect-scheduled-${Date.now()}`,
            time: new Date().toLocaleTimeString('en-US', { hour12: false }),
            level: 'warn' as const,
            source: 'settings',
            text: `Telemetry degraded. Auto reconnect attempt ${nextAttempt}/${reconnectAttemptsLimit} scheduled in ${reconnectDelayLabel}.`,
          },
          ...current.console.logs,
        ].slice(0, 8),
      },
      timeline: [
        {
          id: `reconnect-scheduled-${Date.now()}`,
          time: new Date().toLocaleTimeString('en-US', { hour12: false }),
          level: 'warn' as const,
          text: `Auto reconnect ${nextAttempt}/${reconnectAttemptsLimit} scheduled for ${primaryLink} in ${reconnectDelayLabel}.`,
        },
        ...current.timeline,
      ].slice(0, 6),
    }))

    reconnectTimerRef.current = setTimeout(() => {
      reconnectTimerRef.current = null
      connectPrimaryLink()
    }, reconnectDelayMs)
  }, [
    autoReconnect,
    primaryLink,
    reconnectAttemptsLimit,
    reconnectDelayLabel,
    reconnectDelayMs,
    state.link.lastError,
    state.link.reconnectAttempt,
    state.link.sessionState,
  ])

  useEffect(
    () => () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current)
      }
    },
    [],
  )

  useEffect(() => {
    setActiveMissionRuntime(missionRuntime)
    return () => setActiveMissionRuntime(undefined)
  }, [missionRuntime])

  useEffect(() => {
    setActiveVehicleActionRuntime(vehicleActionRuntime)
    return () => setActiveVehicleActionRuntime(undefined)
  }, [vehicleActionRuntime])

  useEffect(() => {
    manualControlRuntime.syncWithState()
  }, [
    manualControlRuntime,
    state.activePage,
    state.link.sessionState,
    state.link.vehicleDiscoveryState,
    state.vehicle.discovered,
    state.vehicle.armState,
    state.messageFreshness.heartbeat,
    state.rcActuator.virtualControl.enabled,
  ])

  useEffect(
    () => () => {
      manualControlRuntime.dispose()
    },
    [manualControlRuntime],
  )

  useEffect(() => {
    setSelectedMissionWaypointId(state.mission.currentWaypointId)
  }, [state.mission.currentWaypointId])

  const primaryStats = buildPrimaryStats(state)
  const quickActions = buildQuickActions(state)
  const changedCount = countChangedParameters(state)

  const isOverviewPage = state.activePage === 'Overview'
  const isParametersPage = state.activePage === 'Parameters'
  const isMissionPage = state.activePage === 'Mission'
  const isRcActuatorPage = state.activePage === 'RC / Actuator'
  const isConsolePage = state.activePage === 'Console'
  const isVtolPage = state.activePage === 'VTOL'
  const isDiagnosticsPage = state.activePage === 'Diagnostics'
  const isCalibrationPage = state.activePage === 'Calibration'
  const isSettingsPage = state.activePage === 'Settings'

  const sidebarHealth = buildSidebarHealth(state, changedCount)
  const consoleRuntime = createConsoleRuntime({
    setState: groundStationStore.setState,
  })
  const calibrationRuntime = createCalibrationRuntime({
    setState: groundStationStore.setState,
  })
  const parameterRuntime = createParameterRuntime({
    getState: groundStationStore.getSnapshot,
    setState: groundStationStore.setState,
  })

  useEffect(() => {
    if (!isOverviewPage) {
      setShowOverviewPages(false)
      setShowOverviewFlightControls(false)
    }
  }, [isOverviewPage])

  const handleQuickAction = async (actionId: string) => {
    if (actionId === 'link') {
      if (state.link.sessionState === 'connected' || state.link.sessionState === 'connecting') {
        disconnectPrimaryLink()
      } else {
        userDisconnectedRef.current = false
        groundStationStore.setState((current) => ({
          ...current,
          link: {
            ...current.link,
            reconnectAttempt: 0,
            lastError: '',
          },
        }))
        connectPrimaryLink()
      }
      return
    }

    await vehicleActionRuntime.execute(
      actionId as
        | 'arm-toggle'
        | 'takeoff'
        | 'land'
        | 'hold'
        | 'return'
        | 'mode-manual'
        | 'mode-stabilize'
        | 'mode-altitude'
        | 'mode-position'
        | 'mode-mission'
        | 'mode-offboard',
    )
  }

  const handleOverviewQuickAction = async (actionId: string) => {
    if (actionId !== 'link' && actionId !== 'arm-toggle') {
      setShowOverviewFlightControls(false)
    }

    await handleQuickAction(actionId)
  }

  const handleVtolAction = async (actionId: 'vtol-transition' | 'vtol-retransition') => {
    await vehicleActionRuntime.execute(actionId)
    groundStationStore.setState((current) => ({
      ...current,
      vtol: {
        ...current.vtol,
        operatorOverride: {
          armed: false,
          armedAt: null,
        },
      },
    }))
  }

  const handleVtolOverrideToggle = (armed: boolean) => {
    groundStationStore.setState((current) => ({
      ...current,
      vtol: {
        ...current.vtol,
        operatorOverride: {
          armed,
          armedAt: armed ? Date.now() : null,
        },
      },
    }))
  }

  const handleActivateLink = (linkLabel: string) => {
    userDisconnectedRef.current = false
    groundStationStore.setState((current) => ({
      ...current,
      settings: {
        ...current.settings,
        entries: current.settings.entries.map((entry) =>
          entry.name === 'Primary Link' ? { ...entry, value: linkLabel } : entry,
        ),
      },
      console: {
        ...current.console,
        logs: [
          {
            id: `link-switch-${Date.now()}`,
            time: new Date().toLocaleTimeString('en-US', { hour12: false }),
            level: 'info' as const,
            source: 'settings',
            text: `Primary link switched to ${linkLabel}.`,
          },
          ...current.console.logs,
        ].slice(0, 8),
      },
    }))
  }

  const handleUpdateSetting = (name: string, value: string) => {
    groundStationStore.setState((current) => ({
      ...current,
      settings: {
        ...current.settings,
        activeProfile:
          name === 'Session Profile' ? value : current.settings.activeProfile,
        themeMode: name === 'Theme' ? value : current.settings.themeMode,
        loggingPolicy:
          name === 'Log Policy' ? value : current.settings.loggingPolicy,
        entries: current.settings.entries.map((entry) =>
          entry.name === name ? { ...entry, value } : entry,
        ),
      },
      console: {
        ...current.console,
        logs: [
          {
            id: `setting-update-${name}-${Date.now()}`,
            time: new Date().toLocaleTimeString('en-US', { hour12: false }),
            level: 'info' as const,
            source: 'settings',
            text: `${name} updated to ${value}.`,
          },
          ...current.console.logs,
        ].slice(0, 8),
      },
    }))
  }

  const handleParameterEdit = (parameterName: string, value: string) => {
    groundStationStore.setState((current) => applyParameterEdit(current, parameterName, value))
  }

  const handleParameterRestoreDefault = (parameterName: string) => {
    void parameterRuntime.restoreDefault(parameterName)
  }

  const handleParameterRestoreChangedDefaults = () => {
    void parameterRuntime.restoreChangedDefaults()
  }

  const handleMissionWaypointEdit = (waypointId: string, draft: MissionWaypointDraft) => {
    groundStationStore.setState((current) => applyMissionWaypointEdit(current, waypointId, draft))
  }

  const handleMissionWaypointAdd = (waypointId: string) => {
    const currentState = groundStationStore.getSnapshot()
    const nextState = addMissionWaypoint(currentState, waypointId)
    const nextWaypoint = nextState.mission.waypoints.find(
      (waypoint) => !currentState.mission.waypoints.some((existing) => existing.id === waypoint.id),
    )

    groundStationStore.setState(() => nextState)
    if (nextWaypoint) {
      setSelectedMissionWaypointId(nextWaypoint.id)
    }
  }

  const handleMissionWaypointAddAt = (waypointId: string, lat: number, lon: number) => {
    const currentState = groundStationStore.getSnapshot()
    const nextState = addMissionWaypointAt(currentState, waypointId, lat, lon)
    const nextWaypoint = nextState.mission.waypoints.find(
      (waypoint) => !currentState.mission.waypoints.some((existing) => existing.id === waypoint.id),
    )

    groundStationStore.setState(() => nextState)
    if (nextWaypoint) {
      setSelectedMissionWaypointId(nextWaypoint.id)
    }
  }

  const handleMissionWaypointDelete = (waypointId: string) => {
    const currentState = groundStationStore.getSnapshot()
    const nextState = removeMissionWaypoint(currentState, waypointId)
    groundStationStore.setState(() => nextState)

    const fallbackWaypointId =
      nextState.mission.currentWaypointId || nextState.mission.waypoints[0]?.id || ''
    setSelectedMissionWaypointId(fallbackWaypointId)
  }

  const handleMissionWaypointBulkDelete = (waypointIds: string[]) => {
    const currentState = groundStationStore.getSnapshot()
    const nextState = removeMissionWaypoints(currentState, waypointIds)
    groundStationStore.setState(() => nextState)
    const fallbackWaypointId =
      nextState.mission.currentWaypointId || nextState.mission.waypoints[0]?.id || ''
    setSelectedMissionWaypointId(fallbackWaypointId)
  }

  const handleMissionWaypointMove = (waypointId: string, direction: 'up' | 'down') => {
    const currentState = groundStationStore.getSnapshot()
    const nextState = moveMissionWaypoint(currentState, waypointId, direction)
    groundStationStore.setState(() => nextState)
    setSelectedMissionWaypointId(waypointId)
  }

  const handleMissionWaypointMoveTo = (waypointId: string, lat: number, lon: number) => {
    const currentState = groundStationStore.getSnapshot()
    const nextState = moveMissionWaypointTo(currentState, waypointId, lat, lon)
    groundStationStore.setState(() => nextState)
    setSelectedMissionWaypointId(waypointId)
  }

  const handleMissionWaypointAltitudeOffset = (waypointIds: string[], deltaAlt: number) => {
    groundStationStore.setState((current) => offsetMissionWaypointAltitude(current, waypointIds, deltaAlt))
  }

  const handleMissionWaypointSelectionMoveTo = (
    waypointIds: string[],
    lat: number,
    lon: number,
  ) => {
    groundStationStore.setState((current) =>
      moveMissionWaypointSelectionTo(current, waypointIds, lat, lon),
    )
  }

  const handleMissionWaypointDuplicate = (waypointId: string) => {
    const currentState = groundStationStore.getSnapshot()
    const nextState = duplicateMissionWaypoint(currentState, waypointId)
    const nextWaypoint = nextState.mission.waypoints.find(
      (waypoint) => !currentState.mission.waypoints.some((existing) => existing.id === waypoint.id),
    )

    groundStationStore.setState(() => nextState)
    if (nextWaypoint) {
      setSelectedMissionWaypointId(nextWaypoint.id)
    }
  }

  const handleConsoleSend = async () => {
    const nextCommand = consoleDraft.trim()

    if (!nextCommand) {
      if (state.console.activeEchoTopic) {
        await consoleRuntime.pauseEcho()
      } else if (state.console.pausedEchoTopic) {
        await consoleRuntime.resumeEcho()
      }
      return
    }

    setConsoleDraft('')
    setConsoleHistoryCursor(null)
    await consoleRuntime.executeCommand(nextCommand)
  }

  const handleConsoleAddTopicMonitor = () => {
    const nextTopic = consoleTopicDraft.trim()

    if (!nextTopic) {
      return
    }

    consoleRuntime.addTopicMonitor(nextTopic)
    setConsoleTopicDraft('')
  }

  const handleConsoleShortcut = async (command: string) => {
    if (command.startsWith('__set_filter__:')) {
      const nextFilter = command.replace('__set_filter__:', '')
      groundStationStore.setState((current) => ({
        ...current,
        console: {
          ...current.console,
          logSourceFilter: nextFilter,
        },
      }))
      return
    }

    if (command.startsWith('__toggle_freeze__:')) {
      const nextFrozen = command.endsWith(':1')
      consoleRuntime.setLogFrozen(nextFrozen)
      return
    }

    if (command === '__clear_logs__') {
      consoleRuntime.clearLogs()
      return
    }

    setConsoleHistoryCursor(null)
    await consoleRuntime.runShortcut(command)
  }

  const handleConsoleDraftKeyDown = (key: string) => {
    const history = state.console.commandHistory

    if (history.length === 0) {
      return
    }

    if (key === 'ArrowUp') {
      const nextCursor = consoleHistoryCursor === null ? 0 : Math.min(consoleHistoryCursor + 1, history.length - 1)
      setConsoleHistoryCursor(nextCursor)
      setConsoleDraft(history[nextCursor] ?? '')
      return
    }

    if (key === 'ArrowDown') {
      if (consoleHistoryCursor === null) {
        return
      }

      const nextCursor = consoleHistoryCursor - 1
      if (nextCursor < 0) {
        setConsoleHistoryCursor(null)
        setConsoleDraft('')
        return
      }

      setConsoleHistoryCursor(nextCursor)
      setConsoleDraft(history[nextCursor] ?? '')
    }
  }

  const handleSelectPage = (page: typeof state.activePage) => {
    if (
      state.activePage === 'Mission' &&
      page !== 'Mission' &&
      state.mission.syncState === 'dirty'
    ) {
      groundStationStore.setState((current) => createMissionLeavePageGuard(current, page))
      return
    }

    groundStationStore.setActivePage(page)
  }

  const handleOverviewSelectPage = (page: typeof state.activePage) => {
    setShowOverviewPages(false)
    handleSelectPage(page)
  }

  const handleDownloadMission = async () => {
    if (state.mission.syncState === 'dirty') {
      groundStationStore.setState((current) => createMissionDownloadGuard(current))
      return
    }

    groundStationStore.setState((current) => clearMissionGuard(current))
    await missionRuntime.download()
  }

  const handleDismissMissionGuard = () => {
    groundStationStore.setState((current) => clearMissionGuard(current))
  }

  const handleConfirmMissionGuard = async () => {
    const guard = groundStationStore.getSnapshot().missionGuard
    groundStationStore.setState((current) => clearMissionGuard(current))

    if (guard.reason === 'download-overwrite') {
      await missionRuntime.download()
      return
    }

    if (guard.reason === 'leave-page' && guard.pendingPage) {
      groundStationStore.setActivePage(guard.pendingPage)
    }
  }

  const handleKeepDownloadedMission = () => {
    missionRuntime.keepDownloadedMission()
  }

  const handleRestoreLocalMissionDraft = () => {
    missionRuntime.restoreLocalDraft()
    const nextWaypointId =
      groundStationStore.getSnapshot().mission.currentWaypointId ||
      groundStationStore.getSnapshot().mission.waypoints[0]?.id ||
      ''
    setSelectedMissionWaypointId(nextWaypointId)
  }

  const handleUseLocalMissionDiffRow = (index: number) => {
    missionRuntime.useLocalMissionDiffRow(index)
    const nextWaypointId =
      groundStationStore.getSnapshot().mission.currentWaypointId ||
      groundStationStore.getSnapshot().mission.waypoints[0]?.id ||
      ''
    setSelectedMissionWaypointId(nextWaypointId)
  }

  const handleKeepVehicleMissionDiffRow = (index: number) => {
    missionRuntime.keepVehicleMissionDiffRow(index)
  }

  const handleUseLocalMissionDiffField = (
    index: number,
    field: typeof state.missionDiff.rows[number]['fieldDiffs'][number]['key'],
  ) => {
    missionRuntime.useLocalMissionDiffField(index, field)
  }

  const handleKeepVehicleMissionDiffField = (
    index: number,
    field: typeof state.missionDiff.rows[number]['fieldDiffs'][number]['key'],
  ) => {
    missionRuntime.keepVehicleMissionDiffField(index, field)
  }

  const overviewLinkAction = quickActions.find((action) => action.id === 'link')
  const overviewArmAction = quickActions.find((action) => action.id === 'arm-toggle')
  const overviewFlightActions = quickActions.filter((action) =>
    ['takeoff', 'land', 'hold', 'return'].includes(action.id),
  )
  const overviewVehicleLabel = state.vehicle.discovered ? state.vehicle.vehicleName : 'Awaiting Vehicle'
  const overviewVehicleSubLabel =
    state.link.sessionState === 'connected'
      ? state.link.vehicleDiscoveryState === 'discovered'
        ? state.vehicle.linkLabel
        : `${state.vehicle.linkLabel} / waiting for heartbeat`
      : `${state.vehicle.linkLabel} / ${state.link.sessionState}`
  const overviewModeActions = [
    { id: 'mode-manual' as const, label: 'Manual' },
    { id: 'mode-stabilize' as const, label: 'Stabilize' },
    { id: 'mode-altitude' as const, label: 'Altitude' },
    { id: 'mode-position' as const, label: 'Position' },
    { id: 'mode-mission' as const, label: 'Mission' },
    { id: 'mode-offboard' as const, label: 'Offboard' },
  ]
  const overviewPageGroups = [
    {
      label: 'Operations',
      items: ['Mission', 'Parameters', 'Calibration', 'VTOL'] as const,
    },
    {
      label: 'Engineering',
      items: ['RC / Actuator', 'Console', 'Diagnostics', 'Settings'] as const,
    },
  ]

  if (isOverviewPage) {
    return (
      <div className="immersive-shell">
        <OverviewPage state={state} />

        <div className="immersive-corner immersive-corner-top-left">
          <div className="immersive-brand-panel">
            <div className="brand-mark">FG</div>
            <div className="immersive-brand-copy">
              <p className="eyebrow">FMT Ground Station</p>
              <strong>{overviewVehicleLabel}</strong>
              <span>{overviewVehicleSubLabel}</span>
            </div>
          </div>
        </div>

        <div className="immersive-corner immersive-corner-top-right">
          <div className="immersive-toolbar">
            {overviewLinkAction ? (
              <button
                className={`immersive-pill-button immersive-pill-button-${overviewLinkAction.tone}`}
                disabled={overviewLinkAction.disabled}
                onClick={() => void handleOverviewQuickAction(overviewLinkAction.id)}
              >
                <span className="immersive-pill-caption">Link</span>
                <strong>{overviewLinkAction.label}</strong>
                <small>{state.link.sessionState}</small>
              </button>
            ) : null}

            {overviewArmAction ? (
              <button
                className={`immersive-pill-button immersive-pill-button-${overviewArmAction.tone}`}
                disabled={overviewArmAction.disabled}
                onClick={() => void handleOverviewQuickAction(overviewArmAction.id)}
              >
                <span className="immersive-pill-caption">Vehicle</span>
                <strong>{overviewArmAction.label}</strong>
                <small>{state.vehicle.armState}</small>
              </button>
            ) : null}

            <button
              className={`immersive-icon-button ${showOverviewFlightControls ? 'active' : ''}`}
              onClick={() => {
                setShowOverviewFlightControls((current) => !current)
                setShowOverviewPages(false)
              }}
            >
              <span className="immersive-icon immersive-icon-control" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span>Control</span>
            </button>

            <button
              className={`immersive-icon-button ${showOverviewPages ? 'active' : ''}`}
              onClick={() => {
                setShowOverviewPages((current) => !current)
                setShowOverviewFlightControls(false)
              }}
            >
              <span className="immersive-icon immersive-icon-menu" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </span>
              <span>Menu</span>
            </button>
          </div>

          {showOverviewFlightControls ? (
            <div className="immersive-menu-panel">
              <div className="immersive-menu-section">
                <p className="panel-label">Vehicle Actions</p>
                <p className="immersive-menu-caption">
                  Keep the primary map visible while sending only the essential flight commands.
                </p>
                <div className="immersive-action-grid">
                  {overviewFlightActions.map((action) => (
                    <button
                      key={action.id}
                      className={`immersive-menu-button immersive-menu-button-${action.tone}`}
                      disabled={action.disabled}
                      onClick={() => void handleOverviewQuickAction(action.id)}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="immersive-menu-section">
                <p className="panel-label">Flight Modes</p>
                <p className="immersive-menu-caption">
                  Manual, stabilized, altitude, position, mission, and offboard mode shortcuts.
                </p>
                <div className="immersive-mode-grid">
                  {overviewModeActions.map((action) => (
                    <button
                      key={action.id}
                      className={`immersive-menu-button ${
                        state.vehicleActionFeedback.actionId === action.id &&
                        state.vehicleActionFeedback.status === 'pending'
                          ? 'is-pending'
                          : ''
                      }`}
                      disabled={state.vehicleActionFeedback.status === 'pending'}
                      onClick={() => void handleOverviewQuickAction(action.id)}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {showOverviewPages ? (
            <div className="immersive-menu-panel">
              {overviewPageGroups.map((group) => (
                <div key={group.label} className="immersive-menu-section">
                  <p className="panel-label">{group.label}</p>
                  <div className="immersive-page-grid">
                    {group.items.map((item) => (
                      <button
                        key={item}
                        className="immersive-menu-button immersive-page-button"
                        onClick={() => handleOverviewSelectPage(item)}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

        </div>

        {state.vehicleActionFeedback.status !== 'idle' ? (
          <div className="immersive-corner immersive-corner-top-center">
            <div
              className={`immersive-feedback-panel immersive-feedback-panel-${state.vehicleActionFeedback.status}`}
            >
              <strong>{state.vehicleActionFeedback.label}</strong>
              <span>{state.vehicleActionFeedback.detail}</span>
            </div>
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div className="shell">
      <AppTopbar
        activePage={state.activePage}
        primaryStats={primaryStats}
        quickActions={quickActions}
        actionFeedback={state.vehicleActionFeedback}
        onQuickAction={handleQuickAction}
      />

      <div className="workspace">
        <SidebarRail
          navItems={navItems}
          activePage={state.activePage}
          healthLabel={sidebarHealth.label}
          metrics={sidebarHealth.metrics}
          onSelectPage={handleSelectPage}
        />

        <main className="content">
          <Suspense fallback={<div className="page-suspense">Loading…</div>}>
          {isParametersPage ? (
            <ParametersPage
              state={state}
              onEditParameter={handleParameterEdit}
              onRestoreDefault={handleParameterRestoreDefault}
              onApplyChanged={() => void parameterRuntime.applyChanged()}
              onRefreshChanged={() => void parameterRuntime.refreshChanged()}
              onRequestAll={() => void parameterRuntime.requestAll()}
              onRestoreChangedDefaults={handleParameterRestoreChangedDefaults}
              onRestoreAllDefaults={() => void parameterRuntime.restoreAllDefaults()}
            />
          ) : isCalibrationPage ? (
            <CalibrationPage
              state={state}
              onStartWorkflow={(workflow) => void calibrationRuntime.startWorkflow(workflow)}
              onCancelWorkflow={() => void calibrationRuntime.cancelWorkflow()}
            />
          ) : isMissionPage ? (
            <MissionPage
              state={state}
              selectedWaypointId={selectedMissionWaypointId}
              onSelectWaypoint={setSelectedMissionWaypointId}
              onValidateMission={() => void missionRuntime.validate()}
              onDownloadMission={() => void handleDownloadMission()}
              onUploadMission={() => void missionRuntime.upload()}
              onClearLocalMission={() => missionRuntime.clearLocal()}
              onEditWaypoint={handleMissionWaypointEdit}
              onAddWaypoint={handleMissionWaypointAdd}
              onAddWaypointAt={handleMissionWaypointAddAt}
              onDeleteWaypoint={handleMissionWaypointDelete}
              onBulkDeleteWaypoints={handleMissionWaypointBulkDelete}
              onMoveWaypoint={handleMissionWaypointMove}
              onMoveWaypointTo={handleMissionWaypointMoveTo}
              onMoveWaypointSelectionTo={handleMissionWaypointSelectionMoveTo}
              onOffsetWaypointAltitude={handleMissionWaypointAltitudeOffset}
              onDuplicateWaypoint={handleMissionWaypointDuplicate}
              onConfirmMissionGuard={() => void handleConfirmMissionGuard()}
              onDismissMissionGuard={handleDismissMissionGuard}
              onKeepDownloadedMission={handleKeepDownloadedMission}
              onRestoreLocalMissionDraft={handleRestoreLocalMissionDraft}
              onUseLocalMissionDiffRow={handleUseLocalMissionDiffRow}
              onKeepVehicleMissionDiffRow={handleKeepVehicleMissionDiffRow}
              onUseLocalMissionDiffField={handleUseLocalMissionDiffField}
              onKeepVehicleMissionDiffField={handleKeepVehicleMissionDiffField}
            />
          ) : isRcActuatorPage ? (
            <RcActuatorPage state={state} manualControl={manualControlRuntime} />
          ) : isConsolePage ? (
            <ConsolePage
              state={state}
              commandDraft={consoleDraft}
              topicDraft={consoleTopicDraft}
              onCommandDraftChange={(value) => {
                setConsoleDraft(value)
                setConsoleHistoryCursor(null)
              }}
              onCommandDraftKeyDown={handleConsoleDraftKeyDown}
              onCommandSuggestionSelect={(command) => {
                setConsoleDraft(command)
                setConsoleHistoryCursor(null)
              }}
              onTopicDraftChange={setConsoleTopicDraft}
              onSendCommand={() => void handleConsoleSend()}
              onRunShortcut={(command) => void handleConsoleShortcut(command)}
              onAddTopicMonitor={handleConsoleAddTopicMonitor}
              onPauseTopicMonitor={() => void consoleRuntime.pauseEcho()}
              onResumeTopicMonitor={(topic) => void consoleRuntime.resumeEcho(topic)}
              onStopTopicMonitor={(topic) => void consoleRuntime.stopEcho(topic)}
              onRetryFailedCommand={() => void consoleRuntime.retryLastFailed()}
            />
          ) : isVtolPage ? (
            <VtolPage
              state={state}
              onVehicleAction={handleVtolAction}
              onOverrideToggle={handleVtolOverrideToggle}
            />
          ) : isDiagnosticsPage ? (
            <DiagnosticsPage state={state} />
          ) : isSettingsPage ? (
            <SettingsPage
              state={state}
              primaryLink={primaryLink}
              onActivateLink={handleActivateLink}
              onUpdateSetting={handleUpdateSetting}
              onConnect={() => {
                userDisconnectedRef.current = false
                groundStationStore.setState((current) => ({
                  ...current,
                  link: {
                    ...current.link,
                    reconnectAttempt: 0,
                    lastError: '',
                  },
                }))
                connectPrimaryLink()
              }}
              onDisconnect={disconnectPrimaryLink}
            />
          ) : (
            <OverviewPage state={state} />
          )}
          </Suspense>
        </main>
      </div>
    </div>
  )
}

export default App
