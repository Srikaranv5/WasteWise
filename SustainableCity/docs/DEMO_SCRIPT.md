# WasteWise · 3:30 demonstration

Start the production build with `run.bat preview` (or `npm run build` then `npm run preview`) and open it in Chrome. Start on Overview. Click **Demo mode** to restore the same city, clock, settings, and starting fill levels. The guide bar at the top shows "Step N of 6", and its button advances the tour in this order: **Open the digital twin**, **Announce the festival**, **Preview adaptive routes**, **Replay a completed shift**, **Compare both strategies**, **Finish demo**. Open the page once before the presentation so the browser can initialize the graphics layer; every workspace and the 3D scene preload in the background about a second after the page opens.

The demo is a sandbox. It runs on default settings and saves nothing, so a presenter's own saved settings come back on the next reload. **Finish demo** and the close button hide the guide and leave the current results on screen. **Reset simulation** during the demo restarts the tour from step 1.

| Time | On screen | What to say |
| --- | --- | --- |
| 0:00–0:25 | Overview, initial alert list | “A fixed waste route serves bins whether they need collection or not. WasteWise tests when a city can skip low-value stops while keeping service reliable.” |
| 0:25–0:50 | City overview, district and fleet metrics | “These are 100 simulated bins across five fictional districts. This is one operating model with a shared clock and three trucks.” |
| 0:50–1:25 | Open the digital twin. Orbit, zoom, and inspect a bin. | “Current volume, capacity, and recent generation determine the forecast. The color and forecast follow the same bin on both maps.” |
| 1:25–1:55 | Announce the festival. Inspect the highlighted park bin. | “An announced festival raises demand in the park district. The forecast uses that announcement plus recent observations. It cannot see tomorrow’s random demand.” |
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
- **What are the limits?** The city, demand, fuel rate, and costs are illustrative. The MVP models fixed dispatch times, simplified vehicles, and no real traffic or disposal unloading. Results support policy exploration and require pilot data before operational use.

The team should verify organizer AI-use rules, disclose assistance as required, and report workshop participation and implementation from actual attendance and work.
