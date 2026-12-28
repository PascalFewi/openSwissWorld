"""Building footprints: the walls' outline, not the roof's overhang (buildings._footprint)."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline import buildings  # noqa: E402


def quad(a, b, c, d) -> list:
    return [[a, b, c], [a, c, d]]


def house(over: float, floor: bool, gap: float = 0.0) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """A 10 × 8 m box, walls from 3 m below ground to the eave at 6 m, and a flat roof sheet at
    6 m reaching `over` beyond the walls (as swisstopo's single-sheet roofs), with or without a
    floor."""
    w, d, lo, eave = 10.0, 8.0, -3.0, 6.0
    c = [(0, 0), (w, 0), (w, d), (0, d)]
    tris = []
    for k, ((x0, y0), (x1, y1)) in enumerate(zip(c, c[1:] + c[:1])):
        if k == 0 and gap:
            # A small piece of the first wall is missing (a gap in the published mesh).
            m0, m1 = w / 2 - gap / 2, w / 2 + gap / 2
            if m0 > x0:
                tris += quad((x0, y0, lo), (m0, y0, lo), (m0, y0, eave), (x0, y0, eave))
            if x1 > m1:
                tris += quad((m1, y0, lo), (x1, y1, lo), (x1, y1, eave), (m1, y0, eave))
            continue
        tris += quad((x0, y0, lo), (x1, y1, lo), (x1, y1, eave), (x0, y0, eave))
    r = [(-over, -over), (w + over, -over), (w + over, d + over), (-over, d + over)]
    tris += quad(*[(x, y, eave) for x, y in r])
    if floor:
        tris += quad(*[(x, y, lo) for x, y in reversed(c)])
    tri = np.asarray(tris, float)
    nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    nrm /= np.linalg.norm(nrm, axis=1)[:, None]
    # Wall normals point any way; only their vertical part matters here.
    return tri, nrm[:, 2] > 0.3, nrm[:, 2] < -0.3


class Footprint(unittest.TestCase):
    def test_overhanging_roof_sheet_gives_the_walls(self):
        tri, roof, under = house(1.5, floor=False)
        fp = buildings._footprint(tri, roof, under)
        self.assertAlmostEqual(fp.area, 80.0, delta=1.0)  # not the 13 × 11 m roof
        self.assertAlmostEqual(fp.bounds[0], 0.0, delta=0.05)
        self.assertAlmostEqual(fp.bounds[2], 10.0, delta=0.05)

    def test_floor_still_wins(self):
        tri, roof, under = house(1.5, floor=True)
        self.assertAlmostEqual(buildings._footprint(tri, roof, under).area, 80.0, delta=1.0)

    def test_faces_stored_twice(self):
        tri, roof, under = house(0.8, floor=False)
        twice = np.concatenate([tri, tri])
        fp = buildings._footprint(twice, np.concatenate([roof, roof]), np.concatenate([under, under]))
        self.assertAlmostEqual(fp.area, 80.0, delta=1.0)

    def test_small_gap_in_the_walls_is_closed(self):
        tri, roof, under = house(1.5, floor=False, gap=0.4)
        self.assertAlmostEqual(buildings._footprint(tri, roof, under).area, 80.0, delta=1.0)

    def test_party_wall_left_out(self):
        # A whole wall missing (shared with the neighbour): the chain's ends close it.
        tri, roof, under = house(1.5, floor=False, gap=10.0)
        self.assertAlmostEqual(buildings._footprint(tri, roof, under).area, 80.0, delta=1.0)


if __name__ == "__main__":
    unittest.main()
