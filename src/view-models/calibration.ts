import type {
  CalibrationStage,
  CalibrationWorkflow,
  CalibrationWorkflowName,
  GroundStationState,
} from '../types/ground-station'

export interface CalibrationStepModel {
  id: 'dispatch' | 'hold' | 'reposition' | 'complete'
  label: string
  state: 'upcoming' | 'current' | 'complete' | 'failed'
}

export type CubeFace = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right'
export type CubeFaceState = 'completed' | 'current' | 'pending'

export type PoseCubeMode = 'sides' | 'rotation' | 'static'

export interface PoseCubeModel {
  mode: PoseCubeMode
  faces: Record<CubeFace, CubeFaceState>
  tone: 'info' | 'warn' | 'good'
  completedCount: number
  totalFaces: number
  activeFace: CubeFace | null
  showFailure: boolean
}

export const CUBE_FACES: readonly CubeFace[] = ['top', 'bottom', 'front', 'back', 'left', 'right']

const ORIENTATION_TO_FACE: Record<string, CubeFace> = {
  up: 'top',
  top: 'top',
  down: 'bottom',
  bottom: 'bottom',
  front: 'front',
  nose: 'front',
  back: 'back',
  tail: 'back',
  left: 'left',
  right: 'right',
}

export function orientationToCubeFace(orientation: string | undefined | null): CubeFace | null {
  if (!orientation) {
    return null
  }
  const normalized = orientation.trim().toLowerCase()
  if (!normalized) {
    return null
  }
  return ORIENTATION_TO_FACE[normalized] ?? null
}

export function computeCubeFaceStates(
  detectedOrientation: string,
  completedOrientations: readonly string[],
): Record<CubeFace, CubeFaceState> {
  const completed = new Set<CubeFace>()
  for (const orientation of completedOrientations) {
    const face = orientationToCubeFace(orientation)
    if (face) {
      completed.add(face)
    }
  }

  const activeFace = orientationToCubeFace(detectedOrientation)
  const out = {} as Record<CubeFace, CubeFaceState>
  for (const face of CUBE_FACES) {
    if (completed.has(face)) {
      out[face] = 'completed'
    } else if (activeFace === face) {
      out[face] = 'current'
    } else {
      out[face] = 'pending'
    }
  }
  return out
}

export interface CalibrationWorkflowCardModel {
  name: CalibrationWorkflowName
  statusLabel: string
  statusTone: 'info' | 'warn' | 'good'
  progressPercent: number
  progressLabel: string
  instruction: string
  result: string
  isActive: boolean
  actionLabel: string
  disabled: boolean
}

function hasLiveCalibrationSession(stage: CalibrationStage) {
  return stage === 'dispatching' || stage === 'awaiting-progress' || stage === 'hold-still' || stage === 'reposition'
}

export function canCancelCalibrationSession(stage: CalibrationStage): boolean {
  return hasLiveCalibrationSession(stage)
}

export function shouldFocusResultOnStageTransition(
  previousStage: CalibrationStage | null,
  currentStage: CalibrationStage,
): boolean {
  if (currentStage !== 'complete' && currentStage !== 'failed') {
    return false
  }
  return previousStage !== currentStage
}

function mapStageTone(stage: CalibrationStage) {
  if (stage === 'complete') {
    return 'good' as const
  }
  if (stage === 'failed' || stage === 'reposition') {
    return 'warn' as const
  }
  return 'info' as const
}

function mapStageChipLabel(stage: CalibrationStage) {
  switch (stage) {
    case 'dispatching':
      return 'Dispatching'
    case 'awaiting-progress':
      return 'Vehicle progress'
    case 'hold-still':
      return 'Hold still'
    case 'reposition':
      return 'Rotate airframe'
    case 'complete':
      return 'Complete'
    case 'failed':
      return 'Needs attention'
    default:
      return 'Idle'
  }
}

function deriveProgressLabel(progressPercent: number) {
  return `${Math.max(0, Math.min(100, Math.round(progressPercent)))}%`
}

function buildStepState(
  order: Array<CalibrationStepModel['id']>,
  current: CalibrationStepModel['id'],
  failed = false,
) {
  if (failed) {
    return order.map((id) => ({
      id,
      state: id === current ? ('failed' as const) : order.indexOf(id) < order.indexOf(current) ? ('complete' as const) : ('upcoming' as const),
    }))
  }

  return order.map((id) => ({
    id,
    state:
      order.indexOf(id) < order.indexOf(current)
        ? ('complete' as const)
        : id === current
          ? ('current' as const)
          : ('upcoming' as const),
  }))
}

export function buildCalibrationStepModel(state: GroundStationState): CalibrationStepModel[] {
  const order: Array<CalibrationStepModel['id']> = ['dispatch', 'hold', 'reposition', 'complete']
  const activeId =
    state.calibration.session.stage === 'dispatching' || state.calibration.session.stage === 'awaiting-progress'
      ? 'dispatch'
      : state.calibration.session.stage === 'hold-still'
        ? 'hold'
        : state.calibration.session.stage === 'reposition'
          ? 'reposition'
          : state.calibration.session.stage === 'complete'
            ? 'complete'
            : state.calibration.session.stage === 'failed'
              ? state.calibration.session.waitingForOperatorMotion
                ? 'reposition'
                : 'dispatch'
              : 'dispatch'

  const states = buildStepState(order, activeId, state.calibration.session.stage === 'failed')
  const labels: Record<CalibrationStepModel['id'], string> = {
    dispatch: 'Dispatch',
    hold: 'Hold steady',
    reposition: 'Reposition',
    complete: 'Complete',
  }

  return states.map((item) => ({
    id: item.id,
    label: labels[item.id],
    state: item.state,
  }))
}

export function buildCalibrationWorkflowCardModel(
  state: GroundStationState,
  workflow: CalibrationWorkflow,
): CalibrationWorkflowCardModel {
  const isActive = state.calibration.session.workflow === workflow.name && hasLiveCalibrationSession(state.calibration.session.stage)
  const isSessionTerminal =
    state.calibration.session.stage === 'idle'
    || state.calibration.session.stage === 'complete'
    || state.calibration.session.stage === 'failed'
  const blockedByOtherWorkflow =
    hasLiveCalibrationSession(state.calibration.session.stage) && state.calibration.session.workflow !== workflow.name

  const statusLabel = isActive ? mapStageChipLabel(state.calibration.session.stage) : workflow.status.replace('_', ' ')
  const statusTone =
    workflow.status === 'complete'
      ? ('good' as const)
      : workflow.status === 'attention'
        ? ('warn' as const)
        : isActive
          ? mapStageTone(state.calibration.session.stage)
          : ('info' as const)
  const progressPercent = isActive ? state.calibration.session.progressPercent : workflow.progressPercent
  const actionLabel = isActive
    ? 'Running…'
    : blockedByOtherWorkflow
      ? `Busy with ${state.calibration.session.workflow}`
      : state.calibration.vehicleSafeToCalibrate
        ? `Start ${workflow.name}`
        : 'Hold for safe state'

  return {
    name: workflow.name,
    statusLabel,
    statusTone,
    progressPercent,
    progressLabel: deriveProgressLabel(progressPercent),
    instruction: workflow.instruction,
    result: workflow.lastResult,
    isActive,
    actionLabel,
    disabled: isActive || blockedByOtherWorkflow || !state.calibration.vehicleSafeToCalibrate || !isSessionTerminal && state.calibration.session.workflow !== workflow.name,
  }
}

export function buildPoseCubeModel(state: GroundStationState): PoseCubeModel {
  const workflow = state.calibration.session.workflow
  const stage = state.calibration.session.stage
  const detected = state.calibration.poseGuide.detectedOrientation
  const completed = state.calibration.poseGuide.completedOrientations

  const faces = computeCubeFaceStates(detected, completed)
  const activeFace = orientationToCubeFace(detected)

  const mode: PoseCubeMode =
    workflow === 'Magnetometer'
      ? 'rotation'
      : workflow === 'Accelerometer'
        ? 'sides'
        : 'static'

  const tone = mapStageTone(stage)
  const completedCount = Object.values(faces).filter((s) => s === 'completed').length

  return {
    mode,
    faces,
    tone,
    completedCount,
    totalFaces: CUBE_FACES.length,
    activeFace,
    showFailure: stage === 'failed',
  }
}

export function buildCalibrationPageModel(state: GroundStationState) {
  const stage = state.calibration.session.stage
  const guidance =
    stage === 'dispatching'
      ? 'Command sent. Wait for the vehicle to begin reporting calibration progress.'
      : stage === 'awaiting-progress'
        ? 'Vehicle acknowledged the workflow. Stay ready for the next pose or motion prompt.'
        : stage === 'hold-still'
          ? state.calibration.poseGuide.nextInstruction
          : stage === 'reposition'
            ? state.calibration.poseGuide.nextInstruction
            : stage === 'complete'
              ? 'Calibration completed. Review the result and rerun only if the airframe setup changed.'
              : stage === 'failed'
                ? state.calibration.session.stageDetail
                : 'Select a workflow and keep the airframe secure before starting.'

  return {
    activeWorkflow: state.calibration.session.workflow,
    stageLabel: state.calibration.session.stageLabel,
    stageTone: mapStageTone(stage),
    stageDetail: state.calibration.session.stageDetail,
    progressLabel: deriveProgressLabel(state.calibration.session.progressPercent),
    progressPercent: state.calibration.session.progressPercent,
    guidance,
    safeLabel: state.calibration.vehicleSafeToCalibrate ? 'safe to run' : 'hold',
    safeTone: state.calibration.vehicleSafeToCalibrate ? ('good' as const) : ('warn' as const),
    poseStateLabel:
      stage === 'hold-still'
        ? 'Pose locked'
        : stage === 'reposition'
          ? 'Rotate to next side'
          : stage === 'complete'
            ? 'Calibration complete'
            : stage === 'failed'
              ? 'Attention required'
              : 'Awaiting pose detection',
    poseTone: mapStageTone(stage),
    completedCountLabel: `${state.calibration.poseGuide.completedOrientations.length} sides captured`,
    steps: buildCalibrationStepModel(state),
    workflowCards: state.calibration.workflows.map((workflow) => buildCalibrationWorkflowCardModel(state, workflow)),
    poseCube: buildPoseCubeModel(state),
  }
}
