import { describe, expect, it } from 'vitest'

import { groundStationStore } from '../stores/groundStationStore'
import type { GroundStationState } from '../types/ground-station'
import {
  applyParameterEdit,
  filterParameterGroups,
  isParameterReadOnly,
  resolveParameterDefaultValue,
} from './parameters'

describe('parameter view-models', () => {
  it('filters by fully qualified parameter name, value metadata, default values, and status mode', () => {
    const state = structuredClone(groundStationStore.getSnapshot()) as GroundStationState
    state.parameterGroups[2]!.records[0]!.status = 'pending'

    /* "CONTROL.ROLL_P" is a substring of "CONTROL.ROLL_PITCH_CMD_LIM", so the
     * substring-based filter returns both records — that's expected. */
    const byFullName = filterParameterGroups(state.parameterGroups, 'CONTROL.ROLL_P')
    expect(byFullName.filteredGroups).toHaveLength(1)
    expect(byFullName.filteredGroups[0]?.records.map((record) => record.name)).toEqual([
      'ROLL_P',
      'ROLL_PITCH_CMD_LIM',
    ])

    const byValue = filterParameterGroups(state.parameterGroups, '15.0')
    expect(byValue.filteredGroups.some((group) => group.name === 'FMS')).toBe(true)

    state.parameterGroups[0]!.records[0] = {
      ...state.parameterGroups[0]!.records[0]!,
      value: '4.55',
      /* Use a value that no other mock record carries so the substring filter
       * uniquely identifies CONTROL.ROLL_P. */
      defaultValue: '4.21',
      source: 'GCS session',
      status: 'changed',
    }

    const byDefaultValue = filterParameterGroups(state.parameterGroups, '4.21')
    expect(byDefaultValue.filteredGroups).toHaveLength(1)
    expect(byDefaultValue.filteredGroups[0]?.records.map((record) => record.name)).toEqual(['ROLL_P'])

    const changedOnly = filterParameterGroups(state.parameterGroups, '', 'changed')
    expect(changedOnly.filteredGroups).toHaveLength(1)
    expect(changedOnly.filteredGroups[0]?.records.every((record) => record.status === 'changed')).toBe(true)

    const pendingOnly = filterParameterGroups(state.parameterGroups, '', 'pending')
    expect(pendingOnly.filteredGroups.some((group) => group.name === 'INS')).toBe(true)
    expect(pendingOnly.filteredGroups.flatMap((group) => group.records).every((record) => record.status === 'pending')).toBe(true)
  })

  it('marks an edited parameter as changed and updates highlights', () => {
    const state = structuredClone(groundStationStore.getSnapshot()) as GroundStationState

    const nextState = applyParameterEdit(state, 'CONTROL.ROLL_P', '4.55')

    expect(nextState.parameterGroups[0]?.syncState).toBe('changed')
    expect(nextState.parameterGroups[0]?.records[0]).toMatchObject({
      value: '4.55',
      status: 'changed',
      source: 'GCS session',
    })
    expect(nextState.parameterHighlights[0]).toMatchObject({
      name: 'CONTROL.ROLL_P',
      value: '4.55',
      status: 'changed',
    })
  })

  it('does not change read-only parameters during local edit staging', () => {
    const state = structuredClone(groundStationStore.getSnapshot()) as GroundStationState
    /* Mark CONTROL.HOVER_THRO read-only locally and confirm an edit is dropped. */
    const stateWithReadOnly = {
      ...state,
      parameterGroups: state.parameterGroups.map((group) =>
        group.name !== 'CONTROL'
          ? group
          : {
              ...group,
              records: group.records.map((record) =>
                record.name === 'HOVER_THRO' ? { ...record, readOnly: true } : record,
              ),
            },
      ),
    }

    const nextState = applyParameterEdit(stateWithReadOnly, 'CONTROL.HOVER_THRO', '0.80')

    expect(nextState).toBe(stateWithReadOnly)
  })

  it('resolves default-value and read-only metadata for the parameter table', () => {
    const state = structuredClone(groundStationStore.getSnapshot()) as GroundStationState
    const controlGroup = state.parameterGroups.find((group) => group.name === 'CONTROL')!
    const editableRecord = controlGroup.records.find((record) => record.name === 'ROLL_P')!
    const hoverRecord = controlGroup.records.find((record) => record.name === 'HOVER_THRO')!

    expect(resolveParameterDefaultValue(editableRecord)).toBe('7.00')
    expect(resolveParameterDefaultValue(hoverRecord)).toBe('0.50')
    expect(isParameterReadOnly(editableRecord)).toBe(false)
    expect(isParameterReadOnly(hoverRecord)).toBe(false)
  })

  it('returns the original state when the parameter name is unknown', () => {
    const state = structuredClone(groundStationStore.getSnapshot()) as GroundStationState

    const nextState = applyParameterEdit(state, 'UNKNOWN.PARAM', '1.00')

    expect(nextState).toBe(state)
  })
})
