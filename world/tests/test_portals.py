"""Tunnel portals: mouths, the carve stop, the portal layout and the ground around the wing walls."""

from __future__ import annotations

import math
import sys
import unittest
from collections import Counter
from pathlib import Path

import numpy as np
from shapely.geometry import box

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline import portals  # noqa: E402
from pipeline.terrain import Grid  # noqa: E402

# A hillside rising to the north from n = 60; a metre-gauge line comes from the south and enters a
# tunnel at (100, 100).
APPROACH = {"id": 1, "tags": {"railway": "narrow_gauge"}, "line": [[100.0, 20.0], [100.0, 100.0]]}
TUNNEL = {"id": 2, "tags": {"railway": "narrow_gauge", "tunnel": "yes"}, "line": [[100.0, 100.0], [100.0, 180.0]]}
# Another road east of the line, not connected to it.
ROAD = {"id": 3, "tags": {"highway": "secondary"}, "line": [[118.0, 20.0], [118.0, 90.0]]}
OSM = {"lines": [APPROACH, TUNNEL, ROAD]}
FORMATION = 100.0


def hill() -> np.ndarray:
    n = 200.0 - np.arange(101) * 2.0
    return np.repeat((FORMATION + np.maximum(0.0, n - 60.0) * 0.5)[:, None], 101, axis=1).astype(np.float32)


def at(g: Grid, e: float, n: float) -> float:
    return float(g.h[int(round((g.n1 - n) / g.step)), int(round((e - g.e0) / g.step))])


class AreaStub:
    origin = (0.0, 0.0)
    region = "grisons"
    canton = "GR"


def way_feature(item: dict, domain: str) -> dict:
    # Local frame: x east, y up, z south, at the origin; the line at the formation.
    return {"domain": domain, "at": [0.0, 0.0, 0.0], "line": [[p[0], FORMATION, -p[1]] for p in item["line"]], "inputs": {"osm": item["tags"]}}


def carved() -> tuple[Grid, np.ndarray]:
    original = hill()
    h = original.copy()
    ee, nn = np.meshgrid(np.arange(101) * 2.0, 200.0 - np.arange(101) * 2.0)
    # The approach's carve up to 2.5 m behind the mouth: flat to 4.5 m, then part way down to 10 m;
    # and the road's.
    near = nn <= 102.5
    h[near & (np.abs(ee - 100) <= 10.0)] -= 5.0
    h[near & (np.abs(ee - 100) <= 4.5)] = FORMATION
    h = np.maximum(h, FORMATION)
    h[(np.abs(ee - 118) <= 7.0) & (nn <= 90)] = FORMATION
    return Grid(0.0, 200.0, 2.0, h), original


class Mouths(unittest.TestCase):
    def test_mouth_where_a_tunnel_meets_an_open_way(self):
        ms = portals.mouth_points(OSM)
        self.assertEqual(len(ms), 1)
        p, d, tags, wid, end = ms[0]
        self.assertEqual((wid, end), (2, 0))
        np.testing.assert_allclose(p, [100, 100])
        np.testing.assert_allclose(d, [0, 1], atol=1e-9)

    def test_no_mouth_without_an_open_way_or_for_galleries(self):
        self.assertEqual(portals.mouth_points({"lines": [TUNNEL]}), [])
        gallery = dict(TUNNEL, tags={"railway": "narrow_gauge", "tunnel": "avalanche_protector"})
        self.assertEqual(portals.mouth_points({"lines": [APPROACH, gallery]}), [])
        path = {"id": 4, "tags": {"highway": "footway", "tunnel": "yes"}, "line": [[100.0, 100.0], [100.0, 180.0]]}
        self.assertEqual(portals.mouth_points({"lines": [{"id": 5, "tags": {"highway": "footway"}, "line": [[100.0, 20.0], [100.0, 100.0]]}, path]}), [])

    def test_carve_stops_at_the_mouth_end_only(self):
        ms = portals.mouth_points(OSM)
        self.assertEqual(portals.carve_stops(ms, np.array(APPROACH["line"])), (None, portals.PORTAL_CARVE_M))
        self.assertEqual(portals.carve_stops(ms, np.array(ROAD["line"])), (None, None))

    def test_two_bores_side_by_side_are_one_portal(self):
        a = (np.array([0.0, 0.0]), np.array([0.0, 1.0]), {}, 1, 0)
        b = (np.array([5.0, 0.0]), np.array([0.0, 1.0]), {}, 2, 0)
        c = (np.array([3.0, 0.0]), np.array([0.0, -1.0]), {}, 3, 0)
        self.assertEqual([len(g) for g in portals.group([a, b, c])], [2, 1])

    def test_openings(self):
        self.assertEqual(portals.opening_of({"railway": "rail"}), portals.OPENING["rail"])
        self.assertEqual(portals.opening_of({"railway": "rail", "gauge": "1000"}), portals.OPENING["metre"])
        self.assertEqual(portals.opening_of({"railway": "tram"}), portals.OPENING["tram"])
        w, h = portals.opening_of({"highway": "secondary", "width": "6"})
        self.assertEqual((w, h), (8.0, portals.OPENING["road"][1]))

    def test_approach_follows_simple_continuations(self):
        a = (np.array([[0.0, 0.0], [0.0, -10.0]]), None, "rail")
        b = (np.array([[0.0, -10.0], [0.0, -20.0]]), None, "rail")
        c = (np.array([[0.0, -20.0], [0.0, -30.0]]), None, "rail")
        d = (np.array([[0.0, -20.0], [5.0, -30.0]]), None, "rail")
        self.assertEqual(portals._approach([a, b], [np.array([0.0, 0.0])]), {0, 1})
        # A fork at the far end: neither branch is the approach.
        self.assertEqual(portals._approach([a, b, c, d], [np.array([0.0, 0.0])]), {0, 1})


class CarveStop(unittest.TestCase):
    def test_the_approach_carve_ends_behind_the_mouth(self):
        from pipeline.ways import Carver

        def carve(stop):
            g = Grid(0.0, 200.0, 2.0, hill())
            c = Carver(g)
            pts = np.array(APPROACH["line"])
            c.road(pts, np.full(len(pts), FORMATION), 2.2, stop=stop)
            c.apply()
            return g

        free = carve((None, None))
        cut = carve(portals.carve_stops(portals.mouth_points(OSM), np.array(APPROACH["line"])))
        # Without a stop the round cap carves into the hill beyond the mouth; with it, nothing
        # beyond the plane PORTAL_CARVE_M behind the mouth (plus the fade) is touched.
        self.assertLess(at(free, 100, 104), at(Grid(0, 200, 2, hill()), 100, 104) - 1)
        self.assertAlmostEqual(at(cut, 100, 100), FORMATION, delta=0.1)
        far = 100 + portals.PORTAL_CARVE_M + 2.5 + 2.0
        self.assertAlmostEqual(at(cut, 100, far), at(Grid(0, 200, 2, hill()), 100, far), places=3)


class Layout(unittest.TestCase):
    def setUp(self):
        self.dtm, self.original = carved()
        feats = [way_feature(APPROACH, "rail"), way_feature(ROAD, "roads")]
        self.feats, self.unplaced, self.stats = portals.extract(AreaStub(), OSM, self.dtm, 0.0, feats, box(0, 0, 200, 200), self.original)

    def test_one_portal_at_the_mouth_facing_into_the_tunnel(self):
        self.assertEqual(self.unplaced, [])
        self.assertEqual(len(self.feats), 1)
        f = self.feats[0]
        self.assertEqual(f["domain"], "portals")
        np.testing.assert_allclose(f["at"], [100, FORMATION, -100], atol=0.01)
        self.assertAlmostEqual(f["yaw"], math.pi / 2, places=3)
        i = f["inputs"]
        self.assertEqual((i["openingM"], i["clearM"]), portals.OPENING["metre"])
        # One straight coping, COVER_MAX_M over the crown (the hill behind is far higher).
        self.assertEqual(set(i["faceTopM"]), {portals.OPENING["metre"][1] + portals.COVER_MAX_M})
        self.assertAlmostEqual(i["wingOffsetM"], 2.2 + portals.WING_OFFSET_M)
        self.assertEqual(i["wingThickM"], portals.WING_THICK_M)

    def test_wings_slope_from_the_coping_down_to_the_ground(self):
        i = self.feats[0]["inputs"]
        left, right = i["wingTopM"]
        self.assertEqual(len(left), round(portals.WING_MAX_M / portals.WING_STEP_M) + 1)
        # The east wing ends before the road beside the cut.
        self.assertLess(len(right), len(left))
        self.assertEqual(left[0], i["faceTopM"][-1])
        self.assertEqual(left[-1], portals.WING_MIN_M)
        steps = np.diff(left)
        self.assertTrue(np.all(steps < 0) and np.ptp(steps) < 0.02, "one straight slope")

    def test_ground_lowered_in_front_of_the_wings_and_held_behind(self):
        # The hillside in front of the west wing (inside the cut) is down at the formation ...
        self.assertAlmostEqual(at(self.dtm, 95, 92), FORMATION, places=3)
        self.assertGreater(self.stats["portals:cellsLowered"], 0)
        # ... behind it the hill stands above the way, but no higher than the wall's top rising at
        # CUT_SLOPE from the wall's foot.
        i = self.feats[0]["inputs"]
        # A cell behind the west wing: its station along the wall and its distance out from it.
        flare = math.radians(portals.WING_FLARE_DEG)
        q = np.array([86.0, 96.0]) - np.array([100.0 - i["wingOffsetM"], 100.0])
        a = float(q @ [-math.sin(flare), -math.cos(flare)])
        o = float(q @ [-math.cos(flare), math.sin(flare)])
        tops = i["wingTopM"][0]
        top = np.interp(a, np.arange(len(tops)) * portals.WING_STEP_M, tops)
        behind = at(self.dtm, 86, 96)
        self.assertGreater(behind, FORMATION + 3)
        self.assertLessEqual(behind, FORMATION + top + portals.CUT_SLOPE * (o - i["wingFootM"]) + 1e-3)
        self.assertGreater(self.stats["portals:cellsRetained"], 0)
        # The ground beside the other road keeps that road's carve.
        self.assertAlmostEqual(at(self.dtm, 112, 80), FORMATION, places=3)

    def test_the_hillside_meets_the_coping(self):
        # Above the headwall the ground is cut to the coping, then rises at CUT_SLOPE into the hill.
        coping = self.feats[0]["inputs"]["faceTopM"][0]
        self.assertLessEqual(at(self.dtm, 100, 104), FORMATION + coping + portals.CUT_SLOPE * 0.5 + 1e-3)
        self.assertAlmostEqual(at(self.dtm, 100, 110), FORMATION + coping + portals.CUT_SLOPE * (10 - portals.PORTAL_CARVE_M - 1), places=2)
        # Far up the slope, untouched.
        self.assertAlmostEqual(at(self.dtm, 100, 130), at(Grid(0, 200, 2, self.original), 100, 130), places=3)
        self.assertGreater(self.stats["portals:cellsCut"], 0)

    def test_a_low_hill_is_filled_over_the_bore(self):
        # A hillside only 3 m above the way behind the mouth: in the lined bore the ground goes
        # under the floor, beside it it is brought up to the coping (it cannot show inside the
        # opening; the generator's cap covers the bore).
        low = np.minimum(hill(), FORMATION + 3.0)
        dtm = Grid(0.0, 200.0, 2.0, low.copy())
        feats, _, _ = portals.extract(AreaStub(), OSM, dtm, 0.0, [way_feature(APPROACH, "rail"), way_feature(ROAD, "roads")], box(0, 0, 200, 200), low)
        coping = feats[0]["inputs"]["faceTopM"][len(feats[0]["inputs"]["faceTopM"]) // 2]
        self.assertEqual(coping, portals.OPENING["metre"][1] + portals.COVER_MIN_M)
        self.assertAlmostEqual(at(dtm, 100, 106), FORMATION - 0.3, places=2)
        half_face = len(feats[0]["inputs"]["faceTopM"]) // 2 * portals.FACE_STEP_M
        self.assertAlmostEqual(at(dtm, 106, 106), FORMATION + coping - portals.CUT_SLOPE * (6 - half_face), places=2)
        # Beyond the bore it falls away again to the hillside.
        self.assertAlmostEqual(at(dtm, 100, 130), FORMATION + 3.0, places=3)

    def test_no_ground_stands_up_in_front_of_the_opening(self):
        # A ridge left between the tracks right in front of the mouth (as between the tracks of a
        # several-track mouth): lowered to the way near the face, then rising at CUT_SLOPE.
        dtm, original = carved()
        ee, nn = np.meshgrid(np.arange(101) * 2.0, 200.0 - np.arange(101) * 2.0)
        ridge = (np.abs(ee - 100) <= 1.0) & (nn >= 70) & (nn <= 100)
        dtm.h[ridge] = FORMATION + 8.0
        feats, _, _ = portals.extract(AreaStub(), OSM, dtm, 0.0, [way_feature(APPROACH, "rail"), way_feature(ROAD, "roads")], box(0, 0, 200, 200), original)
        self.assertEqual(len(feats), 1)
        self.assertAlmostEqual(at(dtm, 100, 98), FORMATION, places=2)
        self.assertAlmostEqual(at(dtm, 100, 96), FORMATION + portals.CUT_SLOPE * (4 - portals.APRON_M), places=2)
        self.assertAlmostEqual(at(dtm, 100, 72), FORMATION + 8.0, places=2)

    def test_the_apron_reaches_between_the_tracks_of_the_mouth(self):
        # A second track runs into the opening beside the approach (not one of its continuations):
        # the ridge between them still goes, in front of the face and in the bore.
        dtm, original = carved()
        ee, nn = np.meshgrid(np.arange(101) * 2.0, 200.0 - np.arange(101) * 2.0)
        dtm.h[(np.abs(ee - 100) <= 1.0) & (nn >= 70) & (nn <= 104)] = FORMATION + 8.0
        side = {"id": 6, "tags": {"railway": "narrow_gauge"}, "line": [[102.0, 20.0], [102.0, 99.0]]}
        osm = {"lines": [APPROACH, TUNNEL, ROAD, side]}
        feats, _, _ = portals.extract(AreaStub(), osm, dtm, 0.0, [way_feature(APPROACH, "rail"), way_feature(ROAD, "roads"), way_feature(side, "rail")], box(0, 0, 200, 200), original)
        self.assertEqual(len(feats), 1)
        self.assertAlmostEqual(at(dtm, 100, 98), FORMATION, places=2)
        # And in the bore, under the floor.
        self.assertAlmostEqual(at(dtm, 100, 104), FORMATION - 0.3, places=2)


class OtherWays(unittest.TestCase):
    def test_no_wall_in_another_way(self):
        # A street right beside the cut on the east: the east wing ends before it, the face leaves
        # a gap over it, and the west side is unchanged.
        near = {"id": 5, "tags": {"highway": "residential"}, "line": [[106.0, 20.0], [106.0, 99.0]]}
        dtm, original = carved()
        feats = [way_feature(APPROACH, "rail"), way_feature(near, "roads")]
        got, _, _ = portals.extract(AreaStub(), {"lines": [APPROACH, TUNNEL, near]}, dtm, 0.0, feats, box(0, 0, 200, 200), original)
        i = got[0]["inputs"]
        left, right = i["wingTopM"]
        self.assertGreater(len(left), 10)
        self.assertLess(len(right), 2)
        tops = i["faceTopM"]
        # Offsets run from right to left: the east end first.
        self.assertEqual(tops[0], -1.0)
        self.assertGreater(tops[-1], 0)
        self.assertTrue(all(t > 0 for t in tops[len(tops) // 2 - 2:len(tops) // 2 + 3]), "over the opening")


if __name__ == "__main__":
    unittest.main()
