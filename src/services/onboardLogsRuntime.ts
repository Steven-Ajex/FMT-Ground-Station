import {
  createTauriFtpBridge,
  type FtpDownloadProgress,
  type FtpEntry,
  type TauriFtpBridge,
} from '../bridges/tauriFtpBridge'
import { describeInvokeError } from '../bridges/tauriRuntime'

export type FtpBridge = TauriFtpBridge

/** FMT-Firmware writes flight logs under /log/session_<n>/ (file_manager.c). */
export const ONBOARD_LOG_ROOT = '/log'

export type OnboardLogsListingStatus = 'idle' | 'listing' | 'ready' | 'error'
export type OnboardLogDownloadStatus = 'downloading' | 'done' | 'error'

export interface OnboardLogDownload {
  remotePath: string
  fileName: string
  status: OnboardLogDownloadStatus
  receivedBytes: number
  totalBytes: number | null
  savedPath: string | null
  error: string | null
}

export interface OnboardLogsState {
  path: string
  entries: FtpEntry[]
  status: OnboardLogsListingStatus
  error: string | null
  download: OnboardLogDownload | null
}

export function joinFtpPath(base: string, name: string) {
  return base.endsWith('/') ? `${base}${name}` : `${base}/${name}`
}

export function parentFtpPath(path: string) {
  const trimmed = path.replace(/\/+$/, '')
  const index = trimmed.lastIndexOf('/')

  if (index <= 0) {
    return '/'
  }

  return trimmed.slice(0, index)
}

export function formatLogSize(sizeBytes: number | null) {
  if (sizeBytes === null || !Number.isFinite(sizeBytes)) {
    return '—'
  }

  if (sizeBytes < 1024) {
    return `${sizeBytes} B`
  }

  if (sizeBytes < 1024 * 1024) {
    return `${(sizeBytes / 1024).toFixed(1)} KiB`
  }

  return `${(sizeBytes / (1024 * 1024)).toFixed(2)} MiB`
}

export function formatDownloadProgress(download: OnboardLogDownload) {
  if (download.status === 'done') {
    return `saved to ${download.savedPath ?? 'disk'}`
  }

  if (download.status === 'error') {
    return download.error ?? 'download failed'
  }

  if (download.totalBytes && download.totalBytes > 0) {
    const percent = Math.min(100, (download.receivedBytes / download.totalBytes) * 100)
    return `${percent.toFixed(0)}% — ${formatLogSize(download.receivedBytes)} of ${formatLogSize(download.totalBytes)}`
  }

  return `${formatLogSize(download.receivedBytes)} received`
}

function sortEntries(entries: FtpEntry[]) {
  return [...entries].sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) {
      return a.isDirectory ? -1 : 1
    }
    return a.name.localeCompare(b.name)
  })
}

export interface OnboardLogsRuntime {
  getState: () => OnboardLogsState
  subscribe: (listener: () => void) => () => void
  refresh: (path?: string) => Promise<void>
  enterDirectory: (name: string) => Promise<void>
  navigateUp: () => Promise<void>
  downloadFile: (name: string) => Promise<void>
  dispose: () => void
}

export function createOnboardLogsRuntime({
  bridge = createTauriFtpBridge(),
}: {
  bridge?: FtpBridge
} = {}): OnboardLogsRuntime {
  let state: OnboardLogsState = {
    path: ONBOARD_LOG_ROOT,
    entries: [],
    status: 'idle',
    error: null,
    download: null,
  }

  const listeners = new Set<() => void>()
  let unsubscribeProgress: (() => void) | null = null
  let disposed = false

  const notify = () => {
    for (const listener of listeners) {
      listener()
    }
  }

  const setState = (update: Partial<OnboardLogsState>) => {
    state = { ...state, ...update }
    notify()
  }

  const handleProgress = (progress: FtpDownloadProgress) => {
    const download = state.download
    if (!download || download.status !== 'downloading' || progress.path !== download.remotePath) {
      return
    }

    setState({
      download: {
        ...download,
        receivedBytes: progress.receivedBytes,
        totalBytes: progress.totalBytes,
      },
    })
  }

  void bridge
    .subscribeDownloadProgress(handleProgress)
    .then((unlisten) => {
      if (disposed) {
        unlisten()
      } else {
        unsubscribeProgress = unlisten
      }
    })
    .catch(() => {
      /* progress updates are best effort */
    })

  const refresh = async (path?: string) => {
    const targetPath = path ?? state.path
    setState({ path: targetPath, status: 'listing', error: null })

    try {
      const entries = await bridge.listDirectory(targetPath)
      setState({ entries: sortEntries(entries), status: 'ready' })
    } catch (error) {
      setState({
        entries: [],
        status: 'error',
        error: describeInvokeError(error, 'failed to list directory'),
      })
    }
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    refresh,
    enterDirectory: async (name) => {
      await refresh(joinFtpPath(state.path, name))
    },
    navigateUp: async () => {
      const parent = parentFtpPath(state.path)
      await refresh(parent === '/' ? ONBOARD_LOG_ROOT : parent)
    },
    downloadFile: async (name) => {
      if (state.download?.status === 'downloading') {
        return
      }

      const remotePath = joinFtpPath(state.path, name)
      const entry = state.entries.find((item) => item.name === name)

      setState({
        download: {
          remotePath,
          fileName: name,
          status: 'downloading',
          receivedBytes: 0,
          totalBytes: entry?.sizeBytes ?? null,
          savedPath: null,
          error: null,
        },
      })

      try {
        const result = await bridge.downloadFile(remotePath)
        setState({
          download: {
            remotePath,
            fileName: name,
            status: 'done',
            receivedBytes: result.sizeBytes,
            totalBytes: result.sizeBytes,
            savedPath: result.savedPath,
            error: null,
          },
        })
      } catch (error) {
        setState({
          download: {
            remotePath,
            fileName: name,
            status: 'error',
            receivedBytes: state.download?.receivedBytes ?? 0,
            totalBytes: state.download?.totalBytes ?? null,
            savedPath: null,
            error: describeInvokeError(error, 'download failed'),
          },
        })
      }
    },
    dispose: () => {
      disposed = true
      listeners.clear()
      if (unsubscribeProgress) {
        unsubscribeProgress()
        unsubscribeProgress = null
      }
    },
  }
}
