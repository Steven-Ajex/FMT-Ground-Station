import { useEffect, useRef } from 'react'

import type { GroundStationState } from '../types/ground-station'
import { buildConsoleSuggestions, buildConsoleTranscript } from '../view-models/console'

interface ConsolePageProps {
  state: GroundStationState
  commandDraft: string
  topicDraft: string
  onCommandDraftChange: (value: string) => void
  onCommandDraftKeyDown: (key: string) => void
  onCommandSuggestionSelect: (command: string) => void
  onTopicDraftChange: (value: string) => void
  onSendCommand: () => void
  onRunShortcut: (command: string) => void
  onAddTopicMonitor: () => void
  onPauseTopicMonitor: () => void
  onResumeTopicMonitor: (topic: string) => void
  onStopTopicMonitor: (topic: string) => void
  onRetryFailedCommand: () => void
}

export function ConsolePage({
  state,
  commandDraft,
  onCommandDraftChange,
  onCommandDraftKeyDown,
  onCommandSuggestionSelect,
  onSendCommand,
}: ConsolePageProps) {
  const suggestions = buildConsoleSuggestions(state, commandDraft)
  const transcript = buildConsoleTranscript(state)
  const transcriptRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (state.console.logFrozen) {
      return
    }

    const container = transcriptRef.current
    if (!container) {
      return
    }

    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight
    const AUTO_FOLLOW_THRESHOLD_PX = 80
    if (distanceFromBottom <= AUTO_FOLLOW_THRESHOLD_PX) {
      container.scrollTop = container.scrollHeight
    }
  }, [transcript, state.console.logFrozen])

  const isRunning = state.console.commandStatus.state === 'running'

  return (
    <section className="console-minimal">
      <div className="terminal-shell console-minimal-shell">
        <div
          className="terminal-transcript console-minimal-transcript"
          aria-live="polite"
          ref={transcriptRef}
        >
          {transcript.length > 0 ? (
            transcript.map((entry) => (
              <div
                key={entry.id}
                className={`terminal-line ${
                  entry.kind === 'command' ? 'terminal-line-command' : 'terminal-line-output'
                } terminal-line-source-${entry.source} ${
                  entry.level === 'warn' ? 'warn' : entry.level === 'info' ? '' : entry.level
                }`}
              >
                {entry.kind === 'command' ? (
                  <span className="terminal-command">{entry.text}</span>
                ) : (
                  <>
                    <span className="terminal-output-source">{entry.source}</span>
                    <span className="terminal-output-text">{entry.text}</span>
                  </>
                )}
              </div>
            ))
          ) : (
            <div className="terminal-line muted">
              <span className="terminal-command">
                No terminal output yet. Commands and shell replies will appear here.
              </span>
            </div>
          )}
        </div>
        <form
          className="terminal-input-row"
          onSubmit={(event) => {
            event.preventDefault()
            if (isRunning) {
              return
            }
            onSendCommand()
          }}
        >
          <input
            className="terminal-input"
            type="text"
            value={commandDraft}
            onChange={(event) => onCommandDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Tab' && suggestions[0]) {
                event.preventDefault()
                onCommandSuggestionSelect(suggestions[0].command)
                return
              }
              onCommandDraftKeyDown(event.key)
            }}
            placeholder="type a command here"
          />
          <button
            className="ghost-btn terminal-send-btn"
            type="submit"
            disabled={isRunning}
          >
            {isRunning ? 'Sending…' : 'Send'}
          </button>
        </form>
      </div>
    </section>
  )
}
