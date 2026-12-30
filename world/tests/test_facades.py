"""Roads and buildings: streets fit between facades, passages, roofs over the tracks."""

from __future__ import annotations

import sys
import math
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

    def test_the_width_follows_the_gap(self):
        # A 4.4 m gap between rows from x = 15 to 30 that narrows to 3.2 m from x = 30 to 45.
        rows = [box(15, 2.2, 30, 12), box(15, -12, -0.0 + 30, -2.2), box(30, 1.6, 45, 12), box(30, -12, 45, -1.6)]
        pts, w, ws = facades.Facades(rows).fit(street(), 5.0, 3.0, widths=True)
        self.assertIsNotNone(ws)
        self.assertEqual(len(ws), len(pts))
        x = pts[:, 0]
        wide = ws[(x > 18) & (x < 26)]
        narrow = ws[(x > 32) & (x < 42)]
        # Never wider than the gap less the margins, never below the class minimum.
        self.assertTrue(np.all(wide <= 4.4 - 2 * facades.MARGIN_M + 1e-6))
        self.assertTrue(np.all(narrow <= 3.2 - 2 * facades.MARGIN_M + 1e-6) or np.all(narrow >= 3.0 - 1e-6))
        self.assertTrue(np.all(ws >= 3.0 - 1e-6))
        self.assertGreater(float(wide.max()), float(narrow.max()) + 0.5)
        # Right to the ends: no facade near the open end, the class width (its junction draws the
        # arm at that width).
        self.assertAlmostEqual(float(ws[0]), 5.0, places=1)
        # The facades stay clear at each station.
        for (px, py), wi in zip(pts, ws):
            if 18 < px < 26:
                self.assertLessEqual(py + wi / 2, 2.2 - facades.MARGIN_M + 0.05)
                self.assertGreaterEqual(py - wi / 2, -2.2 + facades.MARGIN_M - 0.05)

    def test_station_widths_are_never_wider_than_the_gap(self):
        fits = np.array([5, 5, 5, 3.2, 5, 5, 5, 5, 4, 4, 4, 5, 5], float)
        ws = facades.station_widths(fits, 4.0, np.ones(len(fits)))
        self.assertTrue(np.all(ws <= fits + 1e-9))
        self.assertAlmostEqual(float(ws[3]), 3.2, places=6)

    def test_a_passage_is_cut_out(self):
        f = facades.Facades([box(20, -5, 30, 5)])
        out = f.outside(LineString([(0, 0), (50, 0)]))
        self.assertAlmostEqual(out.length, 50 - 9.4, places=3)

    def test_only_a_passage_through_is_cut_with_a_minimum(self):
        # A residential street through a building (10 m inside) is cut; one across its corner
        # (under PASSAGE_MIN_M inside) is kept whole.
        f = facades.Facades([box(20, -5, 30, 5)])
        through = f.outside(LineString([(0, 0), (50, 0)]), facades.PASSAGE_MIN_M)
        self.assertLess(through.length, 50 - 9)
        corner = LineString([(0, -6.5), (40, 13.5)])  # clips the building's corner at (20, 5)
        self.assertEqual(f.outside(corner, facades.PASSAGE_MIN_M).length, corner.length)

    def test_cut_ends_have_no_stubs(self):
        # A vertex 2 cm before the cut would turn the written (centimetre) line by degrees.
        # The cut lands 2 cm past the vertex at x = 20 and 2 cm before the one at x = 30.
        f = facades.Facades([box(20.02 - facades.INSIDE_M, -5, 29.98 + facades.INSIDE_M, 5)])
        line = LineString([(x, 0.0) for x in np.arange(0, 51, 2.0)])
        for part in getattr(f.outside(line), "geoms", [f.outside(line)]):
            c = np.asarray(part.coords)
            self.assertGreaterEqual(float(np.hypot(*(c[1] - c[0]))), facades.STUB_M)
            self.assertGreaterEqual(float(np.hypot(*(c[-1] - c[-2]))), facades.STUB_M)

    def test_a_building_between_two_rays_counts(self):
        # A narrow building 1.2 m beside the line, between the stations x = 14 and x = 16 that
        # look square to the left and right: no ray meets it, yet it is nearer than half the
        # street. The nearest building in any direction counts on its side: the street moves off.
        house = box(14.3, 1.2, 15.7, 6.0)
        out, _ = facades.Facades([house]).fit(street(), 4.0, 3.0)
        self.assertLess(float(out[7][1]), -0.1)
        self.assertGreaterEqual(house.distance(LineString(out[5:11])), 2.0 - 0.05)


class Ends(unittest.TestCase):
    def test_the_width_follows_the_gap_at_a_junction(self):
        # Facades 3.2 m apart right up to the junction at x = 0: the end is as narrow as the gap.
        rows = [box(-5, 1.6, 30, 12), box(-5, -12, 30, -1.6)]
        pts, w, ws = facades.Facades(rows).fit(street(), 5.0, 2.5, widths=True)
        self.assertLessEqual(float(ws[0]), 3.2 - 2 * facades.MARGIN_M + 1e-6)
        self.assertAlmostEqual(float(ws[-1]), 5.0, places=1)

    def test_the_move_fades_out_at_both_ends(self):
        # A house along the last metres of a lane: the line moves off it, but its end stays where
        # it is (a short dead end pushed at its tip would turn tighter than its class allows).
        house = [box(50, 1.0, 70, 8)]
        out, _ = facades.Facades(house).fit(street(), 3.0, 2.5)
        self.assertAlmostEqual(float(out[-1][1]), 0.0)
        self.assertLess(float(out[26][1]), -0.1)  # x = 52, 8 m from the end
        # With widths, the end narrows by what it did not move: the house stays out of it.
        held, _, ws = facades.Facades([box(50, 1.5, 70, 8)]).fit(street(), 3.0, 2.5, widths=True)
        self.assertAlmostEqual(float(held[-1][1]), 0.0)
        self.assertLessEqual(float(ws[-1]) / 2, 1.5 - facades.MARGIN_M + 0.01)
        self.assertGreaterEqual(float(ws[-1]), 2.5 - 1e-6)

    def test_a_street_ending_inside_a_building_is_cut_there(self):
        # A residential street (cut only through PASSAGE_MIN_M of a building) whose end is 1 m
        # inside one: that end goes, and the street stops END_CLEAR_M in front of the wall.
        f = facades.Facades([box(40, -5, 50, 5)])
        line = LineString([(0, 0), (41, 0)])
        cut = f.outside(line, facades.PASSAGE_MIN_M)
        self.assertLess(cut.length, 41 - 0.5)
        clear = f.clear_ends(cut)
        self.assertAlmostEqual(clear.length, 40 - facades.END_CLEAR_M, delta=0.3)
        # The same end where other roads meet stays.
        self.assertAlmostEqual(f.clear_ends(LineString([(0, 0), (39.8, 0)]), [(39.8, 0)]).length, 39.8, places=3)


class SqueezedEnd(unittest.TestCase):
    def test_a_free_end_squeezed_beside_a_house_stops_where_it_no_longer_fits(self):
        # A driveway whose last 10 m run 1 m beside a house: with half its least width as the
        # margin, that end goes; the end where other roads meet stays.
        f = facades.Facades([box(20, 1.0, 40, 10)])
        line = LineString([(0, 0), (30, 0)])
        self.assertAlmostEqual(f.clear_ends(line).length, 30.0, places=3)
        cut = f.clear_ends(line, [(0, 0)], facades.MIN_WIDTH_M["service"] / 2)
        self.assertAlmostEqual(cut.length, 20 - math.sqrt(1.25 ** 2 - 1.0), delta=0.3)
        self.assertEqual(cut.coords[0], (0.0, 0.0))


class StreetSpace(unittest.TestCase):
    """Between a road and the facades along it the terrain lies at the road's height (the
    pavement), not as a bank showing through it; never below the facing building's base."""

    @staticmethod
    def carve(rows, ground):
        from pipeline.terrain import Grid
        from pipeline.ways import Carver, street_space

        grid = Grid(e0=-20.0, n1=40.0, step=2.0, h=ground.copy())
        pts = np.column_stack([np.arange(0, 61, 2.0), np.full(31, 10.0)])
        f = facades.Facades(rows)
        street = street_space(f, grid, pts, 2.4)
        carver = Carver(grid)
        carver.road(pts, np.full(len(pts), 100.0), 2.4, space=street[0] if street else None, floor=street[1] if street else None)
        carver.apply()
        return grid, street

    @staticmethod
    def sloped():
        # Rising 0.4 m per metre to the north (rows go south from n1 = 40).
        n = 40.0 - np.arange(41)[:, None] * 2.0
        return np.broadcast_to(100.0 + 0.4 * (n - 10.0), (41, 61)).astype(np.float32)

    def test_the_space_up_to_the_facade_is_flat(self):
        # A bank 1 m high between the road's edge and a house row whose facade is 7 m from the
        # centre line (4.6 m from the edge); the houses stand at the road's level.
        ground = np.full((41, 61), 100.0, np.float32)
        ground[12, :] = 101.0  # n = 16
        grid, street = self.carve([box(10, 17, 50, 27)], ground)
        self.assertIsNotNone(street)
        e = np.arange(14, 47, 1.0)
        for off in (5.0, 6.0, 6.8):
            h = grid.sample(e, np.full(len(e), 10.0 + off))
            self.assertLess(float(np.max(h)) - 100.0, 0.3, f"bank {off} m from the centre")

    def test_no_wall_on_air(self):
        # Houses uphill (facade 8 m from the centre line), their lowest ground 3.2 m over the
        # road: the space in front of them is not cut below it.
        grid, street = self.carve([box(10, 18, 50, 28)], self.sloped())
        h = grid.sample(np.arange(14, 47, 2.0), np.full(17, 17.9))
        self.assertGreaterEqual(float(np.min(h)), 103.2 - 0.05)

    def test_a_filler_does_not_take_a_carriageway(self):
        # A junction corner ray (filler) crossing a road at another height: the road keeps its own.
        from pipeline.terrain import Grid
        from pipeline.ways import Carver

        grid = Grid(e0=-20.0, n1=40.0, step=2.0, h=np.full((41, 61), 100.0, np.float32))
        carver = Carver(grid)
        road = np.column_stack([np.arange(0, 61, 2.0), np.full(31, 10.0)])
        carver.road(road, np.full(31, 100.0), 2.4)
        ray = np.column_stack([np.full(21, 30.0), np.arange(0, 21, 1.0)])
        carver.road(ray, np.full(21, 101.5), 0.6, fade=1.5, filler=True)
        carver.apply()
        h = grid.sample(np.array([30.0, 30.0, 30.0]), np.array([9.0, 10.0, 11.0]))
        self.assertLess(float(np.max(np.abs(h - 99.96))), 0.01)
        # Off the road the filler still carves.
        self.assertAlmostEqual(float(grid.sample(np.array([30.0]), np.array([20.0]))[0]), 101.46, places=2)

    def test_open_ground_is_not_flattened(self):
        grid, street = self.carve([], self.sloped())
        self.assertIsNone(street)
        h = grid.sample(np.array([30.0]), np.array([19.0]))
        self.assertGreater(float(h[0]) - 100.0, 2.0)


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
