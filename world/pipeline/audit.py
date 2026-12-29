"""Checks every built area against the rules the pipeline is meant to keep, so a fix is measured
across Switzerland instead of at the place someone looked.

    python -m pipeline.audit [area ...]      (default: every area in out/)

- clearance: where a bridge crosses a way that is not on a bridge, the deck is at least the
  minimum for that way above it (bridges.CLEARANCE_M; crossings at a shared node are approaches).
- curvature: railways and roads keep their vertical curve radius (profiles.CURVE_R_M); measured
  every 2 m along each drawn way.
- grade: no railway or road is steeper over 10 m than its class allows (profiles.MAX_GRADE) or,
  where steeper, than its own climb over 60 m (profiles.allowed_grade).
- joints: where two ways continue each other (a shared end, nearly straight on), the grade does
  not jump: the change over the 4 m either side keeps the curve radius.
- terrain: no railway or road (not on a bridge) more than 3 m under the terrain over 20 m, except
  near a tunnel portal; lines far above it are counted.
- align (docs/domains/infrastructure.md, part 1): every road, railway and tram line (horizontal)
  turns no tighter than its class floor (`align:sharp`, failed) and, outside hairpins, its design
  minimum (`align:tight`, counted); where two ways continue each other (railways and trams: also
  a turnout and its through track) the direction does not jump (`align:kinked`, failed); the
  drawn line stays within its class corridor of the OSM line, or the corridor widened for the
  class floor (`align:widened`, counted), never further (`align:offset`, failed; facades.py may
  move a street towards the middle between its facades: `align:offset-facades`, counted).
- bridges (docs/domains/infrastructure.md, part 2): no pier inside an opening the bridge crosses
  (`bridges:pier-in-opening`; river piers in water wider than the longest span and openings
  the structure runs along are counted), no opening without its free height even for the
  thinnest slab (`bridges:closed`; where the deck would have to rise more than
  bridges.RAISE_MAX_M: `bridges:closed-data`, counted), the deck within the footprint of its
  member ways or its OSM outline (`bridges:off-footprint`), no span longer than the chosen form carries (`bridges:span`, needs
  placements.json), no prop (a point feature) on a deck below or above its surface
  (`bridges:prop-off-deck`); a deck end inside an opening (a bridge mapped too short) is counted
  (`bridges:end-in-opening`). Pier, opening and span checks need the layout in the inputs
  (`supportsM`).
- buildings: no building stands in a drawn road or railway (its centre line widened by its width;
  bridges and tunnels excluded). A conflict is an overlap of more than 2 m² and 5 % of the
  footprint; reported per way class.
- street: in a drawn road (not a path, bridge or tunnel) and between its edge and the facades along
  it (the street space, where the pavement or forecourt is drawn), the built terrain does not rise
  more than STREET_BANK_M above the road (it would show through); 4 m or more of it is
  `street:through` (in the road) or `street:bank` (beside it, up to the facades).

Ways the rules do not model (rules/roads.yaml `none`: pedestrian ways; absent from
placements.json) are left out, unless --all-ways.

Prints a summary per area and the worst cases (fid, place in local coordinates), and exits with 1
when any check fails.
"""

from __future__ import annotations

import argparse
import functools
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import LineString, Point

from . import alignment, bridges, profiles

OUT = Path(__file__).resolve().parents[1] / "out"
PATHS = {"path", "footway", "steps", "bridleway", "cycleway"}
BURIED_M = 3.0
FLOATING_M = 6.0
PORTAL_REACH_M = 150.0
#: Terrain more than this above the road, in the road or the street space up to the facades, shows
#: through the road or the pavement (m).
STREET_BANK_M = 0.3


def _lines(area: str):
    doc = json.loads((OUT / area / "features.json").read_text(encoding="utf-8"))
    feats = doc["features"] if isinstance(doc, dict) else doc
    for f in feats:
        if f["domain"] not in ("roads", "rail", "waterways") or len(f.get("line") or []) < 2:
            continue
        ax, ay, az = f["at"]
        pts = np.array([[ax + p[0], az + p[2], ay + p[1]] for p in f["line"]])
        yield f, pts


def _clearance_class(f: dict) -> str:
    osm = f["inputs"].get("osm", {})
    if f["domain"] == "rail":
        return "rail"
    if f["domain"] == "waterways":
        return "river" if osm.get("waterway") in ("river", "canal") else "stream"
    hw = osm.get("highway")
    return "path" if hw in PATHS else "minor" if hw in ("track", "service") else "road"


def _curve_class(f: dict) -> str | None:
    osm = f["inputs"].get("osm", {})
    if f["domain"] == "rail":
        rw = osm.get("railway")
        if rw == "tram":
            return None
        return "funicular" if rw == "funicular" else "rack" if osm.get("rack") not in (None, "no") else "rail"
    if f["domain"] == "roads":
        hw = osm.get("highway")
        return None if hw in PATHS else (hw if hw in profiles.CURVE_R_M else "road")
    return None


def _height(ls: LineString, p: Point) -> float:
    return ls.interpolate(ls.project(p)).z


def _drawn(area: str) -> set[str] | None:
    """Fids of the ways the rules model (placements.json; a `none` way is not placed), or None."""
    path = OUT / area / "placements.json"
    if not path.exists():
        return None
    doc = json.loads(path.read_text(encoding="utf-8"))
    return {p["fid"] for p in doc.get("placements", []) if p.get("domain") in ("roads", "rail")}


def audit(area: str, all_ways: bool = False) -> tuple[Counter, list[tuple]]:
    stats, worst = Counter(), []
    lines = list(_lines(area))
    drawn = None if all_ways else _drawn(area)
    if drawn is not None:
        lines = [(f, p) for f, p in lines if f["domain"] == "waterways" or f["fid"] in drawn]
    under = [(f, LineString(p)) for f, p in lines if not f.get("bridge")]
    tree = STRtree([l for _, l in under]) if under else None
    for f, p in lines:
        if not f.get("bridge") or tree is None or f["domain"] == "waterways":
            continue
        lb = LineString(p)
        for j in tree.query(lb):
            fu, lu = under[int(j)]
            x = lb.intersection(lu)
            for q in getattr(x, "geoms", [x]):
                if q.is_empty or q.geom_type != "Point":
                    continue
                if min(q.distance(Point(c[:2])) for c in (lb.coords[0], lb.coords[-1], lu.coords[0], lu.coords[-1])) < 1.0:
                    continue
                cls = _clearance_class(fu)
                gap = _height(lb, q) - _height(lu, q)
                need = bridges.CLEARANCE_M[cls]
                ok = gap >= need - 0.1
                stats["clearance:ok" if ok else "clearance:low"] += 1
                if not ok:
                    worst.append(("clearance", round(gap - need, 1), f["fid"], fu["fid"], cls, round(q.x, 1), round(q.y, 1)))
    ends: dict[tuple[int, int], list[tuple[dict, np.ndarray, str]]] = {}
    for f, p in lines:
        cls = _curve_class(f)
        if cls is None:
            continue
        for q in (p, p[::-1]):
            ends.setdefault((int(round(q[0, 0] * 100)), int(round(q[0, 1] * 100))), []).append((f, q, cls))
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p[:, :2], axis=0), axis=1))])
        if s[-1] < 10:
            continue
        t = np.arange(0, s[-1], 2.0)
        z = np.interp(t, s, p[:, 2])
        k = np.abs(np.diff(z, 2)) / 4.0
        limit = 1 / profiles.CURVE_R_M[cls]
        bad = k > limit * 1.5
        stats["curvature:ok" if not bad.any() else "curvature:sharp"] += 1
        if bad.any():
            i = int(np.argmax(k))
            ex, ez = np.interp(t[i + 1], s, p[:, 0]), np.interp(t[i + 1], s, p[:, 1])
            worst.append(("curvature", round(float(k[i] / limit), 1), f["fid"], cls, round(float(ex), 1), round(float(ez), 1)))
        # Grade over 10 m windows.
        if f.get("bridge") is None and s[-1] >= 10:
            g = np.abs(z[5:] - z[:-5]) / 10.0
            # The class's limit, or the line's own climb over 60 m where that is steeper (a rack
            # railway): a short stretch steeper than both is a hump.
            top = profiles.allowed_grade(cls, z, 2.0)[2:-3]
            steep = g > top * 1.25
            stats["grade:ok" if not steep.any() else "grade:steep"] += 1
            if steep.any():
                i = int(np.argmax(g / top))
                top = float(top[i])
                ex, ez = np.interp(t[i + 2], s, p[:, 0]), np.interp(t[i + 2], s, p[:, 1])
                worst.append(("grade", round(float(g[i] / top), 1), f["fid"], cls, round(float(ex), 1), round(float(ez), 1)))
    # Joints between ways that continue each other.
    for node, members in ends.items():
        for a in range(len(members)):
            for b in range(a + 1, len(members)):
                (fa, qa, ca), (fb, qb, cb) = members[a], members[b]
                if fa["fid"] == fb["fid"] or (ca in ("rail", "rack", "funicular")) != (cb in ("rail", "rack", "funicular")):
                    continue
                da, db = _lead(qa), _lead(qb)
                if da is None or db is None or float(da[0] @ db[0]) > -0.87:
                    continue  # not a straight continuation (a side arm)
                jump = abs(da[1] + db[1])  # grades away from the node: a straight line has ga = -gb
                limit = 4.0 / min(profiles.CURVE_R_M.get(ca, 150), profiles.CURVE_R_M.get(cb, 150))
                ok = jump <= max(limit * 2, 0.01)
                stats["joints:ok" if ok else "joints:kinked"] += 1
                if not ok:
                    worst.append(("joints", round(jump, 3), fa["fid"], fb["fid"], ca, round(node[0] / 100, 1), round(node[1] / 100, 1)))
    _alignment(area, lines, stats, worst)
    _offsets(area, lines, stats, worst)
    _bridges(area, lines, stats, worst)
    _road_building_conflicts(area, lines, stats, worst)
    _terrain(area, lines, stats, worst)
    _street_space(area, lines, stats, worst)
    return stats, worst


#: A bend of a road turning by this much or more is a hairpin: checked against the floor only.
HAIRPIN_DEG = 120.0
#: Slack on the corridor before a drawn line counts as off its OSM line (m).
OFFSET_SLACK_M = 0.25


def _align_class(f: dict) -> str | None:
    if f["domain"] not in ("roads", "rail"):
        return None
    osm = dict(f["inputs"].get("osm", {}))
    if f["domain"] == "rail" and "gauge" not in osm and f["inputs"].get("gaugeMm"):
        osm["gauge"] = str(f["inputs"]["gaugeMm"])
    return alignment.class_of(osm)


def _hairpins(turn: np.ndarray, r: np.ndarray, r_min: float) -> np.ndarray:
    """Chords that belong to a bend turning by HAIRPIN_DEG or more (VSS "Spitzkehre")."""
    out = np.zeros(len(turn), bool)
    tight = r < r_min
    i = 0
    while i < len(turn):
        if not tight[i]:
            i += 1
            continue
        sign = np.sign(turn[i])
        j = i
        while j + 1 < len(turn) and tight[j + 1] and np.sign(turn[j + 1]) == sign:
            j += 1
        # The whole bend: extended over gentler turns of the same sign on either side.
        a, b = i, j
        while a > 0 and np.sign(turn[a - 1]) == sign and r[a - 1] < 4 * r_min:
            a -= 1
        while b + 1 < len(turn) and np.sign(turn[b + 1]) == sign and r[b + 1] < 4 * r_min:
            b += 1
        if np.degrees(abs(turn[a:b + 1].sum())) >= HAIRPIN_DEG:
            out[a:b + 1] = True
        i = j + 1
    return out


def _lead2(q: np.ndarray, reach: float = 4.0):
    """Unit horizontal direction from the first point to the point `reach` m along, None if shorter."""
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q[:, :2], axis=0), axis=1))])
    if s[-1] < reach:
        return None
    d = np.array([np.interp(reach, s, q[:, 0]) - q[0, 0], np.interp(reach, s, q[:, 1]) - q[0, 1]])
    return d / max(float(np.hypot(*d)), 1e-9)


def _alignment(area: str, lines, stats: Counter, worst: list) -> None:
    """Horizontal radius of every drawn road, railway and tram line against its class, and the
    direction at joints (module docstring). Radii are measured at the drawn vertices (about every
    2 m, alignment.radii)."""
    ends: dict[tuple[int, int], list[tuple[str, np.ndarray, str]]] = {}
    for f, p in lines:
        cls = _align_class(f)
        if cls is None:
            continue
        r_min, r_floor, _ = alignment.LIMITS[cls]
        xy = p[:, :2]
        for q in (xy, xy[::-1]):
            ends.setdefault((int(round(q[0, 0] * 100)), int(round(q[0, 1] * 100))), []).append((f["fid"], q, cls))
        pts, turn, r = alignment.radii(xy, alignment.window_of(cls))
        if len(turn) == 0:
            stats["align:ok"] += 1
            continue
        hairpin = _hairpins(turn, r, r_min) if alignment.family(cls) == "road" else np.zeros(len(turn), bool)
        sharp = r < r_floor / 1.25
        tight = (r < r_min / 1.25) & ~hairpin
        if hairpin.any():
            stats["align:hairpin"] += 1
        if sharp.any():
            stats["align:sharp"] += 1
            stats[f"align:sharp:{cls}"] += 1
            i = int(np.argmin(np.where(sharp, r, np.inf)))
            worst.append(("align", round(float(r[i]), 1), "sharp", f["fid"], cls, f"floor {r_floor:g}", round(float(pts[i, 0]), 1), round(float(pts[i, 1]), 1)))
        elif tight.any():
            stats["align:tight"] += 1
            stats[f"align:tight:{cls}"] += 1
        else:
            stats["align:ok"] += 1
    # Joints: ways that continue each other; on railways and tram lines also a turnout and its
    # through track (an arm and the arm it continues best, within 60° of straight on: at a
    # diamond crossing of two tracks at a small angle, an arm and the other track's far arm are
    # not a joint).
    for node, members in ends.items():
        for fam in ("rail", "road"):
            leads = [(fid, cls, d) for fid, q, cls in members if alignment.family(cls) == fam and (d := _lead2(q)) is not None]
            pairs = sorted(
                (float(leads[a][2] @ leads[b][2]), a, b) for a in range(len(leads)) for b in range(a + 1, len(leads))
                if leads[a][0] != leads[b][0] and float(leads[a][2] @ leads[b][2]) < -np.cos(np.radians(60.0))
            )
            if fam == "road":
                pairs = pairs[:1]
            else:
                best = {}
                for dot, a, b in pairs:  # ascending: the first pair of an arm is its best
                    best.setdefault(a, b)
                    best.setdefault(b, a)
                pairs = [(dot, a, b) for dot, a, b in pairs if best.get(a) == b or best.get(b) == a]
            for dot, a, b in pairs:
                floor = min(alignment.LIMITS[leads[a][1]][1], alignment.LIMITS[leads[b][1]][1])
                defl = float(np.arccos(min(1.0, -dot)))
                ok = defl <= 4.0 / floor * 1.25
                stats["align:joints" if ok else "align:kinked"] += 1
                if not ok:
                    stats[f"align:kinked:{leads[a][1]}"] += 1
                    worst.append(("align", round(float(4.0 / max(defl, 1e-9)), 1), "kinked", leads[a][0], leads[b][0], f"{np.degrees(defl):.1f}°", node[0] / 100, node[1] / 100))


@functools.lru_cache(maxsize=2)
def _osm_data(area: str) -> tuple[dict, tuple[float, float]] | None:
    """The OSM extract of an area (cached) and its origin (LV95)."""
    from . import osm
    from .area import load_areas
    from .build import default_cache, default_pbf

    a = load_areas().get(area)
    if a is None:
        return None
    cache = default_cache()
    try:
        return osm.extract_many(default_pbf(cache), [a], cache)[a.id], a.origin
    except (OSError, ValueError):
        return None


def _osm_lines(area: str) -> dict[str, np.ndarray] | None:
    """The OSM lines of an area (the cached extract), local x, z, by way id."""
    got = _osm_data(area)
    if got is None:
        return None
    data, (e0, n0) = got
    return {str(l["id"]): np.array([[p[0] - e0, -(p[1] - n0)] for p in l["line"]]) for l in data["lines"] if len(l["line"]) >= 2}


#: The thinnest structure the bridge generator draws over an opening (m; generators/roads/bridge.ts).
SLAB_MIN_M = 0.25
#: Share of a deck strip that may lie outside its member ways and outline.
OFF_FOOTPRINT = 0.05
#: Longest span per bridge form (m; docs/domains/infrastructure.md 2.4).
FORM_SPAN_M = {"arch": 40.0, "beam": 150.0, "truss": 150.0, "covered": 60.0, "suspension": 300.0}
#: A prop on a deck stands within this of the deck surface (m).
PROP_DECK_M = 0.3


def _forms() -> dict[str, str]:
    """Catalogue id -> bridge form, for the structures the world places."""
    import re

    out = {}
    for f in (Path(__file__).resolve().parents[2] / "catalogue" / "assets" / "structures").glob("*.yaml"):
        m = re.search(r"^form:\s*([a-z]+)", f.read_text(encoding="utf-8"), re.M)
        if m:
            out[f"assets/structures/{f.stem}"] = m.group(1)
    return out


def _bridges(area: str, lines, stats: Counter, worst: list) -> None:
    """Layout, footprint and props of every bridge structure (module docstring)."""
    from shapely.geometry import Polygon
    from shapely.ops import unary_union

    from .ways import DEFAULT_WIDTH

    doc = json.loads((OUT / area / "features.json").read_text(encoding="utf-8"))
    feats = doc["features"] if isinstance(doc, dict) else doc
    chosen = {}
    pl = OUT / area / "placements.json"
    if pl.exists():
        chosen = {p["fid"]: p["id"] for p in json.loads(pl.read_text(encoding="utf-8"))["placements"] if p.get("domain") == "bridges"}
    forms = _forms()
    # The ways on bridges (all of them, drawn or not), widened by 1 m.
    on_bridge = []
    for f in feats:
        if f["domain"] in ("roads", "rail") and f.get("bridge") and len(f.get("line") or []) >= 2:
            osm = f["inputs"].get("osm", {})
            width = 4.4 if f["domain"] == "rail" else f["inputs"].get("widthM") or DEFAULT_WIDTH.get(osm.get("highway"), 3.0)
            ax, _, az = f["at"]
            on_bridge.append(LineString([(ax + q[0], az + q[2]) for q in f["line"]]).buffer(width / 2 + 1.0))
    way_tree = STRtree(on_bridge) if on_bridge else None
    # OSM bridge outlines (man_made=bridge), by way id, local x, z.
    outlines: dict[str, object] = {}
    got = _osm_data(area)
    if got is not None:
        data, (e0, n0) = got
        for item in data["areas"]:
            if item["tags"].get("man_made") != "bridge":
                continue
            for poly in item["polygons"]:
                if len(poly[0]) >= 4:
                    g = Polygon([(x - e0, -(y - n0)) for x, y in poly[0]]).buffer(0)
                    outlines[str(item["id"])] = unary_union([outlines[str(item["id"])], g]) if str(item["id"]) in outlines else g
    decks = []
    for f in feats:
        if f["domain"] != "bridges" or len(f.get("line") or []) < 2:
            continue
        inp = f["inputs"]
        stats["bridges:structures"] += 1
        ax, ay, az = f["at"]
        xy = np.array([[ax + q[0], az + q[2]] for q in f["line"]])
        hy = np.array([ay + q[1] for q in f["line"]])
        where = (round(float(xy[len(xy) // 2, 0]), 1), round(float(xy[len(xy) // 2, 1]), 1))
        left, right = float(inp.get("deckLeftM", 2)), float(inp.get("deckRightM", 2))
        strip = bridges.deck_strip(xy, left, right)
        decks.append((strip, LineString(xy), hy))
        bad = False
        sup = inp.get("supportsM")
        if sup is not None:
            span_max = bridges.SPAN_MAX_M[bridges.family_of(inp.get("carries", []), bool(inp.get("footbridge")))]
            for a, b, depth, kind, *flags in inp.get("openings", []):
                river_piers = set(kind.split("+")) <= {"river", "stream"} and b - a > span_max
                if a <= 0.5 and b >= sup[-1] - 0.5:
                    stats["bridges:along"] += 1  # under the whole structure: it runs along it
                    continue
                if river_piers:
                    stats["bridges:river-piers"] += any(a < x < b for x in sup[1:-1])
                elif any(a < x < b for x in sup[1:-1]):
                    stats["bridges:pier-in-opening"] += 1
                    worst.append(("bridges", "pier-in-opening", f["fid"], kind, *where))
                    bad = True
                if depth < SLAB_MIN_M and "data-limited" in flags:
                    stats["bridges:closed-data"] += 1  # the deck would have to rise implausibly
                elif depth < SLAB_MIN_M:
                    stats["bridges:closed"] += 1
                    worst.append(("bridges", f"closed {depth}", f["fid"], kind, *where))
                    bad = True
                if (a <= 0.5) != (b >= sup[-1] - 0.5):
                    stats["bridges:end-in-opening"] += 1
            form = forms.get(chosen.get(f["fid"], ""))
            if form in FORM_SPAN_M and inp.get("spanM", 0) > FORM_SPAN_M[form] + 0.5:
                stats["bridges:span"] += 1
                worst.append(("bridges", f"span {inp.get('spanM')} > {FORM_SPAN_M[form]:g}", f["fid"], form, *where))
                bad = True
        # Footprint: the deck strip within the ways on bridges (widened 1 m) and its OSM outline.
        ways = f["source"].get("osm", "")
        shapes = [on_bridge[int(j)] for j in way_tree.query(strip)] if way_tree is not None else []
        shapes += [outlines[m].buffer(0.5) for m in [ways.split("/")[-1]] if m in outlines]
        if shapes and strip.area > 0:
            out = strip.difference(unary_union(shapes)).area / strip.area
            if out > OFF_FOOTPRINT:
                stats["bridges:off-footprint"] += 1
                worst.append(("bridges", f"off-footprint {out:.0%}", f["fid"], "", *where))
                bad = True
        if not bad:
            stats["bridges:ok"] += 1
    # Props: a point feature on a deck stands on its surface, or under a high deck beside a way
    # below (points.Decks).
    if decks:
        from .points import DECK_ON_M, UNDER_DECK_M, UNDER_WAY_M

        tree = STRtree([d[0] for d in decks])
        below = [LineString([(f["at"][0] + q[0], f["at"][2] + q[2]) for q in f["line"]]) for f in feats
                 if f["domain"] in ("roads", "rail") and not f.get("bridge") and len(f.get("line") or []) >= 2]
        below_tree = STRtree(below) if below else None
        for f in feats:
            if f["domain"] != "points":
                continue
            x, y, z = f["at"]
            pt = Point(x, z)
            for j in tree.query(pt, predicate="intersects"):
                strip, ls, hy = decks[int(j)]
                s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.asarray(ls.coords), axis=0), axis=1))])
                deck = float(np.interp(ls.project(pt), s, hy))
                ground = y if abs(y - deck) > PROP_DECK_M else None
                if ground is not None and deck - ground < DECK_ON_M:
                    continue  # the bridge end, level with the ground
                if ground is not None and deck - ground >= UNDER_DECK_M and below_tree is not None \
                        and len(below_tree.query(pt.buffer(UNDER_WAY_M), predicate="intersects")):
                    stats["bridges:prop-under-deck"] += 1
                elif ground is not None:
                    stats["bridges:prop-off-deck"] += 1
                    worst.append(("bridges", f"prop-off-deck {y - deck:+.1f}", f["fid"], (f["inputs"].get("osm") or {}).get("amenity", ""), round(x, 1), round(z, 1)))
                else:
                    stats["bridges:prop-on-deck"] += 1
                break


def _offsets(area: str, lines, stats: Counter, worst: list) -> None:
    """How far every drawn road, railway and tram line lies from its OSM line: within its class
    corridor `tol` (+ OFFSET_SLACK_M), within the corridor widened for the class floor
    (`align:widened`), or moved by more than the alignment allows (`align:offset`)."""
    osm_lines = _osm_lines(area)
    if osm_lines is None:
        return
    for f, p in lines:
        cls = _align_class(f)
        if cls is None:
            continue
        q = osm_lines.get(f["source"].get("osm", "").split("/")[-1])
        if q is None:
            continue
        off = alignment.distance_to(p[:, :2], q)
        i = int(np.argmax(off))
        tol = alignment.LIMITS[cls][2]
        if off[i] <= tol + OFFSET_SLACK_M:
            stats["align:within"] += 1
            continue
        if off[i] <= tol * alignment.FLOOR_TOL + OFFSET_SLACK_M:
            stats["align:widened"] += 1  # the corridor widened for the class floor (rule 4)
            continue
        # facades.py moves a street towards the middle between its facades; that is not the fit.
        name = "offset-facades" if f["domain"] == "roads" and f["inputs"].get("widthFrom") == "buildings" else "offset"
        stats[f"align:{name}"] += 1
        if name == "offset":
            worst.append(("align", -round(float(off[i]), 1), "offset", f["fid"], cls, f"tol {tol:g}", round(float(p[i, 0]), 1), round(float(p[i, 1]), 1)))


def _carved(area: str):
    """The terrain as built (after carving, out/<area>/terrain.bin): height (local, m) at local
    x, z, bilinear between the nodes."""
    m = json.loads((OUT / area / "manifest.json").read_text(encoding="utf-8"))
    t = m["terrain"]
    q = np.frombuffer((OUT / area / t["file"]).read_bytes(), dtype="<u2").reshape(t["rows"], t["cols"])
    h = q.astype(np.float64) * t["scaleM"] + t["minM"] - m["baseM"]
    x0 = m["bounds"]["e0"] - m["origin"]["e"]
    z0 = -(m["bounds"]["n1"] - m["origin"]["n"])
    step = t["stepM"]

    def sample(x: np.ndarray, z: np.ndarray) -> np.ndarray:
        c = np.clip((x - x0) / step, 0, t["cols"] - 1.001)
        r = np.clip((z - z0) / step, 0, t["rows"] - 1.001)
        c0, r0 = c.astype(int), r.astype(int)
        fc, fr = c - c0, r - r0
        top = h[r0, c0] * (1 - fc) + h[r0, c0 + 1] * fc
        bot = h[r0 + 1, c0] * (1 - fc) + h[r0 + 1, c0 + 1] * fc
        return top * (1 - fr) + bot * fr

    return sample


def _street_space(area: str, lines, stats: Counter, worst: list) -> None:
    """The street space: between a drawn road's edge and the facades along it (where the pavement,
    gutter or forecourt is drawn), the built terrain may not rise more than STREET_BANK_M above
    the road. Measured every 2 m on both sides where a facade is within STREET_SPACE_M of the
    edge; a road with 4 m or more of bank is `street:bank`."""
    from shapely.geometry import Polygon

    from .facades import Facades
    from .ways import DEFAULT_WIDTH, STREET_SPACE_M

    if not (OUT / area / "terrain.bin").exists():
        return
    doc = json.loads((OUT / area / "features.json").read_text(encoding="utf-8"))
    feats = doc["features"] if isinstance(doc, dict) else doc
    polys = []
    for f in feats:
        fp = (f.get("anchor") or {}).get("footprint")
        if f["domain"] != "buildings" or not fp or len(fp) < 3:
            continue
        ax, _, az = f["at"]
        g = Polygon([(ax + x, az + z) for x, z in fp])
        if g.is_valid and g.area > 0:
            polys.append(g)
    if not polys:
        return
    facades = Facades(polys)
    sample = _carved(area)
    for f, p in lines:
        osm = f["inputs"].get("osm", {})
        hw = osm.get("highway")
        if f["domain"] != "roads" or hw in PATHS or f.get("bridge") or osm.get("tunnel") not in (None, "no"):
            continue
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p[:, :2], axis=0), axis=1))])
        if s[-1] < 6:
            continue
        t = np.arange(1.0, s[-1] - 1.0, 2.0)
        pts = np.column_stack([np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])])
        h = np.interp(t, s, p[:, 2])
        d = np.gradient(pts, axis=0)
        d /= np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
        left = np.column_stack([-d[:, 1], d[:, 0]])
        half = (f["inputs"].get("widthM") or DEFAULT_WIDTH.get(hw, 4.0)) / 2
        bank = np.zeros(len(pts), bool)
        for side in (left, -left):
            free = facades._free(pts, side, half + STREET_SPACE_M)
            near = np.isfinite(free) & (free > half + 0.5)
            if not near.any():
                continue
            free = np.where(near, free, half + 0.5)
            # Across the street space, 0.25 m from the edge to 0.25 m short of the facade.
            for k in np.linspace(0, 1, 4):
                off = half + 0.25 + k * np.maximum(free - half - 0.5, 0)
                q = pts + side * off[:, None]
                bank |= near & (sample(q[:, 0], q[:, 1]) - h > STREET_BANK_M)
        # The road itself: the terrain may not rise through the carriageway.
        through = np.zeros(len(pts), bool)
        for k in (-0.8, -0.4, 0.0, 0.4, 0.8):
            q = pts + left * (k * half)
            through |= sample(q[:, 0], q[:, 1]) - h > STREET_BANK_M
        for name, hit in (("through", through), ("bank", bank & ~through)):
            if hit.sum() * 2 >= 4:
                stats[f"street:{name}"] += 1
                i = int(np.argmax(hit))
                worst.append(("street", int(hit.sum() * 2), name, f["fid"], hw, round(float(pts[i, 0]), 1), round(float(pts[i, 1]), 1)))
        if (through | bank).sum() * 2 < 4:
            stats["street:ok"] += 1


def _road_building_conflicts(area: str, lines, stats: Counter, worst: list) -> None:
    from shapely.geometry import Polygon

    from .ways import DEFAULT_WIDTH

    doc = json.loads((OUT / area / "features.json").read_text(encoding="utf-8"))
    feats = doc["features"] if isinstance(doc, dict) else doc
    polys, fids = [], []
    for f in feats:
        fp = (f.get("anchor") or {}).get("footprint")
        if f["domain"] != "buildings" or not fp or len(fp) < 3:
            continue
        inputs = f.get("inputs") or {}
        if inputs.get("coversRail") or (inputs.get("osm") or {}).get("building") == "roof":
            continue  # a canopy over the way: open on posts (rules/buildings.yaml)
        ax, _, az = f["at"]
        g = Polygon([(ax + x, az + z) for x, z in fp])
        if g.is_valid and g.area > 0:
            polys.append(g)
            fids.append(f["fid"])
    if not polys:
        return
    tree = STRtree(polys)
    for f, p in lines:
        if f.get("bridge") or f["domain"] == "waterways":
            continue
        osm = f["inputs"].get("osm", {})
        if f["domain"] == "rail":
            if osm.get("railway") == "tram":
                continue
            cls, width = "rail", 4.4
        else:
            hw = osm.get("highway")
            cls = "path" if hw in PATHS else hw or "road"
            width = f["inputs"].get("widthM") or DEFAULT_WIDTH.get(hw, 4.0)
        ws = f["inputs"].get("widthsM")
        if ws and len(ws) == len(p):
            # A street whose width follows the facades (facades.py): each segment at its own.
            corridor = shapely.union_all([LineString(p[i:i + 2, :2]).buffer(min(ws[i], ws[i + 1]) / 2, cap_style="flat")
                                          for i in range(len(p) - 1) if np.linalg.norm(p[i + 1, :2] - p[i, :2]) > 1e-6])
        else:
            corridor = LineString(p[:, :2]).buffer(width / 2, cap_style="flat")
        for j in tree.query(corridor):
            b = polys[int(j)]
            ov = corridor.intersection(b).area
            if ov > 2.0 and ov > 0.05 * b.area:
                stats[f"buildings:in-{cls}"] += 1
                c = b.representative_point()
                worst.append(("buildings", round(ov, 1), fids[int(j)], f["fid"], cls, round(c.x, 1), round(c.y, 1)))


def _terrain(area: str, lines, stats: Counter, worst: list) -> None:
    """Railways and roads (not on a bridge) more than BURIED_M under the terrain over 20 m: a fit
    pulled into the ground. Within PORTAL_REACH_M of a loose end (a tunnel portal: the line runs
    in a cutting or under a gallery there) it is allowed. Lines far above the terrain are counted
    (`terrain:floating`) but not failed: a ramp on a structure OSM does not tag as a bridge."""
    from .area import load_areas
    from .build import default_cache
    from .terrain import load_dtm

    a = load_areas().get(area)
    if a is None:
        return
    dtm = load_dtm(a, default_cache())
    base = json.loads((OUT / area / "manifest.json").read_text(encoding="utf-8"))["baseM"]
    e0, n0 = a.origin
    drawn = [(f, p) for f, p in lines if f["domain"] != "waterways"]
    ends: Counter = Counter()
    for _, p in drawn:
        for q in (p[0], p[-1]):
            ends[(int(round(q[0] * 10)), int(round(q[1] * 10)))] += 1
    half = a.size / 2 - 5
    loose = np.array([(x / 10, y / 10) for (x, y), c in ends.items() if c == 1 and abs(x / 10) < half and abs(y / 10) < half]).reshape(-1, 2)
    for f, p in drawn:
        if f.get("bridge") or (f["inputs"].get("osm") or {}).get("railway") == "tram":
            continue
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p[:, :2], axis=0), axis=1))])
        t = np.arange(0, s[-1], 2.0)
        if len(t) < 10:
            continue
        x, y, h = (np.interp(t, s, p[:, i]) for i in range(3))
        d = h - (dtm.sample(x + e0, n0 - y) - base)
        if len(loose):
            near = np.min(np.hypot(x[:, None] - loose[None, :, 0], y[:, None] - loose[None, :, 1]), axis=1) < PORTAL_REACH_M
        else:
            near = np.zeros(len(t), bool)
        buried = (d < -BURIED_M) & ~near
        floating = d > FLOATING_M
        if floating.sum() * 2 >= 20:
            stats["terrain:floating"] += 1
        if buried.sum() * 2 >= 20:
            stats["terrain:buried"] += 1
            i = int(np.argmin(np.where(buried, d, 0)))
            worst.append(("terrain", round(float(d[i]), 1), f["fid"], f["domain"], round(float(x[i]), 1), round(float(y[i]), 1)))
        else:
            stats["terrain:ok"] += 1


def _lead(q: np.ndarray):
    """Unit direction and grade of a line over its first 4 m (from the node), or None if shorter."""
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q[:, :2], axis=0), axis=1))])
    if s[-1] < 4:
        return None
    x, y, z = (np.interp(4.0, s, q[:, i]) for i in range(3))
    d = np.array([x - q[0, 0], y - q[0, 1]])
    return d / max(float(np.hypot(*d)), 1e-9), float((z - q[0, 2]) / 4.0)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("areas", nargs="*")
    ap.add_argument("--worst", type=int, default=5)
    ap.add_argument("--all-ways", action="store_true", help="also the ways the rules do not model")
    args = ap.parse_args()
    areas = args.areas or sorted(d.name for d in OUT.iterdir() if (d / "features.json").exists())
    failed = False
    for area in areas:
        stats, worst = audit(area, args.all_ways)
        print(f"{area}: " + ", ".join(f"{k} {v}" for k, v in sorted(stats.items())))
        failed |= any(w for w in worst)
        for kind in ("clearance", "curvature", "grade", "joints", "align", "bridges", "buildings", "terrain", "street"):
            rows = sorted((w for w in worst if w[0] == kind), key=lambda w: str(w[1]) if kind == "bridges" else w[1] if kind in ("clearance", "terrain", "align") else -w[1])
            if kind == "align":  # the worst of each rule (sharp, kinked, offset)
                rows = [w for sub in ("sharp", "kinked", "offset") for w in [r for r in rows if r[2] == sub][: args.worst]]
            else:
                rows = rows[: args.worst]
            for w in rows:
                print("   ", *w)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
