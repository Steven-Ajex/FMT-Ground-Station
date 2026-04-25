import type { GroundStationState } from '../types/ground-station'
import type { ManualControlArbitrationModel } from '../view-models/rcActuator'

interface VirtualRcPanelProps {
  virtualControl: GroundStationState['rcActuator']['virtualControl']
  disabled: boolean
  disabledReason: string | null
  arbitration?: ManualControlArbitrationModel
  onAxisChange: (axis: 'pitch' | 'roll' | 'throttle' | 'yaw', value: number) => void
  onEnableChange: (enabled: boolean) => void
  onCenter: () => void
}

const AXES: Array<{
  axis: 'roll' | 'pitch' | 'yaw' | 'throttle'
  label: string
  min: number
  max: number
  step: number
}> = [
  { axis: 'roll', label: 'Roll', min: -1, max: 1, step: 0.01 },
  { axis: 'pitch', label: 'Pitch', min: -1, max: 1, step: 0.01 },
  { axis: 'yaw', label: 'Yaw', min: -1, max: 1, step: 0.01 },
  { axis: 'throttle', label: 'Throttle', min: 0, max: 1, step: 0.01 },
]

function getStreamTone(streamState: GroundStationState['rcActuator']['virtualControl']['streamState']) {
  switch (streamState) {
    case 'streaming':
      return 'chip-good'
    case 'error':
    case 'timeout':
      return 'chip-bad'
    case 'starting':
    case 'stopping':
      return 'chip-warn'
    case 'idle':
    default:
      return 'chip-info'
  }
}

function getArbitrationTone(state: ManualControlArbitrationModel['state'] | undefined) {
  switch (state) {
    case 'ready':
      return 'chip-good'
    case 'contested':
      return 'chip-warn'
    case 'unknown':
    default:
      return 'chip-info'
  }
}

export function VirtualRcPanel({
  virtualControl,
  disabled,
  disabledReason,
  arbitration,
  onAxisChange,
  onEnableChange,
  onCenter,
}: VirtualRcPanelProps) {
  const isBusy = virtualControl.streamState === 'starting' || virtualControl.streamState === 'stopping'
  const canToggle = !disabled && !isBusy
  const canCenter = !disabled && !isBusy

  return (
    <div className="virtual-rc-panel">
      <div className="virtual-rc-head">
        <div>
          <strong>Virtual RC</strong>
          <span>
            {virtualControl.enabled
              ? `Continuous MANUAL_CONTROL streaming active at ${virtualControl.rateHz.toFixed(0)} Hz.`
              : 'Start a continuous stream only while the vehicle is disarmed and the link is healthy.'}
          </span>
        </div>
        <div className="virtual-rc-chip-stack">
          <span className={`chip ${virtualControl.enabled ? 'chip-good' : 'chip-warn'}`}>
            {virtualControl.enabled ? 'armed for stream' : 'stream stopped'}
          </span>
          <span className={`chip ${getStreamTone(virtualControl.streamState)}`}>
            {virtualControl.streamState}
          </span>
        </div>
      </div>

      {disabledReason ? <div className="virtual-rc-banner">{disabledReason}</div> : null}

      {arbitration ? (
        <div className={`virtual-rc-arbitration virtual-rc-arbitration-${arbitration.state}`}>
          <div className="virtual-rc-arbitration-head">
            <strong>Firmware arbitration</strong>
            <span className={`chip ${getArbitrationTone(arbitration.state)}`}>{arbitration.label}</span>
          </div>
          <p>{arbitration.detail}</p>
        </div>
      ) : null}

      <div className={`virtual-rc-status-card state-${virtualControl.streamState}`}>
        <strong>Lifecycle</strong>
        <p>{virtualControl.statusDetail}</p>
        {virtualControl.lastError ? <span className="virtual-rc-status-error">{virtualControl.lastError}</span> : null}
      </div>

      <div className={`virtual-rc-controls ${disabled ? 'is-disabled' : ''}`}>
        <div className="virtual-rc-axis-grid">
          {AXES.map(({ axis, label, min, max, step }) => (
            <label key={axis} className="virtual-rc-axis-card">
              <div className="virtual-rc-axis-head">
                <span>{label}</span>
                <code>{virtualControl[axis].toFixed(2)}</code>
              </div>
              <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={virtualControl[axis]}
                onChange={(event) => onAxisChange(axis, Number(event.target.value))}
                disabled={disabled}
              />
            </label>
          ))}
        </div>

        <div className="virtual-rc-actions">
          <button
            type="button"
            className="primary-btn"
            onClick={() => onEnableChange(!virtualControl.enabled)}
            disabled={!canToggle}
          >
            {virtualControl.enabled ? 'Stop Stream' : 'Start Stream'}
          </button>
          <button type="button" className="ghost-btn" onClick={onCenter} disabled={!canCenter}>
            Center
          </button>
        </div>

        <div className="virtual-rc-meta">
          <span>Rate {virtualControl.rateHz.toFixed(0)} Hz</span>
          <span>Last sent {virtualControl.lastSentAt}</span>
          <span>Last stop {virtualControl.lastStopAt}</span>
          {virtualControl.lastStopReason ? <span>Reason {virtualControl.lastStopReason}</span> : null}
        </div>
      </div>
    </div>
  )
}
