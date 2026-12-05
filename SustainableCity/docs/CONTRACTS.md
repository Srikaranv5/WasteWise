# WasteWise contracts

The source of truth is [domain/model.ts](../src/domain/model.ts). All persisted values are JSON-safe. Forecasts with no finite time until full use null. Public run data is immutable.

## Public engine interface

```ts
createCity(seed: number): City
createDemandTape(city: City, scenario: ScenarioConfig): DemandTape
forecastBins(snapshot: SimulationSnapshot, city: City, config: ScenarioConfig): Readonly<Record<string, Forecast>>
planRoutes(city: City, snapshot: SimulationSnapshot, forecasts: Readonly<Record<string, Forecast>>, config: ScenarioConfig, policy: Policy): RoutePlan
createRun(city: City, config: ScenarioConfig, policy: Policy): SimulationRun
advanceRun(run: SimulationRun, targetMinute: number, demandTape: DemandTape): SimulationRun
runComparison(city: City, config: ScenarioConfig, demandTape: DemandTape): ComparisonResult
computeMetrics(run: SimulationRun, assumptions: OperatingAssumptions): SustainabilityMetrics
```

City positions and road lengths use planar kilometers. Roads are undirected. Leaflet uses `[y, x]`. Three.js uses `[x * 10, heightKm * 10, -y * 10]`. Both maps render the same road nodes, district boundaries, buildings, depot, and bin positions.

Simulation minutes start at zero. One day is 1,440 minutes. Demand is recorded at each elapsed hour, from minute 60 through the final minute inclusive. Its cells follow city bin order. Demand precedes due collection events, then route completion, then dispatch. For events of the same phase, use stable truck IDs and route-local order. Route legs use the same whole-minute travel and service durations for planning and execution. When stops share a node, the route pays service time without adding distance.

Volume is measured in liters, rates in liters per hour, time until full in hours, speed in kilometers per hour, and tailpipe emissions in kilograms of CO₂. Currency is CAD. A route reserves full bin capacity for each stop. A preview's planned pickup is an estimate. Only executing a collection changes stored or collected volume. Replay reads road and service segments from a recorded timeline.

## Shared validation

[domain/validation.ts](../src/domain/validation.ts) defines `ASSUMPTION_RANGES`, `WHOLE_NUMBER_ASSUMPTIONS` (service duration and maximum shift), `validAssumptionValue(field, value)`, and `validAssumptions(input)`. The engine, the store, persistence, and the Settings form all use these rules.

## View integration

[domain/views.ts](../src/domain/views.ts) defines feature props. The store owns live and comparison configuration, selections, filters, previews, playback, and the timer. UI uses explicit initialize, reset, play, pause, step, speed, selection, scenario, preview, comparison, replay and settings actions. View-level adapters pass immutable data and callbacks to the feature modules. Compatible contract additions need agreement before they land.
