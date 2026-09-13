import { mavlinkChecksum } from '../protocol/mavlinkStream'
import metadata from '../protocol/mavlink-metadata.json'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createMissionRuntime, setActiveMissionRuntime, type MissionBridge } from '../services/missionRuntime'
import { groundStationStore } from '../stores/groundStationStore'
import { createVehicleActionRuntime, setActiveVehicleActionRuntime } from '../services/vehicleActionRuntime'
import type { GroundStationState } from '../types/ground-station'
import {
  createMavlinkTelemetryAdapter,
  type MavlinkTelemetryEvent,
  type MavlinkTelemetryTransport,
} from './mavlinkTelemetryAdapter'

function toHex(bytes: number[]) {
  return bytes.map((value) => value.toString(16).padStart(2, '0')).join('')
}

function encodeMavlinkV1Packet(messageId: number, payload: number[]) {
  const meta = (metadata as Record<number, number[]>)[messageId]
  payload = [...payload]
  if (meta) { while (payload.length < meta[1]) payload.push(0); payload = payload.slice(0, meta[1]) }
  const header = [0xfe, payload.length, 0x01, 0x01, 0x01, messageId]
  const crc = mavlinkChecksum([...header.slice(1), ...payload], meta?.[0] ?? 0)
  const checksum = [crc & 255, crc >> 8]

  return toHex([...header, ...payload, ...checksum])
}

function encodeStatustextPayload(severity: number, text: string) {
  const textBytes = Array.from(new TextEncoder().encode(text)).slice(0, 50)
  const paddedBytes = [...textBytes, ...Array.from({ length: 50 - textBytes.length }, () => 0x00)]

  return [severity, ...paddedBytes]
}

function encodeUint16(value: number) {
  return [value & 0xff, (value >> 8) & 0xff]
}

function encodeInt16(value: number) {
  const normalized = value < 0 ? 0x10000 + value : value
  return encodeUint16(normalized)
}

function encodeInt32(value: number) {
  const normalized = value < 0 ? 0x100000000 + value : value

  return [
    normalized & 0xff,
    (normalized >> 8) & 0xff,
    (normalized >> 16) & 0xff,
    (normalized >> 24) & 0xff,
  ]
}

function encodeFloat32(value: number) {
  const buffer = new ArrayBuffer(4)
  const view = new DataView(buffer)
  view.setFloat32(0, value, true)
  return Array.from(new Uint8Array(buffer))
}

function encodeUint64(value: number) {
  const buffer = new ArrayBuffer(8)
  const view = new DataView(buffer)
  view.setBigUint64(0, BigInt(value), true)
  return Array.from(new Uint8Array(buffer))
}

function createStateHarness() {
  let state = structuredClone(groundStationStore.getSnapshot()) as GroundStationState

  return {
    getState: () => state,
    sink: {
      pushUpdate: (updater: (current: GroundStationState) => GroundStationState) => {
        state = updater(state)
      },
    },
  }
}

describe('createMavlinkTelemetryAdapter', () => {
  afterEach(() => {
    setActiveVehicleActionRuntime(undefined)
    setActiveMissionRuntime(undefined)
  })

  it('connects the transport and maps status events into shell state', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
      transport,
    })
    const harness = createStateHarness()

    adapter.start(harness.sink)

    expect(transport.connect).toHaveBeenCalledOnce()
    expect(eventHandler).toBeTypeOf('function')

    eventHandler?.({ type: 'status', status: 'connecting' })
    expect(harness.getState().console.connectionState).toBe('busy')

    eventHandler?.({ type: 'status', status: 'connected' })
    expect(harness.getState().vehicle.linkLabel).toBe('UDP 14550')
    expect(harness.getState().console.connectionState).toBe('ready')
    expect(harness.getState().console.sessionStage).toBe('link-ready')
    expect(harness.getState().link.telemetryStable).toBe(false)
    expect(harness.getState().link.vehicleDiscoveryState).toBe('searching')
  })

  it('maps heartbeat and text events into vehicle and console state', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'USB Serial',
        protocol: 'serial',
        endpoint: '/dev/tty.usbmodemfmt',
        baudRate: 921600,
      },
      transport,
    })
    const harness = createStateHarness()

    adapter.start(harness.sink)

    eventHandler?.({
      type: 'heartbeat',
      mode: 'AUTO MISSION',
      armState: 'ARMED',
      mavType: 20,
    })
    eventHandler?.({
      type: 'text',
      severity: 'warn',
      source: 'mavlink',
      text: 'High latency on telemetry stream.',
    })

    expect(harness.getState().vehicle.mode).toBe('AUTO MISSION')
    expect(harness.getState().vehicle.armState).toBe('ARMED')
    expect(harness.getState().vehicle.discovered).toBe(true)
    expect(harness.getState().vehicle.heartbeatAgeMs).toBe(0)
    expect(harness.getState().console.sessionStage).toBe('vehicle-ready')
    expect(harness.getState().console.logs[0]?.text).toBe('High latency on telemetry stream.')
    expect(harness.getState().console.logs[0]?.source).toBe('mavlink')
    expect(harness.getState().timeline[0]?.text).toBe('[mavlink] High latency on telemetry stream.')
    expect(harness.getState().timeline[0]?.level).toBe('warn')
  })

  it('maps serial control events into console logs', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
      transport,
    })
    const harness = createStateHarness()

    adapter.start(harness.sink)

    eventHandler?.({
      type: 'serialControl',
      device: 10,
      flags: 1,
      text: 'fmt> status\r\n',
    })

    expect(harness.getState().console.transcript[0]?.source).toBe('console')
    expect(harness.getState().console.transcript[0]?.text).toBe('fmt> status')
  })

  it('routes mavlink text into the terminal transcript while a topic echo is active', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
      transport,
    })
    const harness = createStateHarness()

    harness.sink.pushUpdate((state) => ({
      ...state,
      console: {
        ...state.console,
        activeEchoTopic: 'control_output',
      },
    }))

    adapter.start(harness.sink)

    eventHandler?.({
      type: 'text',
      severity: 'info',
      source: 'mavlink',
      text: 'control_output roll=0.12 pitch=-0.03 yaw=0.02',
    })

    expect(harness.getState().console.transcript[0]?.source).toBe('mcn')
    expect(harness.getState().console.transcript[0]?.text).toContain('control_output')
  })

  it('adds newly discovered parameters from telemetry into the full parameter list', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
      transport,
    })
    const harness = createStateHarness()

    adapter.start(harness.sink)

    eventHandler?.({
      type: 'paramValue',
      paramId: 'NAV.AUTO_SPEED',
      value: 12.5,
      index: 19,
      count: 120,
      paramType: 9,
    })

    const navGroup = harness.getState().parameterGroups.find((group) => group.name === 'NAV')
    expect(navGroup).toBeDefined()
    expect(navGroup?.records.find((record) => record.name === 'AUTO_SPEED')).toMatchObject({
      value: '12.50',
      source: 'Vehicle telemetry',
      status: 'default',
    })
  })

  it('routes flat-name PARAM_VALUE messages into existing groups by record name (FMT firmware emits no group prefix)', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
      transport,
    })
    const harness = createStateHarness()

    /* Stage a "pending" write on CONTROL.ROLL_P, like the runtime would after
     * the user clicks Apply. Then deliver the firmware's flat-name PARAM_VALUE
     * reply. The pending status must clear and the ack counter must drop. */
    harness.sink.pushUpdate((state) => ({
      ...state,
      link: { ...state.link, ackPending: 1 },
      parameterGroups: state.parameterGroups.map((group) =>
        group.name === 'CONTROL'
          ? {
              ...group,
              syncState: 'pending',
              records: group.records.map((record) =>
                record.name === 'ROLL_P'
                  ? { ...record, status: 'pending', source: 'Write pending' }
                  : record,
              ),
            }
          : group,
      ),
    }))

    adapter.start(harness.sink)

    eventHandler?.({
      type: 'paramValue',
      paramId: 'ROLL_P',
      value: 4.5,
      index: 0,
      count: 1,
      paramType: 9,
    })

    const controlGroup = harness.getState().parameterGroups.find((group) => group.name === 'CONTROL')
    expect(controlGroup?.records.find((record) => record.name === 'ROLL_P')).toMatchObject({
      value: '4.50',
      source: 'Vehicle telemetry',
      /* The confirmed value differs from the firmware default ('7.00') so
       * the row stays "changed" — only matching the default flips back to
       * 'default'. */
      status: 'changed',
    })
    expect(harness.getState().link.ackPending).toBe(0)
    expect(harness.getState().parameterFeedback.status).toBe('accepted')
  })

  it('maps calibration statustext events into structured workflow stages', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
      transport,
    })
    const harness = createStateHarness()
    const vehicleActionRuntime = createVehicleActionRuntime({
      getState: harness.getState,
      setState: harness.sink.pushUpdate,
    })
    setActiveVehicleActionRuntime(vehicleActionRuntime)

    harness.sink.pushUpdate((state) => ({
      ...state,
      link: {
        ...state.link,
        ackPending: 1,
      },
      console: {
        ...state.console,
        ackState: 'pending',
      },
      calibration: {
        ...state.calibration,
        activeWorkflow: 'Gyro',
        session: {
          ...state.calibration.session,
          workflow: 'Gyro',
          stage: 'dispatching',
          stageLabel: 'Dispatching',
          progressPercent: 0,
        },
        workflows: state.calibration.workflows.map((workflow) =>
          workflow.name === 'Gyro'
            ? {
                ...workflow,
                status: 'in_progress',
                progressPercent: 0,
              }
            : workflow,
        ),
      },
    }))

    adapter.start(harness.sink)

    eventHandler?.({
      type: 'text',
      severity: 'info',
      source: 'mavlink',
      text: '[cal] progress <40>',
    })

    expect(harness.getState().calibration.workflows.find((item) => item.name === 'Gyro')).toMatchObject({
      progressPercent: 40,
      status: 'in_progress',
      lastResult: 'Calibration progress 40%',
    })
    expect(harness.getState().calibration.session).toMatchObject({
      workflow: 'Gyro',
      stage: 'awaiting-progress',
      stageLabel: 'Vehicle progress',
      progressPercent: 40,
    })
    expect(harness.getState().link.ackPending).toBe(0)
    expect(harness.getState().calibrationFeedback).toMatchObject({
      status: 'pending',
      label: 'Gyro',
      detail: 'Calibration progress 40%',
    })

    eventHandler?.({
      type: 'text',
      severity: 'info',
      source: 'mavlink',
      text: '[cal] calibration done:',
    })

    expect(harness.getState().calibration.workflows.find((item) => item.name === 'Gyro')).toMatchObject({
      progressPercent: 100,
      status: 'complete',
    })
    expect(harness.getState().calibration.session).toMatchObject({
      stage: 'complete',
      stageLabel: 'Complete',
      progressPercent: 100,
    })
    expect(harness.getState().calibrationFeedback.status).toBe('accepted')
    expect(harness.getState().console.ackState).toBe('ok')
  })

  it('maps calibration orientation prompts into pose-guide and operator-motion stages', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
      transport,
    })
    const harness = createStateHarness()
    const vehicleActionRuntime = createVehicleActionRuntime({
      getState: harness.getState,
      setState: harness.sink.pushUpdate,
    })
    setActiveVehicleActionRuntime(vehicleActionRuntime)

    harness.sink.pushUpdate((state) => ({
      ...state,
      calibration: {
        ...state.calibration,
        activeWorkflow: 'Accelerometer',
        poseGuide: {
          ...state.calibration.poseGuide,
          completedOrientations: [],
        },
        session: {
          ...state.calibration.session,
          workflow: 'Accelerometer',
          stage: 'awaiting-progress',
          stageLabel: 'Vehicle progress',
        },
      },
    }))

    adapter.start(harness.sink)

    eventHandler?.({
      type: 'text',
      severity: 'info',
      source: 'mavlink',
      text: '[cal] up orientation detected',
    })

    expect(harness.getState().calibration.poseGuide).toMatchObject({
      detectedOrientation: 'Up',
      completedOrientations: [],
      nextInstruction: 'Up pose detected. Hold the airframe still until capture completes.',
    })
    expect(harness.getState().calibration.session).toMatchObject({
      stage: 'hold-still',
      stageLabel: 'Hold still',
      activeOrientation: 'Up',
      waitingForOperatorMotion: false,
    })

    eventHandler?.({
      type: 'text',
      severity: 'info',
      source: 'mavlink',
      text: '[cal] up side done, rotate to a different side',
    })

    expect(harness.getState().calibration.poseGuide).toMatchObject({
      detectedOrientation: 'Rotate to next side',
      completedOrientations: ['Up'],
      nextInstruction: 'Rotate to a different side and hold it steady until the next pose is detected.',
    })
    expect(harness.getState().calibration.session).toMatchObject({
      stage: 'reposition',
      stageLabel: 'Reposition airframe',
      waitingForOperatorMotion: true,
      completedOrientations: ['Up'],
    })
  })

  it('maps calibration failures into attention state', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
      transport,
    })
    const harness = createStateHarness()

    harness.sink.pushUpdate((state) => ({
      ...state,
      link: {
        ...state.link,
        ackPending: 1,
      },
      calibration: {
        ...state.calibration,
        activeWorkflow: 'Magnetometer',
        session: {
          ...state.calibration.session,
          workflow: 'Magnetometer',
          stage: 'dispatching',
        },
      },
    }))

    adapter.start(harness.sink)

    eventHandler?.({
      type: 'text',
      severity: 'warn',
      source: 'mavlink',
      text: '[cal] calibration failed: magnetic interference too high',
    })

    expect(harness.getState().calibration.session).toMatchObject({
      workflow: 'Magnetometer',
      stage: 'failed',
      stageLabel: 'Calibration failed',
    })
    expect(harness.getState().calibration.workflows.find((item) => item.name === 'Magnetometer')).toMatchObject({
      status: 'attention',
    })
    expect(harness.getState().calibrationFeedback).toMatchObject({
      status: 'rejected',
      label: 'Magnetometer',
    })
    expect(harness.getState().link.ackPending).toBe(0)
  })

  it('does not let gps raw telemetry override MSL altitude after global position updates', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'QEMU Simulation',
        protocol: 'tcp',
        endpoint: '127.0.0.1:5760',
      },
      transport,
    })
    const harness = createStateHarness()

    adapter.start(harness.sink)

    eventHandler?.({
      type: 'globalPosition',
      lat: 37.62786,
      lon: -122.38952,
      alt: 4.6,
      relativeAlt: 0.3,
      groundSpeed: 0.2,
      verticalSpeed: 0,
      headingDeg: 360,
    })

    eventHandler?.({
      type: 'gpsRaw',
      fixLabel: '3D FIX',
      satellites: 16,
      lat: 0,
      lon: 0,
      alt: 128.4,
    })

    expect(harness.getState().gps.alt).toBe(4.6)
    expect(harness.getState().vehicle.gpsLabel).toBe('3D FIX / 16 sats')
  })

  it('routes command acknowledgements into the vehicle action confirmation state', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
      transport,
    })
    const harness = createStateHarness()
    const vehicleActionRuntime = createVehicleActionRuntime({
      getState: harness.getState,
      setState: harness.sink.pushUpdate,
    })
    setActiveVehicleActionRuntime(vehicleActionRuntime)

    harness.sink.pushUpdate((state) => ({
      ...state,
      vehicleActionFeedback: {
        ...state.vehicleActionFeedback,
        status: 'pending',
        actionId: 'takeoff',
        label: 'Takeoff',
        detail: 'Waiting for vehicle command acknowledgement.',
        updatedAt: '10:10:10',
        ackCommandId: 22,
        expectedMode: null,
        expectedArmState: null,
        requestId: 1,
      },
    }))

    adapter.start(harness.sink)

    eventHandler?.({
      type: 'commandAck',
      command: 22,
      result: 0,
    })

    expect(harness.getState().vehicleActionFeedback.status).toBe('accepted')
    expect(harness.getState().timeline[0]?.text).toBe('Vehicle action accepted: Takeoff')
  })

  it('routes heartbeat mode changes into mode action confirmation state', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
      transport,
    })
    const harness = createStateHarness()
    const vehicleActionRuntime = createVehicleActionRuntime({
      getState: harness.getState,
      setState: harness.sink.pushUpdate,
    })
    setActiveVehicleActionRuntime(vehicleActionRuntime)

    harness.sink.pushUpdate((state) => ({
      ...state,
      vehicleActionFeedback: {
        ...state.vehicleActionFeedback,
        status: 'pending',
        actionId: 'mode-position',
        label: 'Position',
        detail: 'Waiting for vehicle state transition.',
        updatedAt: '10:10:10',
        ackCommandId: null,
        expectedMode: 'POSITION',
        expectedArmState: null,
        requestId: 2,
      },
    }))

    adapter.start(harness.sink)

    eventHandler?.({
      type: 'heartbeat',
      mode: 'POSCTL',
      armState: 'DISARMED',
      mavType: 20,
    })

    expect(harness.getState().vehicleActionFeedback.status).toBe('accepted')
    expect(harness.getState().timeline[0]?.text).toBe('Vehicle state confirmed: Position')
  })

  it('maps rc and servo packet events into RC / actuator state', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
      transport,
    })
    const harness = createStateHarness()

    adapter.start(harness.sink)
    eventHandler?.({ type: 'packet', peer: '127.0.0.1:14550', size: 17, payloadHex: encodeMavlinkV1Packet(0, [0,0,0,0,2,20,0,4,3]) })

    eventHandler?.({
      type: 'packet',
      size: 30,
      payloadHex: encodeMavlinkV1Packet(35, [
        ...encodeInt32(0),
        ...encodeUint16(1510),
        ...encodeUint16(1490),
        ...encodeUint16(1185),
        ...encodeUint16(1520),
        ...encodeUint16(1620),
        ...encodeUint16(1395),
        ...encodeUint16(1500),
        ...encodeUint16(1500),
        0x00,
        200,
      ]),
      peer: '127.0.0.1:14550',
    })

    eventHandler?.({
      type: 'packet',
      size: 29,
      payloadHex: encodeMavlinkV1Packet(36, [
        ...encodeInt32(0),
        ...encodeUint16(1095),
        ...encodeUint16(1092),
        ...encodeUint16(1088),
        ...encodeUint16(1091),
        ...encodeUint16(1500),
        ...encodeUint16(1500),
        ...encodeUint16(0),
        ...encodeUint16(0),
        0x00,
      ]),
      peer: '127.0.0.1:14550',
    })

    expect(harness.getState().rcActuator.rcLinkState).toBe('healthy')
    expect(harness.getState().rcActuator.rcChannels[0]).toMatchObject({
      name: 'ROLL',
      value: 1510,
    })
    expect(harness.getState().rcActuator.rcChannels[2]).toMatchObject({
      name: 'THROTTLE',
      value: 1185,
    })
    expect(harness.getState().rcActuator.actuatorOutputs[0]).toMatchObject({
      name: 'OUT1',
      value: 1095,
      bus: 'MAIN',
    })
    expect(harness.getState().rcActuator.actuatorOutputs[4]).toMatchObject({
      name: 'OUT5',
      value: 1500,
      bus: 'AUX',
    })
  })

  it('ignores raw mission ACK on native links and requires the semantic ACK', async () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      supportsSemanticEvents: true,
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'QEMU Simulation',
        protocol: 'tcp',
        endpoint: '127.0.0.1:5760',
      },
      transport,
    })
    const harness = createStateHarness()
    const bridge: MissionBridge = {
      requestList: vi.fn().mockResolvedValue(undefined),
      sendCount: vi.fn().mockResolvedValue(undefined),
      requestItem: vi.fn().mockResolvedValue(undefined),
      sendItem: vi.fn().mockResolvedValue(undefined),
      sendAck: vi.fn().mockResolvedValue(undefined),
    }
    const missionRuntime = createMissionRuntime({
      bridge,
      getState: harness.getState,
      setState: harness.sink.pushUpdate,
    })
    setActiveMissionRuntime(missionRuntime)

    adapter.start(harness.sink)
    await missionRuntime.upload()

    eventHandler?.({
      type: 'heartbeat',
      mode: 'POSCTL',
      armState: 'DISARMED',
      mavType: 20,
    })

    eventHandler?.({
      type: 'packet',
      size: 11,
      payloadHex: encodeMavlinkV1Packet(0x2f, [0x01, 0x01, 0x00]),
      peer: '127.0.0.1:5760',
    })

    expect(harness.getState().missionTransfer.active).toBe(true)
    for (let sequence = 0; sequence < harness.getState().mission.waypoints.length; sequence++) await missionRuntime.handleTelemetryEvent({ type: 'missionRequestInt', sequence })
    eventHandler?.({ type: 'missionAck', result: 0 })

    expect(harness.getState().missionTransfer.active).toBe(false)
    expect(harness.getState().mission.syncState).toBe('synced')
    expect(harness.getState().missionFeedback).toMatchObject({
      status: 'accepted',
      label: 'Upload Mission',
    })
  })

  it('confirms pending parameter writes when matching param telemetry arrives', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
      transport,
    })
    const harness = createStateHarness()

    harness.sink.pushUpdate((state) => ({
      ...state,
      link: {
        ...state.link,
        ackPending: 1,
      },
      console: {
        ...state.console,
        ackState: 'pending',
      },
      parameterGroups: state.parameterGroups.map((group) =>
        group.name === 'CONTROL'
          ? {
              ...group,
              syncState: 'pending',
              records: group.records.map((record) =>
                record.name === 'ROLL_P'
                  ? {
                      ...record,
                      status: 'pending',
                      source: 'Write pending',
                    }
                  : record,
              ),
            }
          : group,
      ),
      parameterHighlights: state.parameterHighlights.map((highlight) =>
        highlight.name === 'CONTROL.ROLL_P'
          ? {
              ...highlight,
              status: 'pending',
            }
          : highlight,
      ),
      parameterFeedback: {
        status: 'pending',
        label: 'Apply Changed',
        detail: 'Waiting for telemetry confirmation.',
        updatedAt: '12:00:00',
      },
    }))

    adapter.start(harness.sink)

    eventHandler?.({
      type: 'paramValue',
      paramId: 'CONTROL.ROLL_P',
      value: 4.5,
      index: 0,
      count: 1,
      paramType: 9,
    })

    expect(harness.getState().link.ackPending).toBe(0)
    expect(harness.getState().console.ackState).toBe('ok')
    expect(harness.getState().parameterGroups[0]?.syncState).toBe('changed')
    expect(harness.getState().parameterGroups[0]?.records[0]).toMatchObject({
      value: '4.50',
      source: 'Vehicle telemetry',
      /* Confirmed value (4.50) differs from the firmware default (7.00) so
       * the record stays "changed" rather than reverting to "default". */
      status: 'changed',
    })
    expect(harness.getState().parameterHighlights[0]?.status).toBe('changed')
    expect(harness.getState().parameterFeedback.status).toBe('accepted')
    expect(harness.getState().timeline[0]?.text).toBe('Parameter confirmed: CONTROL.ROLL_P')
    expect(harness.getState().console.logs[0]?.text).toContain(
      'Parameter confirmed from telemetry: CONTROL.ROLL_P=4.50',
    )
  })

  it('parses packet events into heartbeat and statustext state updates', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
      transport,
    })
    const harness = createStateHarness()

    adapter.start(harness.sink)

    eventHandler?.({
      type: 'packet',
      size: 17,
      payloadHex: encodeMavlinkV1Packet(0x00, [
        0x00,
        0x00,
        0x00,
        0x00,
        0x02,
        0x03,
        0x84,
        0x04,
        0x03,
      ]),
      peer: '127.0.0.1:14550',
    })

    eventHandler?.({
      type: 'packet',
      size: 59,
      payloadHex: encodeMavlinkV1Packet(
        0xfd,
        encodeStatustextPayload(0x04, 'EKF variance warning'),
      ),
      peer: '127.0.0.1:14550',
    })

    eventHandler?.({
      type: 'packet',
      size: 39,
      payloadHex: encodeMavlinkV1Packet(0x01, [
        ...encodeInt32(0),
        ...encodeInt32(0),
        ...encodeInt32(0),
        ...encodeUint16(385),
        ...encodeUint16(22800),
        ...encodeInt16(1120),
        ...Array(12).fill(0),
         74,
      ]),
      peer: '127.0.0.1:14550',
    })

    eventHandler?.({
      type: 'packet',
      size: 36,
      payloadHex: encodeMavlinkV1Packet(0x21, [
        ...encodeInt32(0),
        ...encodeInt32(312304200),
        ...encodeInt32(1214737000),
        ...encodeInt32(128400),
        ...encodeInt32(43200),
        ...encodeInt16(1200),
        ...encodeInt16(390),
        ...encodeInt16(30),
        ...encodeUint16(8600),
      ]),
      peer: '127.0.0.1:14550',
    })

    eventHandler?.({
      type: 'packet',
      size: 36,
      payloadHex: encodeMavlinkV1Packet(0x1e, [
        ...encodeInt32(0),
        ...encodeFloat32(0.1),
        ...encodeFloat32(-0.05),
        ...encodeFloat32(1.5),
        ...encodeFloat32(0),
        ...encodeFloat32(0),
        ...encodeFloat32(0),
      ]),
      peer: '127.0.0.1:14550',
    })

    eventHandler?.({
      type: 'packet',
      size: 38,
      payloadHex: encodeMavlinkV1Packet(0x18, [
        ...encodeUint64(0),
        ...encodeInt32(312304200),
        ...encodeInt32(1214737000),
        ...encodeInt32(128400),
        ...encodeUint16(120),
        ...encodeUint16(180),
        ...encodeUint16(1250),
        ...encodeUint16(8600),
        0x03,
        18,
      ]),
      peer: '127.0.0.1:14550',
    })

    eventHandler?.({
      type: 'packet',
      size: 36,
      payloadHex: encodeMavlinkV1Packet(0x20, [
        ...encodeInt32(0),
        ...encodeFloat32(120.4),
        ...encodeFloat32(-45.2),
        ...encodeFloat32(-43.2),
        ...encodeFloat32(12.3),
        ...encodeFloat32(3.4),
        ...encodeFloat32(0.4),
      ]),
      peer: '127.0.0.1:14550',
    })

    eventHandler?.({
      type: 'packet',
      size: 20,
      payloadHex: encodeMavlinkV1Packet(0xf2, [
        ...encodeInt32(312300100),
        ...encodeInt32(1214733200),
        ...encodeInt32(35200),
      ]),
      peer: '127.0.0.1:14550',
    })

    eventHandler?.({
      type: 'packet',
      size: 43,
      payloadHex: encodeMavlinkV1Packet(0x93, [
        ...encodeInt32(0),
        ...encodeInt32(0),
        ...encodeInt16(2500),
        ...encodeUint16(3800),
        ...encodeUint16(3810),
        ...encodeUint16(3790),
        ...encodeUint16(3800),
        ...encodeUint16(3795),
        ...encodeUint16(3805),
        ...encodeUint16(0xffff),
        ...encodeUint16(0xffff),
        ...encodeUint16(0xffff),
        ...encodeUint16(0xffff),
        ...encodeInt16(1120),
         0, 0, 0, 74,
      ]),
      peer: '127.0.0.1:14550',
    })

    eventHandler?.({
      type: 'packet',
      size: 10,
      payloadHex: encodeMavlinkV1Packet(0x2a, [...encodeUint16(3)]),
      peer: '127.0.0.1:14550',
    })

    eventHandler?.({
      type: 'packet',
      size: 10,
      payloadHex: encodeMavlinkV1Packet(0x2e, [...encodeUint16(3)]),
      peer: '127.0.0.1:14550',
    })

    eventHandler?.({
      type: 'packet',
      size: 28,
      payloadHex: encodeMavlinkV1Packet(0x4a, [
        ...encodeFloat32(14.8),
        ...encodeFloat32(12.6),
        ...encodeFloat32(43.2),
        ...encodeFloat32(-0.4),
        ...encodeInt16(86),
        ...encodeUint16(42),
      ]),
      peer: '127.0.0.1:14550',
    })

    eventHandler?.({
      type: 'packet',
      size: 34,
      payloadHex: encodeMavlinkV1Packet(0xc1, [
        ...encodeFloat32(0.18),
        ...encodeFloat32(0.24),
        ...encodeFloat32(0.11),
        ...encodeFloat32(0.08),
        ...encodeFloat32(0.15),
        ...encodeUint16(0x0400),
        ...encodeFloat32(0.2),
      ]),
      peer: '127.0.0.1:14550',
    })

    eventHandler?.({
      type: 'packet',
      size: 34,
      payloadHex: encodeMavlinkV1Packet(0x3e, [
        ...encodeFloat32(4.2),
        ...encodeFloat32(-1.5),
        ...encodeFloat32(-3.4),
        ...encodeFloat32(1.1),
        ...encodeFloat32(5.6),
        ...encodeInt16(84),
        ...encodeInt16(88),
        ...encodeUint16(142),
      ]),
      peer: '127.0.0.1:14550',
    })

    eventHandler?.({
      type: 'packet',
      size: 33,
      payloadHex: encodeMavlinkV1Packet(0x16, [
        ...encodeFloat32(4.2),
        ...encodeUint16(1284),
        ...encodeUint16(641),
        ...Array.from(new TextEncoder().encode('CONTROL.ROLL_P')).slice(0, 16),
        ...Array.from({
          length: 16 - Array.from(new TextEncoder().encode('CONTROL.ROLL_P')).slice(0, 16).length,
        }).map(() => 0x00),
        0x09,
      ]),
      peer: '127.0.0.1:14550',
    })

    expect(harness.getState().vehicle.mode).toBe('AUTO')
    expect(harness.getState().vehicle.armState).toBe('ARMED')
    expect(harness.getState().power.voltage).toBe(22.8)
    expect(harness.getState().power.current).toBe(11.2)
    expect(harness.getState().power.remainingPercent).toBe(74)
    expect(harness.getState().flight.relativeAltitude).toBeCloseTo(43.2, 2)
    expect(harness.getState().flight.groundSpeed).toBeCloseTo(12.6, 2)
    expect(harness.getState().flight.verticalSpeed).toBeCloseTo(-0.4, 2)
    expect(harness.getState().flight.headingDeg).toBe(86)
    expect(harness.getState().gps.lat).toBe(31.23042)
    expect(harness.getState().gps.lon).toBe(121.4737)
    expect(harness.getState().gps.track.at(-1)).toMatchObject({
      lat: 31.23042,
      lon: 121.4737,
    })
    expect(harness.getState().gps.satellites).toBe(18)
    expect(harness.getState().vehicle.gpsLabel).toBe('3D FIX / 18 sats')
    expect(harness.getState().gps.homeValid).toBe(true)
    expect(harness.getState().gps.homeDistanceM).toBeCloseTo(128.6, 1)
    expect(harness.getState().flight.rollDeg).toBeCloseTo(5.73, 2)
    expect(harness.getState().flight.pitchDeg).toBeCloseTo(-2.86, 2)
    expect(harness.getState().flight.yawDeg).toBeCloseTo(85.94, 2)
    expect(harness.getState().mission.currentWaypointId).toBe('wp-4')
    expect(harness.getState().mission.activeCommand).toBe('Hold inspection line')
    expect(harness.getState().mission.progressPercent).toBe(50)
    expect(harness.getState().vehicle.missionStatus).toBe('Reached WAYPOINT 4')
    expect(harness.getState().mission.waypoints[3]?.status).toBe('complete')
    expect(harness.getState().timeline[0]?.text).toBe('Mission item reached: waypoint 4')
    expect(harness.getState().timeline[0]?.level).toBe('good')
    expect(
      harness.getState().timeline.some((entry) => entry.text === '[mavlink] EKF variance warning'),
    ).toBe(true)
    expect(harness.getState().vtol.airspeed).toBeCloseTo(14.8, 2)
    expect(harness.getState().flight.verticalSpeed).toBeCloseTo(-0.4, 2)
    expect(harness.getState().power.cellsLabel).toBe('6S telemetry')
    expect(harness.getState().vehicle.batteryLabel).toBe('22.8V / 74%')
    expect(harness.getState().diagnostics.estimatorHealth).toBe('GPS glitch')
    expect(harness.getState().diagnostics.overallHealth).toBe('watch')
    expect(harness.getState().mission.guidance.navBearingDeg).toBe(84)
    expect(harness.getState().mission.guidance.targetBearingDeg).toBe(88)
    expect(harness.getState().mission.guidance.waypointDistanceM).toBe(142)
    expect(harness.getState().mission.guidance.navRollDeg).toBeCloseTo(4.2, 2)
    expect(harness.getState().mission.guidance.crossTrackErrorM).toBeCloseTo(5.6, 2)
    expect(harness.getState().parameterGroups[0]?.records[0]?.value).toBe('4.20')
    expect(harness.getState().parameterGroups[0]?.records[0]?.source).toBe('Vehicle telemetry')
    expect(harness.getState().parameterHighlights[0]?.value).toBe('4.20')
    expect(harness.getState().parameterSyncPercent).toBe(50)
    expect(
      harness
        .getState()
        .diagnostics.failsafes.find((flag) => flag.name === 'Estimator divergence'),
    ).toMatchObject({
      state: 'watch',
      detail: 'GPS glitch flag active in EKF status report.',
    })
    expect(harness.getState().console.logs.some((entry) => entry.source === 'udp')).toBe(true)
    expect(harness.getState().console.logs[0]?.source).toBe('udp')
  })

  it('records autopilot capabilities and semantic freshness from telemetry events', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
      transport,
    })
    const harness = createStateHarness()

    adapter.start(harness.sink)

    eventHandler?.({
      type: 'heartbeat',
      mode: 'AUTO MISSION',
      armState: 'DISARMED',
      mavType: 20,
    })
    eventHandler?.({
      type: 'autopilotVersion',
      firmwareLabel: 'FW 1.10.0',
      boardLabel: 'board 0x12345678 / ABCD:0123',
      vendorId: 0xabcd,
      productId: 0x0123,
      capabilitiesHex: '0x0000000000002026',
      flightCustomVersion: 'FMT-2026',
    })
    eventHandler?.({
      type: 'radioStatus',
      rssi: 72,
      remoteRssi: 68,
      noise: 12,
      remoteNoise: 14,
      txBuffer: 8,
      rxErrors: 0,
      fixedCount: 4,
    })

    expect(harness.getState().capabilities.autopilotVersionReceived).toBe(true)
    expect(harness.getState().capabilities.capabilityBitsHex).toBe('0x0000000000002026')
    expect(harness.getState().capabilities.hasMissionInt).toBe(true)
    expect(harness.getState().capabilities.hasParamFloat).toBe(true)
    expect(harness.getState().capabilities.hasFtp).toBe(true)
    expect(harness.getState().capabilities.hasMavlink2).toBe(true)
    expect(typeof harness.getState().messageFreshness.autopilotVersion).toBe('number')
    expect(typeof harness.getState().messageFreshness.radioStatus).toBe('number')
    expect(harness.getState().vehicle.mavType).toBe(20)
    expect(harness.getState().vehicle.mavTypeLabel).toContain('VTOL')
  })

  it('records recent VTOL command ack outcomes for transition gating', () => {
    let eventHandler: ((event: MavlinkTelemetryEvent) => void) | undefined

    const transport: MavlinkTelemetryTransport = {
      connect: vi.fn((_config, onEvent) => {
        eventHandler = onEvent
      }),
      disconnect: vi.fn(),
    }

    const adapter = createMavlinkTelemetryAdapter({
      config: {
        label: 'UDP 14550',
        protocol: 'udp',
        endpoint: '127.0.0.1:14550',
      },
      transport,
    })
    const harness = createStateHarness()

    harness.sink.pushUpdate((state) => ({
      ...state,
      vehicleActionFeedback: {
        ...state.vehicleActionFeedback,
        actionId: 'vtol-transition',
      },
    }))

    adapter.start(harness.sink)
    eventHandler?.({ type: 'commandAck', command: 3000, result: 2 })

    expect(harness.getState().vtol.lastAckAttempt.actionId).toBe('vtol-transition')
    expect(harness.getState().vtol.lastAckAttempt.result).toBe('denied')
    expect(typeof harness.getState().vtol.lastAckAttempt.at).toBe('number')
  })
})

describe('MAVLink session liveness', () => {
  it('requires heartbeat, ages it, and degrades a silent link', async () => {
    vi.useFakeTimers()
    let receive!: (event: MavlinkTelemetryEvent) => void
    const transport: MavlinkTelemetryTransport = { connect: (_c, cb) => { receive = cb; cb({ type: 'status', status: 'connected' }) }, disconnect: () => { receive({ type: 'status', status: 'disconnected' }) } }
    const harness = createStateHarness()
    const adapter = createMavlinkTelemetryAdapter({ config: { label: 'test', protocol: 'udp', endpoint: 'test' }, transport })
    try {
      adapter.start(harness.sink)
      expect(harness.getState().link.telemetryStable).toBe(false)
      receive({ type: 'heartbeat', mode: 'MANUAL', armState: 'DISARMED', mavType: 2 })
      await vi.advanceTimersByTimeAsync(2000)
      expect(harness.getState().vehicle.heartbeatAgeMs).toBeGreaterThanOrEqual(2000)
      expect(harness.getState().link.telemetryStable).toBe(true)
      await vi.advanceTimersByTimeAsync(4000)
      expect(harness.getState().link.sessionState).toBe('degraded')
      expect(harness.getState().link.telemetryStable).toBe(false)
      expect(harness.getState().link.vehicleDiscoveryState).toBe('stale')
      adapter.stop()
      const stopped = harness.getState()
      await vi.advanceTimersByTimeAsync(10000)
      receive({ type: 'heartbeat', mode: 'AUTO', armState: 'ARMED', mavType: 2 })
      expect(harness.getState()).toBe(stopped)
    } finally { adapter.stop(); vi.useRealTimers() }
  })
  it('degrades when an open socket never receives its first heartbeat', async () => {
    vi.useFakeTimers()
    const harness = createStateHarness()
    const adapter = createMavlinkTelemetryAdapter({ config: { label: 'test', protocol: 'udp', endpoint: 'test' }, transport: {
      connect: (_c, cb) => cb({ type: 'status', status: 'connected' }), disconnect: () => {},
    } })
    try { adapter.start(harness.sink); await vi.advanceTimersByTimeAsync(6000); expect(harness.getState().link.sessionState).toBe('degraded') }
    finally { adapter.stop(); vi.useRealTimers() }
  })
})
