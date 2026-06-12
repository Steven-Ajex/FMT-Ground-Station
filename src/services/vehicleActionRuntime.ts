import type { GroundStationState } from '../types/ground-station'
import {
  createTauriVehicleActionBridge,
  type TauriVehicleActionBridge,
  type VehicleActionRequest,
} from '../bridges/tauriVehicleActionBridge'
import { debugRuntimeLog } from '../bridges/tauriRuntime'
import { buildVtolTransitionGate } from '../view-models/vtolTransition'

export type QuickActionId =
  | 'link'
  | 'arm-toggle'
  | 'takeoff'
  | 'land'
  | 'hold'
  | 'return'
  | 'vtol-transition'
  | 'vtol-retransition'
  | 'mode-manual'
  | 'mode-stabilize'
  | 'mode-altitude'
  | 'mode-position'
  | 'mode-mission'
  | 'mode-offboard'
export type VehicleActionBridge = TauriVehicleActionBridge

/* MAV_CMD ids expected back in COMMAND_ACK for quick actions.
 *
 * Note: FMT-Firmware implements Hold via MAV_CMD_DO_REPOSITION (192), which
 * its mavgcs.c maps to FMS_Cmd_Pause. This is intentionally NOT
 * MAV_CMD_DO_PAUSE_CONTINUE (193) — the firmware does not handle that one. */
const MAV_CMD_NAV_LAND = 21
const MAV_CMD_NAV_TAKEOFF = 22
const MAV_CMD_DO_REPOSITION = 192
const MAV_CMD_COMPONENT_ARM_DISARM = 400
const MAV_CMD_DO_VTOL_TRANSITION = 3000

type ActionConfirmation = {
  ackCommandId: number | null
  expectedMode: string | null
  expectedArmState: string | null
  expectedVtolState: string | null
  acceptOnAck: boolean
}

function resolveActionTimeoutMs(actionId: Exclude<QuickActionId, 'link'>) {
  switch (actionId) {
    case 'arm-toggle':
      return 12000
    case 'takeoff':
    case 'land':
    case 'hold':
    case 'return':
    case 'vtol-transition':
    case 'vtol-retransition':
      return 8000
    default:
      return 4000
  }
}

function shouldGracefullyAcceptDelayedConfirmation(actionId: Exclude<QuickActionId, 'link'>) {
  return actionId === 'arm-toggle'
}

let activeVehicleActionRuntime: ReturnType<typeof createVehicleActionRuntime> | undefined

function makeTimeLabel(date: Date) {
  const pad2 = (value: number) => value.toString().padStart(2, '0')
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}

function resolveActionRequest(
  actionId: Exclude<QuickActionId, 'link'>,
  state: GroundStationState,
): VehicleActionRequest {
  switch (actionId) {
    case 'arm-toggle':
      return state.vehicle.armState === 'ARMED'
        ? { action: 'disarm', label: 'Disarm' }
        : { action: 'arm', label: 'Arm' }
    case 'hold':
      return { action: 'hold', label: 'Hold' }
    case 'takeoff':
      return { action: 'takeoff', label: 'Takeoff' }
    case 'land':
      return { action: 'land', label: 'Land' }
    case 'return':
      return { action: 'return', label: 'Return' }
    case 'vtol-transition':
      return { action: 'vtol-transition', label: 'Transition to Fixwing' }
    case 'vtol-retransition':
      return { action: 'vtol-retransition', label: 'Retransition to Multicopter' }
    case 'mode-manual':
      return { action: 'mode-manual', label: 'Manual' }
    case 'mode-stabilize':
      return { action: 'mode-stabilize', label: 'Stabilize' }
    case 'mode-altitude':
      return { action: 'mode-altitude', label: 'Altitude' }
    case 'mode-position':
      return { action: 'mode-position', label: 'Position' }
    case 'mode-mission':
      return { action: 'mode-mission', label: 'Mission' }
    case 'mode-offboard':
      return { action: 'mode-offboard', label: 'Offboard' }
  }
}

function describeCommandResult(result: number) {
  switch (result) {
    case 0:
      return 'accepted'
    case 1:
      return 'temporarily rejected'
    case 2:
      return 'denied'
    case 4:
      return 'failed'
    default:
      return `result ${result}`
  }
}

function resolveActionConfirmation(actionId: Exclude<QuickActionId, 'link'>): ActionConfirmation {
  switch (actionId) {
    case 'arm-toggle':
      return {
        ackCommandId: MAV_CMD_COMPONENT_ARM_DISARM,
        expectedMode: null,
        expectedArmState: null,
        expectedVtolState: null,
        acceptOnAck: true,
      }
    case 'takeoff':
      return {
        ackCommandId: MAV_CMD_NAV_TAKEOFF,
        expectedMode: 'TAKEOFF',
        expectedArmState: null,
        expectedVtolState: null,
        acceptOnAck: true,
      }
    case 'land':
      return {
        ackCommandId: MAV_CMD_NAV_LAND,
        expectedMode: 'LAND',
        expectedArmState: null,
        expectedVtolState: null,
        acceptOnAck: true,
      }
    case 'hold':
      return {
        ackCommandId: MAV_CMD_DO_REPOSITION,
        expectedMode: 'LOITER',
        expectedArmState: null,
        expectedVtolState: null,
        acceptOnAck: true,
      }
    case 'return':
      return {
        ackCommandId: null,
        expectedMode: 'RTL',
        expectedArmState: null,
        expectedVtolState: null,
        acceptOnAck: true,
      }
    case 'vtol-transition':
      return {
        ackCommandId: MAV_CMD_DO_VTOL_TRANSITION,
        expectedMode: null,
        expectedArmState: null,
        expectedVtolState: 'Fixwing',
        acceptOnAck: false,
      }
    case 'vtol-retransition':
      return {
        ackCommandId: MAV_CMD_DO_VTOL_TRANSITION,
        expectedMode: null,
        expectedArmState: null,
        expectedVtolState: 'Multicopter',
        acceptOnAck: false,
      }
    case 'mode-manual':
      return {
        ackCommandId: null,
        expectedMode: 'MANUAL',
        expectedArmState: null,
        expectedVtolState: null,
        acceptOnAck: true,
      }
    case 'mode-stabilize':
      return {
        ackCommandId: null,
        expectedMode: 'STABILIZE',
        expectedArmState: null,
        expectedVtolState: null,
        acceptOnAck: true,
      }
    case 'mode-altitude':
      return {
        ackCommandId: null,
        expectedMode: 'ALTITUDE',
        expectedArmState: null,
        expectedVtolState: null,
        acceptOnAck: true,
      }
    case 'mode-position':
      return {
        ackCommandId: null,
        expectedMode: 'POSITION',
        expectedArmState: null,
        expectedVtolState: null,
        acceptOnAck: true,
      }
    case 'mode-mission':
      return {
        ackCommandId: null,
        expectedMode: 'MISSION',
        expectedArmState: null,
        expectedVtolState: null,
        acceptOnAck: true,
      }
    case 'mode-offboard':
      return {
        ackCommandId: null,
        expectedMode: 'OFFBOARD',
        expectedArmState: null,
        expectedVtolState: null,
        acceptOnAck: true,
      }
    default:
      /* guided reposition and any future ack-confirmed action accept on ACK */
      return {
        ackCommandId: null,
        expectedMode: null,
        expectedArmState: null,
        expectedVtolState: null,
        acceptOnAck: true,
      }
  }
}

function matchesVehicleMode(mode: string, expectedMode: string | null) {
  if (!expectedMode) {
    return false
  }

  const normalized = mode.toLowerCase()

  switch (expectedMode) {
    case 'ALTITUDE':
      return normalized.includes('altitude') || normalized.includes('altctl')
    case 'STABILIZE':
      return normalized.includes('stabilize') || normalized.includes('stabilized')
    case 'POSITION':
      return normalized.includes('position') || normalized.includes('posctl')
    case 'MISSION':
      return normalized.includes('mission')
    case 'TAKEOFF':
      return normalized.includes('takeoff')
    case 'LAND':
      return normalized.includes('land')
    case 'LOITER':
      return normalized.includes('loiter') || normalized.includes('hold')
    case 'RTL':
      return normalized.includes('rtl') || normalized.includes('return')
    default:
      return normalized.includes(expectedMode.toLowerCase())
  }
}

function isVehicleStateConfirmed(
  mode: string,
  armState: string,
  vtolState: string,
  confirmation: Pick<ActionConfirmation, 'expectedMode' | 'expectedArmState' | 'expectedVtolState'>,
) {
  const modeConfirmed = matchesVehicleMode(mode, confirmation.expectedMode)
  const armConfirmed =
    confirmation.expectedArmState !== null && armState === confirmation.expectedArmState
  const vtolConfirmed =
    confirmation.expectedVtolState !== null && vtolState === confirmation.expectedVtolState

  return {
    modeConfirmed,
    armConfirmed,
    vtolConfirmed,
    confirmed: modeConfirmed || armConfirmed || vtolConfirmed,
  }
}

function resolveActionPreconditionFailure(
  actionId: Exclude<QuickActionId, 'link'>,
  state: GroundStationState,
): string | null {
  if (state.link.sessionState !== 'connected') {
    return 'Primary telemetry link is not connected yet.'
  }

  if (state.link.vehicleDiscoveryState !== 'discovered') {
    return 'Vehicle heartbeat has not been discovered yet.'
  }

  if (actionId === 'mode-mission') {
    if (state.missionTransfer.active || state.mission.syncState === 'pending') {
      return 'Mission transfer is still active. Wait for upload/download to complete before entering Mission mode.'
    }

    if (state.mission.waypoints.length === 0) {
      return 'No mission is staged on the ground station. Download or upload a mission before entering Mission mode.'
    }

    if (state.mission.planName === 'No mission loaded') {
      return 'Mission staging metadata is not ready yet. Refresh the mission plan before entering Mission mode.'
    }
  }

  if (actionId === 'vtol-transition') {
    if (state.vtol.transitionState !== 'idle') {
      return 'VTOL transition is already in progress.'
    }

    if (state.vehicle.vtolState === 'Fixwing') {
      return 'Vehicle is already in Fixwing mode.'
    }

    const gate = buildVtolTransitionGate(state)
    if (!gate.canTransitionForward) {
      return gate.primaryReason ?? 'VTOL forward transition is unavailable right now.'
    }
  }

  if (actionId === 'vtol-retransition') {
    if (state.vtol.transitionState !== 'idle') {
      return 'VTOL transition is already in progress.'
    }

    if (state.vehicle.vtolState === 'Multicopter') {
      return 'Vehicle is already in Multicopter mode.'
    }

    const gate = buildVtolTransitionGate(state)
    if (!gate.canTransitionBack) {
      return gate.primaryReason ?? 'VTOL retransition is unavailable right now.'
    }
  }

  return null
}

export function setActiveVehicleActionRuntime(runtime?: ReturnType<typeof createVehicleActionRuntime>) {
  activeVehicleActionRuntime = runtime
}

export function getActiveVehicleActionRuntime() {
  return activeVehicleActionRuntime
}

export function createVehicleActionRuntime({
  bridge,
  getState,
  setState,
}: {
  bridge?: VehicleActionBridge
  getState: () => GroundStationState
  setState: (updater: (state: GroundStationState) => GroundStationState) => void
}) {
  const resolvedBridge = bridge ?? createTauriVehicleActionBridge()
  let requestCounter = 0

  return {
    async reposition(lat: number, lon: number, alt: number) {
      const state = getState()
      const label = 'Fly to point'

      const failure =
        state.link.sessionState !== 'connected'
          ? 'Primary telemetry link is not connected yet.'
          : state.link.vehicleDiscoveryState !== 'discovered'
            ? 'Vehicle heartbeat has not been discovered yet.'
            : state.vehicle.armState !== 'ARMED'
              ? 'Arm and take off before commanding a guided reposition.'
              : state.mission.waypoints.length > 0 &&
                  (state.missionTransfer.active || state.mission.syncState === 'pending')
                ? 'Mission transfer is active. Wait for it to finish before repositioning.'
                : null

      const now = makeTimeLabel(new Date())

      if (failure) {
        setState((current) => ({
          ...current,
          vehicleActionFeedback: {
            status: 'rejected',
            actionId: 'reposition',
            label,
            detail: failure,
            updatedAt: now,
            ackCommandId: null,
            expectedMode: null,
            expectedArmState: null,
            expectedVtolState: null,
            requestId: current.vehicleActionFeedback.requestId,
          },
          console: {
            ...current.console,
            ackState: 'idle',
            logs: [
              {
                id: `reposition-blocked-${Date.now()}`,
                time: now,
                level: 'warn' as const,
                source: 'action',
                text: `Guided reposition blocked: ${failure}`,
              },
              ...current.console.logs,
            ].slice(0, 8),
          },
        }))
        return
      }

      const requestId = ++requestCounter
      const detail = `Lat ${lat.toFixed(6)}, Lon ${lon.toFixed(6)}, Alt ${alt.toFixed(0)} m (relative).`
      void debugRuntimeLog(
        `[vehicle-action] reposition lat=${lat} lon=${lon} alt=${alt} requestId=${requestId}`,
      )

      setState((current) => ({
        ...current,
        link: { ...current.link, ackPending: current.link.ackPending + 1 },
        vehicleActionFeedback: {
          status: 'pending',
          actionId: 'reposition',
          label,
          detail: `Commanding flight to ${detail}`,
          updatedAt: now,
          ackCommandId: MAV_CMD_DO_REPOSITION,
          expectedMode: 'MISSION',
          expectedArmState: null,
          expectedVtolState: null,
          requestId,
        },
        console: {
          ...current.console,
          lastCommand: 'vehicle reposition',
          ackState: 'pending',
          logs: [
            {
              id: `reposition-dispatch-${Date.now()}`,
              time: now,
              level: 'info' as const,
              source: 'action',
              text: `Dispatching guided reposition — ${detail}`,
            },
            ...current.console.logs,
          ].slice(0, 8),
        },
      }))

      try {
        await resolvedBridge.sendReposition({ lat, lon, alt })

        setTimeout(() => {
          setState((current) => {
            if (
              current.vehicleActionFeedback.status !== 'pending' ||
              current.vehicleActionFeedback.requestId !== requestId
            ) {
              return current
            }

            return {
              ...current,
              link: { ...current.link, ackPending: Math.max(0, current.link.ackPending - 1) },
              vehicleActionFeedback: {
                ...current.vehicleActionFeedback,
                status: 'timeout',
                detail: 'Timed out waiting for the vehicle to accept the reposition command.',
                updatedAt: makeTimeLabel(new Date()),
              },
              console: {
                ...current.console,
                ackState: 'idle',
                logs: [
                  {
                    id: `reposition-timeout-${Date.now()}`,
                    time: makeTimeLabel(new Date()),
                    level: 'warn' as const,
                    source: 'action',
                    text: 'Guided reposition timed out waiting for acknowledgement.',
                  },
                  ...current.console.logs,
                ].slice(0, 8),
              },
            }
          })
        }, 8000)
      } catch (error) {
        const message = error instanceof Error ? error.message : 'reposition failed'
        setState((current) => ({
          ...current,
          link: { ...current.link, ackPending: Math.max(0, current.link.ackPending - 1) },
          vehicleActionFeedback: {
            ...current.vehicleActionFeedback,
            status: 'rejected',
            detail: `Reposition dispatch failed: ${message}`,
            updatedAt: makeTimeLabel(new Date()),
          },
          console: {
            ...current.console,
            ackState: 'idle',
            logs: [
              {
                id: `reposition-fail-${Date.now()}`,
                time: makeTimeLabel(new Date()),
                level: 'warn' as const,
                source: 'action',
                text: `Guided reposition failed: ${message}`,
              },
              ...current.console.logs,
            ].slice(0, 8),
          },
        }))
      }
    },

    async execute(actionId: QuickActionId) {
      if (actionId === 'link') {
        return
      }

      const preconditionFailure = resolveActionPreconditionFailure(actionId, getState())
      if (preconditionFailure) {
        const request = resolveActionRequest(actionId, getState())
        const now = makeTimeLabel(new Date())

        setState((state) => ({
          ...state,
          vehicleActionFeedback: {
            status: 'rejected',
            actionId,
            label: request.label,
            detail: preconditionFailure,
            updatedAt: now,
            ackCommandId: null,
            expectedMode: null,
            expectedArmState: null,
            expectedVtolState: null,
            requestId: state.vehicleActionFeedback.requestId,
          },
          console: {
            ...state.console,
            ackState: 'idle',
            logs: [
              {
                id: `vehicle-action-precondition-${Date.now()}`,
                time: now,
                level: 'warn' as const,
                source: 'action',
                text: `Vehicle action blocked: ${request.label} (${preconditionFailure})`,
              },
              ...state.console.logs,
            ].slice(0, 8),
          },
          timeline: [
            {
              id: `vehicle-action-precondition-${Date.now()}`,
              time: now,
              level: 'warn' as const,
              text: `Vehicle action blocked: ${request.label}`,
            },
            ...state.timeline,
          ].slice(0, 6),
        }))
        return
      }

      const request = resolveActionRequest(actionId, getState())
      const confirmation = resolveActionConfirmation(actionId)
      const effectiveConfirmation =
        actionId === 'arm-toggle'
          ? {
              ...confirmation,
              expectedArmState: request.action === 'arm' ? 'ARMED' : 'DISARMED',
            }
          : confirmation
      const timeoutMs = resolveActionTimeoutMs(actionId)
      const requestId = ++requestCounter
      const now = makeTimeLabel(new Date())
      void debugRuntimeLog(
        `[vehicle-action] dispatch actionId=${actionId} request=${request.action} label=${request.label} requestId=${requestId}`,
      )

      setState((state) => ({
        ...state,
        link: {
          ...state.link,
          ackPending: state.link.ackPending + 1,
        },
        vehicleActionFeedback: {
          status: 'pending',
          actionId,
          label: request.label,
          detail:
            effectiveConfirmation.expectedVtolState !== null
              ? 'Waiting for vehicle command acknowledgement and VTOL state transition.'
              : effectiveConfirmation.ackCommandId !== null
              ? 'Waiting for vehicle command acknowledgement.'
              : 'Waiting for vehicle state transition.',
          updatedAt: now,
          ackCommandId: effectiveConfirmation.ackCommandId,
          expectedMode: effectiveConfirmation.expectedMode,
          expectedArmState: effectiveConfirmation.expectedArmState,
          expectedVtolState: effectiveConfirmation.expectedVtolState,
          requestId,
        },
        console: {
          ...state.console,
          lastCommand: `vehicle ${request.action}`,
          ackState: 'pending',
          logs: [
            {
              id: `vehicle-action-dispatch-${Date.now()}`,
              time: now,
              level: 'info' as const,
              source: 'action',
              text: `Dispatching vehicle action: ${request.label}`,
            },
            ...state.console.logs,
          ].slice(0, 8),
        },
      }))

      try {
        await resolvedBridge.send(request)
        void debugRuntimeLog(
          `[vehicle-action] send ok request=${request.action} requestId=${requestId}`,
        )

        setTimeout(() => {
          setState((state) => {
            if (
              state.vehicleActionFeedback.status !== 'pending' ||
              state.vehicleActionFeedback.requestId !== requestId
            ) {
              return state
            }

            const stateConfirmation = isVehicleStateConfirmed(
              state.vehicle.mode,
              state.vehicle.armState,
              state.vehicle.vtolState,
              state.vehicleActionFeedback,
            )

            if (stateConfirmation.confirmed) {
              return {
                ...state,
                link: {
                  ...state.link,
                  ackPending: Math.max(0, state.link.ackPending - 1),
                },
                vehicleActionFeedback: {
                  ...state.vehicleActionFeedback,
                  status: 'accepted',
                  detail: stateConfirmation.modeConfirmed
                    ? `Vehicle state switched to ${state.vehicle.mode}.`
                    : stateConfirmation.vtolConfirmed
                      ? `Vehicle VTOL state switched to ${state.vehicle.vtolState}.`
                    : `Vehicle arm state changed to ${state.vehicle.armState}.`,
                  updatedAt: makeTimeLabel(new Date()),
                },
                console: {
                  ...state.console,
                  ackState: 'ok',
                  logs: [
                    {
                      id: `vehicle-action-timeout-confirm-${Date.now()}`,
                      time: makeTimeLabel(new Date()),
                      level: 'info' as const,
                      source: 'action',
                      text: `Vehicle state confirmed after delayed update: ${request.label}`,
                    },
                    ...state.console.logs,
                  ].slice(0, 8),
                },
                timeline: [
                  {
                    id: `vehicle-action-timeout-confirm-${Date.now()}`,
                    time: makeTimeLabel(new Date()),
                    level: 'good' as const,
                    text: `Vehicle state confirmed: ${request.label}`,
                  },
                  ...state.timeline,
                ].slice(0, 6),
              }
            }

            if (
              shouldGracefullyAcceptDelayedConfirmation(actionId) &&
              state.link.sessionState === 'connected' &&
              state.link.vehicleDiscoveryState === 'discovered'
            ) {
              return {
                ...state,
                link: {
                  ...state.link,
                  ackPending: Math.max(0, state.link.ackPending - 1),
                },
                vehicleActionFeedback: {
                  ...state.vehicleActionFeedback,
                  status: 'accepted',
                  detail: `${request.label} command sent. Vehicle confirmation is delayed; continuing to monitor heartbeat state.`,
                  updatedAt: makeTimeLabel(new Date()),
                },
                console: {
                  ...state.console,
                  ackState: 'ok',
                  logs: [
                    {
                      id: `vehicle-action-delayed-confirm-${Date.now()}`,
                      time: makeTimeLabel(new Date()),
                      level: 'warn' as const,
                      source: 'action',
                      text: `Vehicle confirmation delayed after ${request.label}; command was dispatched and heartbeat monitoring remains active.`,
                    },
                    ...state.console.logs,
                  ].slice(0, 8),
                },
                timeline: [
                  {
                    id: `vehicle-action-delayed-confirm-${Date.now()}`,
                    time: makeTimeLabel(new Date()),
                    level: 'info' as const,
                    text: `Vehicle confirmation delayed: ${request.label}`,
                  },
                  ...state.timeline,
                ].slice(0, 6),
              }
            }

            return {
              ...state,
              link: {
                ...state.link,
                ackPending: Math.max(0, state.link.ackPending - 1),
              },
              vehicleActionFeedback: {
                ...state.vehicleActionFeedback,
                status: 'timeout',
                detail: `Timed out waiting for vehicle confirmation: ${request.label}`,
                updatedAt: makeTimeLabel(new Date()),
              },
              console: {
                ...state.console,
                ackState: 'idle',
                logs: [
                  {
                    id: `vehicle-action-timeout-${Date.now()}`,
                    time: makeTimeLabel(new Date()),
                    level: 'warn' as const,
                    source: 'action',
                    text: `Vehicle action timed out: ${request.label}`,
                  },
                  ...state.console.logs,
                ].slice(0, 8),
              },
              timeline: [
                {
                  id: `vehicle-action-timeout-${Date.now()}`,
                  time: makeTimeLabel(new Date()),
                  level: 'warn' as const,
                  text: `Vehicle action timed out: ${request.label}`,
                },
                ...state.timeline,
              ].slice(0, 6),
            }
          })
        }, timeoutMs)
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'vehicle action failed'
        void debugRuntimeLog(
          `[vehicle-action] send failed request=${request.action} requestId=${requestId} detail=${detail}`,
        )

        setState((state) => ({
          ...state,
          link: {
            ...state.link,
            ackPending: Math.max(0, state.link.ackPending - 1),
          },
          vehicleActionFeedback: {
            ...state.vehicleActionFeedback,
            status: 'rejected',
            detail: `Action dispatch failed: ${detail}`,
            updatedAt: makeTimeLabel(new Date()),
          },
          console: {
            ...state.console,
            ackState: 'idle',
            logs: [
              {
                id: `vehicle-action-fail-${Date.now()}`,
                time: makeTimeLabel(new Date()),
                level: 'warn' as const,
                source: 'action',
                text: `Vehicle action failed: ${request.label} (${detail})`,
              },
              ...state.console.logs,
            ].slice(0, 8),
          },
          timeline: [
            {
              id: `vehicle-action-fail-${Date.now()}`,
              time: makeTimeLabel(new Date()),
              level: 'warn' as const,
              text: `Vehicle action failed: ${request.label}`,
            },
            ...state.timeline,
          ].slice(0, 6),
        }))
      }
    },

    handleCommandAck(command: number, result: number) {
      void debugRuntimeLog(`[vehicle-action] commandAck command=${command} result=${result}`)
      setState((state) => {
        if (
          state.vehicleActionFeedback.status !== 'pending' ||
          state.vehicleActionFeedback.ackCommandId !== command
        ) {
          return state
        }

        const accepted = result === 0
        const now = makeTimeLabel(new Date())

        if (accepted && !resolveActionConfirmation(state.vehicleActionFeedback.actionId as Exclude<QuickActionId, 'link'>).acceptOnAck) {
          return {
            ...state,
            link: {
              ...state.link,
              ackPending: Math.max(0, state.link.ackPending - 1),
            },
            vehicleActionFeedback: {
              ...state.vehicleActionFeedback,
              detail: `Vehicle accepted ${state.vehicleActionFeedback.label}; waiting for VTOL state transition.`,
              updatedAt: now,
            },
            console: {
              ...state.console,
              ackState: 'pending',
              logs: [
                {
                  id: `vehicle-action-command-ack-pending-${Date.now()}`,
                  time: now,
                  level: 'info' as const,
                  source: 'action',
                  text: `Vehicle command ACK accepted, waiting for VTOL state: ${state.vehicleActionFeedback.label}`,
                },
                ...state.console.logs,
              ].slice(0, 8),
            },
          }
        }

        return {
          ...state,
          link: {
            ...state.link,
            ackPending: Math.max(0, state.link.ackPending - 1),
          },
          vehicleActionFeedback: {
            ...state.vehicleActionFeedback,
            status: accepted ? 'accepted' : 'rejected',
            detail: accepted
              ? `Vehicle accepted ${state.vehicleActionFeedback.label}.`
              : `Vehicle ${describeCommandResult(result)} ${state.vehicleActionFeedback.label}.`,
            updatedAt: now,
          },
          console: {
            ...state.console,
            ackState: accepted ? 'ok' : 'idle',
            logs: [
              {
                id: `vehicle-action-command-ack-${Date.now()}`,
                time: now,
                level: accepted ? ('info' as const) : ('warn' as const),
                source: 'action',
                text: accepted
                  ? `Vehicle command ACK accepted: ${state.vehicleActionFeedback.label}`
                  : `Vehicle command ACK ${describeCommandResult(result)}: ${state.vehicleActionFeedback.label}`,
              },
              ...state.console.logs,
            ].slice(0, 8),
          },
          timeline: [
            {
              id: `vehicle-action-command-ack-${Date.now()}`,
              time: now,
              level: accepted ? ('good' as const) : ('warn' as const),
              text: accepted
                ? `Vehicle action accepted: ${state.vehicleActionFeedback.label}`
                : `Vehicle action rejected: ${state.vehicleActionFeedback.label}`,
            },
            ...state.timeline,
          ].slice(0, 6),
        }
      })
    },

    handleHeartbeat(mode: string, armState: string) {
      void debugRuntimeLog(`[vehicle-action] heartbeat mode=${mode} armState=${armState}`)
      setState((state) => {
        if (state.vehicleActionFeedback.status !== 'pending') {
          return state
        }

        const confirmation = isVehicleStateConfirmed(
          mode,
          armState,
          state.vehicle.vtolState,
          state.vehicleActionFeedback,
        )


        if (!confirmation.confirmed) {
          return state
        }

        const now = makeTimeLabel(new Date())

        return {
          ...state,
          link: {
            ...state.link,
            ackPending: Math.max(0, state.link.ackPending - 1),
          },
          vehicleActionFeedback: {
            ...state.vehicleActionFeedback,
            status: 'accepted',
            detail: confirmation.modeConfirmed
              ? `Vehicle state switched to ${mode}.`
              : `Vehicle arm state changed to ${armState}.`,
            updatedAt: now,
          },
          console: {
            ...state.console,
            ackState: 'ok',
            logs: [
              {
                id: `vehicle-action-state-confirm-${Date.now()}`,
                time: now,
                level: 'info' as const,
                source: 'action',
                text: `Vehicle state confirmed: ${state.vehicleActionFeedback.label}`,
              },
              ...state.console.logs,
            ].slice(0, 8),
          },
          timeline: [
            {
              id: `vehicle-action-state-confirm-${Date.now()}`,
              time: now,
              level: 'good' as const,
              text: `Vehicle state confirmed: ${state.vehicleActionFeedback.label}`,
            },
            ...state.timeline,
          ].slice(0, 6),
        }
      })
    },

    handleExtendedSysState(vtolState: string) {
      void debugRuntimeLog(`[vehicle-action] extendedSysState vtolState=${vtolState}`)
      setState((state) => {
        if (state.vehicleActionFeedback.status !== 'pending') {
          return state
        }

        if (state.vehicleActionFeedback.expectedVtolState !== vtolState) {
          return state
        }

        const now = makeTimeLabel(new Date())

        return {
          ...state,
          link: {
            ...state.link,
            ackPending: Math.max(0, state.link.ackPending - 1),
          },
          vehicleActionFeedback: {
            ...state.vehicleActionFeedback,
            status: 'accepted',
            detail: `Vehicle VTOL state switched to ${vtolState}.`,
            updatedAt: now,
          },
          console: {
            ...state.console,
            ackState: 'ok',
            logs: [
              {
                id: `vehicle-action-vtol-confirm-${Date.now()}`,
                time: now,
                level: 'info' as const,
                source: 'action',
                text: `Vehicle VTOL state confirmed: ${state.vehicleActionFeedback.label}`,
              },
              ...state.console.logs,
            ].slice(0, 8),
          },
          timeline: [
            {
              id: `vehicle-action-vtol-confirm-${Date.now()}`,
              time: now,
              level: 'good' as const,
              text: `Vehicle VTOL state confirmed: ${state.vehicleActionFeedback.label}`,
            },
            ...state.timeline,
          ].slice(0, 6),
        }
      })
    },
  }
}
