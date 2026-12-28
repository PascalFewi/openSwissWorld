"""Smooth height profiles for railways and roads (vertical curves), the same way everywhere.

Heights read from the terrain alone are noisy, and at bridges they dip into the underpass: a
train cannot run level, drop 2 m within 3 m and climb back. Real lines change grade along
vertical curves with a minimum radius: large for railways, smaller for minor roads. So every
railway and carriageway is fitted as a whole:

1. Chains: drawn ways of one family (railways; roads) are joined end to end where they
   continue. At a node the pair of ways that runs straightest continues, so a line is fitted
   across its OSM pieces, bridges and switches.
2. Targets every STEP_M: the terrain, or the bridge deck (bridges.py) with a far higher weight.
3. Fit: least squares to the targets with a penalty on the second derivative (a smoothing
   spline), stiffened until the curvature stays within 1 / CURVE_R_M of the way's class.
4. Order: railways first, then roads by class, longest first. A later chain keeps the heights
   an earlier one set at the vertices they share (switches, junctions, level crossings).

5. Tolerance: outside bridges the line leaves the terrain by at most TOLERANCE_M; larger
   differences are real changes of grade, which it follows.

The terrain is then carved or filled to the line (ways.py): cuttings and embankments.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from typing import Callable

import numpy as np
from scipy import sparse
from scipy.sparse.linalg import spsolve
import shapely
from shapely.geometry import LineString, Point

from . import bridges as bridges_
from .junctions import key
from .terrain import Grid

STEP_M = 2.0
#: Minimum vertical curve radius (m) per class; the fit keeps |z''| <= 1 / R.
CURVE_R_M = {
    "rail": 1500.0, "funicular": 300.0, "rack": 400.0,
    "motorway": 2000.0, "trunk": 1500.0, "primary": 600.0, "secondary": 400.0, "tertiary": 300.0,
    "unclassified": 150.0, "residential": 150.0, "living_street": 100.0, "pedestrian": 100.0,
    "service": 80.0, "track": 80.0, "road": 150.0,
}
#: The terrain is measured: a fitted line leaves it by at most this much (m) outside bridges.
#: Smaller bumps and dips are noise (or the dip at a bridge end) and are smoothed away; larger
#: ones are real changes of grade, which the line follows.
TOLERANCE_M = {"rail": 6.0, "funicular": 3.0, "rack": 3.0, "motorway": 1.5, "trunk": 1.5}
#: Before a tunnel portal the terrain is the hillside above the tunnel: not followed this far (m).
PORTAL_M = 40.0
#: Over a stream without a mapped bridge (a culvert) the line runs on its fill: the gully is not
#: followed this far (m) beyond the waterway's half width.
CULVERT_M = 8.0
TOLERANCE_DEFAULT_M = 1.0
#: Steepest grade a class can run at (rise per metre). Terrain under a line that would need more
#: (a hump 12 m high and 20 m wide, a gully, a 57 % slope under a main road) is not its ground: an
#: underpass through an embankment, a culvert fill, a gallery, or the mapped line a few metres off
#: on a steep slope. The line is not pulled to it.
MAX_GRADE = {
    "rail": 0.07, "rack": 0.25, "funicular": 1.0,
    "motorway": 0.06, "trunk": 0.08, "primary": 0.10, "secondary": 0.12, "tertiary": 0.15,
    "unclassified": 0.20, "residential": 0.20, "living_street": 0.20, "pedestrian": 0.20,
    "service": 0.25, "track": 0.25, "road": 0.20,
}
#: Steepest a class is ever built (rise per metre): where the terrain's own trend is steeper than
#: MAX_GRADE, the line may follow it up to this (rack railways to Pilatus' 48 %, village lanes);
#: beyond, the mapped line lies across a slope it does not climb, and spans it.
MAX_CLIMB = {
    "rail": 0.08, "rack": 0.50, "funicular": 1.0,
    "motorway": 0.08, "trunk": 0.10, "primary": 0.14, "secondary": 0.16, "tertiary": 0.20,
    "unclassified": 0.25, "residential": 0.25, "living_street": 0.25, "pedestrian": 0.25,
    "service": 0.30, "track": 0.30, "road": 0.25,
}
#: Window of the terrain trend (metres) and the slack over it: ground steeper than the class's
#: MAX_GRADE over this whole length is the line's real climb, not a hump.
TREND_M = 60.0
TREND_SLACK = 1.15
#: A steep run may be a structure the terrain model leaves out: the surface model is followed from
#: where it leaves the terrain (more than AGREE_M) to where it meets it again, within this reach.
STRUCTURE_REACH_M = 300.0
AGREE_M = 1.0
#: Order of fitting: lower first.
RANK = {"rail": 0, "rack": 0, "funicular": 0, "motorway": 1, "trunk": 1, "primary": 2, "secondary": 3,
        "tertiary": 4, "unclassified": 5, "residential": 5, "road": 5, "living_street": 6, "pedestrian": 6,
        "service": 7, "track": 7}
DECK_WEIGHT = 1e3
PIN_WEIGHT = 1e6
#: Ways meeting at a node continue each other when they turn by less than this (degrees).
STRAIGHT_DEG = 60.0


def _densify(line: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Samples about every STEP_M (the vertices' own distances kept), their distances, and the
    sample index of every vertex."""
    seg = np.linalg.norm(np.diff(line, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    n = max(1, int(np.ceil(s[-1] / STEP_M)))
    t = np.linspace(0, s[-1], n + 1)
    pts = np.column_stack([np.interp(t, s, line[:, 0]), np.interp(t, s, line[:, 1])])
    vidx = np.clip(np.round(s / max(s[-1], 1e-9) * n).astype(int), 0, n)
    return pts, t, vidx


def reachable(target: np.ndarray, ds: float, grade) -> tuple[np.ndarray, np.ndarray]:
    """The highest profile under `target` and the lowest one over it that never exceed `grade`
    (a number, or one per sample; two passes each). Where the target leaves this band, a line at
    that grade cannot follow it."""
    step = np.broadcast_to(np.asarray(grade, float) * ds, target.shape)
    lo, hi = target.astype(float).copy(), target.astype(float).copy()
    for idx in (range(1, len(lo)), range(len(lo) - 2, -1, -1)):
        d = -1 if idx.step == 1 else 1
        for i in idx:
            lo[i] = min(lo[i], lo[i + d] + step[i])
            hi[i] = max(hi[i], hi[i + d] - step[i])
    return lo, hi


def trend_grade(target: np.ndarray, ds: float, window_m: float = TREND_M) -> np.ndarray:
    """The terrain's own grade over `window_m` around every sample: what the valley side really
    climbs, which a hump or a gully a few tens of metres wide barely changes."""
    n = len(target)
    half = max(1, int(round(window_m / 2 / ds)))
    if n < 3:
        return np.zeros(n)
    # Least-squares slope over [a, b] from running sums.
    i = np.arange(n)
    a, b = np.clip(i - half, 0, n - 1), np.clip(i + half, 0, n - 1) + 1
    x = i * ds
    z = target.astype(float)
    cs = lambda v: np.concatenate([[0.0], np.cumsum(v)])
    sx, sz, sxx, sxz = cs(x), cs(z), cs(x * x), cs(x * z)
    m = (b - a).astype(float)
    win = lambda c: c[b] - c[a]
    var = win(sxx) - win(sx) ** 2 / m
    cov = win(sxz) - win(sx) * win(sz) / m
    return np.abs(cov / np.maximum(var, 1e-9))


def allowed_grade(cls: str, target: np.ndarray, ds: float) -> np.ndarray:
    """Per sample: the class's MAX_GRADE, or the terrain's trend where the slope really is steeper
    (a rack railway up a 48 % mountainside, a lane up a steep village). The class limit only
    rejects ground that is steep over a short stretch; MAX_CLIMB caps it."""
    base = MAX_GRADE.get(cls, 0.2)
    return np.clip(TREND_SLACK * trend_grade(target, ds), base, max(base, MAX_CLIMB.get(cls, 0.25)))


def fit(target: np.ndarray, weight: np.ndarray, ds: float, kmax: float, tol: float = np.inf,
        free: np.ndarray | None = None) -> tuple[np.ndarray, float]:
    """Smoothing-spline fit: as close to `target` as `weight` asks, stiffened until the curvature
    is at most `kmax`; then, with that stiffness, pulled back wherever it is more than `tol` off
    the ordinary targets (not decks, not pins, not `free`: the ramps up to a deck). Returns the
    heights and the largest curvature left."""
    n = len(target)
    if n < 3:
        return target.copy(), 0.0
    D = sparse.diags([np.ones(n - 2), -2 * np.ones(n - 2), np.ones(n - 2)], [0, 1, 2], shape=(n - 2, n)) / (ds * ds)
    DtD = (D.T @ D).tocsc()

    def solve(w: np.ndarray, lam: float) -> np.ndarray:
        return spsolve((sparse.diags(w) + lam * DtD).tocsc(), w * target)

    lam, z = 1e2, target.copy()
    for _ in range(16):
        z = solve(weight, lam)
        if float(np.max(np.abs(D @ z))) <= kmax * 1.05:
            break
        lam *= 5
    w = weight.copy()
    ordinary = (weight < DECK_WEIGHT) & (~free if free is not None else True)
    for _ in range(8):
        off = ordinary & (np.abs(z - target) > tol)
        if not off.any():
            break
        w[off] *= 10
        z = solve(w, lam)
    return z, float(np.max(np.abs(D @ z)))


class Profiles:
    """Fitted heights of every drawn railway and carriageway piece."""

    def __init__(self, pieces: list[tuple[int, str, np.ndarray, bool]], dtm: Grid,
                 deck: Callable[[int, np.ndarray], np.ndarray | None], stats: Counter,
                 portals: set[tuple[int, int]] = frozenset(), water: list[tuple[np.ndarray, float]] = (),
                 surface=None):
        """`pieces`: (way id, class, clipped line (LV95, n×2), on a bridge); `portals`: node keys
        where a way enters a tunnel; `water`: waterway lines (LV95) with their half widths;
        `surface`: the surface model (bridges.Surface) for structures the terrain leaves out."""
        self.portals = portals
        self.surface = surface
        # Arms at every vertex (an end counts one, an inner vertex two): junctions have three or more.
        self.arms: Counter = Counter()
        for _, _, line, _ in pieces:
            ks = [key(v) for v in line]
            for k in ks[1:-1]:
                self.arms[k] += 2
            self.arms[ks[0]] += 1
            self.arms[ks[-1]] += 1
        self.water = [(LineString(l), half) for l, half in water if len(l) > 1]
        self.water_tree = shapely.STRtree([w for w, _ in self.water]) if self.water else None
        self.by_id: dict[int, list[tuple[LineString, np.ndarray, np.ndarray]]] = defaultdict(list)
        self.fixed: dict[tuple[int, int], float] = {}
        ends: dict[tuple[int, int], list[tuple[int, int]]] = defaultdict(list)
        for i, (_, cls, line, _) in enumerate(pieces):
            fam = "rail" if cls in ("rail", "funicular", "rack") else "road"
            for e in (0, -1):
                ends[(key(line[e]), fam)].append((i, e))
        link: dict[tuple[int, int], tuple[int, int]] = {}
        for (node, _), members in ends.items():
            cand = []
            for a in range(len(members)):
                for b in range(a + 1, len(members)):
                    (i, ei), (j, ej) = members[a], members[b]
                    if i == j:
                        continue
                    da, db = _away(pieces[i][2], ei), _away(pieces[j][2], ej)
                    dot = float(da @ db)
                    if dot < -np.cos(np.radians(STRAIGHT_DEG)):
                        cand.append((dot, members[a], members[b]))
            for _, a, b in sorted(cand):
                if a not in link and b not in link:
                    link[a], link[b] = b, a
        # Chains: from a free end along the links (closed loops from any piece left).
        seen: set[int] = set()
        chains: list[list[tuple[int, bool]]] = []
        starts = [(i, e) for i in range(len(pieces)) for e in (0, -1) if (i, e) not in link]
        for i, e in starts + [(i, 0) for i in range(len(pieces))]:
            if i in seen:
                continue
            chain, cur, end = [], i, e
            while cur not in seen:
                seen.add(cur)
                chain.append((cur, end == -1))  # reversed when entered at its last point
                nxt = link.get((cur, -1 if end == 0 else 0))
                if nxt is None:
                    break
                cur, end = nxt
            chains.append(chain)

        def order(chain):
            cls = pieces[chain[0][0]][1]
            return RANK.get(cls, 8), -sum(LineString(pieces[i][2]).length for i, _ in chain)

        for chain in sorted(chains, key=order):
            self._fit_chain(chain, pieces, dtm, deck, stats)

    def _fit_chain(self, chain, pieces, dtm: Grid, deck, stats: Counter) -> None:
        cls = min((pieces[i][1] for i, _ in chain), key=lambda c: CURVE_R_M.get(c, 300.0))
        kmax = 1.0 / max(CURVE_R_M.get(cls, 300.0), 1.0)
        parts, target, weight, xy, junction = [], [], [], [], []
        offset = 0
        for i, rev in chain:
            wid, _, line, bridge = pieces[i]
            line = line[::-1] if rev else line
            pts, t, vidx = _densify(line)
            first = 0 if offset == 0 else 1  # the joint sample is shared with the previous piece
            h = dtm.sample(pts[:, 0], pts[:, 1])
            w = np.ones(len(pts))
            if bridge:
                d = deck(wid, pts)
                if d is not None:
                    h, w = d, np.full(len(pts), DECK_WEIGHT)
            if not bridge and self.water_tree is not None:
                # Culverts: where the line crosses a waterway it is not tied to the gully.
                ls = LineString(pts)
                for j in self.water_tree.query(ls):
                    wl, half = self.water[int(j)]
                    x = ls.intersection(wl)
                    for q in getattr(x, "geoms", [x]):
                        if not q.is_empty and q.geom_type == "Point":
                            w = np.where(np.abs(t - ls.project(q)) <= half + CULVERT_M, 0.05, w)
            for v, vi in zip(line, vidx):
                k = key(v)
                if self.arms[k] >= 3 and not bridge:
                    junction.append(offset - first + vi)
                if k in self.fixed:
                    h = h.copy()
                    h[vi], w[vi] = self.fixed[k], PIN_WEIGHT
            parts.append((wid, line, pts, t, vidx, offset - first))
            target.extend(h[first:])
            weight.extend(w[first:])
            xy.extend(pts[first:])
            offset += len(pts) - first
        target, weight = np.asarray(target, float), np.asarray(weight, float)
        # Ramps: next to a deck that stands above the terrain the line climbs on an embankment,
        # over the length two vertical curves need for that height.
        free = weight < 0.1  # culverts
        on_deck = np.flatnonzero(weight >= DECK_WEIGHT)
        if len(on_deck):
            dh = max(abs(float(target[on_deck[0]] - target[max(on_deck[0] - 1, 0)])),
                     abs(float(target[on_deck[-1]] - target[min(on_deck[-1] + 1, len(target) - 1)])), 0.5)
            reach = int(np.ceil(np.sqrt(4 * CURVE_R_M.get(cls, 300.0) * dh) / STEP_M))
            idx = np.arange(len(target))
            for a, b in _runs(on_deck):
                free |= (idx >= a - reach) & (idx <= b + reach)
        # Tunnel portals at the chain's ends: the hillside above is not the line's ground.
        first_i, first_rev = chain[0]
        last_i, last_rev = chain[-1]
        start = pieces[first_i][2][-1 if first_rev else 0]
        end = pieces[last_i][2][0 if last_rev else -1]
        portal_n = int(PORTAL_M / STEP_M)
        if key(start) in self.portals:
            free[:portal_n] = True
            weight[:portal_n] = np.minimum(weight[:portal_n], 0.05)
        if key(end) in self.portals:
            free[-portal_n:] = True
            weight[-portal_n:] = np.minimum(weight[-portal_n:], 0.05)
        # Terrain the class cannot climb (MAX_GRADE) is not its ground: neither followed nor pulled to.
        tol = TOLERANCE_M.get(cls, TOLERANCE_DEFAULT_M)
        lo, hi = reachable(target, STEP_M, allowed_grade(cls, target, STEP_M))
        steep = (weight < DECK_WEIGHT) & ((target - lo > tol) | (hi - target > tol))
        if steep.any():
            # Its flanks too (a few metres either side).
            steep = np.convolve(steep.astype(float), np.ones(7), "full")[3:3 + len(steep)] > 0
            steep &= weight < DECK_WEIGHT
            # Junctions stay on the ground: every road meeting there reaches it at grade, so the
            # terrain at a junction is the line's ground even inside a stretch it cannot climb.
            if junction:
                at = np.clip(np.asarray(junction), 0, len(steep) - 1)
                stats["profiles:junctionsKept"] += int(steep[at].sum())
                steep[at] = False
            if self.surface is not None:
                target, steep = self._on_structure(np.asarray(xy), target, steep, cls, stats)
            stats["profiles:steepTerrainM"] += int(steep.sum()) * int(STEP_M)
            # The line spans it: straight between the ground on either side.
            keep = np.flatnonzero(~steep)
            if len(keep) >= 2:
                target = target.copy()
                target[steep] = np.interp(np.flatnonzero(steep), keep, target[keep])
            weight = np.where(steep, np.minimum(weight, 0.1), weight)
            free |= steep
        z, curv = fit(target, weight, STEP_M, kmax, tol, free)
        if key(start) == key(end) and len(z) > 2:
            # A ring (a roundabout, a loop) ends where it starts: the difference is spread
            # around it, so it closes without a step.
            z = z - (z[-1] - z[0]) * np.linspace(0.0, 1.0, len(z))
            stats["profiles:rings"] += 1
        stats["profiles:chains"] += 1
        if curv > kmax * 1.05:
            stats["profiles:overCurve"] += 1
        ordinary = weight < DECK_WEIGHT
        if ordinary.any():
            stats["profiles:maxShiftM"] = max(stats["profiles:maxShiftM"], round(float(np.max(np.abs(z - target)[ordinary])), 1))
        # Stored in chain direction (lookups project onto the line, either way round).
        for wid, line, pts, t, vidx, start in parts:
            zz = z[start:start + len(pts)]
            self.by_id[wid].append((LineString(pts), t, zz))
            for v, vi in zip(line, vidx):
                self.fixed.setdefault(key(v), float(zz[vi]))

    def _on_structure(self, xy: np.ndarray, target: np.ndarray, steep: np.ndarray, cls: str,
                      stats: Counter) -> tuple[np.ndarray, np.ndarray]:
        """Steep runs that are a structure the terrain model leaves out (a ramp on a viaduct or a
        retaining wall, not tagged as a bridge): from where the surface model leaves the terrain
        to where it meets it again, the line takes the surface model if that is a smooth deck the
        class can climb. Tree crowns (noisy), a surface that never meets the terrain within
        STRUCTURE_REACH_M, or one as steep as the terrain keep the run steep (spanned)."""
        n = len(target)
        reach = int(STRUCTURE_REACH_M / STEP_M)
        runs = [(a, b, max(0, a - reach), min(n - 1, b + reach)) for a, b in _runs(np.flatnonzero(steep))]
        bounds = [(xy[a0:b0 + 1, 0].min() - 3, xy[a0:b0 + 1, 1].min() - 3, xy[a0:b0 + 1, 0].max() + 3, xy[a0:b0 + 1, 1].max() + 3)
                  for _, _, a0, b0 in runs]
        sample = self.surface.sampler(bounds)
        if sample is None:
            return target, steep
        target, steep = target.copy(), steep.copy()
        top = MAX_CLIMB.get(cls, 0.25) * 1.1
        for a, b, a0, b0 in runs:
            dsm = sample(xy[a0:b0 + 1, 0], xy[a0:b0 + 1, 1])
            if (dsm <= 0).mean() > 0.2:
                continue
            apart = np.abs(dsm - target[a0:b0 + 1]) > AGREE_M
            i, j = a - a0, b - a0
            while i > 0 and apart[i]:
                i -= 1
            while j < len(dsm) - 1 and apart[j]:
                j += 1
            if (apart[i] and a0 > 0) or (apart[j] and b0 < n - 1):
                continue  # never meets the terrain again nearby: not a structure
            raw = dsm[i:j + 1]
            if len(raw) < 5:
                continue
            deck = bridges_._running_median(raw, bridges_.WINDOW)
            if np.median(np.abs(raw - deck)) > bridges_.NOISE_M:
                continue
            deck = np.convolve(np.concatenate([[deck[0]] * 2, deck, [deck[-1]] * 2]), np.ones(5) / 5, "valid")
            ground = target[a0 + i:a0 + j + 1]
            if np.mean(deck < ground - 0.5) > 0.2:
                continue  # below the terrain: not a deck
            w = min(10, len(deck) - 1)
            if np.max(np.abs(deck[w:] - deck[:-w])) / (w * STEP_M) > top:
                continue  # as steep as the terrain: no structure there
            target[a0 + i:a0 + j + 1] = np.maximum(deck, ground)
            steep[a0 + i:a0 + j + 1] = False
            stats["profiles:onStructureM"] += int((j - i + 1) * STEP_M)
        return target, steep

    def height(self, way_id: int, pts: np.ndarray) -> np.ndarray | None:
        """Fitted heights at points of (a piece of) a way, None if it was not fitted."""
        got = self.by_id.get(way_id)
        if not got:
            return None
        mid = Point(pts[len(pts) // 2])
        ls, t, z = min(got, key=lambda g: g[0].distance(mid))
        return np.interp(shapely.line_locate_point(ls, shapely.points(pts)), t, z)


def _runs(idx: np.ndarray) -> list[tuple[int, int]]:
    """Consecutive runs (first, last) in sorted indices."""
    cut = np.flatnonzero(np.diff(idx) > 1)
    return [(int(idx[a]), int(idx[b])) for a, b in zip(np.concatenate([[0], cut + 1]), np.concatenate([cut, [len(idx) - 1]]))]


def _away(line: np.ndarray, end: int) -> np.ndarray:
    """Unit direction from an end of a line into it (a few metres in)."""
    q = line if end == 0 else line[::-1]
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
    m = min(max(int(np.searchsorted(s, min(6.0, s[-1] / 2))), 1), len(q) - 1)
    d = q[m] - q[0]
    return d / max(float(np.hypot(*d)), 1e-9)
