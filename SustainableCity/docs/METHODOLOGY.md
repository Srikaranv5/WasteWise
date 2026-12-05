# Simulation methodology

## Common experiment

Each policy receives a clone of the same starting state, one demand tape, the same road network, and the same fleet and dispatch times. Seeded demand varies by district, category, and hour. A festival applies its configured multiplier equally to both policies. Demand reaches each bin first at a shared event minute.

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
