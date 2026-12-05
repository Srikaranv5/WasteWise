# WasteWise Toronto pilot

The Toronto environment uses real geography for public litter operations in Riverside–Leslieville. Fill levels, generation, dispatch, truck routes, and environmental impacts are simulated. WasteWise is an independent hackathon prototype with no City of Toronto affiliation.

## Area and coverage

The pilot is a 3.197 km² rectangle in Riverside–Leslieville. The 94 retained receptacle records list ward 14, Toronto–Danforth. The boundary covers part of that ward. The road extract extends beyond the service boundary to reach the documented facility and retain directed return paths.

| Extent in longitude, latitude | Southwest | Northeast |
| --- | --- | --- |
| Service and building pilot | `−79.3522, 43.6524` | `−79.3307, 43.6690` |
| Road and water extract | `−79.3600, 43.6470` | `−79.3275, 43.6730` |

The polygon joins the southwest, southeast, northeast, and northwest corners. The importer evaluated Downtown East, Corktown–Distillery, and Riverside–Leslieville. Riverside–Leslieville offered dense municipal receptacle coverage, named street corridors, building outlines, and a short connection to Commissioners Street within the asset budget.

| Imported layer | Count |
| --- | ---: |
| Routable road nodes | 804 |
| Road edges | 944 |
| One-way edges | 238 |
| Municipal receptacle locations | 94 |
| Estimated receptacle locations | 0 |
| Receptacles with published service frequency | 92 |
| Building outline parts | 1,600 |
| Building parts with estimated heights | 4 |
| Green-space and water features | 34 and 7 |
| Public litter areas | 2 |
| Published 2026 residential calendars | 3, with 158 dated events |

The [validation report](../data/sources/toronto/validation.json) records actual counts and exclusions. The [source manifest](../data/sources/toronto/manifest.json) records the versions and checksums. The longest retained bin snap is 14.10 m. The importer excluded 10 of the 104 candidate locations because inventory or frequency data marked them as temporarily removed or showed a status conflict. Every retained point has a directed round trip to the depot.

## What the app represents

| Component | Basis |
| --- | --- |
| Streets, turns through topological intersections, and one-way direction | Municipal Centreline. Real line shapes and signed direction codes |
| Receptacle locations and type codes | Street Furniture records. Point locations stay separate from road access points |
| Days serviced per week | Published seasonal snapshot for 92 locations. Five modeled days per week for two unmatched locations |
| Weekdays, start times, and service obligations | Deterministic modeled weekdays. Default modeled dispatch at 20:00 America/Toronto |
| Residential areas and calendar dates | Published 2026 daytime context. The public litter simulation uses a separate schedule |
| Buildings and open spaces | Municipal roof outlines, LiDAR-derived heights or estimates, green-space and water polygons |
| Facility | Commissioners Transfer Station, 400 Commissioners St. Documented waste facility used as an assumed simulation start/end point |
| Simulation road start/end | Public road access node 93.91 m from the published facility point. The routing graph contains a genuine public-road corridor to the node |
| Capacity, fill, forecasts, demand, and truck operations | Simulated. Settings exposes the capacity and demand assumptions |
| Cost, fuel, and tailpipe CO₂ | Estimates from completed simulated itineraries and configured rates |

These roads support experiments. The model does not represent restricted turns, temporary closures, fleet-specific access regulations, on-site movements, or municipal dispatch instructions.

## Run the pilot

From the `SustainableCity` application directory, use Node 22.23.5.

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1
```

Open `http://127.0.0.1:4173/?city=toronto`. The environment selector can switch to Harbor City. The production build uses a same-origin dataset asset and serves both maps without external requests. The [demo script](DEMO_SCRIPT.md) describes the six steps. The [pipeline guide](DATA_PIPELINE.md) explains exact regeneration.

## Default seven-day experiment

These are simulated results for the bundled geography, seed 71037, and standard operations with default settings. Both policies generated 48,011.45 L and met every modeled required collection. Adaptive planning collected more waste and reduced overflow, with more distance, fuel, and estimated cost.

| Metric | Fixed schedule | Adaptive |
| --- | ---: | ---: |
| Distance travelled | 132.49 km | 138.43 km |
| Estimated fuel | 55.64 L | 58.14 L |
| Estimated tailpipe CO₂ | 149.13 kg | 155.82 kg |
| Estimated operating cost | CAD 1,950.62 | CAD 2,014.07 |
| Waste collected | 52,162.23 L | 53,803.24 L |
| Overflow | 2,998.56 L | 1,527.16 L |
| Overflow-bin-hours | 918 | 457 |
| Missed service requirements | 0 | 0 |
| Collection stops | 618 | 648 |
| Remaining stored waste | 926.78 L | 757.16 L |
| Urgent bins unassigned at dispatch | 31 | 0 |

See [verification and performance](PROGRESS.md#final-verification-and-performance) for the checks, machine, and measured timings.
