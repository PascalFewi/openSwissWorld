"""Roads and buildings: streets fit between facades, passages, roofs over the tracks."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

import numpy as np
from shapely.geometry import LineString, Polygon, box

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline import facades  # noqa: E402
from pipeline.buildings import covers_rail  # noqa: E402
from shapely import STRtree  # noqa: E402


def street(y0: float = 0.0) -> np.ndarray:
    return np.column_stack([np.arange(0, 61, 2.0), np.full(31, y0)])


class Fit(unittest.TestCase):
    # Two rows of houses 4 m apart (facades at y = -2 and y = +2) from x = 15 to 45.
    ROWS = [box(15, 2, 45, 12), box(15, -12, 45, -2)]

    def test_a_wide_road_is_narrowed_to_the_gap(self):
        pts, w = facades.Facades(self.ROWS).fit(street(), 6.4, 3.0)
        self.assertIsNotNone(w)
        self.assertLessEqual(w, 4.0)
        self.assertGreaterEqual(w, 3.0)

    def test_an_off_centre_lane_moves_clear_of_the_facades(self):
        # A 3 m lane mapped 1 m off-centre in a 4 m gap: moved just enough to clear both facades.
        pts, w = facades.Facades(self.ROWS).fit(street(1.0), 3.0, 2.0)
        mid = pts[15]
        half = (w or 3.0) / 2
        self.assertLessEqual(mid[1] + half, 2.0 - facades.MARGIN_M + 1e-6)
        self.assertGreaterEqual(mid[1] - half, -2.0 + facades.MARGIN_M - 1e-6)
        # The ends (junctions) stay where they are.
        self.assertAlmostEqual(pts[0][1], 1.0)
        self.assertAlmostEqual(pts[-1][1], 1.0)

    def test_an_open_road_is_unchanged(self):
        pts, w = facades.Facades([box(15, 20, 45, 30)]).fit(street(), 6.4, 3.0)
        self.assertIsNone(w)
        np.testing.assert_allclose(pts, street())

    def test_a_street_along_one_row_moves_off_it(self):
        # Houses on one side only, their facade 1.5 m from the mapped line of a 4.8 m street.
        pts, w = facades.Facades([box(15, 1.5, 45, 12)]).fit(street(), 4.8, 3.0)
        self.assertIsNone(w)  # it keeps its width: there is room on the other side
        self.assertLessEqual(pts[15][1] + 4.8 / 2, 1.5 - facades.MARGIN_M + 0.05)

    def test_a_passage_is_cut_out(self):
        f = facades.Facades([box(20, -5, 30, 5)])
        out = f.outside(LineString([(0, 0), (50, 0)]))
        self.assertAlmostEqual(out.length, 50 - 9.4, places=3)


class Canopy(unittest.TestCase):
    def test_tracks_through_a_hall(self):
        rails = [LineString([(-50, 0), (150, 0)])]
        hall = box(0, -8, 100, 8)
        self.assertTrue(covers_rail(hall, rails, STRtree(rails)))

    def test_a_house_by_the_tracks(self):
        rails = [LineString([(-50, 0), (150, 0)])]
        house = Polygon([(0, 3), (12, 3), (12, 12), (0, 12)])
        self.assertFalse(covers_rail(house, rails, STRtree(rails)))


if __name__ == "__main__":
    unittest.main()
