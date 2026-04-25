import { describe, expect, it } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import type { GroundStationState } from '../types/ground-station'
import {
  buildConsoleLogSections,
  buildConsoleResumeHint,
  buildConsoleSessionState,
  buildConsoleSuggestions,
  buildConsoleSourceFilters,
  buildConsoleSessionStats,
  buildConsoleTranscript,
} from './console'

function createState(): GroundStationState {
  const state = structuredClone(groundStationStore.getSnapshot()) as GroundStationState

  return {
    ...state,
    console: {
      ...state.console,
      pausedEchoTopic: null,
      commandHistory: ['mcn echo control_output', 'status', 'param show CONTROL'],
      topicMonitor: ['fms_output'],
      logs: [
        {
          id: 'log-9',
          time: '12:00:06',
          level: 'info' as const,
          source: 'mavlink',
          text: 'Telemetry session live.',
        },
        {
          id: 'log-10',
          time: '12:00:07',
          level: 'warn' as const,
          source: 'syscmd',
          text: 'Shell channel reported a warning.',
        },
      ],
      transcript: [
        {
          id: 'log-1',
          time: '12:00:00',
          level: 'debug' as const,
          source: 'shell',
          text: 'fmt> mcn list',
        },
        {
          id: 'log-2',
          time: '12:00:01',
          level: 'info' as const,
          source: 'shell',
          text: 'Dispatching shell command: status',
        },
        {
          id: 'log-3',
          time: '12:00:02',
          level: 'info' as const,
          source: 'mcn',
          text: 'control_output: [0.1, 0.2, 0.3]',
        },
        {
          id: 'log-4',
          time: '12:00:04',
          level: 'warn' as const,
          source: 'syscmd',
          text: 'actuator test rejected while standby interlock is active.',
        },
      ],
    },
  }
}

describe('console view models', () => {
  it('includes command history depth in session stats', () => {
    const stats = buildConsoleSessionStats(createState())

    expect(stats.some((item) => item.label === 'History' && item.value === '3')).toBe(true)
    expect(stats.some((item) => item.label === 'Transport')).toBe(true)
    expect(stats.some((item) => item.label === 'Vehicle')).toBe(true)
  })

  it('distinguishes link-ready from vehicle-ready session stages', () => {
    const state = createState()
    state.link.sessionState = 'connected'
    state.link.telemetryStable = true
    state.link.vehicleDiscoveryState = 'searching'
    state.console.connectionState = 'ready'
    state.console.sessionStage = 'link-ready'

    const sessionState = buildConsoleSessionState(state)

    expect(sessionState.label).toBe('link connected')
  })

  it('builds source filters from available console logs', () => {
    const filters = buildConsoleSourceFilters(createState())

    expect(filters[0]).toEqual({
      id: 'all',
      label: 'All',
      count: 2,
    })
    expect(filters.some((item) => item.id === 'mavlink' && item.count === 1)).toBe(true)
  })

  it('groups filtered console logs by source', () => {
    const sections = buildConsoleLogSections(createState(), 'mavlink')

    expect(sections).toHaveLength(1)
    expect(sections[0]?.source).toBe('mavlink')
    expect(sections[0]?.items).toHaveLength(1)
    expect(sections[0]?.items[0]?.text).toContain('Telemetry session')
  })

  it('builds command suggestions from shortcuts, history, and topic monitors', () => {
    const suggestions = buildConsoleSuggestions(createState(), 'mcn e')

    expect(suggestions.some((item) => item.command === 'mcn echo control_output')).toBe(true)
    expect(suggestions.some((item) => item.command === 'mcn echo fms_output')).toBe(true)
  })

  it('surfaces paused echo state and resume hint', () => {
    const state = createState()
    state.console.pausedEchoTopic = 'control_output'

    const sessionState = buildConsoleSessionState(state)
    const resumeHint = buildConsoleResumeHint(state)
    const suggestions = buildConsoleSuggestions(state, '')

    expect(sessionState.label).toBe('echo paused')
    expect(resumeHint?.command).toBe('mcn echo control_output')
    expect(suggestions[0]?.command).toBe('mcn echo control_output')
  })

  it('builds a terminal transcript with command echo and shell output', () => {
    const transcript = buildConsoleTranscript(createState())

    expect(transcript.some((item) => item.kind === 'command' && item.text === 'fmt> mcn list')).toBe(true)
    expect(transcript.some((item) => item.source === 'mcn' && item.text.includes('control_output'))).toBe(true)
  })
})
