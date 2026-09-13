import type {
  CalibrationStage,
  CalibrationWorkflowName,
  ConsoleLogEntry,
  GroundStationState,
  TimelineEvent,
} from '../types/ground-station'
import { createTauriBootstrapBridge } from '../bridges/tauriBootstrapBridge'
import { debugRuntimeLog } from '../bridges/tauriRuntime'
import { getActiveMissionRuntime } from '../services/missionRuntime'
import { getActiveVehicleActionRuntime } from '../services/vehicleActionRuntime'
import { applyFmtRuntimeFromNamedValue } from '../view-models/fmtRuntime'
import {
  createMavlinkPacketParser,
} from './mavlinkPacketParser'
import type {
  GroundStationTelemetryAdapter,
  GroundStationTelemetrySink,
} from './telemetryAdapter'

export interface MavlinkTelemetryConfig {
  label: string
  protocol: 'udp' | 'tcp' | 'serial'
  endpoint: string
  baudRate?: number
}

export interface MavlinkPacketFrame {
  size: number
  payloadHex: string
  peer: string
}

export type MavlinkTelemetryEvent =
  | {
      type: 'status'
      status: 'connecting' | 'connected' | 'disconnected' | 'error'
      detail?: string
    }
  | {
      type: 'heartbeat'
      mode: string
      armState: string
      mavType: number
    }
  | {
      type: 'text'
      severity: 'info' | 'warn' | 'error'
      source: string
      text: string
    }
  | {
      type: 'serialControl'
      device: number
      flags: number
      text: string
    }
  | {
      type: 'sysStatus'
      loadPercent: number
      voltage: number
      current: number
      remainingPercent: number
    }
  | {
      type: 'systemTime'
      bootTimeMs: number
      unixTimeValid: boolean
      unixTimeIso: string
    }
  | {
      type: 'globalPosition'
      lat: number
      lon: number
      alt: number
      relativeAlt: number
      groundSpeed: number
      verticalSpeed: number
      headingDeg: number
    }
  | {
      type: 'attitude'
      rollDeg: number
      pitchDeg: number
      yawDeg: number
    }
  | {
      type: 'rcChannelsRaw'
      port: number
      rssi: number
      channels: number[]
    }
  | {
      type: 'servoOutputRaw'
      port: number
      outputs: number[]
    }
  | {
      type: 'gpsRaw'
      fixLabel: string
      satellites: number
      lat: number
      lon: number
      alt: number
    }
  | {
      type: 'localPositionNed'
      x: number
      y: number
      z: number
      vx: number
      vy: number
      vz: number
    }
  | {
      type: 'homePosition'
      lat: number
      lon: number
      alt: number
    }
  | {
      type: 'batteryStatus'
      voltage: number
      current: number
      remainingPercent: number
      cellsLabel: string
    }
  | {
      type: 'missionCurrent'
      sequence: number
    }
  | {
      type: 'missionCount'
      count: number
    }
  | {
      type: 'missionRequestInt'
      sequence: number
    }
  | {
      type: 'missionItemInt'
      sequence: number
      command: number
      frame: number
      current: boolean
      autocontinue: boolean
      lat: number
      lon: number
      alt: number
      param1: number
      param2: number
      param3: number
      param4: number
    }
  | {
      type: 'missionItemReached'
      sequence: number
    }
  | {
      type: 'missionAck'
      result: number
    }
  | {
      type: 'commandAck'
      command: number
      result: number
    }
  | {
      type: 'radioStatus'
      rssi: number
      remoteRssi: number
      noise: number
      remoteNoise: number
      txBuffer: number
      rxErrors: number
      fixedCount: number
    }
  | {
      type: 'timesync'
      syncActive: boolean
      skewMs: number
    }
  | {
      type: 'powerStatus'
      logicRailVoltage: number
      servoRailVoltage: number
      flags: number
      flagsLabel: string
    }
  | {
      type: 'autopilotVersion'
      firmwareLabel: string
      boardLabel: string
      vendorId: number
      productId: number
      capabilitiesHex: string
      flightCustomVersion: string
    }
  | {
      type: 'namedValueInt'
      timeBootMs: number
      name: string
      value: number
    }
  | {
      type: 'namedValueFloat'
      timeBootMs: number
      name: string
      value: number
    }
  | {
      type: 'extendedSysState'
      vtolState: string
      landedState: string
    }
  | {
      type: 'vfrHud'
      airspeed: number
      groundSpeed: number
      headingDeg: number
      throttlePercent: number
      alt: number
      climb: number
    }
  | {
      type: 'ekfStatus'
      velocityVariance: number
      positionHorizontalVariance: number
      positionVerticalVariance: number
      compassVariance: number
      terrainAltitudeVariance: number
      airspeedVariance: number
      flags: number
    }
  | {
      type: 'navControllerOutput'
      navRollDeg: number
      navPitchDeg: number
      navBearingDeg: number
      targetBearingDeg: number
      waypointDistanceM: number
      altitudeErrorM: number
      airspeedErrorMps: number
      crossTrackErrorM: number
    }
  | {
      type: 'paramValue'
      paramId: string
      value: number
      index: number
      count: number
      paramType: number
    }
  | ({
      type: 'packet'
    } & MavlinkPacketFrame)

export type MavlinkSemanticEvent = Exclude<
  MavlinkTelemetryEvent,
  { type: 'status' } | { type: 'packet' }
>

const MAX_CONSOLE_LOGS = 8
/* The Console page renders one visual line per transcript entry. `mcn list`,
 * `param show`, and similar shell commands emit 50 – 80 lines per response.
 * The previous cap of 12 discarded almost every response before the operator
 * could read it. Keep enough buffer for a few full command outputs. */
const MAX_CONSOLE_TRANSCRIPT = 500
const MAX_TIMELINE_EVENTS = 6
const VTOL_MAV_TYPES = new Set([19, 20, 21, 22, 23, 24, 25])
const MAV_TYPE_LABELS: Record<number, string> = {
  19: 'VTOL Duorotor',
  20: 'VTOL Quadrotor',
  21: 'VTOL Tiltrotor',
  22: 'VTOL Fixedrotor',
  23: 'VTOL Tailsitter',
  24: 'VTOL Reserved4',
  25: 'VTOL Reserved5',
}
const MAV_PROTOCOL_CAPABILITY_PARAM_FLOAT = 2n
const MAV_PROTOCOL_CAPABILITY_MISSION_INT = 4n
const MAV_PROTOCOL_CAPABILITY_FTP = 32n
const MAV_PROTOCOL_CAPABILITY_MAVLINK2 = 8192n

function decodeCapabilityFlags(capabilitiesHex: string) {
  const capabilityBits = BigInt(capabilitiesHex)

  return {
    capabilityBitsHex: capabilitiesHex,
    hasMissionInt: (capabilityBits & MAV_PROTOCOL_CAPABILITY_MISSION_INT) !== 0n,
    hasParamFloat: (capabilityBits & MAV_PROTOCOL_CAPABILITY_PARAM_FLOAT) !== 0n,
    hasFtp: (capabilityBits & MAV_PROTOCOL_CAPABILITY_FTP) !== 0n,
    hasMavlink2: (capabilityBits & MAV_PROTOCOL_CAPABILITY_MAVLINK2) !== 0n,
  }
}

function describeMavType(mavType: number) {
  return MAV_TYPE_LABELS[mavType] ?? `MAV type ${mavType}`
}

export interface MavlinkTelemetryTransport {
  supportsSemanticEvents?: boolean
  connect: (
    config: MavlinkTelemetryConfig,
    onEvent: (event: MavlinkTelemetryEvent) => void,
  ) => void | Promise<void>
  disconnect: () => void | Promise<void>
}

function makeTimeLabel(date: Date) {
  const pad2 = (value: number) => value.toString().padStart(2, '0')

  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}

function buildStatusLog(
  label: string,
  status: 'connecting' | 'connected' | 'disconnected' | 'error',
  detail?: string,
): ConsoleLogEntry {
  const text =
    detail ??
    (status === 'connecting'
      ? `${label} telemetry session is opening.`
      : status === 'connected'
        ? `${label} telemetry session is live.`
        : status === 'disconnected'
          ? `${label} telemetry session closed.`
          : `${label} telemetry session reported an error.`)

  return {
    id: `mavlink-status-${status}-${Date.now()}`,
    time: makeTimeLabel(new Date()),
    level: status === 'error' ? 'warn' : 'info',
    source: 'mavlink',
    text,
  }
}

function buildTextLog(
  severity: 'info' | 'warn' | 'error',
  source: string,
  text: string,
): ConsoleLogEntry {
  return {
    id: `mavlink-text-${Date.now()}`,
    time: makeTimeLabel(new Date()),
    level: severity === 'error' ? 'warn' : severity,
    source,
    text,
  }
}

function buildConsoleOutputLog(
  text: string,
  source: 'console' | 'mcn' | 'param' | 'syscmd',
): ConsoleLogEntry | null {
  const trimmedText = text.replace(/\0/g, '').trimEnd()

  if (!trimmedText) {
    return null
  }

  return {
    id: `console-stream-${Date.now()}`,
    time: makeTimeLabel(new Date()),
    level: 'info',
    source,
    text: trimmedText,
  }
}

function classifyConsoleOutputSource(state: GroundStationState, text: string) {
  const lastCommand = state.console.lastCommand.trim().toLowerCase()

  if (state.console.activeEchoTopic || lastCommand.startsWith('mcn ')) {
    return 'mcn' as const
  }

  if (lastCommand.startsWith('param ') || text.includes('param')) {
    return 'param' as const
  }

  if (
    lastCommand.startsWith('act ')
    || lastCommand.startsWith('syscmd')
    || text.includes('act ')
    || text.includes('syscmd')
  ) {
    return 'syscmd' as const
  }

  return 'console' as const
}

function shouldMirrorTextToTranscript(state: GroundStationState, source: string) {
  if (source !== 'mavlink') {
    return false
  }

  const lastCommand = state.console.lastCommand.trim().toLowerCase()
  return (
    Boolean(state.console.activeEchoTopic)
    || lastCommand.startsWith('mcn ')
    || lastCommand.startsWith('param ')
    || lastCommand.startsWith('act ')
    || lastCommand.startsWith('syscmd')
  )
}

function buildTimelineLevel(severity: 'info' | 'warn' | 'error'): TimelineEvent['level'] {
  return severity === 'info' ? 'info' : 'warn'
}

function buildTextTimelineEvent(
  severity: 'info' | 'warn' | 'error',
  source: string,
  text: string,
): TimelineEvent {
  return {
    id: `mavlink-text-${Date.now()}`,
    time: makeTimeLabel(new Date()),
    level: buildTimelineLevel(severity),
    text: `[${source}] ${text}`,
  }
}

function calibrationWorkflowFromText(text: string): CalibrationWorkflowName | null {
  const normalizedText = text.toLowerCase()

  if (normalizedText.includes('2 gyro')) {
    return 'Gyro'
  }
  if (normalizedText.includes('2 accel')) {
    return 'Accelerometer'
  }
  if (normalizedText.includes('2 mag')) {
    return 'Magnetometer'
  }
  if (normalizedText.includes('2 level')) {
    return 'Level'
  }

  return null
}

function parseCalibrationProgress(text: string) {
  const match = text.match(/\[cal\]\s+progress\s+<(\d+)>/i)
  return match ? Number.parseInt(match[1] ?? '0', 10) : null
}

function formatCalibrationOrientation(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase()
}

function parseCalibrationOrientationDetected(text: string) {
  const match = text.match(/\[cal\]\s+(\w+)\s+orientation detected/i)
  return match?.[1] ? formatCalibrationOrientation(match[1]) : null
}

function parseCalibrationSideDone(text: string) {
  const match = text.match(/\[cal\]\s+(\w+)\s+side done/i)
  return match?.[1] ? formatCalibrationOrientation(match[1]) : null
}

function isCalibrationComplete(text: string) {
  return /\[cal\]\s+calibration done:/i.test(text)
}

function isCalibrationFailure(
  event: Extract<MavlinkTelemetryEvent, { type: 'text' }>,
) {
  if (!event.text.toLowerCase().includes('[cal]')) {
    return false
  }

  return (
    event.severity !== 'info'
    || /\b(fail(?:ed|ure)?|error|cancel(?:led)?|abort(?:ed)?|timeout)\b/i.test(event.text)
  )
}

function getCalibrationProgressDetail(progress: number) {
  if (progress <= 0) {
    return 'Calibration workflow acknowledged. Waiting for vehicle progress updates.'
  }

  return `Calibration progress ${progress}%`
}

function updateCalibrationWorkflow(
  state: GroundStationState,
  workflowName: CalibrationWorkflowName,
  updater: (
    workflow: GroundStationState['calibration']['workflows'][number],
  ) => GroundStationState['calibration']['workflows'][number],
) {
  return state.calibration.workflows.map((workflow) =>
    workflow.name === workflowName ? updater(workflow) : workflow,
  )
}

function buildCalibrationSessionUpdate({
  workflowName,
  stage,
  stageLabel,
  stageDetail,
  progressPercent,
  activeOrientation,
  completedOrientations,
  lastText,
  waitingForOperatorMotion,
}: {
  workflowName: CalibrationWorkflowName
  stage: CalibrationStage
  stageLabel: string
  stageDetail: string
  progressPercent: number
  activeOrientation: string
  completedOrientations: string[]
  lastText: string
  waitingForOperatorMotion: boolean
}) {
  return {
    workflow: workflowName,
    stage,
    stageLabel,
    stageDetail,
    progressPercent,
    lastText,
    waitingForOperatorMotion,
    activeOrientation,
    completedOrientations,
  }
}

function inferCellsLabel(voltage: number) {
  const estimatedCellCount = Math.max(1, Math.round(voltage / 3.8))
  return `${estimatedCellCount}S estimated`
}

function normalizeRcChannel(value: number, trim: number, span = 500) {
  return Math.max(-1, Math.min(1, (value - trim) / span))
}

function normalizeActuatorOutput(value: number) {
  return Math.max(0, Math.min(1, (value - 1000) / 1000))
}

function formatParameterValue(nextValue: number, currentValue?: string) {
  if (currentValue?.includes('.')) {
    const decimals = currentValue.split('.')[1]?.length ?? 2
    return nextValue.toFixed(Math.min(Math.max(decimals, 0), 4))
  }

  if (Number.isInteger(nextValue)) {
    return String(nextValue)
  }

  return nextValue.toFixed(2)
}

/* Locate the (group, record) slot for an incoming PARAM_VALUE message.
 *
 * FMT firmware emits a flat name in `param_id` (e.g. "ROLL_P") — there is no
 * group prefix on the wire, only inside the GCS's internal model. So when a
 * dot is present we honour the explicit (group, record) split; otherwise we
 * scan the existing groups for any record with a matching bare name. If
 * nothing claims it, the parameter falls into a synthetic "FMT" group rather
 * than being silently dropped. */
function resolveParamLocation(
  state: GroundStationState,
  paramId: string,
): { groupName: string; recordName: string } {
  const dotIndex = paramId.indexOf('.')
  if (dotIndex >= 0) {
    return {
      groupName: paramId.slice(0, dotIndex),
      recordName: paramId.slice(dotIndex + 1),
    }
  }

  const owner = state.parameterGroups.find((group) =>
    group.records.some((record) => record.name === paramId),
  )

  return {
    groupName: owner?.name ?? 'FMT',
    recordName: paramId,
  }
}

function appendTrackPoint(
  track: Array<{ lat: number; lon: number }>,
  lat: number,
  lon: number,
) {
  const lastPoint = track[track.length - 1]
  const movedEnough =
    !lastPoint || Math.abs(lastPoint.lat - lat) > 0.00001 || Math.abs(lastPoint.lon - lon) > 0.00001

  if (!movedEnough) {
    return track
  }

  return [...track, { lat, lon }].slice(-32)
}

function formatMissionStatus(sequence: number, waypointType: string) {
  return `${waypointType} ${sequence + 1}`
}

function resolveParameterGroupSyncState(
  records: Array<{ status: 'changed' | 'pending' | 'default' | 'volatile' }>,
) {
  if (records.some((record) => record.status === 'pending')) {
    return 'pending' as const
  }

  if (records.some((record) => record.status === 'changed')) {
    return 'changed' as const
  }

  return 'synced' as const
}

function prependConsoleLog(state: GroundStationState, entry: ConsoleLogEntry) {
  return [entry, ...state.console.logs].slice(0, MAX_CONSOLE_LOGS)
}

function prependTranscript(state: GroundStationState, entry: ConsoleLogEntry) {
  return [entry, ...state.console.transcript].slice(0, MAX_CONSOLE_TRANSCRIPT)
}

function prependTimeline(state: GroundStationState, entry: TimelineEvent) {
  return [entry, ...state.timeline].slice(0, MAX_TIMELINE_EVENTS)
}

function formatBatteryLabel(voltage: number, remainingPercent: number) {
  return `${voltage.toFixed(1)}V / ${remainingPercent < 0 ? '—' : `${Math.round(remainingPercent)}%`}`
}

function toRadians(value: number) {
  return (value * Math.PI) / 180
}

function computeDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number) {
  const earthRadiusM = 6371000
  const deltaLat = toRadians(lat2 - lat1)
  const deltaLon = toRadians(lon2 - lon1)
  const lat1Rad = toRadians(lat1)
  const lat2Rad = toRadians(lat2)
  const a =
    Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2)
    + Math.cos(lat1Rad) * Math.cos(lat2Rad) * Math.sin(deltaLon / 2) * Math.sin(deltaLon / 2)
  return 2 * earthRadiusM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function buildPacketLog(protocol: MavlinkTelemetryConfig['protocol'], frame: MavlinkPacketFrame): ConsoleLogEntry {
  return {
    id: `mavlink-packet-${Date.now()}`,
    time: makeTimeLabel(new Date()),
    level: 'debug',
    source: protocol,
    text: `packet ${frame.size}B from ${frame.peer}`,
  }
}

function buildInfoTimeline(text: string, level: TimelineEvent['level'] = 'info'): TimelineEvent {
  return {
    id: `timeline-${Date.now()}`,
    time: makeTimeLabel(new Date()),
    level,
    text,
  }
}

export function createMavlinkTelemetryAdapter({
  config,
  transport,
}: {
  config: MavlinkTelemetryConfig
  transport: MavlinkTelemetryTransport
}): GroundStationTelemetryAdapter {
  const bootstrapBridge = createTauriBootstrapBridge()
  let sink: GroundStationTelemetrySink | null = null
  let parsePacket = createMavlinkPacketParser()
  let running = false
  let sessionGeneration = 0
  let lastHeartbeatAt: number | null = null
  let linkOpenedAt = 0
  let failed = false
  let watchdog: ReturnType<typeof setInterval> | undefined
  const clearWatchdog = () => { clearInterval(watchdog); watchdog = undefined }
  let heartbeatObservedThisSession = false
  /** Firmware ships shell output over SERIAL_CONTROL in 70-byte chunks; wide
   *  `mcn list` / `param show` rows get split mid-token across packets. We
   *  buffer until a newline arrives so each log entry is one logical line. */
  let serialControlBuffer = ''

  const pushUpdate = (updater: (state: GroundStationState) => GroundStationState) => {
    sink?.pushUpdate(updater)
  }

  const mirrorTextToTranscript = (state: GroundStationState, text: string, source: string) => {
    if (!shouldMirrorTextToTranscript(state, source)) {
      return state.console.transcript
    }

    const transcriptEntry = buildConsoleOutputLog(text, classifyConsoleOutputSource(state, text))
    if (!transcriptEntry) {
      return state.console.transcript
    }

    return prependTranscript(state, transcriptEntry)
  }

  /**
   * Append a SERIAL_CONTROL text chunk to the buffer, then extract every
   * newline-terminated line. A shell prompt (`msh />`) ending without a newline
   * also flushes, because firmware's prompt does not terminate with `\n`.
   * Returns the list of complete logical lines; the unterminated tail is kept
   * in the buffer for the next chunk.
   */
  const drainSerialControlChunk = (chunk: string): string[] => {
    // Normalise common line terminators so downstream logic only sees '\n'.
    const normalised = chunk.replace(/\r\n?/g, '\n')
    serialControlBuffer += normalised

    const lines: string[] = []
    let nlIndex = serialControlBuffer.indexOf('\n')
    while (nlIndex !== -1) {
      lines.push(serialControlBuffer.slice(0, nlIndex))
      serialControlBuffer = serialControlBuffer.slice(nlIndex + 1)
      nlIndex = serialControlBuffer.indexOf('\n')
    }

    // Flush prompts (`msh />`, `msh@qemu />`, etc.) that arrive without a
    // trailing newline so the operator sees the prompt promptly.
    if (/msh[^\s]*\s*\/>\s*$/.test(serialControlBuffer)) {
      lines.push(serialControlBuffer)
      serialControlBuffer = ''
    }

    return lines
  }

  const handleCalibrationText = (
    state: GroundStationState,
    event: Extract<MavlinkTelemetryEvent, { type: 'text' }>,
  ) => {
    const currentWorkflow =
      state.calibration.workflows.find((workflow) => workflow.name === state.calibration.activeWorkflow)?.name
      ?? state.calibration.workflows.find((workflow) => workflow.name === state.calibration.session.workflow)?.name
      ?? 'Gyro'
    const workflowName = calibrationWorkflowFromText(event.text) ?? currentWorkflow
    const progress = parseCalibrationProgress(event.text)
    const detectedOrientation = parseCalibrationOrientationDetected(event.text)
    const completedOrientation = parseCalibrationSideDone(event.text)
    const complete = isCalibrationComplete(event.text)
    const failed = isCalibrationFailure(event)
    const completedOrientations = completedOrientation
      ? Array.from(new Set([...state.calibration.poseGuide.completedOrientations, completedOrientation]))
      : state.calibration.poseGuide.completedOrientations

    if (!(progress != null || detectedOrientation || completedOrientation || complete || failed)) {
      return state
    }

    const baseProgress = complete ? 100 : progress ?? state.calibration.session.progressPercent
    const updatedAt = makeTimeLabel(new Date())
    let nextState = state

    if (failed) {
      const detail = event.text.replace(/^\[cal\]\s*/i, '').trim() || 'Calibration failed.'
      nextState = {
        ...state,
        link: {
          ...state.link,
          ackPending: Math.max(0, state.link.ackPending - 1),
        },
        console: {
          ...state.console,
          ackState: 'idle',
        },
        calibrationFeedback: {
          status: 'rejected',
          label: workflowName,
          detail,
          updatedAt,
        },
        calibration: {
          ...state.calibration,
          activeWorkflow: workflowName,
          poseGuide: {
            detectedOrientation: 'Calibration failed',
            completedOrientations,
            nextInstruction: 'Resolve the reported issue before starting another calibration workflow.',
          },
          session: buildCalibrationSessionUpdate({
            workflowName,
            stage: 'failed',
            stageLabel: 'Calibration failed',
            stageDetail: detail,
            progressPercent: baseProgress,
            activeOrientation: 'Calibration failed',
            completedOrientations,
            lastText: event.text,
            waitingForOperatorMotion: false,
          }),
          workflows: updateCalibrationWorkflow(state, workflowName, (workflow) => ({
            ...workflow,
            status: 'attention',
            progressPercent: baseProgress,
            lastResult: detail,
          })),
        },
      }
      return nextState
    }

    if (complete) {
      nextState = {
        ...state,
        link: {
          ...state.link,
          ackPending: Math.max(0, state.link.ackPending - 1),
        },
        console: {
          ...state.console,
          ackState: 'ok',
        },
        calibrationFeedback: {
          status: 'accepted',
          label: workflowName,
          detail: 'Calibration workflow completed.',
          updatedAt,
        },
        calibration: {
          ...state.calibration,
          activeWorkflow: workflowName,
          poseGuide: {
            detectedOrientation: 'Calibration complete',
            completedOrientations,
            nextInstruction: 'Calibration workflow completed. Review results before rerunning.',
          },
          session: buildCalibrationSessionUpdate({
            workflowName,
            stage: 'complete',
            stageLabel: 'Complete',
            stageDetail: 'Calibration workflow completed.',
            progressPercent: 100,
            activeOrientation: 'Calibration complete',
            completedOrientations,
            lastText: event.text,
            waitingForOperatorMotion: false,
          }),
          workflows: updateCalibrationWorkflow(state, workflowName, (workflow) => ({
            ...workflow,
            status: 'complete',
            progressPercent: 100,
            lastResult: 'Calibration workflow completed.',
          })),
        },
      }
      return nextState
    }

    if (completedOrientation) {
      nextState = {
        ...state,
        link: {
          ...state.link,
          ackPending: Math.max(0, state.link.ackPending - 1),
        },
        calibrationFeedback: {
          status: 'pending',
          label: workflowName,
          detail: `${completedOrientation} face captured. Reposition for the next side.`,
          updatedAt,
        },
        calibration: {
          ...state.calibration,
          activeWorkflow: workflowName,
          poseGuide: {
            detectedOrientation: 'Rotate to next side',
            completedOrientations,
            nextInstruction: 'Rotate to a different side and hold it steady until the next pose is detected.',
          },
          session: buildCalibrationSessionUpdate({
            workflowName,
            stage: 'reposition',
            stageLabel: 'Reposition airframe',
            stageDetail: `${completedOrientation} face captured. Rotate to a different side for the next sample.`,
            progressPercent: baseProgress,
            activeOrientation: 'Rotate to next side',
            completedOrientations,
            lastText: event.text,
            waitingForOperatorMotion: true,
          }),
          workflows: updateCalibrationWorkflow(state, workflowName, (workflow) => ({
            ...workflow,
            status: 'in_progress',
            progressPercent: baseProgress,
            lastResult: `${completedOrientation} face captured. Rotate to the next side.`,
          })),
        },
      }
      return nextState
    }

    if (detectedOrientation) {
      nextState = {
        ...state,
        link: {
          ...state.link,
          ackPending: Math.max(0, state.link.ackPending - 1),
        },
        calibrationFeedback: {
          status: 'pending',
          label: workflowName,
          detail: `${detectedOrientation} pose detected. Hold the airframe still until capture completes.`,
          updatedAt,
        },
        calibration: {
          ...state.calibration,
          activeWorkflow: workflowName,
          poseGuide: {
            detectedOrientation,
            completedOrientations,
            nextInstruction: `${detectedOrientation} pose detected. Hold the airframe still until capture completes.`,
          },
          session: buildCalibrationSessionUpdate({
            workflowName,
            stage: 'hold-still',
            stageLabel: 'Hold still',
            stageDetail: `${detectedOrientation} pose detected. Hold the airframe still until capture completes.`,
            progressPercent: baseProgress,
            activeOrientation: detectedOrientation,
            completedOrientations,
            lastText: event.text,
            waitingForOperatorMotion: false,
          }),
          workflows: updateCalibrationWorkflow(state, workflowName, (workflow) => ({
            ...workflow,
            status: 'in_progress',
            progressPercent: baseProgress,
            lastResult: `${detectedOrientation} pose detected. Holding steady for capture.`,
          })),
        },
      }
      return nextState
    }

    nextState = {
      ...state,
      link: {
        ...state.link,
        ackPending: Math.max(0, state.link.ackPending - 1),
      },
      calibrationFeedback: {
        status: 'pending',
        label: workflowName,
        detail: getCalibrationProgressDetail(baseProgress),
        updatedAt,
      },
      calibration: {
        ...state.calibration,
        activeWorkflow: workflowName,
        session: buildCalibrationSessionUpdate({
          workflowName,
          stage: 'awaiting-progress',
          stageLabel: 'Vehicle progress',
          stageDetail: getCalibrationProgressDetail(baseProgress),
          progressPercent: baseProgress,
          activeOrientation: state.calibration.poseGuide.detectedOrientation,
          completedOrientations,
          lastText: event.text,
          waitingForOperatorMotion: false,
        }),
        workflows: updateCalibrationWorkflow(state, workflowName, (workflow) => ({
          ...workflow,
          status: 'in_progress',
          progressPercent: baseProgress,
          lastResult: getCalibrationProgressDetail(baseProgress),
        })),
      },
    }

    return nextState
  }

  const handleStatusEvent = (event: Extract<MavlinkTelemetryEvent, { type: 'status' }>) => {
    if (event.status === 'error') failed = true
    if (event.status === 'error' || event.status === 'disconnected') getActiveMissionRuntime()?.cancelTransfer()
    if (event.status === 'connected') {
      linkOpenedAt = Date.now()
      clearWatchdog()
      watchdog = setInterval(() => {
        if (!running || failed) return
        const age = Date.now() - (lastHeartbeatAt ?? linkOpenedAt)
        pushUpdate(state => ({ ...state, vehicle: { ...state.vehicle, heartbeatAgeMs: age } }))
        if (age >= 5000) {
          handleStatusEvent({ type: 'status', status: 'error', detail: lastHeartbeatAt === null ? 'No vehicle heartbeat received within 5 s.' : 'Vehicle heartbeat lost for 5 s.' })
          void Promise.resolve(transport.disconnect()).catch(() => undefined)
        }
      }, 1000)
    } else {
      clearWatchdog()
    }
    pushUpdate((state) => {
      const statusLog = buildStatusLog(config.label, event.status, event.detail)
      return {
        ...state,
        vehicle: {
          ...state.vehicle,
          linkLabel: event.status === 'connected' ? config.label : state.vehicle.linkLabel,
        },
        link: {
          ...state.link,
          telemetryStable: event.status === 'connected' && lastHeartbeatAt !== null && !failed,
          sessionState:
            event.status === 'connecting'
              ? 'connecting'
              : event.status === 'connected'
                ? 'connected'
                : failed ? 'degraded' : 'disconnected',
          vehicleDiscoveryState: failed ? 'stale' : lastHeartbeatAt !== null ? 'discovered' : 'searching',
          lastError: event.status === 'error' ? event.detail ?? state.link.lastError : state.link.lastError,
        },
        console: {
          ...state.console,
          connectionState:
            event.status === 'connecting'
              ? 'busy'
              : event.status === 'connected'
                ? 'ready'
                : 'degraded',
          sessionStage: event.status === 'connected' ? 'link-ready' : state.console.sessionStage,
          logs: prependConsoleLog(state, statusLog),
        },
      }
    })

    if (event.status !== 'connected') {
      /* Any non-connected status ends the current session; rearm the heartbeat-discovered
       * capability request so the next vehicle handshake re-issues it. */
      heartbeatObservedThisSession = false
      /* Drop any mid-line SERIAL_CONTROL tail so the next session starts clean. */
      serialControlBuffer = ''
    }
  }

  const handleSemanticEvent = (event: MavlinkSemanticEvent) => {
    if (event.type === 'heartbeat') lastHeartbeatAt = Date.now()
    const missionRuntime = getActiveMissionRuntime()
    const vehicleActionRuntime = getActiveVehicleActionRuntime()

    if (event.type === 'missionRequestInt'
      || event.type === 'missionAck'
      || event.type === 'missionCount'
      || event.type === 'missionItemInt') {
      void missionRuntime?.handleTelemetryEvent(event)
    }

    pushUpdate((previousState) => {
      const state = {
        ...previousState,
        messageFreshness: {
          ...previousState.messageFreshness,
          [event.type]: Date.now(),
        },
      }

      switch (event.type) {
        case 'heartbeat': {
          return {
            ...state,
            vehicle: {
              ...state.vehicle,
              mode: event.mode,
              armState: event.armState,
              discovered: true,
              heartbeatAgeMs: 0,
              readiness: event.armState,
              mavType: event.mavType,
              mavTypeLabel: describeMavType(event.mavType),
            },
            link: {
              ...state.link,
              telemetryStable: true,
              sessionState: 'connected',
              lastError: '',
              vehicleDiscoveryState: 'discovered',
            },
            console: {
              ...state.console,
              sessionStage: 'vehicle-ready',
            },
            vtol: {
              ...state.vtol,
              capability: {
                ...state.vtol.capability,
                mavTypeIsVtol: VTOL_MAV_TYPES.has(event.mavType),
              },
            },
          }
        }
        case 'text': {
          const nextLogs = prependConsoleLog(state, buildTextLog(event.severity, event.source, event.text))
          const nextTimeline = prependTimeline(state, buildTextTimelineEvent(event.severity, event.source, event.text))
          const mirroredTranscript = mirrorTextToTranscript(state, event.text, event.source)
          const nextState = handleCalibrationText(
            {
              ...state,
              console: {
                ...state.console,
                logs: nextLogs,
                transcript: mirroredTranscript,
              },
              timeline: nextTimeline,
            },
            event,
          )
          return nextState
        }
        case 'serialControl': {
          const logicalLines = drainSerialControlChunk(event.text)
          if (logicalLines.length === 0) {
            return state
          }
          let nextState = state
          for (const line of logicalLines) {
            const transcriptEntry = buildConsoleOutputLog(
              line,
              classifyConsoleOutputSource(nextState, line),
            )
            if (transcriptEntry) {
              nextState = {
                ...nextState,
                console: {
                  ...nextState.console,
                  transcript: prependTranscript(nextState, transcriptEntry),
                },
              }
            }
          }
          return nextState
        }
        case 'sysStatus': {
          return {
            ...state,
            power: {
              ...state.power,
              voltage: event.voltage,
              current: event.current,
              remainingPercent: event.remainingPercent,
              cellsLabel: inferCellsLabel(event.voltage),
            },
            vehicle: {
              ...state.vehicle,
              batteryLabel: formatBatteryLabel(event.voltage, event.remainingPercent),
            },
            diagnostics: {
              ...state.diagnostics,
              cpuLoadPercent: event.loadPercent,
            },
          }
        }
        case 'systemTime': {
          return {
            ...state,
            link: {
              ...state.link,
              fcBootTimeMs: event.bootTimeMs,
              fcUnixTimeValid: event.unixTimeValid,
              fcUnixTimeLabel: event.unixTimeIso,
            },
          }
        }
        case 'globalPosition': {
          const gpsState = {
            ...state.gps,
            lat: event.lat,
            lon: event.lon,
            alt: event.alt,
            track: appendTrackPoint(state.gps.track, event.lat, event.lon),
          }

          return {
            ...state,
            gps: {
              ...gpsState,
              homeDistanceM: state.gps.homeValid ? computeDistanceMeters(event.lat, event.lon, state.gps.homeLat!, state.gps.homeLon!) : 0,
            },
            flight: {
              ...state.flight,
              groundSpeed: event.groundSpeed,
              verticalSpeed: event.verticalSpeed,
              relativeAltitude: event.relativeAlt,
              headingDeg: event.headingDeg,
            },
          }
        }
        case 'attitude': {
          return {
            ...state,
            flight: {
              ...state.flight,
              rollDeg: event.rollDeg,
              pitchDeg: event.pitchDeg,
              yawDeg: event.yawDeg,
            },
          }
        }
        case 'rcChannelsRaw': {
          const channelNames = ['ROLL', 'PITCH', 'THROTTLE', 'YAW', 'MODE', 'VTOL']
          return {
            ...state,
            rcActuator: {
              ...state.rcActuator,
              rcLinkState: 'healthy',
              rcChannels: state.rcActuator.rcChannels.map((channel, index) => {
                const value = event.channels[index] ?? channel.value
                const trim = channelNames[index] === 'THROTTLE' ? 1000 : 1500
                return {
                  ...channel,
                  name: channelNames[index] ?? channel.name,
                  value,
                  trim,
                  normalized: normalizeRcChannel(value, trim),
                }
              }),
            },
          }
        }
        case 'servoOutputRaw': {
          return {
            ...state,
            rcActuator: {
              ...state.rcActuator,
              actuatorOutputs: state.rcActuator.actuatorOutputs.map((output, index) => {
                const value = event.outputs[index] ?? output.value
                return {
                  ...output,
                  value,
                  normalized: normalizeActuatorOutput(value),
                }
              }),
            },
          }
        }
        case 'gpsRaw': {
          const nextGps = {
            ...state.gps,
            satellites: event.satellites,
            lat: state.gps.track.length > 0 || event.lat === 0 ? state.gps.lat : event.lat,
            lon: state.gps.track.length > 0 || event.lon === 0 ? state.gps.lon : event.lon,
            alt: state.gps.track.length > 0 ? state.gps.alt : event.alt,
          }

          return {
            ...state,
            gps: {
              ...nextGps,
              homeDistanceM: nextGps.homeValid && nextGps.homeLat != null && nextGps.homeLon != null
                ? computeDistanceMeters(nextGps.lat, nextGps.lon, nextGps.homeLat, nextGps.homeLon)
                : nextGps.homeDistanceM,
            },
            vehicle: {
              ...state.vehicle,
              gpsLabel: `${event.fixLabel} / ${event.satellites} sats`,
            },
          }
        }
        case 'localPositionNed': {
          return {
            ...state,
            gps: {
              ...state.gps,
              homeDistanceM: Math.hypot(event.x, event.y),
            },
          }
        }
        case 'homePosition': {
          return {
            ...state,
            gps: {
              ...state.gps,
              homeValid: true,
              homeLat: event.lat,
              homeLon: event.lon,
              homeAlt: event.alt,
              homeDistanceM:
                state.gps.homeDistanceM > 0
                  ? state.gps.homeDistanceM
                  : computeDistanceMeters(state.gps.lat, state.gps.lon, event.lat, event.lon),
            },
          }
        }
        case 'batteryStatus': {
          return {
            ...state,
            power: {
              ...state.power,
              voltage: event.voltage,
              current: event.current,
              remainingPercent: event.remainingPercent,
              cellsLabel: event.cellsLabel,
            },
            vehicle: {
              ...state.vehicle,
              batteryLabel: formatBatteryLabel(event.voltage, event.remainingPercent),
            },
          }
        }
        case 'missionCurrent': {
          const totalWaypoints = state.mission.waypoints.length
          return {
            ...state,
            mission: {
              ...state.mission,
              currentWaypointId: `wp-${event.sequence + 1}`,
              activeCommand: state.mission.waypoints[event.sequence]?.action ?? state.mission.activeCommand,
              progressPercent:
                totalWaypoints > 1
                  ? Math.round((event.sequence / Math.max(totalWaypoints - 1, 1)) * 100)
                  : totalWaypoints === 1
                    ? 100
                    : 0,
              waypoints: state.mission.waypoints.map((waypoint, index) => ({
                ...waypoint,
                status:
                  index < event.sequence
                    ? 'complete'
                    : index === event.sequence
                      ? 'active'
                      : 'queued',
              })),
            },
          }
        }
        case 'missionCount':
        case 'missionRequestInt':
        case 'missionItemInt':
        case 'missionAck': {
          return state
        }
        case 'missionItemReached': {
          const sequence = event.sequence
          return {
            ...state,
            vehicle: {
              ...state.vehicle,
              missionStatus: `Reached ${formatMissionStatus(sequence, 'WAYPOINT')}`,
            },
            mission: {
              ...state.mission,
              waypoints: state.mission.waypoints.map((waypoint, index) =>
                index === sequence
                  ? {
                      ...waypoint,
                      status: 'complete',
                    }
                  : waypoint,
              ),
            },
            timeline: prependTimeline(state, buildInfoTimeline(`Mission item reached: waypoint ${sequence + 1}`, 'good')),
          }
        }
        case 'commandAck': {
          const ackResultMap = {
            0: 'accepted',
            1: 'temporarily_rejected',
            2: 'denied',
            4: 'failed',
          } as const
          const nextAckResult = ackResultMap[event.result as keyof typeof ackResultMap] ?? 'failed'

          return {
            ...state,
            vtol:
              event.command === 3000
                ? {
                    ...state.vtol,
                    lastAckAttempt: {
                      actionId:
                        state.vehicleActionFeedback.actionId === 'vtol-retransition'
                          ? 'vtol-retransition'
                          : 'vtol-transition',
                      result: nextAckResult,
                      at: Date.now(),
                    },
                  }
                : state.vtol,
          }
        }
        case 'radioStatus': {
          return {
            ...state,
            link: {
              ...state.link,
              radioRssi: event.rssi,
              radioRemoteRssi: event.remoteRssi,
              radioNoise: event.noise,
              radioRemoteNoise: event.remoteNoise,
              radioTxBuffer: event.txBuffer,
              radioRxErrors: event.rxErrors,
              radioFixedCount: event.fixedCount,
            },
          }
        }
        case 'timesync': {
          return {
            ...state,
            link: {
              ...state.link,
              timeSyncActive: event.syncActive,
              timeSyncSkewMs: event.skewMs,
            },
          }
        }
        case 'powerStatus': {
          return {
            ...state,
            diagnostics: {
              ...state.diagnostics,
              logicRailVoltageV: event.logicRailVoltage,
              servoRailVoltageV: event.servoRailVoltage,
              powerFlagsLabel: event.flagsLabel,
            },
          }
        }
        case 'autopilotVersion': {
          const buildTag = (event.flightCustomVersion ?? '').trim()
          const hasBuildTag = buildTag.length > 0
          return {
            ...state,
            vehicle: {
              ...state.vehicle,
              firmwareLabel: event.firmwareLabel,
              boardLabel: event.boardLabel,
            },
            capabilities: {
              autopilotVersionReceived: true,
              ...decodeCapabilityFlags(event.capabilitiesHex),
            },
            fmtRuntime: {
              ...state.fmtRuntime,
              buildTag: hasBuildTag ? buildTag : state.fmtRuntime.buildTag,
              receivedAt: {
                ...state.fmtRuntime.receivedAt,
                buildTag: hasBuildTag ? Date.now() : state.fmtRuntime.receivedAt.buildTag,
              },
            },
          }
        }
        case 'namedValueInt': {
          return applyFmtRuntimeFromNamedValue(state, event.name, event.value, Date.now())
        }
        case 'namedValueFloat': {
          return applyFmtRuntimeFromNamedValue(state, event.name, event.value, Date.now())
        }
        case 'extendedSysState': {
          return {
            ...state,
            vehicle: {
              ...state.vehicle,
              vtolState: event.vtolState,
            },
            vtol: {
              ...state.vtol,
              currentMode: event.vtolState as GroundStationState['vtol']['currentMode'],
              capability: {
                ...state.vtol.capability,
                extendedSysStateSeen: true,
              },
            },
          }
        }
        case 'vfrHud': {
          return {
            ...state,
            vtol: {
              ...state.vtol,
              airspeed: event.airspeed,
              pusherThrottle: event.throttlePercent,
            },
            flight: {
              ...state.flight,
              groundSpeed: event.groundSpeed,
              headingDeg: event.headingDeg,
              relativeAltitude: event.alt,
              verticalSpeed: event.climb,
            },
          }
        }
        case 'ekfStatus': {
          const gpsGlitchActive = (event.flags & 0x0400) !== 0
          return {
            ...state,
            diagnostics: {
              ...state.diagnostics,
              estimatorHealth: gpsGlitchActive ? 'GPS glitch' : state.diagnostics.estimatorHealth,
              overallHealth: gpsGlitchActive ? 'watch' : state.diagnostics.overallHealth,
              failsafes: state.diagnostics.failsafes.map((flag) =>
                flag.name === 'Estimator divergence'
                  ? {
                      ...flag,
                      state: gpsGlitchActive ? 'watch' : 'clear',
                      detail: gpsGlitchActive
                        ? 'GPS glitch flag active in EKF status report.'
                        : flag.detail,
                    }
                  : flag,
              ),
            },
          }
        }
        case 'navControllerOutput': {
          return {
            ...state,
            mission: {
              ...state.mission,
              guidance: {
                navRollDeg: event.navRollDeg,
                navPitchDeg: event.navPitchDeg,
                navBearingDeg: event.navBearingDeg,
                targetBearingDeg: event.targetBearingDeg,
                waypointDistanceM: event.waypointDistanceM,
                altitudeErrorM: event.altitudeErrorM,
                airspeedErrorMps: event.airspeedErrorMps,
                crossTrackErrorM: event.crossTrackErrorM,
              },
            },
          }
        }
        case 'paramValue': {
          const { groupName, recordName } = resolveParamLocation(state, event.paramId)
          if (!groupName || !recordName) {
            return state
          }

          let confirmedPending = false
          let existingRecordValue: string | undefined
          const groupIndex = state.parameterGroups.findIndex((group) => group.name === groupName)
          if (groupIndex >= 0) {
            const existingRecord = state.parameterGroups[groupIndex]?.records.find((record) => record.name === recordName)
            existingRecordValue = existingRecord?.value
            confirmedPending = existingRecord?.status === 'pending'
          }

          const formattedValue = formatParameterValue(event.value, existingRecordValue)
          const updatedGroups = [...state.parameterGroups]

          if (groupIndex === -1) {
            updatedGroups.push({
              name: groupName,
              summary: `Telemetry discovered parameters for ${groupName}.`,
              syncState: 'synced',
              records: [
                {
                  name: recordName,
                  value: formattedValue,
                  unit: '',
                  status: 'default',
                  range: 'Telemetry discovered',
                  source: 'Vehicle telemetry',
                  notes: 'Discovered from PARAM_VALUE telemetry.',
                  defaultValue: formattedValue,
                },
              ],
            })
          } else {
            const targetGroup = updatedGroups[groupIndex]!
            const recordIndex = targetGroup.records.findIndex((record) => record.name === recordName)
            let updatedRecords = [...targetGroup.records]

            if (recordIndex === -1) {
              updatedRecords = [
                ...updatedRecords,
                {
                  name: recordName,
                  value: formattedValue,
                  unit: '',
                  status: 'default',
                  range: 'Telemetry discovered',
                  source: 'Vehicle telemetry',
                  notes: 'Discovered from PARAM_VALUE telemetry.',
                  defaultValue: formattedValue,
                },
              ]
            } else {
              const existing = updatedRecords[recordIndex]!
              /* Two distinct flows arrive at this branch:
               *
               *   (a) Passive telemetry refresh — the user has not staged or
               *       applied any change, so this PARAM_VALUE is purely the
               *       firmware re-stating its current value. We treat the new
               *       value as the authoritative baseline (overwriting any
               *       prior baseline) and keep the row at "default". This
               *       handles FMT's habit of advertising the same flat name
               *       twice during PARAM_REQUEST_LIST (the parameter exists
               *       in both the MAVLink shadow table and the regular param
               *       table, e.g. BAT_N_CELLS).
               *
               *   (b) Confirmation of a user write — the row was "changed",
               *       "pending", or sourced from the GCS session. We must
               *       preserve the firmware default we captured before the
               *       user touched it, and decide "default" vs "changed" by
               *       comparing the confirmed value against that baseline.
               *
               * Comparison is numeric so "0" and "0.00" don't falsely diverge.
               */
              const isPassiveRefresh =
                existing.status === 'default' &&
                existing.source === 'Vehicle telemetry' &&
                !existing.readOnly

              if (isPassiveRefresh) {
                updatedRecords[recordIndex] = {
                  ...existing,
                  value: formattedValue,
                  source: 'Vehicle telemetry',
                  status: 'default',
                  defaultValue: formattedValue,
                }
              } else {
                const baselineDefault = existing.defaultValue ?? formattedValue
                const baselineNum = Number(baselineDefault)
                const matchesBaseline =
                  Number.isFinite(baselineNum) && Number.isFinite(event.value)
                    ? Math.abs(event.value - baselineNum) < 1e-6
                    : formattedValue === baselineDefault
                updatedRecords[recordIndex] = {
                  ...existing,
                  value: formattedValue,
                  source: 'Vehicle telemetry',
                  status: existing.readOnly
                    ? 'volatile'
                    : matchesBaseline
                      ? 'default'
                      : 'changed',
                  defaultValue: baselineDefault,
                }
              }
            }

            updatedGroups[groupIndex] = {
              ...targetGroup,
              records: updatedRecords,
              syncState: resolveParameterGroupSyncState(updatedRecords),
            }
          }

          const fullParamName = `${groupName}.${recordName}`
          /* Mirror the record's resolved status onto the highlight entry so the
           * "Recent Changes" rail shows "changed" when the confirmed telemetry
           * value differs from the firmware default. */
          const resolvedRecord = updatedGroups
            .find((group) => group.name === groupName)
            ?.records.find((record) => record.name === recordName)
          const highlightStatus: 'default' | 'changed' =
            resolvedRecord && resolvedRecord.status === 'changed' ? 'changed' : 'default'
          const highlightIndex = state.parameterHighlights.findIndex(
            (highlight) => highlight.name === fullParamName || highlight.name === event.paramId,
          )
          const updatedHighlights = [...state.parameterHighlights]
          if (highlightIndex >= 0) {
            updatedHighlights[highlightIndex] = {
              ...updatedHighlights[highlightIndex]!,
              name: fullParamName,
              value: formattedValue,
              status: highlightStatus,
            }
          } else {
            updatedHighlights.unshift({
              name: fullParamName,
              value: formattedValue,
              status: highlightStatus,
            })
          }

          const nextState: GroundStationState = {
            ...state,
            parameterGroups: updatedGroups,
            parameterHighlights: updatedHighlights,
            parameterSyncPercent: event.count > 0 ? Math.round(((event.index + 1) / event.count) * 100) : state.parameterSyncPercent,
          }

          if (!confirmedPending) {
            return nextState
          }

          const confirmationLog = buildTextLog(
            'info',
            'param',
            `Parameter confirmed from telemetry: ${event.paramId}=${formattedValue}`,
          )

          return {
            ...nextState,
            link: {
              ...nextState.link,
              ackPending: Math.max(0, nextState.link.ackPending - 1),
            },
            console: {
              ...nextState.console,
              ackState: 'ok',
              logs: prependConsoleLog(nextState, confirmationLog),
            },
            parameterFeedback: {
              status: 'accepted',
              label: nextState.parameterFeedback.label,
              detail: `Telemetry confirmed ${event.paramId}.`,
              updatedAt: makeTimeLabel(new Date()),
            },
            timeline: prependTimeline(nextState, buildInfoTimeline(`Parameter confirmed: ${event.paramId}`)),
          }
        }
      }
    })

    if (event.type === 'heartbeat') {
      vehicleActionRuntime?.handleHeartbeat(event.mode, event.armState)
      /* Rearm capability handshake on the first heartbeat of each vehicle session.
       * Firing on link-ready is not always sufficient (e.g. serial/TCP flows that
       * establish before a vehicle responds). The request is idempotent on the
       * firmware side. */
      if (!heartbeatObservedThisSession) {
        heartbeatObservedThisSession = true
        void bootstrapBridge.requestAutopilotCapabilities().catch(() => undefined)
      }
    } else if (event.type === 'commandAck') {
      vehicleActionRuntime?.handleCommandAck(event.command, event.result)
    } else if (event.type === 'extendedSysState') {
      vehicleActionRuntime?.handleExtendedSysState(event.vtolState)
    }
  }

  const onTransportEvent = (event: MavlinkTelemetryEvent) => {
    if (!running || (failed && event.type !== 'status')) return
    if (event.type === 'status') {
      handleStatusEvent(event)
      return
    }

    if (event.type === 'packet') {
      pushUpdate((state) => ({
        ...state,
        console: {
          ...state.console,
          logs: prependConsoleLog(state, buildPacketLog(config.protocol, event)),
        },
      }))

      // Native semantic events are the sole authority. Raw packets are diagnostic only.
      if (!transport.supportsSemanticEvents) {
        for (const parsedEvent of parsePacket(event)) handleSemanticEvent(parsedEvent)
      }
      return
    }

    handleSemanticEvent(event)
  }

  return {
    id: `mavlink-${config.protocol}-${config.endpoint}`,
    start(nextSink) {
      sink = nextSink
      running = true
      failed = false
      lastHeartbeatAt = null
      heartbeatObservedThisSession = false
      parsePacket = createMavlinkPacketParser()
      clearWatchdog()
      const generation = ++sessionGeneration
      void debugRuntimeLog(`[mavlink-adapter] start ${config.protocol}:${config.endpoint}`)
      void Promise.resolve(transport.connect(config, event => { if (generation === sessionGeneration) onTransportEvent(event) })).catch((error) => {
        if (generation !== sessionGeneration) return
        onTransportEvent({
          type: 'status',
          status: 'error',
          detail: error instanceof Error ? error.message : 'Unknown telemetry transport error',
        })
      })
    },
    stop() {
      running = false
      getActiveMissionRuntime()?.cancelTransfer()
      sessionGeneration++
      clearWatchdog()
      void debugRuntimeLog(`[mavlink-adapter] stop ${config.protocol}:${config.endpoint}`)
      void Promise.resolve(transport.disconnect()).catch(() => undefined)
      sink = null
    },
  }
}
