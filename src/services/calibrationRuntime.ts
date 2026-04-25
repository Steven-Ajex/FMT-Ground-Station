import type {
  CalibrationSession,
  CalibrationWorkflow,
  CalibrationWorkflowName,
  GroundStationState,
} from '../types/ground-station'
import {
  createTauriCalibrationBridge,
  type CalibrationCommandRequest,
  type TauriCalibrationBridge,
} from '../bridges/tauriCalibrationBridge'
import { describeInvokeError } from '../bridges/tauriRuntime'

export type CalibrationBridge = TauriCalibrationBridge

function makeTimeLabel(date: Date) {
  const pad2 = (value: number) => value.toString().padStart(2, '0')
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}

function buildCalibrationFeedback(
  status: GroundStationState['calibrationFeedback']['status'],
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

function createRequest(workflow: CalibrationCommandRequest['workflow']): CalibrationCommandRequest {
  return {
    workflow,
    label: workflow,
  }
}

function buildIdleCalibrationSession(): CalibrationSession {
  return {
    workflow: 'Idle',
    stage: 'idle',
    stageLabel: 'Idle',
    stageDetail: 'Select a workflow to begin calibration guidance.',
    progressPercent: 0,
    lastText: '',
    waitingForOperatorMotion: false,
    activeOrientation: 'Awaiting pose detection',
    completedOrientations: [],
  }
}

function buildDispatchingCalibrationSession(workflow: CalibrationWorkflowName): CalibrationSession {
  return {
    workflow,
    stage: 'dispatching',
    stageLabel: 'Dispatching',
    stageDetail: 'Calibration command dispatched. Waiting for vehicle progress updates.',
    progressPercent: 0,
    lastText: '',
    waitingForOperatorMotion: false,
    activeOrientation: 'Awaiting pose detection',
    completedOrientations: [],
  }
}

function updateWorkflowState(
  workflows: CalibrationWorkflow[],
  workflow: CalibrationWorkflowName,
  updater: (item: CalibrationWorkflow) => CalibrationWorkflow,
) {
  return workflows.map((item) => (item.name === workflow ? updater(item) : item))
}

export function createCalibrationRuntime({
  bridge,
  setState,
}: {
  bridge?: CalibrationBridge
  setState: (updater: (state: GroundStationState) => GroundStationState) => void
}) {
  const resolvedBridge = bridge ?? createTauriCalibrationBridge()

  return {
    async startWorkflow(workflow: CalibrationWorkflowName) {
      const request = createRequest(workflow)
      const now = makeTimeLabel(new Date())

      setState((state) => ({
        ...state,
        link: {
          ...state.link,
          ackPending: state.link.ackPending + 1,
        },
        calibration: {
          ...state.calibration,
          activeWorkflow: workflow,
          poseGuide: {
            detectedOrientation: 'Awaiting pose detection',
            completedOrientations: [],
            nextInstruction: 'Waiting for vehicle progress updates before prompting the next pose.',
          },
          session: buildDispatchingCalibrationSession(workflow),
          workflows: updateWorkflowState(state.calibration.workflows, workflow, (item) => ({
            ...item,
            status: 'in_progress',
            progressPercent: 0,
            lastResult: 'Calibration command sent. Waiting for vehicle progress updates.',
          })),
        },
        calibrationFeedback: buildCalibrationFeedback(
          'pending',
          workflow,
          'Calibration command dispatched. Waiting for vehicle progress updates.',
        ),
        console: {
          ...state.console,
          lastCommand: `calibration ${workflow.toLowerCase()}`,
          ackState: 'pending',
          logs: [
            {
              id: `calibration-dispatch-${Date.now()}`,
              time: now,
              level: 'info' as const,
              source: 'action',
              text: `Dispatching calibration workflow: ${workflow}`,
            },
            ...state.console.logs,
          ].slice(0, 8),
        },
      }))

      try {
        await resolvedBridge.send(request)
      } catch (error) {
        const detail = describeInvokeError(error, 'calibration failed')

        setState((state) => ({
          ...state,
          link: {
            ...state.link,
            ackPending: Math.max(0, state.link.ackPending - 1),
          },
          calibration: {
            ...state.calibration,
            poseGuide: {
              ...state.calibration.poseGuide,
              detectedOrientation: 'Calibration failed',
              nextInstruction: 'Resolve the reported issue before starting another calibration run.',
            },
            session: {
              ...buildIdleCalibrationSession(),
              workflow,
              stage: 'failed',
              stageLabel: 'Dispatch failed',
              stageDetail: `Calibration dispatch failed: ${detail}`,
              lastText: detail,
              activeOrientation: 'Calibration failed',
            },
            workflows: updateWorkflowState(state.calibration.workflows, workflow, (item) => ({
              ...item,
              status: 'attention',
              lastResult: `Calibration dispatch failed: ${detail}`,
            })),
          },
          calibrationFeedback: buildCalibrationFeedback(
            'rejected',
            workflow,
            `Calibration dispatch failed: ${detail}`,
          ),
          console: {
            ...state.console,
            ackState: 'idle',
            logs: [
              {
                id: `calibration-fail-${Date.now()}`,
                time: makeTimeLabel(new Date()),
                level: 'warn' as const,
                source: 'action',
                text: `Calibration failed: ${workflow} (${detail})`,
              },
              ...state.console.logs,
            ].slice(0, 8),
          },
          timeline: [
            {
              id: `calibration-fail-${Date.now()}`,
              time: makeTimeLabel(new Date()),
              level: 'warn' as const,
              text: `Calibration failed: ${workflow}`,
            },
            ...state.timeline,
          ].slice(0, 6),
        }))
      }
    },

    async cancelWorkflow() {
      const now = makeTimeLabel(new Date())

      setState((state) => {
        const activeWorkflowName = state.calibration.session.workflow
        const cancelingKnownWorkflow: CalibrationWorkflowName | null =
          activeWorkflowName === 'Gyro'
            || activeWorkflowName === 'Accelerometer'
            || activeWorkflowName === 'Magnetometer'
            || activeWorkflowName === 'Level'
            ? (activeWorkflowName as CalibrationWorkflowName)
            : null

        return {
          ...state,
          link: {
            ...state.link,
            ackPending: state.link.ackPending + 1,
          },
          calibration: {
            ...state.calibration,
            poseGuide: {
              ...state.calibration.poseGuide,
              detectedOrientation: 'Calibration cancelled',
              nextInstruction: 'Cancellation command sent. Waiting for vehicle to acknowledge.',
            },
            session: {
              ...state.calibration.session,
              stage: 'dispatching',
              stageLabel: 'Cancelling',
              stageDetail: 'Cancellation command sent. Waiting for vehicle to acknowledge.',
              lastText: 'cancellation requested',
              activeOrientation: 'Calibration cancelled',
            },
            workflows: cancelingKnownWorkflow
              ? updateWorkflowState(state.calibration.workflows, cancelingKnownWorkflow, (item) => ({
                  ...item,
                  lastResult: 'Cancellation requested. Waiting for vehicle to acknowledge.',
                }))
              : state.calibration.workflows,
          },
          calibrationFeedback: buildCalibrationFeedback(
            'pending',
            activeWorkflowName,
            'Cancellation command sent. Waiting for vehicle to acknowledge.',
          ),
          console: {
            ...state.console,
            lastCommand: 'calibration cancel',
            ackState: 'pending',
            logs: [
              {
                id: `calibration-cancel-${Date.now()}`,
                time: now,
                level: 'info' as const,
                source: 'action',
                text: `Cancelling calibration workflow: ${activeWorkflowName}`,
              },
              ...state.console.logs,
            ].slice(0, 8),
          },
        }
      })

      try {
        await resolvedBridge.send({ workflow: 'Cancel', label: 'Cancel' })
      } catch (error) {
        const detail = describeInvokeError(error, 'cancellation failed')

        setState((state) => ({
          ...state,
          link: {
            ...state.link,
            ackPending: Math.max(0, state.link.ackPending - 1),
          },
          calibrationFeedback: buildCalibrationFeedback(
            'rejected',
            state.calibration.session.workflow,
            `Cancellation dispatch failed: ${detail}`,
          ),
          console: {
            ...state.console,
            ackState: 'idle',
            logs: [
              {
                id: `calibration-cancel-fail-${Date.now()}`,
                time: makeTimeLabel(new Date()),
                level: 'warn' as const,
                source: 'action',
                text: `Calibration cancellation failed: ${detail}`,
              },
              ...state.console.logs,
            ].slice(0, 8),
          },
        }))
      }
    },
  }
}
