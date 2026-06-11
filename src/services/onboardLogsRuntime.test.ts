import { describe, expect, it } from 'vitest'
import type {
  FtpDownloadProgress,
  FtpEntry,
  TauriFtpBridge,
} from '../bridges/tauriFtpBridge'
import {
  createOnboardLogsRuntime,
  formatDownloadProgress,
  formatLogSize,
  joinFtpPath,
  parentFtpPath,
  ONBOARD_LOG_ROOT,
} from './onboardLogsRuntime'

function createBridgeStub({
  listings = {},
  downloadResult = { savedPath: '/home/user/Downloads/fmt-logs/fms.bin', sizeBytes: 1000 },
  failDownload = false,
}: {
  listings?: Record<string, FtpEntry[]>
  downloadResult?: { savedPath: string; sizeBytes: number }
  failDownload?: boolean
} = {}) {
  const calls: string[] = []
  let progressHandler: ((progress: FtpDownloadProgress) => void) | null = null

  const bridge: TauriFtpBridge = {
    listDirectory: async (path) => {
      calls.push(`list:${path}`)
      const entries = listings[path]
      if (!entries) {
        throw new Error(`FTP list '${path}' failed: end of file/listing`)
      }
      return entries
    },
    downloadFile: async (path) => {
      calls.push(`download:${path}`)
      if (failDownload) {
        throw new Error('FTP open failed: filesystem error')
      }
      return downloadResult
    },
    subscribeDownloadProgress: async (onProgress) => {
      progressHandler = onProgress
      return () => {
        progressHandler = null
      }
    },
  }

  return {
    bridge,
    calls,
    emitProgress: (progress: FtpDownloadProgress) => progressHandler?.(progress),
  }
}

const flushMicrotasks = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

describe('ftp path helpers', () => {
  it('joins and resolves parent paths', () => {
    expect(joinFtpPath('/log', 'session_1')).toBe('/log/session_1')
    expect(joinFtpPath('/log/', 'session_1')).toBe('/log/session_1')
    expect(parentFtpPath('/log/session_1')).toBe('/log')
    expect(parentFtpPath('/log')).toBe('/')
    expect(parentFtpPath('/')).toBe('/')
  })

  it('formats sizes for display', () => {
    expect(formatLogSize(null)).toBe('—')
    expect(formatLogSize(512)).toBe('512 B')
    expect(formatLogSize(2048)).toBe('2.0 KiB')
    expect(formatLogSize(5 * 1024 * 1024)).toBe('5.00 MiB')
  })
})

describe('onboard logs runtime', () => {
  it('lists the log root with directories first', async () => {
    const { bridge } = createBridgeStub({
      listings: {
        [ONBOARD_LOG_ROOT]: [
          { name: 'boot.log', isDirectory: false, sizeBytes: 77 },
          { name: 'session_2', isDirectory: true, sizeBytes: null },
          { name: 'session_1', isDirectory: true, sizeBytes: null },
        ],
      },
    })

    const runtime = createOnboardLogsRuntime({ bridge })
    await runtime.refresh()

    const state = runtime.getState()
    expect(state.status).toBe('ready')
    expect(state.entries.map((entry) => entry.name)).toEqual([
      'session_1',
      'session_2',
      'boot.log',
    ])
    runtime.dispose()
  })

  it('navigates into directories and back up', async () => {
    const { bridge, calls } = createBridgeStub({
      listings: {
        '/log': [{ name: 'session_1', isDirectory: true, sizeBytes: null }],
        '/log/session_1': [{ name: 'fms.bin', isDirectory: false, sizeBytes: 4096 }],
      },
    })

    const runtime = createOnboardLogsRuntime({ bridge })
    await runtime.refresh()
    await runtime.enterDirectory('session_1')

    expect(runtime.getState().path).toBe('/log/session_1')
    expect(runtime.getState().entries[0]?.name).toBe('fms.bin')

    await runtime.navigateUp()
    expect(runtime.getState().path).toBe('/log')
    expect(calls).toEqual(['list:/log', 'list:/log/session_1', 'list:/log'])
    runtime.dispose()
  })

  it('surfaces listing errors', async () => {
    const { bridge } = createBridgeStub({ listings: {} })
    const runtime = createOnboardLogsRuntime({ bridge })

    await runtime.refresh()

    const state = runtime.getState()
    expect(state.status).toBe('error')
    expect(state.error).toContain('failed')
    runtime.dispose()
  })

  it('tracks download progress events for the active transfer', async () => {
    const { bridge, emitProgress } = createBridgeStub({
      listings: {
        '/log': [{ name: 'fms.bin', isDirectory: false, sizeBytes: 1000 }],
      },
    })

    const runtime = createOnboardLogsRuntime({ bridge })
    await flushMicrotasks() // allow progress subscription to resolve
    await runtime.refresh()

    const downloadPromise = runtime.downloadFile('fms.bin')
    emitProgress({ path: '/log/fms.bin', receivedBytes: 478, totalBytes: 1000 })

    expect(runtime.getState().download?.receivedBytes).toBe(478)
    expect(formatDownloadProgress(runtime.getState().download!)).toContain('48%')

    await downloadPromise
    const download = runtime.getState().download
    expect(download?.status).toBe('done')
    expect(download?.savedPath).toContain('fms.bin')
    runtime.dispose()
  })

  it('ignores progress for other paths and stale downloads', async () => {
    const { bridge, emitProgress } = createBridgeStub({
      listings: {
        '/log': [{ name: 'fms.bin', isDirectory: false, sizeBytes: 1000 }],
      },
    })

    const runtime = createOnboardLogsRuntime({ bridge })
    await flushMicrotasks()
    await runtime.refresh()

    const downloadPromise = runtime.downloadFile('fms.bin')
    emitProgress({ path: '/log/other.bin', receivedBytes: 9999, totalBytes: 9999 })

    expect(runtime.getState().download?.receivedBytes).toBe(0)
    await downloadPromise
    runtime.dispose()
  })

  it('reports download failures', async () => {
    const { bridge } = createBridgeStub({
      listings: {
        '/log': [{ name: 'fms.bin', isDirectory: false, sizeBytes: 1000 }],
      },
      failDownload: true,
    })

    const runtime = createOnboardLogsRuntime({ bridge })
    await runtime.refresh()
    await runtime.downloadFile('fms.bin')

    const download = runtime.getState().download
    expect(download?.status).toBe('error')
    expect(download?.error).toContain('filesystem error')
    runtime.dispose()
  })
})
