"""Tunnel portals (docs/domains/infrastructure.md part 3).

A way tagged tunnel=yes is not drawn (ways.py); where it meets the open, a railway or road comes
out of the hillside. Without a structure that is a slot cut into the terrain. Every tunnel mouth
gets a portal, the same way everywhere:

1. Mouths: an end of a tunnel=yes way (a railway, or a road that is not a path) that is a node of a
   drawn way of the same family, inside the area. Mouths of tunnel ways side by side (two tracks,
   two carriageways of one bore: within GROUP_M, facing the same way) are one portal.
2. The approach's terrain carve (ways.Carver.road `stop`) ends PORTAL_CARVE_M behind the mouth on
   a plane square to the line: the portal face stands at the mouth, its cap covers the strip
   behind it, so the terrain meets the structure instead of falling into a pit.
3. The portal: a headwall square to the axis with the opening (clear width and height per
   class, OPENING), out to the wing walls; its top is one straight coping COVER_M above the
   opening (the hillside behind it over the opening, between COVER_MIN_M and COVER_MAX_M). Wing
   walls on both sides retain the cut: they leave the headwall inside the edge of the approach's
   flat carve (WING_OFFSET_M beyond the carved half width) and angle back into the slope by
   WING_FLARE_DEG along the approach, until the ground outside them is less than WING_MIN_M above
   the way (at most WING_MAX_M); their top slopes from the coping down to WING_MIN_M at their end.
   They are WING_THICK_M thick at the top, battered out to two terrain cells at the foot (hidden
   in the ground behind). Neither the headwall nor a wing stands in another drawn way (its width
   plus WALL_CLEAR_M): the headwall leaves a gap there, a wing ends before it. On a side without a
   wing the headwall ends 1 m beyond the opening.
4. The terrain: in front of a wing wall and under its foot, the ground is lowered to the way (no
   hillside pokes through the wall); behind it, the ground the approach's carve took away is put
   back, so the wall holds the hillside. Behind and above every wall the ground is then cut down
   to the wall's top, rising from it at CUT_SLOPE (within CUT_REACH_M): the hillside meets the
   coping instead of the wall reaching up to the hillside, and beyond a wing's end it slopes up
   from the wall's last top. In the lined bore (BORE_M, and a cell beyond) the ground goes under
   the floor, so none shows inside the opening; the generator's cap covers it up to the coping.
   Beside it the ground stands at least at the coping, falling away beyond the bore at CUT_SLOPE. None of this touches ground within OTHER_WAY_M of another drawn
   way.

The feature (domain `portals`, a point at the mouth on the formation, yaw into the tunnel)
carries the measured layout; rules/road-structures.yaml chooses the portal type and the
tunnel-portal generator (generators/roads/tunnel.ts) draws it.
"""

from __future__ import annotations

import math
from collections import Counter

import numpy as np
from shapely import contains_xy
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

from .buildings import seed_of

#: The approach's carve runs this far behind the mouth, under the portal's cap (m).
PORTAL_CARVE_M = 2.5
#: Mouths of tunnel ways this close and facing the same way are one portal (m).
GROUP_M = 9.0
#: Clear opening per way: width (m) and height above the formation (m).
OPENING = {
    "rail": (4.8, 6.0), "metre": (4.2, 5.0), "tram": (4.0, 4.8), "subway": (4.4, 4.6),
    "road": (1.0, 4.8),  # roads: the carriageway plus 1 m each side
}
#: Cover of the headwall's coping over the opening's crown: the hillside behind it, within these (m).
COVER_MIN_M = 2.0
COVER_MAX_M = 4.0
#: Headwall: lateral step of the listed top (m).
FACE_STEP_M = 1.0
#: Half width the approach's carve keeps flat: ways.Carver.road shoulder = half + step + 0.3; the
#: wing walls stand this much inside it, beyond the way's carved half width (m).
WING_OFFSET_M = 2.0
#: Rail ways are carved this half width (ways.py).
RAIL_CARVE_HALF_M = 2.2
#: Wing walls: angle away from the axis, step, top at their end above the way, longest wall (m).
WING_FLARE_DEG = 30.0
WING_STEP_M = 1.0
WING_MIN_M = 0.6
WING_MAX_M = 20.0
#: Thickness of the walls at the top (m); a wing is battered out to two terrain cells at its foot, so
#: the ramp from the lowered ground up to the retained ground lies inside it.
WING_THICK_M = 0.8
#: The ground behind and above a wall is cut down to its top, rising from it this steeply (rise per
#: metre), within this distance of the mouth (m).
CUT_SLOPE = 1.5
CUT_REACH_M = 40.0
#: The generator lines the bore this far in and closes it there with a dark plane; its cap covers it
#: two terrain cells further (m).
BORE_M = 6.0
#: In front of the opening, across its width, the ground stays down at the way for this far from the
#: face, then may rise at CUT_SLOPE, out to APRON_REACH_M (ground left between the tracks of a
#: several-track mouth would otherwise stand up into the opening) (m).
APRON_M = 3.0
APRON_REACH_M = 20.0
#: Ground the portal puts back stays this far from any other drawn way (m).
OTHER_WAY_M = 8.0
#: Walls (face, wings) keep this clear of the drawn width of any other way (m).
WALL_CLEAR_M = 0.3
#: Tunnel kinds that get a portal (avalanche galleries, culverts and passages under buildings do not).
TUNNELS = {"yes"}
PATHS = {"path", "footway", "steps", "bridleway", "cycleway"}
RAILWAYS = {"rail", "narrow_gauge", "light_rail", "tram", "funicular", "monorail", "subway"}


def family(tags: dict) -> str | None:
    """'rail' or 'road' for a way that can have a portal, else None."""
    if tags.get("railway") in RAILWAYS and tags.get("service") != "yard":
        return "rail"
    hw = tags.get("highway")
    if hw and hw not in PATHS and tags.get("area") != "yes":
        return "road"
    return None


def _is_tunnel(tags: dict) -> bool:
    return tags.get("tunnel") in TUNNELS


def mouth_points(osm_data: dict) -> list[tuple[np.ndarray, np.ndarray, dict, int, int]]:
    """Tunnel mouths in LV95: (point, unit direction into the tunnel, tunnel tags, way id, end
    index), where an end of a tunnel way is a node of a way of its family that is not a tunnel."""
    open_nodes: dict[str, set] = {"rail": set(), "road": set()}
    for item in osm_data["lines"]:
        fam = family(item["tags"])
        if fam and not _is_tunnel(item["tags"]) and item["tags"].get("covered") != "yes":
            open_nodes[fam].update((round(p[0], 2), round(p[1], 2)) for p in item["line"])
    out = []
    for item in osm_data["lines"]:
        t, line = item["tags"], np.asarray(item["line"], float)[:, :2] if len(item["line"]) > 1 else None
        fam = family(t)
        if line is None or not fam or not _is_tunnel(t):
            continue
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
        for e in (0, -1):
            p = line[e]
            if (round(p[0], 2), round(p[1], 2)) not in open_nodes[fam]:
                continue
            # Direction into the tunnel: towards the line 5 m in (or its other end).
            reach = min(5.0, float(s[-1]))
            if reach < 0.5:
                continue
            q = np.array([np.interp(reach if e == 0 else s[-1] - reach, s, line[:, 0]), np.interp(reach if e == 0 else s[-1] - reach, s, line[:, 1])])
            d = q - p
            out.append((p, d / max(float(np.linalg.norm(d)), 1e-9), t, int(item["id"]), e))
    return out


def carve_stops(mouths: list, pts: np.ndarray, tol: float = 0.5) -> tuple[float | None, float | None]:
    """For ways.Carver.road: PORTAL_CARVE_M at an end of `pts` (LV95) that is a tunnel mouth."""
    def at_mouth(p) -> bool:
        return any(abs(m[0][0] - p[0]) < tol and abs(m[0][1] - p[1]) < tol for m in mouths)
    return (PORTAL_CARVE_M if at_mouth(pts[0]) else None, PORTAL_CARVE_M if at_mouth(pts[-1]) else None)


def opening_of(tags: dict, region: str | None = None) -> tuple[float, float]:
    """Clear width and height (m) of the opening one way needs."""
    rw = tags.get("railway")
    if rw:
        if rw == "tram":
            return OPENING["tram"]
        if rw in ("subway", "light_rail", "monorail"):
            return OPENING["subway"]
        try:
            gauge = float(str(tags.get("gauge", "")).split(";")[0])
        except ValueError:
            gauge = None
        narrow = rw == "narrow_gauge" or (gauge is not None and gauge < 1435) or (gauge is None and region in ("grisons", "engadin", "val-muestair"))
        return OPENING["metre"] if narrow else OPENING["rail"]
    from .ways import DEFAULT_WIDTH, num

    w = num(tags.get("width")) or DEFAULT_WIDTH.get(tags.get("highway"), 4.0)
    if (lanes := num(tags.get("lanes"))) and not num(tags.get("width")):
        w = max(w, lanes * 3.1)
    return w + 2 * OPENING["road"][0], OPENING["road"][1]


def group(mouths: list) -> list[list]:
    """Mouths of one bore: within GROUP_M of each other and facing the same way (greedy)."""
    groups: list[list] = []
    for m in mouths:
        for g in groups:
            if any(float(np.linalg.norm(m[0] - o[0])) < GROUP_M and float(m[1] @ o[1]) > 0.94 for o in g):
                g.append(m)
                break
        else:
            groups.append([m])
    return groups


def extract(area, osm_data: dict, dtm, base_m: float, way_feats: list[dict], clip, original: np.ndarray) -> tuple[list[dict], list[dict], Counter]:
    """Portal features at every tunnel mouth (module docstring). `dtm`: the terrain after carving
    (the ground outside the wing walls is put back to `original`, the terrain before carving);
    `way_feats`: the drawn roads and railways (their end heights are the formation)."""
    stats: Counter = Counter()
    unplaced: list[dict] = []
    e_0, n_0 = area.origin
    ends = []  # drawn way ends: (LV95 point, height)
    for f in way_feats:
        if f["domain"] not in ("roads", "rail") or len(f.get("line") or []) < 2:
            continue
        ax, ay, az = f["at"]
        for p in (f["line"][0], f["line"][-1]):
            ends.append((np.array([e_0 + ax + p[0], n_0 - (az + p[2])]), base_m + ay + p[1]))
    inner = clip.buffer(-5.0)
    from .ways import DEFAULT_WIDTH

    lines = []  # drawn ways: (LV95 line, heights, domain, half width)
    for f in way_feats:
        if f["domain"] not in ("roads", "rail") or len(f.get("line") or []) < 2:
            continue
        ax, ay, az = f["at"]
        lines.append((np.array([[e_0 + ax + p[0], n_0 - (az + p[2])] for p in f["line"]]), np.array([base_m + ay + p[1] for p in f["line"]]), f["domain"],
                      RAIL_CARVE_HALF_M if f["domain"] == "rail" else (f["inputs"].get("widthM") or DEFAULT_WIDTH.get((f["inputs"].get("osm") or {}).get("highway"), 4.0)) / 2))
    feats = []
    for g in group([m for m in mouth_points(osm_data) if inner.contains(Point(*m[0]))]):
        heights = [h for m in g for q, h in ends if float(np.linalg.norm(q - m[0])) < 0.6]
        fid = "pt:" + "+".join(f"{m[3]}:{0 if m[4] == 0 else 1}" for m in g)
        if not heights:
            stats["portals:noWay"] += 1
            unplaced.append({"fid": fid, "domain": "portals", "reason": "no drawn way ends at the tunnel mouth"})
            continue
        d = np.mean([m[1] for m in g], axis=0)
        d /= max(float(np.linalg.norm(d)), 1e-9)
        left = np.array([-d[1], d[0]])
        centre = np.mean([m[0] for m in g], axis=0)
        offs = [float((m[0] - centre) @ left) for m in g]
        widths = [opening_of(m[2], area.region) for m in g]
        lo = min(o - w / 2 for o, (w, _) in zip(offs, widths))
        hi = max(o + w / 2 for o, (w, _) in zip(offs, widths))
        half_open, mid = (hi - lo) / 2, (hi + lo) / 2
        # The approach's carved half width (ways.py), beyond the outermost way.
        carve = [RAIL_CARVE_HALF_M if family(m[2]) == "rail" else w / 2 - OPENING["road"][0] for m, (w, _) in zip(g, widths)]
        reach = max(max(o + c for o, c in zip(offs, carve)) - mid, mid - min(o - c for o, c in zip(offs, carve)))
        centre = centre + left * mid
        clear_h = max(h for _, h in widths)
        z0 = float(np.min(heights))
        # Ground near other drawn ways (not the approach) is left as their carve made it.
        near = [x for x in lines if float(np.min(np.linalg.norm(x[0] - centre, axis=1))) < 80.0]
        chain = _approach(near, [m[0] for m in g])
        others = [x for i, x in enumerate(near) if i not in chain]
        keep = unary_union([LineString(x[0]).buffer(OTHER_WAY_M) for x in others]) if others else None
        # In front of the opening only ways that pass outside it are kept (the other tracks of a
        # several-track mouth run through it).
        outside = [x for x in others if LineString(x[0]).distance(Point(*centre)) > half_open + 1.0]
        keep_apron = unary_union([LineString(x[0]).buffer(OTHER_WAY_M) for x in outside]) if outside else None
        # No wall stands in another drawn way.
        blocked = unary_union([LineString(x[0]).buffer(x[3] + WALL_CLEAR_M) for x in others]) if others else None
        # The approach's formation along the axis (station out of the tunnel): the floor of the cut.
        prof = sorted((float((centre - q) @ d), float(h)) for i in chain for q, h in zip(near[i][0], near[i][1]))
        floor = (np.array([p[0] for p in prof]), np.array([p[1] for p in prof])) if prof else None
        feats.append(_portal(fid, g, centre, d, left, half_open, reach + WING_OFFSET_M, clear_h, z0, dtm, original, keep, blocked, floor, e_0, n_0, base_m, area, stats, keep_apron))
        stats["portals"] += 1
        stats[f"portals:{family(g[0][2])}"] += 1
    return feats, unplaced, stats


def _approach(lines: list, mouths: list[np.ndarray], tol: float = 0.6) -> set[int]:
    """Indices of `lines` ((LV95 line, heights, domain, ...)) that carry the way out of the mouths: those
    ending at a mouth, and their continuations (a line of the same domain that alone meets the
    chain's far end)."""
    def touches(ln, p) -> list[int]:
        return [k for k in (0, -1) if float(np.linalg.norm(ln[k] - p)) < tol]

    chain: set[int] = set()
    todo = []
    for i, (ln, _, dom, *_) in enumerate(lines):
        for p in mouths:
            for k in touches(ln, p):
                chain.add(i)
                todo.append((ln[-1] if k == 0 else ln[0], dom))
    while todo:
        p, dom = todo.pop()
        hits = [(i, touches(ln, p)) for i, (ln, _, d, *_) in enumerate(lines) if i not in chain and touches(ln, p)]
        if len(hits) == 1 and lines[hits[0][0]][2] == dom:
            i, (k, *_) = hits[0]
            chain.add(i)
            todo.append((lines[i][0][-1] if k == 0 else lines[i][0][0], dom))
    return chain


def _cells(dtm, ring: list[np.ndarray], keep=None):
    """Row and column slices of the terrain grid around `ring` (LV95) and the mask of its cells
    inside the ring and outside `keep` (a shapely geometry, or None); None when nothing is inside."""
    from shapely import contains_xy
    from shapely.geometry import Polygon

    poly = Polygon([tuple(p) for p in ring])
    if not poly.is_valid or poly.area < 1.0:
        return None
    e0, n0, e1, n1 = poly.bounds
    c0 = max(0, int((e0 - dtm.e0) / dtm.step)); c1 = min(dtm.h.shape[1] - 1, int(math.ceil((e1 - dtm.e0) / dtm.step)))
    r0 = max(0, int((dtm.n1 - n1) / dtm.step)); r1 = min(dtm.h.shape[0] - 1, int(math.ceil((dtm.n1 - n0) / dtm.step)))
    if c1 < c0 or r1 < r0:
        return None
    ee, nn = np.meshgrid(dtm.e0 + np.arange(c0, c1 + 1) * dtm.step, dtm.n1 - np.arange(r0, r1 + 1) * dtm.step)
    inside = contains_xy(poly, ee, nn)
    if keep is not None:
        inside &= ~contains_xy(keep, ee, nn)
    return (slice(r0, r1 + 1), slice(c0, c1 + 1)), inside


def _restore(dtm, original: np.ndarray, ring: list[np.ndarray], keep=None) -> int:
    """Puts the terrain inside `ring` (LV95) back to `original` where that is higher: the hillside
    a wing wall retains. Returns the cells changed."""
    got = _cells(dtm, ring, keep)
    if got is None:
        return 0
    win, inside = got
    sub, org = dtm.h[win], original[win]
    up = inside & (org > sub)
    sub[up] = org[up]
    return int(up.sum())


def _lower(dtm, ring: list[np.ndarray], floor, keep=None) -> int:
    """Lowers the terrain inside `ring` (LV95) to `floor(e, n)` (heights for arrays of cell
    centres) where it is higher: the cut in front of a wing wall and the ground under it. Returns
    the cells changed."""
    got = _cells(dtm, ring, keep)
    if got is None:
        return 0
    win, inside = got
    sub = dtm.h[win]
    ee, nn = np.meshgrid(dtm.e0 + np.arange(win[1].start, win[1].stop) * dtm.step, dtm.n1 - np.arange(win[0].start, win[0].stop) * dtm.step)
    fl = floor(ee, nn)
    down = inside & (sub > fl)
    sub[down] = fl[down]
    return int(down.sum())


def _cut(dtm, centre, d, left, z0, head_top, half_face, wings, keep=None, half_open=0.0, clear_h=0.0, keep_bore=None) -> int:
    """Cuts the ground behind and above the walls down to their tops, rising from them at
    CUT_SLOPE (point 4). `wings`: (start, direction along, outward normal, length, top at start,
    top at end, foot thickness) per wing. `keep_bore`: what the bore leaves alone (other ways
    running through the opening may lie in it). Returns the cells changed."""
    r = CUT_REACH_M
    ring = [centre + d * r + left * r, centre + d * r - left * r, centre - d * r - left * r, centre - d * r + left * r]
    got = _cells(dtm, ring, keep)
    if got is None:
        return 0
    win, inside = got
    ee, nn = np.meshgrid(dtm.e0 + np.arange(win[1].start, win[1].stop) * dtm.step, dtm.n1 - np.arange(win[0].start, win[0].stop) * dtm.step)
    px, py = ee - centre[0], nn - centre[1]
    limit = np.full(ee.shape, np.inf)
    # Behind the headwall (into the hill): its coping, then up at CUT_SLOPE behind the cap and
    # beyond its ends.
    back = px * d[0] + py * d[1]
    lat = np.abs(px * left[0] + py * left[1])
    behind = back >= 0
    lim = head_top + CUT_SLOPE * (np.maximum(back - PORTAL_CARVE_M - 1.0, 0) + np.maximum(lat - half_face, 0))
    limit = np.where(behind, np.minimum(limit, lim), limit)
    for start, along, out_n, length, t0, t1, foot in wings:
        qx, qy = ee - start[0], nn - start[1]
        a = qx * along[0] + qy * along[1]
        o = qx * out_n[0] + qy * out_n[1]
        ac = np.clip(a, 0, length)
        top = t0 + (t1 - t0) * (ac / max(length, 1e-9))
        lim = top + CUT_SLOPE * (np.maximum(o - foot, 0) + np.abs(a - ac))
        limit = np.where(o > 0, np.minimum(limit, lim), limit)
    sub = dtm.h[win]
    down = inside & (sub > z0 + limit)
    sub[down] = (z0 + limit)[down]
    # The lined bore, out to a cell beyond its dark end: no ground in it (it would show inside the
    # opening); it goes under the floor, and the generator's cap covers the bore and that cell up to
    # the coping. Beside it the ground stands at least at the coping, falling away beyond the bore at
    # CUT_SLOPE.
    bore = behind & (back <= BORE_M + dtm.step) & (lat <= half_open + dtm.step)
    in_bore = _cells(dtm, ring, keep_bore)
    under = in_bore[1] & bore & (sub > z0 - 0.3)
    sub[under] = z0 - 0.3
    fill = head_top - CUT_SLOPE * (np.maximum(back - BORE_M, 0) + np.maximum(lat - half_face, 0))
    up = inside & behind & ~bore & (sub < z0 + fill)
    sub[up] = (z0 + fill)[up]
    return int(down.sum() + up.sum() + under.sum())


def _portal(fid, g, centre, d, left, half_open, wing_off, clear_h, z0, dtm, original, keep, blocked, floor, e_0, n_0, base_m, area, stats, keep_apron=None) -> dict:
    cell = float(dtm.step)
    # Headwall: out to the back of the wing walls' tops; one straight coping over the opening by the
    # hillside behind it, within COVER_MIN_M..COVER_MAX_M.
    half_face = wing_off + WING_THICK_M
    n_face = int(math.ceil(2 * half_face / FACE_STEP_M))
    half_face = n_face * FACE_STEP_M / 2
    offs = np.linspace(-half_face, half_face, n_face + 1)
    back = centre + d * (PORTAL_CARVE_M + 1.0)
    over = np.linspace(-half_open, half_open, 5)
    hill = float(np.median(dtm.sample(back[0] + left[0] * over, back[1] + left[1] * over))) - z0
    head_top = clear_h + float(np.clip(hill - clear_h, COVER_MIN_M, COVER_MAX_M))
    top = np.full(len(offs), round(head_top, 2))
    if blocked is not None:
        # The headwall stops short of another way: no wall there (-1).
        front = centre[None, :] + left[None, :] * offs[:, None]
        hit = contains_xy(blocked, front[:, 0], front[:, 1]) & (np.abs(offs) > half_open + 0.5)
        top = np.where(hit, -1.0, top)
    wings, cut_wings = [], []
    flare = math.radians(WING_FLARE_DEG)
    foot_w = 2 * cell

    def floor_at(ee, nn):
        # The approach's formation at the cell's station; never above the mouth's.
        if floor is None:
            return np.full(ee.shape, z0)
        st = (centre[0] - ee) * d[0] + (centre[1] - nn) * d[1]
        return np.minimum(np.interp(st, floor[0], floor[1]), z0 + np.maximum(st, 0) * 0.12)

    orig = type(dtm)(dtm.e0, dtm.n1, dtm.step, original) if hasattr(dtm, "n1") else dtm
    for side in (1, -1):
        # From the headwall inside the approach's flat carve, out along the approach, angled back
        # into the slope, as long as the ground outside it (before the carve) stands above the way.
        start = centre + left * side * wing_off
        w_dir = -d * math.cos(flare) + left * side * math.sin(flare)
        out_n = left * side * math.cos(flare) + d * math.sin(flare)  # away from the way
        n = 1
        for s in np.arange(WING_STEP_M, WING_MAX_M + 1e-6, WING_STEP_M):
            q = start + w_dir * s + out_n * (foot_w + 0.5)
            if float(orig.sample(np.array([q[0]]), np.array([q[1]]))[0]) - z0 < WING_MIN_M:
                break
            if blocked is not None:
                a0 = start + w_dir * (s - WING_STEP_M)
                foot = Polygon([a0, a0 + w_dir * WING_STEP_M, a0 + w_dir * WING_STEP_M + out_n * foot_w, a0 + out_n * foot_w])
                if foot.intersects(blocked):
                    break
            n += 1
        t0 = head_top if top[0 if side == -1 else -1] >= 0 else WING_MIN_M
        if blocked is not None and n == 1:
            tops = []
        else:
            length = (n - 1) * WING_STEP_M
            tops = [round(t0 + (WING_MIN_M - t0) * (i * WING_STEP_M / max(length, 1e-9)), 2) for i in range(n)] if n > 1 else []
        wings.append(tops)
        if len(tops) > 1:
            length = (len(tops) - 1) * WING_STEP_M
            end = start + w_dir * length
            cut_wings.append((start, w_dir, out_n, length, tops[0], tops[-1], foot_w))
            # The cut in front of the wall and the ground under its foot, down to the way; behind
            # it, the hillside the approach's carve took away. Both from the headwall's back.
            foot = centre - d * length * math.cos(flare) + left * side * (wing_off - WING_OFFSET_M)
            behind = d * cell
            stats["portals:cellsLowered"] += _lower(dtm, [centre + left * side * (wing_off - WING_OFFSET_M) + behind, foot, end + out_n * cell, start + out_n * cell + behind], floor_at, keep)
            stats["portals:cellsRetained"] += _restore(dtm, original, [start + out_n * cell + behind, end + out_n * cell, end + out_n * (cell + 6.0), start + out_n * (cell + 6.0) + behind], keep)
    for side, tops in zip((1, -1), wings):
        if not tops:
            # No wing on this side (the ground falls away, or another way): the headwall ends 1 m
            # beyond the opening instead of standing out over the slope.
            top = np.where(side * offs > half_open + 1.0, -1.0, top)
    # The apron: no ground standing up in front of the opening.
    def apron_at(ee, nn):
        st = (centre[0] - ee) * d[0] + (centre[1] - nn) * d[1]
        return floor_at(ee, nn) + CUT_SLOPE * np.maximum(st - APRON_M, 0)

    reach, wide = d * APRON_REACH_M, left * (half_open + cell)
    stats["portals:cellsLowered"] += _lower(dtm, [centre + wide + d * cell, centre - wide + d * cell, centre - wide - reach, centre + wide - reach], apron_at, keep_apron)
    stats["portals:cellsCut"] += _cut(dtm, centre, d, left, z0, head_top, half_face, cut_wings, keep, half_open, clear_h, keep_apron)
    at = [round(float(centre[0] - e_0), 2), round(float(z0 - base_m), 2), round(float(-(centre[1] - n_0)), 2)]
    # Yaw: the local frame has x east and z south; +x of the portal points into the tunnel.
    yaw = math.atan2(d[1], d[0])
    tags = dict(g[0][2])
    return {
        "fid": fid,
        "domain": "portals",
        "source": {"osm": "+".join(f"way/{m[3]}" for m in g)},
        "seed": seed_of(fid),
        "at": at,
        "yaw": round(yaw, 4),
        "anchor": {"type": "point", "at": [0, 0], "heading": 0},
        "inputs": {
            "region": area.region,
            "canton": area.canton,
            "elevationM": round(z0, 1),
            "osm": {k: tags[k] for k in ("tunnel", "railway", "highway", "name", "gauge", "layer") if k in tags},
            "portal": True,
            "ways": len(g),
            "openingM": round(2 * half_open, 2),
            "clearM": round(clear_h, 2),
            "faceStepM": FACE_STEP_M,
            "faceTopM": [round(float(x), 2) for x in top],
            "capM": PORTAL_CARVE_M,
            "boreM": BORE_M,
            "wingOffsetM": round(wing_off, 2),
            "wingThickM": WING_THICK_M,
            "wingFootM": round(foot_w, 2),
            "wingFlareDeg": WING_FLARE_DEG,
            "wingStepM": WING_STEP_M,
            "wingTopM": wings,
        },
    }
