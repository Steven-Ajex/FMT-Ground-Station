import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { TAURI_DEBUG_LOG_COMMAND } from './tauriCommands'

export type TauriInvoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>
export type TauriUnlisten = () => void
export type TauriListen = <TPayload>(
  event: string,
  handler: (event: { payload: TPayload }) => void,
) => Promise<TauriUnlisten>

export function hasTauriRuntime() {
  if (typeof window === 'undefined') {
    return false
  }

  return isTauri() || '__TAURI_INTERNALS__' in window
}

export function resolveInvoke(explicitInvoke?: TauriInvoke) {
  if (explicitInvoke) {
    return explicitInvoke
  }

  if (typeof window === 'undefined') {
    return undefined
  }

  return invoke as TauriInvoke
}

export function resolveListen(explicitListen?: TauriListen) {
  if (explicitListen) {
    return explicitListen
  }

  if (typeof window === 'undefined') {
    return undefined
  }

  return listen as TauriListen
}

/**
 * Extract a human-readable message from any thrown/rejected value.
 * Tauri's `invoke` rejects with a plain string when a Rust command returns
 * `Err(String)`, so the common `error instanceof Error ? error.message : …`
 * pattern silently swallows the real diagnostic (e.g.
 * "no active MAVLink transport available: …"). This helper normalises all
 * three shapes (Error / string / unknown) into a single best-effort string.
 */
export function describeInvokeError(error: unknown, fallback = 'unknown error'): string {
  if (error instanceof Error) {
    return error.message || fallback
  }
  if (typeof error === 'string') {
    return error || fallback
  }
  if (error && typeof error === 'object') {
    const maybeMessage = (error as { message?: unknown }).message
    if (typeof maybeMessage === 'string' && maybeMessage.length > 0) {
      return maybeMessage
    }
    try {
      const serialised = JSON.stringify(error)
      if (serialised && serialised !== '{}') {
        return serialised
      }
    } catch {
      /* fall through */
    }
  }
  return fallback
}

export async function debugRuntimeLog(message: string) {
  const resolvedInvoke = resolveInvoke()

  if (!resolvedInvoke) {
    return
  }

  try {
    await resolvedInvoke(TAURI_DEBUG_LOG_COMMAND, { message })
  } catch {
    // Best effort only. Never block the UI on debug logging.
  }
}
