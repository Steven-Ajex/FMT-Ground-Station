import type {
  MissionPatternOptions,
  PlannedWaypoint,
} from '../../view-models/missionPlanning'

export function MissionPatternPanel({
  options,
  centerChosen,
  pickingCenter,
  onChange,
  onPickCenter,
  preview,
  error,
  insertionLabel,
  disabled,
  onInsert,
  onCancel,
}: {
  options: MissionPatternOptions
  centerChosen: boolean
  pickingCenter: boolean
  onChange: (options: MissionPatternOptions) => void
  onPickCenter: () => void
  preview: PlannedWaypoint[]
  error: string
  insertionLabel: string
  disabled: boolean
  onInsert: () => void
  onCancel: () => void
}) {
  const titles = {
    rectangle: 'Rectangle route',
    circle: 'Circle route',
    survey: 'Survey lanes',
  }
  const fields: Array<{
    key:
      | 'width'
      | 'length'
      | 'radius'
      | 'spacing'
      | 'vertices'
      | 'altitude'
      | 'bearing'
    label: string
    unit: string
    min: number
    max: number
  }> = [
    ...(options.kind === 'circle'
      ? [
          {
            key: 'radius' as const,
            label: 'Radius',
            unit: 'm',
            min: 1,
            max: 5000,
          },
          {
            key: 'vertices' as const,
            label: 'Vertices',
            unit: '',
            min: 4,
            max: 64,
          },
        ]
      : [
          {
            key: 'width' as const,
            label: 'Width',
            unit: 'm',
            min: 1,
            max: 5000,
          },
          {
            key: 'length' as const,
            label: 'Length',
            unit: 'm',
            min: 1,
            max: 5000,
          },
        ]),
    ...(options.kind === 'survey'
      ? [
          {
            key: 'spacing' as const,
            label: 'Lane spacing',
            unit: 'm',
            min: 1,
            max: 5000,
          },
        ]
      : []),
    { key: 'altitude', label: 'Altitude', unit: 'm', min: -1000, max: 10000 },
    { key: 'bearing', label: 'Bearing', unit: '° clockwise', min: 0, max: 360 },
  ]
  return (
    <>
      <div className="mission-inspector-title">
        <div>
          <span className="mission-panel-eyebrow">ROUTE PATTERN</span>
          <h2>{titles[options.kind]}</h2>
        </div>
      </div>
      <p className="mission-panel-help">
        Click the map to place the center. The amber route is a preview.
      </p>
      <button
        className={`workspace-button mission-center-button ${pickingCenter ? 'is-selected' : ''}`}
        disabled={disabled}
        onClick={onPickCenter}
      >
        {pickingCenter
          ? 'Click map to place center…'
          : centerChosen
            ? 'Reposition center on map'
            : 'Choose center on map'}
      </button>
      {centerChosen && (
        <p className="mission-center-coordinate">
          {options.center.lat.toFixed(6)}, {options.center.lon.toFixed(6)}
        </p>
      )}
      <fieldset className="mission-waypoint-fields" disabled={disabled}>
        {fields.map((field) => (
          <label className="mission-field" key={field.key}>
            <span>
              {field.label} <small>{field.unit}</small>
            </span>
            <input
              type="number"
              step="1"
              min={field.min}
              max={field.max}
              value={
                Number.isFinite(options[field.key]) ? options[field.key] : ''
              }
              onChange={(event) =>
                onChange({
                  ...options,
                  [field.key]:
                    event.target.value === ''
                      ? NaN
                      : Number(event.target.value),
                })
              }
            />
          </label>
        ))}
      </fieldset>
      {centerChosen && error && (
        <p className="mission-inline-error" role="alert">
          {error}
        </p>
      )}
      {centerChosen && !error && (
        <div className="mission-pattern-summary">
          <span className="mission-preview-dot" />
          <strong>{preview.length} waypoints</strong>
          <span>Preview · {insertionLabel}</span>
        </div>
      )}
      <p className="mission-panel-help">
        {options.kind === 'survey'
          ? 'Geometric lanes only; camera overlap, terrain clearance and turns must be checked for your aircraft.'
          : 'Creates straight segments between waypoints. Check the route and altitude before upload.'}
      </p>
      <div className="mission-pattern-actions">
        <button
          className="workspace-button workspace-button-primary"
          disabled={disabled || !centerChosen || !!error || !preview.length}
          onClick={onInsert}
        >
          Add {preview.length || ''} waypoints
        </button>
        <button className="workspace-button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </>
  )
}
