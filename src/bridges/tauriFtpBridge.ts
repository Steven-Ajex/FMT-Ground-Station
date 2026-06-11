import {
  TAURI_FTP_DOWNLOAD_FILE_COMMAND,
  TAURI_FTP_DOWNLOAD_PROGRESS_EVENT,
  TAURI_FTP_LIST_DIRECTORY_COMMAND,
} from './tauriCommands'
import {
  resolveInvoke,
  resolveListen,
  type TauriInvoke,
  type TauriListen,
  type TauriUnlisten,
} from './tauriRuntime'

export interface FtpEntry {
  name: string
  isDirectory: boolean
  sizeBytes: number | null
}

export interface FtpDownloadResult {
  savedPath: string
  sizeBytes: number
}

export interface FtpDownloadProgress {
  path: string
  receivedBytes: number
  totalBytes: number
}

export interface TauriFtpBridge {
  listDirectory: (path: string) => Promise<FtpEntry[]>
  downloadFile: (path: string) => Promise<FtpDownloadResult>
  subscribeDownloadProgress: (
    onProgress: (progress: FtpDownloadProgress) => void,
  ) => Promise<TauriUnlisten>
}

export function createTauriFtpBridge({
  invoke,
  listen,
}: {
  invoke?: TauriInvoke
  listen?: TauriListen
} = {}): TauriFtpBridge {
  const resolvedInvoke = resolveInvoke(invoke)
  const resolvedListen = resolveListen(listen)

  if (!resolvedInvoke) {
    return {
      listDirectory: async () => {
        throw new Error('Tauri FTP bridge is not available in this runtime yet')
      },
      downloadFile: async () => {
        throw new Error('Tauri FTP bridge is not available in this runtime yet')
      },
      subscribeDownloadProgress: async () => () => {},
    }
  }

  return {
    listDirectory: async (path) => {
      const result = await resolvedInvoke(TAURI_FTP_LIST_DIRECTORY_COMMAND, {
        request: { path },
      })
      return (result ?? []) as FtpEntry[]
    },
    downloadFile: async (path) => {
      const result = await resolvedInvoke(TAURI_FTP_DOWNLOAD_FILE_COMMAND, {
        request: { path },
      })
      return result as FtpDownloadResult
    },
    subscribeDownloadProgress: async (onProgress) => {
      if (!resolvedListen) {
        return () => {}
      }

      const unlisten = await resolvedListen<FtpDownloadProgress>(
        TAURI_FTP_DOWNLOAD_PROGRESS_EVENT,
        (event) => {
          onProgress(event.payload)
        },
      )

      return () => {
        unlisten()
      }
    },
  }
}
