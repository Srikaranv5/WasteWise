# WasteWise handoff

This is the starting point for the next developer. Use the tracker for current milestone state and this handoff for verification and invariants.

Read in this order: this file → [PROGRESS.md](PROGRESS.md) → [CONTRACTS.md](CONTRACTS.md) → [ARCHITECTURE.md](ARCHITECTURE.md).

## State

- The Living Toronto update adds richer offline 3D rendering, civilian traffic and a guided collection tour. See the latest [milestone evidence](PROGRESS.md#m20--living-toronto-graphics-update) for current test and hardware results.

- M00–M18 built the 1.0.0 simulator. M19 added the Toronto public litter pilot in Riverside–Leslieville. M20 removed the fictional Harbor City, so Toronto is the only map. See the [tracker](PROGRESS.md#m20--toronto-only-application) for verified status.
- The app is feature complete for the demo: Overview, Digital Twin (2D and 3D), Route Optimizer, Strategy Comparison with CSV export, Settings and Methodology, and a six-step demo mode.
- Verification recorded on 2026-12-05 after M20:
  - `npm run check`: typecheck, lint, 53/53 unit tests in 15 files, and a production build.
  - `npm run test:e2e`: 27/27 Chromium tests.
- The code is in the private GitHub repository [Srikaranv5/SustainableCity](https://github.com/Srikaranv5/SustainableCity), branch `main`, with the application at the repository root. Run `git pull` before starting.

## Run and verify

```sh
npm ci                              # or let run.bat do it
npm run dev                         # http://localhost:5173
npm run check                       # must pass before any handoff
npx playwright install chromium     # once per machine
npm run test:e2e                    # builds, serves on 127.0.0.1:4173, runs Chromium
```

On Windows, `run.bat` (dev) and `run.bat preview` (production build) do the same without a terminal. See the milestone tracker for current test counts.

### Environment notes

- `package.json` pins Node `>=22.12 <23`, and `.nvmrc` says 22.23.5. The release machine only had a portable Node 24.22.1, found by `run.bat` through the `WASTEWISE_NODE` variable. Everything passes on it with npm `EBADENGINE` warnings only. `src/test/bootstrap.test.ts` asserts the engines field, so keep it unless the team deliberately moves to Node 24.
- PowerShell 5.1 `Set-Content -Encoding utf8` writes a byte order mark. A BOM at the start of a `.ts` file breaks nothing in Vite, but a BOM inside a string or regex fails lint with `no-irregular-whitespace`. Prefer an editor or `Out-File` without a BOM. In code that needs the character, write `String.fromCharCode(0xfeff)` (see `comparisonMetrics.ts`).
- Headless Chromium uses software WebGL and logs GPU driver warnings. They are not app errors. The tests fail only on page errors and `console.error`.
- On Windows, `npm run check` prints nothing to stderr now. If the Vite chunk warning comes back, a new eager chunk has grown past 1,000 kB.

## Code map

| Area | Path | Notes |
| --- | --- | --- |
| Contracts | `src/domain/model.ts`, `views.ts` | Source of truth. Change only with agreement (see CONTRACTS.md). |
| Defaults and units | `src/domain/config.ts`, `geometry.ts` | Demand seed 71037, 3 trucks, Toronto dispatch 20:00 (`TORONTO_DISPATCH_MINUTE`), `TORONTO_DEMAND`, and the Riverside event (`TORONTO_EVENT`). |
| Validation | `src/domain/validation.ts` | `validAssumptionValue` is shared by the engine, store, persistence, and Settings. |
| Engine | `src/engine/**` | Pure TypeScript, deterministic, no browser APIs. Seven public functions in `index.ts`. |
| Store | `src/state/operations.ts` | One Zustand store. Live clock (`bindClock`), previews, replay, comparison, demo. |
| Data loading | `src/state/cityDatasets.ts`, `src/data/toronto.json` | `loadTorontoCity` fetches the bundled dataset and validates it with `validateGeographicCity`. |
| Persistence | `src/state/persistence.ts` | Versioned envelope `wastewise.preferences.toronto.v1`, validated field by field. |
| Shell | `src/app/App.tsx`, `AppShell.tsx` | Hash routes, demo guide, preloading (`VIEWS`), focus and scroll on navigation. |
| Views | `src/features/*` | overview, city2d (Leaflet and the shared map presentation), city3d (Three.js), routes, comparison, settings. |
| Tests | `src/**/*.test.ts(x)`, `tests/e2e/*.spec.ts` | Vitest with jsdom for components. Playwright for browser flows. Unit tests load Toronto through `src/test-fixtures/toronto.ts`. |

Ownership areas: Integration owns root configuration, domain, shell, state, docs and browser tests; Engine owns `src/engine/` and its tests; Maps owns `src/features/city2d/` and `src/features/city3d/`; Analytics owns the other feature folders. One developer may work across them, but contract changes still need to be recorded in CONTRACTS.md and PROGRESS.md.

## Invariants that are easy to break

1. **Determinism.** The same dataset and seeds give the same demand, plans, and results. `simulation.test.ts` compares incremental and direct runs and repeated comparisons. Never use `Math.random()` or wall-clock time in the engine. Use `createRandom(seed, stream)`.
2. **Mass balance.** Initial stored + generated = collected + overflow + ending stored, per bin and citywide. `expectConservation` in `simulation.test.ts` checks it. Keep it green for any engine change, including M19.
3. **Fair comparison.** Both policies get one demand tape, one starting state, the same fleet, and the same dispatch calendar. Forecasts see only observed snapshots and announced events, never the tape.
4. **Read-only previews and replay.** `planRoutes` previews and route replay must not change the run ledger. Tests in `operations.test.ts` and `simulation.test.ts` enforce this.
5. **Demo is a sandbox.** The store saves only changed preference fields and never during a demo (`createOperationsStore` subscriber). Do not go back to saving the whole preferences object, or a finished demo will overwrite user settings. Covered by a unit test and a browser test.
6. **Navigation keeps the clock visible.** `AppShell` scrolls to the top and focuses `<main>` with `preventScroll`. Covered by the demo workflow test (`scrollY = 0`).
7. **Preloading list.** If you add a workspace, add its loader to `VIEWS` in `App.tsx`. The browser test blocks script requests after preload and visits every page.
8. **One metric list.** `COMPARISON_METRICS` in `src/features/comparison/comparisonMetrics.ts` drives the table, the chart selector, and the CSV. Add metrics there only.
9. **Sign convention.** The engine's `differences` are reductions (positive = adaptive lower). The UI and CSV show the negated value as a change (−8.5% = adaptive 8.5% lower).
10. **Simulated labelling and offline use.** Every results surface says simulated. No runtime network requests: the first browser test aborts any off-origin request and fails if one happens.
11. **Accessible names used by tests.** Many e2e selectors use roles and labels ("Step simulation one hour", "Route playback", "Inspect LR-06639", "Download CSV"). Renaming one means updating the tests and the demo script.

## Toronto pilot

Start with the [pilot bounds and coverage](TORONTO_PILOT.md), [source verification](DATA_SOURCES.md), [reproduction commands](DATA_PIPELINE.md), and [presentation walkthrough](DEMO_SCRIPT.md#toronto-pilot-walkthrough). The app loads the Toronto dataset at startup. If it cannot load, the page shows an error with a **Try again** button. Both map views share the same simulation state.

The pilot runs only public litter operations. Three published 2026 residential calendars are contextual. City data is bundled at build time, with the source extracts and licence recorded separately. Check the tracker for the demo-machine measurements and remaining rehearsal tasks.

## Handoff rule

Before handing off, run `npm run check` and `npm run test:e2e` and record the actual counts, the date, and any issues in PROGRESS.md under the milestone. Never mark a milestone DONE without passing checks.
