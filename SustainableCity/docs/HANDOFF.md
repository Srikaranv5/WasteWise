# WasteWise handoff · release 1.0.0

This is the starting point for the next developer or coding agent (Codex, Claude Code, or a person). It describes the state as of 2026-12-05, how to verify it, what is easy to break, and what to build next.

Read in this order: this file → [AGENTS.md](../AGENTS.md) → [PROGRESS.md](PROGRESS.md) → [CONTRACTS.md](CONTRACTS.md) → [ARCHITECTURE.md](ARCHITECTURE.md). [HANDOFF_M00.md](HANDOFF_M00.md) is the original kickoff note and is kept for history only.

## State

- Milestones M00–M18 are DONE. **M19, the Toronto pilot district map, is the only open milestone.** Its scope, contract impact, acceptance criteria, and risks are in [PROGRESS.md](PROGRESS.md#m19--toronto-pilot-district-map-planned).
- The app is feature complete for the demo: Overview, Digital Twin (2D and 3D), Route Optimizer, Strategy Comparison with CSV export, Settings and Methodology, and a six-step demo mode.
- Final verification on 2026-12-05:
  - `npm run check`: typecheck, lint, 51/51 unit tests in 14 files, and a production build with no warnings.
  - `npm run test:e2e`: 24/24 Chromium tests.
  - `run.bat` worked in both dev and preview modes.
- There is no Git history. The folder is not a Git repository. Before parallel work, run `git init`, commit the current tree as the 1.0.0 baseline, and only then follow the worktree rules in `AGENTS.md`.

## Run and verify

```sh
npm ci                              # or let run.bat do it
npm run dev                         # http://localhost:5173
npm run check                       # must pass before any handoff
npx playwright install chromium     # once per machine
npm run test:e2e                    # builds, serves on 127.0.0.1:4173, runs Chromium
```

On Windows, `run.bat` (dev) and `run.bat preview` (production build) do the same without a terminal. Expected results today: 51 unit tests and 24 browser tests, all passing.

### Environment notes

- `package.json` pins Node `>=22.12 <23`, and `.nvmrc` says 22.23.5. The release machine only had Node 24.22.1 at `C:\Users\johnc\Desktop\Coding\Claude Code\_tools\node`. Everything passes on it with npm `EBADENGINE` warnings only. `src/test/bootstrap.test.ts` asserts the engines field, so keep it unless the team deliberately moves to Node 24.
- PowerShell 5.1 `Set-Content -Encoding utf8` writes a byte order mark. A BOM at the start of a `.ts` file breaks nothing in Vite, but a BOM inside a string or regex fails lint with `no-irregular-whitespace`. Prefer an editor or `Out-File` without a BOM. In code that needs the character, write `String.fromCharCode(0xfeff)` (see `comparisonMetrics.ts`).
- Headless Chromium uses software WebGL and logs GPU driver warnings. They are not app errors. The tests fail only on page errors and `console.error`.
- On Windows, `npm run check` prints nothing to stderr now. If the Vite chunk warning comes back, a new eager chunk has grown past 1,000 kB.

## Code map

| Area | Path | Notes |
| --- | --- | --- |
| Contracts | `src/domain/model.ts`, `views.ts` | Source of truth. Change only with agreement (see CONTRACTS.md). |
| Defaults and units | `src/domain/config.ts`, `geometry.ts` | City seed 47031, demand seed 71037, 3 trucks, 08:00 dispatch. |
| Validation | `src/domain/validation.ts` | `validAssumptionValue` is shared by the engine, store, persistence, and Settings. |
| Engine | `src/engine/**` | Pure TypeScript, deterministic, no browser APIs. Eight public functions in `index.ts`. |
| Store | `src/state/operations.ts` | One Zustand store. Live clock (`bindClock`), previews, replay, comparison, demo. |
| Persistence | `src/state/persistence.ts` | Versioned envelope `wastewise.preferences`, validated field by field. |
| Shell | `src/app/App.tsx`, `AppShell.tsx` | Hash routes, demo guide, preloading (`VIEWS`), focus and scroll on navigation. |
| Views | `src/features/*` | overview, city2d (Leaflet and the shared map presentation), city3d (Three.js), routes, comparison, settings. |
| Tests | `src/**/*.test.ts(x)`, `tests/e2e/*.spec.ts` | Vitest with jsdom for components. Playwright for browser flows. |

Ownership areas (Integration, Engine, Maps, Analytics) are listed in `AGENTS.md`. A single agent may work across them, but contract changes still need to be recorded in CONTRACTS.md and PROGRESS.md.

## Invariants that are easy to break

1. **Determinism.** The same seeds give the same city, demand, plans, and results. `simulation.test.ts` compares incremental and direct runs and repeated comparisons. Never use `Math.random()` or wall-clock time in the engine. Use `createRandom(seed, stream)`.
2. **Mass balance.** Initial stored + generated = collected + overflow + ending stored, per bin and citywide. `expectConservation` in `simulation.test.ts` checks it. Keep it green for any engine change, including M19.
3. **Fair comparison.** Both policies get one demand tape, one starting state, the same fleet, and the same dispatch calendar. Forecasts see only observed snapshots and announced events, never the tape.
4. **Read-only previews and replay.** `planRoutes` previews and route replay must not change the run ledger. Tests in `operations.test.ts` and `simulation.test.ts` enforce this.
5. **Demo is a sandbox.** The store saves only changed preference fields and never during a demo (`createOperationsStore` subscriber). Do not go back to saving the whole preferences object, or a finished demo will overwrite user settings. Covered by a unit test and a browser test.
6. **Navigation keeps the clock visible.** `AppShell` scrolls to the top and focuses `<main>` with `preventScroll`. Covered by the demo workflow test (`scrollY = 0`).
7. **Preloading list.** If you add a workspace, add its loader to `VIEWS` in `App.tsx`. The browser test blocks script requests after preload and visits every page.
8. **One metric list.** `COMPARISON_METRICS` in `src/features/comparison/comparisonMetrics.ts` drives the table, the chart selector, and the CSV. Add metrics there only.
9. **Sign convention.** The engine's `differences` are reductions (positive = adaptive lower). The UI and CSV show the negated value as a change (−8.5% = adaptive 8.5% lower).
10. **Simulated labelling and offline use.** Every results surface says simulated. No runtime network requests: the first browser test aborts any off-origin request and fails if one happens.
11. **Accessible names used by tests.** Many e2e selectors use roles and labels ("Step simulation one hour", "Route playback", "Inspect BIN-001", "Download CSV"). Renaming one means updating the tests and the demo script.

## What to build next

### M19 · Toronto pilot district (planned)

Follow the scope in PROGRESS.md. Recommended order:

1. Agree on the contract changes with the user first:
   - `createCity` becomes a loader for a bundled dataset.
   - Districts become wards or collection areas.
   - Dispatch moves from one daily window to a weekly calendar per district (garbage/recycling alternation).
   - Building geometry needs a source or a simplified fallback.
2. Pick the pilot area and confirm the current status of the data sources:
   - Toronto Open Data: the Centreline is marked retired, so check what replaced it.
   - OpenStreetMap: roads and `amenity=waste_basket` points.
   - The City's curbside collection schedule data.
   - Check each source's licence: Open Government Licence – Toronto, ODbL.
3. Write an offline preprocessing script (outside the runtime) that projects to planar kilometres, snaps bins to road nodes, checks connectivity, and emits a JSON file bundled under `src/` or `public/`.
4. Keep demand simulated and labelled. Keep the Harbor City generator for tests and as a fallback until the Toronto data passes every invariant above.
5. Acceptance (from PROGRESS.md):
   - The road graph is connected and every bin is reachable from the depot.
   - Both maps render the same data.
   - Comparison stays deterministic and keeps mass balance.
   - A 7-day comparison finishes in under 2 s.
   - Every source is credited in Settings and the README.

### Smaller follow-ups (not milestones yet)

- Re-run the full verification on Node 22.23.5, then `git init` and commit the baseline.
- Rehearse the demo on the presentation laptop and note the 3D frame rate (unmeasured; CI uses software WebGL).
- Full screen-reader pass over the Digital Twin and replay controls.
- The comparison UI edits a single festival event. Multiple or custom events would need a small UI and contract review.

## Handoff rule

Before handing off, run `npm run check` and `npm run test:e2e` and record the actual counts, the date, and any issues in PROGRESS.md under the milestone. Never mark a milestone DONE without passing checks.
