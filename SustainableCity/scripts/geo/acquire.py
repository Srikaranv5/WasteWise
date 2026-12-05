"""Acquire public Toronto data and pin compact, checksummed source extracts."""
import argparse
import csv
import gzip
import hashlib
import io
import json
import sqlite3
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

from pyproj import Transformer
from shapely import from_wkb, make_valid
from shapely.geometry import box, mapping, shape

ROOT = Path(__file__).resolve().parents[2]
SNAPSHOTS = ROOT / 'data/sources/toronto'
CACHE = ROOT / '.geo-cache.local'
PORTAL = 'https://open.toronto.ca/dataset/'
CKAN = 'https://ckan0.cf.opendata.inter.prod-toronto.ca/api/3/action/'
GIS = 'https://gis.toronto.ca/arcgis/rest/services/'
LICENCE = 'https://open.toronto.ca/open-data-licence/'
PILOT = (-79.3522, 43.6524, -79.3307, 43.6690)
ROADS = (-79.3600, 43.6470, -79.3275, 43.6730)
WIDER_AREAS = (-79.380, 43.638, -79.330, 43.669)

FILES = {
    'roads': ('toronto-centreline-tcl', 'Centreline - Version 2 - 2952.gpkg', 'EPSG:2952',
              'Spatially subset the active Centreline release before projection.',
              'The Centreline includes non-roads. Only approved vehicle road classes and public jurisdiction are retained.'),
    'bins': ('street-furniture-litter-receptacle', 'Street furniture-Litter receptacle data - 4326.geojson', 'OGC:CRS84',
             'Select single documented point locations in the pilot envelope.',
             'Status and asset type are published inventory attributes. Capacity and telemetry are outside this source.'),
    'frequency': ('litter-bin-collection-frequency', 'Litter Bin Collection Frequency - 4326.geojson', 'OGC:CRS84',
                  'Keep nearby records and join existing bins by BIN ID or an unambiguous spatial match.',
                  'Seasonal snapshot gives days serviced per week. It does not publish weekdays, times, or truck routes.'),
    'residential-dates': ('solid-waste-pickup-schedule', 'pickup-schedule-2026', None,
                          'Preserve dated 2026 daytime calendars and holiday shifts. Context only.',
                          'Single-family daytime service. The weekday symbols identify the service stream; WeekStarting contains the adjusted date.'),
}
LAYERS = {
    'buildings': ('cot_geospatial3/FeatureServer/2', PILOT, 'OBJECTID,SUBTYPE_DESC,DERIVED_HEIGHT,Shape__Area',
                  'Topographic Mapping – Building Outlines', PORTAL + 'topographic-mapping-building-outlines/',
                  'Project, clip, simplify and rank roof outlines by mapped area.',
                  'A building can have multiple roof polygons. Heights are LiDAR-derived where supplied.'),
    'water': ('cot_geospatial3/FeatureServer/16', ROADS, 'OBJECTID,WATERBODY_NAME,SUBTYPE_DESC',
              'Topographic Mapping – Water Body Polygons', None,
              'Clip water polygons to the routing extent. Use water to screen road snaps.',
              'Mapped extent is approximate and does not describe road elevations or crossing restrictions.'),
    'parks': ('cot_geospatial27/FeatureServer/3', PILOT, 'OBJECTID,AREA_ID,AREA_NAME,AREA_CLASS',
              'Green Spaces', PORTAL + 'green-spaces/',
              'Project and clip park and open-space polygons to the pilot.',
              'Green spaces include some private or limited-access open spaces.'),
    'public-litter': ('cot_geospatial21/FeatureServer/5', WIDER_AREAS, 'AREA_ID,AREA_NAME,AREA_SHORT_CODE',
                      'Solid Waste Litter Area', None, 'Display boundaries clipped to the pilot and associate point locations.',
                      'Area boundaries provide context. They do not specify the actual daily routes.'),
    'residential-curbside': ('cot_geospatial21/FeatureServer/3', WIDER_AREAS, 'AREA_ID,AREA_NAME,AREA_SHORT_CODE',
                            'Residential Waste Collection Schedule Areas', None,
                            'Clip daytime collection areas and associate published calendars by name. Context only.',
                            'The No Collection label identifies areas without an assigned daytime calendar in this layer.'),
    'facility': ('cot_geospatial21/FeatureServer/9', None, 'ADDRESS_POINT_ID,ADDRESS_FULL,NAME,CENTRELINE_ID',
                 'Solid Waste Transfer Stations',
                 'https://www.toronto.ca/services-payments/recycling-organics-garbage/drop-off-depots/locations/',
                 'Select 400 Commissioners Street and keep its documented road centreline reference.',
                 'The transfer station is used as an assumed simulation start/end point.'),
}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def retrieved_date(path):
    return datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).date().isoformat()


def fetch(url, filename, refresh):
    path = CACHE / filename
    if refresh or not path.exists():
        suffix = path.with_suffix(path.suffix + '.partial')
        subprocess.run(['curl', '--fail', '--silent', '--show-error', '--location', '--retry', '2',
                        '--max-time', '120', '--output', str(suffix), url], check=True)
        suffix.replace(path)
    return path


def verified_geojson(data):
    result = json.loads(data)
    crs = result.get('crs', {}).get('properties', {}).get('name', '')
    if result.get('type') != 'FeatureCollection' or not isinstance(result.get('features'), list) or (
        crs and not (crs.endswith('CRS84') or crs.endswith('4326'))
    ):
        raise ValueError(f'Expected a WGS84 FeatureCollection, received {result.get("error", crs)}.')
    return result['features']


def single_point(geometry):
    if not geometry:
        return None
    if geometry.get('type') == 'Point':
        return geometry['coordinates']
    if geometry.get('type') == 'MultiPoint' and len(geometry['coordinates']) == 1:
        return geometry['coordinates'][0]
    return None


def in_envelope(point, bounds):
    return point is not None and bounds[0] <= point[0] <= bounds[2] and bounds[1] <= point[1] <= bounds[3]


def gpkg_roads(path):
    fields = ['CENTRELINE_ID', 'LINEAR_NAME_FULL', 'FROM_INTERSECTION_ID', 'TO_INTERSECTION_ID',
              'ONEWAY_DIR_CODE', 'ONEWAY_DIR_CODE_DESC', 'FEATURE_CODE', 'FEATURE_CODE_DESC', 'JURISDICTION']
    with sqlite3.connect(path) as connection:
        table, geometry, kind, crs = connection.execute('SELECT * FROM gpkg_geometry_columns').fetchone()[:4]
        if crs != 2952 or kind not in {'LINESTRING', 'MULTILINESTRING'}:
            raise ValueError(f'Unexpected Centreline CRS or geometry: {crs}, {kind}.')
        quoted = '"' + table.replace('"', '""') + '"'
        rtree = '"rtree_' + table.replace('"', '""') + '_' + geometry + '"'
        west, south, east, north = Transformer.from_crs(4326, crs, always_xy=True).transform_bounds(*ROADS)
        rows = connection.execute(f'SELECT {", ".join(fields)}, geom FROM {quoted} WHERE fid IN '
                                  f'(SELECT id FROM {rtree} WHERE maxx >= ? AND maxy >= ? AND minx <= ? AND miny <= ?) '
                                  'ORDER BY CENTRELINE_ID, fid', (west, south, east, north))
        records = []
        for *attributes, blob in rows:
            if not blob or blob[:2] != b'GP' or ((blob[3] >> 1) & 7) > 4:
                raise ValueError('Invalid GeoPackage geometry header.')
            header = 8 + (0, 32, 48, 48, 64)[(blob[3] >> 1) & 7]
            records.append({'properties': dict(zip(fields, attributes)), 'geometry': mapping(from_wkb(blob[header:]))})
        return records, connection.execute(f'SELECT COUNT(*) FROM {quoted}').fetchone()[0]


def source(id, title, page, resource, crs, original_count, data_checksum, processing, limitations, retrieved, updated=None):
    return {'id': id, 'title': title, 'publisher': 'City of Toronto', 'sourceUrl': page, 'resourceUrl': resource,
            'licence': 'Open Government Licence – Toronto', 'licenceUrl': LICENCE,
            'attribution': 'Contains information licensed under the Open Government Licence – Toronto.',
            'retrievedAt': retrieved, 'sourceRecords': original_count, 'checksum': data_checksum,
            'processing': processing, 'limitations': limitations,
            **({'originalCrs': crs} if crs else {}), **({'updatedAt': updated} if updated else {})}


def from_catalogue(item, refresh):
    id, (package, name, crs, processing, limitations) = item
    metadata = fetch(CKAN + 'package_show?id=' + package, package + '.json', refresh)
    catalogue = json.loads(metadata.read_bytes())['result']
    if catalogue.get('is_retired') or catalogue.get('license_title') != 'open-government-licence-toronto':
        raise ValueError(f'Check the status and licence of {package} before processing.')
    resource = next(entry for entry in catalogue['resources'] if entry['name'] == name)
    suffix = '.gpkg' if id == 'roads' else '.csv' if id == 'residential-dates' else '.geojson'
    raw = fetch(resource['url'], id + suffix, refresh)
    content = raw.read_bytes()
    if id == 'roads':
        records, count = gpkg_roads(raw)
    elif id == 'residential-dates':
        records = list(csv.DictReader(io.StringIO(content.decode('utf-8-sig'))))
        count = len(records)
    else:
        features = verified_geojson(content)
        count = len(features)
        bounds = PILOT if id == 'bins' else ROADS
        records = [feature for feature in features if in_envelope(single_point(feature.get('geometry')), bounds)]
    return id, records, source(id, catalogue['title'], PORTAL + package + '/', resource['url'], crs, count,
                               sha(content), processing, limitations, retrieved_date(raw), resource.get('last_modified'))


def from_layer(item, refresh):
    id, (layer, bounds, fields, title, page, processing, limitations) = item
    base = GIS + layer
    params = {'outFields': fields, 'outSR': 4326, 'f': 'geojson'}
    if bounds:
        params.update(geometry=','.join(map(str, bounds)), geometryType='esriGeometryEnvelope', inSR=4326)
    if id in {'public-litter', 'residential-curbside'}:
        params = {'geometry': '-79.380,43.638,-79.330,43.669', 'geometryType': 'esriGeometryEnvelope', 'inSR': 4326,
                  'outSR': 4326, 'outFields': 'AREA_ID,AREA_NAME,AREA_SHORT_CODE,AREA_LONG_CODE,AREA_DESC', 'f': 'geojson'}
    if id == 'facility':
        params = {'where': '1=1', 'outFields': '*', 'outSR': 4326, 'f': 'geojson'}
    if id != 'buildings':
        if id in {'water', 'parks'}:
            params = {'where': '1=1', **params, 'returnGeometry': 'true', 'orderByFields': 'OBJECTID ASC',
                      'resultOffset': 0, 'resultRecordCount': 200}
        resource = base + '/query?' + urlencode(params)
        path = fetch(resource, f'layer-{id}.geojson', refresh)
        raw = path.read_bytes()
        records = verified_geojson(raw)
        count = len(records)
        if id == 'facility':
            selected = {'ADDRESS_POINT_ID', 'ADDRESS_FULL', 'NAME', 'CENTRELINE_ID'}
            records = [{'type': 'Feature', 'geometry': record['geometry'],
                        'properties': {key: value for key, value in record['properties'].items() if key in selected}}
                       for record in records if record['properties']['ADDRESS_POINT_ID'] == 8353663]
        if id == 'water':
            # Citywide shoreline polygons can extend far beyond the pilot envelope.
            records = [{**record, 'geometry': mapping(clipped)} for record in records
                       if not (clipped := make_valid(shape(record['geometry'])).intersection(box(*ROADS))).is_empty]
        if not records or json.loads(raw).get('exceededTransferLimit'):
            raise ValueError(f'{id} returned a missing or truncated extract.')
        return id, records, source(id, title, page or base, resource, 'EPSG:4326', count, sha(raw),
                                   processing, limitations, retrieved_date(path))
    params = {'where': '1=1', **params, 'returnGeometry': 'true', 'orderByFields': 'OBJECTID ASC'}
    records = []
    checksums = []
    retrievals = []
    size = 1000 if id == 'buildings' else 200
    for offset in range(0, 20_000, size):
        query = base + '/query?' + urlencode({**params, 'resultOffset': offset, 'resultRecordCount': size})
        path = fetch(query, f'layer-{id}-{offset}.geojson', refresh)
        raw = path.read_bytes()
        batch = verified_geojson(raw)
        checksums.append(sha(raw))
        retrievals.append(retrieved_date(path))
        records.extend(batch)
        if not json.loads(raw).get('exceededTransferLimit') and len(batch) < size:
            break
    else:
        raise ValueError(f'{id} exceeded the extraction budget.')
    if not records:
        raise ValueError(f'{id} returned no records.')
    ids = [record.get('id', record['properties'].get('OBJECTID', record['properties'].get('AREA_ID'))) for record in records]
    if len(set(ids)) != len(ids):
        raise ValueError(f'{id} returned duplicate pages or record identifiers.')
    resource = base + '/query?' + urlencode(params)
    return id, records, source(id, title, page or base, resource, 'EPSG:4326', len(records), sha(canonical(checksums)),
                               processing, limitations, max(retrievals))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--refresh', action='store_true', help='Fetch fresh copies of mutable upstream resources.')
    args = parser.parse_args()
    CACHE.mkdir(exist_ok=True)
    SNAPSHOTS.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        catalogue = list(pool.map(lambda item: from_catalogue(item, args.refresh), FILES.items()))
        layers = list(pool.map(lambda item: from_layer(item, args.refresh), LAYERS.items()))
    manifest = []
    for id, records, reference in sorted(catalogue + layers):
        data = gzip.compress(canonical(records), compresslevel=9, mtime=0)
        filename = id + '.json.gz'
        (SNAPSHOTS / filename).write_bytes(data)
        manifest.append({**reference, 'snapshot': filename, 'snapshotChecksum': sha(data), 'snapshotRecords': len(records)})
        print(f'{id}: {len(records):,} extracted records ({len(data):,} compressed bytes)')
    (SNAPSHOTS / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')


if __name__ == '__main__':
    main()
