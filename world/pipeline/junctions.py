"""Road graph: where carriageways meet (docs/EXPLORER.md, "Junctions").

OpenStreetMap draws every way on its own; ways that meet share a node (here: the same LV95
coordinate to the centimetre, osm.py rounds them). This module finds the nodes where three or
more carriageway ends meet (a node inside a way counts twice), splits the ways there into edges,
gives every edge end at such a node the node's height (so the arms of a junction meet without a
step), and writes one `junctions` feature per node with its arms. The junction's geometry (how far
each arm is trimmed, the corner fillets, the patch) depends on the road profiles, which the rules
choose: world/junctions.ts computes it when the placements are made.

Paths and footways are not arms (they are dropped where they lie on a road), nor are tram and
rail lines: street trams run through a junction on its surface. Their heights follow the road
they lie on (`on_road`). Tunnels are not part of the graph.
"""

from __future__ import annotations

import math
from collections import Counter, defaultdict

import numpy as np
import shapely
from shapely.geometry import LineString, Point

#: Road classes by priority (higher wins at a junction; give-way lines on the lower arms).
RANK = {
    "motorway": 9, "trunk": 8, "motorway_link": 7, "trunk_link": 7, "primary": 7, "primary_link": 6,
    "secondary": 6, "secondary_link": 5, "tertiary": 5, "tertiary_link": 4, "unclassified": 3,
    "residential": 3, "road": 3, "living_street": 2, "pedestrian": 2, "service": 1, "track": 0,
}
#: A joint of only two ways becomes a junction when it bends by more than this (degrees), or the class changes.
BEND_DEG = 25.0
#: Height pinning: the edge's own profile blends into the node height over this length (m).
BLEND_M = 10.0
#: Ground carving under a junction: arm heights sampled every CARVE_STEP_M up to CARVE_M from the node.
CARVE_M = 18.0
CARVE_STEP_M = 2.0


def key(p) -> tuple[int, int]:
    return int(round(float(p[0]) * 100)), int(round(float(p[1]) * 100))


class Network:
    """The carriageway graph of one area, built from the OSM lines before they are drawn."""

    def __init__(self, lines: list[dict], is_road, dtm):
        self.dtm = dtm
        self.degree: Counter = Counter()
        self.ways: dict[tuple[int, int], set[int]] = defaultdict(set)
        for item in lines:
            if not is_road(item):
                continue
            pts = item["line"]
            for i, p in enumerate(pts):
                k = key(p)
                self.degree[k] += 1 if i in (0, len(pts) - 1) else 2
                self.ways[k].add(item["id"])
        #: Nodes where ways are split: three or more carriageway ends.
        self.nodes = {k for k, d in self.degree.items() if d >= 3}
        self.heights: dict[tuple[int, int], float] = {}
        #: Edge ends per node: (fid, 'start'|'end', direction away from the node, highway, half width,
        #: heights every CARVE_STEP_M from the node).
        self.ends: dict[tuple[int, int], list[tuple[str, str, np.ndarray, str, float, np.ndarray]]] = defaultdict(list)
        #: Drawn road centre lines (world coordinates) with heights, for trams on the street.
        self.roads: list[tuple[np.ndarray, np.ndarray, float, int]] = []
        self._tree = None

    def shared(self, p) -> bool:
        """An edge end that other carriageways meet (a junction or a plain joint of two ways)."""
        return self.degree.get(key(p), 0) >= 2

    def split(self, piece: np.ndarray) -> list[np.ndarray]:
        """A way (clipped to the area) cut at every junction node inside it."""
        out, start = [], 0
        for i in range(1, len(piece) - 1):
            if key(piece[i]) in self.nodes:
                out.append(piece[start:i + 1])
                start = i
        out.append(piece[start:])
        return [p for p in out if len(p) >= 2 and LineString(p).length >= 0.5]

    def node_height(self, p) -> float:
        k = key(p)
        if k not in self.heights:
            self.heights[k] = float(self.dtm.sample(np.array([p[0]]), np.array([p[1]]))[0])
        return self.heights[k]

    def pin(self, pts: np.ndarray, h: np.ndarray, curve_r: float = 150.0) -> np.ndarray:
        """Heights whose ends at shared nodes are the node's height. The difference is blended in
        smoothly (a cosine, no kink at either end) over at least BLEND_M and at least the length two
        vertical curves of radius `curve_r` need for it; at most half the edge."""
        if len(pts) < 2:
            return h
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        length = s[-1]
        h = h.copy()
        for end, dist in ((pts[0], s), (pts[-1], length - s)):
            if not self.shared(end):
                continue
            dh = self.node_height(end) - (h[0] if dist is s else h[-1])
            if abs(dh) < 1e-3:
                continue
            blend = max(1.0, min(max(BLEND_M, float(np.sqrt(4 * curve_r * abs(dh)))), length / 2))
            h += dh * 0.5 * (1 + np.cos(np.pi * np.clip(dist / blend, 0, 1)))
        return h

    def attach(self, fid: str, pts: np.ndarray, h: np.ndarray, highway: str, width: float, layer: int) -> None:
        """Registers a drawn carriageway edge: its ends at shared nodes become junction arms."""
        self.roads.append((pts, h, width / 2, layer))
        self._tree = None
        for end, i, j in (("start", 0, 1), ("end", -1, -2)):
            if not self.shared(pts[i]):
                continue
            # Direction away from the node, from a point a few metres along (not the first vertex).
            s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts[::1 if i == 0 else -1], axis=0), axis=1))])
            q = pts[::1 if i == 0 else -1]
            far = min(6.0, s[-1] / 2)
            m = int(np.searchsorted(s, far))
            m = min(max(m, 1), len(q) - 1)
            d = q[m] - q[0]
            n = float(np.hypot(*d))
            if n < 1e-6:
                continue
            hs = np.interp(np.arange(0, CARVE_M + 0.1, CARVE_STEP_M), s, h[::1 if i == 0 else -1])
            self.ends[key(pts[i])].append((fid, end, d / n, highway, width / 2, hs))

    def on_road(self, pts: np.ndarray, h: np.ndarray) -> np.ndarray:
        """Heights of a street tram: those of the road surface where it runs on a carriageway."""
        if not self.roads:
            return h
        if self._tree is None:
            self._lines = [LineString(p) for p, _, _, _ in self.roads]
            self._tree = shapely.STRtree(self._lines)
        out = h.copy()
        for i, p in enumerate(pts):
            pt = Point(p)
            best, hh = None, None
            for j in self._tree.query(pt.buffer(8.0)):
                line = self._lines[j]
                d = line.distance(pt)
                rp, rh, half, _ = self.roads[j]
                if d > half + 0.5 or (best is not None and d >= best):
                    continue
                # Height of the road at the closest point of its centre line.
                at = line.project(pt)
                s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(rp, axis=0), axis=1))])
                cand = float(np.interp(at, s, rh))
                if abs(cand - h[i]) > 2.0:
                    continue  # a road on a bridge above or below the track
                best, hh = d, cand
            if hh is not None:
                out[i] = hh
        return out

    def features(self, area, clip, e_0: float, n_0: float, base_m: float, urban, carver, seed_of) -> tuple[list[dict], Counter]:
        """One `junctions` feature per node where arms meet, and the ground carved under it."""
        feats: list[dict] = []
        stats: Counter = Counter()
        for k, arms in sorted(self.ends.items()):
            if len(arms) < 2:
                continue
            x, y = k[0] / 100, k[1] / 100
            if not clip.contains(Point(x, y)):
                continue
            if self.degree.get(k, 0) < 3:
                if len(arms) != 2:
                    continue
                # A joint of two ways: a junction where it bends or the class changes.
                (_, _, d0, hw0, _, _), (_, _, d1, hw1, _, _) = arms
                bend = 180 - math.degrees(math.acos(max(-1.0, min(1.0, float(d0 @ d1)))))
                if bend < BEND_DEG and hw0 == hw1:
                    continue
                stats["junctions:joint"] += 1
            hn = self.node_height((x, y))
            ranked = sorted(arms, key=lambda a: -RANK.get(a[3], 3))
            major, minor = ranked[0][3], ranked[-1][3]
            fid = f"j:{k[0]}:{k[1]}"
            way_ids = sorted(self.ways.get(k, ()))
            feats.append({
                "fid": fid,
                "domain": "junctions",
                "source": {"osm": ",".join(f"way/{w}" for w in way_ids[:6])},
                "seed": seed_of(fid),
                "at": [round(x - e_0, 2), round(hn - base_m, 3), round(-(y - n_0), 2)],
                "inputs": {
                    "region": area.region,
                    "canton": area.canton,
                    "elevationM": round(hn, 1),
                    "urban": urban.classify(x, y, hn),
                    "armCount": len(arms),
                    "osm": {"highway": major},
                    "minorHighway": minor,
                },
                "arms": [{"fid": a[0], "end": a[1]} for a in arms],
            })
            stats["junctions"] += 1
            stats[f"junctions:arms{min(len(arms), 6)}"] += 1
            # Ground under the patch and its corners at the node's height.
            reach = max(a[4] for a in arms) + 2.5
            # A filler: the arms (pinned to the node's height) keep their own heights on their
            # carriageways; the disc fills what lies between them.
            carver.road(np.array([[x, y], [x + 0.01, y]]), np.array([hn, hn]), reach, fade=2.0, filler=True)
            _carve_corners(carver, np.array([x, y]), arms)
        return feats, stats


def _carve_corners(carver, node: np.ndarray, arms) -> None:
    """The ground between neighbouring arms (where the corner fillets lie) at the arms' heights.

    Rays fan out from the node across each gap between two arms; along a ray the height blends
    from one arm's height (at the same distance from the node) to the other's. A wide gap (the far
    side of a T) only needs its rounding near the node; a narrow one is carved further out, where
    the corner between the two carriageways lies.
    """
    half = max(a[4] for a in arms)
    order = sorted(arms, key=lambda a: math.atan2(a[2][1], a[2][0]))
    for i, a in enumerate(order):
        b = order[(i + 1) % len(order)]
        aa = math.atan2(a[2][1], a[2][0])
        gap = (math.atan2(b[2][1], b[2][0]) - aa) % (2 * math.pi)
        if gap < 1e-3:
            continue
        if gap > math.radians(150):
            length = half + 3.0
        else:
            length = min(CARVE_M, (half + 6.0) / math.sin(gap / 2) + 2.0)
        steps = max(2, int(math.ceil(gap * length / 1.5)))
        n = int(length // CARVE_STEP_M) + 1
        dist = np.arange(n) * CARVE_STEP_M
        for j in range(1, steps):
            t = j / steps
            ang = aa + gap * t
            u = np.array([math.cos(ang), math.sin(ang)])
            ray = node + dist[:, None] * u
            h = _blend(dist, u, a, b)
            # A filler: the arms' own carriageways keep their heights (a ray across a narrow
            # gap, a hairpin, runs over them).
            carver.road(ray, h, 0.6, fade=1.5, filler=True)


def _blend(dist: np.ndarray, u: np.ndarray, a, b) -> np.ndarray:
    """Heights along a ray between two arms: each arm's height alongside, the nearer weighing more
    (as world/junctions.ts does for the corner outline)."""
    out = []
    for arm in (a, b):
        d = arm[2]
        along = np.maximum(0, dist * float(u @ d))
        off = np.maximum(0, dist * abs(float(u[0] * d[1] - u[1] * d[0])) - arm[4])
        off = np.where(float(u @ d) < 0, dist, off)
        hs = arm[5]
        h = np.interp(along, np.arange(len(hs)) * CARVE_STEP_M, hs)
        out.append((h, 1 / (off + 0.5) ** 2))
    (ha, wa), (hb, wb) = out
    return (ha * wa + hb * wb) / (wa + wb)
