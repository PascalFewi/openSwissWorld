"""Bridge decks and grade separation, the same way everywhere in Switzerland.

Our terrain (swissALTI3D) is the ground with the bridges taken out. A deck drawn straight between
the terrain at its two ends therefore sags onto whatever passes below, and its ends often lie in
the dip of the underpass. swissSURFACE3D (0.5 m surface model, open swisstopo data like the
terrain) still has the bridges, so:

1. Deck: every OSM bridge takes its heights from the surface model, sampled along the centre line
   and across the deck (median across, then a running median along it). A deck that is noisy (tree
   crowns over a footbridge), largely missing, or far off the ground at its abutments is rejected;
   it falls back to the straight line between its ends (the terrain, or the measured deck of the
   next bridge way where it continues one). Ends where bridge ways meet (viaducts, interchanges)
   are not abutments; samples under a deck with a higher OSM layer see that deck and are skipped.
2. Clearance: where a deck crosses a way that is not on a bridge, the deck is at least
   CLEARANCE_M above that way's ground; the extra height runs out along the deck over a crest of
   the class's vertical curve radius, then at its GRADE.
3. Ends: the deck's end heights pin the ways that meet there. Approaches ramp to them at their
   own GRADE (ways.py; carriageways through the junction network).
4. One bridge, one structure: OSM maps a town bridge as several ways (carriageway, tram tracks,
   pavements). Bridge ways inside the same OSM bridge outline (man_made=bridge) on its layer or at
   its deck height, or running side by side (deck edges at most BESIDE_M apart, parallel, at about
   the same height, over at least SHARE of the shorter way) are one bridge. It gets one axis (the
   longest carriageway, extended over every member), the extent of the deck to its left and right,
   and deck heights along the axis: the lowest member at each station, smoothed, so that no way
   sinks into the slab (ways a little higher read as kerbs). ways.py writes it as a `bridges`
   feature, from which one structure is built. The ways keep their own heights: levelling them
   across bent their profiles and approaches (audit: sharp, kinked, floating).

Only the surface tiles under bridges are downloaded (`Surface`).
"""

from __future__ import annotations

import re
from collections import Counter
from pathlib import Path
from typing import Callable

import numpy as np
import shapely
from shapely.geometry import LineString, Point, box

from .area import Area
from .fetch import download_all, mosaic, stac_assets
from .junctions import key
from .terrain import Grid

#: Lowest deck surface above the ground of the way below (m): clearance plus the deck itself.
CLEARANCE_M = {"road": 4.2, "minor": 3.6, "path": 3.0, "rail": 5.5, "river": 2.0, "stream": 1.0}
#: Steepest grade a deck or an approach ramps at (rise per metre).
GRADE = {"road": 0.08, "minor": 0.10, "path": 0.12, "rail": 0.035, "tram": 0.06, "river": 0.0, "stream": 0.0}
#: Surface-model sampling: step along the deck, running median window (samples).
STEP_M = 1.0
WINDOW = 9
#: A measured deck is kept when at least this share of samples is present, its scatter around
#: the running median is at most NOISE_M, and its ends are within END_M of the terrain.
PRESENT = 0.8
NOISE_M = 0.35
END_M = 4.0
DSM_RES = 0.5
DSM = "ch.swisstopo.swisssurface3d-raster"
#: One bridge (point 4): deck edges at most BESIDE_M apart, deck heights at most BESIDE_DH_M
#: apart, directions within PARALLEL_DEG, over at least SHARE of the shorter way and at least
#: BESIDE_MIN_M; or at least SHARE of the way inside an OSM bridge outline.
BESIDE_M = 1.5
BESIDE_DH_M = 1.5
PARALLEL_DEG = 25.0
SHARE = 0.5
BESIDE_MIN_M = 6.0
#: An outline widens the deck beyond its mapped ways by at most this (unmapped pavements).
OUTLINE_EXTRA_M = 5.0
#: The axis is extended over members that reach past its ends, by at most this.
AXIS_EXTEND_M = 40.0
#: Window (samples of STEP_M) of the running mean over the structure's deck heights.
DECK_WINDOW = 11

Sampler = Callable[[np.ndarray, np.ndarray], np.ndarray]


class Surface:
    """swissSURFACE3D for an area, fetched lazily: only the 1 km tiles a bridge touches."""

    def __init__(self, area: Area, cache: Path):
        self.area, self.cache = area, cache

    def sampler(self, bounds: list[tuple[float, float, float, float]]) -> Sampler | None:
        """Bilinear heights (0 where missing) inside the union of `bounds` (LV95)."""
        if not bounds:
            return None
        urls = stac_assets(DSM, self.area, r"_0\.5_2056_5728\.tif$", self.cache)
        wanted = [u for u in urls if any(_tile(u).intersects(box(*b)) for b in bounds)]
        if not wanted:
            return None
        paths = download_all(wanted, self.cache)
        grids: list[Grid] = []
        for b in bounds:
            w, s, e, n = (np.floor(b[0]) - 2, np.floor(b[1]) - 2, np.ceil(b[2]) + 2, np.ceil(b[3]) + 2)
            src = [p for p, u in zip(paths, wanted) if _tile(u).intersects(box(w, s, e, n))]
            if src:
                grids.append(Grid(w + DSM_RES / 2, n - DSM_RES / 2, DSM_RES, mosaic(src, (w, s, e, n), DSM_RES)[0].astype(np.float32)))

        def sample(ee: np.ndarray, nn: np.ndarray) -> np.ndarray:
            out = np.zeros(len(ee))
            for g in grids:
                rows, cols = g.h.shape
                inside = (ee >= g.e0) & (ee <= g.e0 + (cols - 1) * g.step) & (nn <= g.n1) & (nn >= g.n1 - (rows - 1) * g.step) & (out == 0)
                if inside.any():
                    out[inside] = g.sample(ee[inside], nn[inside])
            return out

        return sample


def _tile(url: str):
    m = re.search(r"_(\d{4})-(\d{4})_0\.5_", url)
    if not m:
        return box(0, 0, 0, 0)
    e, n = int(m.group(1)) * 1000, int(m.group(2)) * 1000
    return box(e, n, e + 1000, n + 1000)


def _profile(line: np.ndarray, step: float) -> tuple[np.ndarray, np.ndarray]:
    seg = np.linalg.norm(np.diff(line, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    t = np.linspace(0, s[-1], max(2, int(np.ceil(s[-1] / step)) + 1))
    return t, np.column_stack([np.interp(t, s, line[:, 0]), np.interp(t, s, line[:, 1])])


def _running_median(h: np.ndarray, window: int) -> np.ndarray:
    k = min(window, len(h) if len(h) % 2 else len(h) - 1)
    if k < 3:
        return h.copy()
    pad = np.concatenate([[h[0]] * (k // 2), h, [h[-1]] * (k // 2)])
    return np.median(np.lib.stride_tricks.sliding_window_view(pad, k), axis=1)


def measured_deck(pts: np.ndarray, half: float, ground: np.ndarray, dsm: Sampler | None,
                  hidden: np.ndarray | None = None, abutments: tuple[bool, bool] = (True, True)) -> np.ndarray | None:
    """Deck heights along `pts` from the surface model, or None where it cannot be trusted.

    `hidden` marks samples under a higher deck (the surface model sees that one there): they are
    interpolated from the rest. Only an end that is an `abutment` (not the joint with another
    bridge way) must lie near the ground."""
    if dsm is None or len(pts) < 3:
        return None
    d = np.gradient(pts, axis=0)
    nrm = np.column_stack([-d[:, 1], d[:, 0]]) / np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
    q = min(1.0, 0.5 * half)
    across = np.stack([dsm(pts[:, 0] + o * nrm[:, 0], pts[:, 1] + o * nrm[:, 1]) for o in (-q, 0.0, q)])
    across[across <= 0] = np.nan
    seen = np.ones(len(pts), bool) if hidden is None else ~hidden
    if seen.mean() < 0.5:
        return None
    present = ~np.isnan(across).all(axis=0) & seen
    if present.sum() < PRESENT * seen.sum():
        return None
    idx = np.flatnonzero(present)
    raw = np.interp(np.arange(len(pts)), idx, np.nanmedian(across[:, idx], axis=0))
    deck = _running_median(raw, WINDOW)
    if np.median(np.abs(raw - deck)[present]) > NOISE_M:
        return None
    if (abutments[0] and abs(deck[0] - ground[0]) > END_M) or (abutments[-1] and abs(deck[-1] - ground[-1]) > END_M):
        return None
    if np.mean(deck < ground - 0.5) > 0.2:
        return None
    # Short smoothing (as for roads), never below the ground.
    if len(deck) >= 5:
        deck = np.convolve(np.concatenate([[deck[0]] * 2, deck, [deck[-1]] * 2]), np.ones(5) / 5, "valid")
    return np.maximum(deck, ground)


def _layer(tags: dict) -> int:
    try:
        return int(float(tags.get("layer", 0)))
    except (TypeError, ValueError):
        return 0


class Decks:
    """Deck profiles of all bridge ways in an area, the clearance they keep and their end pins."""

    def __init__(self, lines: list[dict], kind_of: Callable[[dict], tuple[str, float] | None], dtm: Grid,
                 clip, dsm: Surface | None, stats: Counter, curve_of: Callable[[dict], float] | None = None,
                 outlines: list[tuple[int, object, dict]] = ()):
        """`outlines`: OSM bridge outlines (man_made=bridge) as (id, polygon in LV95, tags)."""
        self.profiles: dict[int, tuple[LineString, np.ndarray, np.ndarray]] = {}
        self.pins: dict[tuple[int, int], float] = {}
        self.grades: dict[tuple[int, int], float] = {}
        #: One entry per bridge (point 4): member way ids, axis (LV95) with deck heights, extents.
        self.groups: list[dict] = []
        bridges, under = [], []
        for item in lines:
            t = item["tags"]
            kind = kind_of(t)
            if kind is None or len(item["line"]) < 2 or t.get("tunnel") not in (None, "no") or t.get("covered") == "yes":
                continue
            line = np.asarray(item["line"], float)[:, :2]
            on_bridge = t.get("bridge") not in (None, "no")
            if on_bridge and kind[0] in ("river", "stream"):
                continue  # aqueducts: drawn as before
            (bridges if on_bridge else under).append((item, line, kind))
        if not bridges:
            return
        bounds = [tuple(LineString(line).buffer(half + 3).bounds) for _, line, (_, half) in bridges if LineString(line).intersects(clip)]
        sample = dsm.sampler(bounds) if dsm is not None else None
        under_lines = [(LineString(line), cls, uhalf) for _, line, (cls, uhalf) in under]
        from shapely import STRtree

        tree = STRtree([u for u, _, _ in under_lines]) if under_lines else None
        # Joints: bridge ways end on each other along a viaduct or an interchange; such an end is
        # not an abutment and lies wherever the deck is, not near the ground.
        ends: Counter = Counter(key(e) for _, line, _ in bridges for e in (line[0], line[-1]))
        # Stacked decks: where a bridge with a higher OSM layer passes over, the surface model sees
        # that deck, not this one.
        decks_of = [(LineString(line).buffer(h + 1.0), _layer(item["tags"])) for item, line, (_, h) in bridges]
        over_tree = STRtree([g for g, _ in decks_of])
        measured: list = []
        for bi, (item, line, (cls, half)) in enumerate(bridges):
            ls = LineString(line)
            if not ls.intersects(clip):
                continue
            s, pts = _profile(line, STEP_M)
            ground = dtm.sample(pts[:, 0], pts[:, 1])
            layer = _layer(item["tags"])
            higher = [decks_of[int(j)][0] for j in over_tree.query(ls) if int(j) != bi and decks_of[int(j)][1] > layer]
            hidden = shapely.contains_xy(shapely.union_all(higher), pts[:, 0], pts[:, 1]) if higher else None
            abut = (ends[key(line[0])] < 2, ends[key(line[-1])] < 2)
            deck = measured_deck(pts, half, ground, sample, hidden, abut)
            measured.append((item, line, cls, half, ls, s, ground, deck))
            if deck is not None:
                for end, h in ((line[0], deck[0]), (line[-1], deck[-1])):
                    self.pins[key(end)] = max(self.pins.get(key(end), h), h)
        for item, line, cls, half, ls, s, ground, deck in measured:
            if deck is None:
                # Straight between its ends: a measured neighbour's deck at a joint, else the ground.
                a, b = self.pins.get(key(line[0]), ground[0]), self.pins.get(key(line[-1]), ground[-1])
                deck = np.maximum(np.linspace(a, b, len(ground)), ground)
                stats["bridges:straight"] += 1
            else:
                stats["bridges:measured"] += 1
            grade = GRADE.get(cls, 0.08) or 0.08
            radius = curve_of(item["tags"]) if curve_of else 600.0
            # Clearance over every way crossing below (not at a shared node).
            raised = False
            for j in tree.query(ls) if tree is not None else []:
                u, ucls, uhalf = under_lines[int(j)]
                x = ls.intersection(u)
                for p in getattr(x, "geoms", [x]):
                    if p.is_empty or p.geom_type != "Point":
                        continue
                    if min(p.distance(Point(c)) for c in (ls.coords[0], ls.coords[-1], u.coords[0], u.coords[-1])) < 1.0:
                        continue
                    need = float(dtm.sample(np.array([p.x]), np.array([p.y]))[0]) + CLEARANCE_M.get(ucls, 3.0)
                    # Over the way's width the deck keeps the clearance; if it is too low there,
                    # it is lifted, running out along the deck at its grade.
                    s0 = ls.project(p)
                    off = np.maximum(np.abs(s - s0) - uhalf, 0)
                    over = off == 0
                    low = float(deck[over].min()) if over.any() else float(np.interp(s0, s, deck))
                    if low < need - 0.05:
                        # A crest of the class's vertical curve radius, then its grade: a shape
                        # the profile fit keeps (a sharp peak would be smoothed back down).
                        knee = grade * radius
                        drop = np.where(off < knee, off ** 2 / (2 * radius), grade * off - grade * knee / 2)
                        deck = np.maximum(deck, need - drop)
                        raised = True
            if raised:
                stats["bridges:raisedForClearance"] += 1
            self.profiles[item["id"]] = (ls, s, deck)
            for end, h in ((line[0], deck[0]), (line[-1], deck[-1])):
                k = key(end)
                self.pins[k] = max(self.pins.get(k, h), h)
        self._group([(item, line, cls, half) for item, line, cls, half, *_ in measured if item["id"] in self.profiles],
                    list(outlines), stats)

    def _group(self, members: list[tuple[dict, np.ndarray, str, float]], outlines: list, stats: Counter) -> None:
        """Point 4 of the module docstring: groups, their axes, deck heights and extents."""
        if not members:
            return
        n = len(members)
        parent = list(range(n))

        def find(i: int) -> int:
            while parent[i] != i:
                parent[i] = parent[parent[i]]
                i = parent[i]
            return i

        # Inside an OSM bridge outline: the outline's majority layer only.
        outline_of: dict[int, int] = {}
        for oi, (_, poly, _) in enumerate(outlines):
            grown = poly.buffer(1.0)
            inside = [i for i, (item, line, _, _) in enumerate(members)
                      if (ls := self.profiles[item["id"]][0]).length > 0 and ls.intersection(grown).length >= SHARE * ls.length]
            if not inside:
                continue
            # The outline's majority layer, and ways at its deck height whatever their layer tag
            # (pavements are often mapped without one).
            layers = Counter(_layer(members[i][0]["tags"]) for i in inside)
            top = layers.most_common(1)[0][0]
            level = float(np.median([np.median(self.profiles[members[i][0]["id"]][2]) for i in inside
                                     if _layer(members[i][0]["tags"]) == top]))
            for i in inside:
                same = _layer(members[i][0]["tags"]) == top
                if i not in outline_of and (same or abs(float(np.median(self.profiles[members[i][0]["id"]][2])) - level) <= BESIDE_DH_M):
                    outline_of[i] = oi
        first: dict[int, int] = {}
        for i, oi in outline_of.items():
            if oi in first:
                parent[find(i)] = find(first[oi])
            else:
                first[oi] = i

        # Side by side: deck edges close, parallel, about the same height, over a long enough share.
        from shapely import STRtree

        lss = [self.profiles[item["id"]][0] for item, *_ in members]
        grown = [ls.buffer(half + BESIDE_M / 2) for ls, (_, _, _, half) in zip(lss, members)]
        tree = STRtree(grown)
        cos_max = np.cos(np.radians(PARALLEL_DEG))
        for i in range(n):
            for j in (int(j) for j in tree.query(grown[i], predicate="intersects")):
                if j == i or find(i) == find(j):
                    continue
                # Layer tags are not compared: pavements often lack one; the height check below
                # keeps stacked decks apart.
                a, b = (i, j) if lss[i].length <= lss[j].length else (j, i)
                if a in outline_of and b in outline_of and outline_of[a] != outline_of[b]:
                    continue  # two mapped bridges side by side stay two
                if self._beside(members[a], members[b], cos_max):
                    parent[find(a)] = find(b)

        groups: dict[int, list[int]] = {}
        for i in range(n):
            groups.setdefault(find(i), []).append(i)
        for idx in groups.values():
            outline = next((outlines[outline_of[i]] for i in idx if i in outline_of), None)
            self.groups.append(self._shared_deck([members[i] for i in idx], outline))
            stats["bridges:groups"] += 1
            if len(idx) > 1:
                stats["bridges:grouped"] += len(idx)

    def _beside(self, a: tuple, b: tuple, cos_max: float) -> bool:
        (ia, _, _, ha), (ib, _, _, hb) = a, b
        ls_a, s_a, deck_a = self.profiles[ia["id"]]
        ls_b, s_b, deck_b = self.profiles[ib["id"]]
        _, pts = _profile(np.asarray(ls_a.coords), STEP_M)
        p = shapely.points(pts)
        d = shapely.distance(p, ls_b)
        t = shapely.line_locate_point(ls_b, p)
        q0 = shapely.get_coordinates(shapely.line_interpolate_point(ls_b, np.maximum(t - 1.0, 0)))
        q1 = shapely.get_coordinates(shapely.line_interpolate_point(ls_b, np.minimum(t + 1.0, ls_b.length)))
        db = q1 - q0
        da = np.gradient(pts, axis=0)
        norm = np.linalg.norm(da, axis=1) * np.linalg.norm(db, axis=1)
        cos = np.abs(np.sum(da * db, axis=1)) / np.maximum(norm, 1e-9)
        h_a = np.interp(np.linspace(0, ls_a.length, len(pts)), s_a, deck_a)
        h_b = np.interp(t, s_b, deck_b)
        ok = (d - ha - hb <= BESIDE_M) & (cos >= cos_max) & (np.abs(h_a - h_b) <= BESIDE_DH_M)
        run = float(ok.sum()) * ls_a.length / max(len(pts) - 1, 1)
        return run >= SHARE * ls_a.length and run >= min(BESIDE_MIN_M, 0.9 * ls_a.length)

    def _shared_deck(self, members: list[tuple], outline) -> dict:
        """One structure for a bridge: axis, deck heights along it (under every member), extents."""
        def rank(m) -> tuple:
            t = m[0]["tags"]
            path = t.get("highway") in ("footway", "path", "cycleway", "steps", "pedestrian", "bridleway", "track")
            return (path, t.get("railway") == "tram", -self.profiles[m[0]["id"]][0].length)

        axis_member = min(members, key=rank)
        axis = np.asarray(self.profiles[axis_member[0]["id"]][0].coords, float)
        # Extend the axis straight over members that reach past its ends.
        all_pts = np.vstack([_profile(np.asarray(self.profiles[m[0]["id"]][0].coords), STEP_M)[1] for m in members])
        if len(members) > 1:
            for end, nxt, at_start in ((0, 1, True), (-1, -2, False)):
                u = axis[end] - axis[nxt]
                u = u / max(np.linalg.norm(u), 1e-9)
                ext = float(min(AXIS_EXTEND_M, max(0.0, np.max((all_pts - axis[end]) @ u))))
                if ext > 0.5:
                    tip = axis[end] + u * ext
                    axis = np.vstack([tip, axis]) if at_start else np.vstack([axis, tip])
        ax_ls = LineString(axis)
        s_ax, pts_ax = _profile(axis, STEP_M)
        # Deck heights along the axis: the lowest member at each station.
        h = np.full(len(s_ax), np.inf)
        left, right = [], []
        for item, line, cls, half in members:
            ls, s, deck = self.profiles[item["id"]]
            _, pts = _profile(np.asarray(ls.coords), STEP_M)
            hm = np.interp(np.linspace(0, ls.length, len(pts)), s, deck)
            t = shapely.line_locate_point(ax_ls, shapely.points(pts))
            order = np.argsort(t)
            inside = (s_ax >= t[order[0]] - 0.5) & (s_ax <= t[order[-1]] + 0.5)
            h = np.where(inside, np.minimum(h, np.interp(s_ax, t[order], hm[order])), h)
            # Signed offset from the axis (positive = left of its direction).
            q0 = shapely.get_coordinates(shapely.line_interpolate_point(ax_ls, np.maximum(t - 0.5, 0)))
            q1 = shapely.get_coordinates(shapely.line_interpolate_point(ax_ls, np.minimum(t + 0.5, ax_ls.length)))
            on = shapely.get_coordinates(shapely.line_interpolate_point(ax_ls, t))
            d = q1 - q0
            d = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
            o = d[:, 0] * (pts[:, 1] - on[:, 1]) - d[:, 1] * (pts[:, 0] - on[:, 0])
            left.append(o + half)
            right.append(half - o)
        missing = ~np.isfinite(h)
        if missing.all():
            h = np.zeros(len(s_ax))
        elif missing.any():
            h[missing] = np.interp(s_ax[missing], s_ax[~missing], h[~missing])
        if len(members) > 1 and len(h) > DECK_WINDOW:
            # The lowest member has kinks where member profiles cross: a running mean, kept below
            # the members (5 cm).
            k = DECK_WINDOW
            pad = np.concatenate([[h[0]] * (k // 2), h, [h[-1]] * (k // 2)])
            h = np.minimum(np.mean(np.lib.stride_tricks.sliding_window_view(pad, k), axis=1), h + 0.05) - 0.05
        # Robust extents: members that fan out at the ends do not widen the whole deck.
        lm = float(np.percentile(np.concatenate(left), 90)) if left else 2.0
        rm = float(np.percentile(np.concatenate(right), 90)) if right else 2.0
        if outline is not None:
            lo, ro = self._outline_extent(ax_ls, outline[1])
            if lo is not None:
                lm = max(lm, min(lo, lm + OUTLINE_EXTRA_M))
                rm = max(rm, min(ro, rm + OUTLINE_EXTRA_M))
        lm, rm = max(lm, 1.0), max(rm, 1.0)
        main = axis_member[0]["tags"]
        return {
            "id": outline[0] if outline is not None else min(m[0]["id"] for m in members),
            "outline": outline is not None,
            "members": [m[0]["id"] for m in members],
            "tags": {**main, **({k: v for k, v in outline[2].items() if k.startswith("bridge") or k in ("name", "covered")} if outline is not None else {})},
            "carries": sorted({m[0]["tags"].get("railway") or m[0]["tags"].get("highway") or "way" for m in members}),
            "axis": pts_ax,
            "heights": h,
            "leftM": round(lm, 2),
            "rightM": round(rm, 2),
        }

    @staticmethod
    def _outline_extent(axis: LineString, poly) -> tuple[float | None, float | None]:
        """Median width of an outline left and right of the axis, over the middle of the axis."""
        lefts, rights = [], []
        for f in np.linspace(0.2, 0.8, 7):
            s = f * axis.length
            p0, p1 = axis.interpolate(max(s - 0.5, 0)), axis.interpolate(min(s + 0.5, axis.length))
            c = axis.interpolate(s)
            d = np.array([p1.x - p0.x, p1.y - p0.y])
            if np.linalg.norm(d) < 1e-9:
                continue
            d = d / np.linalg.norm(d)
            nl = np.array([-d[1], d[0]])
            cut = LineString([(c.x - nl[0] * 60, c.y - nl[1] * 60), (c.x + nl[0] * 60, c.y + nl[1] * 60)]).intersection(poly)
            parts = [g for g in getattr(cut, "geoms", [cut]) if not g.is_empty and g.geom_type == "LineString" and g.distance(c) < 0.5]
            if not parts:
                continue
            xy = np.asarray(parts[0].coords) - np.array([c.x, c.y])
            o = xy @ nl
            lefts.append(float(o.max()))
            rights.append(float(-o.min()))
        if not lefts:
            return None, None
        return float(np.median(lefts)), float(np.median(rights))


    def vertex_heights(self, lines: list[dict]) -> dict[tuple[int, int], float]:
        """Deck height at every vertex of every bridge way (for junction nodes on a deck)."""
        out = {}
        for item in lines:
            if item["id"] in self.profiles:
                pts = np.asarray(item["line"], float)[:, :2]
                for k, h in zip((key(p) for p in pts), self.height(item["id"], pts)):
                    out[k] = float(h)
        out.update(self.pins)
        return out

    def height(self, item_id: int, pts: np.ndarray) -> np.ndarray | None:
        """Deck heights at points of (a piece of) a bridge way."""
        got = self.profiles.get(item_id)
        if got is None:
            return None
        ls, s, deck = got
        return np.interp(shapely.line_locate_point(ls, shapely.points(np.asarray(pts)[:, :2])), s, deck)

    def ramp(self, pts: np.ndarray, h: np.ndarray, grade: float) -> np.ndarray:
        """An approach whose end meets a deck end: blended to the deck's height at `grade`."""
        if not self.pins or len(pts) < 2:
            return h
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        out = h.copy()
        for i, dist in ((0, s), (-1, s[-1] - s)):
            pin = self.pins.get(key(pts[i]))
            if pin is None:
                continue
            dh = pin - out[i]
            run = max(2.0, abs(dh) / max(grade, 1e-3))
            out += dh * np.clip(1 - dist / run, 0, 1)
        return out
