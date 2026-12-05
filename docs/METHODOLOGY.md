# Simulation methodology

## Common experiment

Each policy receives a clone of the same starting state, one demand tape, the same road network, and the same fleet and dispatch times. Seeded demand varies by district, category, and hour. An announced event applies its configured multiplier equally to both policies. Demand reaches each bin first at a shared event minute.

The traditional policy uses a fixed geographic order and rotates coverage when shifts cannot visit all bins. The adaptive policy uses observed generation and announced events to prioritize bins at 75% fill or forecast to fill before the next collection opportunity. It constructs feasible routes using cached shortest road paths, greedy assignment and bounded 2-opt. Routes conserve capacity by reserving each assigned bin's full volume. Pickup volume is measured on arrival in the simulation.

## Calculations

- Estimated fuel in liters = completed kilometers × fuel liters per kilometer.
- Estimated tailpipe CO₂ in kilograms = estimated fuel liters × emissions kilograms per liter.
- Estimated operating cost in CAD = fuel liters × fuel CAD per liter + modeled operating hours × labor CAD per hour.
- Percentage difference = (fixed schedule − adaptive) ÷ fixed schedule × 100. A zero baseline yields N/A. Positive values mean the adaptive value is smaller. For waste collected, a smaller result can be a service trade-off.
- The interface and CSV export show this value as a change with the sign flipped, so an 8.5% reduction appears as −8.5%. The engine's `ComparisonResult.differences` keeps the reduction sign above.
- Initial stored liters + generated liters = collected liters + rejected overflow liters + ending stored liters.
- Overflow-bin-hours count bins that reject waste in each hourly interval, one bin-hour per affected bin per interval.

Distance enters the ledger when a road segment completes. Fuel, cost and time measures use simulated activity. Planned route totals appear separately in previews. Scenario results are invalidated when configuration changes.

## Defaults

Illustrative fleet defaults are 12,000 L capacity per truck, 25 km/h, three minutes per stop, and a 480-minute maximum shift. The default comparison is seven simulated days. Settings expose each fleet assumption and the fuel, emissions, price and labor factors. The application models fuel and on-route labor as operating costs.

The simulation forecasts against the next dispatch opportunity. Forecast observations are smoothed with a weight of 0.28 after accounting for announced event multipliers. A saturated deposit gives only a lower bound for the observation because the excess could not fit. Collection moves existing volume to the ledger without entering the generation model.

## Toronto public litter pilot

The Toronto dataset keeps documented locations and operating assumptions separate. Each location models one generic litter stream with a default 150 L capacity. The initial fill distribution uses a seeded draw. Per-receptacle seeded base rates range from 2.20 to 3.70 L/h before time-of-day variation, weekend effects, and announced events. The settings expose capacity, initial fill scale, rate scale, hourly variation, and weekend demand. The default uses 26% hourly variation and a 1.10 weekend multiplier. Three simulated trucks use the existing configurable operating constraints.

The 2026-11-23 frequency snapshot supplies days serviced per week. The scheduler spreads each number of days over the week with a stable per-bin phase. The default fills gaps with a modeled five days per week. One shared dispatch window per day opens at a modeled 20:00 America/Toronto. Both policies have the same required bins and the same opportunity to dispatch. The fixed policy uses a demand-blind nearest-neighbor road sweep for due bins. Adaptive planning inserts due bins first and can add forecast-eligible stops. A missed requirement is recorded at the end of that dispatch's maximum shift when the plan did not execute a pickup for that required bin. An unassigned urgent bin is counted per dispatch when a forecast-eligible target receives no route assignment. Compare those counts with cost and overflow before drawing efficiency conclusions.

Elapsed simulation time remains the engine clock. Toronto service dates and daily demand effects use local civil time, including daylight-saving transitions. The forecast only sees accumulated observations, configured priors, and announced demand events. It checks the next relevant modeled service occurrence per bin. The residential calendar appears as dated context and feeds a separate date-aware provider for compatible residential targets. The shipped Toronto simulation targets public litter only.

The same directed road network, required opportunities, fleet, demand tape, initial levels, and accounting apply to both policies. Travel rounds at each geographic stop-to-stop leg, then allocates time across traversed road edges by length. The comparison carries outstanding routes and service deadlines to closeout without generating waste after the selected horizon. [Toronto pilot](TORONTO_PILOT.md) · [Data sources](DATA_SOURCES.md)

## Living Toronto visual simulation

The scene uses the bundled projected road polylines, roof rings with holes, height provenance, park and water polygons, and the original 94 public receptacle points. Geometry authored in metres is converted to the same local kilometre coordinates used by the maps. Roof façades, window lighting, roof equipment, street widths, pavements, markings, trees, signals, fleet liveries and housing shapes are illustrative. Blue compartment panels illustrate a possible mixed-opening housing. The imported WR asset code and modeled waste stream remain visible in the inspector. All 94 pilot bins use the general stream in the waste model.

Civilian origins and destinations come from seeded junction selections. Cached directed shortest paths join three destinations into continuous circuits. Cars use the recorded coordinates of each arc, a right-hand lane offset, acceleration, following distance and modeled two-phase signals. The traffic clock advances in real seconds with a suspension clamp and pauses independently or with city playback. This visual fleet supplies no cost or demand inputs to collection planning.

Operational trucks use the recorded itinerary, including stationary service intervals. A rear mechanism and a ring at the actual bin illustrate service. The engine records collection at arrival and ends service after its configured duration. The live model indicator accounts for events between the clock sample and the drawn truck position. Replay reconstructs bin levels from initial stored volume, the demand tape, overflow and recorded pickups. It reads historical state without dispatching or collecting again.

The presentation tour resets to a seeded morning and a fixed inspection minute. Truck selection comes from the computed completed schedule. The replay begins just before its first stop. Both policies use the standard paired comparison.
