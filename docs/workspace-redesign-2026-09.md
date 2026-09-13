# Operator workspace redesign

## Scope and architecture

The existing React 19 / Tauri / MapLibre stack and domain runtimes remain the implementation foundation. The July architecture review is historical evidence, not a verified completion checklist for this change.

Before this change, the UI duplicated navigation and vehicle commands between Overview and engineering pages. App.tsx owned over 1,100 lines, including both shells. Overview repeated heading while hiding power, position details and session events. Settings cycled through values without showing choices. Diagnostics presented operational status and reference material at the same level.

The target is one operator workspace: stable navigation, a compact vehicle header, map-first flight view, direct settings choices, and progressive disclosure of engineering detail. Preserve mission leave/download guards, runtime command feedback, calibration and manual-control lifecycle ownership. Unknown telemetry must remain visibly unknown.

## Implementation sequence

1. Add navigation metadata/search and an operator telemetry view-model. Test disconnected, stale, unreported and live states before wiring the UI.
2. Extract WorkspaceShell, page navigation/search, reusable detail and page recovery components. Replace the duplicated App shells, preserving every existing callback and guarded navigation path.
3. Recompose Overview with a compact attitude display, essential telemetry and a full inspector/event surface. Keep the map eagerly imported because the repository records a packaged WebKit regression with lazy map loading.
4. Replace Settings cycle controls with named choices and category filtering. Group Diagnostics into health, runtime and transport sections; retain all underlying information.
5. Add scoped workspace styles, responsive behavior, focus treatment and reduced-motion support. Reuse existing theme tokens and dependencies.
6. Run unit tests, TypeScript/build, relevant lint and browser checks across pages and themes. Record existing checks separately from changes made here.

## Recovery and limits

The pre-change working files are backed up at `/tmp/fmt-workspace-before-20260913`. Recover individual files/hunks from that copy if necessary; do not reset the user's pre-existing changes. No protocol migration, firmware modifications, persistent data migration, or hardware validation is part of this UI change.

## Validation

- Frontend: 35 test files / 259 tests passed, including 10 new tests for source availability/search/profile policy and RC shutdown on page failure. TypeScript + Vite production build passed.
- Focused lint passed for new and reworked workspace components/pages/view-models. Full lint remains at 8 existing errors / 5 warnings in App, MissionGeoMap, CalibrationPage, MissionPage and mission view-model; generated `src-tauri/target` assets are now excluded. At intake full lint reported 444 errors / 5 warnings, dominated by generated files, plus an Overview effect error removed in this pass.
- Browser checks: dark/light/night themes; settings focus preservation; drafts retained across tabs; explicit save reflected in All settings; test endpoint restored; Chinese page search; mission local-edit leave guard and its focus; diagnostics category access; telemetry inspector; responsive 900px and 680px layouts.
- Independent code review completed. Fixed GPS-fix omission, VFR source gating, inaccurate AGL labeling, settings remount/focus, offline profile selection behavior, and virtual RC lifecycle on page error.
- Native Rust: 46 tests passed twice after a test-only correction for immediate GCS heartbeats racing command assertions. The UDP test helper skips only known MAVLink v1 heartbeat frames within a bounded deadline; all command content assertions remain. Five existing dead-code warnings remain. Production transport logic was unchanged.
- The flight-deck map now uses the same position freshness policy: no aircraft marker, track, heading or guidance line is drawn from disconnected/stale coordinates; Fit excludes unavailable vehicle coordinates and Follow waits for current position. The first followed position restores a useful zoom; later updates preserve user zoom. The existing Mission page default is unchanged.
- Final browser pass verified search autofocus/empty results, inspector Escape/focus return, and rendering/navigation for Parameters, Console, RC & outputs and VTOL. The final offline map check showed only the existing local route, with no aircraft marker or cross-world guidance line. `git diff --check` passed. Packaged Tauri/WebKit and live-flight-controller validation remain pending.

## Boundaries and remaining engineering work

No fabricated readings, generated photos or new sample fixtures were added. Existing sample mission/calibration/parameter data in `groundStationStore.ts` remains pre-existing debt; this UI pass does not establish hardware truth for those pages. Browser previews are visibly labeled and connection controls are disabled outside Tauri. The transport and command runtimes, protocol parser reliability, full-state subscription model, persistence semantics and packaging remain separate engineering work. In particular, the existing adapter can mix VFR_HUD altitude into its relativeAltitude slot, so the new display uses the neutral “Altitude / m” label rather than claiming terrain-relative altitude.

The old duplicated shell styles were removed. New layout/motion rules are scoped in `src/styles/workspace.css`; no runtime dependency was added. App's presentation branches were consolidated from 1,137 to about 900 lines while retaining the existing domain handlers. A future measured refactor should extract those handlers and reduce full-state subscriptions.
