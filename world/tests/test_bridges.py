"""Bridge decks: measured from the surface model, clearance over the ways below, approach ramps."""

from __future__ import annotations

import sys
import unittest
from collections import Counter
from pathlib import Path

import numpy as np
from shapely.geometry import box

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline import bridges  # noqa: E402
from pipeline.terrain import Grid  # noqa: E402
from pipeline.ways import kind_of  # noqa: E402

GROUND = 100.0
CLIP = box(0, 0, 200, 200)


def flat() -> Grid:
    return Grid(0.0, 200.0, 2.0, np.full((101, 101), GROUND, np.float32))


class Stub:
    """A surface model: `fn(e, n)` heights everywhere."""

    def __init__(self, fn):
        self.fn = fn

    def sampler(self, bounds):
        return self.fn


# A rail bridge west to east over a residential street running north to south.
RAIL = {"id": 1, "tags": {"railway": "narrow_gauge", "bridge": "yes", "layer": "1"}, "line": [[80.0, 100.0], [120.0, 100.0]]}
STREET = {"id": 2, "tags": {"highway": "residential"}, "line": [[100.0, 60.0], [100.0, 140.0]]}
APPROACH = {"id": 3, "tags": {"railway": "narrow_gauge"}, "line": [[20.0, 100.0], [80.0, 100.0]]}


def decks(surface) -> tuple[bridges.Decks, Counter]:
    stats = Counter()
    return bridges.Decks([RAIL, STREET, APPROACH], kind_of, flat(), CLIP, surface, stats), stats


def deck_at(d: bridges.Decks, x: float) -> float:
    return float(d.height(1, np.array([[x, 100.0]]))[0])


class Decks(unittest.TestCase):
    def test_measured_deck(self):
        # The surface model shows the deck 6 m up between the abutments (ground elsewhere).
        d, stats = decks(Stub(lambda e, n: np.where((np.abs(n - 100) < 3) & (e > 82) & (e < 118), GROUND + 6, GROUND)))
        self.assertEqual(stats["bridges:measured"], 1)
        self.assertAlmostEqual(deck_at(d, 100), GROUND + 6, delta=0.05)
        self.assertEqual(stats["bridges:raisedForClearance"], 0)

    def test_tree_crowns_fall_back_and_keep_clearance(self):
        rng = np.random.default_rng(1)
        d, stats = decks(Stub(lambda e, n: GROUND + rng.uniform(0, 15, len(e))))
        self.assertEqual(stats["bridges:straight"], 1)
        self.assertEqual(stats["bridges:raisedForClearance"], 1)
        # Over the street: at least the road clearance; away from it at most the rail grade.
        top = deck_at(d, 100)
        self.assertGreaterEqual(top, GROUND + bridges.CLEARANCE_M["road"] - 1e-6)
        self.assertLessEqual(top - deck_at(d, 90), 10 * bridges.GRADE["rail"] + 1e-6)

    def test_no_surface_model(self):
        d, stats = decks(None)
        self.assertEqual(stats["bridges:straight"], 1)
        self.assertGreaterEqual(deck_at(d, 100), GROUND + bridges.CLEARANCE_M["road"] - 1e-6)

    def test_approach_ramps_to_the_deck_end(self):
        d, _ = decks(None)
        pts = np.column_stack([np.linspace(20, 80, 31), np.full(31, 100.0)])
        h = d.ramp(pts, np.full(31, GROUND), bridges.GRADE["rail"])
        end = deck_at(d, 80)
        self.assertGreater(end, GROUND + 1)
        self.assertAlmostEqual(h[-1], end, places=6)
        self.assertLessEqual(np.max(np.abs(np.diff(h) / 2.0)), bridges.GRADE["rail"] + 1e-6)

    def test_shared_node_is_not_a_crossing(self):
        # The approach meets the bridge at its end: no clearance needed there.
        d, stats = decks(Stub(lambda e, n: np.where((np.abs(n - 100) < 3) & (e > 82) & (e < 118), GROUND + 6, GROUND)))
        self.assertEqual(len(d.profiles), 1)
        self.assertEqual(stats["bridges:raisedForClearance"], 0)


class Stacked(unittest.TestCase):
    def test_bridge_ways_continuing_each_other_are_measured(self):
        # A viaduct mapped as two ways meeting 10 m above the ground: the joint is no abutment.
        west = {"id": 11, "tags": {"highway": "secondary", "bridge": "yes"}, "line": [[30.0, 100.0], [100.0, 100.0]]}
        east = {"id": 12, "tags": {"highway": "secondary", "bridge": "yes"}, "line": [[100.0, 100.0], [170.0, 100.0]]}
        surface = Stub(lambda e, n: np.where(np.abs(n - 100) < 4, GROUND + np.clip(np.minimum(e - 30, 170 - e) / 4, 0, 10), GROUND))
        stats = Counter()
        d = bridges.Decks([west, east], kind_of, flat(), CLIP, surface, stats)
        self.assertEqual(stats["bridges:measured"], 2)
        self.assertAlmostEqual(float(d.height(11, np.array([[100.0, 100.0]]))[0]), GROUND + 10, delta=0.3)

    def test_a_deck_under_a_higher_one_is_not_read_from_it(self):
        # The rail bridge (layer 1, 6 m up) passes under a motorway bridge (layer 2, 15 m up): over
        # the motorway's width the surface model shows the motorway.
        motorway = {"id": 21, "tags": {"highway": "motorway", "bridge": "yes", "layer": "2"}, "line": [[100.0, 20.0], [100.0, 180.0]]}

        def surface(e, n):
            h = np.where((np.abs(n - 100) < 3) & (e > 82) & (e < 118), GROUND + 6, GROUND)
            return np.where((np.abs(e - 100) < 6) & (n > 30) & (n < 170), GROUND + 15, h)

        stats = Counter()
        d = bridges.Decks([RAIL, motorway], kind_of, flat(), CLIP, Stub(surface), stats)
        self.assertAlmostEqual(deck_at(d, 100), GROUND + 6, delta=0.3)
        self.assertGreater(float(d.height(21, np.array([[100.0, 100.0]]))[0]) - deck_at(d, 100), 8)


if __name__ == "__main__":
    unittest.main()


def street_bridge(outline: bool):
    """A town bridge mapped as a carriageway, a tram track and two pavements (west to east), and a
    footbridge crossing at right angles nearby; a separate bridge 15 m to the north."""
    road = {"id": 10, "tags": {"highway": "tertiary", "bridge": "yes", "layer": "1"}, "line": [[60.0, 100.0], [140.0, 100.0]]}
    tram = {"id": 11, "tags": {"railway": "tram", "bridge": "yes", "layer": "1"}, "line": [[60.0, 103.5], [140.0, 103.5]]}
    north = {"id": 12, "tags": {"highway": "footway", "footway": "sidewalk", "bridge": "yes", "layer": "1"}, "line": [[60.0, 107.0], [140.0, 107.0]]}
    south = {"id": 13, "tags": {"highway": "footway", "footway": "sidewalk", "bridge": "yes", "layer": "1"}, "line": [[57.0, 95.5], [143.0, 95.5]]}
    other = {"id": 14, "tags": {"highway": "residential", "bridge": "yes", "layer": "1"}, "line": [[60.0, 122.0], [140.0, 122.0]]}
    cross = {"id": 15, "tags": {"highway": "footway", "bridge": "yes", "layer": "1"}, "line": [[30.0, 60.0], [30.0, 140.0]]}
    lines = [road, tram, north, south, other, cross]
    outlines = [(99, box(58, 93, 142, 109), {"man_made": "bridge", "bridge:structure": "beam", "name": "Brücke"})] if outline else []
    # The surface model shows the ways at slightly different heights (measuring scatter).
    # A deck 6 m up in the middle, down to about 3 m at the abutments.
    surface = Stub(lambda e, n: np.where((n > 92) & (n < 125), GROUND + (6 + 0.6 * (n > 102)) * np.clip((44 - np.abs(e - 100)) / 8, 0, 1), GROUND))
    stats = Counter()
    return bridges.Decks(lines, kind_of, flat(), CLIP, surface, stats, outlines=outlines), stats


class OneBridge(unittest.TestCase):
    def test_ways_side_by_side_are_one_bridge(self):
        for outline in (False, True):
            d, _ = street_bridge(outline)
            groups = {tuple(sorted(g["members"])) for g in d.groups}
            self.assertIn((10, 11, 12, 13), groups, outline)
            self.assertIn((14,), groups)
            # The footbridge crosses nothing: kept and counted (docs/domains/infrastructure.md 2.6).
            self.assertIn((15,), groups)

    def test_structure_lies_under_every_way(self):
        d, _ = street_bridge(True)
        g = next(g for g in d.groups if len(g["members"]) == 4)
        axis = g["axis"]
        i = int(np.argmin(np.abs(axis[:, 0] - 100.0)))
        ways = [float(d.height(m, np.array([[100.0, y]]))[0]) for m, y in ((10, 100.0), (11, 103.5), (12, 107.0), (13, 95.5))]
        self.assertLessEqual(float(g["heights"][i]), min(ways) + 1e-6)
        self.assertGreater(float(g["heights"][i]), min(ways) - 0.2)
        # The ways keep their own decks (levelling them bent their profiles).
        self.assertGreater(max(ways) - min(ways), 0.3)

    def test_one_axis_with_both_extents(self):
        d, _ = street_bridge(True)
        g = next(g for g in d.groups if len(g["members"]) == 4)
        self.assertEqual(g["id"], 99)
        self.assertEqual(g["tags"]["highway"], "tertiary")  # the main way, not the tram or a pavement
        self.assertEqual(g["tags"]["bridge:structure"], "beam")
        # Axis on the carriageway (y = 100), extended over the south pavement (x 55 to 145).
        self.assertAlmostEqual(float(g["axis"][0][0]), 57.0, delta=0.6)
        self.assertAlmostEqual(float(g["axis"][-1][0]), 143.0, delta=0.6)
        # Deck from the south pavement's edge to the north pavement's edge (axis runs east: left = north).
        self.assertGreater(g["leftM"], 7.0)
        self.assertGreater(g["rightM"], 4.5)
        self.assertLess(g["leftM"] + g["rightM"], 18.0)

    def test_two_outlines_stay_two_bridges(self):
        a = {"id": 20, "tags": {"highway": "tertiary", "bridge": "yes"}, "line": [[60.0, 100.0], [140.0, 100.0]]}
        b = {"id": 21, "tags": {"railway": "rail", "bridge": "yes"}, "line": [[60.0, 105.0], [140.0, 105.0]]}
        outlines = [(1, box(58, 96, 142, 102.6), {}), (2, box(58, 102.8, 142, 108), {})]
        d = bridges.Decks([a, b], kind_of, flat(), CLIP, None, Counter(), outlines=outlines)
        self.assertEqual(len(d.groups), 2)


class Structure(unittest.TestCase):
    """docs/domains/infrastructure.md part 2: openings, supports, footbridges, footprint."""

    def test_no_pier_in_a_short_crossing(self):
        self.assertEqual(bridges.place_supports(30.0, [(12.0, 18.0, False)], 40.0), [0.0, 30.0])

    def test_piers_stay_out_of_openings(self):
        sup = bridges.place_supports(100.0, [(35.0, 45.0, False), (60.0, 64.0, False)], 40.0)
        self.assertEqual(sup[0], 0.0)
        self.assertEqual(sup[-1], 100.0)
        self.assertTrue(all(b - a <= 40.0 + 1e-6 for a, b in zip(sup, sup[1:])))
        for p in sup[1:-1]:
            self.assertFalse(35.0 - bridges.PIER_HALF_M < p < 45.0 + bridges.PIER_HALF_M)
            self.assertFalse(60.0 - bridges.PIER_HALF_M < p < 64.0 + bridges.PIER_HALF_M)

    def test_river_piers_in_wide_water_only(self):
        sup = bridges.place_supports(200.0, [(20.0, 180.0, True)], 40.0)
        self.assertTrue(any(20 < p < 180 for p in sup))
        self.assertTrue(all(b - a <= 40.0 + 1e-6 for a, b in zip(sup, sup[1:])))
        # A wide road or rail opening keeps one span (the type must carry it).
        sup = bridges.place_supports(80.0, [(10.0, 70.0, False)], 40.0)
        self.assertFalse(any(10 < p < 70 for p in sup))

    def test_rail_bridge_over_a_street(self):
        d, _ = decks(None)
        g = d.groups[0]
        self.assertEqual(len(g["openings"]), 1)
        a, b, depth, kind, water = g["openings"][0]
        self.assertEqual(kind, "road")
        self.assertLess(a, 20 - 2.4 - 1.0)
        self.assertGreater(b, 20 + 2.4 + 1.0)
        self.assertGreaterEqual(depth, -1e-6)  # the deck was raised: a slab fits
        for p in g["supports"][1:-1]:
            self.assertFalse(a < p < b)
        self.assertEqual(g["family"], "rail")
        inputs = bridges.piece_inputs(g, g["axis"])
        self.assertEqual(inputs["abutments"], [True, True])
        self.assertLessEqual(inputs["spanM"], bridges.SPAN_MAX_M["rail"])

    def test_a_street_square_between_stations_is_an_opening(self):
        # The street crosses square to the axis half way between two cross-sections.
        street = dict(STREET, line=[[100.5, 60.0], [100.5, 140.0]])
        d = bridges.Decks([RAIL, street, APPROACH], kind_of, flat(), CLIP, None, Counter())
        g = d.groups[0]
        self.assertEqual(len(g["openings"]), 1)
        a, b = g["openings"][0][:2]
        self.assertLess(a, 20.5 - 2.4)
        self.assertGreater(b, 20.5 + 2.4)
        for p in g["supports"][1:-1]:
            self.assertFalse(a < p < b)

    def test_no_abutment_in_an_opening_at_the_end(self):
        # A street passes under the east end of the deck: no abutment stands in it.
        street = dict(STREET, line=[[118.0, 60.0], [118.0, 140.0]])
        d = bridges.Decks([RAIL, street, APPROACH], kind_of, flat(), CLIP, None, Counter())
        g = d.groups[0]
        self.assertGreater(g["openings"][0][1], 40.0 - 0.5)
        self.assertEqual(bridges.piece_inputs(g, g["axis"])["abutments"], [True, False])

    def test_an_abutment_moves_out_past_a_path_below_the_deck_end(self):
        # A footway passes 1.5 m beyond the east end, well below the deck there (a bridge mapped
        # too short): the abutment moves out past it and the deck runs on to it.
        path = {"id": 4, "tags": {"highway": "footway"}, "line": [[121.5, 60.0], [121.5, 140.0]]}
        surface = Stub(lambda e, n: np.where((np.abs(n - 100) < 3) & (e > 79) & (e < 121), GROUND + 5.5, GROUND))
        stats = Counter()
        d = bridges.Decks([RAIL, STREET, APPROACH, path], kind_of, flat(), CLIP, surface, stats)
        g = d.groups[0]
        inputs = bridges.piece_inputs(g, g["axis"])
        self.assertEqual(inputs["abutments"], [True, True])
        self.assertIsNone(inputs["seatM"][0])
        out, depth = inputs["seatM"][1]
        # Clear of the footway (half width and margin) and no further than needed.
        self.assertGreaterEqual(out, 1.5 + 0.5 + bridges.PIER_WAY_MARGIN_M - bridges.SEAT_STEP_M)
        self.assertLessEqual(out, 1.5 + 2.5 + bridges.PIER_WAY_MARGIN_M + bridges.SEAT_STEP_M)
        self.assertGreater(depth, 2.0)
        self.assertEqual(stats["bridges:seatsMoved"], 1)

    def test_pier_legs_keep_off_the_ways_below(self):
        # Nothing under the deck: the full width.
        self.assertIsNone(bridges.pier_legs(5.0, 5.0, [(6.0, 9.0)]))
        # A way under the right half: the pier stands on the free left part.
        self.assertEqual(bridges.pier_legs(5.0, 5.0, [(-6.0, 0.5)]), [[0.5, 5.0]])
        # Ways under the whole deck: a portal frame, a leg beyond each side of them.
        legs = bridges.pier_legs(3.0, 3.0, [(-4.0, 4.0)])
        self.assertEqual(legs, [[-4.0 - bridges.PORTAL_LEG_M, -4.0], [4.0, 4.0 + bridges.PORTAL_LEG_M]])
        # A leg does not land on a neighbouring way: it moves beyond that one too.
        legs = bridges.pier_legs(3.0, 3.0, [(-4.0, 4.0), (4.3, 7.0)])
        self.assertEqual(legs[1], [7.0, 7.0 + bridges.PORTAL_LEG_M])

    def test_a_deck_along_a_street_has_no_pier_on_it(self):
        # A 90 m road viaduct straight above a street running the same way (5.5 m wide), the
        # street 2 m right of the axis: piers stand left of it, off its carriageway.
        deck = {"id": 51, "tags": {"highway": "secondary", "bridge": "yes", "layer": "1"}, "line": [[50.0, 100.0], [140.0, 100.0]]}
        street = {"id": 52, "tags": {"highway": "secondary"}, "line": [[30.0, 98.0], [160.0, 98.0]]}
        surface = Stub(lambda e, n: np.where((np.abs(np.asarray(n) - 100.0) < 6) & (np.asarray(e) > 50) & (np.asarray(e) < 140), GROUND + 9.0, GROUND))
        d = bridges.Decks([deck, street], kind_of, flat(), CLIP, surface, Counter())
        g = d.groups[0]
        inputs = bridges.piece_inputs(g, g["axis"])
        inner = inputs["supportsM"][1:-1]
        self.assertTrue(inner)
        self.assertEqual(len(inputs["pierLegsM"]), len(inner))
        half = kind_of(street["tags"])[1]
        for legs in inputs["pierLegsM"]:
            self.assertIsNotNone(legs)
            for a, b in legs:
                # Offsets to the left of the axis (north): the street's band is -2 ± half.
                self.assertTrue(a >= -2.0 + half + bridges.PIER_WAY_MARGIN_M - 1e-6 or b <= -2.0 - half - bridges.PIER_WAY_MARGIN_M + 1e-6)

    def test_footbridges_over_nothing_are_counted(self):
        over = {"id": 31, "tags": {"highway": "footway", "bridge": "yes"}, "line": [[90.0, 100.0], [110.0, 100.0]]}
        nothing = {"id": 32, "tags": {"highway": "footway", "bridge": "yes"}, "line": [[20.0, 30.0], [40.0, 30.0]]}
        street = {"id": 33, "tags": {"highway": "residential"}, "line": [[100.0, 60.0], [100.0, 140.0]]}
        stats = Counter()
        d = bridges.Decks([over, nothing, street], kind_of, flat(), CLIP, None, stats)
        self.assertEqual(sorted(g["members"] for g in d.groups), [[31], [32]])
        self.assertTrue(all(g["foot"] for g in d.groups))
        over_g = next(g for g in d.groups if g["members"] == [31])
        self.assertEqual(len(over_g["openings"]), 1)
        self.assertEqual(stats["bridges:footbridgeOverNothing"], 1)

    def test_axis_is_not_extended_over_a_pavement_fanning_out(self):
        road = {"id": 41, "tags": {"highway": "tertiary", "bridge": "yes"}, "line": [[60.0, 100.0], [140.0, 100.0]]}
        # The pavement runs beside the road, then turns away north-east 30 m past the bridge end.
        pave = {"id": 42, "tags": {"highway": "footway", "bridge": "yes"}, "line": [[60.0, 104.0], [140.0, 104.0], [165.0, 125.0]]}
        d = bridges.Decks([road, pave], kind_of, flat(), CLIP, None, Counter())
        g = next(g for g in d.groups if 41 in g["members"])
        self.assertLess(float(np.max(g["axis"][:, 0])), 146.0)


class Along(unittest.TestCase):
    def test_a_boardwalk_along_a_river_gets_piers(self):
        """An opening under the whole structure is one it runs along (2.2): piers stand in it,
        and it is no clear span."""
        walk = {"id": 51, "tags": {"highway": "footway", "bridge": "yes"}, "line": [[40.0, 100.0], [160.0, 100.0]]}
        river = box(20, 94, 180, 106)
        surface = Stub(lambda e, n: np.where((np.abs(n - 100) < 1.5) & (e > 40) & (e < 160), GROUND + 3, GROUND))
        stats = Counter()
        d = bridges.Decks([walk], kind_of, flat(), CLIP, surface, stats, water_areas=[river])
        g = d.groups[0]
        self.assertEqual(stats["bridges:along"], 1, (g["openings"], stats))
        self.assertGreater(len(g["supports"]), 2)
        self.assertEqual(bridges.piece_inputs(g, g["axis"])["clearSpanM"], 0.0)


class DrawnBelow(unittest.TestCase):
    """2.1: the clearance is kept over the way below as it is drawn, not over the terrain."""

    def deck(self, street_h: float) -> float:
        stats = Counter()
        d = bridges.Decks([RAIL, STREET, APPROACH], kind_of, flat(), CLIP, None, stats,
                          under_height=lambda wid, pts: np.full(len(pts), street_h) if wid == 2 else None)
        return deck_at(d, 100)

    def test_a_street_in_a_cutting_keeps_the_deck_low(self):
        # The terrain model bridges the underpass (it shows the embankment); the street is drawn
        # 3 m below it: the deck clears the street, not the terrain.
        self.assertAlmostEqual(self.deck(GROUND - 3), GROUND - 3 + bridges.CLEARANCE_M["road"] + bridges.CLEARANCE_SPARE_M, delta=0.05)

    def test_a_street_on_a_bank_lifts_the_deck(self):
        self.assertGreaterEqual(self.deck(GROUND + 2), GROUND + 2 + bridges.CLEARANCE_M["road"] - 1e-6)

    def test_crossings_drawn_higher_are_reported(self):
        d = bridges.Decks([RAIL, STREET, APPROACH], kind_of, flat(), CLIP, None, Counter(),
                          under_height=lambda wid, pts: None)
        self.assertEqual(d.short_of(lambda wid, pts: np.full(len(pts), GROUND)), 0)
        self.assertEqual(d.short_of(lambda wid, pts: np.full(len(pts), GROUND + 1)), 1)


class RaiseForOpenings(unittest.TestCase):
    """2.3: a deck too low for even the slab over an opening rises over it, at its grade; more
    than RAISE_MAX_M is recorded as data-limited."""

    @staticmethod
    def group():
        d = bridges.Decks([], kind_of, flat(), CLIP, None, Counter())
        axis = np.column_stack([np.linspace(0.0, 60.0, 31), np.full(31, 100.0)])
        g = {"axis": axis, "heights": np.full(31, GROUND + 3), "members": [], "classes": ["road"],
             "leftM": 3.0, "rightM": 3.0}
        return d, g

    def test_a_low_opening_raises_the_deck(self):
        d, g = self.group()
        stats = Counter()
        d._raise(g, [(25.0, 35.0, 0.1, "road", False)], None, stats)
        self.assertEqual(stats["bridges:raisedForOpenings"], 1)
        h = g["heights"] - (GROUND + 3)
        self.assertAlmostEqual(float(h[15]), bridges.SLAB_M - 0.1, places=6)  # over the opening
        self.assertLess(float(h[0]), float(h[15]))  # running out towards the ends
        self.assertNotIn("limited", g)

    def test_too_much_is_data_limited(self):
        d, g = self.group()
        stats = Counter()
        before = g["heights"].copy()
        d._raise(g, [(25.0, 35.0, -bridges.RAISE_MAX_M, "road", False)], None, stats)
        self.assertEqual(stats["bridges:dataLimited"], 1)
        np.testing.assert_allclose(g["heights"], before)
        self.assertEqual(g["limited"], {(25.0, 35.0)})

    def test_an_opening_it_runs_along_does_not_raise_it(self):
        d, g = self.group()
        stats = Counter()
        d._raise(g, [(0.0, 60.0, 0.0, "river", True)], None, stats)
        self.assertEqual(stats["bridges:raisedForOpenings"], 0)
