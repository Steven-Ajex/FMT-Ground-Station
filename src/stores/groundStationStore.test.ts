import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const STORAGE_KEY = 'fmt-ground-station.session-preferences'

function installLocalStorageStub(seed: Record<string, string>) {
  const backing = new Map(Object.entries(seed))
  const localStorage = {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => {
      backing.set(key, value)
    },
    removeItem: (key: string) => {
      backing.delete(key)
    },
  }
  vi.stubGlobal('window', { localStorage })
  return backing
}

describe('groundStationStore session preference hydration', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('hydrates persisted preferences once at construction', async () => {
    installLocalStorageStub({
      [STORAGE_KEY]: JSON.stringify({ themeMode: 'Night Ops' }),
    })

    const { GroundStationStore } = await import('./groundStationStore')
    const store = new GroundStationStore()

    expect(store.getSnapshot().settings.themeMode).toBe('Night Ops')
  })

  it('does not overwrite in-memory setting updates with persisted values (regression: settings freeze)', async () => {
    installLocalStorageStub({
      [STORAGE_KEY]: JSON.stringify({ themeMode: 'Dark Avionics', primaryLink: 'QEMU Simulation' }),
    })

    const { GroundStationStore } = await import('./groundStationStore')
    const store = new GroundStationStore()
    expect(store.getSnapshot().settings.themeMode).toBe('Dark Avionics')

    store.setState((state) => ({
      ...state,
      settings: { ...state.settings, themeMode: 'Light Deck' },
    }))

    expect(store.getSnapshot().settings.themeMode).toBe('Light Deck')
  })

  it('keeps entry-level updates made after startup', async () => {
    installLocalStorageStub({
      [STORAGE_KEY]: JSON.stringify({ primaryLink: 'QEMU Simulation' }),
    })

    const { GroundStationStore } = await import('./groundStationStore')
    const store = new GroundStationStore()

    store.setState((state) => ({
      ...state,
      settings: {
        ...state.settings,
        entries: state.settings.entries.map((entry) =>
          entry.name === 'Primary Link' ? { ...entry, value: 'CUAV WLink WiFi' } : entry,
        ),
      },
    }))

    const entry = store
      .getSnapshot()
      .settings.entries.find((candidate) => candidate.name === 'Primary Link')
    expect(entry?.value).toBe('CUAV WLink WiFi')
  })
})
