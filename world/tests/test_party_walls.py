"""Party walls: footprint edges shared with a neighbouring building."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

import numpy as np
from shapely.geometry import Polygon

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline.buildings import _party_walls  # noqa: E402


class PartyWalls(unittest.TestCase):
    def test_the_shared_edge_only(self):
        # A 10 × 8 house; its east wall (edge 1, from (10, 0) to (10, 8)) touches a neighbour.
        ring = np.array([[0.0, 0.0], [10.0, 0.0], [10.0, 8.0], [0.0, 8.0]])
        east = Polygon([(10, -1), (18, -1), (18, 9), (10, 9)])
        self.assertEqual(_party_walls(ring, [east]), [1])

    def test_either_winding(self):
        ring = np.array([[0.0, 0.0], [0.0, 8.0], [10.0, 8.0], [10.0, 0.0]])  # clockwise
        east = Polygon([(10, -1), (18, -1), (18, 9), (10, 9)])
        self.assertEqual(_party_walls(ring, [east]), [2])

    def test_a_corner_touch_is_not_a_shared_wall(self):
        ring = np.array([[0.0, 0.0], [10.0, 0.0], [10.0, 8.0], [0.0, 8.0]])
        corner = Polygon([(10, 8), (14, 8), (14, 12), (10, 12)])
        self.assertEqual(_party_walls(ring, [corner]), [])


if __name__ == "__main__":
    unittest.main()
