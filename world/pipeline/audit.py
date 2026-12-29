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
- buildings: no building stands in a drawn road or railway (its centre line widened by its width;
  bridges and tunnels excluded). A conflict is an overlap of more than 2 m² and 5 % of the
  footprint; reported per way class.

Ways the rules do not model (rules/roads.yaml `none`: pedestrian ways; absent from
placements.json) are left out, unless --all-ways.

Prints a summary per area and the worst cases (fid, place in local coordinates), and exits with 1
when any check fails.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np
from shapely import STRtree
from shapely.geometry import LineString, Point

from . import bridges, profiles

OUT = Path(__file__).resolve().parents[1] / "out"
PATHS = {"path", "footway", "steps", "bridleway", "cycleway"}
BURIED_M = 3.0
FLOATING_M = 6.0
PORTAL_REACH_M = 150.0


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
    _road_building_conflicts(area, lines, stats, worst)
    _terrain(area, lines, stats, worst)
    return stats, worst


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
        for kind in ("clearance", "curvature", "grade", "joints", "buildings", "terrain"):
            rows = sorted((w for w in worst if w[0] == kind), key=lambda w: w[1] if kind in ("clearance", "terrain") else -w[1])
            for w in rows[: args.worst]:
                print("   ", *w)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
