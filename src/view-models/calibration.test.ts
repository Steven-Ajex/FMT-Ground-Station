import { describe, expect, it } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import type { GroundStationState } from '../types/ground-station'
import {
  buildCalibrationPageModel,
  buildCalibrationStepModel,
  buildCalibrationWorkflowCardModel,
  buildPoseCubeModel,
  canCancelCalibrationSession,
  computeCubeFaceStates,
  orientationToCubeFace,
  shouldFocusResultOnStageTransition,
} from './calibration'

function createCalibrationState(): GroundStationState {
  return structuredClone(groundStationStore.getSnapshot()) as GroundStationState
}

describe('calibration view model', () => {
  it('builds an explicit hold-still stage model for active calibration guidance', () => {
    const state = createCalibrationState()
    state.calibration.activeWorkflow = 'Accelerometer'
    state.calibration.poseGuide.detectedOrientation = 'Right'
    state.calibration.poseGuide.completedOrientations = ['Down', 'Left']
    state.calibration.poseGuide.nextInstruction =
      'Right pose detected. Hold the airframe still until capture completes.'
    state.calibration.session = {
      workflow: 'Accelerometer',
      stage: 'hold-still',
      stageLabel: 'Hold still',
      stageDetail: 'Right pose detected. Hold the airframe still until capture completes.',
      progressPercent: 58,
      lastText: '[cal] right orientation detected',
      waitingForOperatorMotion: false,
      activeOrientation: 'Right',
      completedOrientations: ['Down', 'Left'],
    }

    const model = buildCalibrationPageModel(state)

    expect(model.stageLabel).toBe('Hold still')
    expect(model.guidance).toBe('Right pose detected. Hold the airframe still until capture completes.')
    expect(buildCalibrationStepModel(state)).toEqual([
      { id: 'dispatch', label: 'Dispatch', state: 'complete' },
      { id: 'hold', label: 'Hold steady', state: 'current' },
      { id: 'reposition', label: 'Reposition', state: 'upcoming' },
      { id: 'complete', label: 'Complete', state: 'upcoming' },
    ])
  })

  it('disables other workflow actions while a calibration session is active', () => {
    const state = createCalibrationState()
    state.calibration.vehicleSafeToCalibrate = true
    state.calibration.session = {
      workflow: 'Gyro',
      stage: 'awaiting-progress',
      stageLabel: 'Vehicle progress',
      stageDetail: 'Calibration progress 12%',
      progressPercent: 12,
      lastText: '[cal] progress <12>',
      waitingForOperatorMotion: false,
      activeOrientation: 'Awaiting pose detection',
      completedOrientations: [],
    }

    const activeCard = buildCalibrationWorkflowCardModel(
      state,
      state.calibration.workflows.find((workflow) => workflow.name === 'Gyro')!,
    )
    const blockedCard = buildCalibrationWorkflowCardModel(
      state,
      state.calibration.workflows.find((workflow) => workflow.name === 'Magnetometer')!,
    )

    expect(activeCard.actionLabel).toBe('Running…')
    expect(activeCard.disabled).toBe(true)
    expect(blockedCard.actionLabel).toBe('Busy with Gyro')
    expect(blockedCard.disabled).toBe(true)
  })

  it('surfaces failure state with failed step and attention guidance', () => {
    const state = createCalibrationState()
    state.calibration.session = {
      workflow: 'Magnetometer',
      stage: 'failed',
      stageLabel: 'Calibration failed',
      stageDetail: 'calibration failed: magnetic interference too high',
      progressPercent: 24,
      lastText: '[cal] calibration failed: magnetic interference too high',
      waitingForOperatorMotion: false,
      activeOrientation: 'Calibration failed',
      completedOrientations: ['Down'],
    }

    const model = buildCalibrationPageModel(state)

    expect(model.poseStateLabel).toBe('Attention required')
    expect(model.guidance).toBe('calibration failed: magnetic interference too high')
    expect(buildCalibrationStepModel(state)[0]).toEqual({
      id: 'dispatch',
      label: 'Dispatch',
      state: 'failed',
    })
  })
})

describe('airframe pose cube model', () => {
  it('maps canonical orientation strings to cube faces case-insensitively', () => {
    expect(orientationToCubeFace('Up')).toBe('top')
    expect(orientationToCubeFace('up')).toBe('top')
    expect(orientationToCubeFace('DOWN')).toBe('bottom')
    expect(orientationToCubeFace('Front')).toBe('front')
    expect(orientationToCubeFace('Back')).toBe('back')
    expect(orientationToCubeFace('left')).toBe('left')
    expect(orientationToCubeFace('Right')).toBe('right')
  })

  it('returns null for sentinel orientation strings and unknown labels', () => {
    expect(orientationToCubeFace('Awaiting pose detection')).toBeNull()
    expect(orientationToCubeFace('Rotate to next side')).toBeNull()
    expect(orientationToCubeFace('Calibration complete')).toBeNull()
    expect(orientationToCubeFace('Calibration failed')).toBeNull()
    expect(orientationToCubeFace('')).toBeNull()
    expect(orientationToCubeFace(undefined)).toBeNull()
  })

  it('marks captured faces completed, active face current, and the rest pending', () => {
    const faces = computeCubeFaceStates('Up', ['Down', 'Left'])
    expect(faces).toEqual({
      top: 'current',
      bottom: 'completed',
      front: 'pending',
      back: 'pending',
      left: 'completed',
      right: 'pending',
    })
  })

  it('prefers the completed state over current when a face is both captured and detected', () => {
    const faces = computeCubeFaceStates('Down', ['Down', 'Left'])
    expect(faces.bottom).toBe('completed')
    expect(faces.left).toBe('completed')
  })

  it('leaves no current face when the detected orientation is a sentinel value', () => {
    const faces = computeCubeFaceStates('Awaiting pose detection', ['Up'])
    expect(faces.top).toBe('completed')
    expect(Object.values(faces).includes('current')).toBe(false)
  })

  it('builds a rotation-mode cube model for the magnetometer workflow', () => {
    const state = createCalibrationState()
    state.calibration.session.workflow = 'Magnetometer'
    state.calibration.session.stage = 'reposition'
    state.calibration.poseGuide.detectedOrientation = 'Rotate to next side'
    state.calibration.poseGuide.completedOrientations = []

    const model = buildPoseCubeModel(state)
    expect(model.mode).toBe('rotation')
    expect(model.tone).toBe('warn')
    expect(model.completedCount).toBe(0)
    expect(model.activeFace).toBeNull()
    expect(model.showFailure).toBe(false)
  })

  it('builds a sides-mode cube model for the accelerometer workflow with captured sides', () => {
    const state = createCalibrationState()
    state.calibration.session.workflow = 'Accelerometer'
    state.calibration.session.stage = 'hold-still'
    state.calibration.poseGuide.detectedOrientation = 'Right'
    state.calibration.poseGuide.completedOrientations = ['Down', 'Left']

    const model = buildPoseCubeModel(state)
    expect(model.mode).toBe('sides')
    expect(model.tone).toBe('info')
    expect(model.activeFace).toBe('right')
    expect(model.completedCount).toBe(2)
    expect(model.totalFaces).toBe(6)
    expect(model.faces.right).toBe('current')
    expect(model.faces.bottom).toBe('completed')
  })

  it('exposes the failure flag when the session stage is failed', () => {
    const state = createCalibrationState()
    state.calibration.session.workflow = 'Accelerometer'
    state.calibration.session.stage = 'failed'
    state.calibration.poseGuide.detectedOrientation = 'Calibration failed'
    state.calibration.poseGuide.completedOrientations = ['Up']

    const model = buildPoseCubeModel(state)
    expect(model.showFailure).toBe(true)
    expect(model.tone).toBe('warn')
    expect(model.activeFace).toBeNull()
    expect(model.faces.top).toBe('completed')
  })

  it('attaches the pose cube model to the calibration page model', () => {
    const state = createCalibrationState()
    const pageModel = buildCalibrationPageModel(state)
    expect(pageModel.poseCube).toBeDefined()
    expect(pageModel.poseCube.totalFaces).toBe(6)
  })
})

describe('calibration session helpers', () => {
  it('enables cancel only while the session is live', () => {
    expect(canCancelCalibrationSession('dispatching')).toBe(true)
    expect(canCancelCalibrationSession('awaiting-progress')).toBe(true)
    expect(canCancelCalibrationSession('hold-still')).toBe(true)
    expect(canCancelCalibrationSession('reposition')).toBe(true)
    expect(canCancelCalibrationSession('idle')).toBe(false)
    expect(canCancelCalibrationSession('complete')).toBe(false)
    expect(canCancelCalibrationSession('failed')).toBe(false)
  })

  it('requests result focus on entering complete or failed stages', () => {
    expect(shouldFocusResultOnStageTransition('hold-still', 'complete')).toBe(true)
    expect(shouldFocusResultOnStageTransition('dispatching', 'failed')).toBe(true)
    expect(shouldFocusResultOnStageTransition(null, 'complete')).toBe(true)
  })

  it('does not re-focus when the stage has not changed', () => {
    expect(shouldFocusResultOnStageTransition('complete', 'complete')).toBe(false)
    expect(shouldFocusResultOnStageTransition('failed', 'failed')).toBe(false)
  })

  it('does not focus while the session is still live', () => {
    expect(shouldFocusResultOnStageTransition('dispatching', 'hold-still')).toBe(false)
    expect(shouldFocusResultOnStageTransition('hold-still', 'reposition')).toBe(false)
    expect(shouldFocusResultOnStageTransition(null, 'idle')).toBe(false)
  })
})
