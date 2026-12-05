# Known limitations

- All waste operations and results are simulated. Only the streets, buildings, and receptacle locations come from City of Toronto data. Real fleets require validation with verified route, sensor, service, and disposal data.
- The graph omits traffic, congestion, turn restrictions, depots outside the city, vehicle breakdowns, unload cycles, and collection category compatibility.
- The forecast estimates filling from a simplified generation model. Telemetry error, missed readings, differentiated service windows, and forecast intervals would need pilot calibration.
- Modeled labor and fuel cover a portion of operating costs. Tailpipe CO₂ omits other greenhouse gases and lifecycle emissions.
- The adaptive planner uses deterministic heuristics. Results depend on demand, the available fleet, thresholds, and the dispatcher’s operating constraints.
- WebGL availability and frame rate depend on the browser and device. The offline 2D map supports the same city, shared selection, and route playback.
- Preferences persist locally. The running clock, ledgers, and results start fresh after a reload.
- Live demand runs for 30 simulated days before the clock stops. Comparison duration is selectable up to 14 days in the UI.
- Chromium is the automated release browser. Rehearse on the presentation machine to confirm WebGL performance.
- The 1.0.0 checks ran on Node 24.22.1 because Node 22 was not installed on the release machine. Everything passed, with only npm engine warnings. Re-run `npm run check` and `npm run test:e2e` on Node 22.23.5 before an official release.
- Release 1.0.0 predates some of the current parent repository structure. The tracker records historical checkpoints and the M19 integration branch.
- Automated 3D tests run on Chromium's software WebGL renderer, which logs driver warnings unrelated to the app. They confirm rendering, selection, and replay, not frame rate on real hardware.
- The comparison page edits one scenario event, the Riverside demand event (start time, duration, multiplier). Multiple or custom events are not exposed in the interface.
- The settings and replay controls are tuned for mouse, touch, and keyboard. A full screen-reader audit has not been done.

## Toronto pilot

- The pilot covers part of Riverside–Leslieville. Connectivity uses a larger set of surrounding streets for the facility corridor. The map omits some roads, turn restrictions, access hours, local regulations, traffic, closures, and private approaches. It is for simulation and does not serve as truck navigation.
- The City publishes frequency in days serviced per week. The model places those days on a weekly calendar, uses a configurable modeled time, and uses a five-day fallback for two unmatched bins. Actual routes, dispatch times, additional within-day service, and operating schedules are outside this dataset.
- The site models Commissioners Transfer Station as a public-road start/end point. It does not model the on-site yard, unloading, or actual dispatch of City trucks.
- The bundled residential data covers three intersecting 2026 daytime calendars. It is contextual. The public litter baseline and optimizer do not run residential collection.
- Building outlines are roof parts and can overlap. Selection favors larger polygons to keep rendering responsive. Heights are LiDAR-derived or deterministic estimates. Tree placement, façade details, street widths, sidewalk edges and furniture shapes are illustrative. Road access and the surveyed receptacle point can differ, so a generic housing can appear on an inferred curb or pavement.
- The pilot has no sensor feed. Capacity, demand, fill, staffing, fuel, cost, emissions, and reported policy differences are modeled. Live hardware rehearsal and a full screen-reader audit remain separate from the automated checks.

## Graphics and hardware

- The scene models traffic arrivals, signals and car following for presentation. It omits intersection conflict resolution for all turning movements, pedestrian right-of-way, collision physics and validated traffic counts.
- The imported WR codes describe municipal assets without establishing a surveyed 3D housing or collection mechanism. Generic single- and dual-opening housings make the points inspectable. The pilot supplies no verified wheeled residential carts.
- The recorded-event inspector shows the last few collections and the latest recorded overflow. A paused replay can be scrubbed in either direction. Pausing the live simulation or replay freezes the city animation.
- Browser power preference is a request. Adapter selection belongs to the browser and operating system. A software WebGL renderer starts at Performance. WebGL loss falls back to the local Toronto 2D map. The former Harbor City environment was removed in the Toronto-only release.
- The 1080p target applies to the presentation GPU. The milestone tracker distinguishes measured Mac performance and outstanding Windows/RTX sign-off. The browser does not expose a reliable dedicated-VRAM capacity measurement.

- M21’s opening traffic preview is independent of the paused waste clock. It turns off after navigation or direct clock interaction. A reduced-motion preference disables the opening preview animation.
- The Toronto-only release provides dataset retry and Toronto 2D fallback. Harbor City and city switching remain outside this release.
