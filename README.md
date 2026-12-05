# WasteWise

WasteWise is an offline browser simulator for predictive municipal waste collection. It compares a fixed collection schedule with an adaptive, forecast-driven policy on the same city, fleet, and demand. It runs on the Toronto Pilot: 94 documented public litter locations in Riverside–Leslieville on real City of Toronto streets, with simulated waste operations.

See the [pilot report](docs/TORONTO_PILOT.md) and [changelog](CHANGELOG.md).

## Run it

On Windows, double-click `run.bat`. It finds Node, installs dependencies on the first run, starts the app, and opens your browser at http://localhost:5173. Run `run.bat preview` to build and serve the production version at http://localhost:4173 instead, which is closest to what you would present. If Node is installed somewhere unusual, set `WASTEWISE_NODE` to the folder that contains `node.exe`.

On macOS, double-click `run.command` or use `./run.command preview` in Terminal. Both launchers use Node 22, the same lockfile and the same Vite application. Install the dependencies and browser once while online.

Manual setup on any platform (Node.js 22.12 or newer in the 22 release line; `.nvmrc` pins the tested version):

```sh
nvm use
npm ci
npm run dev
```

The app opens in City with a daylight Toronto traffic preview and a paused waste clock. Overview and the other workspaces are available from the navigation rail. The app runs without an internet connection after setup.

## What it does

- **Overview:** live city status, collection alerts, fleet activity, fill trend, waste mix, and district breakdown.
- **Digital Twin:** the same city in an offline 2D map (Leaflet, no tile server) and a 3D scene (Three.js), with shared bin selection, filters, animated trucks, and recorded route replay. The 3D view falls back to 2D when WebGL is unavailable.
- **Route Optimizer:** previews a dispatch for either policy, with per-truck itineraries, capacity reservations, unassigned bins with reasons, and replays of completed shifts.
- **Strategy Comparison:** runs both policies on one demand tape for 1–14 simulated days, with an optional Riverside demand event, charts, a full metrics table, and CSV download.
- **Settings and Methodology:** editable fuel, emissions, cost, and fleet assumptions with validation, plus the formulas behind every estimate.
- **Demo mode:** a six-step guided walkthrough that starts from the same city, clock, settings, and fill levels every time. See the [demo script](docs/DEMO_SCRIPT.md).

## Living Toronto

The desktop workspace is the primary presentation layout. Start with Balanced at 1920×1080.

Open **Digital Twin → 3D City → Living Toronto tour**. The tour starts at 09:00, with civilian traffic moving on the imported Toronto streets. Inspect a bin, preview an adaptive route, follow a recorded truck into its first stop, and compare the two collection policies. The original six-step overview demo remains available in the sidebar.

Use the **Camera** menu for street level, bin inspection and truck follow. **Free exploration** returns to the prior view after an inspection. The map controls include fullscreen, a local clock control, and the same route and building layers used by the map. **Map layers and display** includes the traffic pause, density, effective graphics preset, measured frame rate while running and browser-reported GPU.

| Preset | Default civilian vehicles | Adjustable maximum | Rendering |
| --- | ---: | ---: | --- |
| Performance | 32 | 50 | Reduced render resolution, daylight cycle and basic materials |
| Balanced | 48 | 100 | Directional shadows, detailed near-field models and illuminated streets |
| Ultra | 144 | 200 | Higher shadow resolution, screen-space contact occlusion and subtle bloom |

The renderer requests a high-performance GPU. Persistent slow frames lower decorative quality and then vehicle density. The waste engine keeps its own clock, fleet and accounting. Real Toronto geography · Simulated traffic and waste operations.

### Benchmark the presentation machine

Use the installed Node 22 and run the following from the project root. The hardware benchmark builds a local production preview, opens a separate Chromium window and exercises each preset at a 1920×1080 viewport.

```sh
npx playwright install chromium
npm run benchmark:city
```

On the RTX 4070 Laptop machine, use `npm run benchmark:city -- --require-rtx4070`. This checks the actual WebGL renderer before sampling. If Windows selects integrated graphics, select the high-performance NVIDIA adapter for the benchmark's Chromium executable in Windows graphics settings, restart Chromium, and repeat. Check the renderer shown in the Digital Twin in the browser used for the presentation as well. The JSON report includes the adapter, browser version, actual drawing-buffer size, effective preset, vehicle count, GPU-completed frames per second and 95th-percentile frame interval.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build in `dist/` |
| `npm run preview` | Serve the production build |
| `npm run check` | Release gate: typecheck, lint, unit tests, production build |
| `npm run test` | Unit and component tests (Vitest) |
| `npm run test:e2e` | Browser tests (Playwright, Chromium); builds and serves the app itself |

Before the first browser test run on a new machine, install the browser with `npx playwright install chromium`.

## Project layout

```
src/
  domain/      shared types, defaults, geometry, validation (no logic beyond pure helpers)
  engine/      city, demand, forecasting, routing, simulation, metrics (no browser or UI imports)
  state/       Zustand store, live clock, preference persistence
  app/         application shell, navigation, demo guide
  features/    overview, city2d, city3d, routes, comparison, settings views
tests/e2e/     Playwright browser tests
docs/          tracker, contracts, architecture, methodology, demo script, limitations, handoff
```

## Documentation

- [Handoff for the next developer](docs/HANDOFF.md): start here.
- [Milestone tracker](docs/PROGRESS.md) and [master plan](MASTER_PLAN.md).
- [Contracts](docs/CONTRACTS.md), [architecture](docs/ARCHITECTURE.md), [decisions](docs/DECISIONS.md).
- [Methodology](docs/METHODOLOGY.md), [known limitations](docs/KNOWN_LIMITATIONS.md), [demo script](docs/DEMO_SCRIPT.md).

## Toronto geography and sources

The pilot covers Riverside–Leslieville. The road graph has 804 nodes and 944 edges, 94 municipal receptacles, and 1,600 mapped building outline parts. The simulator models public litter operations. Published residential schedules appear as historical context for 2026. The presentation uses Commissioners Transfer Station as an assumed start/end point.

Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/). WasteWise is an independent hackathon prototype with no City of Toronto affiliation. [Source details](docs/DATA_SOURCES.md) · [Pinned inputs and regeneration](docs/DATA_PIPELINE.md) · [Source manifest](data/sources/toronto/manifest.json)
