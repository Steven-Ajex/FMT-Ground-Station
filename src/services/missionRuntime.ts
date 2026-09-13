import type { MavlinkTelemetryEvent } from '../adapters/mavlinkTelemetryAdapter'
import { createTauriMissionBridge, type MissionItemRequest, type TauriMissionBridge } from '../bridges/tauriMissionBridge'
import { describeInvokeError } from '../bridges/tauriRuntime'
import type { GroundStationState, MissionValidationState, MissionWaypoint } from '../types/ground-station'
import { buildMissionDiffSummary } from '../view-models/mission'

export type MissionBridge = TauriMissionBridge

type UploadSession = {
  direction: 'upload'
  count: number
  waypoints: MissionWaypoint[]
  requested: Set<number>
}

type DownloadSession = {
  direction: 'download'
  expectedCount: number | null
  items: MissionWaypoint[]
}

type TransferSession = UploadSession | DownloadSession | null

let activeMissionRuntime: ReturnType<typeof createMissionRuntime> | undefined
export const UPLOAD_ACK_GRACE_MS = 3000
const TRANSFER_IDLE_TIMEOUT_MS = 10000
const TRANSFER_TOTAL_TIMEOUT_MS = 120000

function makeTimeLabel(date: Date) {
  const pad2 = (value: number) => value.toString().padStart(2, '0')
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}

function toMissionType(command: number): MissionWaypoint['type'] {
  switch (command) {
    case 22:
      return 'TAKEOFF'
    case 17:
      return 'LOITER'
    case 21:
      return 'LAND'
    case 3000:
      return 'VTOL_TRANSITION'
    default:
      return 'WAYPOINT'
  }
}

function toMissionAction(type: MissionWaypoint['type']) {
  switch (type) {
    case 'TAKEOFF':
      return 'Takeoff'
    case 'LOITER':
      return 'Loiter'
    case 'LAND':
      return 'Land'
    case 'VTOL_TRANSITION':
      return 'VTOL transition'
    default:
      return 'Waypoint'
  }
}

function toMissionItemRequest(waypoint: MissionWaypoint, sequence: number): MissionItemRequest {
  return {
    sequence,
    type: waypoint.type,
    lat: waypoint.lat,
    lon: waypoint.lon,
    alt: waypoint.alt,
    action: waypoint.action,
    acceptanceRadius: waypoint.acceptanceRadius,
    current: sequence === 0,
    autocontinue: true,
  }
}

function fromMissionItemEvent(
  event: Extract<MavlinkTelemetryEvent, { type: 'missionItemInt' }>,
): MissionWaypoint {
  const type = toMissionType(event.command)

  return {
    id: `wp-${event.sequence + 1}`,
    index: event.sequence + 1,
    type,
    lat: event.lat,
    lon: event.lon,
    alt: event.alt,
    action: toMissionAction(type),
    status: event.current ? 'active' : 'queued',
    acceptanceRadius: Math.round(event.param2 || 8),
    etaSec: 0,
  }
}

function buildMissionValidation(state: GroundStationState): MissionValidationState & { ok: boolean } {
  const items: MissionValidationState['items'] = []

  if (state.mission.waypoints.length === 0) {
    return {
      ok: false,
      status: 'invalid',
      summary: 'Mission validation failed',
      checkedAt: makeTimeLabel(new Date()),
      items: [{ level: 'warn', text: 'Mission plan has no waypoints.' }],
    }
  }

  const invalidWaypoint = state.mission.waypoints.find(
    (waypoint) => !Number.isFinite(waypoint.lat) || !Number.isFinite(waypoint.lon) || !Number.isFinite(waypoint.alt),
  )

  if (invalidWaypoint) {
    return {
      ok: false,
      status: 'invalid',
      summary: 'Mission validation failed',
      checkedAt: makeTimeLabel(new Date()),
      items: [{ level: 'warn', text: `Waypoint ${invalidWaypoint.index} contains invalid coordinates.` }],
    }
  }

  const firstWaypoint = state.mission.waypoints[0]
  if (firstWaypoint?.type !== 'TAKEOFF') {
    items.push({
      level: 'warn',
      text: `First mission item is ${firstWaypoint?.type ?? 'UNKNOWN'}, not TAKEOFF.`,
    })
  }

  if (!state.mission.waypoints.some((waypoint) => waypoint.type === 'LAND')) {
    items.push({
      level: 'warn',
      text: 'Mission has no LAND item. Recovery must be handled outside the uploaded plan.',
    })
  }

  items.push({
    level: 'info',
    text: `Mission validated: ${state.mission.waypoints.length} item(s) ready.`,
  })

  const warnCount = items.filter((item) => item.level === 'warn').length

  return {
    ok: true,
    status: warnCount > 0 ? 'warn' : 'valid',
    summary: warnCount > 0 ? 'Mission validation completed with warnings' : 'Mission validation passed',
    checkedAt: makeTimeLabel(new Date()),
    items,
  }
}

function buildLog(source: string, text: string, level: 'info' | 'warn' = 'info') {
  return {
    id: `${source}-${Date.now()}`,
    time: makeTimeLabel(new Date()),
    level,
    source,
    text,
  } as const
}

function buildMissionFeedback(
  status: GroundStationState['missionFeedback']['status'],
  label: string,
  detail: string,
) {
  return {
    status,
    label,
    detail,
    updatedAt: makeTimeLabel(new Date()),
  }
}

function resolveMissionPlanName(
  source: 'local' | 'vehicle',
  waypointCount: number,
) {
  if (waypointCount === 0) {
    return 'No mission loaded'
  }

  return source === 'vehicle'
    ? `Vehicle mission · ${waypointCount} item(s)`
    : `Local mission · ${waypointCount} item(s)`
}

export function setActiveMissionRuntime(runtime?: ReturnType<typeof createMissionRuntime>) {
  activeMissionRuntime = runtime
}

export function getActiveMissionRuntime() {
  return activeMissionRuntime
}

export function createMissionRuntime({
  bridge,
  getState,
  setState,
}: {
  bridge?: MissionBridge
  getState: () => GroundStationState
  setState: (updater: (state: GroundStationState) => GroundStationState) => void
}) {
  const resolvedBridge = bridge ?? createTauriMissionBridge()
  let transfer: TransferSession = null
  let downloadBaseline: MissionWaypoint[] = []
  let downloadBaselineMission: GroundStationState['mission'] | null = null
  let downloadMergeReference: GroundStationState['mission'] | null = null
  let transferIdleTimer: ReturnType<typeof setTimeout> | undefined
  let transferTotalTimer: ReturnType<typeof setTimeout> | undefined
  const clearTransferTimers = () => { clearTimeout(transferIdleTimer); clearTimeout(transferTotalTimer); clearUploadAckFallbackTimer() }
  const armTransferTimeout = (resetTotal = false) => {
    const session = transfer
    clearTimeout(transferIdleTimer)
    const expire = () => {
      if (!session || transfer !== session) return
      transfer = null
      failMissionAction('Mission transfer timed out. Vehicle state is unconfirmed; read back before retrying.')
    }
    transferIdleTimer = setTimeout(expire, TRANSFER_IDLE_TIMEOUT_MS)
    if (resetTotal) { clearTimeout(transferTotalTimer); transferTotalTimer = setTimeout(expire, TRANSFER_TOTAL_TIMEOUT_MS) }
  }
  let uploadAckFallbackTimer: ReturnType<typeof setTimeout> | null = null

  const clearUploadAckFallbackTimer = () => {
    if (!uploadAckFallbackTimer) {
      return
    }

    clearTimeout(uploadAckFallbackTimer)
    uploadAckFallbackTimer = null
  }

  const resetMissionDiff = () => ({
    status: 'idle' as const,
    summary: 'Download a vehicle mission to compare it against local staging.',
    comparedAt: '--:--:--',
    canRestore: false,
    rows: [],
    items: [
      {
        level: 'info' as const,
        text: 'The diff summary appears after a mission download completes and compares vehicle mission content against the previous local plan.',
      },
    ],
  })

  const applyValidationResult = (result: ReturnType<typeof buildMissionValidation>) => {
    setState((state) => ({
      ...state,
      missionValidation: {
        status: result.status,
        summary: result.summary,
        checkedAt: result.checkedAt,
        items: result.items,
      },
    }))
  }

  const normalizeMissionWaypoints = (
    waypoints: MissionWaypoint[],
    preferredCurrentWaypointId: string,
  ) => {
    let activeAssigned = false

    const normalizedWaypoints = waypoints.map((waypoint, index) => {
      let status = waypoint.status

      if (waypoint.id === preferredCurrentWaypointId) {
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

      return index === 0 ? { ...waypoint, status: 'active' as const } : waypoint
    })

    const activeWaypoint =
      normalizedWaypoints.find((waypoint) => waypoint.status === 'active') ?? normalizedWaypoints[0]

    return {
      waypoints: normalizedWaypoints,
      currentWaypointId: activeWaypoint?.id ?? '',
      activeCommand: activeWaypoint?.action ?? 'Mission staging ready',
    }
  }

  const applyWaypointField = (
    waypoint: MissionWaypoint,
    field: GroundStationState['missionDiff']['rows'][number]['fieldDiffs'][number]['key'],
    source: MissionWaypoint,
  ): MissionWaypoint => {
    switch (field) {
      case 'type':
        return { ...waypoint, type: source.type }
      case 'lat':
        return { ...waypoint, lat: source.lat }
      case 'lon':
        return { ...waypoint, lon: source.lon }
      case 'alt':
        return { ...waypoint, alt: source.alt }
      case 'action':
        return { ...waypoint, action: source.action }
      case 'acceptanceRadius':
        return { ...waypoint, acceptanceRadius: source.acceptanceRadius }
      default:
        return waypoint
    }
  }

  const writeMissionStatus = (text: string, level: 'info' | 'good' | 'warn' = 'info') => {
    setState((state) => ({
      ...state,
      missionSyncLabel: text,
      timeline: [
        {
          id: `mission-${Date.now()}`,
          time: makeTimeLabel(new Date()),
          level,
          text,
        },
        ...state.timeline,
      ].slice(0, 6),
      console: {
        ...state.console,
        logs: [buildLog('mission', text, level === 'warn' ? 'warn' : 'info'), ...state.console.logs].slice(0, 8),
      },
      }))
  }

  const failMissionAction = (text: string) => {
    clearTransferTimers()
    setState((state) => ({
      ...state,
      mission: {
        ...state.mission,
        syncState: 'dirty',
      },
      missionTransfer: {
        ...state.missionTransfer,
        active: false,
        direction: 'idle',
        phase: text,
      },
      missionFeedback: buildMissionFeedback('rejected', 'Mission Action', text),
      link: {
        ...state.link,
        ackPending: Math.max(0, state.link.ackPending - 1),
      },
      console: {
        ...state.console,
        ackState: 'idle',
      },
    }))
    writeMissionStatus(text, 'warn')
  }

  const finalizeUpload = (result: number, detail: string, summary: string) => {
    clearTransferTimers()
    const uploaded = transfer?.direction === 'upload' ? transfer.waypoints.map(toMissionItemRequest) : []
    transfer = null
    setState((state) => ({
      ...state,
      mission: {
        ...state.mission,
        planName: resolveMissionPlanName('local', state.mission.waypoints.length),
        syncState: result === 0 && JSON.stringify(state.mission.waypoints.map(toMissionItemRequest)) === JSON.stringify(uploaded) ? 'synced' : 'dirty',
      },
      missionTransfer: {
        active: false,
        direction: 'idle',
        completed: result === 0 ? state.missionTransfer.total : state.missionTransfer.completed,
        total: state.missionTransfer.total,
        phase: detail,
      },
      missionFeedback: buildMissionFeedback(
        result === 0 ? 'accepted' : 'rejected',
        'Upload Mission',
        detail,
      ),
      link: {
        ...state.link,
        ackPending: Math.max(0, state.link.ackPending - 1),
      },
      console: {
        ...state.console,
        ackState: result === 0 ? 'ok' : 'idle',
      },
      missionSyncLabel: summary,
    }))
    writeMissionStatus(summary, result === 0 ? 'good' : 'warn')
  }

  const cancelTransfer = (detail = 'Mission transfer cancelled because the link session ended.') => {
    if (!transfer) return
    transfer = null
    failMissionAction(detail)
  }

  return {
    cancelTransfer,
    async validate() {
      const result = buildMissionValidation(getState())
      applyValidationResult(result)
      writeMissionStatus(result.summary, result.ok ? 'good' : 'warn')

      setState((state) => ({
        ...state,
        missionFeedback: buildMissionFeedback(
          result.ok ? 'accepted' : 'rejected',
          'Validate Mission',
          result.summary,
        ),
      }))

      if (!result.ok) {
        setState((state) => ({
          ...state,
          mission: {
            ...state.mission,
            syncState: 'dirty',
          },
        }))
      }
    },
    clearLocal() {
      cancelTransfer('Local mission cleared during transfer.')
      transfer = null
      setState((state) => ({
        ...state,
        waypointCount: 0,
        mission: {
          ...state.mission,
          planName: 'No mission loaded',
          syncState: 'dirty',
          waypoints: [],
          currentWaypointId: '',
          progressPercent: 0,
          activeCommand: 'Mission staging cleared',
        },
        missionTransfer: {
          active: false,
          direction: 'idle',
          completed: 0,
          total: 0,
          phase: 'No active transfer',
        },
        missionValidation: {
          status: 'idle',
          summary: 'Mission changed locally. Validate before upload.',
          checkedAt: '--:--:--',
          items: [
            {
              level: 'info',
              text: 'Mission staging is empty. Add or download waypoints before validating.',
            },
          ],
        },
        missionDiff: {
          ...resetMissionDiff(),
        },
        missionFeedback: buildMissionFeedback(
          'accepted',
          'Clear Local',
          'Local mission staging cleared.',
        ),
        missionSyncLabel: 'Local mission staging cleared',
      }))
      writeMissionStatus('Local mission staging cleared', 'info')
    },
    keepDownloadedMission() {
      downloadBaseline = []
      downloadBaselineMission = null
      downloadMergeReference = null
      setState((state) => ({
        ...state,
        missionDiff: {
          status: 'same',
          summary: 'Downloaded vehicle mission accepted for local staging',
          comparedAt: makeTimeLabel(new Date()),
          canRestore: false,
          rows: [],
          items: [
            {
              level: 'info',
              text: 'The downloaded vehicle mission remains the active local staging plan.',
            },
          ],
        },
        missionFeedback: buildMissionFeedback(
          'accepted',
          'Keep Downloaded',
          'Downloaded vehicle mission accepted for local staging.',
        ),
      }))
      writeMissionStatus('Downloaded vehicle mission accepted for local staging', 'good')
    },
    restoreLocalDraft() {
      if (!downloadBaselineMission) {
        return
      }

      const restoredMission = structuredClone(downloadBaselineMission)
      downloadBaseline = []
      downloadBaselineMission = null
      downloadMergeReference = null

      setState((state) => ({
        ...state,
        mission: {
          ...restoredMission,
          syncState: 'dirty',
        },
        waypointCount: restoredMission.waypoints.length,
        missionTransfer: {
          active: false,
          direction: 'idle',
          completed: 0,
          total: 0,
          phase: 'No active transfer',
        },
        missionValidation: {
          status: 'idle',
          summary: 'Mission changed locally. Validate before upload.',
          checkedAt: '--:--:--',
          items: [
            {
              level: 'info',
              text: 'Local mission draft restored. Re-run Validate before upload to refresh structural checks.',
            },
          ],
        },
        missionDiff: {
          ...resetMissionDiff(),
        },
        missionFeedback: buildMissionFeedback(
          'accepted',
          'Restore Local Draft',
          'Pre-download local mission restored locally.',
        ),
        missionSyncLabel: 'Pre-download local mission restored locally',
      }))
      writeMissionStatus('Pre-download local mission restored locally', 'info')
    },
    useLocalMissionDiffRow(index: number) {
      if (!downloadMergeReference) {
        return
      }

      const rowIndex = index - 1
      const state = getState()
      const localWaypoint = downloadMergeReference.waypoints[rowIndex]
      const currentWaypoints = structuredClone(state.mission.waypoints)

      if (localWaypoint) {
        const currentWaypoint = currentWaypoints[rowIndex]

        if (currentWaypoint) {
          currentWaypoints[rowIndex] = {
            ...localWaypoint,
            id: currentWaypoint.id,
            status: currentWaypoint.status,
          }
        } else {
          currentWaypoints.splice(rowIndex, 0, {
            ...localWaypoint,
            id: `wp-${rowIndex + 1}`,
            status: 'queued',
          })
        }
      } else if (currentWaypoints[rowIndex]) {
        currentWaypoints.splice(rowIndex, 1)
      } else {
        return
      }

      const normalizedMission = normalizeMissionWaypoints(currentWaypoints, state.mission.currentWaypointId)
      const missionDiff = buildMissionDiffSummary(downloadMergeReference.waypoints, normalizedMission.waypoints)

      setState((current) => ({
        ...current,
        mission: {
          ...current.mission,
          syncState: 'dirty',
          currentWaypointId: normalizedMission.currentWaypointId,
          activeCommand: normalizedMission.activeCommand,
          waypoints: normalizedMission.waypoints,
        },
        waypointCount: normalizedMission.waypoints.length,
        missionDiff,
        missionSyncLabel: `Local draft applied to mission row ${index}`,
      }))
      writeMissionStatus(`Local draft applied to mission row ${index}`, 'info')
    },
    keepVehicleMissionDiffRow(index: number) {
      if (!downloadMergeReference) {
        return
      }

      const rowIndex = index - 1
      const state = getState()
      const currentWaypoint = state.mission.waypoints[rowIndex]
      const nextReferenceWaypoints = structuredClone(downloadMergeReference.waypoints)

      if (currentWaypoint) {
        if (nextReferenceWaypoints[rowIndex]) {
          nextReferenceWaypoints[rowIndex] = {
            ...nextReferenceWaypoints[rowIndex],
            type: currentWaypoint.type,
            lat: currentWaypoint.lat,
            lon: currentWaypoint.lon,
            alt: currentWaypoint.alt,
            action: currentWaypoint.action,
            acceptanceRadius: currentWaypoint.acceptanceRadius,
          }
        } else {
          nextReferenceWaypoints.splice(rowIndex, 0, {
            ...currentWaypoint,
            status: 'queued',
          })
        }
      } else if (nextReferenceWaypoints[rowIndex]) {
        nextReferenceWaypoints.splice(rowIndex, 1)
      } else {
        return
      }

      downloadMergeReference = {
        ...downloadMergeReference,
        waypoints: nextReferenceWaypoints.map((waypoint, nextIndex) => ({
          ...waypoint,
          index: nextIndex + 1,
        })),
      }

      const missionDiff = buildMissionDiffSummary(downloadMergeReference.waypoints, state.mission.waypoints)

      setState((current) => ({
        ...current,
        missionDiff,
        missionSyncLabel: `Vehicle mission accepted for row ${index}`,
      }))
      writeMissionStatus(`Vehicle mission accepted for row ${index}`, 'good')
    },
    useLocalMissionDiffField(
      index: number,
      field: GroundStationState['missionDiff']['rows'][number]['fieldDiffs'][number]['key'],
    ) {
      if (!downloadMergeReference) {
        return
      }

      const rowIndex = index - 1
      const state = getState()
      const localWaypoint = downloadMergeReference.waypoints[rowIndex]
      const currentWaypoint = state.mission.waypoints[rowIndex]

      if (!localWaypoint || !currentWaypoint) {
        return
      }

      const currentWaypoints = structuredClone(state.mission.waypoints)
      currentWaypoints[rowIndex] = applyWaypointField(currentWaypoint, field, localWaypoint)

      const normalizedMission = normalizeMissionWaypoints(currentWaypoints, state.mission.currentWaypointId)
      const missionDiff = buildMissionDiffSummary(downloadMergeReference.waypoints, normalizedMission.waypoints)

      setState((current) => ({
        ...current,
        mission: {
          ...current.mission,
          syncState: 'dirty',
          currentWaypointId: normalizedMission.currentWaypointId,
          activeCommand: normalizedMission.activeCommand,
          waypoints: normalizedMission.waypoints,
        },
        waypointCount: normalizedMission.waypoints.length,
        missionDiff,
        missionSyncLabel: `Local ${field} restored for row ${index}`,
      }))
      writeMissionStatus(`Local ${field} restored for row ${index}`, 'info')
    },
    keepVehicleMissionDiffField(
      index: number,
      field: GroundStationState['missionDiff']['rows'][number]['fieldDiffs'][number]['key'],
    ) {
      if (!downloadMergeReference) {
        return
      }

      const rowIndex = index - 1
      const state = getState()
      const currentWaypoint = state.mission.waypoints[rowIndex]
      const referenceWaypoint = downloadMergeReference.waypoints[rowIndex]

      if (!currentWaypoint || !referenceWaypoint) {
        return
      }

      const nextReferenceWaypoints = structuredClone(downloadMergeReference.waypoints)
      nextReferenceWaypoints[rowIndex] = applyWaypointField(referenceWaypoint, field, currentWaypoint)

      downloadMergeReference = {
        ...downloadMergeReference,
        waypoints: nextReferenceWaypoints.map((waypoint, nextIndex) => ({
          ...waypoint,
          index: nextIndex + 1,
        })),
      }

      const missionDiff = buildMissionDiffSummary(downloadMergeReference.waypoints, state.mission.waypoints)

      setState((current) => ({
        ...current,
        missionDiff,
        missionSyncLabel: `Vehicle ${field} accepted for row ${index}`,
      }))
      writeMissionStatus(`Vehicle ${field} accepted for row ${index}`, 'good')
    },
    async upload() {
      if (transfer) return
      clearTransferTimers()
      const state = getState()
      const validation = buildMissionValidation(state)
      applyValidationResult(validation)
      if (!validation.ok) {
        writeMissionStatus(validation.summary, 'warn')
        return
      }

      transfer = {
        direction: 'upload',
        count: state.mission.waypoints.length,
        waypoints: structuredClone(state.mission.waypoints),
        requested: new Set(),
      }

      setState((current) => ({
        ...current,
        mission: {
          ...current.mission,
          planName: resolveMissionPlanName('local', current.mission.waypoints.length),
          syncState: 'pending',
        },
        missionTransfer: {
          active: true,
          direction: 'upload',
          completed: 0,
          total: state.mission.waypoints.length,
          phase: 'Waiting for vehicle mission item requests',
        },
        missionFeedback: buildMissionFeedback(
          'pending',
          'Upload Mission',
          `Waiting for vehicle mission item requests for ${state.mission.waypoints.length} item(s).`,
        ),
        link: {
          ...current.link,
          ackPending: current.link.ackPending + 1,
        },
        console: {
          ...current.console,
          ackState: 'pending',
          lastCommand: 'mission upload',
        },
        missionSyncLabel: `Mission upload started: ${state.mission.waypoints.length} item(s) advertised`,
      }))

      const session = transfer
      armTransferTimeout(true)
      try {
        await resolvedBridge.sendCount({ count: state.mission.waypoints.length })
        if (transfer !== session) return
        writeMissionStatus(`Mission upload started: ${state.mission.waypoints.length} item(s) advertised`, 'info')
      } catch (error) {
        if (transfer !== session) return
        transfer = null
        failMissionAction(
          `Mission upload failed to start: ${describeInvokeError(error)}`,
        )
      }
    },
    async download() {
      if (transfer) return
      clearTransferTimers()
      downloadBaselineMission = structuredClone(getState().mission)
      downloadMergeReference = structuredClone(getState().mission)
      downloadBaseline = structuredClone(getState().mission.waypoints)
      transfer = {
        direction: 'download',
        expectedCount: null,
        items: [],
      }

      setState((state) => ({
        ...state,
        mission: {
          ...state.mission,
          syncState: 'pending',
        },
        missionTransfer: {
          active: true,
          direction: 'download',
          completed: 0,
          total: 0,
          phase: 'Waiting for vehicle mission count',
        },
        missionFeedback: buildMissionFeedback(
          'pending',
          'Download Mission',
          'Waiting for vehicle mission count.',
        ),
        link: {
          ...state.link,
          ackPending: state.link.ackPending + 1,
        },
        console: {
          ...state.console,
          ackState: 'pending',
          lastCommand: 'mission download',
        },
        missionSyncLabel: 'Mission download requested: waiting for vehicle mission count',
      }))

      const session = transfer
      armTransferTimeout(true)
      try {
        await resolvedBridge.requestList()
        if (transfer !== session) return
        writeMissionStatus('Mission download requested: waiting for vehicle mission count', 'info')
      } catch (error) {
        if (transfer !== session) return
        transfer = null
        failMissionAction(
          `Mission download failed to start: ${describeInvokeError(error)}`,
        )
      }
    },
    async handleTelemetryEvent(event: MavlinkTelemetryEvent) {
      if (event.type === 'missionRequestInt' && transfer?.direction === 'upload') {
        const session = transfer
        const uploadCount = session.count
        const isFinalUploadItem = event.sequence + 1 >= uploadCount
        const awaitingUploadAck = isFinalUploadItem && uploadAckFallbackTimer != null
        const waypoint = session.waypoints[event.sequence]
        if (!waypoint) {
          writeMissionStatus(`Vehicle requested missing mission item ${event.sequence + 1}`, 'warn')
          return
        }

        session.requested.add(event.sequence)
        if (isFinalUploadItem) clearUploadAckFallbackTimer()
        armTransferTimeout()
        try {
          await resolvedBridge.sendItem(toMissionItemRequest(waypoint, event.sequence))

          if (transfer !== session) {
            return
          }

          setState((state) => ({
            ...state,
            mission: {
              ...state.mission,
              syncState: 'pending',
            },
            missionTransfer: {
              ...state.missionTransfer,
              active: true,
              direction: 'upload',
              completed: Math.min(event.sequence + 1, uploadCount),
              total: uploadCount,
              phase: awaitingUploadAck
                ? 'Awaiting vehicle mission acknowledgement'
                : isFinalUploadItem
                ? 'Awaiting vehicle mission acknowledgement'
                : `Streaming mission item ${event.sequence + 1} of ${uploadCount}`,
            },
            missionFeedback: buildMissionFeedback(
              'pending',
              'Upload Mission',
              awaitingUploadAck || isFinalUploadItem
                ? 'All mission items sent. Waiting for vehicle acknowledgement.'
                : `Streaming mission item ${event.sequence + 1} of ${uploadCount}.`,
            ),
            missionSyncLabel: awaitingUploadAck || isFinalUploadItem
              ? 'Mission upload complete on link, waiting for vehicle acknowledgement'
              : `Mission upload streaming item ${event.sequence + 1}/${uploadCount}`,
          }))

          if (isFinalUploadItem) {
            clearUploadAckFallbackTimer()
            uploadAckFallbackTimer = setTimeout(() => {
              if (transfer !== session) {
                return
              }

              finalizeUpload(
                1,
                `Vehicle did not emit MISSION_ACK within ${Math.round(UPLOAD_ACK_GRACE_MS / 1000)} s after the final item. Upload is unconfirmed; read back the vehicle mission before retrying.`,
                'Mission upload unconfirmed: acknowledgement timeout',
              )
            }, UPLOAD_ACK_GRACE_MS)
          }
        } catch (error) {
          if (transfer !== session) return
          transfer = null
          failMissionAction(
            `Mission upload item ${event.sequence + 1} failed: ${describeInvokeError(error)}`,
          )
        }
        return
      }

      if (event.type === 'missionAck' && transfer?.direction === 'upload') {
        if (event.result === 0 && transfer.requested.size !== transfer.count) return
        finalizeUpload(
          event.result,
          event.result === 0
            ? 'Vehicle acknowledged mission upload.'
            : `Vehicle rejected mission upload: code ${event.result}.`,
          event.result === 0
            ? 'Mission upload acknowledged by vehicle'
            : `Mission upload rejected: code ${event.result}`,
        )
        return
      }

      if (event.type === 'missionCount' && transfer?.direction === 'download') {
        const session = transfer
        if (!Number.isInteger(event.count) || event.count < 0 || event.count > 65535) return
        transfer.expectedCount = event.count
        armTransferTimeout()

        if (event.count === 0) {
          clearTransferTimers()
          transfer = null
          void resolvedBridge.sendAck({ result: 0 }).catch(() => undefined)
          const missionDiff = buildMissionDiffSummary(downloadBaseline, [])
          setState((state) => ({
            ...state,
          mission: {
            ...state.mission,
            planName: 'No mission loaded',
            syncState: 'synced',
            waypoints: [],
            currentWaypointId: '',
            },
            missionTransfer: {
              active: false,
              direction: 'idle',
              completed: 0,
              total: 0,
              phase: 'Vehicle reports an empty mission plan',
            },
            missionFeedback: buildMissionFeedback(
              'accepted',
              'Download Mission',
              'Vehicle reports an empty mission plan.',
            ),
            missionDiff,
            waypointCount: 0,
            link: {
              ...state.link,
              ackPending: Math.max(0, state.link.ackPending - 1),
            },
            console: {
              ...state.console,
              ackState: 'ok',
            },
            missionSyncLabel: 'Vehicle reports an empty mission plan',
          }))
          writeMissionStatus('Vehicle reports an empty mission plan', 'good')
          return
        }

        try {
          await resolvedBridge.requestItem({ sequence: 0 })
          if (transfer !== session) return
          setState((state) => ({
            ...state,
            missionTransfer: {
              active: true,
              direction: 'download',
              completed: 0,
              total: event.count,
              phase: `Downloading mission item 1 of ${event.count}`,
            },
            missionFeedback: buildMissionFeedback(
              'pending',
              'Download Mission',
              `Vehicle reported ${event.count} mission item(s). Starting download.`,
            ),
            missionSyncLabel: `Mission download started: ${event.count} item(s) reported by vehicle`,
          }))
        } catch (error) {
          if (transfer !== session) return
          transfer = null
          failMissionAction(
            `Mission download request failed: ${describeInvokeError(error)}`,
          )
        }
        return
      }

      if (event.type === 'missionItemInt' && transfer?.direction === 'download') {
        const session = transfer
        const expectedCount = session.expectedCount
        if (expectedCount === null || !Number.isInteger(event.sequence) || event.sequence < 0 || event.sequence >= expectedCount) return
        const downloaded = fromMissionItemEvent(event)
        session.items[event.sequence] = downloaded
        armTransferTimeout()
        let nextSequence = 0
        while (nextSequence < expectedCount && session.items[nextSequence]) nextSequence++

        if (nextSequence < expectedCount) {
          try {
            await resolvedBridge.requestItem({ sequence: nextSequence })
            if (transfer !== session) return
            setState((state) => ({
              ...state,
              missionTransfer: {
                ...state.missionTransfer,
                active: true,
                direction: 'download',
                completed: Math.min(event.sequence + 1, expectedCount),
                total: expectedCount,
                phase: `Downloading mission item ${nextSequence + 1} of ${expectedCount}`,
              },
              missionFeedback: buildMissionFeedback(
                'pending',
                'Download Mission',
                `Downloading mission item ${nextSequence + 1} of ${expectedCount}.`,
              ),
              missionSyncLabel: `Mission download streaming item ${nextSequence}/${expectedCount}`,
            }))
          } catch (error) {
            if (transfer !== session) return
            transfer = null
            failMissionAction(
              `Mission download request failed: ${describeInvokeError(error)}`,
            )
          }
          return
        }

        const downloadedWaypoints = transfer.items
          .slice(0, expectedCount)
          .filter((waypoint): waypoint is MissionWaypoint => waypoint !== undefined)
          .map((waypoint, index) => ({
            ...waypoint,
            index: index + 1,
            status: index === 0 ? ('active' as const) : ('queued' as const),
          }))

        try {
          await resolvedBridge.sendAck({ result: 0 })
          if (transfer !== session) return
        } catch (error) {
          if (transfer !== session) return
          transfer = null
          failMissionAction(
            `Mission download acknowledgement failed: ${describeInvokeError(error)}`,
          )
          return
        }

        clearTransferTimers()
        transfer = null
        const missionDiff = buildMissionDiffSummary(downloadBaseline, downloadedWaypoints)

        setState((state) => ({
          ...state,
          mission: {
            ...state.mission,
            planName: resolveMissionPlanName('vehicle', downloadedWaypoints.length),
            syncState: 'synced',
            currentWaypointId: downloadedWaypoints[0]?.id ?? '',
            progressPercent: 0,
            activeCommand: downloadedWaypoints[0]?.action ?? state.mission.activeCommand,
            waypoints: downloadedWaypoints,
          },
          missionTransfer: {
            active: false,
            direction: 'idle',
            completed: downloadedWaypoints.length,
            total: downloadedWaypoints.length,
            phase: `Download complete: ${downloadedWaypoints.length} item(s) loaded`,
          },
          missionFeedback: buildMissionFeedback(
            'accepted',
            'Download Mission',
            `Mission download completed with ${downloadedWaypoints.length} item(s).`,
          ),
          missionDiff,
          waypointCount: downloadedWaypoints.length,
          link: {
            ...state.link,
            ackPending: Math.max(0, state.link.ackPending - 1),
          },
          console: {
            ...state.console,
            ackState: 'ok',
          },
          missionSyncLabel: `Mission download completed: ${downloadedWaypoints.length} item(s) loaded`,
        }))
        writeMissionStatus(
          `Mission download completed: ${downloadedWaypoints.length} item(s) loaded`,
          'good',
        )
      }
    },
  }
}
