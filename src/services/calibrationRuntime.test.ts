import { describe, expect, it, vi } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import type { GroundStationState } from '../types/ground-station'
import { createCalibrationRuntime, type CalibrationBridge } from './calibrationRuntime'

function createStateHarness() {
  let state = structuredClone(groundStationStore.getSnapshot()) as GroundStationState

  state = {
    ...state,
    link: {
      ...state.link,
      ackPending: 0,
    },
    console: {
      ...state.console,
      ackState: 'idle',
      logs: [],
    },
    calibration: {
      ...state.calibration,
      activeWorkflow: 'Idle',
      poseGuide: {
        detectedOrientation: 'Awaiting pose detection',
        completedOrientations: ['Legacy'],
        nextInstruction: 'Stale instruction',
      },
      session: {
        workflow: 'Idle',
        stage: 'idle',
        stageLabel: 'Idle',
        stageDetail: 'Select a workflow to begin calibration guidance.',
        progressPercent: 0,
        lastText: '',
        waitingForOperatorMotion: false,
        activeOrientation: 'Awaiting pose detection',
        completedOrientations: [],
      },
      workflows: state.calibration.workflows.map((workflow) => ({
        ...workflow,
        status: 'ready',
        progressPercent: 0,
      })),
    },
  }

  return {
    getState: () => state,
    setState: (updater: (current: GroundStationState) => GroundStationState) => {
      state = updater(state)
    },
  }
}

describe('createCalibrationRuntime', () => {
  it('dispatches a calibration workflow and leaves feedback pending until vehicle progress arrives', async () => {
    const bridge: CalibrationBridge = {
      send: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createCalibrationRuntime({
      bridge,
      setState: harness.setState,
    })

    await runtime.startWorkflow('Gyro')

    expect(bridge.send).toHaveBeenCalledWith({
      workflow: 'Gyro',
      label: 'Gyro',
    })
    expect(harness.getState().calibration.activeWorkflow).toBe('Gyro')
    expect(harness.getState().calibration.session).toMatchObject({
      workflow: 'Gyro',
      stage: 'dispatching',
      stageLabel: 'Dispatching',
      progressPercent: 0,
      activeOrientation: 'Awaiting pose detection',
      completedOrientations: [],
    })
    expect(harness.getState().calibration.poseGuide).toMatchObject({
      detectedOrientation: 'Awaiting pose detection',
      completedOrientations: [],
    })
    expect(harness.getState().calibration.workflows.find((item) => item.name === 'Gyro')).toMatchObject({
      status: 'in_progress',
      progressPercent: 0,
    })
    expect(harness.getState().console.ackState).toBe('pending')
    expect(harness.getState().calibrationFeedback).toMatchObject({
      status: 'pending',
      label: 'Gyro',
    })
    expect(harness.getState().console.logs[0]?.text).toContain('Dispatching calibration workflow: Gyro')
  })

  it('records a calibration failure when the bridge rejects the workflow', async () => {
    const bridge: CalibrationBridge = {
      send: vi.fn().mockRejectedValue(new Error('calibration channel unavailable')),
    }
    const harness = createStateHarness()
    const runtime = createCalibrationRuntime({
      bridge,
      setState: harness.setState,
    })

    await runtime.startWorkflow('Magnetometer')

    expect(harness.getState().console.ackState).toBe('idle')
    expect(harness.getState().calibrationFeedback.status).toBe('rejected')
    expect(harness.getState().calibration.session).toMatchObject({
      workflow: 'Magnetometer',
      stage: 'failed',
      stageLabel: 'Dispatch failed',
    })
    expect(harness.getState().calibration.poseGuide.detectedOrientation).toBe('Calibration failed')
    expect(harness.getState().calibration.workflows.find((item) => item.name === 'Magnetometer')).toMatchObject({
      status: 'attention',
    })
    expect(harness.getState().timeline[0]?.text).toContain('Calibration failed: Magnetometer')
  })

  it('sends a Cancel workflow request when cancelling an active session', async () => {
    const bridge: CalibrationBridge = {
      send: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((current) => ({
      ...current,
      calibration: {
        ...current.calibration,
        activeWorkflow: 'Accelerometer',
        session: {
          ...current.calibration.session,
          workflow: 'Accelerometer',
          stage: 'hold-still',
          stageLabel: 'Hold still',
          stageDetail: 'Right pose detected. Hold still until capture completes.',
          progressPercent: 62,
        },
      },
    }))

    const runtime = createCalibrationRuntime({
      bridge,
      setState: harness.setState,
    })

    await runtime.cancelWorkflow()

    expect(bridge.send).toHaveBeenCalledWith({
      workflow: 'Cancel',
      label: 'Cancel',
    })
    expect(harness.getState().calibration.session).toMatchObject({
      stage: 'dispatching',
      stageLabel: 'Cancelling',
    })
    expect(harness.getState().calibration.poseGuide.detectedOrientation).toBe('Calibration cancelled')
    expect(harness.getState().calibrationFeedback).toMatchObject({
      status: 'pending',
      label: 'Accelerometer',
    })
    expect(harness.getState().console.logs[0]?.text).toContain('Cancelling calibration workflow')
  })

  it('surfaces a rejection when cancellation dispatch fails', async () => {
    const bridge: CalibrationBridge = {
      send: vi.fn().mockRejectedValue(new Error('transport closed')),
    }
    const harness = createStateHarness()
    harness.setState((current) => ({
      ...current,
      calibration: {
        ...current.calibration,
        session: {
          ...current.calibration.session,
          workflow: 'Magnetometer',
          stage: 'reposition',
          stageLabel: 'Rotate airframe',
          stageDetail: 'Rotate to the next side.',
          progressPercent: 45,
        },
      },
    }))

    const runtime = createCalibrationRuntime({
      bridge,
      setState: harness.setState,
    })

    await runtime.cancelWorkflow()

    expect(harness.getState().calibrationFeedback.status).toBe('rejected')
    expect(harness.getState().console.logs[0]?.text).toContain('Calibration cancellation failed')
  })
})
