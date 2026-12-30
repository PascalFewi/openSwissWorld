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
5. What stands under it (docs/domains/infrastructure.md part 2): the openings the structure must
   leave free (ways below, rivers and lakes, lower decks; each with the deepest the structure may
   reach there: deck minus the level below minus FREE_M), and its supports: abutments at both ends
   and the fewest piers that keep every span within SPAN_MAX_M, placed outside every opening
   (`place_supports`; wide water gets river piers; an opening under the whole structure is one it
   runs along, and piers stand in it, but never on a drawn way below: `pier_legs` shifts the pier
   across the deck to the free part of its cross-section, or makes it a portal frame with a leg
   either side of the ways). `piece_inputs` writes them on the feature;
   the bridge generator draws exactly that layout.
6. Footbridges: a bridge that carries only pedestrian ways gets the `foot` family (spans up to
   30 m, ramps at raised ends in the generator). One over nothing found is kept and counted.

Only the surface tiles under bridges are downloaded (`Surface`).
"""

from __future__ import annotations

import re
from collections import Counter
from pathlib import Path
from typing import Callable

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box

from .area import Area
from .fetch import download_all, mosaic, stac_assets
from .junctions import key
from .terrain import Grid

#: Free height under a structure over a crossed feature (m; docs/domains/infrastructure.md 2.1):
#: SN 640 201 for roads, the contact line for railways, freeboard over water. A lower bridge deck
#: ("deck") needs the room of a footway at least.
FREE_M = {"road": 4.5, "minor": 4.0, "path": 2.5, "rail": 5.5, "tram": 4.8, "river": 1.5, "stream": 0.8, "deck": 2.5}
#: The thinnest structure over an opening: a slab (m).
SLAB_M = 0.4
#: Lowest deck surface above the ground of the way below (m): the free height plus the slab.
CLEARANCE_M = {k: round(v + SLAB_M, 2) for k, v in FREE_M.items()}
#: A deck lifted for clearance is lifted this much more: the profile fit and the final fit of the
#: way below move each by a decimetre or so (m).
CLEARANCE_SPARE_M = 0.15
#: Room kept free of piers beside a crossed feature (m): beyond the carriageway or water edge; for
#: railways and tram lines from the track centre (the impact zone of UIC 777-2 plus a pier).
LATERAL_M = {"road": 1.5, "minor": 1.0, "path": 0.5, "rail": 3.5, "tram": 3.0, "river": 1.0, "stream": 0.5, "deck": 0.5}
#: Longest span between supports (m) by what the bridge carries: the economic range of beam and
#: arch bridges. An opening wider than this keeps one span (the type must carry it), except water,
#: which gets river piers.
SPAN_MAX_M = {"road": 40.0, "rail": 30.0, "foot": 30.0}
#: Half the thickness of a pier along the axis, and the shortest span next to an abutment (m).
PIER_HALF_M = 0.6
END_SPAN_M = 4.0
#: The water level is read on the water between these distances from the deck strip (m).
WATER_LEVEL_M = (3.0, 20.0)
#: A crossed feature is under the deck only where the deck is at least this much above it (m).
UNDER_M = 1.0
#: Piers and ways below (`pier_legs`): a pier keeps this far from a drawn way's edge, is at least
#: PIER_MIN_W_M wide across the deck, and a portal frame's leg is PORTAL_LEG_M wide (m).
PIER_WAY_MARGIN_M = 0.5
PIER_MIN_W_M = 1.0
PORTAL_LEG_M = 0.8
#: How far beyond the deck edges the cross-section of a pier is measured for ways below (m).
PORTAL_REACH_M = 25.0
#: Abutments (bank seats): ABUT_M deep behind the deck end, ABUT_SIDE_M wider than the deck each
#: side. A drawn way at least SEAT_UNDER_M below the deck end in that footprint (a path passing
#: under a bridge mapped too short) moves the seat out along the axis, in SEAT_STEP_M steps, to
#: at most SEAT_MAX_M beyond the end (the deck reaches it); further, the end has no seat (m).
ABUT_M = 1.8
ABUT_SIDE_M = 0.25
SEAT_UNDER_M = 2.0
SEAT_STEP_M = 0.5
SEAT_MAX_M = 8.0
#: Pedestrian ways: a bridge carrying only these is a footbridge (docs/domains/infrastructure.md
#: 2.6); one that crosses nothing found is kept (the way on it is drawn) and counted.
PEDESTRIAN = {"footway", "path", "steps", "pedestrian", "bridleway"}
#: Highest a deck is raised to clear an opening (m; more: a data error, recorded as data-limited).
RAISE_MAX_M = 2.0
#: Rounds of raising a deck over its openings (each may widen an opening along the ramp).
RAISE_ROUNDS = 4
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


def deck_strip(xy: np.ndarray, first: float, second: float):
    """The deck strip of a bridge axis: `first` m to shapely's right of the axis, `second` m to its
    left (in the world's local frame, where z points south, the real left is shapely's right; in
    LV95 they agree)."""
    from shapely.geometry import Polygon

    ls = LineString(xy)
    try:
        strip = Polygon(np.vstack([np.asarray(ls.offset_curve(-first).coords), np.asarray(ls.offset_curve(second).coords)[::-1]])).buffer(0)
    except (NotImplementedError, ValueError):
        strip = None
    if strip is None or strip.is_empty or strip.area <= 0:
        strip = ls.buffer(max(first, second), cap_style="flat")
    return strip


def family_of(carries: list[str], foot: bool) -> str:
    """SPAN_MAX_M family of a bridge from the classes it carries (highway or railway values)."""
    if any(c in RAILWAYS for c in carries):
        return "rail"
    return "foot" if foot else "road"


#: Railway classes that make a bridge a railway bridge (not tram).
RAILWAYS = {"rail", "narrow_gauge", "light_rail", "funicular", "rack", "preserved", "monorail", "subway"}


def _pedestrian(tags: dict) -> bool:
    """A pedestrian way (not drawn in the world unless bicycles may use it)."""
    return tags.get("highway") in PEDESTRIAN and tags.get("bicycle") not in ("yes", "designated")


def place_supports(length: float, openings: list[tuple[float, float, bool]], span_max: float,
                   step: float = 0.5) -> list[float]:
    """Stations of the supports along a bridge (docs/domains/infrastructure.md 2.2): both ends
    (abutments) and the fewest piers that keep every span within `span_max`, never inside an
    opening (from, to, water) unless it is water wider than `span_max` (river piers); among those,
    the spans closest to equal. An opening wider than `span_max` that is not water keeps one span."""
    if length <= 0:
        return [0.0, 0.0]
    blocked = [(a - PIER_HALF_M, b + PIER_HALF_M) for a, b, water in openings if not (water and b - a > span_max)]
    cand = [0.0]
    for x in np.arange(END_SPAN_M, length - END_SPAN_M + 1e-9, step):
        if not any(a < x < b for a, b in blocked):
            cand.append(float(x))
    # Edges of blocked stretches are candidates too (the piers right beside an opening).
    for a, b in blocked:
        for x in (a, b):
            if END_SPAN_M <= x <= length - END_SPAN_M:
                cand.append(float(x))
    cand = sorted(set(cand + [length]))
    k = len(cand)
    spans = max(1, int(np.ceil(length / span_max)))
    ideal = length / spans
    # Shortest path: (piers, unevenness) per candidate.
    best = [(np.inf, np.inf)] * k
    prev = [-1] * k
    best[0] = (0, 0.0)
    for j in range(1, k):
        for i in range(j - 1, -1, -1):
            span = cand[j] - cand[i]
            # A span may exceed span_max only across a stretch with no candidate inside.
            if span > span_max and i != j - 1:
                break
            if best[i][0] == np.inf:
                continue
            cost = (best[i][0] + (0 if j == k - 1 else 1), best[i][1] + (span - ideal) ** 2)
            if cost < best[j]:
                best[j], prev[j] = cost, i
    out, j = [], k - 1
    while j >= 0:
        out.append(round(cand[j], 2))
        j = prev[j]
    return out[::-1]


def pier_legs(left: float, right: float, taken: list[tuple[float, float]]) -> list[list[float]] | None:
    """Where a pier stands across the deck (offsets from the axis, positive to its left) when
    drawn ways below take the intervals `taken` of its cross-section: None (the full width) if
    none lies under the deck; one leg on the widest free part of the deck if that is at least
    PIER_MIN_W_M wide; else a portal frame, a leg just outside the ways on either side."""
    merged: list[list[float]] = []
    for a, b in sorted(taken):
        if merged and a <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], b)
        else:
            merged.append([a, b])
    under = [m for m in merged if m[1] > -right and m[0] < left]
    if not under:
        return None
    free, at = [], -right
    for a, b in merged:
        if a > at:
            free.append((at, min(a, left)))
        at = max(at, b)
    if at < left:
        free.append((at, left))
    free = [(a, b) for a, b in free if b - a >= PIER_MIN_W_M]
    if free:
        a, b = max(free, key=lambda f: f[1] - f[0])
        return [[round(a, 2), round(b, 2)]]
    # Portal: the ways under the deck, as one block, with a leg beyond each side of it (beyond
    # the deck edge if need be).
    lo = min(m[0] for m in under)
    hi = max(m[1] for m in under)
    for m in merged:  # a leg must not land on a neighbouring way either
        if m[1] >= lo - PORTAL_LEG_M and m[0] < lo:
            lo = min(lo, m[0])
        if m[0] <= hi + PORTAL_LEG_M and m[1] > hi:
            hi = max(hi, m[1])
    return [[round(lo - PORTAL_LEG_M, 2), round(lo, 2)], [round(hi, 2), round(hi + PORTAL_LEG_M, 2)]]


def piece_inputs(g: dict, piece: np.ndarray) -> dict:
    """The structure inputs of a bridge (point 5) for a piece of its axis (clipped to the area),
    in metres along the piece: supports (abutments at the axis ends), openings, depth of the
    ground below the deck every 2 m, the longest span and opening."""
    axis = g["axis"]
    s_full = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(axis, axis=0), axis=1))])
    total = float(s_full[-1])
    ls = LineString(axis)
    s0 = float(ls.project(Point(piece[0])))
    length = float(np.sum(np.linalg.norm(np.diff(piece, axis=0), axis=1)))
    s1 = s0 + length
    sup = [round(x - s0, 2) for x in g.get("supports", []) if s0 + 0.01 < x < s1 - 0.01]

    def end_open(at: float) -> bool:
        return any(a - 0.5 <= at <= b + 0.5 and not (a <= 0.5 and b >= total - 0.5) and not water
                   for a, b, _, _, water in g.get("openings", []))
    seats = g.get("seats") or [(0.0, 0.0), (0.0, 0.0)]
    out: dict = {
        "supportsM": [0.0] + sup + [round(length, 2)],
        # No abutment at an end inside an opening (a bridge mapped too short: the bank seat would
        # stand in the way below); an opening it runs along does not count.
        "abutments": [s0 < 0.5 and not end_open(0.0) and seats[0] is not None, s1 > total - 0.5 and not end_open(total) and seats[1] is not None],
        "openings": [[round(max(a, s0) - s0, 2), round(min(b, s1) - s0, 2), d, k] + (["data-limited"] if (a, b) in g.get("limited", ()) else [])
                     for a, b, d, k, _ in g.get("openings", []) if b > s0 and a < s1],
        "depthStepM": 2.0,
        "depthM": [round(float(x), 2) for x in np.interp(np.append(np.arange(s0, s1, 2.0), s1), s_full, g["depth"])] if "depth" in g else [],
        "members": g["members"],
    }
    supports = g.get("supports", [0.0, total])
    legs = g.get("legs", {})
    if any(s0 + 0.01 < x < s1 - 0.01 and legs.get(round(x, 2)) for x in g.get("supports", [])):
        # Per inner support: where the pier stands across the deck (None: the full width).
        out["pierLegsM"] = [legs.get(round(x, 2)) for x in g.get("supports", []) if s0 + 0.01 < x < s1 - 0.01]
    moved = [seats[0] if s0 < 0.5 else None, seats[1] if s1 > total - 0.5 else None]
    if any(m is not None and m[0] > 0 for m in moved):
        # An abutment moved out past a way below the deck end: how far, and the depth there.
        out["seatM"] = [[round(m[0], 2), round(m[1], 2)] if m is not None and m[0] > 0 else None for m in moved]
    out["spanM"] = round(float(np.max(np.diff(supports))) if len(supports) > 1 else total, 1)
    out["clearSpanM"] = round(g.get("clearSpan", max((b - a for a, b, *_ in g.get("openings", [])), default=0.0)), 1)
    if g.get("foot"):
        out["footbridge"] = True
    return out


def _layer(tags: dict) -> int:
    try:
        return int(float(tags.get("layer", 0)))
    except (TypeError, ValueError):
        return 0


class Decks:
    """Deck profiles of all bridge ways in an area, the clearance they keep and their end pins."""

    def __init__(self, lines: list[dict], kind_of: Callable[[dict], tuple[str, float] | None], dtm: Grid,
                 clip, dsm: Surface | None, stats: Counter, curve_of: Callable[[dict], float] | None = None,
                 outlines: list[tuple[int, object, dict]] = (), water_areas: list = (),
                 under_height: Callable[[int, np.ndarray], np.ndarray | None] | None = None):
        """`outlines`: OSM bridge outlines (man_made=bridge) as (id, polygon in LV95, tags);
        `water_areas`: water polygons (LV95; rivers and lakes) the bridges may cross;
        `under_height(way id, points)`: the drawn height of a way below at its points (a first
        profile fit), None where it is drawn on the terrain."""
        self.dtm = dtm
        self.under_height = under_height
        self.curve_of = curve_of
        #: Ways crossing below a deck: (way id, point, the level the clearance was kept over).
        self.crossings: list[tuple[int, tuple[float, float], float]] = []
        self.water_areas = [w for w in water_areas if not w.is_empty]
        self.under: list = []
        self.member_keys: dict[int, set] = {}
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
        #: Ways below (not on a bridge) with their vertex keys: openings (point 5).
        self.under = [(u, cls, uhalf, {key(v) for v in line}, item["id"]) for (u, cls, uhalf), (item, line, _) in zip(under_lines, under)]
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
        for item, line, _ in bridges:
            self.member_keys[item["id"]] = {key(v) for v in line}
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
                    level = self._level_below(under[int(j)][0]["id"], np.array([[p.x, p.y]]))[0]
                    self.crossings.append((under[int(j)][0]["id"], (p.x, p.y), level))
                    need = level + CLEARANCE_M.get(ucls, 3.0)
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
                        deck = np.maximum(deck, need + CLEARANCE_SPARE_M - drop)
                        raised = True
            if raised:
                stats["bridges:raisedForClearance"] += 1
            self.profiles[item["id"]] = (ls, s, deck)
            for end, h in ((line[0], deck[0]), (line[-1], deck[-1])):
                k = key(end)
                self.pins[k] = max(self.pins.get(k, h), h)
        self._group([(item, line, cls, half) for item, line, cls, half, *_ in measured if item["id"] in self.profiles],
                    list(outlines), stats)
        self._structures(stats)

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
        # Extend the axis straight over members that reach past its ends, but only by the points
        # that lie beside it (within the deck's extent): a pavement fanning out into a street is
        # not deck (docs/domains/infrastructure.md 2.5).
        all_pts = np.vstack([_profile(np.asarray(self.profiles[m[0]["id"]][0].coords), STEP_M)[1] for m in members])
        if len(members) > 1:
            lm0, rm0 = self._extents(LineString(axis), members)
            for end, nxt, at_start in ((0, 1, True), (-1, -2, False)):
                u = axis[end] - axis[nxt]
                u = u / max(np.linalg.norm(u), 1e-9)
                rel = all_pts - axis[end]
                o = u[0] * rel[:, 1] - u[1] * rel[:, 0]  # positive left of the outward direction
                # Outward from the start the left side is the axis' right side.
                lo, hi = (-lm0 - 1.0, rm0 + 1.0) if at_start else (-rm0 - 1.0, lm0 + 1.0)
                beside = (o >= lo) & (o <= hi)
                ext = float(min(AXIS_EXTEND_M, max(0.0, np.max(rel[beside] @ u)))) if beside.any() else 0.0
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
        # Members that fan out past the ends do not widen the whole deck.
        lm, rm = self._extents(ax_ls, members)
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
            "classes": [m[2] for m in members],
            "memberTags": [m[0]["tags"] for m in members],
            "tags": {**main, **({k: v for k, v in outline[2].items() if k.startswith("bridge") or k in ("name", "covered")} if outline is not None else {})},
            "carries": sorted({m[0]["tags"].get("railway") or m[0]["tags"].get("highway") or "way" for m in members}),
            "axis": pts_ax,
            "heights": h,
            "leftM": round(lm, 2),
            "rightM": round(rm, 2),
        }

    def _extents(self, ax_ls: LineString, members: list[tuple]) -> tuple[float, float]:
        """Robust extents (90th percentile) of the members' decks left and right of an axis."""
        left, right = [], []
        for item, line, cls, half in members:
            ls = self.profiles[item["id"]][0]
            _, pts = _profile(np.asarray(ls.coords), STEP_M)
            t = shapely.line_locate_point(ax_ls, shapely.points(pts))
            q0 = shapely.get_coordinates(shapely.line_interpolate_point(ax_ls, np.maximum(t - 0.5, 0)))
            q1 = shapely.get_coordinates(shapely.line_interpolate_point(ax_ls, np.minimum(t + 0.5, ax_ls.length)))
            on = shapely.get_coordinates(shapely.line_interpolate_point(ax_ls, t))
            d = q1 - q0
            d = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
            o = d[:, 0] * (pts[:, 1] - on[:, 1]) - d[:, 1] * (pts[:, 0] - on[:, 0])
            within = (t > 0.5) & (t < ax_ls.length - 0.5)  # beside the axis, not past its ends
            if within.any():
                left.append(o[within] + half)
                right.append(half - o[within])
        if not left:
            return 2.0, 2.0
        return float(np.percentile(np.concatenate(left), 90)), float(np.percentile(np.concatenate(right), 90))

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


    def _structures(self, stats: Counter) -> None:
        """Point 5 of the module docstring: openings, supports and the ground under every bridge
        (point 6: footbridges)."""
        from shapely import STRtree

        tree = STRtree([u for u, *_ in self.under]) if self.under else None
        decks = [(gi, g) for gi, g in enumerate(self.groups)]
        kept = []
        for gi, g in decks:
            openings = self._openings(g, tree)
            openings = self._raise(g, openings, tree, stats)
            foot = all(_pedestrian(t) for t in g["memberTags"])
            family = family_of([t.get("railway") or t.get("highway") or "way" for t in g["memberTags"]], foot)
            if foot and not openings:
                stats["bridges:footbridgeOverNothing"] += 1
            length = float(np.sum(np.linalg.norm(np.diff(g["axis"], axis=0), axis=1)))
            # An opening under the whole structure: it runs along the feature (a boardwalk over a
            # river bank, a deck above a parallel street), not across it; piers stand in it.
            along = [o for o in openings if o[0] <= 0.5 and o[1] >= length - 0.5]
            if along:
                stats["bridges:along"] += 1
            crossing = [o for o in openings if o not in along]
            supports = place_supports(length, [(a, b, water) for a, b, _, _, water in crossing], SPAN_MAX_M[family])
            g["clearSpan"] = max((b - a for a, b, *_ in crossing), default=0.0)
            ground = self.dtm.sample(g["axis"][:, 0], g["axis"][:, 1])
            g["openings"] = openings
            g["supports"] = supports
            g["legs"] = self._legs(g, supports[1:-1], tree, stats)
            g["seats"] = [self._seat(g, end, tree, stats) for end in (0, 1)]
            g["depth"] = np.maximum(g["heights"] - ground, 0.0)
            g["family"] = family
            g["foot"] = foot
            for a, b, *_ in crossing:
                if a <= 0.5 or b >= length - 0.5:
                    stats["bridges:endInOpening"] += 1
            stats["bridges:openings"] += len(openings)
            stats["bridges:piers"] += max(0, len(supports) - 2)
            kept.append(g)
        self.groups = kept

    def _legs(self, g: dict, stations: list[float], tree, stats: Counter) -> dict:
        """`pier_legs` at each inner support: the drawn ways below the deck (carriageway or track
        plus PIER_WAY_MARGIN_M) its cross-section meets, out to a portal leg beyond the deck."""
        out: dict = {}
        if tree is None or not stations:
            return out
        axis, deck = g["axis"], g["heights"]
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(axis, axis=0), axis=1))])
        mine = set().union(*(self.member_keys.get(m, set()) for m in g["members"]))
        left, right = g["leftM"], g["rightM"]
        # Far enough beyond the deck edges that a way under it is measured whole (a motorway
        # passing obliquely), so a portal's leg lands beyond it, not on it.
        reach = PORTAL_REACH_M
        for x in stations:
            i = int(np.clip(np.searchsorted(s, x), 1, len(s) - 1))
            p = axis[i - 1] + (axis[i] - axis[i - 1]) * ((x - s[i - 1]) / max(s[i] - s[i - 1], 1e-9))
            d = axis[i] - axis[i - 1]
            d = d / max(float(np.linalg.norm(d)), 1e-9)
            nl = np.array([-d[1], d[0]])
            top = float(np.interp(x, s, deck))
            # The pier's footprint across: PIER_HALF_M either side of the station along the axis.
            taken = []
            for along in (-PIER_HALF_M, 0.0, PIER_HALF_M):
                c = p + d * along
                cut = LineString([c - nl * (right + reach), c + nl * (left + reach)])
                for j in tree.query(cut):
                    u, cls, uhalf, keys, wid = self.under[int(j)]
                    if keys & mine or cls in ("river", "stream"):
                        continue
                    hit = cut.intersection(u.buffer(uhalf + PIER_WAY_MARGIN_M))
                    if hit.is_empty:
                        continue
                    for part in getattr(hit, "geoms", [hit]):
                        q = np.asarray(part.coords)[:, :2]
                        t = (q - c) @ nl
                        on = u.interpolate(u.project(Point(*q.mean(axis=0))))
                        level = float(self._level_below(wid, np.array([[on.x, on.y]]))[0])
                        if top - level >= UNDER_M:
                            taken.append((float(t.min()), float(t.max())))
            legs = pier_legs(left, right, taken)
            if legs is not None:
                out[round(x, 2)] = legs
                stats["bridges:piersShifted" if len(legs) == 1 else "bridges:portals"] += 1
        return out

    def _seat(self, g: dict, end: int, tree, stats: Counter) -> tuple[float, float] | None:
        """Where the abutment at an end stands: (metres beyond the deck end, depth of the ground
        below the deck there); (0, 0) where it stands at the end as drawn; None where every seat
        within SEAT_MAX_M would stand on a drawn way below (no abutment)."""
        if tree is None:
            return 0.0, 0.0
        axis, deck = g["axis"], g["heights"]
        p, q = (axis[0], axis[1]) if end == 0 else (axis[-1], axis[-2])
        out = p - q
        out = out / max(float(np.linalg.norm(out)), 1e-9)
        nl = np.array([-out[1], out[0]])
        # Left and right of the axis's own direction (out of end 1, into end 0).
        a, b = (g["rightM"], g["leftM"]) if end == 0 else (g["leftM"], g["rightM"])
        top = float(deck[0] if end == 0 else deck[-1])
        mine = set().union(*(self.member_keys.get(m, set()) for m in g["members"]))

        def blocked(x: float) -> bool:
            c0, c1 = p + out * x, p + out * (x + ABUT_M)
            foot = Polygon([c0 + nl * (a + ABUT_SIDE_M), c1 + nl * (a + ABUT_SIDE_M), c1 - nl * (b + ABUT_SIDE_M), c0 - nl * (b + ABUT_SIDE_M)])
            for j in tree.query(foot):
                u, cls, uhalf, keys, wid = self.under[int(j)]
                if keys & mine or cls in ("river", "stream"):
                    continue
                hit = foot.intersection(u.buffer(uhalf + PIER_WAY_MARGIN_M))
                if hit.is_empty:
                    continue
                c = hit.representative_point()
                on = u.interpolate(u.project(c))
                if top - float(self._level_below(wid, np.array([[on.x, on.y]]))[0]) >= SEAT_UNDER_M:
                    return True
            return False

        for x in np.arange(0.0, SEAT_MAX_M + 1e-6, SEAT_STEP_M):
            if not blocked(float(x)):
                if x == 0:
                    return 0.0, 0.0
                c = p + out * (x + ABUT_M / 2)
                stats["bridges:seatsMoved"] += 1
                return float(x), max(0.0, top - float(self.dtm.sample(np.array([c[0]]), np.array([c[1]]))[0]))
        stats["bridges:seatsDropped"] += 1
        return None

    def _openings(self, g: dict, tree) -> list[tuple[float, float, float, str, bool]]:
        """Intervals along the axis that stay free (point 5): (from, to, the deepest the structure
        may reach below the deck there, kinds, water)."""
        axis, deck = g["axis"], g["heights"]
        n = len(axis)
        if n < 2:
            return []
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(axis, axis=0), axis=1))])
        d = np.gradient(axis, axis=0)
        d = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
        nl = np.column_stack([-d[:, 1], d[:, 0]])
        left, right = g["leftM"], g["rightM"]
        cuts = shapely.linestrings(np.stack([axis - nl * right, axis + nl * left], axis=1))
        strip = LineString(axis).buffer(max(left, right), cap_style="flat")
        ground = self.dtm.sample(axis[:, 0], axis[:, 1])
        mine = set().union(*(self.member_keys.get(m, set()) for m in g["members"]))
        limit = np.full(n, np.inf)
        kinds: list[set] = [set() for _ in range(n)]
        hit_any = np.zeros(n, bool)

        def mark(core: np.ndarray, hit: np.ndarray, level, kind: str) -> None:
            """`core`: stations whose cross-section meets the feature itself; `hit`: within its
            lateral clearance. A feature passes under only where the deck is well above it at the
            core (at least the free height, or 2 m): a way at grade beside an abutment or meeting
            the deck end is an approach, not an opening. The free height is measured from the
            feature's own level: beside it (the lateral clearance) from the level at the nearest
            station over it, not from a cut slope or a bank rising beside it."""
            level = np.broadcast_to(np.asarray(level, float), (n,))
            on = np.flatnonzero(core)
            if not len(on):
                return
            nearest = on[np.clip(np.searchsorted(on, np.arange(n)), 0, len(on) - 1)]
            before = on[np.clip(np.searchsorted(on, np.arange(n)) - 1, 0, len(on) - 1)]
            nearest = np.where(np.abs(before - np.arange(n)) < np.abs(nearest - np.arange(n)), before, nearest)
            level = np.where(core, level, level[nearest])
            room = deck - level
            if not (core & (room >= min(FREE_M[kind], 2.0))).any():
                return
            hit = hit & (room >= UNDER_M)
            np.minimum(limit, np.where(hit, room - FREE_M[kind], np.inf), out=limit)
            for i in np.flatnonzero(hit):
                kinds[i].add(kind)
            hit_any[:] |= hit

        ring = strip.buffer(WATER_LEVEL_M[1]).difference(strip.buffer(WATER_LEVEL_M[0]))
        half_gap = float(np.max(np.diff(s))) / 2 + 0.01
        for j in (tree.query(strip) if tree is not None else []):
            u, cls, uhalf, keys, wid = self.under[int(j)]
            if keys & mine:
                continue  # an approach, or a way meeting the bridge at its end
            if not u.intersects(strip):
                continue  # beside the bridge, not under it
            reach = LATERAL_M.get(cls, 1.0) if cls in ("rail", "tram") else uhalf + LATERAL_M.get(cls, 1.0)
            if cls in ("river", "stream"):
                level = self._water_level(u.intersection(ring), ground)
            else:
                # The way's drawn height under each station (its first profile fit).
                on_u = shapely.get_coordinates(shapely.line_interpolate_point(u, shapely.line_locate_point(u, shapely.points(axis))))
                level = self._level_below(wid, on_u)
            # A way square to the axis runs parallel to the cross-sections: between two of them it
            # meets none. Half a station's spacing either side, it meets the nearest.
            mark(shapely.intersects(cuts, u.buffer(half_gap)), shapely.intersects(cuts, u.buffer(max(reach, half_gap))), level, cls)
        for w in self.water_areas:
            if w.intersects(strip):
                level = self._water_level(w.intersection(ring), ground)
                mark(shapely.intersects(cuts, w), shapely.intersects(cuts, w.buffer(LATERAL_M["river"])), level, "river")
        # Lower bridge decks crossing below (stacked interchanges).
        for other in self.groups:
            if other is g or not LineString(other["axis"]).intersects(strip):
                continue
            o_ls = LineString(other["axis"])
            o_s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(other["axis"], axis=0), axis=1))])
            core = shapely.intersects(cuts, o_ls.buffer(max(other["leftM"], other["rightM"])))
            if not core.any():
                continue
            hit = shapely.intersects(cuts, o_ls.buffer(max(other["leftM"], other["rightM"]) + LATERAL_M["deck"]))
            t = shapely.line_locate_point(o_ls, shapely.points(axis))
            mark(core, hit, np.interp(t, o_s, other["heights"]), "deck")
        out = []
        idx = np.flatnonzero(hit_any)
        if not len(idx):
            return out
        breaks = np.flatnonzero(np.diff(idx) > 1)
        for a, b in zip(np.concatenate([[0], breaks + 1]), np.concatenate([breaks, [len(idx) - 1]])):
            i0, i1 = int(idx[a]), int(idx[b])
            ks = set().union(*kinds[i0:i1 + 1])
            water = ks <= {"river", "stream"}
            out.append((round(float(s[i0]) - 0.5, 2), round(float(s[i1]) + 0.5, 2),
                        round(float(np.min(limit[i0:i1 + 1])), 2), "+".join(sorted(ks)), water))
        return out

    def short_of(self, drawn: Callable[[int, np.ndarray], np.ndarray | None], tol: float = 0.05) -> int:
        """How many crossings below a deck are drawn higher than the level its clearance was kept
        over (the fit of the ways below moved once the bridges were in)."""
        out = 0
        for wid, p, level in self.crossings:
            h = drawn(wid, np.array([p]))
            if h is not None and float(h[0]) > level + tol:
                out += 1
        return out

    def _level_below(self, wid: int, pts: np.ndarray) -> np.ndarray:
        """Height of a way below at its points: as it is drawn (`under_height`); the terrain
        where it is not drawn. Not the terrain where it is: under a bridge the terrain model is
        often the embankment the bridge replaces (bridged over the underpass), metres above a
        street that runs below it in a cutting."""
        ground = self.dtm.sample(pts[:, 0], pts[:, 1])
        if self.under_height is None:
            return ground
        h = self.under_height(wid, pts)
        if h is None:
            return ground
        h = np.asarray(h, float)
        return np.where(np.isfinite(h), h, ground)

    def _raise(self, g: dict, openings: list, tree, stats: Counter) -> list:
        """Point 5: where an opening leaves less room than the slab, the deck rises over it (its
        member ways, and the ends their approaches ramp to), running out at the class's grade;
        more than RAISE_MAX_M is not plausible for a mapped bridge: the opening is recorded as
        data-limited instead. Openings under the whole structure (it runs along them) are not
        crossings and do not raise it."""
        axis = g["axis"]
        n = len(axis)
        if n < 2:
            return openings
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(axis, axis=0), axis=1))])
        length = float(s[-1])
        low = [o for o in openings if o[2] < SLAB_M and not (o[0] <= 0.5 and o[1] >= length - 0.5)]
        if not low:
            return openings
        grade = min(GRADE.get(c, 0.08) or 0.08 for c in g.get("classes", ["road"]))
        # The shape of the clearance raise: a crest of the class's vertical curve radius over the
        # opening, then its grade (a sharp knee would read as a vertical kink).
        radius = max((self.curve_of(t) for t in g.get("memberTags", [])), default=600.0) if self.curve_of else 600.0
        knee = grade * radius
        base = g["heights"].copy()
        total = np.zeros(n)
        first, out = low, openings
        # A raised deck reaches over more of a feature's lateral clearance (the opening widens
        # to stations lower down its ramp): again, a few times.
        for _ in range(RAISE_ROUNDS):
            need = np.zeros(n)
            for a, b, d, *_ in low:
                dist = np.maximum(np.maximum(a - s, s - b), 0.0)
                drop = np.where(dist < knee, dist ** 2 / (2 * radius), grade * dist - grade * knee / 2)
                need = np.maximum(need, np.maximum(SLAB_M - d - drop, 0.0))
            total = total + need
            if float(total.max()) > RAISE_MAX_M:
                g["heights"] = base
                stats["bridges:dataLimited"] += 1
                g["limited"] = {(o[0], o[1]) for o in first}
                return openings
            g["heights"] = base + total
            out = self._openings(g, tree)
            low = [o for o in out if o[2] < SLAB_M - 0.01 and not (o[0] <= 0.5 and o[1] >= length - 0.5)]
            if not low:
                break
        ax_ls = LineString(axis)
        for m in g["members"]:
            if m not in self.profiles:
                continue
            ls, sm, deck = self.profiles[m]
            pts = shapely.line_interpolate_point(ls, sm)
            add = np.interp(shapely.line_locate_point(ax_ls, pts), s, total)
            self.profiles[m] = (ls, sm, deck + add)
            for end, h in ((ls.coords[0], deck[0] + add[0]), (ls.coords[-1], deck[-1] + add[-1])):
                k = key(end)
                self.pins[k] = max(self.pins.get(k, h), h)
        stats["bridges:raisedForOpenings"] += 1
        return out

    def _water_level(self, near, ground: np.ndarray) -> np.ndarray | float:
        """The water level beside a bridge: the terrain model (which has the water surface) on the
        water just up- and downstream of the deck (WATER_LEVEL_M), a low percentile; under the
        deck itself the terrain is interpolated between the banks and says nothing."""
        if near is None or near.is_empty:
            return ground
        if near.geom_type in ("LineString", "MultiLineString"):
            pts = np.vstack([np.asarray(g.coords)[:, :2] for g in getattr(near, "geoms", [near]) if not g.is_empty])
        else:
            x0, y0, x1, y1 = near.bounds
            xs, ys = np.meshgrid(np.arange(x0, x1, 1.0), np.arange(y0, y1, 1.0))
            xs, ys = xs.ravel(), ys.ravel()
            inside = shapely.contains_xy(near, xs, ys)
            pts = np.column_stack([xs[inside], ys[inside]])
        if len(pts) < 2:
            return ground
        return min(float(np.percentile(self.dtm.sample(pts[:, 0], pts[:, 1]), 20)), float(np.min(ground)))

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
