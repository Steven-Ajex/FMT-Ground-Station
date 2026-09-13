import { useEffect, useMemo, useRef, useState, type SetStateAction } from 'react'
import type { Feature, FeatureCollection, GeoJsonProperties, Geometry, LineString, Point } from 'geojson'
import maplibregl, { NavigationControl, type LngLatBoundsLike, type Map } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

import { getMapBounds } from '../view-models/mapViewport'
import type { PlannedWaypoint } from '../view-models/missionPlanning'
import type { GroundStationState } from '../types/ground-station'
import {
  resolveMissionMapInsertAfterWaypoint,
  selectMissionWaypoint,
  shouldAllowDirectWaypointDrag,
  shouldShowMissionWaypointHoverActions,
  type MissionWaypointAction,
  type MissionWaypointActionId,
} from '../view-models/mission'
import { buildMapSourceSummary } from '../view-models/settings'
import { buildAircraftMarkerSvgString } from './aircraftMarkerAsset'

const MAP_VEHICLE_ICON_ID = 'fmt-vehicle-aircraft'

function ensureVehicleAircraftImage(map: Map) {
  if (map.hasImage(MAP_VEHICLE_ICON_ID)) return

  const svg = buildAircraftMarkerSvgString({ tone: 'info', size: 72 })
  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  const img = new Image(72, 72)
  img.onload = () => {
    if (!map.hasImage(MAP_VEHICLE_ICON_ID)) {
      try {
        map.addImage(MAP_VEHICLE_ICON_ID, img, { pixelRatio: 2 })
      } catch {
        // map may have been disposed before the image loaded; ignore.
      }
    }
  }
  img.src = dataUrl
}

interface MissionGeoMapProps {
  state: GroundStationState
  planningMode?: PlanningMode
  onPlanningModeChange?: (mode: PlanningMode) => void
  patternPreview?: PlannedWaypoint[]
  onPatternCenterPick?: (lat: number, lon: number) => void
  fitRequest?: number
  selectedWaypointId: string
  selectedWaypointIds?: string[]
  focusWaypointRequest?: {
    waypointId: string
    nonce: number
  } | null
  onSelectWaypoint?: (waypointId: string) => void
  onToggleWaypointSelection?: (waypointId: string) => void
  onSetWaypointSelection?: (waypointIds: string[]) => void
  onOpenWaypointContextMenu?: (waypointId: string, x: number, y: number) => void
  hoverWaypointActions?: MissionWaypointAction[]
  onHoverWaypointAction?: (actionId: MissionWaypointActionId, waypointId: string) => void
  selectableWaypoints?: boolean
  planningEnabled?: boolean
  onAddWaypointAt?: (afterWaypointId: string, lat: number, lon: number) => void
  onMoveWaypointTo?: (waypointId: string, lat: number, lon: number) => void
  onMoveWaypointSelectionTo?: (waypointIds: string[], lat: number, lon: number) => void
  className?: string
  compact?: boolean
  vehiclePositionAvailable?: boolean
  defaultFollowVehicle?: boolean
  showStatusBar?: boolean
  showMissionOverlay?: boolean
  showToolsPanel?: boolean
  showControls?: boolean
  showSourceBadge?: boolean
  showNavigationControl?: boolean
}

export type PlanningMode =
  | 'browse'
  | 'place-pattern'
  | 'add-after'
  | 'insert-on-route'
  | 'move-selected'
  | 'move-selection'
  | 'box-select'

interface SegmentTarget {
  startWaypointId: string
  startLabel: string
  endLabel: string
  coordinates: Array<[number, number]>
}

interface DragPreview {
  waypointId: string
  lat: number
  lon: number
}

interface SelectionBox {
  left: number
  top: number
  width: number
  height: number
}

interface HoverWaypointActionsState {
  waypointId: string
  left: number
  top: number
}

const SOURCE_PATTERN = 'mission-pattern-preview'
const SOURCE_ROUTE = 'mission-route'
const SOURCE_TRAIL = 'mission-trail'
const SOURCE_GUIDANCE = 'mission-guidance'
const SOURCE_HEADING = 'mission-heading'
const SOURCE_WAYPOINTS = 'mission-waypoints'
const SOURCE_VEHICLE = 'mission-vehicle'
const SOURCE_VEHICLE_NOSE = 'mission-vehicle-nose'
const SOURCE_HOME = 'mission-home'
const SOURCE_SEGMENT_PREVIEW = 'mission-segment-preview'

function buildRasterStyle(tileUrl: string) {
  return {
    version: 8,
    // Provide a glyphs URL so symbol layers with text-font can resolve
    // font glyphs without error. Without this the raster-only style has
    // no glyph source and MapLibre logs non-fatal errors on every frame
    // that tries to render a text label (waypoint indices, vehicle label,
    // home label). The MapLibre demo endpoint is used as a fallback; it
    // is only reached when the app has an internet connection. When
    // offline, the map still renders – glyphs simply show a blank glyph.
    glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
    sources: {
      basemap: {
        type: 'raster',
        tiles: [tileUrl],
        tileSize: 256,
        attribution: 'Map data contributors',
      },
    },
    layers: [
      {
        id: 'basemap',
        type: 'raster',
        source: 'basemap',
      },
    ],
  } as const
}

function buildMapStyle(state: GroundStationState) {
  const mapSource = buildMapSourceSummary(state)

  if (mapSource.sourceMode === 'Offline Tiles' && mapSource.offlineTileUrl.trim()) {
    return buildRasterStyle(mapSource.offlineTileUrl.trim())
  }

  if (mapSource.sourceMode === 'Custom Style' && mapSource.styleUrl.trim()) {
    return mapSource.styleUrl.trim()
  }

  return buildRasterStyle('https://tile.openstreetmap.org/{z}/{x}/{y}.png')
}

function createLineFeature(
  coordinates: Array<[number, number]>,
  properties: Record<string, unknown> = {},
): Feature<LineString, GeoJsonProperties> {
  return {
    type: 'Feature',
    properties,
    geometry: {
      type: 'LineString',
      coordinates,
    },
  }
}

function createPointFeature(
  id: string,
  coordinates: [number, number],
  properties: Record<string, unknown>,
): Feature<Point, GeoJsonProperties> {
  return {
    type: 'Feature',
    id,
    properties,
    geometry: {
      type: 'Point',
      coordinates,
    },
  }
}

function createEmptyCollection(): FeatureCollection<Geometry, GeoJsonProperties> {
  return {
    type: 'FeatureCollection',
    features: [],
  }
}

function distanceToSegmentSquared(
  point: [number, number],
  start: [number, number],
  end: [number, number],
) {
  const [px, py] = point
  const [x1, y1] = start
  const [x2, y2] = end
  const dx = x2 - x1
  const dy = y2 - y1

  if (dx === 0 && dy === 0) {
    return (px - x1) ** 2 + (py - y1) ** 2
  }

  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)))
  const projectionX = x1 + t * dx
  const projectionY = y1 + t * dy
  return (px - projectionX) ** 2 + (py - projectionY) ** 2
}

function findNearestMissionSegment(
  state: GroundStationState,
  lat: number,
  lon: number,
): SegmentTarget | null {
  const waypoints = state.mission.waypoints
  if (waypoints.length < 2) {
    return null
  }

  let bestMatch: SegmentTarget | null = null
  let bestDistance = Number.POSITIVE_INFINITY

  for (let index = 0; index < waypoints.length - 1; index += 1) {
    const start = waypoints[index]
    const end = waypoints[index + 1]
    if (!start || !end) {
      continue
    }

    const distance = distanceToSegmentSquared(
      [lon, lat],
      [start.lon, start.lat],
      [end.lon, end.lat],
    )

    if (distance < bestDistance) {
      bestDistance = distance
      bestMatch = {
        startWaypointId: start.id,
        startLabel: `${start.type} ${start.index}`,
        endLabel: `${end.type} ${end.index}`,
        coordinates: [
          [start.lon, start.lat],
          [end.lon, end.lat],
        ],
      }
    }
  }

  return bestMatch
}


function getWaypointSelectionBounds(
  waypoints: GroundStationState['mission']['waypoints'],
  selectedWaypointIds: string[],
): LngLatBoundsLike | null {
  const selectedWaypoints = waypoints.filter((waypoint) => selectedWaypointIds.includes(waypoint.id))
  if (selectedWaypoints.length === 0) {
    return null
  }

  if (selectedWaypoints.length === 1) {
    const waypoint = selectedWaypoints[0]
    if (!waypoint) {
      return null
    }

    return [
      [waypoint.lon, waypoint.lat],
      [waypoint.lon, waypoint.lat],
    ]
  }

  const lons = selectedWaypoints.map((waypoint) => waypoint.lon)
  const lats = selectedWaypoints.map((waypoint) => waypoint.lat)

  return [
    [Math.min(...lons), Math.min(...lats)],
    [Math.max(...lons), Math.max(...lats)],
  ]
}

function projectWaypointActionsPosition(map: Map, waypoint: GroundStationState['mission']['waypoints'][number]) {
  const point = map.project([waypoint.lon, waypoint.lat])
  return {
    left: point.x + 18,
    top: point.y - 18,
  }
}

function clampHoverActionsPosition(position: { left: number; top: number }) {
  return {
    left: Math.max(12, position.left),
    top: Math.max(12, position.top),
  }
}

function buildGeoCollections(
  state: GroundStationState,
  selectedWaypointId: string,
  selectedWaypointIds: string[],
  dragPreview?: DragPreview | null,
  segmentPreview?: SegmentTarget | null,
) {
  const selectedWaypoint = selectMissionWaypoint(state.mission, selectedWaypointId)

  const effectiveWaypoints = dragPreview
    ? state.mission.waypoints.map((waypoint) =>
        waypoint.id === dragPreview.waypointId
          ? { ...waypoint, lat: dragPreview.lat, lon: dragPreview.lon }
          : waypoint,
      )
    : state.mission.waypoints

  const effectiveSelectedWaypoint =
    effectiveWaypoints.find((waypoint) => waypoint.id === selectedWaypoint.id) ?? selectedWaypoint
  const effectiveActiveWaypoint =
    effectiveWaypoints.find((waypoint) => waypoint.id === state.mission.currentWaypointId) ??
    effectiveSelectedWaypoint

  const routeCoordinates = effectiveWaypoints.map((waypoint) => [waypoint.lon, waypoint.lat] as [number, number])
  const trailCoordinates = state.gps.track.map((point) => [point.lon, point.lat] as [number, number])

  const waypointFeatures = effectiveWaypoints.map((waypoint) =>
    createPointFeature(waypoint.id, [waypoint.lon, waypoint.lat], {
      id: waypoint.id,
      label: String(waypoint.index),
      status: waypoint.status,
      selected: waypoint.id === effectiveSelectedWaypoint.id,
      bulkSelected: selectedWaypointIds.includes(waypoint.id),
      title: `${waypoint.type} ${waypoint.index}`,
    }),
  )

  const vehicleFeature = createPointFeature('vehicle', [state.gps.lon, state.gps.lat], {
    label: 'V',
    headingDeg: state.flight.headingDeg,
  })

  const vehicleNoseFeature = createPointFeature('vehicle-nose', [state.gps.lon, state.gps.lat], {
    headingDeg: state.flight.headingDeg,
  })

  const homeFeature =
    state.gps.homeValid && state.gps.homeLon != null && state.gps.homeLat != null
      ? createPointFeature('home', [state.gps.homeLon, state.gps.homeLat], {
          label: 'H',
        })
      : null

  const headingLength = 0.00065
  // Compass bearing (0° = North, clockwise) → math angle (0° = East, CCW).
  const headingRadians = ((90 - state.flight.headingDeg) * Math.PI) / 180

  const guidanceCoordinates =
    effectiveActiveWaypoint != null
      ? ([
          [state.gps.lon, state.gps.lat],
          [effectiveActiveWaypoint.lon, effectiveActiveWaypoint.lat],
        ] as Array<[number, number]>)
      : []

  const headingCoordinates: Array<[number, number]> = [
    [state.gps.lon, state.gps.lat],
    [
      state.gps.lon + Math.cos(headingRadians) * headingLength,
      state.gps.lat + Math.sin(headingRadians) * headingLength,
    ],
  ]

  return {
    route: {
      type: 'FeatureCollection',
      features: routeCoordinates.length >= 2 ? [createLineFeature(routeCoordinates)] : [],
    } satisfies FeatureCollection<Geometry, GeoJsonProperties>,
    trail: {
      type: 'FeatureCollection',
      features: trailCoordinates.length >= 2 ? [createLineFeature(trailCoordinates)] : [],
    } satisfies FeatureCollection<Geometry, GeoJsonProperties>,
    guidance: {
      type: 'FeatureCollection',
      features: guidanceCoordinates.length >= 2 ? [createLineFeature(guidanceCoordinates)] : [],
    } satisfies FeatureCollection<Geometry, GeoJsonProperties>,
    heading: {
      type: 'FeatureCollection',
      features: [createLineFeature(headingCoordinates)],
    } satisfies FeatureCollection<Geometry, GeoJsonProperties>,
    waypoints: {
      type: 'FeatureCollection',
      features: waypointFeatures,
    } satisfies FeatureCollection<Geometry, GeoJsonProperties>,
    vehicle: {
      type: 'FeatureCollection',
      features: [vehicleFeature],
    } satisfies FeatureCollection<Geometry, GeoJsonProperties>,
    vehicleNose: {
      type: 'FeatureCollection',
      features: [vehicleNoseFeature],
    } satisfies FeatureCollection<Geometry, GeoJsonProperties>,
    home: {
      type: 'FeatureCollection',
      features: homeFeature ? [homeFeature] : [],
    } satisfies FeatureCollection<Geometry, GeoJsonProperties>,
    segmentPreview: {
      type: 'FeatureCollection',
      features: segmentPreview ? [createLineFeature(segmentPreview.coordinates)] : [],
    } satisfies FeatureCollection<Geometry, GeoJsonProperties>,
  }
}

function ensureSource(map: Map, id: string, data: FeatureCollection<Geometry, GeoJsonProperties>) {
  const existing = map.getSource(id) as maplibregl.GeoJSONSource | undefined
  if (existing) {
    existing.setData(data)
    return
  }

  map.addSource(id, {
    type: 'geojson',
    data,
  })
}

function fitMissionBounds(map: Map, state: GroundStationState, vehiclePositionAvailable = true, preview: PlannedWaypoint[] = []) {
  const bounds = getMapBounds(state, vehiclePositionAvailable, preview)
  if (!bounds) {
    if (!vehiclePositionAvailable) return
    map.easeTo({
      center: [state.gps.lon, state.gps.lat],
      zoom: 15,
      duration: 650,
    })
    return
  }

  map.fitBounds(bounds, {
    padding: 42,
    duration: 650,
    maxZoom: 17,
  })
}

function ensureLayers(map: Map) {
  if (!map.getLayer('mission-pattern-line')) {
    map.addLayer({ id: 'mission-pattern-line', type: 'line', source: SOURCE_PATTERN,
      filter: ['==', '$type', 'LineString'], paint: { 'line-color': '#f5b54a', 'line-width': 3, 'line-dasharray': [2, 2] } })
    map.addLayer({ id: 'mission-pattern-points', type: 'circle', source: SOURCE_PATTERN,
      filter: ['==', '$type', 'Point'], paint: { 'circle-radius': 4, 'circle-color': '#f5b54a', 'circle-stroke-width': 1.5, 'circle-stroke-color': '#25313c' } })
  }
  if (!map.getLayer('mission-route-line')) {
    map.addLayer({
      id: 'mission-route-line',
      type: 'line',
      source: SOURCE_ROUTE,
      paint: {
        'line-color': '#60a5fa',
        'line-width': 3,
        'line-opacity': 0.95,
      },
    })
  }

  if (!map.getLayer('mission-trail-line')) {
    map.addLayer({
      id: 'mission-trail-line',
      type: 'line',
      source: SOURCE_TRAIL,
      paint: {
        'line-color': '#22d3ee',
        'line-width': 2.5,
        'line-opacity': 0.82,
      },
    })
  }

  if (!map.getLayer('mission-guidance-line')) {
    map.addLayer({
      id: 'mission-guidance-line',
      type: 'line',
      source: SOURCE_GUIDANCE,
      paint: {
        'line-color': '#f59e0b',
        'line-width': 2.5,
        'line-dasharray': [2, 2],
      },
    })
  }

  if (!map.getLayer('mission-heading-line')) {
    map.addLayer({
      id: 'mission-heading-line',
      type: 'line',
      source: SOURCE_HEADING,
      paint: {
        'line-color': '#7dd3fc',
        'line-width': 1.2,
        'line-opacity': 0.5,
        'line-dasharray': [2, 2],
      },
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
    })
  }

  if (!map.getLayer('mission-segment-preview-line')) {
    map.addLayer({
      id: 'mission-segment-preview-line',
      type: 'line',
      source: SOURCE_SEGMENT_PREVIEW,
      paint: {
        'line-color': '#f8fafc',
        'line-width': 4,
        'line-opacity': 0.75,
        'line-dasharray': [0.8, 1.2],
      },
    })
  }

  if (!map.getLayer('mission-waypoints-circle')) {
    map.addLayer({
      id: 'mission-waypoints-circle',
      type: 'circle',
      source: SOURCE_WAYPOINTS,
      paint: {
        'circle-radius': [
          'case',
          ['boolean', ['get', 'selected'], false],
          12,
          ['boolean', ['get', 'bulkSelected'], false],
          11,
          ['==', ['get', 'status'], 'active'],
          10,
          8,
        ],
        'circle-color': [
          'match',
          ['get', 'status'],
          'complete',
          '#22c55e',
          'active',
          '#f59e0b',
          '#60a5fa',
        ],
        'circle-stroke-color': [
          'case',
          ['boolean', ['get', 'selected'], false],
          '#e2e8f0',
          ['boolean', ['get', 'bulkSelected'], false],
          '#93c5fd',
          '#e2e8f0',
        ],
        'circle-stroke-width': [
          'case',
          ['boolean', ['get', 'bulkSelected'], false],
          2.4,
          1.5,
        ],
      },
    })
  }

  if (!map.getLayer('mission-waypoints-label')) {
    map.addLayer({
      id: 'mission-waypoints-label',
      type: 'symbol',
      source: SOURCE_WAYPOINTS,
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Open Sans Semibold', 'Arial Unicode MS Bold'],
        'text-size': 12,
      },
      paint: {
        'text-color': '#0f172a',
      },
    })
  }

  if (!map.getLayer('mission-vehicle-halo')) {
    map.addLayer({
      id: 'mission-vehicle-halo',
      type: 'circle',
      source: SOURCE_VEHICLE,
      paint: {
        'circle-radius': 26,
        'circle-color': 'rgba(14, 165, 233, 0.22)',
        'circle-stroke-color': 'rgba(125, 211, 252, 0.7)',
        'circle-stroke-width': 1.5,
        'circle-blur': 0.25,
      },
    })
  }

  ensureVehicleAircraftImage(map)

  if (!map.getLayer('mission-vehicle-aircraft')) {
    map.addLayer({
      id: 'mission-vehicle-aircraft',
      type: 'symbol',
      source: SOURCE_VEHICLE_NOSE,
      layout: {
        'icon-image': MAP_VEHICLE_ICON_ID,
        'icon-size': 0.95,
        'icon-rotate': ['get', 'headingDeg'],
        'icon-rotation-alignment': 'map',
        'icon-pitch-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    })
  }

  if (!map.getLayer('mission-vehicle-label')) {
    map.addLayer({
      id: 'mission-vehicle-label',
      type: 'symbol',
      source: SOURCE_VEHICLE,
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
        'text-size': 10,
        'text-offset': [0, 1.7],
        'text-allow-overlap': true,
      },
      paint: {
        'text-color': '#e2e8f0',
        'text-halo-color': '#0f172a',
        'text-halo-width': 1.1,
      },
    })
  }

  if (!map.getLayer('mission-home-circle')) {
    map.addLayer({
      id: 'mission-home-circle',
      type: 'circle',
      source: SOURCE_HOME,
      paint: {
        'circle-radius': 10,
        'circle-color': '#fde68a',
        'circle-stroke-color': '#7c2d12',
        'circle-stroke-width': 2,
      },
    })
  }

  if (!map.getLayer('mission-home-label')) {
    map.addLayer({
      id: 'mission-home-label',
      type: 'symbol',
      source: SOURCE_HOME,
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
        'text-size': 12,
      },
      paint: {
        'text-color': '#7c2d12',
      },
    })
  }
}

export function MissionGeoMap({
  state,
  planningMode: controlledPlanningMode,
  onPlanningModeChange,
  patternPreview = [],
  onPatternCenterPick,
  fitRequest = 0,
  selectedWaypointId,
  selectedWaypointIds = [],
  focusWaypointRequest = null,
  onSelectWaypoint,
  onToggleWaypointSelection,
  onSetWaypointSelection,
  onOpenWaypointContextMenu,
  hoverWaypointActions = [],
  onHoverWaypointAction,
  selectableWaypoints = false,
  planningEnabled = false,
  onAddWaypointAt,
  onMoveWaypointTo,
  onMoveWaypointSelectionTo,
  className = '',
  compact = false,
  defaultFollowVehicle = false,
  vehiclePositionAvailable = true,
  showStatusBar = true,
  showMissionOverlay = true,
  showControls = true,
  showToolsPanel = false,
  showSourceBadge = true,
  showNavigationControl = true,
}: MissionGeoMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<Map | null>(null)
  const didFitBoundsRef = useRef(false)
  const didFollowPositionRef = useRef(vehiclePositionAvailable)
  const clickHandlerBoundRef = useRef(false)
  const programmaticMoveRef = useRef(false)
  const draggingWaypointRef = useRef(false)
  const selectingBoxRef = useRef(false)
  const suppressMapClickRef = useRef(false)
  const hasStyleFallbackRef = useRef(false)
  const stateRef = useRef(state)
  const modeChangeRef = useRef(onPlanningModeChange)
  const patternCenterPickRef = useRef(onPatternCenterPick)
  const patternPreviewRef = useRef(patternPreview)
  const vehiclePositionAvailableRef = useRef(vehiclePositionAvailable)
  const showMissionOverlayRef = useRef(showMissionOverlay)
  const selectedWaypointIdsRef = useRef(selectedWaypointIds)
  const planningEnabledRef = useRef(planningEnabled)
  const planningModeRef = useRef<PlanningMode>('browse')
  const selectedWaypointIdRef = useRef(selectedWaypointId)
  const onSelectWaypointRef = useRef(onSelectWaypoint)
  const onSetWaypointSelectionRef = useRef(onSetWaypointSelection)
  const onOpenWaypointContextMenuRef = useRef(onOpenWaypointContextMenu)
  const onHoverWaypointActionRef = useRef(onHoverWaypointAction)
  const onAddWaypointAtRef = useRef(onAddWaypointAt)
  const onMoveWaypointToRef = useRef(onMoveWaypointTo)
  const onMoveWaypointSelectionToRef = useRef(onMoveWaypointSelectionTo)
  const [followVehicle, setFollowVehicle] = useState(defaultFollowVehicle)
  const [showTrail, setShowTrail] = useState(true)
  const [showRoute, setShowRoute] = useState(true)
  const [showGuidance, setShowGuidance] = useState(true)
  const [showHeading, setShowHeading] = useState(true)
  const [showTools, setShowTools] = useState(false)
  const [zoomLevel, setZoomLevel] = useState(15)
  const [internalPlanningMode, setInternalPlanningMode] = useState<PlanningMode>('browse')
  const planningMode = controlledPlanningMode ?? internalPlanningMode
  const setPlanningMode = (next: SetStateAction<PlanningMode>) => {
    const mode = typeof next === 'function' ? next(planningModeRef.current) : next
    planningModeRef.current = mode
    if (modeChangeRef.current) modeChangeRef.current(mode)
    else setInternalPlanningMode(mode)
  }
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null)
  const [segmentPreview, setSegmentPreview] = useState<SegmentTarget | null>(null)
  const [selectionBox, setSelectionBox] = useState<SelectionBox | null>(null)
  const [hoverWaypointActionsState, setHoverWaypointActions] = useState<HoverWaypointActionsState | null>(null)
  const [mapInitError, setMapInitError] = useState<string | null>(null)

  const mapStyle = useMemo(() => buildMapStyle(state), [state])
  const mapStyleKey = useMemo(() => JSON.stringify(mapStyle), [mapStyle])
  const mapSourceSummary = useMemo(() => buildMapSourceSummary(state), [state])
  const selectedWaypoint = useMemo(
    () => selectMissionWaypoint(state.mission, selectedWaypointId),
    [state.mission, selectedWaypointId],
  )
  const activeWaypoint = useMemo(
    () =>
      state.mission.waypoints.find((waypoint) => waypoint.id === state.mission.currentWaypointId) ??
      selectedWaypoint,
    [selectedWaypoint, state.mission.currentWaypointId, state.mission.waypoints],
  )
  const geoCollections = useMemo(
    () =>
      buildGeoCollections(
        state,
        selectedWaypointId,
        selectedWaypointIds,
        dragPreview,
        segmentPreview,
      ),
    [dragPreview, segmentPreview, selectedWaypointId, selectedWaypointIds, state],
  )
  const visibleCollections = useMemo(
    () => ({
      route: showRoute && showMissionOverlay ? geoCollections.route : createEmptyCollection(),
      trail: showTrail && vehiclePositionAvailable ? geoCollections.trail : createEmptyCollection(),
      guidance: showMissionOverlay && showGuidance && vehiclePositionAvailable ? geoCollections.guidance : createEmptyCollection(),
      heading: showHeading && vehiclePositionAvailable ? geoCollections.heading : createEmptyCollection(),
      waypoints: showMissionOverlay ? geoCollections.waypoints : createEmptyCollection(),
      vehicle: vehiclePositionAvailable ? geoCollections.vehicle : createEmptyCollection(),
      vehicleNose: vehiclePositionAvailable ? geoCollections.vehicleNose : createEmptyCollection(),
      home: vehiclePositionAvailable ? geoCollections.home : createEmptyCollection(),
      segmentPreview:
        planningMode === 'insert-on-route' ? geoCollections.segmentPreview : createEmptyCollection(),
    }),
    [geoCollections, planningMode, showGuidance, showHeading, showRoute, showTrail, vehiclePositionAvailable, showMissionOverlay],
  )

  const visibleCollectionsRef = useRef(visibleCollections)
  useEffect(() => { visibleCollectionsRef.current = visibleCollections }, [visibleCollections])

  const runProgrammaticMove = (callback: (map: Map) => void) => {
    const map = mapRef.current
    if (!map) {
      return
    }

    programmaticMoveRef.current = true
    callback(map)
    window.setTimeout(() => {
      programmaticMoveRef.current = false
    }, 750)
  }

  useEffect(() => {
    modeChangeRef.current = onPlanningModeChange
    patternCenterPickRef.current = onPatternCenterPick
    patternPreviewRef.current = patternPreview
  }, [onPlanningModeChange, onPatternCenterPick, patternPreview])

  useEffect(() => {
    if (fitRequest && mapRef.current) {
      fitMissionBounds(mapRef.current, stateRef.current, vehiclePositionAvailableRef.current, patternPreviewRef.current)
    }
  }, [fitRequest])

  useEffect(() => {
    stateRef.current = state
    vehiclePositionAvailableRef.current = vehiclePositionAvailable
    showMissionOverlayRef.current = showMissionOverlay
  }, [state, vehiclePositionAvailable, showMissionOverlay])

  useEffect(() => {
    selectedWaypointIdsRef.current = selectedWaypointIds
  }, [selectedWaypointIds])

  useEffect(() => {
    planningEnabledRef.current = planningEnabled
  }, [planningEnabled])

  useEffect(() => {
    planningModeRef.current = planningMode
  }, [planningMode])

  useEffect(() => {
    // Clear a stale drag preview only when switching to a mode that does NOT
    // allow direct waypoint drag. `browse` mode also supports dragging the
    // selected waypoint (see `shouldAllowDirectWaypointDrag`), so excluding it
    // here was causing a flicker loop: each mousemove set a new preview, then
    // this effect immediately nulled it, and the next mousemove set it again.
    if (
      dragPreview &&
      planningMode !== 'move-selected' &&
      planningMode !== 'browse'
    ) {
      setDragPreview(null)
    }
  }, [dragPreview, planningMode])

  useEffect(() => {
    if (planningMode !== 'insert-on-route' && segmentPreview) {
      setSegmentPreview(null)
    }
  }, [planningMode, segmentPreview])

  useEffect(() => {
    selectedWaypointIdRef.current = selectedWaypoint.id
  }, [selectedWaypoint.id])

  useEffect(() => {
    onSelectWaypointRef.current = onSelectWaypoint
  }, [onSelectWaypoint])

  useEffect(() => {
    onAddWaypointAtRef.current = onAddWaypointAt
  }, [onAddWaypointAt])

  useEffect(() => {
    onMoveWaypointToRef.current = onMoveWaypointTo
  }, [onMoveWaypointTo])

  useEffect(() => {
    onMoveWaypointSelectionToRef.current = onMoveWaypointSelectionTo
  }, [onMoveWaypointSelectionTo])

  useEffect(() => {
    onSetWaypointSelectionRef.current = onSetWaypointSelection
  }, [onSetWaypointSelection])

  useEffect(() => {
    onOpenWaypointContextMenuRef.current = onOpenWaypointContextMenu
  }, [onOpenWaypointContextMenu])

  useEffect(() => {
    onHoverWaypointActionRef.current = onHoverWaypointAction
  }, [onHoverWaypointAction])

  useEffect(() => {
    if (planningMode !== 'box-select' && selectionBox) {
      setSelectionBox(null)
    }
  }, [planningMode, selectionBox])

  useEffect(() => {
    if (!shouldShowMissionWaypointHoverActions(planningMode, hoverWaypointActionsState?.waypointId)) {
      setHoverWaypointActions(null)
    }
  }, [hoverWaypointActionsState?.waypointId, planningMode])

  useEffect(() => {
    if (!focusWaypointRequest) {
      return
    }

    const waypoint = state.mission.waypoints.find((item) => item.id === focusWaypointRequest.waypointId)
    if (!waypoint) {
      return
    }

    runProgrammaticMove((map) => {
      map.easeTo({
        center: [waypoint.lon, waypoint.lat],
        zoom: Math.max(map.getZoom(), 16),
        duration: 650,
      })
    })
  }, [focusWaypointRequest, state.mission.waypoints])

  useEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }

    // Defer map creation so WKWebView's GPU process has time to release the
    // WebGL context from any previously-mounted MissionGeoMap.  One rAF
    // (~16 ms) was insufficient; WKWebView cross-process GPU teardown can
    // take 200–400 ms, so we use a 500 ms timeout as a safe margin.
    let timerId: ReturnType<typeof setTimeout>
    let cleanupFn: (() => void) | undefined

    timerId = window.setTimeout(() => {
      if (!container.isConnected) {
        // Component unmounted before the timer fired – bail out.
        return
      }

      let map: Map
      try {
        map = new maplibregl.Map({
          container,
          style: mapStyle as never,
          center: vehiclePositionAvailableRef.current
            ? [stateRef.current.gps.lon, stateRef.current.gps.lat]
            : showMissionOverlayRef.current && stateRef.current.mission.waypoints[0]
              ? [stateRef.current.mission.waypoints[0].lon, stateRef.current.mission.waypoints[0].lat]
              : [0, 0],
          zoom: vehiclePositionAvailableRef.current || (showMissionOverlayRef.current && stateRef.current.mission.waypoints.length) ? 15 : 2,
          attributionControl: false,
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        console.error('[MissionGeoMap] failed to initialise MapLibre:', error)
        setMapInitError(message)
        return
      }

      map.on('error', (event) => {
        // maplibre raises non-fatal errors for transient issues (tile 404s,
        // source registration races, glyph misses). Log them but keep the UI
        // alive — the init-time try/catch above is what gates the fatal banner.
        const err = (event as { error?: unknown }).error
        console.error('[MissionGeoMap] maplibre runtime error:', err ?? event)
      })

      mapRef.current = map
      didFitBoundsRef.current = false
      clickHandlerBoundRef.current = false

      if (showNavigationControl) {
        map.addControl(new NavigationControl({ visualizePitch: false }), 'top-right')
      }
      map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')
      map.doubleClickZoom.disable()

    map.on('load', () => {
      ensureSource(map, SOURCE_PATTERN, createEmptyCollection())
      ensureSource(map, SOURCE_ROUTE, visibleCollectionsRef.current.route)
      ensureSource(map, SOURCE_TRAIL, visibleCollectionsRef.current.trail)
      ensureSource(map, SOURCE_GUIDANCE, visibleCollectionsRef.current.guidance)
      ensureSource(map, SOURCE_HEADING, visibleCollectionsRef.current.heading)
      ensureSource(map, SOURCE_WAYPOINTS, visibleCollectionsRef.current.waypoints)
      ensureSource(map, SOURCE_VEHICLE, visibleCollectionsRef.current.vehicle)
      ensureSource(map, SOURCE_VEHICLE_NOSE, visibleCollectionsRef.current.vehicleNose)
      ensureSource(map, SOURCE_HOME, visibleCollectionsRef.current.home)
      ensureSource(map, SOURCE_SEGMENT_PREVIEW, visibleCollectionsRef.current.segmentPreview)
      ensureLayers(map)

      if (!clickHandlerBoundRef.current) {
        map.on('click', 'mission-waypoints-circle', (event) => {
          if (planningModeRef.current === 'place-pattern' || event.originalEvent.detail > 1) return
          if (!selectableWaypoints || !onSelectWaypoint) {
            return
          }

          const feature = event.features?.[0]
          const waypointId = feature?.properties?.id
          if (typeof waypointId === 'string') {
            const originalEvent = event.originalEvent as MouseEvent | undefined
            const isMultiSelectGesture = Boolean(
              originalEvent?.metaKey || originalEvent?.ctrlKey || originalEvent?.shiftKey,
            )

            if (isMultiSelectGesture && onToggleWaypointSelection) {
              onToggleWaypointSelection(waypointId)
              onSelectWaypoint(waypointId)
              return
            }

            onSelectWaypoint(waypointId)
          }
        })

        map.on('contextmenu', 'mission-waypoints-circle', (event) => {
          const waypointId = event.features?.[0]?.properties?.id
          const originalEvent = event.originalEvent as MouseEvent | undefined

          if (typeof waypointId !== 'string' || !originalEvent) {
            return
          }

          originalEvent.preventDefault()
          suppressMapClickRef.current = true
          onSelectWaypointRef.current?.(waypointId)
          onOpenWaypointContextMenuRef.current?.(waypointId, originalEvent.clientX, originalEvent.clientY)
          window.setTimeout(() => {
            suppressMapClickRef.current = false
          }, 0)
        })

        map.on('mouseenter', 'mission-waypoints-circle', (event) => {
          const waypointId = event.features?.[0]?.properties?.id
          if (!selectableWaypoints || typeof waypointId !== 'string') {
            return
          }

          map.getCanvas().style.cursor = 'pointer'

          if (!shouldShowMissionWaypointHoverActions(planningModeRef.current, waypointId)) {
            return
          }

          const waypoint = stateRef.current.mission.waypoints.find((item) => item.id === waypointId)
          if (!waypoint) {
            return
          }

          setHoverWaypointActions({
            waypointId,
            ...clampHoverActionsPosition(projectWaypointActionsPosition(map, waypoint)),
          })
        })

        map.on('mousemove', 'mission-waypoints-circle', (event) => {
          const waypointId = event.features?.[0]?.properties?.id
          if (!selectableWaypoints || typeof waypointId !== 'string') {
            setHoverWaypointActions(null)
            return
          }

          if (!shouldShowMissionWaypointHoverActions(planningModeRef.current, waypointId)) {
            setHoverWaypointActions(null)
            return
          }

          const waypoint = stateRef.current.mission.waypoints.find((item) => item.id === waypointId)
          if (!waypoint) {
            setHoverWaypointActions(null)
            return
          }

          setHoverWaypointActions({
            waypointId,
            ...clampHoverActionsPosition(projectWaypointActionsPosition(map, waypoint)),
          })
        })

        map.on('mouseleave', 'mission-waypoints-circle', () => {
          map.getCanvas().style.cursor = ''
          setHoverWaypointActions(null)
        })

        map.on('mousedown', 'mission-waypoints-circle', (event) => {
          if (
            !planningEnabledRef.current ||
            !shouldAllowDirectWaypointDrag(
              planningModeRef.current,
              selectedWaypointIdRef.current,
              event.features?.[0]?.properties?.id,
            )
          ) {
            return
          }

          event.preventDefault()
          draggingWaypointRef.current = true
          suppressMapClickRef.current = true
          map.dragPan.disable()
          map.getCanvas().style.cursor = 'grabbing'

          const handleMove = (moveEvent: maplibregl.MapMouseEvent) => {
            setDragPreview({
              waypointId: selectedWaypointIdRef.current,
              lat: moveEvent.lngLat.lat,
              lon: moveEvent.lngLat.lng,
            })
          }

          const handleUp = (upEvent: maplibregl.MapMouseEvent) => {
            map.off('mousemove', handleMove)
            map.off('mouseup', handleUp)
            map.dragPan.enable()
            draggingWaypointRef.current = false
            map.getCanvas().style.cursor = 'crosshair'

            if (onMoveWaypointToRef.current) {
              onMoveWaypointToRef.current(
                selectedWaypointIdRef.current,
                upEvent.lngLat.lat,
                upEvent.lngLat.lng,
              )
            }

            setDragPreview(null)
            setPlanningMode('browse')
            window.setTimeout(() => {
              suppressMapClickRef.current = false
            }, 0)
          }

          map.on('mousemove', handleMove)
          map.on('mouseup', handleUp)
        })

        map.on('mousedown', (event) => {
          if (
            !planningEnabledRef.current ||
            planningModeRef.current !== 'box-select' ||
            event.originalEvent.button !== 0
          ) {
            return
          }

          const hitWaypoint = map.queryRenderedFeatures(event.point, {
            layers: ['mission-waypoints-circle'],
          })
          if (hitWaypoint.length > 0) {
            return
          }

          event.preventDefault()
          selectingBoxRef.current = true
          suppressMapClickRef.current = true
          map.dragPan.disable()
          map.getCanvas().style.cursor = 'crosshair'

          const startPoint = { x: event.point.x, y: event.point.y }
          setSelectionBox({
            left: startPoint.x,
            top: startPoint.y,
            width: 0,
            height: 0,
          })

          const handleMove = (moveEvent: maplibregl.MapMouseEvent) => {
            const left = Math.min(startPoint.x, moveEvent.point.x)
            const top = Math.min(startPoint.y, moveEvent.point.y)
            const width = Math.abs(moveEvent.point.x - startPoint.x)
            const height = Math.abs(moveEvent.point.y - startPoint.y)
            setSelectionBox({ left, top, width, height })
          }

          const handleUp = (upEvent: maplibregl.MapMouseEvent) => {
            map.off('mousemove', handleMove)
            map.off('mouseup', handleUp)
            map.dragPan.enable()
            selectingBoxRef.current = false
            map.getCanvas().style.cursor = planningModeRef.current === 'browse' ? '' : 'crosshair'

            const left = Math.min(startPoint.x, upEvent.point.x)
            const top = Math.min(startPoint.y, upEvent.point.y)
            const right = Math.max(startPoint.x, upEvent.point.x)
            const bottom = Math.max(startPoint.y, upEvent.point.y)

            const selectedFeatures = map.queryRenderedFeatures(
              [
                [left, top],
                [right, bottom],
              ],
              { layers: ['mission-waypoints-circle'] },
            )

            const selectedIds = Array.from(
              new Set(
                selectedFeatures
                  .map((feature) => feature.properties?.id)
                  .filter((waypointId): waypointId is string => typeof waypointId === 'string'),
              ),
            )

            if (selectedIds[0] && onSelectWaypointRef.current) {
              onSelectWaypointRef.current(selectedIds[0])
            }
            // Finish on the bulk-selection surface after updating the primary point.
            onSetWaypointSelectionRef.current?.(selectedIds)

            setSelectionBox(null)
            window.setTimeout(() => {
              suppressMapClickRef.current = false
            }, 0)
          }

          map.on('mousemove', handleMove)
          map.on('mouseup', handleUp)
        })

        clickHandlerBoundRef.current = true
      }

      map.on('dragstart', () => {
        if (!programmaticMoveRef.current) {
          setFollowVehicle(false)
        }
      })

      map.on('dblclick', (event) => {
        // Explicit-toolbar planners only insert through Add point; a double-click can finish pattern placement.
        if (modeChangeRef.current || planningModeRef.current !== 'browse') return
        if (!planningEnabledRef.current || !onAddWaypointAtRef.current || suppressMapClickRef.current) {
          return
        }

        const clickedWaypoint = map.queryRenderedFeatures(event.point, {
          layers: ['mission-waypoints-circle'],
        })

        if (clickedWaypoint.length > 0) {
          return
        }

        const anchorWaypointId = resolveMissionMapInsertAfterWaypoint(stateRef.current, event.lngLat.lat, event.lngLat.lng)

        if (!anchorWaypointId && stateRef.current.mission.waypoints.length > 0) return

        onAddWaypointAtRef.current(anchorWaypointId ?? '', event.lngLat.lat, event.lngLat.lng)

      })

      map.on('click', (event) => {
        if (!planningEnabledRef.current) {
          return
        }

        if (suppressMapClickRef.current) {
          return
        }

        if (planningModeRef.current === 'place-pattern') {
          patternCenterPickRef.current?.(event.lngLat.lat, event.lngLat.lng)
          return
        }
        const clickedWaypoint = map.queryRenderedFeatures(event.point, {
          layers: ['mission-waypoints-circle'],
        })
        if (clickedWaypoint.length > 0 || event.originalEvent.detail > 1) return

        if (planningModeRef.current === 'add-after' && onAddWaypointAtRef.current) {
          onAddWaypointAtRef.current(selectedWaypointIdRef.current, event.lngLat.lat, event.lngLat.lng)
          return
        }

        if (planningModeRef.current === 'insert-on-route' && onAddWaypointAtRef.current) {
          const nearestSegment =
            findNearestMissionSegment(stateRef.current, event.lngLat.lat, event.lngLat.lng) ?? segmentPreview
          if (nearestSegment) {
            onAddWaypointAtRef.current(
              nearestSegment.startWaypointId,
              event.lngLat.lat,
              event.lngLat.lng,
            )
          }
          return
        }

        if (planningModeRef.current === 'move-selection' && onMoveWaypointSelectionToRef.current) {
          onMoveWaypointSelectionToRef.current(
            selectedWaypointIdsRef.current,
            event.lngLat.lat,
            event.lngLat.lng,
          )
          setPlanningMode('browse')
          return
        }

        if (planningModeRef.current === 'move-selected' && onMoveWaypointToRef.current) {
          onMoveWaypointToRef.current(selectedWaypointIdRef.current, event.lngLat.lat, event.lngLat.lng)
          setPlanningMode('browse')
        }
      })

      map.on('mousemove', (event) => {
        if (!planningEnabledRef.current || planningModeRef.current !== 'insert-on-route') {
          return
        }

        setSegmentPreview(findNearestMissionSegment(stateRef.current, event.lngLat.lat, event.lngLat.lng))
      })

      map.on('mouseout', () => {
        if (planningModeRef.current === 'insert-on-route') {
          setSegmentPreview(null)
        }
      })

      map.on('zoomend', () => {
        setZoomLevel(Number(map.getZoom().toFixed(1)))
      })

      map.on('moveend', () => {
        setZoomLevel(Number(map.getZoom().toFixed(1)))
      })

      const bounds = getMapBounds(stateRef.current, vehiclePositionAvailableRef.current, [], showMissionOverlayRef.current)
      if (bounds && !didFitBoundsRef.current) {
        programmaticMoveRef.current = true
        map.fitBounds(bounds, {
          padding: 42,
          duration: 0,
          maxZoom: 17,
        })
        didFitBoundsRef.current = true
        setZoomLevel(Number(map.getZoom().toFixed(1)))
        window.setTimeout(() => {
          programmaticMoveRef.current = false
        }, 50)
      }

      window.requestAnimationFrame(() => {
        map.resize()
      })
    })

    const handleMapError = () => {
      if (hasStyleFallbackRef.current) {
        return
      }

      const currentSourceMode = buildMapSourceSummary(stateRef.current).sourceMode
      if (currentSourceMode === 'Online Streets') {
        return
      }

      hasStyleFallbackRef.current = true
      map.setStyle(buildRasterStyle('https://tile.openstreetmap.org/{z}/{x}/{y}.png') as never)
    }

    map.on('error', handleMapError)

    const resizeObserver = new ResizeObserver(() => {
      map.resize()
    })
    resizeObserver.observe(container)

    cleanupFn = () => {
      resizeObserver.disconnect()
      map.off('error', handleMapError)
      map.remove()
      mapRef.current = null
    }
    }, 500) // end setTimeout callback

    return () => {
      window.clearTimeout(timerId)
      cleanupFn?.()
    }
  }, [mapStyleKey, onSelectWaypoint, selectableWaypoints])

  useEffect(() => {
    const map = mapRef.current
    if (!map?.isStyleLoaded()) {
      return
    }

    map.getCanvas().style.cursor =
      draggingWaypointRef.current
        ? 'grabbing'
        : planningEnabled && planningMode !== 'browse'
          ? 'crosshair'
          : ''

    const previewCoordinates = patternPreview.map(point => [point.lon, point.lat] as [number, number])
    ensureSource(map, SOURCE_PATTERN, {
      type: 'FeatureCollection',
      features: previewCoordinates.length > 1
        ? [createLineFeature(previewCoordinates), ...previewCoordinates.map((point, index) => createPointFeature(`preview-${index}`, point, {}))]
        : [],
    })
    ensureSource(map, SOURCE_ROUTE, visibleCollections.route)
    ensureSource(map, SOURCE_TRAIL, visibleCollections.trail)
    ensureSource(map, SOURCE_GUIDANCE, visibleCollections.guidance)
    ensureSource(map, SOURCE_HEADING, visibleCollections.heading)
    ensureSource(map, SOURCE_WAYPOINTS, visibleCollections.waypoints)
    ensureSource(map, SOURCE_VEHICLE, visibleCollections.vehicle)
    ensureSource(map, SOURCE_VEHICLE_NOSE, visibleCollections.vehicleNose)
    ensureSource(map, SOURCE_HOME, visibleCollections.home)
    ensureSource(map, SOURCE_SEGMENT_PREVIEW, visibleCollections.segmentPreview)
    ensureLayers(map)
  }, [planningEnabled, planningMode, visibleCollections, patternPreview])

  useEffect(() => {
    if (!followVehicle || !vehiclePositionAvailable) {
      return
    }

    runProgrammaticMove((map) => {
      map.easeTo({
        center: [state.gps.lon, state.gps.lat],
        ...(!didFollowPositionRef.current ? { zoom: Math.max(map.getZoom(), 15) } : {}),
        duration: 550,
      })
      didFollowPositionRef.current = true
    })
  }, [followVehicle, state.gps.lat, state.gps.lon, vehiclePositionAvailable])

  const mapModeLabel =
    mapSourceSummary.sourceMode === 'Offline Tiles'
      ? 'Offline ready'
      : mapSourceSummary.sourceMode === 'Custom Style'
        ? 'Custom style'
        : 'Live tiles'
  const selectionCount = selectedWaypointIds.length
  const planningDetail =
    planningMode === 'add-after'
      ? `Double-click map to insert after WP ${selectedWaypoint.index}`
      : planningMode === 'insert-on-route'
        ? segmentPreview
          ? `Click to insert between ${segmentPreview.startLabel} and ${segmentPreview.endLabel}`
          : 'Move cursor over route to choose insert segment'
      : planningMode === 'box-select'
        ? 'Drag a rectangle to select a waypoint cluster'
      : planningMode === 'move-selection'
        ? selectionCount > 0
          ? `Click map to reposition ${selectionCount} selected waypoint(s)`
          : 'Select multiple waypoints to move them together'
      : planningMode === 'move-selected'
        ? `Drag or click map to move WP ${selectedWaypoint.index}`
        : `Hover a waypoint for quick add / duplicate / delete, drag it to move, or double-click the route to insert after the nearest segment`
  const statusItems = compact
    ? [
        {
          label: 'Active',
          value: activeWaypoint ? `${activeWaypoint.type} ${activeWaypoint.index}` : 'No mission target',
        },
        {
          label: 'Vehicle',
          value: vehiclePositionAvailable ? `${state.gps.lat.toFixed(5)}, ${state.gps.lon.toFixed(5)}` : 'Unavailable',
        },
        {
          label: 'Zoom',
          value: `${zoomLevel.toFixed(1)}x`,
        },
      ]
    : [
        {
          label: 'Active',
          value: activeWaypoint ? `${activeWaypoint.type} ${activeWaypoint.index}` : 'No mission target',
        },
        {
          label: 'Plan Mode',
          value: planningDetail,
        },
        {
          label: 'Selection',
          value: selectionCount > 0 ? `${selectionCount} waypoint(s)` : 'No bulk selection',
        },
        {
          label: 'Vehicle',
          value: vehiclePositionAvailable ? `${state.gps.lat.toFixed(5)}, ${state.gps.lon.toFixed(5)}` : 'Unavailable',
        },
        {
          label: 'Zoom',
          value: `${zoomLevel.toFixed(1)}x`,
        },
      ]

  return (
    <div
      className={`mission-geo-map-shell ${className} ${
        showNavigationControl ? '' : 'mission-geo-map-shell-hide-navigation'
      } ${showSourceBadge ? '' : 'mission-geo-map-shell-hide-badge'} ${
        showStatusBar ? '' : 'mission-geo-map-shell-hide-status'
      }`}
    >
      <div ref={containerRef} className="mission-geo-map" aria-label="Mission geographic map" />
      {mapInitError ? (
        <div className="mission-geo-map-error" role="alert">
          <strong>Map unavailable</strong>
          <p>{mapInitError}</p>
          <p>
            Source: {mapSourceSummary.sourceMode}
            {mapSourceSummary.sourceMode === 'Offline Tiles' ? ` → ${mapSourceSummary.offlineTileUrl}` : ''}
            {mapSourceSummary.sourceMode === 'Custom Style' ? ` → ${mapSourceSummary.styleUrl}` : ''}
          </p>
        </div>
      ) : null}
      {selectionBox ? (
        <div
          className="mission-geo-map-selection-box"
          style={{
            left: `${selectionBox.left}px`,
            top: `${selectionBox.top}px`,
            width: `${selectionBox.width}px`,
            height: `${selectionBox.height}px`,
          }}
        />
      ) : null}
      {hoverWaypointActionsState ? (
        <div
          className="mission-geo-map-hover-actions"
          style={{ left: `${hoverWaypointActionsState.left}px`, top: `${hoverWaypointActionsState.top}px` }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {hoverWaypointActions.map((action) => (
            <button
              key={action.id}
              type="button"
              className={`mission-geo-map-hover-action ${
                action.tone === 'danger' ? 'mission-geo-map-hover-action-danger' : ''
              }`}
              aria-label={action.ariaLabel ?? action.label}
              onClick={() => {
                onHoverWaypointActionRef.current?.(action.id, hoverWaypointActionsState.waypointId)
                setHoverWaypointActions(null)
              }}
            >
              {action.icon ?? action.label}
            </button>
          ))}
        </div>
      ) : null}
      {showControls ? (
        <div className={`mission-geo-map-controls ${compact ? 'compact' : ''}`}>
          <div className="mission-geo-map-control-row">
            <button
              type="button"
              className={`ghost-btn mission-geo-map-control ${followVehicle ? 'active' : ''}`}
              disabled={!vehiclePositionAvailable}
              title={vehiclePositionAvailable ? 'Follow aircraft position' : 'Waiting for current vehicle position'}
              onClick={() => setFollowVehicle((current) => !current)}
            >
              {followVehicle ? 'Follow' : 'Free Pan'}
            </button>
            <button
              type="button"
              className="ghost-btn mission-geo-map-control"
              disabled={!showMissionOverlay}
              title={!showMissionOverlay ? 'Show the route to fit mission bounds' : 'Fit route and aircraft'}
              onClick={() => runProgrammaticMove((map) => fitMissionBounds(map, state, vehiclePositionAvailable))}
            >
              Fit
            </button>
            {!compact ? (
              <button
                type="button"
                className={`ghost-btn mission-geo-map-control ${showTools ? 'active' : ''}`}
                onClick={() => setShowTools((current) => !current)}
                title="Mission planning & layer tools"
              >
                {showTools ? 'Tools ▾' : 'Tools ▸'}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {!compact && (showToolsPanel || (showControls && showTools)) ? (
        <div className="mission-geo-map-tools">
          {planningEnabled ? (
            <div className="mission-geo-map-tool-row">
              <span className="mission-geo-map-tool-label">Plan</span>
              <button
                type="button"
                className={`ghost-btn mission-geo-map-toggle ${planningMode === 'browse' ? 'active' : ''}`}
                onClick={() => setPlanningMode('browse')}
              >
                Browse
              </button>
              <button
                type="button"
                className={`ghost-btn mission-geo-map-toggle ${planningMode === 'box-select' ? 'active' : ''}`}
                onClick={() =>
                  setPlanningMode((current) => (current === 'box-select' ? 'browse' : 'box-select'))
                }
                title="Box Select"
              >
                Box
              </button>
              <button
                type="button"
                disabled={selectionCount === 0}
                className={`ghost-btn mission-geo-map-toggle ${planningMode === 'move-selection' ? 'active' : ''}`}
                onClick={() =>
                  setPlanningMode((current) => (current === 'move-selection' ? 'browse' : 'move-selection'))
                }
                title="Shift the selected group together"
              >
                Shift
              </button>
              <button
                type="button"
                className={`ghost-btn mission-geo-map-toggle ${planningMode === 'add-after' ? 'active' : ''}`}
                onClick={() =>
                  setPlanningMode((current) => (current === 'add-after' ? 'browse' : 'add-after'))
                }
                title="Precise Add After current waypoint"
              >
                Add
              </button>
              <button
                type="button"
                className={`ghost-btn mission-geo-map-toggle ${planningMode === 'insert-on-route' ? 'active' : ''}`}
                onClick={() =>
                  setPlanningMode((current) =>
                    current === 'insert-on-route' ? 'browse' : 'insert-on-route',
                  )
                }
                title="Precise Insert on Route"
              >
                Insert
              </button>
              <button
                type="button"
                className={`ghost-btn mission-geo-map-toggle ${planningMode === 'move-selected' ? 'active' : ''}`}
                onClick={() =>
                  setPlanningMode((current) => (current === 'move-selected' ? 'browse' : 'move-selected'))
                }
                title="Click-to-Move selected waypoint"
              >
                Move
              </button>
              <button
                type="button"
                className="ghost-btn mission-geo-map-toggle"
                onClick={() => {
                  const bounds =
                    selectionCount > 1
                      ? getWaypointSelectionBounds(state.mission.waypoints, selectedWaypointIds)
                      : null
                  runProgrammaticMove((map) => {
                    if (bounds) {
                      map.fitBounds(bounds, { padding: 56, duration: 650, maxZoom: 17 })
                    } else {
                      map.easeTo({
                        center: [selectedWaypoint.lon, selectedWaypoint.lat],
                        zoom: Math.max(map.getZoom(), 16),
                        duration: 650,
                      })
                    }
                  })
                }}
                title="Focus/frame the current selection"
              >
                Focus
              </button>
            </div>
          ) : null}
          <div className="mission-geo-map-tool-row">
            <span className="mission-geo-map-tool-label">Layers</span>
            {showToolsPanel && <button type="button" className={`ghost-btn mission-geo-map-toggle ${followVehicle ? 'active' : ''}`} disabled={!vehiclePositionAvailable} onClick={() => setFollowVehicle(current => !current)} title="Follow current aircraft position">Follow</button>}
            <button
              type="button"
              className={`ghost-btn mission-geo-map-toggle ${showTrail ? 'active' : ''}`}
              onClick={() => setShowTrail((current) => !current)}
            >
              Trail
            </button>
            <button
              type="button"
              className={`ghost-btn mission-geo-map-toggle ${showRoute ? 'active' : ''}`}
              onClick={() => setShowRoute((current) => !current)}
            >
              Route
            </button>
            <button
              type="button"
              className={`ghost-btn mission-geo-map-toggle ${showGuidance ? 'active' : ''}`}
              onClick={() => setShowGuidance((current) => !current)}
            >
              Guidance
            </button>
            <button
              type="button"
              className={`ghost-btn mission-geo-map-toggle ${showHeading ? 'active' : ''}`}
              onClick={() => setShowHeading((current) => !current)}
            >
              Heading
            </button>
          </div>
        </div>
      ) : null}
      {showSourceBadge ? (
        <div className="mission-geo-map-badge">
          <strong>{mapSourceSummary.sourceMode}</strong>
          <span>{mapModeLabel}</span>
        </div>
      ) : null}
      {showStatusBar ? (
        <div className={`mission-geo-map-status ${compact ? 'compact' : ''}`}>
          {statusItems.map((item) => (
            <div key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
