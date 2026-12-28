"""Points (pipeline/points.py): shops and wall amenities mapped inside a building go onto its
street wall, facing out, never onto a wall shared with a neighbour.

    cd world && ~/venvs/osw-world/bin/python -m unittest discover -s tests
"""

from __future__ import annotations

import math
import unittest

from shapely import STRtree
from shapely.geometry import LineString, Point, box

from pipeline import points


class OntoFacade(unittest.TestCase):
    def setUp(self):
        # A row of two houses on the north side of an east-west street (n = 0); the shop's house
        # (x 0..12) shares its east wall with the neighbour (x 12..24).
        self.fps = [box(0, 4, 12, 14), box(12, 4, 24, 14)]
        self.tree = STRtree(self.fps)
        self.roads = [LineString([(-50, 0), (50, 0)])]
        self.road_tree = STRtree(self.roads)

    def test_moves_inside_point_to_the_street_wall(self):
        got = points.onto_facade(Point(9, 10), self.fps, self.tree, self.roads, self.road_tree)
        self.assertIsNotNone(got)
        e, n, bearing = got
        self.assertAlmostEqual(n, 4, delta=0.05)  # on the south wall
        self.assertTrue(0.9 <= e <= 11.1)  # off the corners
        self.assertAlmostEqual(bearing, 180, delta=1)  # facing the street (south)

    def test_never_on_a_shared_wall(self):
        # Mapped right at the party wall: still the street wall, not the shared one.
        e, n, bearing = points.onto_facade(Point(11.8, 12), self.fps, self.tree, self.roads, self.road_tree)
        self.assertAlmostEqual(bearing, 180, delta=1)

    def test_two_shops_keep_apart(self):
        taken = []
        a = points.onto_facade(Point(6, 8), self.fps, self.tree, self.roads, self.road_tree, taken)
        b = points.onto_facade(Point(6, 8), self.fps, self.tree, self.roads, self.road_tree, taken)
        self.assertGreaterEqual(math.hypot(a[0] - b[0], a[1] - b[1]), points.FACADE_SPACING_M - 1e-6)

    def test_point_just_in_front_goes_onto_the_wall(self):
        # Mapped on the pavement 1.5 m in front of the house.
        e, n, bearing = points.onto_facade(Point(6, 2.5), self.fps, self.tree, self.roads, self.road_tree)
        self.assertAlmostEqual(n, 4, delta=0.05)
        self.assertAlmostEqual(bearing, 180, delta=1)

    def test_outside_points_stay(self):
        self.assertIsNone(points.onto_facade(Point(6, 0.5), self.fps, self.tree, self.roads, self.road_tree))

    def test_which_points(self):
        self.assertTrue(points.on_facade({"shop": "bakery"}))
        self.assertTrue(points.on_facade({"amenity": "cafe"}))
        self.assertFalse(points.on_facade({"amenity": "bench"}))
        self.assertFalse(points.on_facade({"amenity": "fountain"}))


if __name__ == "__main__":
    unittest.main()
