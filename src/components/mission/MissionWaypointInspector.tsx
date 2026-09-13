import { useEffect, useRef, useState } from 'react'
import type { MissionWaypoint } from '../../types/ground-station'
import type { MissionWaypointDraft } from '../../view-models/mission'
import { validateWaypointField } from '../../view-models/missionPlanning'

export function MissionWaypointInspector({
  waypoint,
  disabled,
  onEdit,
  onFocus,
  onDuplicate,
  onDelete,
  onMove,
  canMoveUp,
  canMoveDown,
}: {
  waypoint: MissionWaypoint
  disabled: boolean
  onEdit: (id: string, draft: MissionWaypointDraft) => void
  onFocus: () => void
  onDuplicate: () => void
  onDelete: () => void
  onMove: (direction: 'up' | 'down') => void
  canMoveUp: boolean
  canMoveDown: boolean
}) {
  const fieldsRef = useRef<HTMLFieldSetElement>(null)
  useEffect(() => {
    // Safari does not always focus clicked buttons. Flush the active field before navigation/transfer handlers run.
    const flushActiveField = (event: PointerEvent) => {
      const active = document.activeElement
      if (
        active instanceof HTMLElement &&
        fieldsRef.current?.contains(active) &&
        active !== event.target
      )
        active.blur()
    }
    document.addEventListener('pointerdown', flushActiveField, true)
    return () =>
      document.removeEventListener('pointerdown', flushActiveField, true)
  }, [])
  const values = {
    type: waypoint.type,
    lat: waypoint.lat.toFixed(6),
    lon: waypoint.lon.toFixed(6),
    alt: String(waypoint.alt),
    acceptanceRadius: String(waypoint.acceptanceRadius),
    action: waypoint.action,
  }
  const base = JSON.stringify(values)
  const [editing, setEditing] = useState({ base, values })
  const [error, setError] = useState('')
  if (editing.base !== base) setEditing({ base, values })
  const commit = (field: keyof typeof values) => {
    const value = editing.values[field]
    const issue = validateWaypointField(field, value)
    if (issue) {
      setError(issue)
      setEditing((current) => ({
        ...current,
        values: { ...current.values, [field]: values[field] },
      }))
      return
    }
    setError('')
    if (value !== values[field]) onEdit(waypoint.id, { [field]: value })
  }
  const fields = [
    { key: 'alt', label: 'Altitude', unit: 'm', step: '1' },
    {
      key: 'acceptanceRadius',
      label: 'Acceptance radius',
      unit: 'm',
      step: '1',
    },
    { key: 'lat', label: 'Latitude', unit: '°', step: '0.00001' },
    { key: 'lon', label: 'Longitude', unit: '°', step: '0.00001' },
  ] as const
  return (
    <>
      <div className="mission-inspector-title">
        <span className="mission-point-number">{waypoint.index}</span>
        <div>
          <h2>Waypoint {waypoint.index}</h2>
          <p>{waypoint.type.replaceAll('_', ' ').toLowerCase()}</p>
        </div>
        <button className="workspace-text-button" onClick={onFocus}>
          Locate ↗
        </button>
      </div>
      <p className="mission-panel-help">
        Changes save to the local plan when you leave a field. Upload when the
        route is ready.
      </p>
      <fieldset
        ref={fieldsRef}
        disabled={disabled}
        className="mission-waypoint-fields"
      >
        <label className="mission-field mission-field-full">
          <span>Command</span>
          <select
            value={waypoint.type}
            onChange={(event) =>
              onEdit(waypoint.id, {
                type: event.target.value as MissionWaypoint['type'],
              })
            }
          >
            <option value="TAKEOFF">Takeoff</option>
            <option value="WAYPOINT">Waypoint</option>
            <option value="LOITER">Loiter</option>
            <option value="VTOL_TRANSITION">VTOL transition</option>
            <option value="LAND">Land</option>
          </select>
        </label>
        {fields.map((field) => (
          <label
            key={field.key}
            className={`mission-field ${field.key === 'lat' || field.key === 'lon' ? 'mission-field-full' : ''}`}
          >
            <span>
              {field.label} <small>{field.unit}</small>
            </span>
            <input
              type="number"
              step={field.step}
              value={editing.values[field.key]}
              onChange={(event) =>
                setEditing((current) => ({
                  ...current,
                  values: {
                    ...current.values,
                    [field.key]: event.target.value,
                  },
                }))
              }
              onBlur={() => commit(field.key)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
            />
          </label>
        ))}
        <label className="mission-field mission-field-full">
          <span>Action note</span>
          <input
            value={editing.values.action}
            onChange={(event) =>
              setEditing((current) => ({
                ...current,
                values: { ...current.values, action: event.target.value },
              }))
            }
            onBlur={() => commit('action')}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
        </label>
      </fieldset>
      {error && (
        <p role="alert" className="mission-inline-error">
          {error} The previous value was kept.
        </p>
      )}
      <div className="mission-inspector-actions">
        <button
          className="workspace-button"
          disabled={disabled || !canMoveUp}
          onClick={() => onMove('up')}
        >
          ↑ Move up
        </button>
        <button
          className="workspace-button"
          disabled={disabled || !canMoveDown}
          onClick={() => onMove('down')}
        >
          ↓ Move down
        </button>
        <button
          className="workspace-button"
          disabled={disabled}
          onClick={onDuplicate}
        >
          Duplicate
        </button>
        <button
          className="workspace-button mission-danger"
          disabled={disabled}
          onClick={onDelete}
        >
          Delete point
        </button>
      </div>
      <details className="mission-runtime-details">
        <summary>Waypoint status</summary>
        <dl className="mission-review-summary">
          <div>
            <dt>Status</dt>
            <dd>{waypoint.status}</dd>
          </div>
          <div>
            <dt>Reported ETA</dt>
            <dd>{waypoint.etaSec}s</dd>
          </div>
          <div>
            <dt>Stored coordinates</dt>
            <dd>
              {waypoint.lat.toFixed(6)}, {waypoint.lon.toFixed(6)}
            </dd>
          </div>
        </dl>
      </details>
    </>
  )
}
