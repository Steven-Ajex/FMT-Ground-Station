import type { ConsoleLogEntry, GroundStationState } from '../types/ground-station'
import {
  createTauriConsoleBridge,
  type ConsoleCommandRequest,
  type TauriConsoleBridge,
} from '../bridges/tauriConsoleBridge'

export type ConsoleBridge = TauriConsoleBridge

function makeTimeLabel(date: Date) {
  const pad2 = (value: number) => value.toString().padStart(2, '0')
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}

function normalizeCommand(command: string) {
  return command.trim()
}

function extractTopicMonitor(command: string) {
  const match = command.match(/^mcn\s+echo\s+([A-Za-z0-9_./-]+)$/)
  return match?.[1] ?? null
}

function withTopicMonitor(state: GroundStationState, topic: string) {
  const normalizedTopic = topic.trim()

  if (!normalizedTopic || state.console.topicMonitor.includes(normalizedTopic)) {
    return state
  }

  return {
    ...state,
    console: {
      ...state.console,
      topicMonitor: [...state.console.topicMonitor, normalizedTopic],
    },
  }
}

function nextCommandHistory(history: string[], command: string) {
  const deduped = history.filter((item) => item !== command)
  return [command, ...deduped].slice(0, 12)
}

function buildCommandStatus(
  state: GroundStationState['console']['commandStatus']['state'],
  label: string,
  detail: string,
  updatedAt: string,
) {
  return {
    state,
    label,
    detail,
    updatedAt,
  }
}

function buildTranscriptEntry(source: string, text: string, level: ConsoleLogEntry['level'], time: string) {
  return {
    id: `console-transcript-${Date.now()}`,
    time,
    level,
    source,
    text,
  }
}

export function createConsoleRuntime({
  bridge,
  setState,
}: {
  bridge?: ConsoleBridge
  setState: (updater: (state: GroundStationState) => GroundStationState) => void
}) {
  const resolvedBridge = bridge ?? createTauriConsoleBridge()

  return {
    async executeCommand(rawCommand: string) {
      const command = normalizeCommand(rawCommand)

      if (!command) {
        return
      }

      const request: ConsoleCommandRequest = { command }
      const topic = extractTopicMonitor(command)
      const now = makeTimeLabel(new Date())

      setState((state) => {
        const nextState = topic ? withTopicMonitor(state, topic) : state

        return {
          ...nextState,
          link: {
            ...nextState.link,
            ackPending: nextState.link.ackPending + 1,
          },
          console: {
            ...nextState.console,
            lastCommand: command,
            ackState: 'pending',
            activeEchoTopic: topic ?? nextState.console.activeEchoTopic,
            pausedEchoTopic: topic ? null : nextState.console.pausedEchoTopic,
            commandHistory: nextCommandHistory(nextState.console.commandHistory, command),
            commandStatus: buildCommandStatus(
              'running',
              `Running ${command}`,
              'Waiting for shell acknowledgement.',
              now,
            ),
            retryAction: null,
            transcript: [
              buildTranscriptEntry('shell', `${nextState.console.prompt}${command}`, 'debug', now),
              buildTranscriptEntry('shell', `Dispatching shell command: ${command}`, 'info', now),
              ...nextState.console.transcript,
            ].slice(0, 500),
          },
        }
      })

      try {
        await resolvedBridge.send(request)

        setState((state) => ({
          ...state,
          link: {
            ...state.link,
            ackPending: Math.max(0, state.link.ackPending - 1),
          },
          console: {
            ...state.console,
            ackState: 'ok',
            commandStatus: buildCommandStatus(
              'ok',
              `${command} acknowledged`,
              'Command sent to the shell successfully.',
              makeTimeLabel(new Date()),
            ),
            retryAction: null,
            transcript: [
              buildTranscriptEntry(
                'shell',
                `Console command acknowledged: ${command}`,
                'info',
                makeTimeLabel(new Date()),
              ),
              ...state.console.transcript,
            ].slice(0, 500),
          },
          timeline: [
            {
              id: `console-ack-${Date.now()}`,
              time: makeTimeLabel(new Date()),
              level: 'info' as const,
              text: `Console command acknowledged: ${command}`,
            },
            ...state.timeline,
          ].slice(0, 6),
        }))
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'console command failed'

        setState((state) => ({
          ...state,
          link: {
            ...state.link,
            ackPending: Math.max(0, state.link.ackPending - 1),
          },
          console: {
            ...state.console,
            ackState: 'idle',
            commandStatus: buildCommandStatus(
              'error',
              `${command} failed`,
              detail,
              makeTimeLabel(new Date()),
            ),
            retryAction: {
              kind: 'command',
              command,
            },
            transcript: [
              buildTranscriptEntry(
                'shell',
                `Console command failed: ${command} (${detail})`,
                'warn',
                makeTimeLabel(new Date()),
              ),
              ...state.console.transcript,
            ].slice(0, 500),
          },
          timeline: [
            {
              id: `console-fail-${Date.now()}`,
              time: makeTimeLabel(new Date()),
              level: 'warn' as const,
              text: `Console command failed: ${command}`,
            },
            ...state.timeline,
          ].slice(0, 6),
        }))
      }
    },
    async runShortcut(command: string) {
      await this.executeCommand(command)
    },
    async retryLastFailed() {
      let commandToRetry: string | null = null

      setState((state) => {
        commandToRetry =
          state.console.retryAction?.kind === 'command' ? state.console.retryAction.command : null
        return state
      })

      if (!commandToRetry) {
        return
      }

      await this.executeCommand(commandToRetry)
    },
    async pauseEcho() {
      let topicToPause: string | null = null

      setState((state) => {
        topicToPause = state.console.activeEchoTopic
        return state
      })

      if (!topicToPause) {
        return
      }

      const now = makeTimeLabel(new Date())

      setState((state) => ({
        ...state,
        link: {
          ...state.link,
          ackPending: state.link.ackPending + 1,
        },
        console: {
          ...state.console,
          ackState: 'pending',
          transcript: [
            buildTranscriptEntry('shell', `Pausing topic echo: ${topicToPause}`, 'info', now),
            ...state.console.transcript,
          ].slice(0, 500),
        },
      }))

      try {
        await resolvedBridge.interrupt()

        setState((state) => ({
          ...state,
          link: {
            ...state.link,
            ackPending: Math.max(0, state.link.ackPending - 1),
          },
          console: {
            ...state.console,
            ackState: 'ok',
            activeEchoTopic: state.console.activeEchoTopic === topicToPause ? null : state.console.activeEchoTopic,
            pausedEchoTopic: topicToPause,
            commandStatus: buildCommandStatus(
              'ok',
              `Echo paused for ${topicToPause}`,
              'Press Enter on an empty command line or use Resume Echo to continue streaming.',
              makeTimeLabel(new Date()),
            ),
            transcript: [
              buildTranscriptEntry(
                'shell',
                `Console echo paused: ${topicToPause}. Press Enter to resume.`,
                'info',
                makeTimeLabel(new Date()),
              ),
              ...state.console.transcript,
            ].slice(0, 500),
          },
          timeline: [
            {
              id: `console-pause-ack-${Date.now()}`,
              time: makeTimeLabel(new Date()),
              level: 'info' as const,
              text: `Console echo paused: ${topicToPause}`,
            },
            ...state.timeline,
          ].slice(0, 6),
        }))
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'console interrupt failed'

        setState((state) => ({
          ...state,
          link: {
            ...state.link,
            ackPending: Math.max(0, state.link.ackPending - 1),
          },
          console: {
            ...state.console,
            ackState: 'idle',
            commandStatus: buildCommandStatus(
              'error',
              `Pause echo failed for ${topicToPause}`,
              detail,
              makeTimeLabel(new Date()),
            ),
            transcript: [
              buildTranscriptEntry(
                'shell',
                `Console echo pause failed: ${topicToPause} (${detail})`,
                'warn',
                makeTimeLabel(new Date()),
              ),
              ...state.console.transcript,
            ].slice(0, 500),
          },
          timeline: [
            {
              id: `console-pause-fail-${Date.now()}`,
              time: makeTimeLabel(new Date()),
              level: 'warn' as const,
              text: `Console echo pause failed: ${topicToPause}`,
            },
            ...state.timeline,
          ].slice(0, 6),
        }))
      }
    },
    async resumeEcho(topic?: string) {
      let topicToResume: string | null = topic ?? null

      if (!topicToResume) {
        setState((state) => {
          topicToResume = state.console.pausedEchoTopic
          return state
        })
      }

      if (!topicToResume) {
        return
      }

      await this.executeCommand(`mcn echo ${topicToResume}`)
    },
    addTopicMonitor(topic: string) {
      setState((state) => withTopicMonitor(state, topic))
    },
    removeTopicMonitor(topic: string) {
      setState((state) => ({
        ...state,
        console: {
          ...state.console,
          activeEchoTopic:
            state.console.activeEchoTopic === topic ? null : state.console.activeEchoTopic,
          pausedEchoTopic:
            state.console.pausedEchoTopic === topic ? null : state.console.pausedEchoTopic,
          topicMonitor: state.console.topicMonitor.filter((item) => item !== topic),
        },
      }))
    },
    setLogFrozen(frozen: boolean) {
      setState((state) => ({
        ...state,
        console: {
          ...state.console,
          logFrozen: frozen,
          frozenLogs: frozen ? [...state.console.logs] : [],
          frozenTranscript: frozen ? [...state.console.transcript] : [],
        },
      }))
    },
    clearLogs() {
      setState((state) => ({
        ...state,
        console: {
          ...state.console,
          logs: [],
          frozenLogs: [],
          transcript: [],
          frozenTranscript: [],
        },
      }))
    },
    async stopEcho(topic: string) {
      const now = makeTimeLabel(new Date())

      setState((state) => ({
        ...state,
        link: {
          ...state.link,
          ackPending: state.link.ackPending + 1,
        },
        console: {
          ...state.console,
          ackState: 'pending',
          transcript: [
            buildTranscriptEntry('shell', `Stopping topic echo: ${topic}`, 'info', now),
            ...state.console.transcript,
          ].slice(0, 500),
        },
      }))

      try {
        await resolvedBridge.interrupt()

        setState((state) => ({
          ...state,
          link: {
            ...state.link,
            ackPending: Math.max(0, state.link.ackPending - 1),
          },
          console: {
            ...state.console,
            ackState: 'ok',
            activeEchoTopic:
              state.console.activeEchoTopic === topic ? null : state.console.activeEchoTopic,
            pausedEchoTopic:
              state.console.pausedEchoTopic === topic ? null : state.console.pausedEchoTopic,
            topicMonitor: state.console.topicMonitor.filter((item) => item !== topic),
            transcript: [
              buildTranscriptEntry(
                'shell',
                `Console echo stopped: ${topic}`,
                'info',
                makeTimeLabel(new Date()),
              ),
              ...state.console.transcript,
            ].slice(0, 500),
          },
          timeline: [
            {
              id: `console-stop-ack-${Date.now()}`,
              time: makeTimeLabel(new Date()),
              level: 'info' as const,
              text: `Console echo stopped: ${topic}`,
            },
            ...state.timeline,
          ].slice(0, 6),
        }))
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'console interrupt failed'

        setState((state) => ({
          ...state,
          link: {
            ...state.link,
            ackPending: Math.max(0, state.link.ackPending - 1),
          },
          console: {
            ...state.console,
            ackState: 'idle',
            transcript: [
              buildTranscriptEntry(
                'shell',
                `Console echo stop failed: ${topic} (${detail})`,
                'warn',
                makeTimeLabel(new Date()),
              ),
              ...state.console.transcript,
            ].slice(0, 500),
          },
          timeline: [
            {
              id: `console-stop-fail-${Date.now()}`,
              time: makeTimeLabel(new Date()),
              level: 'warn' as const,
              text: `Console echo stop failed: ${topic}`,
            },
            ...state.timeline,
          ].slice(0, 6),
        }))
      }
    },
  }
}
