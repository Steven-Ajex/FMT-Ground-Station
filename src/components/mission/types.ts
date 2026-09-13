import type { GroundStationState } from '../../types/ground-station'
import type { MissionWaypointDraft } from '../../view-models/mission'
import type { PlannedWaypoint } from '../../view-models/missionPlanning'

export interface MissionPageProps {
  state: GroundStationState
  selectedWaypointId: string
  onInsertPattern: (afterWaypointId: string, points: PlannedWaypoint[]) => void
  onSelectWaypoint: (waypointId: string) => void
  onValidateMission: () => void
  onDownloadMission: () => void
  onUploadMission: () => void
  onClearLocalMission: () => void
  onEditWaypoint: (waypointId: string, draft: MissionWaypointDraft) => void
  onAddWaypoint: (waypointId: string) => void
  onAddWaypointAt: (waypointId: string, lat: number, lon: number) => void
  onDeleteWaypoint: (waypointId: string) => void
  onBulkDeleteWaypoints: (waypointIds: string[]) => void
  onMoveWaypoint: (waypointId: string, direction: 'up' | 'down') => void
  onMoveWaypointTo: (waypointId: string, lat: number, lon: number) => void
  onMoveWaypointSelectionTo: (
    waypointIds: string[],
    lat: number,
    lon: number,
  ) => void
  onOffsetWaypointAltitude: (waypointIds: string[], deltaAlt: number) => void
  onDuplicateWaypoint: (waypointId: string) => void
  onConfirmMissionGuard: () => void
  onDismissMissionGuard: () => void
  onKeepDownloadedMission: () => void
  onRestoreLocalMissionDraft: () => void
  onUseLocalMissionDiffRow: (index: number) => void
  onKeepVehicleMissionDiffRow: (index: number) => void
  onUseLocalMissionDiffField: (
    index: number,
    field: GroundStationState['missionDiff']['rows'][number]['fieldDiffs'][number]['key'],
  ) => void
  onKeepVehicleMissionDiffField: (
    index: number,
    field: GroundStationState['missionDiff']['rows'][number]['fieldDiffs'][number]['key'],
  ) => void
}
