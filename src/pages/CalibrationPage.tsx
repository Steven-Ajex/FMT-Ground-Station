import { useEffect, useRef, useState } from 'react'
import type { CalibrationStage, GroundStationState } from '../types/ground-station'
import { AirframePoseCube } from '../components/AirframePoseCube'
import { HoldToStartButton } from '../components/HoldToStartButton'
import { NotesStack } from '../components/NotesStack'
import { OperationFeedbackBanner } from '../components/OperationFeedbackBanner'
import { PanelHeader } from '../components/PanelHeader'
import {
  buildCalibrationPageModel,
  canCancelCalibrationSession,
  shouldFocusResultOnStageTransition,
} from '../view-models/calibration'

interface CalibrationPageProps {
  state: GroundStationState
  onStartWorkflow: (
    workflow: GroundStationState['calibration']['workflows'][number]['name'],
  ) => void
  onCancelWorkflow?: () => void
}

const RESULT_FLASH_DURATION_MS = 1100

export function CalibrationPage({
  state,
  onStartWorkflow,
  onCancelWorkflow,
}: CalibrationPageProps) {
  const model = buildCalibrationPageModel(state)

  const resultRefs = useRef<Record<string, HTMLParagraphElement | null>>({})
  const previousStageRef = useRef<CalibrationStage | null>(null)
  const [flashingWorkflow, setFlashingWorkflow] = useState<string | null>(null)

  const currentStage = state.calibration.session.stage
  const currentWorkflow = state.calibration.session.workflow

  useEffect(() => {
    const previous = previousStageRef.current
    if (shouldFocusResultOnStageTransition(previous, currentStage)) {
      const node = resultRefs.current[currentWorkflow]
      if (node && typeof node.scrollIntoView === 'function') {
        node.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
      if (node && typeof node.focus === 'function') {
        try {
          node.focus({ preventScroll: true })
        } catch {
          node.focus()
        }
      }
      setFlashingWorkflow(currentWorkflow)
      const timer = setTimeout(() => setFlashingWorkflow(null), RESULT_FLASH_DURATION_MS)
      previousStageRef.current = currentStage
      return () => clearTimeout(timer)
    }
    previousStageRef.current = currentStage
    return undefined
  }, [currentStage, currentWorkflow])

  const showCancel = canCancelCalibrationSession(currentStage) && Boolean(onCancelWorkflow)

  return (
    <>
      <section className="calibration-header-grid">
        <article className="panel calibration-summary-panel">
          <PanelHeader
            label="Active Calibration"
            title={model.activeWorkflow}
            aside={
              <div className="calibration-summary-chip-row">
                <span className={`chip chip-${model.safeTone}`}>{model.safeLabel}</span>
                <span className={`chip chip-${model.stageTone}`}>{model.stageLabel}</span>
              </div>
            }
          />

          <div className="calibration-summary-meta">
            <div className="calibration-summary-kpi">
              <span className="eyebrow">Progress</span>
              <strong>{model.progressLabel}</strong>
            </div>
            <div className="calibration-summary-kpi">
              <span className="eyebrow">Stage</span>
              <strong>{model.stageLabel}</strong>
            </div>
            <div className="calibration-summary-kpi">
              <span className="eyebrow">Captured</span>
              <strong>{model.completedCountLabel}</strong>
            </div>
          </div>

          <div className="calibration-progress calibration-progress-prominent">
            <div
              className={`calibration-progress-fill calibration-progress-fill-${model.stageTone}`}
              style={{ width: `${model.progressPercent}%` }}
            />
          </div>

          <p className="calibration-stage-detail">{model.stageDetail}</p>
          <p className="calibration-guidance">{model.guidance}</p>

          <div className="calibration-stepper" aria-label="Calibration progress stages">
            {model.steps.map((step) => (
              <div
                key={step.id}
                className={`calibration-step calibration-step-${step.state}`}
              >
                <span className="calibration-step-dot" aria-hidden="true" />
                <span>{step.label}</span>
              </div>
            ))}
          </div>
        </article>

        <article className={`panel calibration-pose-panel calibration-pose-panel-${model.poseTone}`}>
          <PanelHeader
            label="Pose Guide"
            title={state.calibration.poseGuide.detectedOrientation}
            aside={<span className={`chip chip-${model.poseTone}`}>{model.poseStateLabel}</span>}
          />
          <OperationFeedbackBanner
            feedback={state.calibrationFeedback}
            className="calibration-feedback-banner"
          />
          <div className="calibration-pose-meta">
            <div className="calibration-pose-cube-block">
              <AirframePoseCube model={model.poseCube} />
            </div>
            <div className="calibration-pose-block">
              <span className="eyebrow">Completed sides</span>
              <div className="calibration-pose-chip-row">
                {state.calibration.poseGuide.completedOrientations.length > 0 ? (
                  state.calibration.poseGuide.completedOrientations.map((orientation) => (
                    <span key={orientation} className="chip chip-good">
                      {orientation}
                    </span>
                  ))
                ) : (
                  <span className="chip chip-muted">None captured yet</span>
                )}
              </div>
            </div>
            <div className="calibration-pose-block">
              <span className="eyebrow">Operator guidance</span>
              <p className="calibration-pose-instruction">
                {state.calibration.poseGuide.nextInstruction}
              </p>
            </div>
            {showCancel ? (
              <div className="calibration-cancel-row">
                <button
                  type="button"
                  className="ghost-btn calibration-cancel-btn"
                  onClick={onCancelWorkflow}
                >
                  Cancel calibration
                </button>
              </div>
            ) : null}
            <NotesStack
              notes={[
                {
                  title: 'Current stage',
                  body: model.stageDetail,
                },
                {
                  title: 'Bench prerequisite',
                  body: 'Props off, bench clear, and airframe physically secure before starting.',
                },
              ]}
            />
          </div>
        </article>
      </section>

      <section className="calibration-grid">
        {model.workflowCards.map((workflow) => (
          <article
            key={workflow.name}
            className={`panel calibration-card ${workflow.isActive ? 'calibration-card-active' : ''}`}
            data-workflow={workflow.name}
          >
            <PanelHeader
              label="Workflow"
              title={workflow.name}
              aside={<span className={`chip chip-${workflow.statusTone}`}>{workflow.statusLabel}</span>}
            />
            <div className="calibration-card-progress-row">
              <span className="eyebrow">Progress</span>
              <strong className="calibration-progress-label">{workflow.progressLabel}</strong>
            </div>
            <div className="calibration-progress">
              <div
                className={`calibration-progress-fill calibration-progress-fill-${workflow.statusTone}`}
                style={{ width: `${workflow.progressPercent}%` }}
              />
            </div>
            <p className="calibration-instruction">{workflow.instruction}</p>
            <p
              ref={(node) => {
                resultRefs.current[workflow.name] = node
              }}
              className={`calibration-result calibration-card-result${flashingWorkflow === workflow.name ? ' calibration-card-result-flash' : ''}`}
              tabIndex={-1}
              aria-live="polite"
            >
              {workflow.result}
            </p>
            <HoldToStartButton
              label={workflow.actionLabel}
              disabled={workflow.disabled}
              onTrigger={() => onStartWorkflow(workflow.name)}
            />
          </article>
        ))}
      </section>
    </>
  )
}
