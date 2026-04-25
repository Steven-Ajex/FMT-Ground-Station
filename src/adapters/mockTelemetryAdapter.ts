import type {
  ActuatorOutput,
  ConsoleLogEntry,
  GroundStationState,
  ParameterGroupSection,
  ParameterRecord,
  RcChannel,
} from '../types/ground-station'
import type {
  GroundStationTelemetryAdapter,
  GroundStationTelemetrySink,
} from './telemetryAdapter'

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function pad2(value: number) {
  return value.toString().padStart(2, '0')
}

function makeTimeLabel(date: Date) {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}

function rotateTimelineMessage(tick: number) {
  const templates = [
    {
      level: 'info' as const,
      text: 'Telemetry stream refreshed and vehicle state cache updated.',
    },
    {
      level: 'good' as const,
      text: 'Heartbeat stable and GPS quality remains within nominal range.',
    },
    {
      level: 'warn' as const,
      text: 'Minor packet loss detected on the active link; monitoring continues.',
    },
    {
      level: 'info' as const,
      text: 'Parameter cache remains synchronized with the vehicle.',
    },
  ]

  return templates[tick % templates.length]
}

function rotateConsoleMessage(tick: number) {
  const templates = [
    {
      level: 'info' as const,
      source: 'console',
      text: 'Heartbeat and shell link remain responsive.',
    },
    {
      level: 'debug' as const,
      source: 'mcn',
      text: 'Streaming ins_output and control_output topics to monitor.',
    },
    {
      level: 'warn' as const,
      source: 'syscmd',
      text: 'Actuator test command blocked while safety gate is asserted.',
    },
    {
      level: 'info' as const,
      source: 'param',
      text: 'Parameter cache refresh completed without mismatch.',
    },
  ]

  return templates[tick % templates.length]
}

function updateParameterGroupValue(
  state: GroundStationState,
  groupName: string,
  recordName: string,
  nextValue: string,
  nextStatus: ParameterRecord['status'],
  nextSource: string,
): ParameterGroupSection[] {
  return state.parameterGroups.map((group) => {
    if (group.name !== groupName) {
      return group
    }

    return {
      ...group,
      records: group.records.map((record) =>
        record.name === recordName
          ? {
              ...record,
              value: nextValue,
              status: nextStatus,
              source: nextSource,
            }
          : record,
      ),
    }
  })
}

function buildMockStateUpdater(nextTick: number) {
  return (state: GroundStationState): GroundStationState => {
    const wave = Math.sin(nextTick / 4)
    const slowWave = Math.cos(nextTick / 9)
    const fasterWave = Math.sin(nextTick / 2.5)

    const heartbeatAgeMs = clamp(48 + Math.round(Math.abs(fasterWave) * 70), 35, 180)
    const packetLossPercent = clamp(
      Number((0.3 + Math.abs(slowWave) * 1.1).toFixed(1)),
      0.1,
      3.5,
    )
    const roundTripMs = clamp(Math.round(36 + Math.abs(wave) * 24), 28, 95)
    const ackPending = nextTick % 9 === 0 ? 3 : nextTick % 5 === 0 ? 1 : 0
    const satellites = clamp(17 + Math.round(slowWave * 2), 14, 21)

    const voltage = Number((22.6 + slowWave * 0.22).toFixed(1))
    const current = Number((10.8 + Math.abs(wave) * 1.6).toFixed(1))
    const remainingPercent = clamp(74 - Math.floor(nextTick / 18), 61, 74)

    const rollDeg = Number((wave * 4.4).toFixed(1))
    const pitchDeg = Number((slowWave * -2.6).toFixed(1))
    const yawDeg = (86 + nextTick * 2) % 360
    const headingDeg = yawDeg
    const groundSpeed = Number((11.8 + Math.abs(wave) * 2.4).toFixed(1))
    const verticalSpeed = Number((Math.sin(nextTick / 5) * 0.9).toFixed(1))
    const relativeAltitude = Number((43.2 + Math.sin(nextTick / 10) * 1.4).toFixed(1))

    const gpsLat = Number((31.23042 + wave * 0.00012).toFixed(5))
    const gpsLon = Number((121.4737 + slowWave * 0.00015).toFixed(5))
    const gpsAlt = Number((128.4 + Math.cos(nextTick / 8) * 0.8).toFixed(1))

    const mode =
      nextTick % 20 > 14 ? 'AUTO LOITER' : nextTick % 13 > 9 ? 'OFFBOARD' : 'POSCTL'
    const armState = nextTick % 24 > 18 ? 'ARMED' : 'STANDBY'
    const telemetryStable = packetLossPercent < 1.8
    const hoverThro = (0.54 + Math.sin(nextTick / 7) * 0.02).toFixed(2)
    const baroTrust = (0.62 + Math.cos(nextTick / 6) * 0.04).toFixed(2)
    const cruiseSpeed = (18 + Math.sin(nextTick / 8) * 0.5).toFixed(1)

    const freshEvent = rotateTimelineMessage(nextTick)
    const date = new Date()
    const newEvent = {
      id: `evt-${nextTick}`,
      time: makeTimeLabel(date),
      level: freshEvent.level,
      text: freshEvent.text,
    }
    const consoleTemplate = rotateConsoleMessage(nextTick)
    const newConsoleLog: ConsoleLogEntry = {
      id: `console-${nextTick}`,
      time: makeTimeLabel(date),
      level: consoleTemplate.level,
      source: consoleTemplate.source,
      text: consoleTemplate.text,
    }

    const parameterGroups = updateParameterGroupValue(
      {
        ...state,
        parameterGroups: updateParameterGroupValue(
          {
            ...state,
            parameterGroups: state.parameterGroups,
          },
          'INS',
          'BARO_TRUST',
          baroTrust,
          'volatile',
          'Estimator adaptive',
        ),
      },
      'CONTROL',
      'HOVER_THRO',
      hoverThro,
      'volatile',
      'Estimator learn',
    ).map((group) =>
      group.name === 'FMS'
        ? {
            ...group,
            records: group.records.map((record) =>
              record.name === 'CRUISE_SPEED'
                ? {
                    ...record,
                    value: cruiseSpeed,
                    status: 'default',
                    source: 'Vehicle default',
                  } satisfies ParameterRecord
                : record,
            ),
          } satisfies ParameterGroupSection
        : group,
    )

    const activeWaypointIndex = 3 + (nextTick % 3)
    const missionWaypoints = state.mission.waypoints.map((waypoint) => {
      if (waypoint.index < activeWaypointIndex) {
        return {
          ...waypoint,
          status: 'complete' as const,
          etaSec: 0,
        }
      }

      if (waypoint.index === activeWaypointIndex) {
        return {
          ...waypoint,
          status: 'active' as const,
          etaSec: clamp(42 - (nextTick % 12) * 3, 12, 42),
        }
      }

      return {
        ...waypoint,
        status: 'queued' as const,
        etaSec: waypoint.etaSec + (nextTick % 5) * 2,
      }
    })

    const currentWaypoint =
      missionWaypoints.find((waypoint) => waypoint.status === 'active') ??
      missionWaypoints[0]
    const vtolPhase = nextTick % 24
    const transitionState =
      vtolPhase >= 16
        ? ('forward' as const)
        : vtolPhase >= 6 && vtolPhase <= 9
          ? ('backward' as const)
          : ('idle' as const)
    const currentVtolMode =
      transitionState === 'forward'
        ? ('Transition Forward' as const)
        : transitionState === 'backward'
          ? ('Transition Backward' as const)
          : vtolPhase > 9 && vtolPhase < 16
            ? ('Fixwing' as const)
            : ('Multicopter' as const)
    const expectedVtolMode =
      currentVtolMode === 'Fixwing' || transitionState === 'forward'
        ? ('Fixwing' as const)
        : ('Multicopter' as const)
    const transitionProgressPercent =
      transitionState === 'idle'
        ? currentVtolMode === 'Fixwing'
          ? 100
          : 10
        : transitionState === 'forward'
          ? clamp(30 + (vtolPhase - 16) * 9, 0, 100)
          : clamp(25 + (vtolPhase - 6) * 18, 0, 100)
    const checkpoints = state.vtol.checkpoints.map((checkpoint, index) => ({
      ...checkpoint,
      status:
        index === 0
          ? ('complete' as const)
          : index === 1
            ? transitionState === 'forward'
              ? ('active' as const)
              : currentVtolMode === 'Fixwing'
                ? ('complete' as const)
                : ('queued' as const)
            : index === 2
              ? currentVtolMode === 'Fixwing'
                ? ('complete' as const)
                : transitionState === 'forward'
                  ? ('active' as const)
                  : ('queued' as const)
              : transitionState === 'backward'
                ? ('active' as const)
                : currentVtolMode === 'Multicopter'
                  ? ('queued' as const)
                  : ('complete' as const),
    }))
    const sensors = state.diagnostics.sensors.map((sensor) => {
      const updateHz = sensor.name.includes('IMU')
        ? 800 + Math.round(Math.sin(nextTick / 3) * 15)
        : sensor.name.includes('Mag')
          ? 100 + Math.round(Math.cos(nextTick / 6) * 4)
          : sensor.name.includes('Baro')
            ? 50 + Math.round(Math.sin(nextTick / 5) * 3)
            : 10 + Math.round(Math.cos(nextTick / 7))

      return {
        ...sensor,
        updateHz,
        state:
          sensor.name.includes('Baro') && Math.abs(wave) > 0.75
            ? ('warning' as const)
            : ('healthy' as const),
      }
    })
    const failsafes = state.diagnostics.failsafes.map((flag, index) => {
      if (index === 1) {
        return {
          ...flag,
          state: remainingPercent < 66 ? ('active' as const) : ('watch' as const),
        }
      }

      if (index === 3) {
        return {
          ...flag,
          state: transitionState === 'forward' ? ('watch' as const) : ('clear' as const),
        }
      }

      return {
        ...flag,
        state: 'clear' as const,
      }
    })
    const overallHealth =
      failsafes.some((flag) => flag.state === 'active')
        ? ('fault' as const)
        : failsafes.some((flag) => flag.state === 'watch') ||
            sensors.some((sensor) => sensor.state === 'warning')
          ? ('watch' as const)
          : ('healthy' as const)

    const rcWave = Math.sin(nextTick / 3.2)
    const throttleWave = Math.sin(nextTick / 5.4)
    const outputsEnabled = armState === 'ARMED'
    const rcChannels = state.rcActuator.rcChannels.map((channel) => {
      const normalized =
        channel.name === 'ROLL'
          ? Number((rcWave * 0.32).toFixed(2))
          : channel.name === 'PITCH'
            ? Number((Math.cos(nextTick / 4.1) * 0.24).toFixed(2))
            : channel.name === 'THROTTLE'
              ? Number((0.18 + (throttleWave + 1) * 0.22).toFixed(2))
              : channel.name === 'YAW'
                ? Number((Math.sin(nextTick / 6.2) * 0.16).toFixed(2))
                : channel.name === 'MODE'
                  ? Number(
                      (
                        mode === 'OFFBOARD'
                          ? 0.72
                          : mode === 'AUTO LOITER'
                            ? 0.56
                            : 0.38
                      ).toFixed(2),
                    )
                  : Number(
                      (
                        state.vehicle.vtolState === 'Multicopter' ? -0.24 : 0.26
                      ).toFixed(2),
                    )

      const base = channel.name === 'THROTTLE' ? 1000 : 1500
      const span = channel.name === 'THROTTLE' ? 1000 : 500

      return {
        ...channel,
        normalized,
        value: Math.round(base + normalized * span),
      } satisfies RcChannel
    })

    const actuatorOutputs = state.rcActuator.actuatorOutputs.map((output, index) => {
      const driverWave = Math.sin(nextTick / (3.3 + index * 0.35))
      const normalized = outputsEnabled
        ? Number((0.22 + Math.max(0, driverWave) * 0.48 + index * 0.01).toFixed(2))
        : Number((0.08 + index * 0.01).toFixed(2))

      return {
        ...output,
        normalized,
        value:
          output.bus === 'MAIN'
            ? Math.round(1000 + normalized * 1000)
            : Math.round(1500 + (normalized - 0.2) * 400),
        status: outputsEnabled
          ? normalized > 0.62
            ? 'limited'
            : 'armed'
          : 'standby',
      } satisfies ActuatorOutput
    })

    return {
      ...state,
      vehicle: {
        ...state.vehicle,
        discovered: true,
        mode,
        armState,
        vtolState: currentVtolMode,
        batteryLabel: `${voltage.toFixed(1)}V / ${remainingPercent}%`,
        gpsLabel: `3D FIX / ${satellites} sats`,
        heartbeatAgeMs,
      },
      flight: {
        rollDeg,
        pitchDeg,
        yawDeg,
        headingDeg,
        groundSpeed,
        verticalSpeed,
        relativeAltitude,
      },
      power: {
        voltage,
        current,
        remainingPercent,
        cellsLabel: remainingPercent > 67 ? '6S healthy' : '6S monitor',
      },
      gps: {
        ...state.gps,
        lat: gpsLat,
        lon: gpsLon,
        alt: gpsAlt,
        satellites,
      },
      waypointCount: missionWaypoints.length,
      mission: {
        ...state.mission,
        currentWaypointId: currentWaypoint.id,
        progressPercent: clamp(28 + activeWaypointIndex * 9 + (nextTick % 6), 0, 100),
        estimatedTimeMin: clamp(15 - activeWaypointIndex, 6, 15),
        activeCommand: currentWaypoint.action,
        waypoints: missionWaypoints,
      },
      rcActuator: {
        ...state.rcActuator,
        rcLinkState: telemetryStable ? 'healthy' : 'degraded',
        inputMode:
          mode === 'OFFBOARD' ? 'offboard' : armState === 'ARMED' ? 'assisted' : 'manual',
        safetyGate: outputsEnabled ? 'Outputs enabled' : 'Standby interlock active',
        mixerState:
          state.vehicle.vtolState === 'Multicopter'
            ? 'VTOL hover mixer'
            : 'Fixed-wing surface mixer',
        outputsEnabled,
        rcChannels,
        actuatorOutputs,
      },
      console: {
        ...state.console,
        connectionState: telemetryStable ? (ackPending > 1 ? 'busy' : 'ready') : 'degraded',
        sessionStage: telemetryStable ? 'vehicle-ready' : 'offline',
        lastCommand:
          nextTick % 11 === 0
            ? 'mcn echo control_output'
            : nextTick % 7 === 0
              ? 'param show CONTROL'
              : 'status',
        ackState: ackPending > 0 ? 'pending' : 'ok',
        logs: [newConsoleLog, ...state.console.logs].slice(0, 8),
      },
      vtol: {
        ...state.vtol,
        currentMode: currentVtolMode,
        expectedMode: expectedVtolMode,
        transitionState,
        transitionProgressPercent,
        airspeed:
          currentVtolMode === 'Multicopter'
            ? Number((12.8 + Math.abs(wave) * 1.6).toFixed(1))
            : Number((18.4 + Math.abs(wave) * 4.2).toFixed(1)),
        pusherThrottle:
          currentVtolMode === 'Multicopter'
            ? Number((0.18 + Math.abs(wave) * 0.06).toFixed(2))
            : Number((0.46 + Math.abs(wave) * 0.18).toFixed(2)),
        transitionGate:
          transitionState === 'forward'
            ? 'Forward transition airspeed gate active'
            : transitionState === 'backward'
              ? 'Backward transition blending MC authority'
              : currentVtolMode === 'Fixwing'
                ? 'Fixed-wing cruise authority active'
                : 'Holding multicopter authority',
        checkpoints,
      },
      diagnostics: {
        ...state.diagnostics,
        overallHealth,
        estimatorHealth:
          telemetryStable && sensors.every((sensor) => sensor.state === 'healthy')
            ? 'Nominal'
            : 'Monitor residuals',
        dataLatencyMs: roundTripMs,
        cpuLoadPercent: clamp(34 + Math.round(Math.abs(wave) * 18), 28, 74),
        memoryPercent: clamp(52 + Math.round(Math.abs(slowWave) * 8), 48, 68),
        storagePercent: clamp(27 + Math.floor(nextTick / 22), 27, 39),
        sensors,
        failsafes,
      },
      link: {
        packetLossPercent,
        roundTripMs,
        ackPending,
        telemetryStable,
        sessionState: telemetryStable ? 'connected' : 'degraded',
        vehicleDiscoveryState: telemetryStable ? 'discovered' : 'stale',
        reconnectAttempt: telemetryStable ? 0 : 1,
        lastError: telemetryStable ? '' : 'Mock telemetry detected transient degradation.',
        radioRssi: 0,
        radioRemoteRssi: 0,
        radioNoise: 0,
        radioRemoteNoise: 0,
        radioTxBuffer: 0,
        radioRxErrors: 0,
        radioFixedCount: 0,
        timeSyncActive: false,
        timeSyncSkewMs: 0,
        fcBootTimeMs: nextTick * 1200,
        fcUnixTimeLabel: 'UTC unavailable',
        fcUnixTimeValid: false,
      },
      recorderState: nextTick % 16 > 12 ? 'Recording' : 'Recorder idle',
      parameterGroups,
      timeline: [newEvent, ...state.timeline].slice(0, 6),
    }
  }
}

export function createMockTelemetryAdapter(): GroundStationTelemetryAdapter {
  let intervalId: ReturnType<typeof globalThis.setInterval> | undefined
  let subscriberCount = 0
  let tick = 0
  let activeSink: GroundStationTelemetrySink | undefined

  return {
    id: 'mock-simulation',
    start(sink) {
      subscriberCount += 1
      activeSink = sink

      if (intervalId !== undefined) {
        return
      }

      intervalId = globalThis.setInterval(() => {
        tick += 1
        activeSink?.pushUpdate(buildMockStateUpdater(tick))
      }, 1200)
    },
    stop() {
      subscriberCount = Math.max(0, subscriberCount - 1)

      if (subscriberCount === 0 && intervalId !== undefined) {
        globalThis.clearInterval(intervalId)
        intervalId = undefined
        activeSink = undefined
      }
    },
  }
}

export const mockTelemetryAdapter = createMockTelemetryAdapter()
