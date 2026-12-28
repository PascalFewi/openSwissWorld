"""Ropeways (pipeline/lifts.py): which building is a lift's station, the clipped line with its
terrain profile, mapped pylons and end kinds, and station nodes moved out of their building.

    cd world && ~/venvs/osw-world/bin/python -m unittest discover -s tests
"""

from __future__ import annotations

import unittest

import numpy as np
from shapely.geometry import Point, Polygon, box

from pipeline import lifts
from pipeline.area import Area
from pipeline.terrain import Grid

AREA = Area("t", "Test", "graubuenden", "GR", 0.0, 0.0, 400.0, 400.0)


def rising_grid(size: float = 400.0, step: float = 2.0) -> Grid:
    """Terrain rising towards the north: 1000 m at n = 0, 0.3 m per metre."""
    n = int(size / step) + 1
    north = size - np.arange(n) * step  # row 0 is the northern edge
    h = np.tile((1000.0 + 0.3 * north)[:, None], (1, n)).astype(np.float32)
    return Grid(e0=0.0, n1=size, step=step, h=h)


def chairlift(*line, **tags):
    return {"id": 7, "tags": {"aerialway": "chair_lift", **tags}, "line": [list(p) for p in line]}


class Stations(unittest.TestCase):
    def test_bottom_and_top_from_the_terrain(self):
        dtm = rising_grid()
        # Drawn downhill (against the OSM convention): the terrain still decides.
        osm = {"lines": [chairlift((200, 350), (200, 50))], "points": []}
        ends = {e["end"]: e["at"] for e in lifts.station_ends(osm, dtm, AREA)}
        self.assertEqual((ends["bottom"].x, ends["bottom"].y), (200, 50))
        self.assertEqual((ends["top"].x, ends["top"].y), (200, 350))

    def test_one_building_per_end_the_nearest(self):
        osm = {"lines": [chairlift((200, 50), (200, 350))], "points": []}
        ends = lifts.station_ends(osm, rising_grid(), AREA)
        near = box(195, 40, 205, 52)  # the end lies inside
        beside = box(207, 40, 215, 52)  # 7 m away: too far anyway
        close = box(180, 44, 197, 56)  # 3 m away: a neighbour, not the station
        got = lifts.assign_stations([beside, close, near], ends)
        self.assertEqual(list(got), [2])
        self.assertEqual(got[2]["end"], "bottom")
        self.assertEqual(got[2]["aerialway"], "chair_lift")


class Extract(unittest.TestCase):
    def test_clipped_line_profile_pylons_and_ends(self):
        dtm = rising_grid()
        line = [(200, 50), (200, 150), (200, 300), (200, 600)]  # leaves the area in the north
        osm = {
            "lines": [chairlift(*line, name="Sesselbahn")],
            "points": [{"id": 1, "tags": {"aerialway": "pylon"}, "at": [200.3, 150.2]}],  # 300 is no pylon node
        }
        station = {"source": {"aerialway": "way/7"}, "inputs": {"liftEnd": "bottom"}, "at": [0, 0, 0], "anchor": {"footprint": []}}
        feats, unplaced, stats = lifts.extract(AREA, osm, dtm, 900.0, [station])
        self.assertEqual(unplaced, [])
        self.assertEqual(len(feats), 1)
        f = feats[0]
        i = f["inputs"]
        self.assertEqual(f["domain"], "lifts")
        self.assertEqual(i["ends"], ["building", "cut"])
        self.assertAlmostEqual(i["lengthM"], 350.0, places=1)
        self.assertAlmostEqual(i["riseM"], 105.0, delta=0.2)
        self.assertEqual(i["pylonsM"], [100.0])
        self.assertAlmostEqual(i["groundM"][0], 0.0)
        self.assertAlmostEqual(i["groundM"][-1], i["riseM"], delta=0.2)
        self.assertEqual(i["osm"], {"aerialway": "chair_lift", "name": True})
        # Local frame: x east, z south, y over base; the line runs north (−z).
        self.assertEqual(f["at"], [0.0, 115.0, 150.0])
        self.assertEqual(f["line"][1], [0.0, i["riseM"], -350.0])

    def test_not_ropeways_and_open_ends(self):
        osm = {
            "lines": [
                {"id": 8, "tags": {"aerialway": "zip_line"}, "line": [[100, 100], [100, 130]]},
                {"id": 9, "tags": {"aerialway": "t-bar"}, "line": [[100, 100], [100, 300]]},
            ],
            "points": [],
        }
        feats, unplaced, _ = lifts.extract(AREA, osm, rising_grid(), 900.0, [])
        self.assertEqual([u["fid"] for u in unplaced], ["w:8"])
        self.assertEqual(feats[0]["inputs"]["ends"], ["open", "open"])
        self.assertNotIn("pylonsM", feats[0]["inputs"])

    def test_magic_carpet_follows_the_ground_in_metre_steps(self):
        osm = {"lines": [{"id": 5, "tags": {"aerialway": "magic_carpet"}, "line": [[100, 100], [100, 130]]}], "points": []}
        feats, unplaced, _ = lifts.extract(AREA, osm, rising_grid(), 900.0, [])
        self.assertEqual(unplaced, [])
        self.assertEqual(len(feats[0]["inputs"]["groundM"]), 31)
        self.assertEqual(feats[0]["inputs"]["ends"], ["open", "open"])


class StationNodes(unittest.TestCase):
    def test_node_belongs_to_the_nearest_lift_end(self):
        osm = {"lines": [chairlift((200, 50), (200, 350)), {"id": 9, "tags": {"aerialway": "platter"}, "line": [[100, 50], [100, 200]]}], "points": []}
        ends = lifts.station_ends(osm, rising_grid(), AREA)
        self.assertEqual(lifts.lift_of(Point(190, 60), ends), "chair_lift")
        self.assertEqual(lifts.lift_of(Point(105, 195), ends), "platter")
        self.assertIsNone(lifts.lift_of(Point(390, 390), ends))

    def test_node_inside_moves_out_towards_the_road(self):
        hall = Polygon([(0, 0), (20, 0), (20, 10), (0, 10)])
        out = lifts.out_of_station(Point(10, 5), [hall], toward=Point(10, -30))
        self.assertIsNotNone(out)
        self.assertAlmostEqual(out.x, 10, places=3)
        self.assertAlmostEqual(out.y, -3, places=3)
        self.assertIsNone(lifts.out_of_station(Point(40, 5), [hall], toward=None))


if __name__ == "__main__":
    unittest.main()
