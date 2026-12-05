"""Generate the offline Toronto pilot and validation report from pinned source extracts."""
import argparse
import gzip
import json
import math
from collections import Counter, defaultdict, deque
from dataclasses import dataclass, replace
from datetime import datetime

from pyproj import Geod, Transformer
from shapely import make_valid
from shapely.errors import GEOSException
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import linemerge, substring, transform, unary_union
from shapely.strtree import STRtree

from acquire import PILOT, ROADS, ROOT, SNAPSHOTS, canonical, sha, single_point

TO_LOCAL = Transformer.from_crs(4326, 26917, always_xy=True)
TO_LONLAT = Transformer.from_crs(26917, 4326, always_xy=True)
FROM_TCL = Transformer.from_crs(2952, 26917, always_xy=True)
ORIGIN = (627000, 4834000)
ALLOWED_ROADS = {201200, 201300, 201400, 201500, 201803}
PUBLIC = {'CITY OF TORONTO', 'PROVINCE', 'FEDERAL'}
SNAP_LIMIT_M = 40
MATCH_LIMIT_M = 6
BUILDING_LIMIT = 1600
COALESCE_M = 0.40
SOURCE_TARGET = ROOT / 'src/data/toronto.json'
REPORT_TARGET = ROOT / 'data/sources/toronto/validation.json'


@dataclass(frozen=True)
class Road:
    id: str
    source_id: str
    from_node: str
    to_node: str
    line: LineString
    name: str
    road_class: str
    directed: bool


@dataclass(frozen=True)
class Snap:
    road_id: str
    offset: float
    point: Point
    distance: float


def projected_envelope(bounds):
    west, south, east, north = bounds
    return transform(TO_LOCAL.transform, box(west, south, east, north))


def point_value(coordinate):
    x, y = coordinate[:2]
    return {'x': round((x - ORIGIN[0]) / 1000, 6), 'y': round((y - ORIGIN[1]) / 1000, 6)}


def points(coordinates):
    result = []
    for coordinate in coordinates:
        value = point_value(coordinate)
        if not result or result[-1] != value:
            result.append(value)
    return result


def line_length(geometry):
    return sum(math.hypot(b['x'] - a['x'], b['y'] - a['y']) for a, b in zip(geometry, geometry[1:]))


def parts(geometry, kind):
    if geometry.is_empty:
        return []
    if geometry.geom_type == kind:
        return [geometry]
    return [part for child in getattr(geometry, 'geoms', ()) for part in parts(child, kind)]


def checked_shape(geometry, conversion=TO_LOCAL):
    if not geometry:
        return None
    try:
        result = transform(conversion.transform, shape(geometry))
        return result if not result.is_empty and all(math.isfinite(value) for value in result.bounds) else None
    except (GEOSException, ValueError, TypeError):
        return None


def extract_roads(records, extent, report):
    roads = []
    endpoints = {}
    seen = set()
    source_variants = Counter()
    for record in sorted(records, key=lambda row: (row['properties']['CENTRELINE_ID'], canonical(row))):
        key = sha(canonical(record))
        if key in seen:
            report['roadDuplicateRecords'] += 1
            continue
        seen.add(key)
        attrs = record['properties']
        if attrs['FEATURE_CODE'] not in ALLOWED_ROADS or attrs['JURISDICTION'] not in PUBLIC:
            report['roadFiltered'] += 1
            continue
        direction = attrs['ONEWAY_DIR_CODE']
        expected = {None: 'Not One-Way', 1: 'Follow-Digitization', -1: 'Against-Digitization'}
        if direction not in expected or expected[direction] != attrs['ONEWAY_DIR_CODE_DESC']:
            report['roadUnknownDirection'] += 1
            continue
        source_id = str(attrs['CENTRELINE_ID'])
        variant = source_variants[source_id]
        source_variants[source_id] += 1
        geometry = checked_shape(record['geometry'], FROM_TCL)
        if geometry is not None and geometry.geom_type == 'MultiLineString':
            source_start = Point(geometry.geoms[0].coords[0])
            source_end = Point(geometry.geoms[-1].coords[-1])
            geometry = linemerge(geometry)
            if geometry.geom_type == 'LineString' and Point(geometry.coords[-1]).distance(source_start) < Point(geometry.coords[0]).distance(source_start):
                geometry = geometry.reverse()
            if geometry.geom_type == 'LineString' and Point(geometry.coords[-1]).distance(source_end) > 0.01:
                geometry = None
        if geometry is None or geometry.geom_type != 'LineString' or not geometry.is_simple:
            report['roadInvalid'] += 1
            continue
        segments = sorted(parts(geometry.intersection(extent), 'LineString'),
                          key=lambda line: min(geometry.project(Point(line.coords[0])), geometry.project(Point(line.coords[-1]))))
        for index, clipped in enumerate(segments):
            start = geometry.project(Point(clipped.coords[0]))
            end = geometry.project(Point(clipped.coords[-1]))
            if start > end:
                clipped = clipped.reverse()
                start, end = end, start
            road_id = f'{source_id}-{variant}-{index}'
            from_id = attrs['FROM_INTERSECTION_ID'] if start < 0.01 else None
            to_id = attrs['TO_INTERSECTION_ID'] if geometry.length - end < 0.01 else None
            first = f'i{from_id}' if from_id and from_id > 0 else f'c{road_id}-a'
            last = f'i{to_id}' if to_id and to_id > 0 else f'c{road_id}-b'
            coordinates = list(clipped.coords)
            if first == last or clipped.length < 0.5:
                report['roadInvalid'] += 1
                continue
            if any(Point(endpoints[node]).distance(Point(coord)) > 2 for node, coord in
                   ((first, coordinates[0]), (last, coordinates[-1])) if node in endpoints):
                report['roadEndpointMismatch'] += 1
                continue
            coordinates[0] = endpoints.setdefault(first, coordinates[0])
            coordinates[-1] = endpoints.setdefault(last, coordinates[-1])
            line = LineString(coordinates)
            if direction == -1:
                first, last, line = last, first, line.reverse()
            roads.append(Road(road_id, source_id, first, last, line, attrs['LINEAR_NAME_FULL'] or '',
                              attrs['FEATURE_CODE_DESC'], direction is not None))
    if not roads or len({road.id for road in roads}) != len(roads):
        raise ValueError('Missing or duplicate Centreline segment identifiers.')
    return roads


class RoadSnapping:
    def __init__(self, roads, water):
        self.roads = roads
        self.index = STRtree([road.line for road in roads])
        self.water = water

    def find(self, point, limit, street='', source_id=None):
        candidates = []
        for index in self.index.query(point, predicate='dwithin', distance=limit):
            road = self.roads[index]
            offset = road.line.project(point)
            projected = road.line.interpolate(offset)
            distance = point.distance(projected)
            if self.water and distance > 0.01 and LineString([point, projected]).intersection(self.water).length > 0.5:
                continue
            name_match = bool(street) and road.name.casefold() == street.casefold()
            candidates.append((road.source_id != source_id if source_id else False, not name_match, distance, road.id,
                               Snap(road.id, offset, projected, distance)))
        return min(candidates, default=(None,) * 5)[-1]


def split_roads(roads, snaps):
    by_road = defaultdict(list)
    for id, snap in snaps.items():
        by_road[snap.road_id].append((snap.offset, id))
    nodes = {}
    access = {}
    edges = []
    for road in roads:
        length = road.line.length
        cuts = [(0.0, road.from_node)]
        for offset, id in sorted(by_road[road.id]):
            if length - offset <= COALESCE_M:
                access[id] = road.to_node
            elif offset - cuts[-1][0] <= COALESCE_M:
                access[id] = cuts[-1][1]
            else:
                node = f'p-{id}'
                cuts.append((offset, node))
                access[id] = node
        cuts.append((length, road.to_node))
        for (start, first), (end, last) in zip(cuts, cuts[1:]):
            geometry = points(substring(road.line, start, end).coords)
            if len(geometry) < 2 or first == last:
                raise ValueError(f'Invalid split of road {road.id}.')
            nodes[first], nodes[last] = geometry[0], geometry[-1]
            edge = {'from': first, 'to': last, 'geometry': geometry, 'distanceKm': round(line_length(geometry), 9),
                    'directed': road.directed, 'sourceId': road.source_id, 'name': road.name, 'roadClass': road.road_class}
            edges.append(edge)
    return nodes, edges, access


def deduplicate_edges(edges):
    arcs = {}
    for edge in sorted(edges, key=lambda e: (e['distanceKm'], e['sourceId'], e['from'], e['to'])):
        first, last = edge['from'], edge['to']
        arcs.setdefault((first, last), (edge, False))
        if not edge['directed']:
            arcs.setdefault((last, first), (edge, True))
    unique = []
    for (first, last), (edge, reverse) in sorted(arcs.items()):
        if edge['directed'] or arcs.get((last, first), (None, False))[0] is not edge:
            unique.append({**edge, 'from': first, 'to': last, 'directed': True,
                           'geometry': edge['geometry'][::-1] if reverse else edge['geometry']})
        elif not reverse:
            unique.append(edge)
    return unique


def round_trip_nodes(edges, depot):
    outward, inward = defaultdict(list), defaultdict(list)
    for edge in edges:
        first, last = edge['from'], edge['to']
        outward[first].append(last)
        inward[last].append(first)
        if not edge['directed']:
            outward[last].append(first)
            inward[first].append(last)

    def walk(adjacency):
        queue = deque([depot])
        visited = {depot}
        while queue:
            for node in adjacency[queue.popleft()]:
                if node not in visited:
                    visited.add(node)
                    queue.append(node)
        return visited

    return walk(outward) & walk(inward)


def projected_point(record):
    point = single_point(record.get('geometry'))
    if not point or len(point) != 2 or not all(math.isfinite(value) for value in point):
        return None
    mapped = Point(TO_LOCAL.transform(*point))
    return (mapped, point) if all(math.isfinite(value) for value in mapped.coords[0]) else None


class FrequencyIndex:
    def __init__(self, records):
        self.entries = [(attrs, position[0]) for record in records if (position := projected_point(record))
                        for attrs in [record['properties']] if attrs.get('BIN ID') and attrs.get('STATUS') == 'Existing'
                        and isinstance(attrs.get('DAYS SERVICED'), int) and 1 <= attrs['DAYS SERVICED'] <= 7]
        self.ids = defaultdict(list)
        for index, (attrs, _) in enumerate(self.entries):
            self.ids[attrs['BIN ID']].append(index)
        self.index = STRtree([point for _, point in self.entries])
        self.non_existing = {record['properties']['BIN ID'] for record in records
                             if record['properties'].get('STATUS') != 'Existing'}

    def match(self, attrs, point):
        source_id = attrs['ID']
        matches = self.ids[source_id]
        if matches:
            if len(matches) != 1 or point.distance(self.entries[matches[0]][1]) > 20:
                return None, True
            selected, method = matches[0], 'source-id'
        else:
            nearby = [index for index in self.index.query(point, predicate='dwithin', distance=MATCH_LIMIT_M)
                      if self.entries[index][0].get('FRONTING ST') == attrs.get('FRONTINGSTREET')]
            if len(nearby) != 1:
                return None, len(nearby) > 1
            selected, method = nearby[0], 'spatial'
        match = self.entries[selected][0]
        return {'daysPerWeek': match['DAYS SERVICED'], 'sourceId': 'frequency', 'sourceRecordId': match['LOC ID'],
                'match': method}, False


def import_bins(records, frequencies, snapping, all_roads, pilot, report):
    grouped = defaultdict(list)
    for record in records:
        attrs = record['properties']
        position = projected_point(record)
        if not position or not attrs.get('ID'):
            report['binInvalid'] += 1
            continue
        if pilot.covers(position[0]):
            grouped[attrs['ID']].append((attrs, *position))
            report['binsInsidePilot'] += 1
    bins = []
    for source_id, group in sorted(grouped.items()):
        attrs, location, lonlat = group[0]
        if len(group) > 1:
            distinct = {(tuple(record[2]), record[0].get('STATUS'), record[0].get('ASSETTYPE')) for record in group}
            if len(distinct) != 1:
                report['binAmbiguousDuplicates'] += len(group)
                continue
            report['binDuplicateRemoved'] += len(group) - 1
        if attrs['STATUS'] != 'Existing' or source_id in frequencies.non_existing:
            report['binNonExistingOrConflictingStatus'] += 1
            continue
        street = attrs.get('FRONTINGSTREET') or attrs.get('ADDRESSSTREET') or ''
        snap = snapping.find(location, SNAP_LIMIT_M - COALESCE_M, street)
        if not snap:
            key = 'binUnreachable' if all_roads.find(location, SNAP_LIMIT_M - COALESCE_M, street) else 'binSnapRejected'
            report[key] += 1
            continue
        frequency, ambiguous = frequencies.match(attrs, location)
        if ambiguous:
            report['frequencyAmbiguous'] += 1
        bins.append((attrs, location, lonlat, snap, frequency))
    # A spatial record must not supply a frequency to two targets.
    matched = Counter(frequency['sourceRecordId'] for _, _, _, _, frequency in bins if frequency)
    result = []
    for attrs, location, lonlat, snap, frequency in bins:
        if frequency and matched[frequency['sourceRecordId']] > 1 and frequency['match'] == 'spatial':
            report['frequencyAmbiguous'] += 1
            frequency = None
        result.append((attrs, location, lonlat, snap, frequency))
    return result


def polygons(record, extent, simplify_metres):
    geometry = checked_shape(record.get('geometry'))
    if geometry is None:
        return []
    result = make_valid(geometry).intersection(extent).simplify(simplify_metres, preserve_topology=True)
    return sorted((part for part in parts(result, 'Polygon') if part.area >= 4), key=lambda p: (-p.area, p.bounds))


def rings(polygon):
    return [ring for boundary in [polygon.exterior, *polygon.interiors]
            if len(ring := points(list(boundary.coords)[:-1])) >= 3]


def render_buildings(records, pilot, report):
    features = []
    for record in records:
        attrs = record['properties']
        id = str(attrs['OBJECTID'])
        shapes = polygons(record, pilot, 0.7)
        if not shapes:
            report['buildingOutsideOrInvalid'] += 1
        for index, polygon in enumerate(shapes):
            footprint = rings(polygon)
            if not footprint:
                report['buildingOutsideOrInvalid'] += 1
                continue
            try:
                height = float(attrs.get('DERIVED_HEIGHT') or 0)
            except (ValueError, TypeError):
                height = 0
            documented = math.isfinite(height) and 1 <= height <= 400
            if not documented:
                height = min(16, 5 + math.sqrt(polygon.area) * 0.12)
            min_x, min_y, max_x, max_y = polygon.bounds
            features.append((polygon.area, {'id': f'b{id}-{index}', 'districtId': 'downtown',
                'position': point_value(polygon.representative_point().coords[0]),
                'widthKm': round((max_x - min_x) / 1000, 6), 'depthKm': round((max_y - min_y) / 1000, 6),
                'heightKm': round(height / 1000, 6), 'heightProvenance': 'documented' if documented else 'estimated',
                'sourceId': 'buildings', 'footprint': footprint}))
    chosen = sorted(features, key=lambda item: (-item[0], item[1]['id']))[:BUILDING_LIMIT]
    report['buildingBudgetExcluded'] = len(features) - len(chosen)
    report['estimatedHeights'] = sum(feature['heightProvenance'] == 'estimated' for _, feature in chosen)
    return sorted((feature for _, feature in chosen), key=lambda feature: feature['id'])


def render_areas(inputs, pilot, extent):
    visible = []
    litter_shapes = []
    water_parts = []
    for kind in ('parks', 'water', 'public-litter', 'residential-curbside'):
        for record in inputs[kind]:
            attrs = record['properties']
            id = str(attrs.get('AREA_ID') or attrs.get('OBJECTID'))
            name = attrs.get('AREA_NAME') or attrs.get('WATERBODY_NAME') or attrs.get('SUBTYPE_DESC') or 'Mapped open space'
            geometry = polygons(record, extent if kind == 'water' else pilot, 1.1)
            if not geometry:
                continue
            if kind == 'public-litter':
                litter_shapes.append((id, geometry))
            if kind == 'water':
                water_parts.extend(geometry)
            area = {'id': id, 'name': name, 'kind': 'park' if kind == 'parks' else kind, 'sourceId': kind,
                    'polygons': [rings(polygon) for polygon in geometry]}
            if kind == 'residential-curbside' and name != 'No Collection':
                area['calendarId'] = name
            visible.append(area)
    return sorted(visible, key=lambda area: (area['kind'], area['id'])), litter_shapes, unary_union(water_parts)


def residential_calendars(records, area_ids):
    grouped = defaultdict(list)
    for record in records:
        if record['Calendar'] not in area_ids:
            continue
        date = datetime.strptime(record['WeekStarting'], '%m/%d/%y').date().isoformat()
        streams = {'GreenBin': 'organic', 'Garbage': 'general', 'Recycling': 'recycling'}
        if any(record[field] not in {'0', 'T', 'W', 'R', 'F'} for field in streams):
            raise ValueError(f'Unexpected residential calendar stream: {record}.')
        categories = [category for field, category in streams.items() if record[field] != '0']
        if categories:
            grouped[record['Calendar']].append({'date': date, 'categories': categories})
    return [{'id': id, 'serviceProfile': 'residential-curbside', 'timeZone': 'America/Toronto',
             'validFrom': '2026-01-01', 'validTo': '2026-12-31', 'sourceId': 'residential-dates',
             'events': sorted(events, key=lambda event: event['date'])} for id, events in sorted(grouped.items())]


def dataset():
    manifest = json.loads((SNAPSHOTS / 'manifest.json').read_text())
    inputs = {}
    for reference in manifest:
        data = (SNAPSHOTS / reference['snapshot']).read_bytes()
        if sha(data) != reference['snapshotChecksum']:
            raise ValueError(f'Checksum mismatch for {reference["snapshot"]}.')
        inputs[reference['id']] = json.loads(gzip.decompress(data))
    report = Counter({key: 0 for key in ('roadFiltered', 'roadUnknownDirection', 'roadInvalid', 'roadEndpointMismatch',
        'binInvalid', 'binsInsidePilot', 'binAmbiguousDuplicates', 'binDuplicateRemoved',
        'binNonExistingOrConflictingStatus', 'binUnreachable', 'binSnapRejected', 'frequencyAmbiguous')})
    extent, pilot = projected_envelope(ROADS), projected_envelope(PILOT)
    areas, litter_areas, water = render_areas(inputs, pilot, extent)
    roads = extract_roads(inputs['roads'], extent, report)
    facility_record, = inputs['facility']
    facility, _ = projected_point(facility_record)
    facility_attrs = facility_record['properties']
    all_roads = RoadSnapping(roads, water)
    depot = all_roads.find(facility, 180, 'Commissioners St', str(facility_attrs['CENTRELINE_ID']))
    if not depot:
        raise ValueError('No eligible vehicle road reaches the documented facility.')
    _, base_edges, base_access = split_roads(roads, {'depot': depot})
    connected = round_trip_nodes(base_edges, base_access['depot'])
    eligible_roads = [road for road in roads if road.from_node in connected and road.to_node in connected]
    if depot.road_id not in {road.id for road in eligible_roads}:
        raise ValueError('The depot lacks a directed road round trip.')
    report['roadsOutsideDepotComponent'] = len(roads) - len(eligible_roads)
    imported = import_bins(inputs['bins'], FrequencyIndex(inputs['frequency']), RoadSnapping(eligible_roads, water),
                           all_roads, pilot, report)
    snaps = {'depot': depot, **{attrs['ID']: snap for attrs, _, _, snap, _ in imported}}
    nodes, candidates, access = split_roads(eligible_roads, snaps)
    edges = deduplicate_edges(candidates)
    report['duplicateRoadArcsRemoved'] = sum(1 if edge['directed'] else 2 for edge in candidates) - sum(
        1 if edge['directed'] else 2 for edge in edges)
    reachable = round_trip_nodes(edges, access['depot'])
    if reachable != set(nodes):
        raise ValueError('Road snapping or deduplication broke depot reachability.')
    bins = []
    for attrs, position, lonlat, _, frequency in imported:
        id = attrs['ID']
        node = nodes[access[id]]
        snapped = Point(node['x'] * 1000 + ORIGIN[0], node['y'] * 1000 + ORIGIN[1])
        distance = position.distance(snapped)
        if distance > SNAP_LIMIT_M:
            raise ValueError(f'{id} exceeded the final snap threshold.')
        area = [key for key, shapes in litter_areas if any(polygon.covers(position) for polygon in shapes)]
        street = attrs.get('FRONTINGSTREET') or attrs.get('ADDRESSSTREET')
        marker = {'provenance': 'municipal-record', 'sourceId': 'bins', 'sourceRecordId': id,
                  'originalPosition': lonlat, 'roadAccessPosition': node, 'snapDistanceMetres': round(distance, 2),
                  'serviceProfile': 'public-litter', 'receptacleType': attrs['ASSETTYPE']}
        if len(area) == 1:
            marker['serviceAreaId'] = area[0]
        if street:
            marker['street'] = street
        if frequency:
            marker['collectionFrequency'] = frequency
        # One generic litter stream per receptacle. These values describe simulation, not the asset.
        rate = 2.2 + (int(sha(id.encode())[:6], 16) % 151) / 100
        bins.append({'id': id, 'districtId': 'downtown', 'nodeId': access[id], 'position': point_value(position.coords[0]),
                     'category': 'general', 'capacityL': 150, 'baseRateLPerHour': rate, 'metadata': marker})
    if not bins:
        raise ValueError('No documented bins passed the import checks.')
    buildings = render_buildings(inputs['buildings'], pilot, report)
    calendars = residential_calendars(inputs['residential-dates'], {a.get('calendarId') for a in areas})
    report.update({'roadNodes': len(nodes), 'roadEdges': len(edges), 'directedRoadEdges': sum(e['directed'] for e in edges),
                   'documentedBins': len(bins), 'estimatedBins': 0, 'buildings': len(buildings),
                   'matchedFrequencies': sum('collectionFrequency' in b['metadata'] for b in bins),
                   'frequencySourceIdMatches': sum(b['metadata'].get('collectionFrequency', {}).get('match') == 'source-id' for b in bins),
                   'frequencySpatialMatches': sum(b['metadata'].get('collectionFrequency', {}).get('match') == 'spatial' for b in bins),
                   'litterAreas': sum(a['kind'] == 'public-litter' for a in areas),
                   'residentialCalendarAreas': sum(bool(a.get('calendarId')) for a in areas),
                   'residentialCalendars': len(calendars), 'residentialEvents': sum(len(c['events']) for c in calendars),
                   'parks': sum(a['kind'] == 'park' for a in areas), 'waterAreas': sum(a['kind'] == 'water' for a in areas)})
    max_projection_error = 0
    geodesic = Geod(ellps='GRS80')
    for edge in edges[::max(1, len(edges) // 40)]:
        world = [TO_LONLAT.transform(p['x'] * 1000 + ORIGIN[0], p['y'] * 1000 + ORIGIN[1]) for p in edge['geometry']]
        length = geodesic.line_length(*zip(*world)) / 1000
        max_projection_error = max(max_projection_error, abs(edge['distanceKm'] / length - 1))
    if max_projection_error > 0.001:
        raise ValueError('Projected lengths differ by more than 0.1% from the GRS80 geodesic check.')
    depot_position = nodes[access['depot']]
    depot_distance = round(facility.distance(Point(depot_position['x'] * 1000 + ORIGIN[0],
                                                 depot_position['y'] * 1000 + ORIGIN[1])), 2)
    boundary = rings(pilot)[0]
    green = [point for area in areas if area['kind'] in {'water', 'park'} for polygon in area['polygons'] for ring in polygon for point in ring]
    framed = [*nodes.values(), *boundary, *green, point_value(facility.coords[0])]
    bounds = {key: {axis: op(point[axis] for point in framed) for axis in ('x', 'y')}
              for key, op in (('min', min), ('max', max))}
    metadata = {'datasetId': 'toronto', 'version': 1, 'mode': 'geographic', 'regionName': 'Riverside–Leslieville',
                'importedAt': max(ref['retrievedAt'] for ref in manifest), 'pilotBoundary': boundary,
                'projection': {'crs': 'EPSG:26917', 'originMetres': ORIGIN, 'units': 'km', 'axes': 'east,north',
                               'geographicBounds': PILOT},
                'sources': [{key: value for key, value in ref.items() if not key.startswith('snapshot')} for ref in manifest],
                'collection': {'serviceProfile': 'public-litter', 'startDate': '2026-11-30', 'fallbackDaysPerWeek': 5},
                'coverage': {key: report[key] for key in ('documentedBins', 'estimatedBins', 'matchedFrequencies')},
                'facility': {'name': 'Commissioners Transfer Station', 'address': '400 Commissioners St, Toronto',
                             'type': 'Transfer station and drop-off depot', 'sourceId': 'facility',
                             'sourceRecordId': str(facility_attrs['ADDRESS_POINT_ID']), 'position': point_value(facility.coords[0]),
                             'roadAccessDistanceMetres': depot_distance}}
    city = {'id': 'toronto-riverside-leslieville-v1', 'seed': 47031, 'name': 'Toronto Pilot',
            'nodes': [{'id': id, 'position': coord} for id, coord in sorted(nodes.items())], 'edges': edges,
            'districts': [{'id': 'downtown', 'name': 'Riverside–Leslieville', 'color': '#43968a',
                           'center': point_value(pilot.centroid.coords[0]), 'boundary': boundary}],
            'buildings': buildings, 'bins': bins, 'trees': [], 'depotNodeId': access['depot'], 'bounds': bounds,
            'metadata': metadata, 'areas': areas, 'residentialCalendars': calendars}
    metadata['datasetChecksum'] = sha(canonical(city))
    structured = {**report, 'maximumProjectionRelativeError': round(max_projection_error, 8),
                  'maximumBinSnapMetres': max(bin['metadata']['snapDistanceMetres'] for bin in bins),
                  'depotRoadAccessMetres': depot_distance, 'pilotAreaKm2': round(pilot.area / 1_000_000, 3),
                  'pilotWardsByInventory': dict(Counter(attrs['WARD'] for attrs, *_ in imported)),
                  'datasetChecksum': metadata['datasetChecksum'], 'sourceExtractCounts': {key: len(value) for key, value in inputs.items()}}
    return city, structured


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Verify that regeneration matches the committed files.')
    args = parser.parse_args()
    city, report = dataset()
    products = {SOURCE_TARGET: canonical(city) + b'\n',
                REPORT_TARGET: (json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + '\n').encode()}
    for path, data in products.items():
        if args.check:
            if data != path.read_bytes():
                raise ValueError(f'Regenerated file differs: {path.relative_to(ROOT)}.')
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
    print(json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True))


if __name__ == '__main__':
    main()
