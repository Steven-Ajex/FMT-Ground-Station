import type { GroundStationState, ParameterGroupSection, ParameterRecord } from '../types/ground-station'

export type ParameterFilterMode = 'all' | 'changed' | 'pending'

export function isParameterReadOnly(record: ParameterRecord) {
  return record.readOnly ?? record.status === 'volatile'
}

export function resolveParameterDefaultValue(record: ParameterRecord) {
  if (record.defaultValue) {
    return record.defaultValue
  }

  return record.source === 'Vehicle default' ? record.value : '--'
}

/* Derives the displayed status from `value` vs `defaultValue` rather than
 * trusting the stored `status` field. Records that were misclassified by an
 * earlier code path (e.g. a string-vs-number compare that flagged "0" against
 * "0.00" as different) will self-correct without requiring a fresh PARAM_VALUE
 * round-trip. "pending" and read-only/"volatile" states pass through unchanged. */
export function resolveEffectiveStatus(record: ParameterRecord): ParameterRecord['status'] {
  if (record.readOnly || record.status === 'volatile') {
    return 'volatile'
  }
  if (record.status === 'pending') {
    return 'pending'
  }
  const baseline = record.defaultValue ?? record.value
  const valueNum = Number(record.value)
  const baselineNum = Number(baseline)
  const equal =
    Number.isFinite(valueNum) && Number.isFinite(baselineNum)
      ? Math.abs(valueNum - baselineNum) < 1e-6
      : record.value === baseline
  return equal ? 'default' : 'changed'
}

export function filterParameterGroups(
  groups: ParameterGroupSection[],
  searchTerm: string,
  filterMode: ParameterFilterMode = 'all',
) {
  const normalizedSearch = searchTerm.trim().toLowerCase()

  const filteredGroups = groups
    .map((group) => ({
      ...group,
      records: group.records.filter((record) => {
        /* Use the *effective* status so filter pills stay accurate when the
         * stored status field is stale. */
        const effective = resolveEffectiveStatus(record)
        const matchesFilter =
          filterMode === 'all'
            ? true
            : filterMode === 'changed'
              ? effective === 'changed'
              : effective === 'pending'

        if (!matchesFilter) {
          return false
        }

        if (!normalizedSearch) {
          return true
        }

        const haystack = [
          group.name,
          `${group.name}.${record.name}`,
          group.summary,
          record.name,
          record.notes,
          record.source,
          record.value,
          record.defaultValue ?? '',
          record.range,
        ]
          .join(' ')
          .toLowerCase()

        return haystack.includes(normalizedSearch)
      }),
    }))
    .filter((group) => group.records.length > 0)

  return { normalizedSearch, filteredGroups }
}

export function buildParameterWriteSafetyNotes(state: GroundStationState) {
  return [
    {
      title: 'Target baseline',
      body: '`sieon/s1` is the active reference target for this session.',
    },
    {
      title: 'Pending writes',
      body: `${state.link.ackPending} parameter or command acknowledgements in flight.`,
    },
    {
      title: 'Sync status',
      body:
        state.parameterSyncPercent < 100
          ? `Full sync is still in progress at ${state.parameterSyncPercent}%.`
          : 'Parameter index is fully discovered for the current telemetry stream.',
    },
    {
      title: 'Recommended flow',
      body: 'Review changed rows first, then commit group writes in small batches.',
    },
  ]
}

export function buildParameterHighlightRows(state: GroundStationState) {
  return state.parameterHighlights.map(({ name, value, status }) => ({
    name,
    value,
    status,
  }))
}

export function applyParameterEdit(
  state: GroundStationState,
  parameterName: string,
  value: string,
) {
  let matched = false

  const parameterGroups = state.parameterGroups.map((group) => {
    const records = group.records.map((record) => {
      const fullName = `${group.name}.${record.name}`
      if (fullName !== parameterName || isParameterReadOnly(record)) {
        return record
      }

      matched = true

      const baseline = record.defaultValue ?? record.value
      const valueNum = Number(value)
      const baselineNum = Number(baseline)
      const matchesBaseline =
        Number.isFinite(valueNum) && Number.isFinite(baselineNum)
          ? Math.abs(valueNum - baselineNum) < 1e-6
          : value === baseline

      return {
        ...record,
        value,
        /* If the user typed the value back to the firmware default, drop
         * the row out of the "changed" filter and stop nagging them about
         * pending writes that would no-op. */
        status: matchesBaseline ? ('default' as const) : ('changed' as const),
        source: matchesBaseline ? record.source : 'GCS session',
      }
    })

    return {
      ...group,
      syncState:
        records.some((record) => record.status === 'pending')
          ? ('pending' as const)
          : records.some((record) => record.status === 'changed')
            ? ('changed' as const)
            : ('synced' as const),
      records,
    }
  })

  if (!matched) {
    return state
  }

  const existingHighlight = state.parameterHighlights.some((highlight) => highlight.name === parameterName)

  return {
    ...state,
    parameterFeedback: {
      status: 'idle' as const,
      label: 'Parameter sync idle',
      detail: 'Local parameter edits staged. Apply or refresh to continue.',
      updatedAt: '--:--:--',
    },
    parameterGroups,
    parameterHighlights: existingHighlight
      ? state.parameterHighlights.map((highlight) =>
          highlight.name === parameterName
            ? {
                ...highlight,
                value,
                status: 'changed' as const,
              }
            : highlight,
        )
      : [
          {
            name: parameterName,
            value,
            status: 'changed' as const,
          },
          ...state.parameterHighlights,
        ].slice(0, 8),
  }
}
