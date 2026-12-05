# Known limitations

- Harbor City and all results are simulated. Real fleets require validation with verified route, sensor, service, and disposal data.
- The graph omits traffic, congestion, turn restrictions, depots outside the city, vehicle breakdowns, unload cycles, and collection category compatibility.
- The forecast estimates filling from a simplified generation model. Telemetry error, missed readings, differentiated service windows, and forecast intervals would need pilot calibration.
- Modeled labor and fuel cover a portion of operating costs. Tailpipe CO₂ omits other greenhouse gases and lifecycle emissions.
- The adaptive planner uses deterministic heuristics. Results depend on demand, the available fleet, thresholds, and the dispatcher’s operating constraints.
- WebGL availability and frame rate depend on the browser and device. The offline 2D map supports the same city, shared selection, and route playback.
- Preferences persist locally. The running clock, ledgers, and results start fresh after a reload.
- Live demand runs for 30 simulated days before the clock stops. Comparison duration is selectable up to 14 days in the UI.
- Chromium is the automated release browser. Rehearse on the presentation machine to confirm WebGL performance.
- The 1.0.0 checks ran on Node 24.22.1 because Node 22 was not installed on the release machine. Everything passed, with only npm engine warnings. Re-run `npm run check` and `npm run test:e2e` on Node 22.23.5 before an official release.
- The project folder is not a Git repository. The tracker records dated checkpoints instead of commit hashes, and the worktree workflow in `AGENTS.md` applies only after `git init`.
- Automated 3D tests run on Chromium's software WebGL renderer, which logs driver warnings unrelated to the app. They confirm rendering, selection, and replay, not frame rate on real hardware.
- The comparison page edits one scenario event, the Harbor Festival (district, start time, duration, multiplier). Multiple or custom events are not exposed in the interface.
- The settings and replay controls are tuned for mouse, touch, and keyboard. A full screen-reader audit has not been done.
