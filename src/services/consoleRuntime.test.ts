import { describe, expect, it, vi } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import type { GroundStationState } from '../types/ground-station'
import { createConsoleRuntime, type ConsoleBridge } from './consoleRuntime'

function createStateHarness() {
  let state = structuredClone(groundStationStore.getSnapshot()) as GroundStationState

  state = {
    ...state,
    link: {
      ...state.link,
      ackPending: 0,
    },
    console: {
      ...state.console,
      ackState: 'idle',
      lastCommand: '',
      activeEchoTopic: null,
      pausedEchoTopic: null,
      commandHistory: [],
      commandStatus: {
        state: 'idle',
        label: 'No active command',
        detail: 'Ready for shell input.',
        updatedAt: '--:--:--',
      },
      retryAction: null,
      logFrozen: false,
      frozenLogs: [],
      frozenTranscript: [],
      logs: [],
      transcript: [],
      topicMonitor: ['ins_output', 'control_output'],
    },
  }

  return {
    getState: () => state,
    setState: (updater: (current: GroundStationState) => GroundStationState) => {
      state = updater(state)
    },
  }
}

describe('createConsoleRuntime', () => {
  it('sends a console command and records command acknowledgement', async () => {
    const bridge: ConsoleBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      interrupt: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createConsoleRuntime({
      bridge,
      setState: harness.setState,
    })

    await runtime.executeCommand('status')

    expect(bridge.send).toHaveBeenCalledWith({
      command: 'status',
    })
    expect(harness.getState().console.lastCommand).toBe('status')
    expect(harness.getState().console.ackState).toBe('ok')
    expect(harness.getState().console.commandHistory[0]).toBe('status')
    expect(harness.getState().console.commandStatus.state).toBe('ok')
    expect(harness.getState().console.commandStatus.label).toContain('status')
    expect(harness.getState().console.transcript[0]?.source).toBe('shell')
    expect(
      harness.getState().console.transcript.some((entry) => entry.text === 'fmt> status'),
    ).toBe(true)
    expect(harness.getState().timeline[0]?.text).toContain('Console command acknowledged')
  })

  it('runs shortcut commands and auto-attaches topic monitors for mcn echo', async () => {
    const bridge: ConsoleBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      interrupt: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createConsoleRuntime({
      bridge,
      setState: harness.setState,
    })

    await runtime.runShortcut('mcn echo mission_status')

    expect(harness.getState().console.topicMonitor).toContain('mission_status')
    expect(harness.getState().console.lastCommand).toBe('mcn echo mission_status')
  })

  it('records a warning when the console bridge rejects the command', async () => {
    const bridge: ConsoleBridge = {
      send: vi.fn().mockRejectedValue(new Error('shell channel unavailable')),
      interrupt: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createConsoleRuntime({
      bridge,
      setState: harness.setState,
    })

    await runtime.executeCommand('status')

    expect(harness.getState().console.ackState).toBe('idle')
    expect(harness.getState().console.commandStatus.state).toBe('error')
    expect(harness.getState().console.retryAction).toEqual({
      kind: 'command',
      command: 'status',
    })
    expect(harness.getState().console.transcript[0]?.level).toBe('warn')
    expect(harness.getState().timeline[0]?.level).toBe('warn')
  })

  it('adds and removes topic monitors without duplicates', () => {
    const harness = createStateHarness()
    const runtime = createConsoleRuntime({
      bridge: {
        send: vi.fn().mockResolvedValue(undefined),
        interrupt: vi.fn().mockResolvedValue(undefined),
      },
      setState: harness.setState,
    })

    runtime.addTopicMonitor('fms_output')
    runtime.addTopicMonitor('fms_output')
    runtime.removeTopicMonitor('ins_output')

    expect(harness.getState().console.topicMonitor).toEqual(['control_output', 'fms_output'])
  })

  it('stops echo by sending an interrupt and removing the topic from the monitor set', async () => {
    const bridge: ConsoleBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      interrupt: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createConsoleRuntime({
      bridge,
      setState: harness.setState,
    })

    await runtime.stopEcho('control_output')

    expect(bridge.interrupt).toHaveBeenCalledOnce()
    expect(harness.getState().console.topicMonitor).not.toContain('control_output')
    expect(harness.getState().console.transcript[0]?.text).toContain('Console echo stopped')
  })

  it('pauses and resumes echo without removing the topic monitor', async () => {
    const bridge: ConsoleBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      interrupt: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => ({
      ...state,
      console: {
        ...state.console,
        activeEchoTopic: 'control_output',
      },
    }))
    const runtime = createConsoleRuntime({
      bridge,
      setState: harness.setState,
    })

    await runtime.pauseEcho()

    expect(bridge.interrupt).toHaveBeenCalledOnce()
    expect(harness.getState().console.activeEchoTopic).toBeNull()
    expect(harness.getState().console.pausedEchoTopic).toBe('control_output')
    expect(harness.getState().console.topicMonitor).toContain('control_output')
    expect(harness.getState().console.transcript[0]?.text).toContain('paused')

    await runtime.resumeEcho()

    expect(bridge.send).toHaveBeenCalledWith({
      command: 'mcn echo control_output',
    })
    expect(harness.getState().console.activeEchoTopic).toBe('control_output')
    expect(harness.getState().console.pausedEchoTopic).toBeNull()
  })

  it('clears paused echo state when the monitored topic is fully stopped', async () => {
    const bridge: ConsoleBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      interrupt: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    harness.setState((state) => ({
      ...state,
      console: {
        ...state.console,
        pausedEchoTopic: 'control_output',
      },
    }))
    const runtime = createConsoleRuntime({
      bridge,
      setState: harness.setState,
    })

    await runtime.stopEcho('control_output')

    expect(harness.getState().console.pausedEchoTopic).toBeNull()
    expect(harness.getState().console.topicMonitor).not.toContain('control_output')
  })

  it('retries the last failed command and clears the retry action on success', async () => {
    const bridge: ConsoleBridge = {
      send: vi
        .fn()
        .mockRejectedValueOnce(new Error('shell channel unavailable'))
        .mockResolvedValueOnce(undefined),
      interrupt: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createConsoleRuntime({
      bridge,
      setState: harness.setState,
    })

    await runtime.executeCommand('status')
    await runtime.retryLastFailed()

    expect(bridge.send).toHaveBeenNthCalledWith(2, {
      command: 'status',
    })
    expect(harness.getState().console.commandStatus.state).toBe('ok')
    expect(harness.getState().console.retryAction).toBeNull()
    expect(harness.getState().console.transcript[0]?.text).toContain('Console command acknowledged')
  })

  it('freezes the current visible logs and can clear them', () => {
    const harness = createStateHarness()
    const runtime = createConsoleRuntime({
      bridge: {
        send: vi.fn().mockResolvedValue(undefined),
        interrupt: vi.fn().mockResolvedValue(undefined),
      },
      setState: harness.setState,
    })

    runtime.setLogFrozen(true)

    expect(harness.getState().console.logFrozen).toBe(true)
    expect(harness.getState().console.frozenLogs).toHaveLength(harness.getState().console.logs.length)
    expect(harness.getState().console.frozenTranscript).toHaveLength(
      harness.getState().console.transcript.length,
    )

    runtime.clearLogs()

    expect(harness.getState().console.logs).toHaveLength(0)
    expect(harness.getState().console.frozenLogs).toHaveLength(0)
    expect(harness.getState().console.transcript).toHaveLength(0)
    expect(harness.getState().console.frozenTranscript).toHaveLength(0)
  })
})
