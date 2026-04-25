import { AircraftMarker } from './AircraftMarker'
import type { CubeFace, CubeFaceState, PoseCubeModel } from '../view-models/calibration'
import { CUBE_FACES } from '../view-models/calibration'

interface AirframePoseCubeProps {
  model: PoseCubeModel
}

const FACE_LABELS: Record<CubeFace, string> = {
  top: 'Up',
  bottom: 'Down',
  front: 'Front',
  back: 'Back',
  left: 'Left',
  right: 'Right',
}

function faceStateClass(state: CubeFaceState) {
  return `airframe-cube-face airframe-cube-face-${state}`
}

export function AirframePoseCube({ model }: AirframePoseCubeProps) {
  const rotationMode = model.mode === 'rotation'
  const wrapperTone = `airframe-cube airframe-cube-${model.tone}`
  const wrapperClass = model.showFailure
    ? `${wrapperTone} airframe-cube-failed`
    : rotationMode
      ? `${wrapperTone} airframe-cube-rotation`
      : wrapperTone

  return (
    <div
      className={wrapperClass}
      role="img"
      aria-label={`Airframe pose cube, ${model.completedCount} of ${model.totalFaces} sides captured`}
    >
      <div className="airframe-cube-stage">
        <div className={`airframe-cube-solid airframe-cube-mode-${model.mode}`}>
          {CUBE_FACES.map((face) => (
            <div
              key={face}
              className={`${faceStateClass(model.faces[face])} airframe-cube-face-${face}`}
              aria-label={`${FACE_LABELS[face]} ${model.faces[face]}`}
            >
              <span className="airframe-cube-face-label">{FACE_LABELS[face]}</span>
              {face === 'front' ? (
                <span className="airframe-cube-heading-marker" aria-hidden="true">
                  <AircraftMarker variant="compact" tone="info" size={28} />
                </span>
              ) : null}
            </div>
          ))}
        </div>

        {rotationMode ? (
          <div className="airframe-cube-compass" aria-hidden="true">
            <span className="airframe-cube-compass-arrow">↻</span>
          </div>
        ) : null}
      </div>

      <div className="airframe-cube-legend">
        <span className="airframe-cube-legend-item airframe-cube-legend-completed">
          <span className="airframe-cube-legend-dot" aria-hidden="true" />
          Captured {model.completedCount}/{model.totalFaces}
        </span>
        <span className="airframe-cube-legend-item airframe-cube-legend-current">
          <span className="airframe-cube-legend-dot" aria-hidden="true" />
          {model.activeFace ? FACE_LABELS[model.activeFace] : model.mode === 'rotation' ? 'Rotate airframe' : 'Awaiting pose'}
        </span>
      </div>
    </div>
  )
}
