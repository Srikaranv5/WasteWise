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
