"""Horizontal alignment (docs/domains/infrastructure.md, part 1): kinks become curves within the
corridor, switches are turnouts, crossings stay straight, tight corners keep to their corridor."""

from __future__ import annotations

import math
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline import alignment  # noqa: E402


def min_radius(line, cls="tram") -> float:
    """Smallest radius at the vertices of a line, measured as the audit does for `cls`."""
    _, _, r = alignment.radii(np.asarray(line, float), alignment.window_of(cls))
    return float(r.min()) if len(r) else math.inf


def off(line, osm) -> float:
    from shapely.geometry import LineString, Point

    ls = LineString(osm)
    return max(ls.distance(Point(p)) for p in line)


def way(i, tags, line):
    return {"id": i, "tags": tags, "line": [list(map(float, p)) for p in line]}


RAIL = {"railway": "rail", "service": "siding"}
TRAM = {"railway": "tram"}


class Alignment(unittest.TestCase):
    def test_classes(self):
        self.assertEqual(alignment.class_of({"railway": "tram"}), "tram")
        self.assertEqual(alignment.class_of({"railway": "rail"}, "grisons"), "metre")
        self.assertEqual(alignment.class_of({"railway": "rail", "gauge": "1435"}, "grisons"), "rail")
        self.assertEqual(alignment.class_of({"railway": "rail", "rack": "riggenbach"}), "rack")
        self.assertEqual(alignment.class_of({"highway": "residential"}), "minor")
        self.assertIsNone(alignment.class_of({"highway": "footway"}))
        self.assertIsNone(alignment.class_of({"railway": "rail", "service": "yard"}))

    def test_kink_becomes_a_curve_within_the_corridor(self):
        osm = [(0, 0), (60, 0), (120, 8.4)]  # 8° at one vertex
        out = alignment.align({"lines": [way(1, RAIL, osm)]})[0]["lines"][0]["line"]
        r_min, _, tol = alignment.LIMITS["rail-service"]
        self.assertLess(min_radius(osm, "rail-service"), 50)
        self.assertGreater(min_radius(out, "rail-service"), r_min / 1.25)
        self.assertLess(off(out, osm), tol + 0.05)
        self.assertEqual(out[0], [0.0, 0.0])
        self.assertEqual(out[-1], [120.0, 8.4])

    def test_switch_is_a_turnout(self):
        main = [(0, 0), (50, 0), (100, 0)]
        branch = [(50, 0), (70, 6), (100, 15)]  # leaves the switch at 16.7°
        out = alignment.align({"lines": [way(1, TRAM, main), way(2, TRAM, branch)]})[0]["lines"]
        m, b = np.asarray(out[0]["line"]), np.asarray(out[1]["line"])
        self.assertTrue(np.allclose(m[:, 1], 0, atol=1e-6))  # the main line stays straight
        self.assertEqual(list(b[0]), [50.0, 0.0])  # the switch does not move
        lead = alignment.direction(b, 0, 1, 2.0)
        self.assertLess(abs(math.degrees(math.atan2(lead[1], lead[0]))), 4.0)
        self.assertGreater(min_radius(b), alignment.LIMITS["tram"][1] / 1.25)

    def test_diamond_crossing_keeps_both_lines_straight(self):
        a = [(0, 0), (50, 0), (100, 0)]
        b = [(50, -50), (50, 0), (50, 50)]
        out = alignment.align({"lines": [way(1, TRAM, a), way(2, TRAM, b)]})[0]["lines"]
        self.assertTrue(np.allclose(np.asarray(out[0]["line"])[:, 1], 0, atol=1e-6))
        self.assertTrue(np.allclose(np.asarray(out[1]["line"])[:, 0], 50, atol=1e-6))

    def test_continuing_ways_share_a_tangent(self):
        a = [(0, 0), (40, 0)]
        b = [(40, 0), (80, 10)]  # the OSM split is at the corner
        out = alignment.align({"lines": [way(1, RAIL, a), way(2, RAIL, b)]})[0]["lines"]
        da = alignment.direction(np.asarray(out[0]["line"]), len(out[0]["line"]) - 1, -1, 2.0)
        db = alignment.direction(np.asarray(out[1]["line"]), 0, 1, 2.0)
        self.assertLess(math.degrees(math.acos(min(1.0, -float(da @ db)))), 1.5)

    def test_tight_corner_stays_in_its_corridor(self):
        osm = [(0, 0), (30, 0), (30, 30)]  # a 90° village corner on one way
        data, stats = alignment.align({"lines": [way(1, {"highway": "residential"}, osm)]})
        out = data["lines"][0]["line"]
        _, floor, tol = alignment.LIMITS["minor"]
        self.assertLess(off(out, osm), tol + 0.1)
        self.assertGreater(min_radius(out, "minor"), floor / 1.25)
        self.assertEqual(stats.get("align:tight:minor"), 1)

    def test_footway_follows_a_moved_vertex(self):
        road = [(0, 0), (40, 0), (80, 8)]
        foot = [(40, 0), (40, -20)]
        out = alignment.align({"lines": [way(1, {"highway": "tertiary"}, road), way(2, {"highway": "footway"}, foot)]})[0]["lines"]
        self.assertNotEqual(out[1]["line"][0], [40.0, 0.0])
        r = np.asarray(out[0]["line"])
        from shapely.geometry import LineString, Point

        self.assertLess(LineString(r).distance(Point(out[1]["line"][0])), 0.02)  # onto the fitted road
        self.assertEqual(out[1]["line"][1], [40.0, -20.0])

    def test_buildings_bound_the_corridor(self):
        from shapely.geometry import LineString, box

        osm = [(0, 0), (40, 0), (80, 20)]  # a 27° kink; the fit cuts it on the left (+y)
        tags = {"highway": "residential"}
        free = np.asarray(alignment.align({"lines": [way(1, tags, osm)]})[0]["lines"][0]["line"])
        house = box(30, 2.9, 39.5, 9)  # 0.5 m beyond the carriageway edge of the OSM line
        held = np.asarray(alignment.align({"lines": [way(1, tags, osm)]}, buildings=[house])[0]["lines"][0]["line"])
        half = alignment.half_width(tags, "minor")
        self.assertLess(LineString(free).distance(house), half + alignment.BUILDING_MARGIN_M - 0.3)
        self.assertGreater(LineString(held).distance(house), half + alignment.BUILDING_MARGIN_M - alignment.TOL_MIN_M - 0.05)
        self.assertGreater(min_radius(held, "minor"), alignment.LIMITS["minor"][1] / 1.25)

    def test_the_floor_widens_the_corridor(self):
        osm = [(0, 0), (30, 0), (51.2, 21.2)]  # 45° on a tram line: in 0.75 m only R ≈ 9 m
        data, stats = alignment.align({"lines": [way(1, TRAM, osm)]})
        out = data["lines"][0]["line"]
        _, floor, tol = alignment.LIMITS["tram"]
        self.assertGreater(min_radius(out), floor / 1.25)
        self.assertGreater(off(out, osm), tol)
        self.assertLess(off(out, osm), tol * alignment.FLOOR_TOL + 0.05)
        self.assertNotIn("align:belowFloor:tram", stats)

    def test_a_chain_runs_through_two_switches_without_corners(self):
        # Two switches 3 m apart with a 15 cm jog between them (as OSM draws a tram junction).
        main = [way(1, TRAM, [(0, 0), (50, 0)]), way(2, TRAM, [(50, 0), (53, 0.15)]), way(3, TRAM, [(53, 0.15), (100, 0.15)])]
        branches = [way(4, TRAM, [(50, 0), (80, -12)]), way(5, TRAM, [(53, 0.15), (83, 12)])]
        data, stats = alignment.align({"lines": main + branches})
        lines = [np.asarray(l["line"]) for l in data["lines"]]
        through = np.vstack([lines[0], lines[1][1:], lines[2][1:]])
        _, floor, _ = alignment.LIMITS["tram"]
        self.assertGreater(min_radius(through), floor / 1.25)
        self.assertGreaterEqual(stats.get("align:chains", 0), 1)
        # The switches stay where they are, and each turnout leaves on the fitted through track.
        np.testing.assert_allclose(lines[1][0], (50, 0), atol=1e-3)
        np.testing.assert_allclose(lines[1][-1], (53, 0.15), atol=1e-3)
        for branch, at in ((lines[3], (50, 0)), (lines[4], (53, 0.15))):
            k = int(np.argmin(np.hypot(*(through - at).T)))
            t = alignment._unit(through[min(k + 2, len(through) - 1)] - through[max(k - 2, 0)])
            d = alignment.direction(branch, 0, 1, reach=1.5)
            self.assertLess(math.degrees(math.acos(min(1.0, abs(float(t @ d))))), math.degrees(4.0 / floor * 1.25))

    def test_sharp_ends(self):
        # A siding drawn every 2 m, straight but for a turn of 6 degrees 2 m before its end.
        line = [(x, 0.0) for x in np.arange(0, 41, 2.0)]
        a = math.radians(6)
        line += [(40 + 2 * math.cos(a), 2 * math.sin(a))]
        _, floor, _ = alignment.LIMITS["rail-service"]
        self.assertEqual(alignment.sharp_ends(np.asarray(line), "rail-service", floor), (False, True))
        self.assertEqual(alignment.sharp_ends(np.asarray(line[:-1]), "rail-service", floor), (False, False))

    def test_an_end_tangent_the_corridor_cannot_take_is_released(self):
        # A siding leaves a switch 8 degrees off its own drawn direction between buildings that
        # leave it 0.3 m: holding the switch's tangent would bend it below the floor at once.
        q = np.column_stack([np.arange(0, 61, 2.0), np.zeros(31)])
        t0 = np.array([math.cos(math.radians(8)), math.sin(math.radians(8))])
        r_min, floor, tol = alignment.LIMITS["rail-service"]

        def room(pts, left):
            return np.full(len(pts), 0.3), np.full(len(pts), 0.3), None

        held, _ = alignment.fit_segment(q, t0, None, r_min, tol, room=room, r_floor=floor)
        self.assertTrue(alignment.sharp_ends(held, "rail-service", floor)[0])
        free, _ = alignment.fit_segment(q, None, None, r_min, tol, room=room, r_floor=floor)
        self.assertEqual(alignment.sharp_ends(free, "rail-service", floor), (False, False))

    def test_an_end_eased_but_still_below_the_floor_is_released(self):
        # A tram turning loop leaves a straight through track at a switch 12 degrees off its
        # tangent, turns 150 degrees at 11.5 m and joins another through track at a switch. Eased
        # by a joint's worth, the first end would still bend below the floor after its switch;
        # released, neither end does.
        a0, R = math.radians(-12), 11.5
        cx, cy = R * math.sin(a0), -R * math.cos(a0)  # the centre, right of the start heading
        loop = [(cx + R * math.cos(a0 + math.pi / 2 - t / R), cy + R * math.sin(a0 + math.pi / 2 - t / R)) for t in np.arange(0, 34.1, 1.0)]
        e, d = np.array(loop[-1]), np.array(loop[-1]) - np.array(loop[-2])
        d /= np.linalg.norm(d)
        c, s_ = math.cos(-a0), math.sin(-a0)
        dd = np.array([d[0] * c - d[1] * s_, d[0] * s_ + d[1] * c])
        lines = [way(1, TRAM, [(-40, 0), (-20, 0), (0, 0)]), way(2, TRAM, [(0, 0), (20, 0), (40, 0)]), way(3, TRAM, loop),
                 way(4, TRAM, [e - dd * 40, e - dd * 20, e]), way(5, TRAM, [e, e + dd * 20, e + dd * 40])]
        out = alignment.Aligner(lines).run()
        _, floor, _ = alignment.LIMITS["tram"]
        self.assertEqual(alignment.sharp_ends(np.asarray(out[2]["line"]), "tram", floor), (False, False))

    def test_two_pins_on_one_chord_make_no_zig_zag(self):
        # A tram through the nodes of its street: two nodes 0.5 m apart, mapped 4 cm across.
        q = np.array([(0, 0), (30, 0), (30.5, 0.04), (60, 0)], float)
        r_min, floor, tol = alignment.LIMITS["tram"]
        out, _ = alignment.fit_segment(q, None, None, r_min, tol, r_floor=floor, pins=[1, 2])
        self.assertGreater(min_radius(out, "tram"), floor / 1.25)
        self.assertLess(off(out, q), 0.1)

    def test_an_end_tangent_is_eased_at_most_the_joint_limit(self):
        t = np.array([1.0, 0.0])
        d = np.array([math.cos(0.5), math.sin(0.5)])
        e = alignment.rotate_towards(t, d, 0.05)
        self.assertAlmostEqual(math.atan2(e[1], e[0]), 0.05, places=9)
        self.assertAlmostEqual(float(np.linalg.norm(e)), 1.0, places=9)
        e = alignment.rotate_towards(t, np.array([math.cos(-0.01), math.sin(-0.01)]), 0.05)
        self.assertAlmostEqual(math.atan2(e[1], e[0]), -0.01, places=9)

    def test_radius_measure(self):
        t = np.arange(0, 1.0, 2.0 / 50)
        circle = np.column_stack([50 * np.cos(t), 50 * np.sin(t)])
        _, _, r = alignment.radii(circle)
        self.assertTrue(np.allclose(r, 50, rtol=0.02))
        kink = [(0, 0), (30, 0), (60, 30 * math.tan(math.radians(10)))]
        _, turn, r = alignment.radii(kink, 4.0)
        self.assertAlmostEqual(math.degrees(float(turn[0])), 10.0, places=6)
        self.assertAlmostEqual(float(r[0]), 2.0 / math.radians(10), places=3)


if __name__ == "__main__":
    unittest.main()
