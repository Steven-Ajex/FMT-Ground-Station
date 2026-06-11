// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppTopbar } from './AppTopbar'
import { SidebarRail } from './SidebarRail'
import { StatusBar } from './StatusBar'
import { HEADER_MODE_OPTIONS, type HeaderStatusItem, type StatusBarModel } from '../view-models/appShell'
import type { NavItem } from '../types/ground-station'

afterEach(cleanup)

const NAV_ITEMS: NavItem[] = [
  'Overview',
  'Mission',
  'Parameters',
  'Calibration',
  'RC / Actuator',
  'Console',
  'Diagnostics',
  'VTOL',
  'Settings',
]

const STATUS: HeaderStatusItem[] = [
  { id: 'vehicle', label: 'Vehicle', value: 'FMT Quad', tone: 'good', title: 'Vehicle live' },
  { id: 'mode', label: 'Mode', value: 'POSCTL', tone: 'info', title: 'mode' },
  { id: 'arm', label: 'Arm', value: 'DISARMED', tone: 'neutral', title: 'arm' },
  { id: 'battery', label: 'Battery', value: '16.4 V · 82%', tone: 'good', title: 'battery' },
  { id: 'gps', label: 'GPS', value: '12 sats', tone: 'good', title: 'gps' },
  { id: 'link', label: 'Link', value: 'UDP · connected', tone: 'good', title: 'link' },
]

const QUICK_ACTIONS = [
  { id: 'link', label: 'Disconnect', tone: 'primary' },
  { id: 'arm-toggle', label: 'Arm', tone: 'danger' },
  { id: 'takeoff', label: 'Takeoff', tone: 'primary' },
  { id: 'land', label: 'Land', tone: 'muted' },
  { id: 'hold', label: 'Hold', tone: 'muted' },
  { id: 'return', label: 'Return', tone: 'muted', disabled: true },
]

describe('SidebarRail', () => {
  it('renders all nav items as icon buttons and marks the active page', () => {
    const onSelectPage = vi.fn()
    render(
      <SidebarRail
        navItems={NAV_ITEMS}
        activePage="Mission"
        onSelectPage={onSelectPage}
        linkTone="good"
        linkTitle="Link: connected"
      />,
    )

    for (const item of NAV_ITEMS) {
      expect(screen.getByRole('button', { name: item })).toBeTruthy()
    }

    const active = screen.getByRole('button', { name: 'Mission' })
    expect(active.className).toContain('active')
    expect(active.getAttribute('aria-current')).toBe('page')
    expect(active.querySelector('svg')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Console' }))
    expect(onSelectPage).toHaveBeenCalledWith('Console')
  })
})

describe('AppTopbar', () => {
  it('renders status chips, flight icon buttons, arm and link CTAs', () => {
    const onQuickAction = vi.fn()
    render(
      <AppTopbar
        activePage="Overview"
        status={STATUS}
        quickActions={QUICK_ACTIONS}
        modeOptions={HEADER_MODE_OPTIONS}
        activeModeId="mode-position"
        currentModeLabel="POSCTL"
        modeDisabled={false}
        onQuickAction={onQuickAction}
      />,
    )

    expect(screen.getByText('16.4 V · 82%')).toBeTruthy()
    expect(screen.getByText('UDP · connected')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Takeoff' }))
    expect(onQuickAction).toHaveBeenCalledWith('takeoff')

    const returnButton = screen.getByRole('button', { name: 'Return' }) as HTMLButtonElement
    expect(returnButton.disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /Arm/ }))
    expect(onQuickAction).toHaveBeenCalledWith('arm-toggle')

    fireEvent.click(screen.getByRole('button', { name: /Disconnect/ }))
    expect(onQuickAction).toHaveBeenCalledWith('link')
  })

  it('dispatches mode changes through the select', () => {
    const onQuickAction = vi.fn()
    render(
      <AppTopbar
        activePage="Overview"
        status={STATUS}
        quickActions={QUICK_ACTIONS}
        modeOptions={HEADER_MODE_OPTIONS}
        activeModeId={null}
        currentModeLabel="AUTO RTL"
        modeDisabled={false}
        onQuickAction={onQuickAction}
      />,
    )

    const select = screen.getByLabelText('Flight mode') as HTMLSelectElement
    expect(select.value).toBe('') // unmatched mode shows placeholder
    fireEvent.change(select, { target: { value: 'mode-mission' } })
    expect(onQuickAction).toHaveBeenCalledWith('mode-mission')
  })
})

describe('StatusBar', () => {
  const model: StatusBarModel = {
    feedback: { status: 'pending', label: 'Takeoff', detail: 'awaiting COMMAND_ACK' },
    contextLabel: 'Link Health',
    contextMetrics: [
      { label: 'Packet loss', value: '0.4%' },
      { label: 'Round trip', value: '38 ms' },
    ],
    globalItems: ['HB 240 ms', 'param 100%', 'mission synced'],
  }

  it('shows pending feedback inline without overlaying content', () => {
    render(<StatusBar model={model} />)

    expect(screen.getByRole('status').textContent).toContain('Takeoff')
    expect(screen.getByText('awaiting COMMAND_ACK')).toBeTruthy()
    expect(screen.getByText('HB 240 ms')).toBeTruthy()
    expect(screen.getByText('0.4%')).toBeTruthy()
  })

  it('shows Ready when idle', () => {
    render(
      <StatusBar
        model={{ ...model, feedback: { status: 'idle', label: '', detail: '' } }}
      />,
    )

    expect(screen.getByText('Ready')).toBeTruthy()
  })
})
