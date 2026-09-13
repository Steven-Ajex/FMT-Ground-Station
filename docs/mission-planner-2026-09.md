# Mission map editor

## Interaction

Mission uses the full workspace below the shared vehicle header. The top toolbar exposes Select, Add point, Patterns, Validate, Download and Upload. Map selection opens the waypoint inspector, and dragging the selected point updates its coordinates. The right inspector also provides the ordered route, batch actions and review results. Closing the inspector gives the map the full width; on narrow screens the inspector overlays the map.

Waypoint fields save valid values to local staging on blur or Enter. A capture-phase pointer handler flushes the active field before navigation, panel switching and transfer controls, including browsers where button clicks do not focus the button. Invalid input keeps the old stored value and shows a local error. Clearing a note is a supported edit. Upload remains explicit.

Rectangle, circle and survey-lane templates use a chosen map center, metric dimensions and bearing. Their amber preview remains separate from the actual mission. Add waypoints inserts that exact preview after the selected waypoint in one state update; Cancel does not modify the route. Circular and rectangular routes close by repeating the first coordinate as the last waypoint. These are straight waypoint segments, not implicit LOITER commands. Survey spacing bounds lane separation and limits generated batches to 100 points. Geometry uses spherical destinations and normalized longitude.

The planner has explicit tools, so double-clicking no longer implicitly inserts a point; this prevents a double-click while placing a pattern from bypassing preview confirmation. More map tools preserves insert-on-route, click-to-move, selection framing, follow and layer toggles. Box selection ends on the Route inspector so bulk actions remain available. Mission guards, transfer progress, validation, row/field diff merging and execution notes remain accessible. Clear local route has an inline confirmation; edits pause while transfers are active.

## Implementation boundaries

- `MissionPage` coordinates map tools and inspector state.
- `components/mission` separates waypoint editing, pattern settings, review details and typed page callbacks.
- `missionPlanning` owns geometric generation and editable-field validation.
- `insertMissionWaypoints` applies a batch atomically, preserves existing points, creates unique IDs and invalidates stale validation/diff results through the existing mission staging path.
- `MissionGeoMap` accepts controlled planning modes, preview geometry and fit requests; its existing rendering and selection infrastructure is reused.

No runtime dependency or protocol/firmware change was introduced. Existing prepopulated mission fixtures and legacy liveness/transport work are not resolved by this UI change. Pattern generation does not validate terrain clearance, obstacles, camera overlap or aircraft turning limits. Packaged Tauri WebKit and live-target tests remain necessary.

## Verification

- 36 frontend test files / 267 tests passed; TypeScript and Vite production build passed.
- Focused lint passed for the rewritten Mission page, new planner components and geometry model. Full-repository lint still has 7 existing errors / 4 warnings; the previous Mission-page error and warning are gone. `git diff --check` passed. A fresh browser load had no recorded console errors.
- Eight new tests cover geometry/order/closure, bearing, radius, survey spacing, bounded inputs, longitude wrapping, atomic insertion, empty missions, coordinate validation and clearing action notes.
- Browser checks exercised map point creation, rectangle and circle insertion, survey preview/input rejection/cancel, single-point dragging, field commit before inspector/navigation changes, mission leave guard, box selection, bulk altitude adjustment, clear/first-point flow, validation details, advanced tools and 760px layout without main-page overflow.
- Independent read-only review identified the pattern double-click and box-selection panel regressions; both were reproduced or source-verified and fixed, then checked in the browser.
- The pre-turn source is backed up at `/tmp/fmt-mission-before-20260913/src`. Earlier user changes remain preserved. No commit, push or packaged-app replacement was performed.
