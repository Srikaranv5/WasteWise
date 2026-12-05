# WasteWise contracts

The source of truth is [domain/model.ts](../src/domain/model.ts). All persisted values are JSON-safe. Forecasts with no finite time until full use null. Public run data is immutable.

The app runs on `GeographicCity` (`City` with required `metadata`). `loadTorontoCity(): Promise<GeographicCity>` in `state/cityDatasets.ts` loads it, and `createOperationsStore(engine, city, storage)` builds the store for that city. The engine accepts any valid `City`, with or without metadata.

## Public engine interface

```ts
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

## M19 dataset and scheduling contracts

The M19 specification authorizes these additive contracts. Integration owns `domain/datasets.ts`, `domain/model.ts`, and the data loader. Geographic data passes `validateGeographicCity` before the application installs it. The engine uses the same forecast, routing, and simulation APIs for every `City`. M20 removed the procedural `createCity(seed)` provider.

- `City.metadata`, `City.areas`, and `City.residentialCalendars` are optional. Geographic metadata identifies dataset version, bounds, projection, sources, facility, coverage, and the service profile. Bin metadata carries provenance, its original coordinate and separate road access, and published frequency when matched.
- `RoadEdge.directed` defaults to `false`. Geographic `geometry` follows `from` to `to` and includes both nodes. A reverse arc exists for undirected edges only. Distance is the sum of the polyline lengths. The path cache belongs to the city object and reverses cached paths only on wholly bidirectional graphs.
- `ScenarioConfig.collectionSchedule` optionally selects a modeled public litter profile or a dated residential calendar. Geographic datasets supply a default profile. `dispatchMinuteOfDay` is the daily dispatch time for cities without a calendar and supplies the modeled local dispatch time when a geographic calendar has no published time.
- The planner records required and unassigned urgent bin IDs for scheduled profiles. The simulation records missed service at the dispatch deadline after applying due arrivals and service tasks. Comparison metrics expose the counts for scheduled profiles. Existing metrics and ledger balance retain their meaning.
- Geographic travel rounds once per stop-to-stop leg. Intermediate travel segments can end at fractional elapsed minutes and carry directed road geometry. Arrival, service, and completion remain ordered and reproducible. Cities without geographic metadata keep per-edge whole-minute timing.
- Toronto demand assumptions configure simulated starting fill, rate, hourly variation, and weekends. State applies a modeled bin capacity to the active city before creating either run. Both views and policies read that same modeled capacity and geometry.

## Living Toronto presentation contract

The Digital Twin receives the active read-only demand tape and existing live-clock and tour actions through the Digital Twin’s local view props. Route preview, traffic and replay have no write access to the operational ledger. Civilian resets follow the identity of the active run configuration. All graphics controls and high-frequency vehicle poses are renderer-local. Both map views still share the selected bin and truck IDs. The engine, geographic dataset, persisted preference schema and exported metrics retain their previous interfaces.
