# Engineering decisions

- **Browser-only deployment.** Vite ships a self-contained release. City geometry is generated locally and Leaflet uses `CRS.Simple` without a tile server.
- **Shared units and geometry.** Kilometer coordinates belong to the domain. Both maps use conversions from `src/domain/geometry.ts` and both route producers use actual road segments.
- **Known demand versus observed data.** Generate a tape once per scenario. Pass forecasts only observed bin snapshots and announced events. Give each comparison policy independent state.
- **Conservative capacity.** Reserve whole-bin capacity so a bin filling during a shift cannot violate truck limits.
- **Read-only playback.** Use engine timelines and renderer interpolation for animations. The store clock advances live operations or replay, one at a time.
- **Versioned preferences.** Save validated settings and view preferences. Recreate the operational state on startup with the project seed.
- **Development runtime.** Node 22.23.5 via the versioned Node binary supports the required stack. Vite 7 satisfies the verified pinned Tailwind plugin peers. Development dependencies are pinned in the lockfile.
- **Local checkpoints.** Separate Git worktrees isolate parallel engine, maps, and analytics edits. Scoped commits are integrated onto main and verified locally.
- **Demo is a sandbox.** Demo mode resets to default preferences for a repeatable walkthrough and persists nothing. Persistence saves changed fields only, so a finished demo cannot overwrite stored settings.
- **App-level form validation.** Settings disables native browser validation and uses the shared `validAssumptionValue` rule, so the form, the store, and the engine agree and every invalid field is named.
- **Preload after first paint.** Workspaces stay lazily split for a fast first load, then preload in the background for instant navigation during a presentation.
- **CSV over other export formats.** Comparison totals export as UTF-8 CSV with a byte order mark so spreadsheet tools show CO₂ correctly. The file repeats the simulated-results label and the scenario, duration, and seed.
- **Toronto only (M20).** The fictional Harbor City was removed. One real map keeps the demo, tests, and code paths focused, and the procedural generator no longer has to be maintained. Unit tests use the bundled Toronto dataset through a shared fixture. The preferences key from the pilot is kept so saved settings still load.
