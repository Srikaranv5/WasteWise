# WasteWise milestone tracker

Integration branch: `main`. A milestone reaches DONE after its acceptance checks pass on this branch.

Current integration (2026-12-05): release 1.1.0. M00–M18 built the 1.0.0 simulator, M19 added the Toronto public litter pilot, and M20 made Toronto the only map. The [Living Toronto update](#m20--living-toronto-graphics-update) adds the immersive 3D scene and records current verification. Earlier dated checkpoint notes, including Harbor City mentions under M00–M19, remain historical.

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
| M19 | Toronto pilot district map | P1 | Integration + Engine + Maps | M12, contract review | DONE |
| M20 | Toronto-only application | P1 | Integration | M19 | DONE |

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
- Checkpoint: 2026-12-05 local working tree (before Git was set up).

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
- Known issues: checks ran on Node 24.22.1 (`_tools/node`) because Node 22 is not installed on this machine. npm reported EBADENGINE warnings only. Re-run `npm run check` on Node 22.23.5 before release. Git was set up after this checkpoint, so it has no commit hash.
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

## M19 · Toronto pilot district map

Riverside–Leslieville public litter simulation with geospatial data from the City of Toronto. Harbor City remains the procedural provider and default generic entry point. `/?city=toronto` is the Toronto presentation entry point. [Pilot](TORONTO_PILOT.md) · [Sources](DATA_SOURCES.md) · [Pipeline](DATA_PIPELINE.md) · [Demo](DEMO_SCRIPT.md#toronto-pilot-walkthrough)

| Step | Implementation and acceptance evidence |
| --- | --- |
| M19.00 · Audit | Baseline at `2c29917`. Node 22.23.5 typecheck, lint, build, and 51 unit tests passed. Chromium passed 23/24. The preloading test timed out waiting for Strategy Comparison after a fixed-delay readiness check. M19 waits for actual module preload completion before testing offline navigation. |
| M19.01 · Sources | Verified current Centreline, inventory, frequency, residential calendars, GIS service areas, building outlines, green space, water, and Commissioners Transfer Station. Source URLs, dates, licences, SHA-256 values, and schema notes are recorded. |
| M19.02 · Pilot | Riverside–Leslieville in ward 14, 3.197 km². Selected after comparing inventory density, geographic scope, and availability of a genuine public-road facility corridor. |
| M19.03 · Contracts | Integration implemented the additive contracts authorized in the M19 specification. `createCity(seed)` is unchanged. Geographic metadata, directional edges, and calendar fields extend the shared types. |
| M19.04 · Acquisition | `scripts/geo/acquire.py` downloads and validates City GeoPackage, GeoJSON, and CSV resources. It pins compact, checksummed extracts. |
| M19.05 · Projection | EPSG:26917 with fixed local-km origin. Maximum sampled distance difference versus GRS80 geodesics is 0.018478%. |
| M19.06 · Roads | 804 nodes, 944 edges, 238 directed edges. Filtered public roads, source intersections, one-way signs, and original polylines. All nodes passed directed depot round-trip checks. |
| M19.07 · Receptacles | 94 documented bins and zero estimates. 92 frequency joins by ID. Ten status exclusions. Maximum snap 14.10 m. |
| M19.08 · Calendar | Civil-time calendar provider, seasonal public-litter frequencies, modeled dispatch, deadlines, 158 context dates across three 2026 residential calendars, and DST tests. |
| M19.09 · Roof geometry | 1,600 clipped roof outline parts with holes and height provenance. Four estimated heights. Statically merged by region for rendering. |
| M19.10 · Offline package | Validated, versioned same-origin asset. Loader rejects malformed payloads and preserves a usable Harbor City. Verified attribution and input hashes. |
| M19.11 · Routing | Heap-backed Dijkstra caches respect one-way arcs. Directed 2-opt includes reversed internal segments. Route length, capacity, shift, and road-path validation retained. |
| M19.12 · Simulation | Shared deterministic demand, Toronto local-hour effects, per-bin service forecasting, mass balance, and missed-service and unassigned-urgent accounting. |
| M19.13 · 2D | Leaflet vectors use local roads, roof polygons, bins, context layers, street labels, source/priority filters, and attribution. |
| M19.14 · 3D | Shared road polylines and roof extrusions, parks and water, camera modes, quality control, and the existing WebGL fallback. |
| M19.15 · Replay | Travel and orientation follow ordered road geometry. Service keeps the stop position and heading. Replay reads the ledger without changing it. |
| M19.16 · Comparison | Seven- and fourteen-day paired public-litter simulations track efficiency, overflow, and service obligations. Residential calendars are contextual. |
| M19.17 · Environment and attribution | Atomic selection, isolated preferences, corrupt-data recovery, source transparency panel, map attribution and CSV disclosures. |
| M19.18 · Verification | 59 unit tests, 27 Chromium tests, five geospatial tests, deterministic asset regeneration, and the production build passed. |
| M19.19 · Performance | Cold pair 151.9–155.4 ms, visible browser results 639.1–985.2 ms, hardware and software rendering and memory measured below. |
| M19.20 · Presentation | The full six-step Toronto flow passed with external requests blocked. The checked-in walkthrough, 2D fallback and Harbor City backup support rehearsal. |

### Final verification and performance

Benchmark machine was the local Apple M1 Pro MacBook Pro with 16 GB RAM, macOS arm64, and Node 22.23.5. Chromium rendered at a 1440 × 900 viewport. The 3D benchmark counted WebGL draws during 2.5 seconds of camera interaction with the simulation clock running. The comparison measurement includes the browser interaction and rendering the results table.

| Measurement | SwiftShader Chromium | Metal Chromium |
| --- | ---: | ---: |
| JSON decode, schema/graph validation, graph setup | 18.7 ms | 20.3 ms |
| Separate graph setup | 1.2 ms | 1.3 ms |
| First uncached directed path | 1.0 ms | 1.1 ms |
| Cold seven-day pair, including demand tape | 151.9 ms | 155.4 ms |
| Warm median of seven comparisons, including demand tapes | 53.6 ms | 51.9 ms |
| Warm preview, including forecast | 4.9 ms | 5.4 ms |
| Toronto available after navigation | 346.6 ms | 376.0 ms |
| User-visible seven-day comparison | 985.2 ms | 639.1 ms |
| Normal quality during camera interaction | 25.3 FPS | 118.4 FPS |
| Low quality during camera interaction | 28.1 FPS | 119.5 FPS |
| Chromium JavaScript heap after 3D sample | 35.5 MB | 35.4 MB |

The bundled geographic asset is 1,176,644 bytes uncompressed and about 248 kB gzip. The benchmark's Node heap was 86–91 MB including Vite tooling. Chromium's default headless renderer used SwiftShader. The hardware run confirmed Apple Metal. Low graphics quality reduces render resolution and disabled the selection pulse. Use the 2D view on a software-only presentation machine if frame rate is limiting.

Final local acceptance on 2026-12-05:

- `VITEST_MAX_WORKERS=1 npm run check` passed: strict TypeScript, ESLint, 59/59 unit and component tests in 16 files, and a production build with 3,090 modules and no build warnings.
- `WASTEWISE_E2E_PREBUILT=1 WASTEWISE_E2E_PORT=4188 npm run test:e2e -- --workers=1 --timeout=60000` passed: 27/27 Chromium cases. The Toronto demo, 2D WebGL fallback, provenance filters, preference isolation, corrupt data recovery, phone layout and Harbor City regression cases all ran. The offline demo blocked off-origin requests and observed zero attempted external requests.
- `python scripts/geo/prepare.py --check` reproduced the bundled data and validation report byte for byte. `python -m unittest discover -s scripts/geo -v` passed 5/5 geospatial tests using the pinned environment.
- Earlier runs hit environment timeouts during test concurrency and the browser server's redundant build. The final browser run reused the verified production build and used one worker. The 320 px layout regression introduced by the selector was fixed and passed in the final suite.
- A separate presentation laptop and a full screen-reader audit remain unverified. Residential coverage is published 2026 context. Use the Toronto presentation URL to start the six-step public litter demo, (Harbor City was later removed in M20.)

## M20 · Toronto-only application

Remove the fictional Harbor City and make the Toronto Pilot the only map. Accept when the app opens on Toronto with no environment selector, a failed dataset load can be retried, and every unit and browser test runs on the Toronto dataset.

- Status: DONE (2026-12-05).
- Changes: removed `createCity` and the procedural generator, the dataset selector and `?city=` parameter, and Harbor-only rendering. Added `GeographicCity`, the startup loader screen with **Try again**, the Riverside demand event as the only scenario event, and the shared test fixture `src/test-fixtures/toronto.ts`. The preferences key `wastewise.preferences.toronto.v1` is kept so earlier saved settings load.
- Results: `npm run check` passed with typecheck, lint, 53/53 unit tests in 15 files, and a production build. `npx playwright test` passed 27/27 Chromium cases.
- Known issues: none new. The limitations in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) still apply.

## M20 · Living Toronto graphics update

This update follows the Toronto-only milestone above. The rollback branch `checkpoint/toronto-before-living-city` points to `a3740e1`. Development is on the `main` working tree. The baseline Chromium run passed 27 cases. Baseline lint included an ignored historical build in the nested workspace; the lint ignore now applies to generated artifacts at either depth.

- Streets retain Toronto polylines, one-way arcs, roof footprints and receptacle coordinates. Street surfaces, architectural detailing, foliage, civilian vehicles, traffic signals and housing appearance are illustrative.
- Rendered traffic has seeded closed routes, real-time interpolation, car following and signal phases. It pauses with the city. Instancing, mesh merging, tile culling, distance-based detail and reduced render resolution manage GPU cost.
- Operational trucks display the authoritative timeline and highlight scheduled service. The physical bin remains selectable in 3D and in the 2D fallback. Replay reconstructs pre-pickup and post-pickup fill. It does not add ledger events.
- Toronto keeps its existing dataset recovery and local 2D fallback. Harbor City was removed before this update.
- The presentation tour takes viewers from a seeded morning through an adaptive preview, a recorded stop and the paired comparison. The original walkthrough is still available.
- Windows and macOS use the same Node 22 project. `run.command` started Vite successfully on macOS. Windows launch and the target RTX 4070 adapter require verification on the demonstration machine.

### Local verification on 2026-12-05

On Node 22.23.5, `npm run check` passed strict TypeScript, ESLint, 59 unit and component tests in 17 files, and the production build. `npm run test:e2e` passed all 29 Chromium cases, including click selection of physical models, offline tour and pickup replay, existing 2D/3D workflows, context loss, and dataset recovery. The software-WebGL replay test covers 26 hourly renders and retains its paused canvas assertions with a targeted 60-second limit.

The benchmark rendered a 1920×1080 viewport in headed Chromium 143.0.7499.4. WebGL reported ANGLE Metal on the Apple M1 Pro.

| Preset and view | Drawing buffer | Civilian vehicles | GPU-completed FPS | 95th-percentile frame interval |
| --- | --- | ---: | ---: | ---: |
| Performance, overview orbit | 1536×864 | 32 | 119.8 | 9.3 ms |
| Performance, street | 1536×864 | 32 | 119.9 | 9.3 ms |
| Balanced, overview orbit | 1920×1080 | 48 | 119.9 | 9.3 ms |
| Balanced, street | 1920×1080 | 48 | 119.9 | 9.3 ms |
| Ultra, overview orbit | 1920×1080 | 144 | 120.0 | 9.3 ms |
| Ultra, street | 1920×1080 | 144 | 119.9 | 9.3 ms |
| Ultra, street at maximum density | 1920×1080 | 200 | 119.7 | 9.3 ms |
| Ultra, recorded truck follow | 1920×1080 | 144 | 119.9 | 9.3 ms |

The seven-day paired simulation took 123.9 ms cold and 53.1 ms at the warm median. Before the change the corresponding measurements were 138.7 ms and 62.2 ms on the same Mac. Each graphics sample runs for eight seconds. The 120 Hz Mac display limits the observed rate. Earlier street samples fell below 30 FPS with continuous full-area shadow updates. Tighter shadow coverage and periodic refreshes addressed that regression.

See the [benchmark instructions](../README.md#benchmark-the-presentation-machine) and [Living Toronto tour](DEMO_SCRIPT.md#living-toronto-tour).

## M21 · WasteWise product experience overhaul

- Base branch `main` at `8c597b2`. The pre-overhaul checkpoint `88fd6d9` retains the full Living Toronto worktree.
- Completed the baseline visual audit, original brand assets, semantic interface palette, collapsible shell and city-first opening. The opening preview animates civilian traffic independently of the paused waste clock. Toronto retains existing offline attribution and WebGL recovery.
- Reworked the bin inspector to prioritize fill, history, forecast and route actions. Fleet & Routes shows fleet availability before planning and identifies recorded dispatches separately from preview plans. Overview prioritizes four operating measures. Insights adds paired zero-based horizontal bars and an assumptions disclosure. Settings adds direct section controls.
- Removed generic workspace entry motion and added reset confirmation after a run has started. Manual browser review covered 1920×1080, 1600×900, 1440×900, 1366×768, tablet and 320/390 px mobile. The capture sweep found no document-level horizontal overflow in the five workspaces.
- The baseline regression rerun passed 28/29 with a route workflow timeout. The revised route test allows software WebGL enough time to render its hourly updates and verifies empty, preview, dispatched and replay states.
- See [design audit](DESIGN_AUDIT.md), [design system](DESIGN_SYSTEM.md), [art direction](ART_DIRECTION.md), [motion](MOTION_GUIDELINES.md), and [performance](PERFORMANCE.md).

- Node 22.23.5 passed typecheck, lint, 59 unit tests, and the production build. The full Chromium regression run passed all 29 cases after updating the preview-to-dispatch assertion. Before that rerun, the walk-through correctly showed the recorded fleet but the prior test still expected an empty preview.
- The last visual pass caught a 320 px HUD speed control clipped by the map edge. Its controls now stack at narrow widths. Fresh Chromium screenshots and a bounding-box check verified both 320 and 390 px.
- The M21 hardware run measured approximately 120 FPS at 1920×1080 on Apple M1 Pro. Windows and dedicated NVIDIA verification remain open. Baseline and final review captures are available under `/tmp/wastewise-m21`.

## Submission package (2026-12-05)

Judge-facing README, council report script and screenshots for the hackathon submission. No application code or public contract changed.

- Added `scripts/report.py`, a standard-library Python script that turns the Insights CSV into a plain-English council summary (Python workshop implementation). Checked against real 3-, 7- and 14-day exports, a missing file, a non-WasteWise CSV and an `N/A` row, in Git Bash and PowerShell.
- Rewrote the README for judges: problem, simulated Toronto results with the cost and CO₂ trade-off, sustainability, innovation, viability, architecture and the report script. Feature names now match the navigation (City, Fleet & Routes, Insights).
- Added `docs/screenshots/` (four 1600×900 JPEG captures from the production build).
- Verification on Windows 11 with Node 24.22.1 (npm engine warnings only), at `0b5d5e8` plus these changes: `npm run check` passed typecheck, lint, 59/59 unit tests in 17 files and the production build. `npm run test:e2e` passed 29/29 Chromium cases. The geospatial Python tests were not re-run on this machine because `shapely` and `pyproj` are not installed.
- Open: the RTX 4070 benchmark on this laptop and a fresh submission zip. `SustainableCity-share.zip` on the Desktop is the outdated 1.0.0 Harbor City copy.
