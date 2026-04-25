import type { GroundStationState } from '../types/ground-station'
import {
  createTauriParameterBridge,
  type ParameterSetRequest,
  type TauriParameterBridge,
} from '../bridges/tauriParameterBridge'
import { describeInvokeError } from '../bridges/tauriRuntime'

export type ParameterBridge = TauriParameterBridge

function resolveGroupSyncState(
  records: Array<GroundStationState['parameterGroups'][number]['records'][number]>,
) {
  if (records.some((record) => record.status === 'pending')) {
    return 'pending' as const
  }

  if (records.some((record) => record.status === 'changed')) {
    return 'changed' as const
  }

  return 'synced' as const
}

function makeTimeLabel(date: Date) {
  const pad2 = (value: number) => value.toString().padStart(2, '0')
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}

function buildParameterFeedback(
  status: GroundStationState['parameterFeedback']['status'],
  label: string,
  detail: string,
) {
  return {
    status,
    label,
    detail,
    updatedAt: makeTimeLabel(new Date()),
  }
}

function collectChangedParameters(state: GroundStationState): ParameterSetRequest[] {
  return state.parameterGroups.flatMap((group) =>
    group.records
      .filter((record) => record.status === 'changed')
      .map((record) => ({
        name: `${group.name}.${record.name}`,
        value: record.value,
      })),
  )
}

function collectChangedParameterNames(state: GroundStationState): string[] {
  return state.parameterGroups.flatMap((group) =>
    group.records
      .filter((record) => record.status === 'changed')
      .map((record) => `${group.name}.${record.name}`),
  )
}

/* FMT firmware identifies every parameter by a flat 16-byte name on the wire
 * (`param_id` in PARAM_SET / PARAM_VALUE / PARAM_REQUEST_READ). The GCS's
 * internal model prefixes each record with its group ("CONTROL.ROLL_P") for
 * lookup convenience, but that prefix MUST be stripped before the request hits
 * MAVLink — otherwise the firmware won't recognise the name and the GCS waits
 * forever for an ACK that never comes (parameters get stuck in "pending"). */
function bareParameterName(fullName: string): string {
  const dotIndex = fullName.lastIndexOf('.')
  return dotIndex >= 0 ? fullName.slice(dotIndex + 1) : fullName
}

async function requestParameterReadback(bridge: ParameterBridge, names: string[]) {
  for (const name of names) {
    await bridge.requestRead(bareParameterName(name))
  }
}

function splitFullParameterName(name: string) {
  const [group, ...rest] = name.split('.')
  return {
    group,
    record: rest.join('.'),
  }
}

function buildConsoleLog(time: string, text: string) {
  return {
    id: `parameter-log-${Date.now()}`,
    time,
    level: 'info' as const,
    source: 'param',
    text,
  }
}

function markParameterStatuses(
  state: GroundStationState,
  names: string[],
  nextStatus: 'changed' | 'pending',
  nextSource: string,
) {
  const nameSet = new Set(names)

  return {
    parameterGroups: state.parameterGroups.map((group) => {
      const records = group.records.map((record) => {
        const fullName = `${group.name}.${record.name}`
        if (!nameSet.has(fullName)) {
          return record
        }

        return {
          ...record,
          status: nextStatus,
          source: nextSource,
        }
      })

      return {
        ...group,
        syncState: resolveGroupSyncState(records),
        records,
      }
    }),
    parameterHighlights: state.parameterHighlights.map((highlight) =>
      nameSet.has(highlight.name)
        ? {
            ...highlight,
            status: nextStatus,
          }
        : highlight,
    ),
  }
}

export function createParameterRuntime({
  bridge,
  getState,
  setState,
}: {
  bridge?: ParameterBridge
  getState: () => GroundStationState
  setState: (updater: (state: GroundStationState) => GroundStationState) => void
}) {
  const resolvedBridge = bridge ?? createTauriParameterBridge()

  async function restoreNamedDefaults(names: string[], label: string) {
    if (names.length === 0) {
      return
    }

    const now = makeTimeLabel(new Date())
    setState((state) => ({
      ...state,
      ...markParameterStatuses(state, names, 'pending', 'Restore pending'),
      parameterFeedback: buildParameterFeedback(
        'pending',
        label,
        `Restoring ${names.length} parameter default(s) and waiting for telemetry readback.`,
      ),
      console: {
        ...state.console,
        ackState: 'pending',
        logs: [buildConsoleLog(now, `Dispatching ${label.toLowerCase()} for ${names.length} parameter(s).`), ...state.console.logs].slice(0, 8),
      },
    }))

    try {
      for (const name of names) {
        await resolvedBridge.restoreDefault(name)
      }
      await requestParameterReadback(resolvedBridge, names)

      const lastName = names[names.length - 1]!
      setState((state) => ({
        ...state,
        parameterFeedback: buildParameterFeedback(
          'pending',
          label,
          `${label} dispatched for ${names.length} parameter(s). Waiting for telemetry readback.`,
        ),
        console: {
          ...state.console,
          lastCommand: `param restore ${splitFullParameterName(lastName).group} ${splitFullParameterName(lastName).record}`,
          ackState: 'pending',
          logs: [buildConsoleLog(makeTimeLabel(new Date()), `${label} requested for ${names.length} parameter(s).`), ...state.console.logs].slice(0, 8),
        },
      }))
    } catch (error) {
      const detail = describeInvokeError(error, 'parameter restore failed')
      setState((state) => ({
        ...state,
        ...markParameterStatuses(state, names, 'changed', 'GCS session'),
        parameterFeedback: buildParameterFeedback('rejected', label, `${label} failed: ${detail}`),
        console: {
          ...state.console,
          ackState: 'idle',
          logs: [buildConsoleLog(makeTimeLabel(new Date()), `${label} failed: ${detail}`), ...state.console.logs].slice(0, 8),
        },
      }))
    }
  }

  return {
    async applyChanged() {
      const requests = collectChangedParameters(getState())

      if (requests.length === 0) {
        return
      }

      setState((state) => ({
        ...state,
        link: {
          ...state.link,
          ackPending: state.link.ackPending + requests.length,
        },
        console: {
          ...state.console,
          ackState: 'pending',
          logs: [
            {
              id: `parameter-dispatch-${Date.now()}`,
              time: makeTimeLabel(new Date()),
              level: 'info' as const,
              source: 'param',
              text: `Dispatching ${requests.length} parameter write(s).`,
            },
            ...state.console.logs,
          ].slice(0, 8),
        },
        parameterFeedback: buildParameterFeedback(
          'pending',
          'Apply Changed',
          `Waiting for ${requests.length} telemetry confirmation(s).`,
        ),
        parameterGroups: state.parameterGroups.map((group) => {
          const records = group.records.map((record) =>
            record.status === 'changed'
              ? {
                  ...record,
                  status: 'pending' as const,
                  source: 'Write pending',
                }
              : record,
          )

          return {
            ...group,
            syncState: resolveGroupSyncState(records),
            records,
          }
        }),
        parameterHighlights: state.parameterHighlights.map((highlight) =>
          highlight.status === 'changed'
            ? {
                ...highlight,
                status: 'pending' as const,
              }
            : highlight,
        ),
      }))

      try {
        for (const request of requests) {
          const wireName = bareParameterName(request.name)
          await resolvedBridge.send({
            name: wireName,
            value: request.value,
          })
          /* FMT firmware does NOT emit PARAM_VALUE after a successful
           * PARAM_SET (mavgcs.c:277-289 — it just calls mavlink_param_set
           * and returns silently, violating the MAVLink spec). To unblock the
           * GCS's pending → default transition we follow up every write with
           * an explicit PARAM_REQUEST_READ, which DOES generate a
           * PARAM_VALUE reply we can use as the ack. */
          await resolvedBridge.requestRead(wireName)
        }

        const lastRequest = requests[requests.length - 1]!
        setState((state) => ({
          ...state,
          console: {
            ...state.console,
            lastCommand: `param set ${lastRequest.name} ${lastRequest.value}`,
            ackState: 'pending',
            logs: [
              {
                id: `parameter-await-${Date.now()}`,
                time: makeTimeLabel(new Date()),
                level: 'info' as const,
                source: 'param',
                text: `Parameter write dispatched: waiting for ${requests.length} telemetry confirmation(s).`,
              },
              ...state.console.logs,
            ].slice(0, 8),
          },
          parameterFeedback: buildParameterFeedback(
            'pending',
            'Apply Changed',
            `Parameter write dispatched. ${requests.length} confirmation(s) still pending.`,
          ),
          timeline: [
            {
              id: `parameter-await-${Date.now()}`,
              time: makeTimeLabel(new Date()),
              level: 'info' as const,
              text: `Parameter write dispatched: ${requests.length} item(s) pending confirmation`,
            },
            ...state.timeline,
          ].slice(0, 6),
        }))
      } catch (error) {
        const detail = describeInvokeError(error, 'parameter apply failed')

        setState((state) => ({
          ...state,
          link: {
            ...state.link,
            ackPending: Math.max(0, state.link.ackPending - requests.length),
          },
          console: {
            ...state.console,
            ackState: 'idle',
            logs: [
              {
                id: `parameter-fail-${Date.now()}`,
                time: makeTimeLabel(new Date()),
                level: 'warn' as const,
                source: 'param',
                text: `Parameter apply failed: ${detail}`,
              },
              ...state.console.logs,
            ].slice(0, 8),
          },
          parameterFeedback: buildParameterFeedback(
            'rejected',
            'Apply Changed',
            `Parameter apply failed: ${detail}`,
          ),
          timeline: [
            {
              id: `parameter-fail-${Date.now()}`,
              time: makeTimeLabel(new Date()),
              level: 'warn' as const,
              text: `Parameter apply failed: ${requests.length} item(s)`,
            },
            ...state.timeline,
          ].slice(0, 6),
          parameterGroups: state.parameterGroups.map((group) => {
            const records = group.records.map((record) =>
              record.status === 'pending'
                ? {
                    ...record,
                    status: 'changed' as const,
                    source: 'GCS session',
                  }
                : record,
            )

            return {
              ...group,
              syncState: resolveGroupSyncState(records),
              records,
            }
          }),
          parameterHighlights: state.parameterHighlights.map((highlight) =>
            highlight.status === 'pending'
              ? {
                  ...highlight,
                  status: 'changed' as const,
                }
              : highlight,
          ),
        }))
      }
    },
    async refreshChanged() {
      const names = collectChangedParameterNames(getState())

      if (names.length === 0) {
        return
      }

      setState((state) => {
        const next = markParameterStatuses(state, names, 'pending', 'Readback pending')

        return {
          ...state,
          parameterFeedback: buildParameterFeedback(
            'pending',
            'Read Changed',
            `Waiting for ${names.length} parameter readback response(s).`,
          ),
          console: {
            ...state.console,
            ackState: 'pending',
            logs: [
              {
                id: `parameter-read-dispatch-${Date.now()}`,
                time: makeTimeLabel(new Date()),
                level: 'info' as const,
                source: 'param',
                text: `Requesting telemetry readback for ${names.length} changed parameter(s).`,
              },
              ...state.console.logs,
            ].slice(0, 8),
          },
          ...next,
        }
      })

      try {
        await requestParameterReadback(resolvedBridge, names)

        const lastName = names[names.length - 1]!
        setState((state) => ({
          ...state,
          parameterFeedback: buildParameterFeedback(
            'pending',
            'Read Changed',
            `Readback dispatched. ${names.length} item(s) pending telemetry response.`,
          ),
          console: {
            ...state.console,
            lastCommand: `param read ${lastName}`,
            ackState: 'pending',
            logs: [
              {
                id: `parameter-read-await-${Date.now()}`,
                time: makeTimeLabel(new Date()),
                level: 'info' as const,
                source: 'param',
                text: `Parameter readback requested: waiting for ${names.length} telemetry response(s).`,
              },
              ...state.console.logs,
            ].slice(0, 8),
          },
          timeline: [
            {
              id: `parameter-read-await-${Date.now()}`,
              time: makeTimeLabel(new Date()),
              level: 'info' as const,
              text: `Parameter readback requested: ${names.length} item(s) pending`,
            },
            ...state.timeline,
          ].slice(0, 6),
        }))
      } catch (error) {
        const detail = describeInvokeError(error, 'parameter readback failed')

        setState((state) => {
          const next = markParameterStatuses(state, names, 'changed', 'GCS session')

          return {
            ...state,
            parameterFeedback: buildParameterFeedback(
              'rejected',
              'Read Changed',
              `Parameter readback failed: ${detail}`,
            ),
            console: {
              ...state.console,
              ackState: 'idle',
              logs: [
                {
                  id: `parameter-read-fail-${Date.now()}`,
                  time: makeTimeLabel(new Date()),
                  level: 'warn' as const,
                  source: 'param',
                  text: `Parameter readback failed: ${detail}`,
                },
                ...state.console.logs,
              ].slice(0, 8),
            },
            timeline: [
              {
                id: `parameter-read-fail-${Date.now()}`,
                time: makeTimeLabel(new Date()),
                level: 'warn' as const,
                text: `Parameter readback failed: ${names.length} item(s)`,
              },
              ...state.timeline,
            ].slice(0, 6),
            ...next,
          }
        })
      }
    },
    async requestAll() {
      setState((state) => ({
        ...state,
        parameterSyncPercent: 0,
        parameterFeedback: buildParameterFeedback(
          'pending',
          'Sync All',
          'Waiting for vehicle PARAM_VALUE stream.',
        ),
        console: {
          ...state.console,
          ackState: 'pending',
          logs: [
            {
              id: `parameter-list-dispatch-${Date.now()}`,
              time: makeTimeLabel(new Date()),
              level: 'info' as const,
              source: 'param',
              text: 'Requesting full parameter list from vehicle telemetry.',
            },
            ...state.console.logs,
          ].slice(0, 8),
        },
        parameterGroups: state.parameterGroups.map((group) => ({
          ...group,
          syncState: group.syncState === 'changed' ? 'changed' : 'pending',
        })),
      }))

      try {
        await resolvedBridge.requestList()

        setState((state) => ({
          ...state,
          parameterFeedback: buildParameterFeedback(
            'pending',
            'Sync All',
            'Full parameter sync requested. Waiting for PARAM_VALUE stream.',
          ),
          console: {
            ...state.console,
            lastCommand: 'param list',
            ackState: 'pending',
            logs: [
              {
                id: `parameter-list-await-${Date.now()}`,
                time: makeTimeLabel(new Date()),
                level: 'info' as const,
                source: 'param',
                text: 'Full parameter sync requested: waiting for PARAM_VALUE stream.',
              },
              ...state.console.logs,
            ].slice(0, 8),
          },
          timeline: [
            {
              id: `parameter-list-await-${Date.now()}`,
              time: makeTimeLabel(new Date()),
              level: 'info' as const,
              text: 'Full parameter sync requested',
            },
            ...state.timeline,
          ].slice(0, 6),
        }))
      } catch (error) {
        const detail = describeInvokeError(error, 'full parameter sync failed')

        setState((state) => ({
          ...state,
          parameterFeedback: buildParameterFeedback(
            'rejected',
            'Sync All',
            `Full parameter sync failed: ${detail}`,
          ),
          console: {
            ...state.console,
            ackState: 'idle',
            logs: [
              {
                id: `parameter-list-fail-${Date.now()}`,
                time: makeTimeLabel(new Date()),
                level: 'warn' as const,
                source: 'param',
                text: `Full parameter sync failed: ${detail}`,
              },
              ...state.console.logs,
            ].slice(0, 8),
          },
          timeline: [
            {
              id: `parameter-list-fail-${Date.now()}`,
              time: makeTimeLabel(new Date()),
              level: 'warn' as const,
              text: 'Full parameter sync failed',
            },
            ...state.timeline,
          ].slice(0, 6),
          parameterGroups: state.parameterGroups.map((group) => ({
            ...group,
            syncState: resolveGroupSyncState(group.records),
          })),
        }))
      }
    },
    async restoreChangedDefaults() {
      await restoreNamedDefaults(collectChangedParameterNames(getState()), 'Restore Changed Defaults')
    },
    async restoreDefault(name: string) {
      const normalizedName = name.trim()
      if (!normalizedName) {
        return
      }

      const { group, record } = splitFullParameterName(normalizedName)
      const now = makeTimeLabel(new Date())

      setState((state) => ({
        ...state,
        ...markParameterStatuses(state, [normalizedName], 'pending', 'Restore pending'),
        parameterFeedback: buildParameterFeedback(
          'pending',
          'Restore Default',
          `Restoring ${normalizedName} to firmware default and waiting for readback.`,
        ),
        console: {
          ...state.console,
          ackState: 'pending',
          logs: [buildConsoleLog(now, `Dispatching default restore for ${normalizedName}.`), ...state.console.logs].slice(0, 8),
        },
      }))

      try {
        await resolvedBridge.restoreDefault(normalizedName)
        await resolvedBridge.requestRead(normalizedName)

        setState((state) => ({
          ...state,
          parameterFeedback: buildParameterFeedback(
            'pending',
            'Restore Default',
            `Default restore dispatched for ${normalizedName}. Waiting for telemetry readback.`,
          ),
          console: {
            ...state.console,
            lastCommand: `param restore ${group} ${record}`,
            ackState: 'pending',
            logs: [buildConsoleLog(makeTimeLabel(new Date()), `Default restore requested for ${normalizedName}.`), ...state.console.logs].slice(0, 8),
          },
        }))
      } catch (error) {
        const detail = describeInvokeError(error, 'parameter restore failed')
        setState((state) => ({
          ...state,
          ...markParameterStatuses(state, [normalizedName], 'changed', 'GCS session'),
          parameterFeedback: buildParameterFeedback(
            'rejected',
            'Restore Default',
            `Default restore failed for ${normalizedName}: ${detail}`,
          ),
          console: {
            ...state.console,
            ackState: 'idle',
            logs: [buildConsoleLog(makeTimeLabel(new Date()), `Default restore failed for ${normalizedName}: ${detail}`), ...state.console.logs].slice(0, 8),
          },
        }))
      }
    },
    async restoreAllDefaults() {
      setState((state) => ({
        ...state,
        parameterSyncPercent: 0,
        parameterFeedback: buildParameterFeedback(
          'pending',
          'Restore All Defaults',
          'Restoring all parameters to firmware defaults and requesting a fresh parameter list.',
        ),
        console: {
          ...state.console,
          ackState: 'pending',
          logs: [buildConsoleLog(makeTimeLabel(new Date()), 'Dispatching restore-all-defaults request.'), ...state.console.logs].slice(0, 8),
        },
        parameterGroups: state.parameterGroups.map((group) => ({
          ...group,
          syncState: 'pending',
          records: group.records.map((record) => ({
            ...record,
            status: record.status === 'changed' || record.status === 'pending' ? 'pending' : record.status,
            source: record.status === 'changed' || record.status === 'pending' ? 'Restore pending' : record.source,
          })),
        })),
      }))

      try {
        await resolvedBridge.restoreAllDefaults()
        await resolvedBridge.requestList()

        setState((state) => ({
          ...state,
          parameterFeedback: buildParameterFeedback(
            'pending',
            'Restore All Defaults',
            'Restore-all dispatched. Waiting for fresh PARAM_VALUE stream.',
          ),
          console: {
            ...state.console,
            lastCommand: 'param restore -a',
            ackState: 'pending',
            logs: [buildConsoleLog(makeTimeLabel(new Date()), 'Restore-all requested: waiting for full parameter resync.'), ...state.console.logs].slice(0, 8),
          },
        }))
      } catch (error) {
        const detail = describeInvokeError(error, 'restore all defaults failed')
        setState((state) => ({
          ...state,
          parameterFeedback: buildParameterFeedback(
            'rejected',
            'Restore All Defaults',
            `Restore-all failed: ${detail}`,
          ),
          console: {
            ...state.console,
            ackState: 'idle',
            logs: [buildConsoleLog(makeTimeLabel(new Date()), `Restore-all defaults failed: ${detail}`), ...state.console.logs].slice(0, 8),
          },
          parameterGroups: state.parameterGroups.map((group) => ({
            ...group,
            syncState: resolveGroupSyncState(group.records),
            records: group.records.map((record) => ({
              ...record,
              status: record.status === 'pending' ? 'changed' : record.status,
              source: record.status === 'pending' ? 'GCS session' : record.source,
            })),
          })),
        }))
      }
    },
  }
}
