import type { GroundStationState } from '../types/ground-station'

function getVisibleLogs(state: GroundStationState) {
  return state.console.logFrozen ? state.console.frozenLogs : state.console.logs
}

function getVisibleTranscript(state: GroundStationState) {
  return state.console.logFrozen ? state.console.frozenTranscript : state.console.transcript
}

export function buildConsoleSessionState(state: GroundStationState) {
  if (state.console.pausedEchoTopic) {
    return {
      label: 'echo paused',
      tone: 'warn' as const,
      detail: `${state.console.pausedEchoTopic} is paused. Press Enter on an empty command line to resume.`,
    }
  }

  if (state.link.sessionState === 'connecting' || state.console.connectionState === 'busy') {
    return {
      label: 'transport opening',
      tone: 'warn' as const,
      detail: 'Waiting for the selected link to finish opening.',
    }
  }

  if (state.link.sessionState !== 'connected') {
    return {
      label: 'offline',
      tone: 'info' as const,
      detail: state.link.lastError || 'No active telemetry transport is connected.',
    }
  }

  if (state.link.vehicleDiscoveryState === 'discovered') {
    return {
      label: 'vehicle discovered',
      tone: 'good' as const,
      detail: 'Transport is up and heartbeat discovery is active.',
    }
  }

  if (state.link.vehicleDiscoveryState === 'stale') {
    return {
      label: 'vehicle stale',
      tone: 'warn' as const,
      detail: 'Transport is up but the last heartbeat has gone stale.',
    }
  }

  return {
    label: 'link connected',
    tone: 'info' as const,
    detail: 'Transport is up and waiting for vehicle heartbeat discovery.',
  }
}

export function buildConsoleSessionStats(state: GroundStationState) {
  return [
    { label: 'Transport', value: state.link.sessionState },
    { label: 'Vehicle', value: state.link.vehicleDiscoveryState },
    { label: 'Prompt', value: state.console.prompt },
    { label: 'Last Command', value: state.console.lastCommand },
    { label: 'History', value: String(state.console.commandHistory.length) },
    { label: 'Frozen', value: state.console.logFrozen ? 'Yes' : 'No' },
    { label: 'Ack State', value: state.console.ackState },
    { label: 'Pending Ack', value: String(state.link.ackPending) },
  ]
}

export function buildConsoleLogFeed(state: GroundStationState) {
  return getVisibleLogs(state).map((log) => ({
    id: log.id,
    level: log.level === 'error' ? 'warn' : log.level === 'debug' ? 'info' : log.level,
    meta: `${log.time} / ${log.source}`,
    text: log.text,
  }))
}

export function buildConsoleSourceFilters(state: GroundStationState) {
  const counts = new Map<string, number>()
  const logs = getVisibleLogs(state)

  for (const log of logs) {
    counts.set(log.source, (counts.get(log.source) ?? 0) + 1)
  }

  return [
    {
      id: 'all',
      label: 'All',
      count: logs.length,
    },
    ...Array.from(counts.entries()).map(([source, count]) => ({
      id: source,
      label: source,
      count,
    })),
  ]
}

export function buildConsoleLogSections(state: GroundStationState, sourceFilter: string) {
  const logs = getVisibleLogs(state)
  const filteredLogs =
    sourceFilter === 'all'
      ? logs
      : logs.filter((log) => log.source === sourceFilter)

  const grouped = new Map<string, typeof filteredLogs>()

  for (const log of filteredLogs) {
    const current = grouped.get(log.source) ?? []
    current.push(log)
    grouped.set(log.source, current)
  }

  return Array.from(grouped.entries()).map(([source, logs]) => ({
    source,
    label: source,
    items: logs.map((log) => ({
      id: log.id,
      level: log.level === 'error' ? 'warn' : log.level === 'debug' ? 'info' : log.level,
      meta: `${log.time} / ${log.source}`,
      text: log.text,
    })),
  }))
}

export function buildConsoleTranscript(state: GroundStationState) {
  const transcriptSources = new Set(['shell', 'console', 'mcn', 'param', 'syscmd'])
  // Cap the buffer well above typical `mcn list` / `param show` output so
  // whole command responses stay readable. Upstream log ring is already
  // bounded, so this is a display cap, not a memory concern.
  const visibleLogs = getVisibleTranscript(state)
    .filter((log) => transcriptSources.has(log.source))
    .slice(0, 400)
    .reverse()

  return visibleLogs.map((log) => ({
    id: log.id,
    kind: log.text.startsWith(state.console.prompt) ? ('command' as const) : ('output' as const),
    level: log.level === 'error' ? 'warn' : log.level === 'debug' ? 'info' : log.level,
    source: log.source,
    time: log.time,
    text: log.text,
  }))
}

export function buildConsoleResumeHint(state: GroundStationState) {
  if (!state.console.pausedEchoTopic) {
    return null
  }

  return {
    topic: state.console.pausedEchoTopic,
    command: `mcn echo ${state.console.pausedEchoTopic}`,
    detail: `Press Enter on an empty command line to resume ${state.console.pausedEchoTopic}.`,
  }
}

export function buildConsoleSuggestions(state: GroundStationState, draft: string) {
  const normalizedDraft = draft.trim().toLowerCase()
  const pausedEchoSuggestion = state.console.pausedEchoTopic
    ? [
        {
          command: `mcn echo ${state.console.pausedEchoTopic}`,
          label: `Resume ${state.console.pausedEchoTopic}`,
          source: 'resume',
        },
      ]
    : []
  const topicSuggestions = state.console.topicMonitor.map((topic) => ({
    command: `mcn echo ${topic}`,
    label: `Echo ${topic}`,
    source: 'topic',
  }))
  const baseSuggestions = [
    ...pausedEchoSuggestion,
    ...state.console.shortcuts.map((shortcut) => ({
      command: shortcut.command,
      label: shortcut.label,
      source: 'shortcut',
    })),
    ...state.console.commandHistory.map((command) => ({
      command,
      label: command,
      source: 'history',
    })),
    ...topicSuggestions,
  ]

  const deduped = new Map<string, { command: string; label: string; source: string }>()
  for (const item of baseSuggestions) {
    if (!deduped.has(item.command)) {
      deduped.set(item.command, item)
    }
  }

  return Array.from(deduped.values())
    .filter((item) =>
      normalizedDraft.length === 0
        ? true
        : item.command.toLowerCase().includes(normalizedDraft) ||
          item.label.toLowerCase().includes(normalizedDraft),
    )
    .slice(0, 6)
}
