# WasteWise

WasteWise is an offline browser simulator for predictive municipal waste collection. It compares a fixed collection schedule with an adaptive, forecast-driven policy on the same city, fleet, and demand. Choose fictional Harbor City or the Toronto Pilot, which uses real municipal geography and simulated waste operations.

The Toronto pilot extends the 1.0.0 simulator. See the [pilot report](docs/TORONTO_PILOT.md) and [changelog](CHANGELOG.md).

## Run it

On Windows, double-click `run.bat`. It finds Node, installs dependencies on the first run, starts the app, and opens your browser at http://localhost:5173. Run `run.bat preview` to build and serve the production version at http://localhost:4173 instead, which is closest to what you would present. If Node is installed somewhere unusual, set `WASTEWISE_NODE` to the folder that contains `node.exe`.

Manual setup on any platform (Node.js 22.12 or newer in the 22 release line; `.nvmrc` pins the tested version):

```sh
nvm use
npm ci
npm run dev
```

Open `http://localhost:5173/?city=toronto` for the Toronto walkthrough. The **City environment** selector switches between Toronto and Harbor City. The Toronto asset is bundled locally.

## What it does

- **Overview:** live city status, collection alerts, fleet activity, fill trend, waste mix, and district breakdown.
- **Digital Twin:** the same city in an offline 2D map (Leaflet, no tile server) and a 3D scene (Three.js), with shared bin selection, filters, animated trucks, and recorded route replay. The 3D view falls back to 2D when WebGL is unavailable.
- **Route Optimizer:** previews a dispatch for either policy, with per-truck itineraries, capacity reservations, unassigned bins with reasons, and replays of completed shifts.
- **Strategy Comparison:** runs both policies on one demand tape for 1–14 simulated days, with an optional festival event, charts, a full metrics table, and CSV download.
- **Settings and Methodology:** editable fuel, emissions, cost, and fleet assumptions with validation, plus the formulas behind every estimate.
- **Demo mode:** a six-step guided walkthrough that starts from the same city, clock, settings, and fill levels every time. See the [demo script](docs/DEMO_SCRIPT.md).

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

- [Handoff for the next developer or coding agent](docs/HANDOFF.md): start here.
- [Milestone tracker](docs/PROGRESS.md) and [master plan](MASTER_PLAN.md).
- [Contracts](docs/CONTRACTS.md), [architecture](docs/ARCHITECTURE.md), [decisions](docs/DECISIONS.md).
- [Methodology](docs/METHODOLOGY.md), [known limitations](docs/KNOWN_LIMITATIONS.md), [demo script](docs/DEMO_SCRIPT.md).

## Toronto geography and sources

The pilot covers Riverside–Leslieville. The road graph has 804 nodes and 944 edges, 94 municipal receptacles, and 1,600 mapped building outline parts. The simulator models public litter operations. Published residential schedules appear as historical context for 2026. The presentation uses Commissioners Transfer Station as an assumed start/end point.

Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/). WasteWise is an independent hackathon prototype with no City of Toronto affiliation. [Source details](docs/DATA_SOURCES.md) · [Pinned inputs and regeneration](docs/DATA_PIPELINE.md) · [Source manifest](data/sources/toronto/manifest.json)
