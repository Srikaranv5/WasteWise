# WasteWise · 3:30 demonstration

Start the production build with `run.bat preview` (or `npm run build` then `npm run preview`) and open it in Chrome. Start on Overview. Click **Demo mode** to restore the same city, clock, settings, and starting fill levels. The guide bar at the top shows "Step N of 6", and its button advances the tour in this order: **Open the digital twin**, **Announce the Riverside event**, **Preview adaptive routes**, **Replay a completed shift**, **Compare both strategies**, **Finish demo**. Open the page once before the presentation so the browser can initialize the graphics layer; every workspace and the 3D scene preload in the background about a second after the page opens.

The demo is a sandbox. It runs on default settings and saves nothing, so a presenter's own saved settings come back on the next reload. **Finish demo** and the close button hide the guide and leave the current results on screen. **Reset simulation** during the demo restarts the tour from step 1.

| Time | On screen | What to say |
| --- | --- | --- |
| 0:00–0:25 | Overview, initial alert list | “A fixed waste route serves bins whether they need collection or not. WasteWise tests when a city can skip low-value stops while keeping service reliable.” |
| 0:25–0:50 | City overview and fleet metrics | “These are 94 documented public litter locations in Riverside–Leslieville on real Toronto streets. Fill and collection are simulated, with a shared clock and three trucks.” |
| 0:50–1:25 | Open the digital twin. Orbit, zoom, and inspect a bin. | “Current volume, capacity, and recent generation determine the forecast. The color and forecast follow the same bin on both maps.” |
| 1:25–1:55 | Announce the Riverside event. Inspect a highlighted receptacle. | “An announced event raises demand across the pilot area. The forecast uses that announcement plus recent observations. It cannot see tomorrow’s random demand.” |
| 1:55–2:30 | Preview adaptive routes, inspect reservations, then replay a completed shift. | “The optimizer finds road paths, fits each truck’s capacity and shift, and improves the order. This replay follows recorded travel and service. It changes no collection figures.” |
| 2:30–3:05 | Compare both strategies. Read the actual results from the page. | “Both policies receive the same demand, bins, fleet, and dispatch calendar. This run estimates [read distance or emissions change] while [read overflow outcome].” |
| 3:05–3:30 | Settings or comparison result. | “A municipal pilot would start with one district, matched control shifts, read-only sensor ingestion, and dispatcher review. A subscription could cover fleet and district scale after a pilot validates results.” |

If WebGL is unavailable, show the same view and truck replay on the 2D map. Use the selected bin panel to make the planned collection decision visible. If a judge asks for the numbers, **Download CSV** on Strategy Comparison saves the full table, labelled as simulated.

## Judge questions

- **How does forecasting work?** Exponential smoothing estimates the generation rate from observations. Initial or unobserved bins use an illustrative prior. The announced event schedule adjusts the forecast over the next collection opportunity.
- **Why no trained model?** The simulated problem has sparse observations and an explainable decision rule. A learned model needs calibrated sensor and route history and should beat this baseline on held-out data.
- **What makes routing intelligent?** Dijkstra gives valid shortest road paths. A greedy heuristic assigns urgent bins with feasible insertion, followed by bounded 2-opt. Full bin capacity is reserved and the route must return within the shift.
- **How is the comparison fair?** One demand tape, city, starting bins, dispatch calendar, fleet, and cost model feed two independent ledgers.
- **How are emissions calculated?** Completed road kilometers times liters of fuel per kilometer times kilograms of tailpipe CO₂ per liter.
- **How do you preserve mass balance?** At each demand tick, incoming liters become stored liters or rejected overflow. Collection transfers stored liters into the collection ledger. Tests reconcile these flows per bin and across the city.
- **What makes WasteWise different?** The system links forecasts to multi-truck dispatch, recorded movement, and a controlled experiment that exposes service trade-offs.
- **How could a municipality deploy it?** Begin with a single district, a dispatcher approval step, and independent observation of overflow and route activity. Use historical shifts and matched districts to calibrate policy thresholds.
- **What would physical sensors require?** A bin registry, sensor-to-bin mapping, calibration to volume, timestamps and quality flags, authenticated telemetry, connectivity monitoring, and reliable fallback when readings go missing.
- **What are the limits?** The streets and receptacle locations are real; demand, fuel rate, and costs are illustrative. The MVP models fixed dispatch times, simplified vehicles, and no real traffic or disposal unloading. Results support policy exploration and require pilot data before operational use.


## Toronto pilot walkthrough

Serve the production build locally and open `http://127.0.0.1:4173/`. Confirm the environment label says **Real-world geography · Simulated waste operations**, then start **Demo mode**. Switch to **2D Map** if 3D is unavailable or slow on the presentation device.

| Time | On screen and talking point |
| --- | --- |
| 0:00–0:50 | Overview. Explain the fixed collection comparison and the pilot's 94 documented public litter locations in Riverside–Leslieville. |
| 0:50–1:25 | **Open the digital twin.** Orbit the real streets and buildings, then inspect a selected receptacle. Point out the recorded location, published service frequency where present, and simulated fill. |
| 1:25–1:55 | **Announce the Riverside event.** Show the updated forecast. Explain that the demand increase is a modeled scenario. |
| 1:55–2:30 | **Preview adaptive routes**, then **Replay a completed shift.** Show a truck following the actual road geometry. Identify Commissioners Transfer Station as an assumed start/end location. |
| 2:30–3:05 | **Compare both strategies.** Read actual distance and cost results, overflow, missed requirements, and unassigned urgent bins. Both policies use the same road graph and service opportunities. |
| 3:05–3:30 | **Finish demo.** Open Settings for the data sources and the distinct 2026 residential calendar context. Explain what needs validation in a real municipal trial. |

If asked about usable data, explain that the City provides mapped street furniture and seasonal service frequency. The model supplies the exact weekdays, hours, generation and fill. If asked about route accuracy, explain that source intersection IDs and one-way codes control graph connectivity. A real deployment would need verified turn, access, fleet and dispatch instructions.

## Living Toronto tour

1. Open Digital Twin in 3D and choose **Living Toronto tour**. Show the moving traffic and the 09:00 Toronto clock. Orbit or open Fullscreen.
2. Choose **Inspect a street bin**. Read the source ID, documented position and simulated fill. Switch between **Street level** and **Inspect bin** to show the road and the physical model.
3. Choose **Plan the collection**. Inspect the calculated stop assignments and truck capacities.
4. Choose **Follow a scheduled truck**. The scene opens just before its first scheduled pickup with the truck follow camera and its bin selected.
5. Choose **Watch collection**. Follow the arrival, the receptacle highlight and the change in recorded fill. Pause and scrub to show the same pickup again.
6. Choose **Compare outcomes**. Read overflow and collected volume alongside estimated cost and emissions. **Finish tour** leaves the comparison visible.

## M21 presentation entry

Open the local server and show the City opening view with its daylight traffic preview. Use the bin explorer or click a map marker, then use **Focus bin** to show a receptacle. Start **Living Toronto tour** for the repeatable route-to-pickup workflow. Finish in Insights and discuss overflow, collected waste, distance and tailpipe estimates together.
