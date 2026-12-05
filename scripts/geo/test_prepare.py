import json
import unittest
from collections import Counter

from shapely.geometry import LineString, Point, box

from acquire import ROOT
from prepare import (FROM_TCL, TO_LOCAL, Road, RoadSnapping, deduplicate_edges, extract_roads, line_length,
                     point_value, render_buildings, round_trip_nodes, split_roads)


class GeospatialPipelineTests(unittest.TestCase):
    def test_utm_axes_and_route_distance(self):
        base = point_value(TO_LOCAL.transform(-79.350, 43.658))
        east = point_value(TO_LOCAL.transform(-79.349, 43.658))
        north = point_value(TO_LOCAL.transform(-79.350, 43.659))
        self.assertGreater(east['x'], base['x'])
        self.assertGreater(north['y'], base['y'])
        self.assertAlmostEqual(line_length([base, east]), .0807, places=3)
        self.assertAlmostEqual(line_length([base, north]), .1111, places=3)

    def test_clipping_direction_and_duplicate_source_records(self):
        coord = (314000, 4836000)
        x, y = FROM_TCL.transform(*coord)
        record = {'properties': {'CENTRELINE_ID': 1, 'FEATURE_CODE': 201500, 'FEATURE_CODE_DESC': 'Local',
                  'ONEWAY_DIR_CODE': -1, 'ONEWAY_DIR_CODE_DESC': 'Against-Digitization', 'FROM_INTERSECTION_ID': 9,
                  'TO_INTERSECTION_ID': 10, 'JURISDICTION': 'CITY OF TORONTO', 'LINEAR_NAME_FULL': 'Test St'},
                  'geometry': {'type': 'LineString', 'coordinates': [coord, (coord[0] + 150, coord[1])]}}
        invalid = {**record, 'properties': {**record['properties'], 'CENTRELINE_ID': 2}, 'geometry': None}
        stats = Counter()
        roads = extract_roads([record, invalid, record], box(x - 2, y - 5, x + 100, y + 5), stats)
        self.assertEqual(stats['roadDuplicateRecords'], 1)
        self.assertEqual(stats['roadInvalid'], 1)
        self.assertEqual(len(roads), 1)
        self.assertTrue(roads[0].directed)
        self.assertEqual(roads[0].to_node, 'i9')
        self.assertLess(roads[0].line.coords[-1][0], roads[0].line.coords[0][0])

    def test_snaps_to_segment_and_preserves_one_way_without_crossing_water(self):
        road = Road('curve', '12', 'start', 'end', LineString([(627000, 4834000), (627010, 4834010),
                                                               (627030, 4834010)]), 'Test St', 'Local', True)
        position = Point(627020, 4834014)
        snap = RoadSnapping([road], None).find(position, 40)
        self.assertAlmostEqual(snap.distance, 4)
        nodes, edges, access = split_roads([road], {'bin': snap})
        self.assertEqual(nodes[access['bin']], {'x': .02, 'y': .01})
        self.assertTrue(all(edge['directed'] for edge in edges))
        self.assertAlmostEqual(sum(edge['distanceKm'] for edge in edges), road.line.length / 1000)
        self.assertEqual(round_trip_nodes(deduplicate_edges(edges), 'start'), {'start'})
        water = box(627000, 4834011, 627030, 4834013)
        self.assertIsNone(RoadSnapping([road], water).find(position, 40))

    def test_polygon_rendering_omits_invalid_records_and_keeps_holes(self):
        record = {'properties': {'OBJECTID': 1, 'DERIVED_HEIGHT': 14}, 'geometry': {'type': 'Polygon', 'coordinates': [
            [(-79.348, 43.659), (-79.347, 43.659), (-79.347, 43.660), (-79.348, 43.660), (-79.348, 43.659)],
            [(-79.3478, 43.6592), (-79.3472, 43.6592), (-79.3472, 43.6598), (-79.3478, 43.6598), (-79.3478, 43.6592)],
        ]}}
        x, y = TO_LOCAL.transform(-79.347, 43.659)
        report = Counter()
        buildings = render_buildings([record, {'properties': {'OBJECTID': 2}, 'geometry': None}],
                                     box(x - 200, y - 200, x + 200, y + 200), report)
        self.assertEqual(len(buildings), 1)
        self.assertEqual(len(buildings[0]['footprint']), 2)
        self.assertEqual(buildings[0]['heightKm'], .014)
        self.assertEqual(report['buildingOutsideOrInvalid'], 1)

    def test_pinned_source_counts_and_boundaries(self):
        city = json.loads((ROOT / 'src/data/toronto.json').read_bytes())
        report = json.loads((ROOT / 'data/sources/toronto/validation.json').read_bytes())
        west, south, east, north = city['metadata']['projection']['geographicBounds']
        self.assertEqual(city['metadata']['datasetChecksum'], report['datasetChecksum'])
        self.assertEqual(len({bin['id'] for bin in city['bins']}), report['documentedBins'])
        for bin in city['bins']:
            longitude, latitude = bin['metadata']['originalPosition']
            self.assertTrue(west <= longitude <= east and south <= latitude <= north)


if __name__ == '__main__':
    unittest.main()
