# WasteWise milestone tracker

Integration branch: `main`. A milestone reaches DONE after its acceptance checks pass on this branch.

Current state (2026-12-05): release 1.0.0. M00–M18 are DONE and M19 is the only open milestone. The working folder is not a Git repository yet, so checkpoints from M05 onward are dated instead of hashed. See [HANDOFF.md](HANDOFF.md) for how to continue.

| ID | Title | Priority | Owner | Dependencies | Status |
| --- | --- | --- | --- | --- | --- |
| M00 | Project initialization | P0 | Integration | — | DONE |
| M01 | Shared architecture and contracts | P0 | Integration | M00 | DONE |
| M02 | Deterministic city generation | P0 | Engine | M01 | DONE |
| M03 | Design system and application shell | P0 | Integration | M01 | DONE |
| M04 | Demand generation and forecasting | P0 | Engine | M02 | DONE |
| M05 | Interactive 2D map | P0 | Maps | M01, M03 | DONE |
| M06 | Road routing and baseline collection | P0 | Engine | M02 | DONE |
| M07 | Adaptive optimization engine | P0 | Engine | M04, M06 | DONE |
| M08 | Three.js digital twin | P1 | Maps | M03, M05 | DONE |
| M09 | Live discrete-event simulation | P0 | Engine | M04, M06, M07 | DONE |
| M10 | Comparative simulation and metrics | P0 | Engine | M09 | DONE |
| M11 | Analytics and route interfaces | P0 | Analytics | M01, M03 | DONE |
| M12 | Full application integration | P0 | Integration | M05, M09, M10, M11 | DONE |
| M13 | Animated collection vehicles | P1 | Maps | M08, M12 | DONE |
| M14 | Presentation and demo mode | P0 | Integration | M12, M13 or 2D fallback | DONE |
| M15 | Comprehensive end-to-end testing | P0 | Integration | M12 | DONE |
| M16 | Performance optimization and bug fixing | P0 | Integration | M15 findings | DONE |
| M17 | Final release and documentation | P0 | Integration | M14, M16 | DONE |
| M18 | Optional final enhancements | P2 | Integration | M17 | DONE |
| M19 | Toronto pilot district map | P1 | Integration + Engine + Maps | M12, contract review | TODO |

## M00 · Initialization

Install the pinned stack, configure strict TypeScript and lint, prepare local Vite and Playwright servers, and create a production build.

- Tests: `npm ci`, `npm ls --depth=0`, `npm run check`, localhost development smoke test.
- Results: Node 22.23.5, npm 11.17.0. Clean npm install succeeded, audit found zero vulnerabilities, local Vite returned the WasteWise page, and all four check gates passed (one smoke test).
- Known issues: default shell Node is 26. Use the project’s Node 22 runtime. npm reports ESLint 9 deprecation.
- Commit: `053a1de`.

## M01 · Shared architecture and contracts

Define public engine signatures, units, phase ordering and typed view adapters. Accept when strict compilation, representative fixtures, and the coordinate checks pass.

- Tests: `npm run check`.
- Results: two tests passed, strict TypeScript and lint passed, production scaffold built.
- Known issues: runtime modules begin in M02.
- Commit: `8bed347`.

## M02 · Deterministic city

Generate a connected road network, 100 bins in five districts, a depot, and shared building and park geometry. Accept with deterministic seeds, unique identifiers, valid references, and a connected graph.

- Tests: `npm run test -- src/engine/world`.
- Results: city and demand suites passed on main.
- Known issues: the city graph is a procedural model of municipal roads.
- Commit: `bbe48b0`.

## M03 · Design system and workspace shell

Render navigation, simulation controls, responsive sidebar, keyboard focus, and a calculated overview. Accept when desktop and narrow layouts, navigation, and browser startup pass.

- Tests: `npm run test -- src/app/AppShell.test.tsx`, `npm run test:e2e`.
- Results: shell test passed. After M12 mounted the application, all five shell browser tests passed (desktop keyboard and history, overview derivation, 320 px and 390 px drawer focus, short landscape drawer).
- Known issues: none found.
- Commits: `d6af991`, `0cfacb0`.

## M04 · Demand and forecasts

Generate deterministic hourly demand with category, district, time-of-day, and festival effects. Accept when the forecast is based on historical observations and announced events, and handles saturation and zero-rate bins.

- Tests: `npm run test -- src/engine/world src/engine/forecast`.
- Results: world and forecast suites passed on main.
- Known issues: forecasts use exponential smoothing and a configured prior.
- Commit: `bbe48b0`.

## M06 · Dijkstra and baseline routes

Use cached shortest road paths and a fixed geographic sweep with rotating coverage. Accept if routes start and end at the depot and satisfy capacity, shift, and stop uniqueness constraints.

- Tests: `npm run test -- src/engine/routing`.
- Results: routing suite passed on main.
- Known issues: paths model distance without traffic.
- Commit: `e4a62a8`.

## M07 · Adaptive routes

Score eligible bins and assign them by feasible insertion. Improve using bounded 2-opt. Accept when route validation passes and every unassigned urgent bin has a reason.

- Tests: `npm run test -- src/engine/routing`.
- Results: insertion, 2-opt, depot, workload, duration, explainability, and determinism checks passed on main.
- Known issues: bounded heuristic with no global optimality guarantee.
- Commit: `e4a62a8`.

## M05 · Interactive 2D map

Render the shared city in Leaflet `CRS.Simple` without tiles. Filters, search, and bin selection are shared with the 3D view.

- Tests: `npm run test -- src/features/city2d`, `npm run test:e2e`.
- Results: map presentation suite passed. The 2D fallback browser test passed with no off-origin requests.
- Known issues: none found.
- Checkpoint: 2026-12-05 local working tree (no Git repository present).

## M08 · Three.js digital twin

Render the same roads, districts, buildings, depot, bins, and trucks in a lazily loaded WebGL scene with a 2D fallback when WebGL is unavailable.

- Tests: `npm run test:e2e`.
- Results: the WebGL test ran (not skipped) in Chromium and passed. It covers the canvas, selection shared across both views, and camera reset. The forced WebGL-loss fallback test passed.
- Known issues: the lazy `CityScene` chunk is 928 kB (253 kB gzip). M16 resolved the build warning by setting a documented 1,000 kB limit, because only this on-demand chunk exceeds 500 kB.
- Checkpoint: 2026-12-05 local working tree.

## M09 · Live discrete-event simulation

Advance demand, dispatch, travel, service, and completion events with documented same-minute ordering and immutable runs.

- Tests: `npm run test -- src/engine/simulation`.
- Results: incremental and direct execution produced identical results. The suite also checks same-minute demand-before-arrival ordering, single overflow counting, capacity reservation, one shift per truck, valid road edges, read-only previews, and per-bin and citywide mass balance.
- Known issues: none found.
- Checkpoint: 2026-12-05 local working tree.

## M10 · Comparative simulation and metrics

Run both policies on one city, demand tape, starting fill, and dispatch calendar, then compute paired metrics.

- Tests: `npm run test -- src/engine/simulation src/engine/metrics`.
- Results: paired comparison is deterministic, demand is identical across policies, close-out covers late shifts, and metrics reconcile. On the default seven-day run (simulated), adaptive vs fixed schedule: distance 140.6 km vs 153.6 km (−8.5%), operating cost CAD 1,032 vs 1,685 (−38.7%), overflow 1,960 L vs 3,754 L (−47.8%), and waste collected 101,293 L vs 107,753 L (−6.0%, a service trade-off). The festival scenario gives the same direction. Each comparison runs in roughly 25–45 ms.
- Known issues: none found.
- Checkpoint: 2026-12-05 local working tree.

## M11 · Analytics and route interfaces

Overview, Route Optimizer, Strategy Comparison, and Settings views consume the shared view contracts.

- Tests: `npm run test -- src/features`, `npm run test:e2e`.
- Results: comparison and settings component tests passed. Browser tests passed for route preview without advancing the clock, comparison invalidation after config changes, festival configuration, and persisted assumption editing.
- Known issues: none found.
- Checkpoint: 2026-12-05 local working tree.

## M12 · Full application integration

Mount the application shell, store, clock, and all feature views from the production entry point.

- Change: `src/main.tsx` now renders `App`. Before this change it still rendered the M00 smoke page, so the production build shipped none of the integrated views.
- Tests: `npm run check`, `npm run test:e2e`.
- Results: typecheck and lint passed, 45 of 45 unit tests passed (13 files), and the production build succeeded (3,081 modules). 13 of 13 Playwright tests passed in Chromium, and screenshots of Overview, 2D and 3D Digital Twin mid-shift, and Strategy Comparison were reviewed by eye.
- Known issues: checks ran on Node 24.22.1 (`_tools/node`) because Node 22 is not installed on this machine. npm reported EBADENGINE warnings only. Re-run `npm run check` on Node 22.23.5 before release. The workspace is not a Git repository, so there are no commit hashes.
- Checkpoint: 2026-12-05 local working tree.

## M13 · Animated collection vehicles

Trucks in both maps follow recorded timeline segments, hold during service, return to the depot, and respond to replay play, pause, restart, and scrubbing.

- Change: in 3D, trucks were too small to see at the default overview zoom (smaller than the road width and hidden by buildings). `CityScene.tsx` now draws each truck 1.8× larger, with a colored ground halo and a screen-sized chip in its route color that stays visible over buildings. The chip shows the truck ID on hover or selection and a glow during service. CSS is in `city.css`.
- Tests: `npm run check`, `npm run test:e2e` (new `tests/e2e/vehicles.spec.ts`).
- Results: all checks passed, with 45/45 unit tests and 15/15 browser tests. The new tests confirm that scrubbing a paused replay moves the 2D truck marker. In 3D, the canvas stays unchanged when nothing moves, redraws when the replay is scrubbed, and shows all three truck chips at the default zoom. 3D screenshots at the depot and mid-shift were reviewed by eye.
- Known issues: the three parked chips overlap at the depot. They're still distinguishable by color.
- Checkpoint: 2026-12-05 local working tree.

## M14 · Presentation and demo mode

Make the six-step guided demo repeatable and safe to present.

- Changes:
  - The demo guide shows "Step N of 6" and announces each step to screen readers.
  - Page changes no longer scroll the clock out of view. Before the fix, the replay step opened scrolled 99 px down.
  - The demo no longer overwrites saved preferences: the store saves only changed fields and nothing during a demo.
  - "Finish demo" keeps the comparison on screen.
  - The demo script matches the button labels.
- Tests: `tests/e2e/operations.spec.ts` (demo twice from identical conditions) and `tests/e2e/workflows.spec.ts`. The workflow test applies custom settings, runs the full demo, checks the step counter, the in-view clock, and `scrollY = 0`, finishes, changes speed, reloads, and confirms the custom fuel price survived. The unit test in `src/state/operations.test.ts` reproduces the overwrite bug.
- Results: all passed.
- Known issues: none found.
- Checkpoint: 2026-12-05 local working tree.

## M15 · Comprehensive end-to-end testing

Cover every workspace and the main user journeys in Chromium on desktop and phone viewports.

- Added `tests/e2e/workflows.spec.ts` (9 tests):
  - overview alert to map with filters cleared;
  - bin explorer filters, search, and clear;
  - route preview, truck and stop inspection, and completed-shift replay from the Route Optimizer;
  - 8× live play and pause;
  - chart metric switch and CSV download;
  - phone comparison layout;
  - invalid settings named without restarting the run;
  - demo preference safety;
  - navigation from the preload cache with further script requests blocked.
- Also added: 2 unit tests for the store (preference safety and the 30-day end of run), 2 for CSV export, 1 for the comparison table and download, and 1 for whole-minute settings validation.
- Exploratory review: screenshots of every page on desktop (1440 × 900) and phone (390 × 844) and of all six demo steps, with console errors collected.
- Results: 51/51 unit tests passed on three consecutive runs, and 24/24 browser tests passed on two consecutive runs. No page or console errors. The only console warnings came from headless Chromium's software WebGL driver.
- Findings fixed in M16: page-change scroll, demo preference overwrite, main focus ring, phone table clipping, bar chart zero baseline, "co₂" heading case, native-only settings validation, first-visit loading delay.
- Checkpoint: 2026-12-05 local working tree.

## M16 · Performance optimization and bug fixing

Measure live and comparison performance and fix the M15 findings.

- Measurements:
  - Store tick at 8× (240 simulated minutes) over a full 30-day run: mean 0.5 ms, 95th percentile 1.6 ms, maximum 14 ms, with no growth late in the run. The ledger holds 7,861 events at day 30.
  - 14-day comparison: 39 ms.
  - 10 s of 8× live play on Overview, the 2D map, and the Route Optimizer: zero long tasks (over 50 ms).
- Changes:
  - Workspaces and the 3D scene preload 1.2 s after startup.
  - Documented 1,000 kB chunk warning limit for the lazy 3D scene.
  - Focus and scroll fixes, the stacked phone table, the chart axis, and the heading case.
  - Settings now validates in the app: each invalid field is named, marked `aria-invalid`, and focused, using the shared `validAssumptionValue` rule.
- Tests: `npm run check`, `npm run test:e2e`.
- Results: all passed, and the build has no warnings.
- Known issues: 3D frame rate on the presentation machine is unmeasured (headless Chromium uses software WebGL). Rehearse on the real hardware.
- Checkpoint: 2026-12-05 local working tree.

## M17 · Final release and documentation

Version, document, and verify the release.

- Changes:
  - Version 1.0.0 in `package.json` and `package-lock.json`.
  - New `CHANGELOG.md` and `docs/HANDOFF.md`.
  - Rewritten README.
  - Updated architecture, decisions, contracts, methodology, demo script, and known limitations.
  - `AGENTS.md` and `CLAUDE.md` now point to the handoff.
  - Settings explains the percentage sign convention.
- Tests: `npm run check`, `npm run test:e2e`, and `run.bat` in both modes.
- Results: all passed. See the final verification in [HANDOFF.md](HANDOFF.md).
- Known issues: Node 22 and Git are not installed on the release machine (see Known limitations).
- Checkpoint: 2026-12-05 local working tree.

## M18 · Optional final enhancements

Small additions that help judges and presenters without changing contracts.

- Added:
  - **Download CSV** on Strategy Comparison: UTF-8 with a byte order mark, labelled as simulated, with scenario, duration, and seed metadata and the page's sign convention.
  - Per-field Settings validation messages.
  - The demo step counter.
  - The Windows `run.bat` launcher.
- Tests: `src/features/comparison/comparisonMetrics.test.ts`, `src/features/comparison/Comparison.test.tsx`, `src/features/settings/Settings.test.tsx`, and the CSV download browser test.
- Results: all passed.
- Known issues: none found.
- Checkpoint: 2026-12-05 local working tree.

## M19 · Toronto pilot district map (planned)

Replace the procedural Harbor City with one real Toronto pilot area (one ward or one curbside collection district) while keeping waste generation simulated and labelled as such.

- Scope:
  - Real streets from OpenStreetMap or the City's Toronto Centreline, projected to planar kilometres and bundled locally. No runtime downloads or tile servers.
  - Real public litter bin locations where a source exists (OpenStreetMap `amenity=waste_basket` or a City data request). Mark estimated bin placements as estimates.
  - The district's published curbside collection days and garbage/recycling week alternation from the City's collection schedule data.
  - A real yard or transfer station as the depot where publicly documented.
  - Simulated demand and fill levels, still labelled as simulated.
- Contract impact (needs Integration agreement before coding):
  - `createCity` becomes a loaded dataset rather than a seeded generator.
  - Districts become wards or collection areas.
  - Dispatch moves from one daily 08:00 window to a per-district weekly calendar.
  - Building geometry needs a source such as City 3D massing or OpenStreetMap footprints, or a simplified fallback.
- Acceptance:
  - The road graph is connected, and every bin snaps to a road node reachable from the depot.
  - Both maps render the same data.
  - Comparison stays deterministic and keeps mass balance.
  - A 7-day comparison finishes in under 2 s, and the 3D view stays interactive on the demo machine.
  - Every data source and licence (Open Government Licence – Toronto, ODbL for OpenStreetMap) is credited in Settings and Methodology and in the README.
- Risks: no confirmed public dataset of individual litter bin points, night collection routes may be unpublished, and the Toronto Centreline open data page is marked retired. Confirm the current portal status first.
