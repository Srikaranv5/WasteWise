# Toronto data pipeline

The application bundles `src/data/toronto.json`. Production builds and runtime require no geospatial tooling. The pinned, gzip-compressed source extracts under `data/sources/toronto/` contain only the geometry and attributes needed to reproduce the pilot. The full citywide downloads stay in the ignored `.geo-cache.local` directory.

## Rebuild from pinned extracts

Run these commands from the `SustainableCity` application directory. Python 3.11+ supports the pinned Shapely and pyproj dependencies.

```sh
python3 -m venv .geo-cache.local/venv
.geo-cache.local/venv/bin/python -m pip install -r scripts/geo/requirements.txt
.geo-cache.local/venv/bin/python scripts/geo/prepare.py
.geo-cache.local/venv/bin/python scripts/geo/prepare.py --check
.geo-cache.local/venv/bin/python -m unittest discover -s scripts/geo -v
```

After an explicit source refresh, review changes in the report and update the published dataset version and expectations as appropriate. CKAN and City GIS serve mutable resources.

```sh
.geo-cache.local/venv/bin/python scripts/geo/acquire.py --refresh
.geo-cache.local/venv/bin/python scripts/geo/prepare.py
```

Acquisition uses `curl` and the system trust store. City metadata is consulted before choosing resource names. Each exact source response is hashed. Paged building extracts use a SHA-256 over the ordered list of page digests. The manifest separately hashes each gzip extract. The dataset checksum covers the canonical JSON before adding the checksum field. `--check` compares regenerated dataset and report bytes to the working files.

## Processing

1. Extract the Centreline bounding window through its GeoPackage spatial index. Check declared EPSG:2952. Request GIS features in EPSG:4326 and check GeoJSON CRS when present. Retain the source identifiers and verified attributes.
2. Reproject every layer into NAD83 / UTM zone 17N, EPSG:26917, and subtract the fixed origin `(627000 m, 4834000 m)`. Store east/north coordinates in kilometres. Source geometry precision is reduced to millimetres for serialization. Compare representative polyline lengths against a GRS80 geodesic check. Maximum observed relative difference is 0.018478%.
3. Filter to public-jurisdiction arterials, collectors, local streets, and access roads. Exclude expressways, ramps, trails, rail and water lines, private segments, and unrecognized directions. Use source intersection IDs. A crossing creates no graph junction without a shared source node. Recognize `1` as with digitization, `−1` as against digitization, and the published `Not One-Way` description as bidirectional. Deduplicate identical source records, clip lines, keep full intermediate polylines, and audit shared endpoint agreement.
4. Locate the transfer-station point and reference its public street segment. Split the existing street at the modeled road access. Retain the directed component reachable both from and to that access. Other components and edges outside the routing boundary are excluded.
5. Resolve duplicate receptacle IDs conservatively. Keep existing municipal locations that can snap to the retained graph within 40 m. Prefer the published fronting street. Reject snaps crossing mapped water. Coalesce access cuts within 0.40 m. Split the original polylines and preserve direction. Match frequency by unambiguous source ID within 20 m. A secondary single-candidate match requires the same fronting street and a 6 m radius. Conflicting or repeated match candidates leave the frequency modeled.
6. Repair and clip polygon geometry, preserve holes, simplify roof outlines at 0.7 m and other polygons at 1.1 m, and retain the largest 1,600 building outline parts. Use plausible LiDAR-derived heights when supplied. A bounded, deterministic footprint-area estimator supplies missing heights. Clip service boundaries as context. Parse actual 2026 residential dates and join by calendar name.
7. Export ordered arrays, source attribution, projection, source counts, coverage, facility metadata, and a validation report. Runtime validates schema version, projection, references, directed connectivity, polyline lengths, provenance, and calendar dates before switching state.

The [validation report](../data/sources/toronto/validation.json) contains exact source and import counts, exclusions, snap distances, and the data checksum. The [benchmark script](../scripts/geo/benchmark.mjs) measures cold and warm engine performance. Pass `--browser` after building to record user-visible latency and 3D draw timings. The optional `--hardware` switch requests the Metal ANGLE backend on macOS for comparison with Chromium’s default headless renderer. The benchmark always reports the renderer it actually used.
