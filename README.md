# WasteWise

**A digital twin of a real Toronto neighbourhood that shows a city when to empty its litter bins, before it spends anything on sensors or new trucks.**

WasteWise models the 94 public litter bins the City of Toronto has on record in Riverside–Leslieville, on the real street network. It forecasts how full each bin will get, plans truck routes around the bins that actually need service, and runs that policy side by side with today's fixed schedule on identical simulated demand.

![WasteWise 3D digital twin of Riverside–Leslieville](docs/screenshots/city.jpg)

*Real Toronto geography · Simulated waste operations*

## The problem

Public litter bins are usually emptied on a fixed schedule. Busy bins overflow between visits, spilling litter onto streets, into parks and into storm drains. Quiet bins get visits they don't need. A city that wants to change its schedule has no safe way to see the effect before it commits trucks, crews and money.

## Results

Simulated seven-day run on the pilot area with the default settings and demand seed 71037. Both policies use the same three trucks, streets, starting fill levels, demand and dispatch calendar. In both, TRK-01 and TRK-02 run the 20:00 shift. Under WasteWise, TRK-03 is a reserve truck: at 10:00 it goes out only if bins are forecast to overflow before the evening shift.

| Measure | Fixed schedule | WasteWise adaptive | Change |
| --- | ---: | ---: | ---: |
| Overflowing waste | 2,999 L | 312 L | **−90%** |
| Bin-hours spent overflowing | 918 | 116 | **−87%** |
| Urgent bins left out of a dispatch | 31 | 0 | **−100%** |
| Missed required collections | 0 | 0 | none |
| Distance driven | 132.5 km | 146.1 km | +10.3% |
| Estimated tailpipe CO₂ | 149.1 kg | 164.5 kg | +10.3% |
| Estimated operating cost | CAD 1,951 | CAD 2,121 | +8.8% |

Adaptive collection cuts overflow by 90% for about CAD 171 more per week, or roughly 6 cents per litre of overflow prevented. Over 14 simulated days, overflow falls 92% for 5.7% more cost. WasteWise shows the trade-off as it is: the extra stops add a few kilometres of driving. To reproduce these figures, open **Insights** and run **Standard operations** for 7 simulated days.

## Why it matters for a sustainable city

- **Cleaner streets and waterways.** Cutting overflow by 90% keeps litter out of parks, the Don River corridor and storm drains.
- **Emissions are measured, not assumed.** Each run reports fuel and tailpipe CO₂ for both policies, including when adaptive drives further.
- **No new hardware or vehicles.** The same three trucks are used, and the model starts from data the city already publishes.
- **Open and transparent.** It is built on City of Toronto open data, runs offline on a laptop, and shows its formulas and sources in the app.

## What's new

Most smart-waste products start by putting a fill sensor in every bin. WasteWise starts one step earlier: it lets a city test a collection policy on its own streets and its own published bin inventory before buying anything.

1. **A fair experiment built in.** Both policies receive one identical demand tape, fleet and calendar, so the comparison is like for like. Forecasts never see future demand.
2. **A real neighbourhood, not a toy grid.** Roads, one-way streets, 1,600 building footprints and every bin location come from City of Toronto data. The data pipeline reproduces the bundled map byte for byte.
3. **Explainable decisions.** Each bin shows why it is or isn't due for collection, urgent bins left out of a dispatch are listed with a reason, and a recorded shift can be replayed truck by truck.

## Practical viability

- **Cheap to start.** WasteWise runs in a browser, offline, on an ordinary laptop, using open data. A city can evaluate it before any sensor or software purchase.
- **Measured cost.** Projected from the seven-day run, the adaptive policy adds about CAD 8,900 a year in modelled operating cost in this pilot area and prevents about 140,000 L of overflow.
- **Clear path to a customer.** The buyers are city solid-waste departments and the contractors who run litter routes. Deployment starts with one district, a dispatcher approval step and matched control shifts. It then moves to a subscription per district or fleet once the pilot confirms the savings. Where a city already has fill sensors, a later version could use their readings in place of the forecast.

## How it works

```mermaid
flowchart LR
  A[City of Toronto open data<br/>10 datasets] --> B[Python data pipeline<br/>scripts/geo]
  B --> C[Toronto twin<br/>roads, 94 bins, buildings]
  C --> D[Simulation engine<br/>forecast, routing, events]
  D --> E[Browser app<br/>3D and 2D twin, routes, insights]
  E --> F[CSV export]
  F --> G[Council report<br/>scripts/report.py]
```

- **Data pipeline (Python).** Downloads 10 City of Toronto datasets, projects them to a local metric grid (EPSG:26917), and builds a directed road graph of 804 nodes and 944 road segments, including one-way streets. It snaps each bin to the road (maximum 14.1 m) and records checksums for every input.
- **Forecasting.** Exponential smoothing estimates each bin's fill rate from past observations and announced events, such as the Riverside demand event.
- **Routing.** Dijkstra shortest paths on the directed graph, urgency-ranked insertion that respects truck capacity and shift length, then bounded 2-opt route improvement. A daily 10:00 response run sends the reserve truck, TRK-03, only to bins forecast to overflow before the evening shift.
- **Simulation.** A deterministic discrete-event engine with seeded randomness. Waste is conserved: for every bin, tests check that starting waste plus generated waste equals collected waste plus overflow plus what remains.
- **Visualisation.** A Three.js 3D city with simulated traffic and a Leaflet 2D map that works without map tiles, sharing one simulation state.
- **Testing.** 60 unit and component tests, 30 browser tests in Chromium, and 5 geospatial data tests.

| Truck route replay | Fleet & Routes |
| --- | --- |
| ![Recorded truck shift replayed on the 3D map](docs/screenshots/replay.jpg) | ![Planned fleet and itinerary for the adaptive policy](docs/screenshots/routes.jpg) |

![Insights page comparing the two policies](docs/screenshots/insights.jpg)

## Python workshop: council report

`scripts/report.py` turns the CSV from **Insights → Download CSV** into a plain-English summary for a city councillor. It uses only standard Python, so there is nothing to install.

```sh
python scripts/report.py                       # newest WasteWise CSV in Downloads
python scripts/report.py path/to/comparison.csv
```

```
  Overflow volume                         2,998.56 L -> 312.23 L      large drop (-89.6%)       BETTER
  Urgent bins unassigned at dispatch              31 -> 0             eliminated (-100%)        BETTER
  ...
Bottom line
  WasteWise adaptive costs about CAD 171 more per week and cuts overflowing waste by 90%.
  Each litre of overflow prevented costs about CAD 0.06.
```

It applies the workshop basics: **variables** hold the scenario, days and totals; a **for loop** reads each row of the CSV; **if / elif / else** decides whether each result is better or worse and chooses the wording; and **strings** build the report with f-strings.

## Run it

On Windows, double-click `run.bat`. It finds Node, installs dependencies on the first run, starts the app, and opens your browser at http://localhost:5173. Run `run.bat preview` to build and serve the production version at http://localhost:4173, which is closest to what you would present. If Node is installed somewhere unusual, set `WASTEWISE_NODE` to the folder that contains `node.exe`.

On macOS, double-click `run.command`, or run `./run.command preview` in Terminal.

Manual setup on any platform, with Node.js 22.12 or newer in the 22 release line (`.nvmrc` pins the tested version):

```sh
nvm use
npm ci
npm run dev
```

The app runs without an internet connection after setup.

## A three-minute tour

1. The app opens on **City**, the 3D twin, with a daylight traffic preview and a paused waste clock.
2. Click **Demo mode** in the sidebar for a six-step guided walkthrough that starts from the same conditions every time. You can also click **Living Toronto tour** above the 3D map.
3. Click any bin to see its simulated fill, forecast, assigned truck and the City record it comes from.
4. Open **Insights**, choose a duration, and click **Run comparison**. Click **Download CSV**, then run the council report.

## What's in the app

- **City (Digital Twin):** the same city as an offline 3D scene and a 2D map, with shared bin selection, filters, animated trucks, simulated traffic and recorded route replay. It falls back to 2D when WebGL is unavailable.
- **Overview:** live city status, collection alerts, fleet activity, fill trend and waste mix.
- **Fleet & Routes (Route Optimizer):** previews a dispatch for either policy, with per-truck itineraries, capacity reservations, unassigned bins with reasons, and replays of completed shifts.
- **Insights (Strategy Comparison):** runs both policies on one demand tape for 1–14 simulated days, with an optional Riverside demand event, charts, a full metrics table and CSV download.
- **Settings (Settings and Methodology):** editable fuel, emissions, cost and fleet assumptions with validation, the formulas behind every estimate, and the data sources.

## Limitations

All waste operations are simulated. Only the streets, buildings and bin locations come from City data. The model omits traffic congestion, unloading trips and vehicle breakdowns, and costs and fill rates are illustrative until a real pilot calibrates them. See [known limitations](docs/KNOWN_LIMITATIONS.md) and the [methodology](docs/METHODOLOGY.md).

## Data and licence

The pilot covers Riverside–Leslieville. Its road graph has 804 nodes and 944 edges, 94 municipal receptacles and 1,600 mapped building outline parts. Published 2026 residential schedules appear as context only. The simulation uses Commissioners Transfer Station as an assumed start and end point for trucks.

Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/). WasteWise is an independent hackathon prototype with no City of Toronto affiliation. [Source details](docs/DATA_SOURCES.md) · [Pinned inputs and regeneration](docs/DATA_PIPELINE.md) · [Source manifest](data/sources/toronto/manifest.json) · [Pilot report](docs/TORONTO_PILOT.md)

## For developers

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build in `dist/` |
| `npm run preview` | Serve the production build |
| `npm run check` | Release gate: typecheck, lint, unit tests, production build |
| `npm run test` | Unit and component tests (Vitest) |
| `npm run test:e2e` | Browser tests (Playwright, Chromium); builds and serves the app itself |
| `npm run benchmark:city` | Graphics benchmark of each preset at 1920×1080 |

Before the first browser test run on a new machine, install the browser with `npx playwright install chromium`. On the RTX 4070 presentation laptop, run `npm run benchmark:city -- --require-rtx4070`, which confirms the browser is using the NVIDIA GPU before it measures. If Windows picks integrated graphics, set the benchmark's Chromium to the high-performance GPU in Windows graphics settings and repeat.

**Graphics presets** (City → Graphics): Performance (32 civilian vehicles, reduced resolution), Balanced (48, shadows and detailed models) and Ultra (144, higher-resolution shadows and bloom). Start presentations on Balanced at 1920×1080.

```
src/
  domain/        shared types, defaults, geometry, validation
  engine/        demand, forecasting, routing, simulation, metrics (no browser or UI imports)
  state/         Zustand store, live clock, preference persistence
  app/           application shell, navigation, demo guide
  features/      overview, city2d, city3d, routes, comparison, settings views
  data/          bundled Toronto dataset
scripts/geo/     Python data pipeline and graphics benchmark
scripts/report.py  council report from a comparison CSV
data/sources/    pinned, checksummed City of Toronto extracts
tests/e2e/       Playwright browser tests
docs/            handoff, tracker, contracts, architecture, methodology, demo script
```

Start with the [handoff](docs/HANDOFF.md), then the [milestone tracker](docs/PROGRESS.md), [contracts](docs/CONTRACTS.md), [architecture](docs/ARCHITECTURE.md) and [decisions](docs/DECISIONS.md). The [demo script](docs/DEMO_SCRIPT.md) has the presentation walkthrough and answers to common judge questions.
