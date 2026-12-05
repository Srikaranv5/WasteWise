# Architecture

The Vite app runs entirely in the browser. `domain` contains data contracts, shared defaults, and geometry conversion. `engine` calculates city geometry, demand, historical forecasts, plans, events, and metrics. It imports domain and standard JavaScript only. `state` owns the current run and calls the engine. `app` connects feature views to state and controls navigation.

Leaflet and Three.js project the shared city and use the same selected bin. Replay consumes recorded routes and service intervals. Comparison runs two separate ledgers against one demand tape. Costs and emissions derive from completed activity and configurable assumptions.

## Runtime flow

- `src/main.tsx` mounts `App`. `App` creates one operations store from the engine, binds the 500 ms live clock, and lazily loads each workspace. About 1.2 s after startup it preloads every workspace and the 3D scene so later navigation never waits on a download.
- The store (`src/state/operations.ts`) owns the city, the live run, the demand tape, forecasts, metrics, previews, replay, comparison, preferences, and the demo step. Views receive immutable data and explicit actions through `src/domain/views.ts`.
- Live play advances 30 simulated minutes per tick times the speed (1×, 2×, 4×, 8×) and stops at the end of the 30-day tape. Replay advances only its own playback minute and never changes the ledger.
- Comparisons run on a short timeout so the "Running" state renders first. Any configuration or assumption change cancels a pending run and clears stale results.

## Persistence and demo mode

Preferences (map mode, speed, live scenario, live policy, operating assumptions) are stored under `wastewise.preferences.toronto.v1` as a versioned envelope and validated field by field on load. The store saves only the fields a user changes, and saves nothing while the demo is active. The demo runs on default preferences, so finishing it keeps the demo results on screen without overwriting stored choices.

## Navigation and accessibility

Pages use hash routes (`#overview`, `#twin`, `#routes`, `#comparison`, `#settings`). A page change scrolls to the top and moves focus to `<main>` without scrolling, so the clock stays in view. The narrow-screen drawer traps focus and returns it on close. The comparison table keeps explicit table roles when it restyles rows as cards on phones.

## Build

Vite splits each workspace, Recharts, and the Three.js scene into separate chunks. Only the lazily loaded 3D scene exceeds 500 kB (about 930 kB, 253 kB gzip), so the warning limit is set to 1,000 kB in `vite.config.ts`.

## Toronto dataset integration

The application runs on one versioned geographic dataset. At startup the Toronto loader reads the bundled same-origin JSON asset and checks its schema and graph. Only then does the app create the store and the workspace. A failed load shows an error with a **Try again** button. Preferences use the Toronto key from the pilot, so earlier saved settings still load.

The development pipeline pins source extracts, projects geometry, builds and validates the directed road graph, and writes a compact data asset. The browser does not contact dataset providers. The pure engine schedules collection using a calendar provider and caches Dijkstra searches by city. Heap-based search and directed 2-opt work with both street networks. Maps, route details, and recorded animation use the same road polylines.

Toronto uses Canvas-backed Leaflet vectors and tiled, merged Three.js building meshes. Three.js draws road surfaces on the same polyline centreline and retains the 2D fallback. The Three.js chunk loads lazily. Camera mode, graphics quality, and data layers can be set independently of simulated operations.

## Living Toronto renderer

The Three.js scene groups static buildings and street geometry, and batches cars, signals and receptacles into instanced meshes. Rendering uses metre-scale assets, camera-distance detail and bounded directional shadow updates. Presets trade render resolution, effects and traffic density. Ultra adds depth-based contact occlusion and bloom in a single compositing pass.

The civilian subsystem caches closed routes on the same directed road graph. Renderer-owned state advances on frame time and uses the run configuration identity for resets. Waste-truck animation still reads the engine timeline, and recorded bin history is derived by the presentation layer from committed run data.
