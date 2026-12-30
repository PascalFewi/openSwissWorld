"""Roads and buildings, the same way everywhere.

OpenStreetMap gives a road's centre line and its class; the drawn width is the class default
(ways.DEFAULT_WIDTH) unless tagged. In village cores and old towns the real gap between the
facades is often half of that, and lanes are often mapped off-centre, so the drawn road runs into
the houses. Two rules:

1. Passages: the part of a footpath inside a building (footprint shrunk by INSIDE_M, so a path
   along a wall stays) is under the building, like a tunnel: not drawn (ways.py).
2. Streets fit between facades: every 2 m two rays measure the free distance to the buildings on
   either side; a building nearer in any direction (a corner the street passes diagonally, a
   building between two rays) counts as a facade at that distance on its side. Where the drawn
   width does not fit, the road is narrowed to the gap (never below MIN_WIDTH_M of its class,
   less a small margin) and moved towards its middle; the move is smoothed, but a building only a
   station or two long still gets its full move. Where the gap varies, the width follows it
   point by point (`station_widths`, ways.py `inputs.widthsM`), right to the ends (a junction
   draws each arm at its end's width), and the move is what that width needs at each point. The
   move fades out towards both ends of the piece, so junctions and joints stay where they are and
   a short dead end is not bent at its tip (a free end at a building is cut instead, rule 3).
3. Drive-ins and passages: the part of a minor street (DRIVE_IN) inside a building is a drive-in,
   not drawn, however short; a residential street or a siding is cut only where it passes at
   least PASSAGE_MIN_M through a building (an arcade, a goods shed), not across a corner, or where
   it ends inside one. A free end stops where the street no longer fits (`clear_ends`; ways.py
   passes half the class's least width as the margin).
"""

from __future__ import annotations

import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import LineString, MultiLineString, Polygon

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
#: Minor streets (and sidings) that pass through a building: a part inside it at least this long is
#: a passage or a shed under its roof, not drawn; a shorter one is a corner the fit moves off.
PASSAGE = {"residential", "unclassified"}
PASSAGE_MIN_M = 3.0
#: Per-station widths (`station_widths`): stations either side in the narrowest-then-average
#: window, and the least variation along a piece that is drawn (m; less: one width).
WIDTH_WINDOW = 2
VARY_M = 0.2
#: A minor street that ends at a building (a drive-in, a door) stops this far in front of its wall (m).
END_CLEAR_M = 0.5
#: The move towards the middle fades in over this distance from each end of a piece (m).
TAPER_M = 6.0
#: A vertex this near a cut end goes (m): a stub of a few centimetres, rounded to the centimetre
#: when written, would turn the end by degrees.
STUB_M = 0.25


def tidy_ends(g):
    """The lines of a cut (the area edge, a building) without vertices within STUB_M of their ends."""
    parts = []
    for p in getattr(g, "geoms", [g]):
        if p.is_empty or p.geom_type != "LineString":
            continue
        c = np.asarray(p.coords)
        if len(c) > 2:
            a = np.hypot(*(c[1:-1, :2] - c[0, :2]).T) >= STUB_M
            b = np.hypot(*(c[1:-1, :2] - c[-1, :2]).T) >= STUB_M
            c = np.vstack([c[:1], c[1:-1][a & b], c[-1:]])
        parts.append(LineString(c))
    return parts[0] if len(parts) == 1 else MultiLineString(parts) if parts else g


def station_widths(fits: np.ndarray, piece_w: float, taper: np.ndarray) -> np.ndarray:
    """The width at each station of a street fitted between facades: the gap there (`fits`,
    already within the class minimum and width), the narrowest within WIDTH_WINDOW stations
    either side, then averaged over the same window, so it is never wider than the gap at any
    station the average covers; towards the ends (`taper` 0 at an end, 1 from TAPER_M in) it
    becomes the piece's width, which its junctions draw."""
    k = WIDTH_WINDOW
    w = np.asarray(fits, float)
    if len(w) > 2 * k:
        pad = np.concatenate([[w[0]] * k, w, [w[-1]] * k])
        w = np.min(np.lib.stride_tricks.sliding_window_view(pad, 2 * k + 1), axis=1)
        pad = np.concatenate([[w[0]] * k, w, [w[-1]] * k])
        w = np.convolve(pad, np.ones(2 * k + 1) / (2 * k + 1), "valid")
    return np.round(piece_w + (w - piece_w) * taper, 2)


class Facades:
    def __init__(self, buildings: list[Polygon]):
        self.polys = np.array([p for p in buildings if p.is_valid and not p.is_empty], dtype=object)
        self.tree = STRtree(self.polys) if len(self.polys) else None
        inner = [p.buffer(-INSIDE_M) for p in self.polys]
        self.inside = shapely.union_all([p for p in inner if not p.is_empty]) if inner else None

    def outside(self, line, min_inside: float = 0.0):
        """The parts of a line outside buildings (passages removed); with `min_inside`, only the
        parts inside that are at least that long are removed, and the parts at the line's ends
        (a street that ends inside a building, at its door: no corner to move off) whatever
        their length."""
        if self.inside is None or self.inside.is_empty:
            return line
        if min_inside <= 0:
            return tidy_ends(line.difference(self.inside))
        ends = [shapely.Point(line.coords[0]), shapely.Point(line.coords[-1])]
        cut = [g for g in getattr(line.intersection(self.inside), "geoms", [line.intersection(self.inside)])
               if not g.is_empty and (g.length >= min_inside or any(g.distance(e) < 1e-6 for e in ends))]
        if not cut:
            return line
        return tidy_ends(line.difference(shapely.union_all([g.buffer(0.01) for g in cut])))

    def clear_ends(self, g, joined=(), margin: float = END_CLEAR_M):
        """A line (or lines) without the parts at its ends that lie in a building or within
        `margin` of one: a road that ends at a building stops in front of its wall. Ends at the
        points `joined` (where other roads meet) stay."""
        if self.tree is None or g.is_empty:
            return g
        parts = [p for p in getattr(g, "geoms", [g]) if p.geom_type == "LineString" and not p.is_empty]
        out = []
        for p in parts:
            near = [self.polys[i] for i in self.tree.query(p.buffer(margin))]
            if not near:
                out.append(p)
                continue
            zone = shapely.union_all([q.buffer(margin) for q in near])
            free = [shapely.Point(c) for c in (p.coords[0], p.coords[-1])
                    if not any(abs(c[0] - j[0]) < 0.01 and abs(c[1] - j[1]) < 0.01 for j in joined)]
            inner = p.intersection(zone)
            drop = [q for q in getattr(inner, "geoms", [inner]) if not q.is_empty and q.length > 0 and any(q.distance(e) < 1e-6 for e in free)]
            if drop:
                p = p.difference(shapely.union_all([q.buffer(0.01) for q in drop]))
            out += [q for q in getattr(p, "geoms", [p]) if q.geom_type == "LineString" and q.length > 0]
        if not out:
            return LineString()
        return tidy_ends(out[0] if len(out) == 1 else MultiLineString(out))

    def fit(self, pts: np.ndarray, width: float, min_width: float, widths: bool = False):
        """Centre line moved clear of the facades (towards the middle of the gap) and the width
        that fits: None when the drawn width fits (the line unchanged, or only moved).

        With `widths`, also the width at each point (`station_widths`), None where it would not
        vary; the line then moves by what that width needs at each point, and the width follows
        the gap right to the ends (the junctions draw each arm at its end's width). The move fades
        out over TAPER_M towards both ends; there the street narrows by what it did not move."""
        if self.tree is None or len(pts) < 3:
            return (pts, None, None) if widths else (pts, None)
        d = np.gradient(pts, axis=0)
        d /= np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
        left = np.column_stack([-d[:, 1], d[:, 0]])
        reach = width / 2 + 2.0
        dl = self._free(pts, left, reach)
        dr = self._free(pts, -left, reach)
        # Any direction: the nearest building, on the side it lies.
        idx, dn = self.tree.query_nearest(shapely.points(pts), max_distance=reach, return_distance=True, all_matches=False)
        if len(dn):
            near = shapely.get_coordinates(shapely.shortest_line(shapely.points(pts[idx[0]]), self.polys[idx[1]]))[1::2]
            side = np.sum((near - pts[idx[0]]) * left[idx[0]], axis=1)
            ok = dn > 1e-6  # a point inside a building has no side
            li, ri = idx[0][ok & (side > 0)], idx[0][ok & (side <= 0)]
            dl[li] = np.minimum(dl[li], dn[ok & (side > 0)])
            dr[ri] = np.minimum(dr[ri], dn[ok & (side <= 0)])
        tight = (dl + dr) < width + 2 * MARGIN_M
        # A facade nearer than half the width, on one side or both (a house on one side of a
        # village street and open ground on the other counts: the street moves off the house).
        tight |= np.minimum(dl, dr) < width / 2 + MARGIN_M
        if not tight.any():
            return (pts, None, None) if widths else (pts, None)
        gap = np.where(np.isfinite(dl + dr), dl + dr - 2 * MARGIN_M, np.inf)
        fits = np.clip(gap, min_width, width)
        new_w = float(np.percentile(fits[tight], PERCENTILE)) if tight.any() else width
        new_w = max(min_width, min(width, new_w))
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        taper = np.clip(np.minimum(s, s[-1] - s) / TAPER_M, 0, 1)
        ws = station_widths(fits, new_w, np.ones(len(pts))) if widths else None
        # Move towards the middle: as far as the side with the closer facade needs, but not past
        # the middle of the gap.
        half = np.broadcast_to((ws if ws is not None else new_w) / 2 + MARGIN_M, (len(pts),)).copy()
        push = np.zeros(len(pts))
        near_l = dl < half
        near_r = dr < half
        both = near_l & near_r
        push[near_l & ~near_r] = -(half - dl)[near_l & ~near_r]  # away from the left facade
        push[near_r & ~near_l] = (half - dr)[near_r & ~near_l]
        push[both] = (dl[both] - dr[both]) / 2
        push = np.clip(push, -half, half)
        if len(push) >= 5:
            # Smoothed, but a short building (one or two stations) still gets its full push: each
            # side's push is first spread over the smoothing window (a running maximum).
            def spread(v):
                pad = np.concatenate([[v[0]] * 2, v, [v[-1]] * 2])
                return np.max(np.lib.stride_tricks.sliding_window_view(pad, 5), axis=1)

            push = spread(np.maximum(push, 0)) - spread(np.maximum(-push, 0))
            push = np.convolve(np.concatenate([[push[0]] * 2, push, [push[-1]] * 2]), np.ones(5) / 5, "valid")
        moved = pts + left * (push * taper)[:, None]
        if ws is not None:
            # Where the move fades out towards an end, the street narrows by what it did not move
            # (down to the class's least width), so the facade stays out of it there too.
            ws = np.round(np.maximum(np.minimum(ws, ws - 2 * np.abs(push) * (1 - taper)), min_width), 2)
        # Only moved (a facade on one side, room on the other): the street keeps its own profile.
        w_out = round(new_w, 1) if new_w < width - 0.05 else None
        if not widths:
            return moved, w_out
        if ws is not None and float(ws.max() - ws.min()) < VARY_M:
            ws = None
        return moved, (w_out if w_out is not None or ws is None else round(width, 1)), ws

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
