"""Profiles: one smooth line across OSM pieces and bridges, within the vertical curve limits."""

from __future__ import annotations

import sys
import unittest
from collections import Counter
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline import profiles  # noqa: E402
from pipeline.terrain import Grid  # noqa: E402


def terrain(dip_at: float | None = None) -> Grid:
    """A 2 % slope along x, with a 2 m deep, 6 m wide dip (an underpass) at x = dip_at."""
    e = np.arange(0, 402, 2.0)
    h = 100 + 0.02 * e
    if dip_at is not None:
        h = h - 2.0 * (np.abs(e - dip_at) <= 3)
    return Grid(0.0, 100.0, 2.0, np.tile(h, (51, 1)).astype(np.float32))


def line(x0: float, x1: float) -> np.ndarray:
    return np.array([[x0, 50.0], [(x0 + x1) / 2, 50.0], [x1, 50.0]])


def curvature(z: np.ndarray, ds: float) -> float:
    return float(np.max(np.abs(np.diff(z, 2)))) / (ds * ds)


class Fit(unittest.TestCase):
    def test_dip_is_smoothed_within_the_rail_limit(self):
        pieces = [(1, "rail", line(10, 150), False), (2, "rail", line(150, 300), False)]
        p = profiles.Profiles(pieces, terrain(dip_at=150), lambda *_: None, Counter())
        pts = np.column_stack([np.arange(12, 298, 2.0), np.full(143, 50.0)])
        z = np.concatenate([p.height(1, pts[pts[:, 0] <= 150]), p.height(2, pts[pts[:, 0] > 150])])
        self.assertLessEqual(curvature(z, 2.0), 1 / profiles.CURVE_R_M["rail"] * 1.1)
        # The 2 m dip is gone: the line stays near the 2 % slope through it.
        self.assertLess(abs(z[np.argmin(np.abs(pts[:, 0] - 150))] - (100 + 0.02 * 150)), 0.6)

    def test_pieces_meet(self):
        pieces = [(1, "rail", line(10, 150), False), (2, "rail", line(150, 300), False)]
        p = profiles.Profiles(pieces, terrain(dip_at=150), lambda *_: None, Counter())
        at = np.array([[150.0, 50.0]])
        self.assertAlmostEqual(float(p.height(1, at)[0]), float(p.height(2, at)[0]), places=3)

    def test_bridge_deck_is_kept_and_approaches_climb_smoothly(self):
        # The deck is 4 m above the slope; the approaches leave and meet it along vertical curves.
        def deck(wid, pts):
            return 104 + 0.02 * pts[:, 0] if wid == 2 else None

        pieces = [(1, "rail", line(10, 140), False), (2, "rail", line(140, 160), True), (3, "rail", line(160, 300), False)]
        p = profiles.Profiles(pieces, terrain(), deck, Counter())
        mid = np.array([[150.0, 50.0]])
        self.assertAlmostEqual(float(p.height(2, mid)[0]), 104 + 3.0, delta=0.3)
        pts = np.column_stack([np.arange(12, 298, 2.0), np.full(143, 50.0)])
        z = np.array([float(p.height(1 if x < 140 else 2 if x <= 160 else 3, np.array([[x, 50.0]]))[0]) for x in pts[:, 0]])
        self.assertLessEqual(curvature(z, 2.0), 1 / profiles.CURVE_R_M["rail"] * 3)

    def test_side_road_keeps_the_main_road_height(self):
        # A main road along x; a side road meets it at a right angle (not continued through).
        main = (1, "primary", np.array([[10.0, 50.0], [150.0, 50.0], [300.0, 50.0]]), False)  # shares the node
        side = (2, "service", np.array([[150.0, 50.0], [150.0, 70.0], [150.0, 90.0]]), False)
        p = profiles.Profiles([side, main], terrain(dip_at=150), lambda *_: None, Counter())
        at = np.array([[150.0, 50.0]])
        self.assertAlmostEqual(float(p.height(1, at)[0]), float(p.height(2, at)[0]), places=2)


def grid_of(h_of_x) -> Grid:
    e = np.arange(0, 402, 2.0)
    return Grid(0.0, 100.0, 2.0, np.tile(h_of_x(e), (51, 1)).astype(np.float32))


class Grade(unittest.TestCase):
    def heights(self, cls: str, g: Grid) -> np.ndarray:
        p = profiles.Profiles([(1, cls, line(10, 390), False)], g, lambda *_: None, Counter())
        return p.height(1, np.column_stack([np.arange(12, 388, 2.0), np.full(188, 50.0)]))

    def test_a_hump_no_road_can_climb_is_not_followed(self):
        # 12 m up and down within 20 m (an embankment the road passes through).
        z = self.heights("unclassified", grid_of(lambda e: 100 + 12 * np.clip(1 - np.abs(e - 200) / 10, 0, 1)))
        self.assertLess(z.max(), 101.5)

    def test_a_very_short_way_over_steep_terrain(self):
        g = grid_of(lambda e: 100 + 12 * np.clip(1 - np.abs(e - 200) / 4, 0, 1))
        p = profiles.Profiles([(1, "service", line(195, 205), False)], g, lambda *_: None, Counter())
        self.assertEqual(len(p.height(1, np.array([[196.0, 50.0], [204.0, 50.0]]))), 2)

    def test_a_real_climb_is_followed(self):
        # A long 10 % ramp from x = 100 to 300: within an unclassified road's grade.
        z = self.heights("unclassified", grid_of(lambda e: 100 + 0.1 * np.clip(e - 100, 0, 200)))
        xs = np.arange(12, 388, 2.0)
        ground = 100 + 0.1 * np.clip(xs - 100, 0, 200)
        self.assertLess(np.max(np.abs(z - ground)), profiles.TOLERANCE_DEFAULT_M + 0.1)

    def test_a_mountainside_steeper_than_the_class_is_followed(self):
        # A rack railway up a steady 45 % slope (the Pilatus kind): far over the class's 25 %, but
        # it is the ground's own climb over hundreds of metres, not a hump.
        z = self.heights("rack", grid_of(lambda e: 100 + 0.45 * e))
        ground = 100 + 0.45 * np.arange(12, 388, 2.0)
        self.assertLess(np.max(np.abs(z - ground)), profiles.TOLERANCE_M["rack"] + 0.1)

    def test_a_main_road_does_not_follow_a_mountainside(self):
        # A primary road mapped across a 36 % slope: no main road is built that steep; it spans.
        self.assertLessEqual(float(profiles.allowed_grade("primary", 0.36 * np.arange(400.0), 1.0).max()), profiles.MAX_CLIMB["primary"])

    def test_the_trend_barely_sees_a_hump(self):
        # The 12 m hump of the first test does not raise what an unclassified road may climb.
        hump = 100 + 12 * np.clip(1 - np.abs(np.arange(400.0) - 200) / 10, 0, 1)
        self.assertTrue(np.all(profiles.allowed_grade("unclassified", hump, 1.0) == profiles.MAX_GRADE["unclassified"]))
        self.assertAlmostEqual(float(profiles.trend_grade(0.45 * np.arange(400.0), 1.0).min()), 0.45)


class Structure(unittest.TestCase):
    STEP = staticmethod(lambda e: 100 + 12 * np.clip((e - 150) / 20, 0, 1))  # 12 m up within 20 m

    class Surface:
        def __init__(self, fn):
            self.fn = fn

        def sampler(self, bounds):
            return lambda e, n: self.fn(np.asarray(e, float))

    def heights(self, surface, stats=None):
        p = profiles.Profiles([(1, "motorway", line(10, 390), False)], grid_of(self.STEP), lambda *_: None,
                              Counter() if stats is None else stats, surface=surface)
        return p.height(1, np.array([[100.0, 50.0], [300.0, 50.0]]))

    def test_a_ramp_the_terrain_model_left_out_is_followed(self):
        # The surface model shows the ramp: 5 % up to the upper level, on a structure.
        deck = lambda e: np.maximum(self.STEP(e), 112 - 0.05 * np.clip(170 - e, 0, None))
        z = self.heights(self.Surface(deck))
        self.assertAlmostEqual(float(z[0]), 112 - 0.05 * 70, delta=1.0)
        self.assertAlmostEqual(float(z[1]), 112, delta=1.0)

    def test_a_real_step_is_not_taken_from_the_surface_model(self):
        # Surface model = terrain (a cliff, no structure): nothing to follow.
        stats = Counter()
        self.heights(self.Surface(self.STEP), stats)
        self.assertEqual(stats["profiles:onStructureM"], 0)
        self.assertGreater(stats["profiles:steepTerrainM"], 0)


class Junction(unittest.TestCase):
    def test_a_junction_by_a_step_stays_on_the_ground(self):
        # A secondary road comes down a 12 m step (x 150 to 170) it cannot climb; a side street
        # joins it at x = 120 on the upper level. The junction stays at the upper ground.
        g = grid_of(lambda e: 100 + 12 * np.clip((170 - e) / 20, 0, 1))
        west = np.array([[10.0, 50.0], [65.0, 50.0], [120.0, 50.0]])
        east = np.array([[120.0, 50.0], [255.0, 50.0], [390.0, 50.0]])
        side = np.array([[120.0, 50.0], [120.0, 90.0]])
        p = profiles.Profiles([(1, "secondary", west, False), (2, "secondary", east, False), (3, "residential", side, False)],
                              g, lambda *_: None, Counter())
        self.assertGreater(float(p.height(1, np.array([[120.0, 50.0]]))[0]), 112 - profiles.TOLERANCE_DEFAULT_M - 0.5)


class Ring(unittest.TestCase):
    def test_a_roundabout_closes_without_a_step(self):
        # A closed ring 30 m across on a 3 % slope: its first and last vertex are the same node.
        a = np.linspace(0, 2 * np.pi, 41)
        ring = np.column_stack([200 + 15 * np.cos(a), 50 + 15 * np.sin(a)])
        ring[-1] = ring[0]
        g = grid_of(lambda e: 100 + 0.03 * e)
        p = profiles.Profiles([(1, "primary", ring, False)], g, lambda *_: None, Counter())
        z = p.by_id[1][0][2]
        self.assertAlmostEqual(float(z[0]), float(z[-1]), places=6)


if __name__ == "__main__":
    unittest.main()
