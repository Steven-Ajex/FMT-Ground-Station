import { describe, expect, it, vi } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import type { GroundStationState } from '../types/ground-station'
import { createParameterRuntime, type ParameterBridge } from './parameterRuntime'

function createStateHarness() {
  let state = structuredClone(groundStationStore.getSnapshot()) as GroundStationState

  return {
    getState: () => state,
    setState: (updater: (current: GroundStationState) => GroundStationState) => {
      state = updater(state)
    },
  }
}

describe('createParameterRuntime', () => {
  it('sends changed parameters and waits for telemetry confirmation', async () => {
    const bridge: ParameterBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      requestRead: vi.fn().mockResolvedValue(undefined),
      requestList: vi.fn().mockResolvedValue(undefined),
      restoreDefault: vi.fn().mockResolvedValue(undefined),
      restoreAllDefaults: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createParameterRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.applyChanged()

    expect(bridge.send).toHaveBeenCalledTimes(2)
    /* The wire name must be the bare record name — FMT firmware does not
     * understand the "GROUP.RECORD" prefix the GCS uses internally. */
    expect(bridge.send).toHaveBeenNthCalledWith(1, {
      name: 'ROLL_P',
      value: '7.00',
    })
    /* Each PARAM_SET must be followed by a PARAM_REQUEST_READ to force
     * FMT firmware to emit PARAM_VALUE — FMT skips the spec-mandated echo
     * after PARAM_SET. */
    expect(bridge.requestRead).toHaveBeenCalledTimes(2)
    expect(bridge.requestRead).toHaveBeenNthCalledWith(1, 'ROLL_P')
    expect(bridge.requestRead).toHaveBeenNthCalledWith(2, 'PITCH_P')
    expect(harness.getState().console.lastCommand).toBe('param set CONTROL.PITCH_P 7.00')
    expect(harness.getState().console.ackState).toBe('pending')
    expect(harness.getState().link.ackPending).toBe(2)
    expect(harness.getState().parameterGroups[0]?.syncState).toBe('pending')
    expect(harness.getState().parameterGroups[0]?.records[0]?.status).toBe('pending')
    expect(harness.getState().parameterHighlights[0]?.status).toBe('pending')
    expect(harness.getState().parameterFeedback).toMatchObject({
      status: 'pending',
      label: 'Apply Changed',
    })
    expect(harness.getState().timeline[0]?.text).toBe(
      'Parameter write dispatched: 2 item(s) pending confirmation',
    )
  })

  it('records a warning when parameter dispatch fails', async () => {
    const bridge: ParameterBridge = {
      send: vi.fn().mockRejectedValue(new Error('param write unavailable')),
      requestRead: vi.fn().mockResolvedValue(undefined),
      requestList: vi.fn().mockResolvedValue(undefined),
      restoreDefault: vi.fn().mockResolvedValue(undefined),
      restoreAllDefaults: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createParameterRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.applyChanged()

    expect(harness.getState().console.ackState).toBe('idle')
    expect(harness.getState().console.logs[0]?.source).toBe('param')
    expect(harness.getState().parameterFeedback.status).toBe('rejected')
    expect(harness.getState().timeline[0]?.level).toBe('warn')
    expect(harness.getState().timeline[0]?.text).toContain('Parameter apply failed')
  })

  it('requests readback for changed parameters and marks them pending', async () => {
    const bridge: ParameterBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      requestRead: vi.fn().mockResolvedValue(undefined),
      requestList: vi.fn().mockResolvedValue(undefined),
      restoreDefault: vi.fn().mockResolvedValue(undefined),
      restoreAllDefaults: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createParameterRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.refreshChanged()

    expect(bridge.requestRead).toHaveBeenCalledTimes(2)
    /* PARAM_REQUEST_READ must use the bare wire name. */
    expect(bridge.requestRead).toHaveBeenNthCalledWith(1, 'ROLL_P')
    expect(harness.getState().console.lastCommand).toBe('param read CONTROL.PITCH_P')
    expect(harness.getState().parameterFeedback).toMatchObject({
      status: 'pending',
      label: 'Read Changed',
    })
    expect(harness.getState().parameterGroups[0]?.records[0]?.status).toBe('pending')
    expect(harness.getState().parameterHighlights[0]?.status).toBe('pending')
  })

  it('requests a full parameter list sync', async () => {
    const bridge: ParameterBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      requestRead: vi.fn().mockResolvedValue(undefined),
      requestList: vi.fn().mockResolvedValue(undefined),
      restoreDefault: vi.fn().mockResolvedValue(undefined),
      restoreAllDefaults: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createParameterRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.requestAll()

    expect(bridge.requestList).toHaveBeenCalledOnce()
    expect(harness.getState().console.lastCommand).toBe('param list')
    expect(harness.getState().parameterFeedback).toMatchObject({
      status: 'pending',
      label: 'Sync All',
    })
    expect(harness.getState().parameterSyncPercent).toBe(0)
    expect(harness.getState().parameterGroups[1]?.syncState).toBe('pending')
    expect(harness.getState().timeline[0]?.text).toBe('Full parameter sync requested')
  })

  it('restores one parameter to its default value and schedules telemetry readback', async () => {
    const bridge: ParameterBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      requestRead: vi.fn().mockResolvedValue(undefined),
      requestList: vi.fn().mockResolvedValue(undefined),
      restoreDefault: vi.fn().mockResolvedValue(undefined),
      restoreAllDefaults: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createParameterRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.restoreDefault('CONTROL.ROLL_P')

    expect(bridge.restoreDefault).toHaveBeenCalledWith('CONTROL.ROLL_P')
    expect(bridge.requestRead).toHaveBeenCalledWith('CONTROL.ROLL_P')
    expect(harness.getState().parameterGroups[0]?.records[0]?.status).toBe('pending')
    expect(harness.getState().console.lastCommand).toBe('param restore CONTROL ROLL_P')
    expect(harness.getState().parameterFeedback).toMatchObject({
      status: 'pending',
      label: 'Restore Default',
    })
  })

  it('restores all parameters to their defaults and refreshes the full list', async () => {
    const bridge: ParameterBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      requestRead: vi.fn().mockResolvedValue(undefined),
      requestList: vi.fn().mockResolvedValue(undefined),
      restoreDefault: vi.fn().mockResolvedValue(undefined),
      restoreAllDefaults: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createParameterRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.restoreAllDefaults()

    expect(bridge.restoreAllDefaults).toHaveBeenCalledOnce()
    expect(bridge.requestList).toHaveBeenCalledOnce()
    expect(harness.getState().console.lastCommand).toBe('param restore -a')
    expect(harness.getState().parameterFeedback).toMatchObject({
      status: 'pending',
      label: 'Restore All Defaults',
    })
  })

  it('restores only changed parameters in a batch', async () => {
    const bridge: ParameterBridge = {
      send: vi.fn().mockResolvedValue(undefined),
      requestRead: vi.fn().mockResolvedValue(undefined),
      requestList: vi.fn().mockResolvedValue(undefined),
      restoreDefault: vi.fn().mockResolvedValue(undefined),
      restoreAllDefaults: vi.fn().mockResolvedValue(undefined),
    }
    const harness = createStateHarness()
    const runtime = createParameterRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.setState,
    })

    await runtime.restoreChangedDefaults()

    expect(bridge.restoreDefault).toHaveBeenCalledTimes(2)
    expect(bridge.restoreDefault).toHaveBeenNthCalledWith(1, 'CONTROL.ROLL_P')
    expect(bridge.restoreDefault).toHaveBeenNthCalledWith(2, 'CONTROL.PITCH_P')
    expect(bridge.requestRead).toHaveBeenCalledTimes(2)
    expect(harness.getState().parameterFeedback).toMatchObject({
      status: 'pending',
      label: 'Restore Changed Defaults',
    })
  })
})
