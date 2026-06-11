import type { ComponentType } from 'react'
import type {
  HeaderModeOption,
  HeaderStatusItem,
} from '../view-models/appShell'
import {
  IconBattery,
  IconGauge,
  IconHome,
  IconLand,
  IconLink,
  IconLinkOff,
  IconPause,
  IconPower,
  IconSatellite,
  IconShield,
  IconTakeoff,
  type IconProps,
} from './icons'

interface QuickAction {
  id: string
  label: string
  tone: string
  disabled?: boolean
}

interface AppTopbarProps {
  activePage: string
  status: HeaderStatusItem[]
  quickActions: QuickAction[]
  modeOptions: HeaderModeOption[]
  activeModeId: string | null
  currentModeLabel: string
  modeDisabled: boolean
  onQuickAction: (actionId: string) => void
}

const STATUS_ICONS: Record<HeaderStatusItem['id'], ComponentType<IconProps>> = {
  vehicle: IconShield,
  mode: IconGauge,
  arm: IconPower,
  battery: IconBattery,
  gps: IconSatellite,
  link: IconLink,
}

const FLIGHT_ACTION_ICONS: Record<string, ComponentType<IconProps>> = {
  takeoff: IconTakeoff,
  land: IconLand,
  hold: IconPause,
  return: IconHome,
}

export function AppTopbar({
  activePage,
  status,
  quickActions,
  modeOptions,
  activeModeId,
  currentModeLabel,
  modeDisabled,
  onQuickAction,
}: AppTopbarProps) {
  const linkAction = quickActions.find((action) => action.id === 'link')
  const armAction = quickActions.find((action) => action.id === 'arm-toggle')
  const flightActions = quickActions.filter((action) =>
    ['takeoff', 'land', 'hold', 'return'].includes(action.id),
  )
  const linkConnected = linkAction?.label === 'Disconnect'

  return (
    <header className="gs-header">
      <h1 className="gs-header-title">{activePage}</h1>

      <div className="gs-header-status" aria-label="Vehicle status">
        {status.map((item) => {
          const Icon = STATUS_ICONS[item.id]

          return (
            <span
              key={item.id}
              className={`gs-status-chip tone-${item.tone}`}
              title={`${item.label}: ${item.value} — ${item.title}`}
            >
              <Icon size={14} />
              <strong>{item.value}</strong>
            </span>
          )
        })}
      </div>

      <div className="gs-header-actions">
        <label className="gs-mode-select" title="Set flight mode">
          <span className="gs-visually-hidden">Flight mode</span>
          <select
            value={activeModeId ?? ''}
            disabled={modeDisabled}
            onChange={(event) => {
              if (event.target.value) {
                onQuickAction(event.target.value)
              }
            }}
          >
            <option value="" disabled>
              {currentModeLabel === '--' ? 'Mode…' : currentModeLabel}
            </option>
            {modeOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <div className="gs-header-flight" role="group" aria-label="Flight actions">
          {flightActions.map((action) => {
            const Icon = FLIGHT_ACTION_ICONS[action.id] ?? IconGauge

            return (
              <button
                key={action.id}
                type="button"
                className="gs-icon-btn"
                title={action.label}
                aria-label={action.label}
                disabled={action.disabled}
                onClick={() => onQuickAction(action.id)}
              >
                <Icon size={17} />
              </button>
            )
          })}
        </div>

        {armAction ? (
          <button
            type="button"
            className={`gs-cta gs-cta-${armAction.label.startsWith('Disarm') ? 'armed' : 'arm'}`}
            disabled={armAction.disabled}
            onClick={() => onQuickAction(armAction.id)}
          >
            <IconPower size={15} />
            {armAction.label}
          </button>
        ) : null}

        {linkAction ? (
          <button
            type="button"
            className={`gs-cta gs-cta-${linkConnected ? 'connected' : 'link'}`}
            disabled={linkAction.disabled}
            onClick={() => onQuickAction(linkAction.id)}
          >
            {linkConnected ? <IconLinkOff size={15} /> : <IconLink size={15} />}
            {linkAction.label}
          </button>
        ) : null}
      </div>
    </header>
  )
}
