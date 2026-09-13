import { describe, expect, it, vi } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import type { GroundStationState } from '../types/ground-station'
import { UPLOAD_ACK_GRACE_MS, createMissionRuntime, type MissionBridge } from './missionRuntime'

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
      lastCommand: 'status',
    },
  }

  return {
    getState: () => state,
    setState: (updater: (current: GroundStationState) => GroundStationState) => {
      state = updater(state)
    },
  }
}

describe('createMissionRuntime', () => {
  it('uploads a local mission and confirms it after mission ack', async () => {
    const bridge: MissionBridge = {
      requestList: vi.fn().mockResolvedValue(undefined),
      sendCount: vi.fn().mockResolvedValue(undefined),
      requestItem: vi.fn().mockResolvedValue(undefined),
      sendItem: vi.fn().mockResolvedValue(undefined),
      sendAck: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createMissionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.upload()

    expect(bridge.sendCount).toHaveBeenCalledWith({
      count: harness.getState().mission.waypoints.length,
    })
    expect(harness.getState().mission.syncState).toBe('pending')
    expect(harness.getState().missionTransfer).toMatchObject({
      active: true,
      direction: 'upload',
      completed: 0,
      total: harness.getState().mission.waypoints.length,
    })
    expect(harness.getState().link.ackPending).toBe(1)
    expect(harness.getState().console.lastCommand).toBe('mission upload')
    expect(harness.getState().missionFeedback).toMatchObject({
      status: 'pending',
      label: 'Upload Mission',
    })

    await runtime.handleTelemetryEvent({
      type: 'missionRequestInt',
      sequence: 0,
    })

    expect(bridge.sendItem).toHaveBeenCalledWith(
      expect.objectContaining({
        sequence: 0,
        type: 'TAKEOFF',
        current: true,
      }),
    )
    expect(harness.getState().missionTransfer).toMatchObject({
      active: true,
      direction: 'upload',
      completed: 1,
    })

    for (let sequence = 1; sequence < harness.getState().mission.waypoints.length; sequence++) await runtime.handleTelemetryEvent({ type: 'missionRequestInt', sequence })

    await runtime.handleTelemetryEvent({
      type: 'missionAck',
      result: 0,
    })

    expect(harness.getState().mission.syncState).toBe('synced')
    expect(harness.getState().mission.planName).toBe(
      `Local mission · ${harness.getState().mission.waypoints.length} item(s)`,
    )
    expect(harness.getState().link.ackPending).toBe(0)
    expect(harness.getState().console.ackState).toBe('ok')
    expect(harness.getState().missionSyncLabel).toBe('Mission upload acknowledged by vehicle')
    expect(harness.getState().missionTransfer.active).toBe(false)
    expect(harness.getState().missionFeedback.status).toBe('accepted')
  })

  it('keeps upload accepted when mission ack arrives before the final sendItem continuation settles', async () => {
    const finalSequence = groundStationStore.getSnapshot().mission.waypoints.length - 1
    let resolveFinalSend: (() => void) | undefined

    const bridge: MissionBridge = {
      requestList: vi.fn().mockResolvedValue(undefined),
      sendCount: vi.fn().mockResolvedValue(undefined),
      requestItem: vi.fn().mockResolvedValue(undefined),
      sendItem: vi.fn().mockImplementation(({ sequence }: { sequence: number }) => {
        if (sequence !== finalSequence) {
          return Promise.resolve(undefined)
        }

        return new Promise<void>((resolve) => {
          resolveFinalSend = resolve
        })
      }),
      sendAck: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createMissionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.upload()

    for (let sequence = 0; sequence < finalSequence; sequence++) await runtime.handleTelemetryEvent({ type: 'missionRequestInt', sequence })
    const finalItemRequest = runtime.handleTelemetryEvent({
      type: 'missionRequestInt',
      sequence: finalSequence,
    })

    await runtime.handleTelemetryEvent({
      type: 'missionAck',
      result: 0,
    })

    resolveFinalSend?.()
    await finalItemRequest

    expect(harness.getState().missionTransfer.active).toBe(false)
    expect(harness.getState().mission.syncState).toBe('synced')
    expect(harness.getState().missionFeedback.status).toBe('accepted')
    expect(harness.getState().missionFeedback.detail).toBe('Vehicle acknowledged mission upload.')
  })

  it('requires vehicle acknowledgement and reports a missing ACK as failure', async () => {
    vi.useFakeTimers()

    try {
      const bridge: MissionBridge = {
        requestList: vi.fn().mockResolvedValue(undefined),
        sendCount: vi.fn().mockResolvedValue(undefined),
        requestItem: vi.fn().mockResolvedValue(undefined),
        sendItem: vi.fn().mockResolvedValue(undefined),
        sendAck: vi.fn().mockResolvedValue(undefined),
      }
      const harness = createStateHarness()
      const runtime = createMissionRuntime({
        bridge,
        getState: harness.getState,
        setState: harness.setState,
      })
      const finalSequence = harness.getState().mission.waypoints.length - 1

      await runtime.upload()

      await runtime.handleTelemetryEvent({
        type: 'missionRequestInt',
        sequence: finalSequence,
      })

      expect(harness.getState().missionTransfer.active).toBe(true)
      expect(harness.getState().mission.syncState).toBe('pending')
      expect(harness.getState().missionFeedback.status).toBe('pending')
      expect(harness.getState().missionFeedback.detail).toBe(
        'All mission items sent. Waiting for vehicle acknowledgement.',
      )

      await vi.advanceTimersByTimeAsync(UPLOAD_ACK_GRACE_MS - 200)

      await runtime.handleTelemetryEvent({
        type: 'missionRequestInt',
        sequence: finalSequence,
      })

      await vi.advanceTimersByTimeAsync(250)
      expect(harness.getState().missionTransfer.active).toBe(true)
      await vi.advanceTimersByTimeAsync(UPLOAD_ACK_GRACE_MS)

      expect(harness.getState().missionTransfer.active).toBe(false)
      expect(harness.getState().mission.syncState).toBe('dirty')
      expect(harness.getState().missionFeedback.status).toBe('rejected')
      expect(harness.getState().missionFeedback.detail).toContain('Vehicle did not emit MISSION_ACK')
    } finally {
      vi.useRealTimers()
    }
  })

  it('downloads mission items and replaces local mission state after acking completion', async () => {
    const bridge: MissionBridge = {
      requestList: vi.fn().mockResolvedValue(undefined),
      sendCount: vi.fn().mockResolvedValue(undefined),
      requestItem: vi.fn().mockResolvedValue(undefined),
      sendItem: vi.fn().mockResolvedValue(undefined),
      sendAck: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createMissionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.download()

    expect(bridge.requestList).toHaveBeenCalledOnce()
    expect(harness.getState().mission.syncState).toBe('pending')
    expect(harness.getState().console.lastCommand).toBe('mission download')
    expect(harness.getState().missionTransfer).toMatchObject({
      active: true,
      direction: 'download',
      completed: 0,
      total: 0,
    })
    expect(harness.getState().missionFeedback).toMatchObject({
      status: 'pending',
      label: 'Download Mission',
    })

    await runtime.handleTelemetryEvent({
      type: 'missionCount',
      count: 2,
    })

    expect(bridge.requestItem).toHaveBeenNthCalledWith(1, { sequence: 0 })
    expect(harness.getState().missionTransfer).toMatchObject({
      active: true,
      direction: 'download',
      completed: 0,
      total: 2,
    })

    await runtime.handleTelemetryEvent({
      type: 'missionItemInt',
      sequence: 0,
      command: 22,
      frame: 6,
      current: true,
      autocontinue: true,
      lat: 31.2302,
      lon: 121.47341,
      alt: 35,
      param1: 0,
      param2: 5,
      param3: 0,
      param4: 0,
    })

    expect(bridge.requestItem).toHaveBeenNthCalledWith(2, { sequence: 1 })
    expect(harness.getState().missionTransfer).toMatchObject({
      active: true,
      direction: 'download',
      completed: 1,
      total: 2,
    })

    await runtime.handleTelemetryEvent({
      type: 'missionItemInt',
      sequence: 1,
      command: 21,
      frame: 6,
      current: false,
      autocontinue: true,
      lat: 31.23025,
      lon: 121.4735,
      alt: 0,
      param1: 0,
      param2: 6,
      param3: 0,
      param4: 0,
    })

    expect(bridge.sendAck).toHaveBeenCalledWith({ result: 0 })
    expect(harness.getState().mission.waypoints).toHaveLength(2)
    expect(harness.getState().mission.waypoints[0]).toMatchObject({
      type: 'TAKEOFF',
      status: 'active',
    })
    expect(harness.getState().mission.waypoints[1]).toMatchObject({
      type: 'LAND',
      status: 'queued',
    })
    expect(harness.getState().mission.currentWaypointId).toBe('wp-1')
    expect(harness.getState().mission.planName).toBe('Vehicle mission · 2 item(s)')
    expect(harness.getState().waypointCount).toBe(2)
    expect(harness.getState().link.ackPending).toBe(0)
    expect(harness.getState().mission.syncState).toBe('synced')
    expect(harness.getState().missionTransfer.active).toBe(false)
    expect(harness.getState().missionDiff.status).toBe('changed')
    expect(harness.getState().missionFeedback.status).toBe('accepted')
    expect(harness.getState().missionDiff.summary).toContain('differs')
    expect(harness.getState().missionDiff.items.length).toBeGreaterThan(0)
    expect(harness.getState().missionDiff.rows.length).toBeGreaterThan(0)
  })

  it('returns ack state to idle when mission upload fails to start', async () => {
    const bridge: MissionBridge = {
      requestList: vi.fn().mockResolvedValue(undefined),
      sendCount: vi.fn().mockRejectedValue(new Error('mission unavailable')),
      requestItem: vi.fn().mockResolvedValue(undefined),
      sendItem: vi.fn().mockResolvedValue(undefined),
      sendAck: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createMissionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.upload()

    expect(harness.getState().mission.syncState).toBe('dirty')
    expect(harness.getState().console.ackState).toBe('idle')
    expect(harness.getState().link.ackPending).toBe(0)
    expect(harness.getState().missionFeedback.status).toBe('rejected')
    expect(harness.getState().timeline[0]?.text).toContain('Mission upload failed to start')
  })

  it('stores structured mission validation results for upload checks', async () => {
    const bridge: MissionBridge = {
      requestList: vi.fn().mockResolvedValue(undefined),
      sendCount: vi.fn().mockResolvedValue(undefined),
      requestItem: vi.fn().mockResolvedValue(undefined),
      sendItem: vi.fn().mockResolvedValue(undefined),
      sendAck: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createMissionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.validate()

    expect(harness.getState().missionValidation.status).toBe('valid')
    expect(harness.getState().missionValidation.summary).toContain('passed')
    expect(harness.getState().missionValidation.items.length).toBeGreaterThan(0)
    expect(harness.getState().missionValidation.checkedAt).not.toBe('--:--:--')
    expect(harness.getState().missionFeedback).toMatchObject({
      status: 'accepted',
      label: 'Validate Mission',
    })
  })

  it('restores the local mission draft after a download diff is detected', async () => {
    const bridge: MissionBridge = {
      requestList: vi.fn().mockResolvedValue(undefined),
      sendCount: vi.fn().mockResolvedValue(undefined),
      requestItem: vi.fn().mockResolvedValue(undefined),
      sendItem: vi.fn().mockResolvedValue(undefined),
      sendAck: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const baselineMission = structuredClone(harness.getState().mission)
    const runtime = createMissionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.download()
    await runtime.handleTelemetryEvent({
      type: 'missionCount',
      count: 1,
    })
    await runtime.handleTelemetryEvent({
      type: 'missionItemInt',
      sequence: 0,
      command: 21,
      frame: 6,
      current: true,
      autocontinue: true,
      lat: 31.23025,
      lon: 121.4735,
      alt: 0,
      param1: 0,
      param2: 6,
      param3: 0,
      param4: 0,
    })

    expect(harness.getState().missionDiff.canRestore).toBe(true)

    runtime.restoreLocalDraft()

    expect(harness.getState().mission.planName).toBe(baselineMission.planName)
    expect(harness.getState().mission.waypoints).toEqual(baselineMission.waypoints)
    expect(harness.getState().mission.syncState).toBe('dirty')
    expect(harness.getState().missionDiff.status).toBe('idle')
    expect(harness.getState().missionSyncLabel).toContain('restored locally')
  })

  it('accepts the downloaded mission diff and clears restore availability', async () => {
    const bridge: MissionBridge = {
      requestList: vi.fn().mockResolvedValue(undefined),
      sendCount: vi.fn().mockResolvedValue(undefined),
      requestItem: vi.fn().mockResolvedValue(undefined),
      sendItem: vi.fn().mockResolvedValue(undefined),
      sendAck: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createMissionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.download()
    await runtime.handleTelemetryEvent({
      type: 'missionCount',
      count: 1,
    })
    await runtime.handleTelemetryEvent({
      type: 'missionItemInt',
      sequence: 0,
      command: 21,
      frame: 6,
      current: true,
      autocontinue: true,
      lat: 31.23025,
      lon: 121.4735,
      alt: 0,
      param1: 0,
      param2: 6,
      param3: 0,
      param4: 0,
    })

    runtime.keepDownloadedMission()

    expect(harness.getState().mission.syncState).toBe('synced')
    expect(harness.getState().missionDiff.status).toBe('same')
    expect(harness.getState().missionDiff.canRestore).toBe(false)
    expect(harness.getState().missionDiff.summary).toContain('accepted')
  })

  it('applies a local diff row back into the current mission staging', async () => {
    const bridge: MissionBridge = {
      requestList: vi.fn().mockResolvedValue(undefined),
      sendCount: vi.fn().mockResolvedValue(undefined),
      requestItem: vi.fn().mockResolvedValue(undefined),
      sendItem: vi.fn().mockResolvedValue(undefined),
      sendAck: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const baselineMission = structuredClone(harness.getState().mission)
    const runtime = createMissionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.download()
    await runtime.handleTelemetryEvent({ type: 'missionCount', count: 1 })
    await runtime.handleTelemetryEvent({
      type: 'missionItemInt',
      sequence: 0,
      command: 21,
      frame: 6,
      current: true,
      autocontinue: true,
      lat: 31.23025,
      lon: 121.4735,
      alt: 0,
      param1: 0,
      param2: 6,
      param3: 0,
      param4: 0,
    })

    runtime.useLocalMissionDiffRow(1)

    expect(harness.getState().mission.waypoints[0]).toMatchObject({
      type: baselineMission.waypoints[0].type,
      alt: baselineMission.waypoints[0].alt,
      action: baselineMission.waypoints[0].action,
    })
    expect(harness.getState().mission.syncState).toBe('dirty')
    expect(harness.getState().missionSyncLabel).toContain('row 1')
  })

  it('keeps a vehicle diff row and removes it from the remaining diff table', async () => {
    const bridge: MissionBridge = {
      requestList: vi.fn().mockResolvedValue(undefined),
      sendCount: vi.fn().mockResolvedValue(undefined),
      requestItem: vi.fn().mockResolvedValue(undefined),
      sendItem: vi.fn().mockResolvedValue(undefined),
      sendAck: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createMissionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.download()
    await runtime.handleTelemetryEvent({ type: 'missionCount', count: 1 })
    await runtime.handleTelemetryEvent({
      type: 'missionItemInt',
      sequence: 0,
      command: 21,
      frame: 6,
      current: true,
      autocontinue: true,
      lat: 31.23025,
      lon: 121.4735,
      alt: 0,
      param1: 0,
      param2: 6,
      param3: 0,
      param4: 0,
    })

    runtime.keepVehicleMissionDiffRow(1)

    expect(harness.getState().missionDiff.rows.some((row) => row.index === 1 && row.status !== 'same')).toBe(false)
    expect(harness.getState().missionSyncLabel).toContain('row 1')
  })

  it('applies a local diff field back into the current mission staging', async () => {
    const bridge: MissionBridge = {
      requestList: vi.fn().mockResolvedValue(undefined),
      sendCount: vi.fn().mockResolvedValue(undefined),
      requestItem: vi.fn().mockResolvedValue(undefined),
      sendItem: vi.fn().mockResolvedValue(undefined),
      sendAck: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const baselineAltitude = harness.getState().mission.waypoints[0]?.alt
    const runtime = createMissionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.download()
    await runtime.handleTelemetryEvent({ type: 'missionCount', count: 1 })
    await runtime.handleTelemetryEvent({
      type: 'missionItemInt',
      sequence: 0,
      command: 21,
      frame: 6,
      current: true,
      autocontinue: true,
      lat: 31.23025,
      lon: 121.4735,
      alt: 0,
      param1: 0,
      param2: 6,
      param3: 0,
      param4: 0,
    })

    runtime.useLocalMissionDiffField(1, 'alt')

    expect(harness.getState().mission.waypoints[0]?.alt).toBe(baselineAltitude)
    expect(harness.getState().missionSyncLabel).toContain('alt')
  })

  it('keeps a vehicle diff field and removes that field from the diff row', async () => {
    const bridge: MissionBridge = {
      requestList: vi.fn().mockResolvedValue(undefined),
      sendCount: vi.fn().mockResolvedValue(undefined),
      requestItem: vi.fn().mockResolvedValue(undefined),
      sendItem: vi.fn().mockResolvedValue(undefined),
      sendAck: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createMissionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.download()
    await runtime.handleTelemetryEvent({ type: 'missionCount', count: 1 })
    await runtime.handleTelemetryEvent({
      type: 'missionItemInt',
      sequence: 0,
      command: 21,
      frame: 6,
      current: true,
      autocontinue: true,
      lat: 31.23025,
      lon: 121.4735,
      alt: 0,
      param1: 0,
      param2: 6,
      param3: 0,
      param4: 0,
    })

    runtime.keepVehicleMissionDiffField(1, 'alt')

    const row = harness.getState().missionDiff.rows.find((entry) => entry.index === 1)
    expect(row?.fieldDiffs.some((field) => field.key === 'alt')).toBe(false)
    expect(harness.getState().missionSyncLabel).toContain('alt')
  })
})

describe('mission transfer isolation', () => {
  const make = () => {
    const harness = createStateHarness()
    const sent: { sequence: number; alt: number }[] = []
    const bridge: MissionBridge = { requestList: async () => {}, sendCount: async () => {}, requestItem: async () => {}, sendItem: async item => { sent.push(item) }, sendAck: async () => {} }
    return { harness, sent, runtime: createMissionRuntime({ bridge, getState: harness.getState, setState: harness.setState }) }
  }
  it('keeps edits made during upload dirty after snapshot acknowledgement', async () => {
    const { harness, runtime, sent } = make()
    const original = harness.getState().mission.waypoints[0].alt
    await runtime.upload()
    harness.setState(s => ({ ...s, mission: { ...s.mission, waypoints: s.mission.waypoints.map((p, i) => i ? p : { ...p, alt: original + 20 }) } }))
    for (let sequence = 0; sequence < harness.getState().mission.waypoints.length; sequence++) await runtime.handleTelemetryEvent({ type: 'missionRequestInt', sequence })
    await runtime.handleTelemetryEvent({ type: 'missionAck', result: 0 })
    expect(sent[0].alt).toBe(original)
    expect(harness.getState().mission.waypoints[0].alt).toBe(original + 20)
    expect(harness.getState().mission.syncState).toBe('dirty')
  })
  it('times out a stalled upload before the final item without accepting a late ACK', async () => {
    vi.useFakeTimers()
    try {
      const { harness, runtime } = make()
      await runtime.upload()
      await vi.advanceTimersByTimeAsync(31000)
      expect(harness.getState().missionTransfer.active).toBe(false)
      expect(harness.getState().link.ackPending).toBe(0)
      await runtime.handleTelemetryEvent({ type: 'missionAck', result: 0 })
      expect(harness.getState().mission.syncState).toBe('dirty')
    } finally { vi.useRealTimers() }
  })
})

it('ignores an early success ACK before the vehicle requests the upload items', async () => {
  const harness = createStateHarness()
  const runtime = createMissionRuntime({ getState: harness.getState, setState: harness.setState, bridge: { sendCount: async () => {}, requestList: async () => {}, requestItem: async () => {}, sendItem: async () => {}, sendAck: async () => {} } })
  await runtime.upload()
  await runtime.handleTelemetryEvent({ type: 'missionAck', result: 0 })
  expect(harness.getState().missionTransfer.active).toBe(true)
  expect(harness.getState().mission.syncState).toBe('pending')
  runtime.cancelTransfer()
})

it('cancels an in-flight upload without letting its late continuation restore progress', async () => {
  const harness = createStateHarness()
  let finish!: () => void
  const runtime = createMissionRuntime({ getState: harness.getState, setState: harness.setState, bridge: { sendCount: async () => {}, requestList: async () => {}, requestItem: async () => {}, sendItem: () => new Promise<void>(resolve => { finish = resolve }), sendAck: async () => {} } })
  await runtime.upload()
  const pending = runtime.handleTelemetryEvent({ type: 'missionRequestInt', sequence: 0 })
  runtime.cancelTransfer()
  finish(); await pending
  await runtime.handleTelemetryEvent({ type: 'missionAck', result: 0 })
  expect(harness.getState().missionTransfer.active).toBe(false)
  expect(harness.getState().mission.syncState).toBe('dirty')
  expect(harness.getState().link.ackPending).toBe(0)
})
