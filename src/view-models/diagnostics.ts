import { resolveTelemetryConfigForLink } from '../services/telemetryProfiles'
import type { GroundStationState, Tone } from '../types/ground-station'
import { hasEkfStatus, hasPowerStatus, hasRadioStatus, hasSysStatus } from './capabilities'

type TruthSource = 'live' | 'derived' | 'unsupported'

interface TruthMetric {
  label: string
  value: string
  source: TruthSource
  detail: string
  stale?: boolean
}

function getSettingEntryValue(state: GroundStationState, name: string, fallback = '') {
  return state.settings.entries.find((entry) => entry.name === name)?.value ?? fallback
}

function formatTransportLabel(linkLabel: string) {
  if (linkLabel === 'CUAV WLink WiFi') {
    return 'UDP / WiFi'
  }

  if (linkLabel === 'Telemetry Radio') {
    return 'Serial / Radio'
  }

  if (linkLabel === 'USB Flight Controller') {
    return 'Serial / USB'
  }

  if (linkLabel === 'QEMU Simulation' || linkLabel === 'TCP Relay 5760') {
    return 'TCP / QEMU'
  }

  return 'Custom link'
}

function formatRadioMetric(value: number) {
  return value > 0 ? String(value) : '--'
}

function formatClockSyncLabel(state: GroundStationState) {
  if (!state.link.timeSyncActive) {
    return 'awaiting'
  }

  return `${state.link.timeSyncSkewMs} ms skew`
}

function formatRailVoltage(value: number) {
  return value > 0 ? `${value.toFixed(2)} V` : 'Not reported'
}

export function buildDiagnosticsTruthModel(state: GroundStationState, now = Date.now()) {
  const hasLiveCpu = hasSysStatus(state, now)
  const hasLivePower = hasPowerStatus(state, now)
  const hasLiveEstimator = hasEkfStatus(state, now)

  const healthMetrics: TruthMetric[] = [
    {
      label: 'Latency',
      value: `${state.diagnostics.dataLatencyMs} ms`,
      source: 'derived',
      detail: 'Ground-station/runtime latency derived from link timing and RTT, not a direct firmware health field.',
    },
    {
      label: 'CPU',
      value: hasLiveCpu ? `${state.diagnostics.cpuLoadPercent}%` : 'Awaiting SYS_STATUS',
      source: 'live',
      stale: !hasLiveCpu,
      detail: hasLiveCpu
        ? 'Live CPU load from SYS_STATUS.'
        : 'CPU load is only trustworthy when fresh SYS_STATUS telemetry is present.',
    },
    {
      label: 'Memory',
      value: 'Unsupported',
      source: 'unsupported',
      detail: 'This Ground Station path does not receive live memory telemetry from firmware/backend yet.',
    },
    {
      label: 'Storage',
      value: 'Unsupported',
      source: 'unsupported',
      detail: 'This Ground Station path does not receive live storage telemetry from firmware/backend yet.',
    },
  ]

  return {
    estimatorLabel: hasLiveEstimator ? state.diagnostics.estimatorHealth : 'Estimator awaiting EKF_STATUS',
    systemHealthNotes: [
      {
        title: 'Overall health summary',
        body: `${state.diagnostics.overallHealth} is currently a Ground Station summary that mixes live telemetry with app-derived status; treat the KPI chips below as the source-of-truth breakdown.`,
      },
      {
        title: 'Estimator truth',
        body: hasLiveEstimator
          ? `${state.diagnostics.estimatorHealth} is backed by fresh EKF status telemetry.`
          : 'Estimator health is unavailable until fresh EKF_STATUS telemetry is received.',
      },
    ],
    healthMetrics,
    failsafeNotes: [
      {
        title: 'Live-backed subset',
        body: hasLiveEstimator
          ? 'Estimator divergence is backed by fresh EKF status; link condition is also grounded by current telemetry session state.'
          : 'Link condition is grounded by telemetry session state, but estimator divergence needs fresh EKF_STATUS before it is trustworthy.',
      },
      {
        title: 'Ground-station derived subset',
        body: 'Link-loss and transition caution style summaries are derived from heartbeat freshness, RTT, ACK state, and runtime policy inside the Ground Station.',
      },
      {
        title: 'Unsupported today',
        body: 'Battery, actuator saturation, and the remaining canned failsafe rows are not yet authoritative firmware-backed failsafe exports on this page.',
      },
    ],
    sensorNotes: [
      {
        title: 'Live-backed subset',
        body: hasLivePower
          ? `Logic rail ${formatRailVoltage(state.diagnostics.logicRailVoltageV)}, servo rail ${formatRailVoltage(state.diagnostics.servoRailVoltageV)}, and power flags ${state.diagnostics.powerFlagsLabel} are live POWER_STATUS telemetry.`
          : 'Only the power rail subset is wired live here, and it is currently awaiting fresh POWER_STATUS telemetry.',
      },
      {
        title: 'Ground-station derived subset',
        body: 'The runtime/transport cards summarize link health, clock sync, and command routing from the Ground Station runtime rather than a firmware sensor inventory.',
      },
      {
        title: 'Unsupported today',
        body: 'Per-sensor IMU, magnetometer, barometer, and GPS inventory rows shown previously were seeded placeholders rather than authoritative live health records.',
      },
    ],
  }
}

function describeLinkHealth(state: GroundStationState, isActive: boolean): Tone {
  if (!isActive) {
    return 'neutral'
  }

  if (
    state.link.sessionState === 'connected' &&
    state.link.telemetryStable &&
    state.link.vehicleDiscoveryState === 'discovered'
  ) {
    return 'good'
  }

  if (state.link.sessionState === 'connected') {
    return 'info'
  }

  if (state.link.sessionState === 'connecting') {
    return 'info'
  }

  return 'warn'
}

export function buildTransportPathSummary(state: GroundStationState) {
  const primaryLink = getSettingEntryValue(state, 'Primary Link', state.vehicle.linkLabel)
  const shellBridge = getSettingEntryValue(state, 'Shell Bridge', 'not configured')
  const radioStatusAvailable = hasRadioStatus(state)

  const visibleLinks = state.settings.links.filter((link) => link !== 'Future DroneCAN Bridge')

  const cards = visibleLinks.map((linkLabel) => {
    const config = resolveTelemetryConfigForLink(linkLabel, state.settings)
    const isActive = linkLabel === primaryLink
    const isShellBridge = linkLabel === shellBridge
    const tone = describeLinkHealth(state, isActive)

    const endpointDetail =
      config?.protocol === 'serial'
        ? `${config.endpoint} @ ${config.baudRate ?? 0}`
        : config?.endpoint ?? 'No endpoint configured'

    const statusLabel = isActive
      ? state.link.sessionState
      : isShellBridge
        ? 'shell bridge'
        : 'standby'

    const detail = isActive
      ? state.link.lastError
        ? `Active route reported ${state.link.lastError}.`
        : state.link.vehicleDiscoveryState !== 'discovered'
          ? `Transport is connected and waiting for vehicle heartbeat discovery (${state.link.vehicleDiscoveryState}).`
        : radioStatusAvailable
          ? `Active route with local/remote RSSI ${formatRadioMetric(state.link.radioRssi)}/${formatRadioMetric(state.link.radioRemoteRssi)}, noise ${formatRadioMetric(state.link.radioNoise)}/${formatRadioMetric(state.link.radioRemoteNoise)}, and tx buffer ${state.link.radioTxBuffer}%.`
          : 'Active route is healthy, but this firmware has not reported RADIO_STATUS on the current link.'
      : isShellBridge
        ? 'Reserved for console and engineering shell traffic.'
        : 'Configured and ready for operator activation.'

    return {
      label: linkLabel,
      transport: formatTransportLabel(linkLabel),
      endpointDetail,
      statusLabel,
      tone,
      active: isActive,
      shellBridge: isShellBridge,
      detail,
    }
  })

  const notes = [
    {
      title: 'Primary telemetry route',
      body: `${primaryLink} is the current telemetry source. The active session is ${state.link.sessionState} and vehicle discovery is ${state.link.vehicleDiscoveryState}.`,
    },
    {
      title: 'Shell bridge',
      body: `${shellBridge} is reserved for console, syscmd, and shell-driven engineering work.`,
    },
      {
        title: 'Field path coverage',
        body: 'The transport surface now treats CUAV WLink WiFi, telemetry radio, USB direct, and QEMU simulation TCP as operator-visible first-class paths.',
      },
      {
        title: 'Radio health',
        body: radioStatusAvailable
          ? `Latest radio status reports RSSI ${formatRadioMetric(state.link.radioRssi)}/${formatRadioMetric(state.link.radioRemoteRssi)}, noise ${formatRadioMetric(state.link.radioNoise)}/${formatRadioMetric(state.link.radioRemoteNoise)}, tx buffer ${state.link.radioTxBuffer}%, errors ${state.link.radioRxErrors}, fixed ${state.link.radioFixedCount}.`
          : 'RADIO_STATUS is not reported by this firmware on the current telemetry route, so RSSI and modem noise metrics are unavailable.',
      },
    ]

  return { cards, notes }
}

export function buildCommandRoutingSummary(state: GroundStationState) {
  const primaryLink = getSettingEntryValue(state, 'Primary Link', state.vehicle.linkLabel)
  const shellBridge = getSettingEntryValue(state, 'Shell Bridge', 'not configured')
  const fallbackChain = ['CUAV WLink WiFi', 'QEMU Simulation', 'Telemetry Radio', 'USB Flight Controller']
    .filter((label, index, array) => array.indexOf(label) === index)
    .filter((label) => state.settings.links.includes(label))

  const routeOrder = [
    primaryLink,
    ...fallbackChain.filter((label) => label !== primaryLink),
  ]

  const activeRouteDetail = resolveTelemetryConfigForLink(primaryLink, state.settings)
  const activeRouteValue =
    activeRouteDetail?.protocol === 'serial'
      ? `${activeRouteDetail.endpoint} @ ${activeRouteDetail.baudRate ?? 0}`
      : activeRouteDetail?.endpoint ?? 'Unresolved endpoint'

  const notes = [
    {
      title: 'Vehicle action / mission / parameter path',
      body: `${primaryLink} is attempted first for write-back traffic. If that route is unavailable, the command stack walks the fallback order shown here.`,
    },
    {
      title: 'Fallback order',
      body: routeOrder.join(' -> '),
    },
    {
      title: 'Current route pressure',
      body:
        state.link.ackPending > 0
          ? `${state.link.ackPending} acknowledgements are still in flight, so new writes should be staged carefully.`
          : 'No write-back acknowledgements are pending right now.',
    },
    {
      title: 'Clock sync',
      body: state.link.timeSyncActive
        ? `Backend TIMESYNC reports approximately ${state.link.timeSyncSkewMs} ms skew against the active vehicle clock.`
        : 'No backend TIMESYNC sample has been accepted yet for the active route.',
    },
  ]

  return {
    metrics: [
      { label: 'Primary write route', value: primaryLink },
      { label: 'Resolved endpoint', value: activeRouteValue },
      { label: 'Shell bridge', value: shellBridge },
      { label: 'ACK queue', value: String(state.link.ackPending) },
    ],
    notes,
  }
}

export function buildTransportRecoveryPlaybook(state: GroundStationState) {
  const primaryLink = getSettingEntryValue(state, 'Primary Link', state.vehicle.linkLabel)
  const shellBridge = getSettingEntryValue(state, 'Shell Bridge', 'not configured')
  const lastError = state.link.lastError || 'No active error reported.'

  const linkSpecificStep =
    primaryLink === 'CUAV WLink WiFi'
      ? 'Verify the WLink module is powered, the laptop is on the expected network, and the UDP endpoint matches the WiFi bridge output.'
      : primaryLink === 'Telemetry Radio'
        ? 'Verify the radio modem is present on the configured serial port, the baud rate matches the air unit, and no other app is holding the port.'
        : primaryLink === 'USB Flight Controller'
          ? 'Verify the flight controller USB device enumerated correctly, the selected serial node exists, and the configured baud rate matches the FC console path.'
        : primaryLink === 'QEMU Simulation'
          ? 'Verify the QEMU simulator is running, the simulator TCP server is listening on 127.0.0.1:5760, and the ground station is using the QEMU simulation profile.'
          : 'Verify the relay host and port are reachable from the workstation and that the TCP relay process is running.'

  const fallbackAdvice =
    shellBridge === primaryLink
      ? `The shell bridge is sharing ${primaryLink}, so pause heavy shell sessions if telemetry is unstable.`
      : `If ${primaryLink} remains unstable, move engineering shell traffic to ${shellBridge} and switch the primary telemetry route.`

  const notes = [
    {
      title: 'Latest failure signal',
      body: lastError,
    },
    {
      title: 'Primary path recovery',
      body: linkSpecificStep,
    },
    {
      title: 'Operator fallback',
      body: fallbackAdvice,
    },
  ]

  const metrics = [
    { label: 'Primary Link', value: primaryLink },
    { label: 'State', value: state.link.sessionState },
    { label: 'Reconnect', value: `${state.link.reconnectAttempt}` },
    { label: 'Shell Bridge', value: shellBridge },
  ]

  return {
    tone:
      state.link.sessionState === 'connected' && state.link.telemetryStable
        ? 'good'
        : state.link.sessionState === 'connecting'
          ? 'info'
          : 'warn',
    label:
      state.link.sessionState === 'connected' && state.link.telemetryStable
        ? 'Recovery playbook on standby'
        : `Recovery guidance for ${primaryLink}`,
    metrics,
    notes,
  }
}

export function buildRuntimeIntegritySummary(state: GroundStationState) {
  const tone: Tone =
    !state.link.telemetryStable ||
    state.link.packetLossPercent > 2 ||
    state.rcActuator.rcLinkState === 'degraded' ||
    state.vehicleActionFeedback.status === 'pending'
      ? 'warn'
      : 'good'

  const notes = [
    {
      title: 'Telemetry path',
      body: state.link.telemetryStable
        ? state.link.vehicleDiscoveryState === 'discovered'
          ? 'Telemetry transport is stable and a vehicle heartbeat is live on the active link.'
          : 'Telemetry transport is stable, but the app is still waiting for vehicle heartbeat discovery.'
        : `Telemetry degraded with ${state.link.packetLossPercent.toFixed(1)}% packet loss and ${state.link.roundTripMs} ms RTT.`,
    },
    {
      title: 'Clock discipline',
      body: state.link.timeSyncActive
        ? `Vehicle clock skew is currently reported at ${state.link.timeSyncSkewMs} ms and boot time is ${state.link.fcBootTimeMs} ms.`
        : 'Clock sync samples are not available yet; rely on transport RTT until TIMESYNC traffic appears.',
    },
    {
      title: 'Vehicle action queue',
      body:
        state.vehicleActionFeedback.status === 'pending'
          ? state.vehicleActionFeedback.label
          : 'No vehicle action is waiting on ACK or state confirmation.',
    },
    {
      title: 'Control surface',
      body:
        state.rcActuator.rcLinkState === 'healthy'
          ? `RC link healthy and outputs are ${state.rcActuator.outputsEnabled ? 'enabled' : 'standing by'}.`
          : `RC link degraded while outputs are ${state.rcActuator.outputsEnabled ? 'enabled' : 'in standby'}.`,
    },
  ]

  return {
    tone,
    label: tone === 'good' ? 'Runtime integrity nominal' : 'Runtime integrity needs attention',
    metrics: [
      { label: 'Telemetry', value: state.link.telemetryStable ? 'stable' : 'degraded' },
      { label: 'Vehicle', value: state.link.vehicleDiscoveryState },
      { label: 'RTT', value: `${state.link.roundTripMs} ms` },
      { label: 'Packet Loss', value: `${state.link.packetLossPercent.toFixed(1)}%` },
      { label: 'Pending ACK', value: String(state.link.ackPending) },
      { label: 'Clock Sync', value: formatClockSyncLabel(state) },
    ],
    notes,
  }
}

export function buildBoardRuntimeMetadata(state: GroundStationState) {
  const shellBridge = getSettingEntryValue(state, 'Shell Bridge', 'not configured')
  const primaryLink = getSettingEntryValue(state, 'Primary Link', state.vehicle.linkLabel)
  const boardTarget = state.settings.activeProfile.includes('s1') ? 'sieon/s1' : 'custom target'
  const airframeProfile = state.vehicle.vtolState.includes('Fixwing')
    ? 'VTOL transition stack'
    : 'VTOL multicopter stack'
  const powerStatusAvailable = hasPowerStatus(state)

  return {
    metrics: [
      { label: 'Target', value: boardTarget },
      { label: 'Profile', value: state.settings.activeProfile },
      { label: 'Primary Link', value: primaryLink },
      { label: 'Firmware', value: state.vehicle.firmwareLabel },
      { label: 'Recorder', value: state.recorderState },
      { label: 'Clock Sync', value: formatClockSyncLabel(state) },
    ],
    notes: [
      {
        title: 'Firmware baseline',
        body: `Ground station assumptions are aligned to ${boardTarget} and ${state.vehicle.vehicleName}.`,
      },
      {
        title: 'Shell bridge',
        body: `${shellBridge} is reserved for console and syscmd engineering paths.`,
      },
      {
        title: 'Vehicle runtime',
        body: `${airframeProfile} with ${state.vehicle.mode} active, ${state.vehicle.readiness.toLowerCase()} readiness, and ${state.vehicle.boardLabel}.`,
      },
      {
        title: 'Vehicle clock',
        body: state.link.fcUnixTimeValid
          ? `${state.link.fcUnixTimeLabel}; boot time ${state.link.fcBootTimeMs} ms.`
          : `Boot time ${state.link.fcBootTimeMs} ms. Vehicle UTC has not been reported yet.`,
      },
      {
        title: 'Power rails',
        body: powerStatusAvailable
          ? `Logic rail ${formatRailVoltage(state.diagnostics.logicRailVoltageV)}, servo rail ${formatRailVoltage(state.diagnostics.servoRailVoltageV)}, flags ${state.diagnostics.powerFlagsLabel}.`
          : 'POWER_STATUS is not reported by this firmware on the current telemetry route, so rail voltages and power flags are unavailable.',
      },
      {
        title: 'Mission + parameter state',
        body: `${state.missionSyncLabel}; parameter sync ${state.parameterSyncPercent}%.`,
      },
    ],
  }
}
