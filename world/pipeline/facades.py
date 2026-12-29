"""Roads and buildings, the same way everywhere.

OpenStreetMap gives a road's centre line and its class; the drawn width is the class default
(ways.DEFAULT_WIDTH) unless tagged. In village cores and old towns the real gap between the
facades is often half of that, and lanes are often mapped off-centre, so the drawn road runs into
the houses. Two rules:

1. Passages: the part of a footpath inside a building (footprint shrunk by INSIDE_M, so a path
   along a wall stays) is under the building, like a tunnel: not drawn (ways.py).
2. Streets fit between facades: every 2 m two rays measure the free distance to the buildings on
   either side. Where the drawn width does not fit, the road is narrowed to the gap (never below
   MIN_WIDTH_M of its class, less a small margin) and moved towards its middle. The move fades out
   towards both ends of the piece so junctions and joints stay where they are.
"""

from __future__ import annotations

import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import Polygon

INSIDE_M = 0.3
#: A street keeps this clearance from a facade on each side (m).
MARGIN_M = 0.15
#: Narrowest a road of a class is drawn when fitted between buildings (m).
MIN_WIDTH_M = {
    "motorway": 7.0, "trunk": 6.0, "primary": 5.0, "secondary": 4.5, "tertiary": 4.0,
    "unclassified": 3.0, "residential": 3.0, "living_street": 2.5, "pedestrian": 2.0, "service": 2.5,
    "track": 2.5, "cycleway": 1.5, "footway": 1.0, "path": 0.8, "bridleway": 1.0, "steps": 1.0,
}
#: The fitted width of a piece: this percentile of the widths that fit along it.
PERCENTILE = 20
#: Minor streets whose part inside a building is a drive-in or an arcade (not drawn, like the
#: passages of paths). Main roads are not cut: a few metres of misalignment would gap them.
DRIVE_IN = {"service", "pedestrian", "living_street", "track"}
#: The move towards the middle fades in over this distance from each end of a piece (m).
TAPER_M = 6.0


class Facades:
    def __init__(self, buildings: list[Polygon]):
        self.polys = np.array([p for p in buildings if p.is_valid and not p.is_empty], dtype=object)
        self.tree = STRtree(self.polys) if len(self.polys) else None
        inner = [p.buffer(-INSIDE_M) for p in self.polys]
        self.inside = shapely.union_all([p for p in inner if not p.is_empty]) if inner else None

    def outside(self, line):
        """The parts of a line outside buildings (passages removed)."""
        if self.inside is None or self.inside.is_empty:
            return line
        return line.difference(self.inside)

    def fit(self, pts: np.ndarray, width: float, min_width: float) -> tuple[np.ndarray, float | None]:
        """Centre line moved clear of the facades (towards the middle of the gap) and the width
        that fits: None when the drawn width fits (the line unchanged, or only moved)."""
        if self.tree is None or len(pts) < 3:
            return pts, None
        d = np.gradient(pts, axis=0)
        d /= np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
        left = np.column_stack([-d[:, 1], d[:, 0]])
        reach = width / 2 + 2.0
        dl = self._free(pts, left, reach)
        dr = self._free(pts, -left, reach)
        tight = (dl + dr) < width + 2 * MARGIN_M
        # A facade nearer than half the width, on one side or both (a house on one side of a
        # village street and open ground on the other counts: the street moves off the house).
        tight |= np.minimum(dl, dr) < width / 2 + MARGIN_M
        if not tight.any():
            return pts, None
        gap = np.where(np.isfinite(dl + dr), dl + dr - 2 * MARGIN_M, np.inf)
        fits = np.clip(gap, min_width, width)
        new_w = float(np.percentile(fits[tight], PERCENTILE)) if tight.any() else width
        new_w = max(min_width, min(width, new_w))
        # Move towards the middle: as far as the side with the closer facade needs, but not past
        # the middle of the gap.
        half = new_w / 2 + MARGIN_M
        push = np.zeros(len(pts))
        near_l = dl < half
        near_r = dr < half
        both = near_l & near_r
        push[near_l & ~near_r] = -(half - dl[near_l & ~near_r])  # away from the left facade
        push[near_r & ~near_l] = half - dr[near_r & ~near_l]
        push[both] = (dl[both] - dr[both]) / 2
        push = np.clip(push, -half, half)
        if len(push) >= 5:
            push = np.convolve(np.concatenate([[push[0]] * 2, push, [push[-1]] * 2]), np.ones(5) / 5, "valid")
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        taper = np.clip(np.minimum(s, s[-1] - s) / TAPER_M, 0, 1)
        moved = pts + left * (push * taper)[:, None]
        # Only moved (a facade on one side, room on the other): the street keeps its own profile.
        return moved, (round(new_w, 1) if new_w < width - 0.05 else None)

    def facing(self, pts: np.ndarray, normal: np.ndarray, reach: float) -> tuple[np.ndarray, np.ndarray]:
        """Free distance from each point along its normal to the first building (inf if none) and
        that building's index in `polys` (-1 if none)."""
        dist = np.full(len(pts), np.inf)
        which = np.full(len(pts), -1)
        if self.tree is None:
            return dist, which
        rays = shapely.linestrings(np.stack([pts, pts + normal * reach], axis=1))
        ri, pi = self.tree.query(rays, predicate="intersects")
        if len(ri):
            hit = shapely.intersection(rays[ri], self.polys[pi])
            d = shapely.distance(shapely.points(pts[ri]), hit)
            for r, p, dd in zip(ri, pi, d):
                if dd < dist[r]:
                    dist[r], which[r] = dd, p
        return dist, which

    def _free(self, pts: np.ndarray, normal: np.ndarray, reach: float) -> np.ndarray:
        """Free distance from each point along its normal to the first building (inf if none)."""
        rays = shapely.linestrings(np.stack([pts, pts + normal * reach], axis=1))
        ri, pi = self.tree.query(rays, predicate="intersects")
        out = np.full(len(pts), np.inf)
        if len(ri):
            hit = shapely.intersection(rays[ri], self.polys[pi])
            dist = shapely.distance(shapely.points(pts[ri]), hit)
            np.minimum.at(out, ri, dist)
        return out
