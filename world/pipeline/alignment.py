"""Horizontal alignment of roads, railways and trams (docs/domains/infrastructure.md, part 1).

OpenStreetMap draws a way as a polyline: drawn as it is, every vertex is a kink (a train "jumps"
a 12° corner, a tram switch is an angle). Real lines are straights, transition curves and arcs
with a minimum radius per class. Every aligned way is refitted here, the same way everywhere:

1. Fixed nodes: way ends, and vertices where three or more arm ends of the family meet
   (junctions, switches, crossings) or where the other family crosses. They do not move.
2. Tangents: at a fixed node the two arms that continue each other best (turning less than
   THROUGH_DEG) are the through route; both take the bisector as tangent. On railways and tram
   lines every other arm is a turnout: it leaves on the through tangent nearest to it. Road side
   arms meet a junction at an angle (world/junctions.ts draws the kerb fillets).
3. Fit: between fixed nodes the line is resampled every STEP_M and fitted by least squares with a
   penalty on its second difference (curvature); the end tangents enter as ghost points. Where
   the curvature exceeds 1 / R_min the penalty is raised locally, where the line leaves the OSM
   line by more than the corridor `tol` it is pulled back. The result has continuous curvature
   that changes linearly between straights and arcs (the cubic parabola, i.e. a clothoid at
   small deflections).
4. Data wins over R_min (a real tight corner stays within its corridor: `tight`), and a corner
   below the class floor is counted (`belowFloor`); world/pipeline/audit.py checks both.
5. Buildings bound the corridor: on each side the line may move towards a building only as far
   as keeps its own half width plus BUILDING_MARGIN_M clear of the facade (never less than
   TOL_MIN_M). A street is never pushed into the houses to gain a radius.

Ways that are not aligned (footways) and end on a moved vertex move with it.
"""

from __future__ import annotations

import math
from collections import Counter, defaultdict

import numpy as np
import shapely
from scipy.linalg import solveh_banded

from .junctions import key

STEP_M = 2.0
#: Two arms continue each other (a through route) when they turn by less than this (degrees).
THROUGH_DEG = 60.0
#: A turnout leaves on the through tangent when within this angle of it (degrees).
TURNOUT_DEG = 60.0
#: Arm direction: measured over this many metres from the node.
ARM_M = 6.0
#: A piece between two fixed nodes shorter than this runs straight: both through tangents take
#: its chord when within SHORT_DEG of it (m, degrees).
SHORT_M = ARM_M
SHORT_DEG = 30.0
#: Pull-back rounds of the fit, and the factor on the data weight where the line leaves its
#: corridor in each; the data weight starts at W0 (relative to the curvature penalty: the line is
#: as stiff as can be) and stays below W_MAX.
ITERATIONS = 40
PULL = 4.0
W0 = 1e-5
W_MAX = 1e8
SCALED = True
#: Rule 4: where the fitted line stays below the class floor, its corridor widens in up to
#: FLOOR_ROUNDS steps, to at most FLOOR_TOL times `tol` (never towards a building).
FLOOR_ROUNDS = 3
FLOOR_TOL = 2.5

#: Class: (R_min design minimum, R_floor vehicle floor, corridor tolerance), metres.
LIMITS: dict[str, tuple[float, float, float]] = {
    "rail": (300.0, 150.0, 1.5),
    "rail-service": (150.0, 100.0, 1.0),
    "metre": (100.0, 40.0, 1.5),
    "rack": (80.0, 40.0, 1.0),
    "funicular": (100.0, 40.0, 0.5),
    "light-rail": (100.0, 40.0, 1.0),
    "tram": (25.0, 14.0, 0.75),
    "motorway": (400.0, 120.0, 1.5),
    "link": (50.0, 20.0, 1.5),
    "primary": (120.0, 10.0, 2.0),
    "secondary": (80.0, 10.0, 2.0),
    "tertiary": (50.0, 8.0, 2.0),
    "minor": (25.0, 6.0, 2.4),
    "lane": (15.0, 5.0, 1.7),
    "cycleway": (10.0, 3.0, 1.0),
}
RAIL_FAMILY = {"rail", "rail-service", "metre", "rack", "funicular", "light-rail", "tram"}
NARROW_REGIONS = {"grisons", "engadin", "val-muestair"}
#: Half the width a line keeps clear of buildings (m): the carriageway for roads, the kinematic
#: envelope of the vehicles for railways and trams.
RAIL_HALF_M = {"tram": 1.4}
RAIL_HALF_DEFAULT_M = 2.2
#: Room kept between that half width and a facade (m), and the least corridor (m).
BUILDING_MARGIN_M = 0.3
TOL_MIN_M = 0.25


def class_of(tags: dict, region: str | None = None) -> str | None:
    """Alignment class of a way (LIMITS), or None if it is not aligned (paths, areas, yards)."""
    hw, rw = tags.get("highway"), tags.get("railway")
    if rw:
        if rw == "tram":
            return "tram"
        if rw == "funicular":
            return "funicular"
        if rw not in ("rail", "narrow_gauge", "light_rail", "subway", "monorail") or tags.get("service") == "yard":
            return None
        if tags.get("rack") not in (None, "no"):
            return "rack"
        if rw in ("light_rail", "subway", "monorail"):
            return "light-rail"
        try:
            gauge = float(str(tags.get("gauge", "")).split(";")[0])
        except ValueError:
            gauge = None
        if rw == "narrow_gauge" or (gauge is not None and gauge < 1435) or (gauge is None and region in NARROW_REGIONS):
            return "metre"
        return "rail-service" if tags.get("service") else "rail"
    if not hw or tags.get("area") == "yes":
        return None
    if hw in ("motorway", "trunk"):
        return "motorway"
    if hw.endswith("_link"):
        return "link" if hw in ("motorway_link", "trunk_link", "primary_link") else "tertiary"
    if hw in ("primary", "secondary", "tertiary"):
        return hw
    if hw in ("unclassified", "residential", "road"):
        return "minor"
    if hw in ("living_street", "service", "track"):
        return "lane"
    if hw == "cycleway" or (hw == "path" and tags.get("bicycle") == "designated"):
        return "cycleway"
    return None  # pedestrian ways are painted on the ground, not drawn (rules/roads.yaml)


def half_width(tags: dict, cls: str) -> float:
    """Half the width the line of class `cls` keeps clear of buildings (m)."""
    if family(cls) == "rail":
        return RAIL_HALF_M.get(cls, RAIL_HALF_DEFAULT_M)
    from .ways import DEFAULT_WIDTH, num

    w = num(tags.get("width")) or DEFAULT_WIDTH.get(tags.get("highway"), 4.0)
    if (lanes := num(tags.get("lanes"))) and not num(tags.get("width")):
        w = max(w, lanes * 3.1)
    return w / 2


def family(cls: str) -> str:
    return "rail" if cls in RAIL_FAMILY else "road"


def _arc(line: np.ndarray) -> np.ndarray:
    return np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])


def _unit(v: np.ndarray) -> np.ndarray:
    n = float(np.hypot(*v))
    return v / n if n > 1e-9 else np.array([1.0, 0.0])


def direction(line: np.ndarray, i: int, sign: int, reach: float = ARM_M) -> np.ndarray | None:
    """Unit direction from vertex i along the line (sign +1 forwards, -1 backwards), to the point
    `reach` metres along it (or the line's end)."""
    s, j = 0.0, i
    while 0 <= j + sign < len(line):
        leg = line[j + sign] - line[j]
        ll = float(np.hypot(*leg))
        if s + ll >= reach and ll > 1e-9:
            p = line[j] + leg * ((reach - s) / ll)
            return _unit(p - line[i]) if float(np.hypot(*(p - line[i]))) > 1e-6 else None
        s += ll
        j += sign
    if j == i:
        return None
    v = line[j] - line[i]
    return _unit(v) if float(np.hypot(*v)) > 1e-6 else None


def _resample(line: np.ndarray, step: float) -> np.ndarray:
    s = _arc(line)
    n = max(1, int(math.ceil(s[-1] / step - 1e-9)))
    t = np.linspace(0.0, s[-1], n + 1)
    return np.column_stack([np.interp(t, s, line[:, 0]), np.interp(t, s, line[:, 1])])


def window_of(cls: str) -> float:
    """Length of the window a radius is measured over (m): 4 m, longer for the wide classes, so
    centimetre rounding of the drawn vertices does not read as a curve."""
    return max(4.0, LIMITS[cls][0] / 15.0)


def radii(line: np.ndarray, window: float = 4.0) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """At every inner vertex of a polyline: (vertex, signed turn of the line there, radius). The
    radius is measured between the chords to the points `window` / 2 back and ahead along the line
    (a circle of radius R turns them by window / 2R), so a kink of angle a at a vertex reads as a
    radius of window / 2a, and a smooth curve as its own radius wherever its vertices are."""
    p = np.asarray(line, float)[:, :2]
    d = np.diff(p, axis=0)
    keep = np.hypot(d[:, 0], d[:, 1]) > 1e-6
    p = np.vstack([p[:1], p[1:][keep]])
    if len(p) < 3:
        return p[:0], np.zeros(0), np.zeros(0)
    s = _arc(p)
    d = np.diff(p, axis=0)
    turn = (np.diff(np.arctan2(d[:, 1], d[:, 0])) + np.pi) % (2 * np.pi) - np.pi
    si = s[1:-1]
    back = np.column_stack([np.interp(si - window / 2, s, p[:, 0]), np.interp(si - window / 2, s, p[:, 1])])
    ahead = np.column_stack([np.interp(si + window / 2, s, p[:, 0]), np.interp(si + window / 2, s, p[:, 1])])
    u, v = p[1:-1] - back, ahead - p[1:-1]
    lu, lv = np.hypot(u[:, 0], u[:, 1]), np.hypot(v[:, 0], v[:, 1])
    cross = u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
    ang = np.abs(np.arctan2(cross, np.sum(u * v, axis=1)))
    return p[1:-1], turn, 0.5 * (lu + lv) / np.maximum(ang, 1e-9)


def _dilate(mask: np.ndarray, r: int) -> np.ndarray:
    return np.convolve(mask.astype(float), np.ones(2 * r + 1), "full")[r:r + len(mask)] > 0


def distance_to(p: np.ndarray, q: np.ndarray) -> np.ndarray:
    """Distance of every point of p to the polyline q."""
    a, b = q[:-1], q[1:]
    d = b - a
    l2 = np.maximum(np.sum(d * d, axis=1), 1e-12)
    out = np.full(len(p), np.inf)
    for lo in range(0, len(a), 256):
        aa, dd, ll = a[lo:lo + 256], d[lo:lo + 256], l2[lo:lo + 256]
        t = np.clip(((p[:, None, :] - aa[None]) * dd[None]).sum(-1) / ll[None], 0, 1)
        e = p[:, None, :] - (aa[None] + t[..., None] * dd[None])
        out = np.minimum(out, np.sqrt((e * e).sum(-1)).min(axis=1))
    return out


def _solve(w: np.ndarray, c: np.ndarray, target: np.ndarray, fixed: np.ndarray) -> np.ndarray:
    """argmin sum w |z - target|^2 + sum_j c_j |z_{j-1} - 2 z_j + z_{j+1}|^2 (j = 1 .. m-2), with
    the `fixed` variables exactly at their targets (they lie at both ends; the free ones are one
    contiguous run, so the reduced system stays pentadiagonal and positive definite)."""
    m = len(w)
    ab = np.zeros((3, m))  # upper banded form: ab[2 - k, j] = A[j - k, j]
    j = np.arange(1, m - 1)
    ab[2, j - 1] += c
    ab[2, j] += 4 * c
    ab[2, j + 1] += c
    ab[1, j] += -2 * c       # A[j-1, j]
    ab[1, j + 1] += -2 * c   # A[j, j+1]
    ab[0, j + 1] += c        # A[j-1, j+1]
    xp = np.where(fixed[:, None], target, 0.0)
    # A @ xp (the coupling of the free variables to the fixed ones), from the band.
    ax = ab[2][:, None] * xp
    ax[:-1] += ab[1, 1:, None] * xp[1:]
    ax[1:] += ab[1, 1:, None] * xp[:-1]
    ax[:-2] += ab[0, 2:, None] * xp[2:]
    ax[2:] += ab[0, 2:, None] * xp[:-2]
    idx = np.flatnonzero(~fixed)
    z = target.copy()
    if len(idx) == 0:
        return z
    f0, f1 = int(idx[0]), int(idx[-1]) + 1
    sub = ab[:, f0:f1].copy()
    sub[2] += w[f0:f1]
    rhs = w[f0:f1, None] * target[f0:f1] - ax[f0:f1]
    z[f0:f1] = solveh_banded(sub, rhs, check_finite=False)
    return z


def fit_segment(q: np.ndarray, t0: np.ndarray | None, t1: np.ndarray | None, r_min: float, tol: float,
                step: float = STEP_M, room=None, r_floor: float | None = None) -> tuple[np.ndarray, dict]:
    """The fitted polyline between the two fixed ends of `q` (n x 2, the OSM vertices).

    `t0`: unit tangent leaving the first point into the segment; `t1`: unit tangent leaving the
    last point back into the segment (None: free). `room(pts, left)`: how far each resampled
    point may move to its left and to its right (the buildings beside it) and a test of points
    that come too near a building in any direction, or None (only `tol`).
    `r_floor`: where the fit stays tighter than this, the corridor widens (rule 4).
    Returns the resampled, fitted points (both ends exactly as given) and {"minR": smallest
    radius, "maxOff": largest distance from the OSM line}."""
    q = np.asarray(q, float)
    length = float(_arc(q)[-1])
    pts = _resample(q, step)
    if len(pts) < 4 and (t0 is not None or t1 is not None) and length > 0.3:
        pts = _resample(q, length / 3)
    n = len(pts) - 1
    info = {"minR": math.inf, "maxOff": 0.0, "meanOff": 0.0}
    if n < 2:
        return pts, info
    h = length / n
    # Variables: ghost before, p_0 .. p_n, ghost after.
    m = n + 3
    g0 = pts[0] - h * (t0 if t0 is not None else _unit(pts[1] - pts[0]))
    g1 = pts[-1] - h * (t1 if t1 is not None else _unit(pts[-2] - pts[-1]))
    target = np.vstack([g0, pts, g1])
    w = np.ones(m)
    fixed = np.zeros(m, bool)
    fixed[[0, 1, m - 2, m - 1]] = True  # the ghosts and both ends
    # Hard tangents: the first step leaves the node along it (a turnout's blades, a through line).
    if t0 is not None:
        target[2], fixed[2] = pts[0] + h * t0, True
    if t1 is not None:
        target[m - 3], fixed[m - 3] = pts[-1] + h * t1, True
    active = np.ones(m - 2, bool)  # curvature rows centred on variables 1 .. m-2
    active[0] = t0 is not None
    active[-1] = t1 is not None
    free = ~fixed[1:-1]
    # Near an end with a tangent the corridor widens to what a curve of R_min leaving on that
    # tangent needs: the network's tangent is the truth there, the OSM vertices are approximate.
    s = np.linspace(0.0, length, n + 1)
    tols = np.full(n + 1, tol)
    for t, d, dist in ((t0, direction(q, 0, 1), s), (t1, direction(q, len(q) - 1, -1), length - s)):
        if t is None or d is None:
            continue
        delta = math.acos(max(-1.0, min(1.0, float(t @ d))))
        extra = min(max(r_min * delta * delta / 2 - tol, 0.0), tol)
        reach = max(2 * r_min * delta, 1e-6)
        tols = tols + extra * np.clip(1 - dist / reach, 0, 1)
    # Buildings: how far each point may move to either side (rule 5).
    d = np.gradient(pts, axis=0)
    left = np.column_stack([-d[:, 1], d[:, 0]]) / np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
    cap_l = cap_r = np.full(n + 1, np.inf)
    too_close = None
    if room is not None:
        cap_l, cap_r, too_close = room(pts, left)

    def outside(o: np.ndarray, slack: float = 0.0) -> np.ndarray:
        side = np.sum((o - pts) * left, axis=1)
        out = (distance_to(o, q) > tols + slack) | (side > cap_l + slack) | (-side > cap_r + slack)
        return out | too_close(o) if too_close is not None else out

    def curvature(z: np.ndarray) -> np.ndarray:
        """Curvature at p_0 .. p_n (0 where the row is not active: a free end)."""
        return np.where(active, np.linalg.norm(z[:-2] - 2 * z[1:-1] + z[2:], axis=1) / (h * h), 0.0)

    # A smoothing spline whose length scale is the chord of an R_min arc that stays within the
    # corridor (sqrt(8 R_min tol)): kinks go, arcs of the class stay where they are. Where it
    # still curves tighter than R_min it gets stiffer (down to W0: as stiff as can be); where it
    # leaves the corridor it is pulled back, and never stiffened there again.
    c = np.where(active, 1.0, 0.0)
    w0 = max(W0, (2 * math.pi * h / math.sqrt(8 * r_min * tol)) ** 4) if SCALED else W0
    w = np.full(m, w0)
    kmax = 1.0 / r_min
    pulled = np.zeros(n + 1, bool)
    reach = 3
    base = tols.copy()
    out = pts
    for _ in range(FLOOR_ROUNDS + 1):
        for _ in range(ITERATIONS):
            z = _solve(w, c, target, fixed)
            out = z[1:-1]
            far = free & outside(out)
            over = free & (curvature(z) > kmax * 1.02)
            if not far.any() and not over.any():
                break
            if far.any():
                near = _dilate(far, 1) & free
                pulled |= near
                w[1:-1][near] *= PULL
                np.minimum(w, W_MAX, out=w)
            # Stiffer around a curve too tight, over a reach that grows while the curve stays so.
            relax = np.zeros(n + 1, bool)
            while over.any() and not relax.any() and reach <= n:
                relax = _dilate(over, reach) & free & ~pulled & (w[1:-1] > W0)
                if not relax.any():
                    reach *= 2
            if relax.any():
                w[1:-1][relax] = np.maximum(w[1:-1][relax] / PULL, W0)
            elif not far.any():
                break
        k = curvature(np.vstack([target[:1], out, target[-1:]]))
        if r_floor is None or float(k.max()) <= 1.0 / r_floor:
            break
        # The floor wins over the data: widen the corridor around a curve below the floor (up to
        # FLOOR_TOL times `tol`, never towards a building) and let the line relax there.
        zone = _dilate(k > 1.0 / r_floor, max(2, int(r_floor / h)))
        wider = np.where(zone, np.minimum(tols * 1.6, base * FLOOR_TOL), tols)
        if np.allclose(wider, tols):
            break
        tols = wider
        w[1:-1][zone & free] = W0
        pulled &= ~zone
    k = curvature(np.vstack([target[:1], out, target[-1:]]))
    info["minR"] = float(1.0 / max(float(k.max()), 1e-9)) if active.any() else math.inf
    off = distance_to(out, q)
    info["maxOff"] = float(np.max(off))
    info["meanOff"] = float(np.mean(off))
    out = out.copy()
    out[0], out[-1] = q[0], q[-1]
    return out, info


class Aligner:
    """Fits every aligned way of an area (module docstring)."""

    def __init__(self, lines: list[dict], region: str | None = None, buildings: list = ()):
        """`buildings`: footprints (LV95 polygons) the lines keep clear of (rule 5)."""
        self.lines = lines
        self.stats: Counter = Counter()
        cls = {i: class_of(item["tags"], region) for i, item in enumerate(lines) if len(item["line"]) >= 2}
        self.classes = {i: c for i, c in cls.items() if c is not None}
        self.polys = np.array([p for p in buildings if p.is_valid and not p.is_empty], dtype=object)
        self.tree = shapely.STRtree(self.polys) if len(self.polys) else None

    def _free(self, pts: np.ndarray, normal: np.ndarray, reach: float) -> np.ndarray:
        """Free distance from each point along its normal to the first building (inf if none)."""
        out = np.full(len(pts), np.inf)
        if self.tree is None:
            return out
        rays = shapely.linestrings(np.stack([pts, pts + normal * reach], axis=1))
        ri, pi = self.tree.query(rays, predicate="intersects")
        if len(ri):
            hit = shapely.intersection(rays[ri], self.polys[pi])
            np.minimum.at(out, ri, shapely.distance(shapely.points(pts[ri]), hit))
        return out

    def room(self, half: float, tol: float):
        """Rule 5: how far each point may move to its left and right before the line's half width
        plus BUILDING_MARGIN_M reaches a facade (at least TOL_MIN_M; inf without a building)."""
        if self.tree is None:
            return None
        reach = half + BUILDING_MARGIN_M + 2 * tol

        def room(pts: np.ndarray, left: np.ndarray):
            caps = []
            for normal in (left, -left):
                free = self._free(pts, normal, reach)
                caps.append(np.where(np.isfinite(free), np.maximum(free - half - BUILDING_MARGIN_M, TOL_MIN_M), np.inf))
            # And in any direction (a corner approached on the diagonal): never nearer to a
            # building than the OSM line, or than the half width plus the margin.
            idx, d0 = self.tree.query_nearest(shapely.points(pts), max_distance=reach, return_distance=True, all_matches=False)
            near = np.full(len(pts), np.inf)
            near[idx[0]] = d0
            need = np.minimum(near, half + BUILDING_MARGIN_M) - 0.05
            check = np.flatnonzero(np.isfinite(near))
            walls = shapely.union_all(self.polys[np.unique(idx[1])]) if len(check) else None

            def too_close(o: np.ndarray) -> np.ndarray:
                out = np.zeros(len(o), bool)
                if len(check):
                    out[check] = shapely.distance(shapely.points(o[check]), walls) < need[check]
                return out

            return caps[0], caps[1], too_close

        return room

    def run(self) -> list[dict]:
        lines = self.lines
        arrays = {i: np.asarray(lines[i]["line"], float)[:, :2] for i in self.classes}
        degree: dict[str, Counter] = {"road": Counter(), "rail": Counter()}
        fams_at: dict[tuple[int, int], set[str]] = defaultdict(set)
        arms: dict[tuple[str, tuple[int, int]], list[tuple[int, int, int]]] = defaultdict(list)
        for i, cls in self.classes.items():
            fam = family(cls)
            a = arrays[i]
            last = len(a) - 1
            for j, p in enumerate(a):
                k = key(p)
                degree[fam][k] += 1 if j in (0, last) else 2
                fams_at[k].add(fam)
                if j > 0:
                    arms[(fam, k)].append((i, j, -1))
                if j < last:
                    arms[(fam, k)].append((i, j, 1))
        # Fixed nodes, and the through pairs at each: [tangent, arm a, arm b] (arm a leaves along
        # the tangent, arm b against it). Arms are (way, vertex, sign).
        fixed: dict[str, set] = {"road": set(), "rail": set()}
        pairs: list[list] = []
        pair_of: dict[tuple[int, int, int], tuple[int, int]] = {}  # arm -> (pair, +1 / -1)
        node_pairs: dict[tuple[str, tuple[int, int]], list[int]] = defaultdict(list)
        side_arms: list[tuple[tuple[int, int, int], np.ndarray, tuple[str, tuple[int, int]]]] = []
        for (fam, k), members in arms.items():
            is_end = any(j in (0, len(arrays[i]) - 1) for i, j, _ in members)
            if degree[fam][k] < 3 and len(fams_at[k]) < 2 and not is_end:
                continue  # an inner vertex: free
            fixed[fam].add(k)
            dirs = [(mm, d) for mm in members if (d := direction(arrays[mm[0]], mm[1], mm[2])) is not None]
            cand = sorted(
                (float(da @ db), a, b) for a, (_, da) in enumerate(dirs) for b, (_, db) in enumerate(dirs)
                if a < b and float(da @ db) < -math.cos(math.radians(THROUGH_DEG))
            )
            used: set[int] = set()
            for _, a, b in cand:
                if a in used or b in used:
                    continue
                used |= {a, b}
                pair_of[dirs[a][0]] = (len(pairs), 1)
                pair_of[dirs[b][0]] = (len(pairs), -1)
                node_pairs[(fam, k)].append(len(pairs))
                pairs.append([_unit(dirs[a][1] - dirs[b][1]), dirs[a][0], dirs[b][0]])
            if fam == "rail":
                side_arms += [(mm, d, (fam, k)) for idx, (mm, d) in enumerate(dirs) if idx not in used]
        # A short piece between two fixed nodes (a switch next to a crossing, a junction pair) has
        # no room to turn: both through tangents take its chord, the turn moves to the longer
        # pieces beyond.
        hints: dict[int, list[np.ndarray]] = defaultdict(list)
        for i, cls in self.classes.items():
            a = arrays[i]
            cuts = [j for j, p in enumerate(a) if j in (0, len(a) - 1) or key(p) in fixed[family(cls)]]
            for j0, j1 in zip(cuts[:-1], cuts[1:]):
                p0, p1 = pair_of.get((i, j0, 1)), pair_of.get((i, j1, -1))
                length = float(_arc(a[j0:j1 + 1])[-1])
                if p0 is None or p1 is None or not 0.05 < length < SHORT_M:
                    continue
                u = _unit(a[j1] - a[j0])
                for (pi, sign), want in ((p0, u), (p1, -u)):
                    if float(pairs[pi][0] * sign @ want) > math.cos(math.radians(SHORT_DEG)):
                        hints[pi].append(want * sign)
        for pi, hs in hints.items():
            pairs[pi][0] = _unit(np.sum(hs, axis=0))
            self.stats["align:shortPieces"] += 1
        tangent: dict[tuple[int, int, int], np.ndarray] = {arm: pairs[pi][0] * sign for arm, (pi, sign) in pair_of.items()}
        # Railways and tram lines: every other arm is a turnout, leaving on the nearest through tangent.
        for mm, d, node in side_arms:
            through = [pairs[pi][0] * s for pi in node_pairs.get(node, []) for s in (1, -1)]
            if not through:
                continue
            best = max(through, key=lambda t: float(t @ d))
            if float(best @ d) > math.cos(math.radians(TURNOUT_DEG)):
                tangent[mm] = best
                self.stats["align:turnouts"] += 1
        # Each way between its fixed vertices.
        moved: dict[tuple[int, int], list[float]] = {}
        out = list(lines)
        offsum: Counter = Counter()
        lensum: Counter = Counter()
        for i, cls in self.classes.items():
            r_min, r_floor, tol = LIMITS[cls]
            fam = family(cls)
            a = arrays[i]
            cuts = [j for j, p in enumerate(a) if j in (0, len(a) - 1) or key(p) in fixed[fam]]
            room = self.room(half_width(lines[i]["tags"], cls), tol)
            new: list[np.ndarray] = []
            for j0, j1 in zip(cuts[:-1], cuts[1:]):
                q = a[j0:j1 + 1]
                if _arc(q)[-1] < 0.05:
                    new.append(q)
                    continue
                pts, info = fit_segment(q, tangent.get((i, j0, 1)), tangent.get((i, j1, -1)), r_min, tol, room=room, r_floor=r_floor)
                self.stats["align:segments"] += 1
                if info["minR"] < r_min / 1.25:
                    self.stats[f"align:tight:{cls}"] += 1
                if info["minR"] < r_floor / 1.25:
                    self.stats[f"align:belowFloor:{cls}"] += 1
                self.stats["align:maxOffCm"] = max(self.stats["align:maxOffCm"], int(info["maxOff"] * 100))
                length = float(_arc(q)[-1])
                offsum[fam] += info["meanOff"] * length
                lensum[fam] += length
                # Where each inner OSM vertex went (for other ways that end on it): the nearest
                # point of the fitted line.
                if len(q) > 2 and len(pts) > 1:
                    fl = shapely.linestrings(pts)
                    near = shapely.line_interpolate_point(fl, shapely.line_locate_point(fl, shapely.points(q[1:-1])))
                    for v, p in zip(q[1:-1], shapely.get_coordinates(near)):
                        moved[key(v)] = np.round(p, 2).tolist()
                new.append(pts)
            line = np.vstack([new[0]] + [p[1:] for p in new[1:]]) if new else a
            out[i] = {**lines[i], "line": np.round(line, 3).tolist()}
            self.stats["align:ways"] += 1
        for fam in lensum:
            self.stats[f"align:meanOffCm:{fam}"] = int(round(100 * offsum[fam] / max(lensum[fam], 1e-9)))
        # Other ways (footways, yards) on a moved vertex move with it.
        if moved:
            for i, item in enumerate(lines):
                if i in self.classes or len(item["line"]) < 2:
                    continue
                if not (item["tags"].get("highway") or item["tags"].get("railway")):
                    continue
                if any(key(p) in moved for p in item["line"]):
                    out[i] = {**item, "line": [moved.get(key(p), list(p[:2])) for p in item["line"]]}
                    self.stats["align:followers"] += 1
        return out


def align(osm_data: dict, region: str | None = None, buildings: list = ()) -> tuple[dict, dict]:
    """osm_data with every aligned way refitted (module docstring), and the stats. `buildings`:
    footprints (LV95) the lines keep clear of."""
    a = Aligner(osm_data["lines"], region, buildings)
    lines = a.run()
    return {**osm_data, "lines": lines}, dict(a.stats)
