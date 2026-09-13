import type { MissionPageProps } from './types'
import { OperationFeedbackBanner } from '../OperationFeedbackBanner'
import { StructuredTable } from '../StructuredTable'
import { NotesStack } from '../NotesStack'
import { buildMissionStagingSummary } from '../../view-models/mission'

export function MissionReviewPanel({
  state,
  onRestoreLocalMissionDraft,
  onKeepDownloadedMission,
  onUseLocalMissionDiffRow,
  onKeepVehicleMissionDiffRow,
  onUseLocalMissionDiffField,
  onKeepVehicleMissionDiffField,
}: MissionPageProps) {
  const missionStaging = buildMissionStagingSummary(state)
  const validationTone =
    state.missionValidation.status === 'valid' ? 'good' : 'warn'
  const diffTone = state.missionDiff.status === 'same' ? 'good' : 'warn'
  const transferPercent =
    state.missionTransfer.total > 0
      ? Math.min(
          100,
          Math.round(
            (state.missionTransfer.completed / state.missionTransfer.total) *
              100,
          ),
        )
      : 0
  return (
    <div className="mission-review-content">
      <OperationFeedbackBanner feedback={state.missionFeedback} />
      <dl className="mission-review-summary">
        <div>
          <dt>Plan</dt>
          <dd>{state.mission.planName}</dd>
        </div>
        <div>
          <dt>Progress</dt>
          <dd>{state.mission.progressPercent}%</dd>
        </div>
        <div>
          <dt>Reported distance</dt>
          <dd>{state.mission.totalDistanceKm.toFixed(1)} km</dd>
        </div>
        <div>
          <dt>Reported ETA</dt>
          <dd>{state.mission.estimatedTimeMin} min</dd>
        </div>
      </dl>
      {state.missionTransfer.active || state.missionTransfer.total > 0 ? (
        <div className="mission-transfer-block">
          <div className="mission-transfer-meta">
            <strong>
              {state.missionTransfer.active
                ? `${state.missionTransfer.direction} active`
                : 'idle'}
            </strong>
            <span>
              {state.missionTransfer.completed}/
              {state.missionTransfer.total || 0} items
            </span>
          </div>
          <div className="mission-transfer-bar">
            <span style={{ width: `${transferPercent}%` }} />
          </div>
          <p className="mission-helper-text">{state.missionTransfer.phase}</p>
        </div>
      ) : null}
      {missionStaging.tone !== 'good' ? (
        <div className={`mission-staging-banner tone-${missionStaging.tone}`}>
          <strong>{missionStaging.label}</strong>
          <span>{missionStaging.detail}</span>
        </div>
      ) : null}
      {state.missionValidation.status !== 'idle' ? (
        <div className={`mission-validation-banner tone-${validationTone}`}>
          <div className="mission-validation-head">
            <strong>{state.missionValidation.summary}</strong>
            <span>Checked {state.missionValidation.checkedAt}</span>
          </div>
          <div className="mission-validation-list">
            {state.missionValidation.items.map((item, index) => (
              <div
                key={`${item.text}-${index}`}
                className={`mission-validation-item ${item.level}`}
              >
                <span>{item.level}</span>
                <p>{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {state.missionDiff.status !== 'idle' ||
      state.missionDiff.rows.length > 0 ? (
        <div className={`mission-diff-banner tone-${diffTone}`}>
          <div className="mission-validation-head">
            <strong>{state.missionDiff.summary}</strong>
            <span>Compared {state.missionDiff.comparedAt}</span>
          </div>
          <div className="mission-validation-list">
            {state.missionDiff.items.map((item, index) => (
              <div
                key={`${item.text}-${index}`}
                className={`mission-validation-item ${item.level}`}
              >
                <span>{item.level}</span>
                <p>{item.text}</p>
              </div>
            ))}
          </div>
          {state.missionDiff.canRestore ? (
            <div className="mission-diff-actions">
              <button
                className="ghost-btn"
                onClick={onRestoreLocalMissionDraft}
              >
                Restore Local Draft
              </button>
              <button className="ghost-btn" onClick={onKeepDownloadedMission}>
                Keep Downloaded
              </button>
            </div>
          ) : null}
          {state.missionDiff.rows.length > 0 ? (
            <StructuredTable
              className="mission-diff-table"
              headClassName="mission-row mission-head"
              headers={[
                <span>#</span>,
                <span>Status</span>,
                <span>Local</span>,
                <span>Vehicle</span>,
                <span>Actions</span>,
              ]}
              rows={state.missionDiff.rows.map((row) => ({
                key: `mission-diff-${row.index}`,
                className: 'mission-row mission-entry',
                cells: [
                  <span>{row.index}</span>,
                  <span
                    className={`status-text ${row.status === 'same' ? 'default' : 'changed'}`}
                  >
                    {row.status}
                  </span>,
                  <span>{row.localLabel}</span>,
                  <span>{row.vehicleLabel}</span>,
                  row.status === 'same' ? (
                    <span className="mission-diff-action-placeholder">
                      Aligned
                    </span>
                  ) : (
                    <div className="mission-diff-row-actions">
                      <button
                        className="ghost-btn"
                        onClick={() => onUseLocalMissionDiffRow(row.index)}
                      >
                        Use Local
                      </button>
                      <button
                        className="ghost-btn"
                        onClick={() => onKeepVehicleMissionDiffRow(row.index)}
                      >
                        Keep Vehicle
                      </button>
                      {row.fieldDiffs.map((field) => (
                        <div
                          key={`${row.index}-${field.key}`}
                          className="mission-diff-field-action"
                        >
                          <span>{field.label}</span>
                          <button
                            className="ghost-btn"
                            onClick={() =>
                              onUseLocalMissionDiffField(row.index, field.key)
                            }
                          >
                            Use Local
                          </button>
                          <button
                            className="ghost-btn"
                            onClick={() =>
                              onKeepVehicleMissionDiffField(
                                row.index,
                                field.key,
                              )
                            }
                          >
                            Keep Vehicle
                          </button>
                        </div>
                      ))}
                    </div>
                  ),
                ],
              }))}
            />
          ) : null}
        </div>
      ) : null}
      <details className="mission-runtime-details">
        <summary>Execution & guidance</summary>{' '}
        <NotesStack
          notes={[
            { title: 'Current objective', body: state.mission.activeCommand },
            {
              title: 'Guidance',
              body: `Bearing ${state.mission.guidance.navBearingDeg.toFixed(0)} deg -> target ${state.mission.guidance.targetBearingDeg.toFixed(0)} deg, WP dist ${state.mission.guidance.waypointDistanceM.toFixed(0)} m`,
            },
            {
              title: 'Tracking error',
              body: `XTrack ${state.mission.guidance.crossTrackErrorM.toFixed(1)} m, Alt err ${state.mission.guidance.altitudeErrorM.toFixed(1)} m, Airspeed err ${state.mission.guidance.airspeedErrorMps.toFixed(1)} m/s`,
            },
            { title: 'Mission sync', body: state.missionSyncLabel },
            {
              title: 'Write discipline',
              body: 'Validate, then upload in one transaction, and wait for ack before arm.',
            },
          ]}
        />
      </details>
    </div>
  )
}
