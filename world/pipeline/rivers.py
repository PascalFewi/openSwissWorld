"""Water areas and the waterway lines that run through them (docs/EXPLORER.md, "Rivers").

- River polygons (OSM `natural=water` + `water=river|stream|canal`, legacy `waterway=riverbank`)
  are the water surface of the river. Its level slopes with the river: every point gets the level
  of the nearest point of the waterway centre lines inside the polygon (the centre-line level of
  ways.py: the terrain along the line, never rising downstream, 0.15 m below it). Those centre
  lines are written with the polygon as its hidden flow reference (`flow`): the Explorer drapes
  the surface on them and lets the ripples drift along them; the ground under the polygon is
  carved below the same level. A polygon without a centre line gets a flat level from its shore,
  as lakes do.
- Centre-line parts inside any water polygon (river or lake) are not drawn: the polygon is the
  water there, a ribbon on top would be a second, narrower water surface.
- Near a lake, centre-line levels blend into the lake's level (over LAKE_BLEND_M), so rivers
  leave and enter lakes without a step.
- Waterways without a polygon are drawn as a ribbon: OSM `width`, else a known large river by
  name (NAMED_WIDTH), else the class default (CLASS_WIDTH). Recorded as `widthM` / `widthFrom`.
"""

from __future__ import annotations

import math
import re
import unicodedata

import numpy as np
import shapely
from shapely.geometry import LineString, Polygon

#: `water=*` of an OSM water polygon that is part of a river.
RIVER_WATER = ("river", "stream", "canal")
#: Which centre lines set a river polygon's level: the biggest class present wins.
RANK = {"river": 3, "canal": 3, "stream": 2, "ditch": 1, "drain": 1}
#: Ribbon width (m) of waterways without an OSM `width` and without a known name.
CLASS_WIDTH = {"river": 12.0, "canal": 6.0, "stream": 2.5}
OTHER_WIDTH = 1.2
#: Typical width (m) of the large Swiss rivers on their middle and lower course, by a word of the
#: OSM name. Most of them have river polygons anyway; this is for stretches mapped as a line only.
NAMED_WIDTH = {
    "rhein": 80.0, "rhin": 80.0, "rhone": 60.0, "rotten": 60.0, "aare": 50.0, "aar": 50.0, "reuss": 40.0,
    "limmat": 40.0, "ticino": 35.0, "saane": 30.0, "sarine": 30.0, "thur": 30.0, "doubs": 30.0, "inn": 25.0,
    "linth": 25.0, "emme": 25.0, "broye": 18.0, "birs": 18.0, "toss": 18.0, "sitter": 20.0, "maggia": 30.0,
    "moesa": 20.0, "kander": 18.0, "simme": 18.0, "glatt": 15.0, "orbe": 15.0, "areuse": 15.0, "vispa": 15.0,
    "sihl": 20.0, "muota": 18.0, "landquart": 20.0, "brenno": 20.0, "verzasca": 20.0, "albula": 15.0, "plessur": 15.0,
}
#: Distance (m) over which centre-line levels blend into the level of a lake they touch.
LAKE_BLEND_M = 40.0
#: Spacing (m) of the centre-line points.
FLOW_STEP_M = 2.0
#: Below the level at the shore of a river polygon, and how much deeper per metre inwards (max).
BED_DEPTH_M = (0.5, 0.25, 1.6)


def num(value) -> float | None:
    try:
        return float(str(value).split(";")[0].split()[0].replace(",", "."))
    except (ValueError, IndexError):
        return None


def is_water_area(t: dict) -> bool:
    return t.get("natural") == "water" or t.get("landuse") in ("reservoir", "basin") or t.get("waterway") == "riverbank"


def is_river_area(t: dict) -> bool:
    return t.get("water") in RIVER_WATER or t.get("waterway") == "riverbank"


def _words(name: str) -> list[str]:
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return [w for w in re.split(r"[^a-z]+", plain) if w]


def waterway_width(t: dict) -> tuple[float, str]:
    """Ribbon width of a waterway line and where it comes from: osm | name | class."""
    w = num(t.get("width"))
    if w and w > 0:
        return w, "osm"
    ww = t.get("waterway")
    if ww in ("river", "canal"):
        for word in _words(str(t.get("name") or "")):
            if word in NAMED_WIDTH:
                return NAMED_WIDTH[word], "name"
    return CLASS_WIDTH.get(ww, OTHER_WIDTH), "class"


def densify(line: np.ndarray, step: float) -> np.ndarray:
    seg = np.linalg.norm(np.diff(line, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    if s[-1] == 0:
        return line[:1]
    t = np.linspace(0, s[-1], max(2, int(math.ceil(s[-1] / step)) + 1))
    return np.column_stack([np.interp(t, s, line[:, 0]), np.interp(t, s, line[:, 1])])


def shore_level(part: Polygon, sample) -> float:
    """Flat level of standing water: a low percentile of the terrain along the shore."""
    ring = np.asarray(part.exterior.coords)[:-1]
    inner = densify(np.vstack([ring, ring[:1]]), 4.0)
    return float(np.percentile(sample(inner[:, 0], inner[:, 1]), 10))


def _polygons(item: dict, clip: Polygon):
    for k, poly in enumerate(item["polygons"]):
        if len(poly[0]) < 4:
            continue
        p = Polygon(poly[0], [h for h in poly[1:] if len(h) >= 4])
        if not p.is_valid:
            p = p.buffer(0)
        g = p.intersection(clip)
        for j, part in enumerate(getattr(g, "geoms", [g])):
            if part.is_empty or part.geom_type != "Polygon" or part.area < 20:
                continue
            yield k, j, p, part


def _parts(g) -> list[Polygon]:
    return [p for p in getattr(g, "geoms", [g]) if not p.is_empty and p.geom_type == "Polygon"]


class Waters:
    """The water polygons of an area, and the centre lines collected while ways.py reads lines."""

    def __init__(self, osm_data: dict, clip: Polygon, sample):
        self.sample = sample
        self.clip = clip
        #: Lake parts (standing water) with their level.
        self.lakes: list[tuple[Polygon, float]] = []
        #: River polygons (whole, unclipped) with their OSM item.
        self.river_items: list[tuple[Polygon, dict]] = []
        covers = []
        for item in osm_data["areas"]:
            t = item["tags"]
            if not is_water_area(t):
                continue
            for _k, _j, whole, part in _polygons(item, clip):
                covers.append(part)
                if is_river_area(t):
                    self.river_items.append((part, item))
                else:
                    self.lakes.append((part, shore_level(part, sample)))
        self.cover = shapely.union_all(covers) if covers else None
        if self.cover is not None:
            shapely.prepare(self.cover)
        self.lake_union = shapely.union_all([p for p, _ in self.lakes]) if self.lakes else None
        #: Centre lines: (points, levels, waterway class).
        self.refs: list[tuple[np.ndarray, np.ndarray, str]] = []

    # -- Centre lines --------------------------------------------------------------------------

    def blend_lakes(self, pts: np.ndarray, h: np.ndarray) -> np.ndarray:
        """Levels near a lake move towards the lake's level (equal on and in the lake)."""
        if not self.lakes:
            return h
        out = h.copy()
        points = shapely.points(pts)
        best = np.full(len(pts), np.inf)
        for poly, level in self.lakes:
            d = shapely.distance(poly, points)
            near = (d < LAKE_BLEND_M) & (d < best)
            if not near.any():
                continue
            x = np.clip(d[near] / LAKE_BLEND_M, 0, 1)
            w = 1 - x * x * (3 - 2 * x)
            out[near] = h[near] + (level - h[near]) * w
            best[near] = d[near]
        return out

    def waterway(self, piece: np.ndarray, waterway: str, dtm) -> tuple[np.ndarray, np.ndarray, list[tuple[np.ndarray, np.ndarray]]]:
        """Level of a centre line (whole piece) and the parts of it outside water polygons."""
        from .ways import smooth_heights  # (ways imports this module)

        pts = densify(piece, FLOW_STEP_M)
        raw = dtm.sample(pts[:, 0], pts[:, 1])
        h = np.minimum.accumulate(smooth_heights(raw, False)) - 0.15
        h = self.blend_lakes(pts, h)
        if len(pts) >= 2:
            self.refs.append((pts, h, waterway))
        return pts, h, self.outside(pts, h)

    def outside(self, pts: np.ndarray, h: np.ndarray) -> list[tuple[np.ndarray, np.ndarray]]:
        """Parts of a line (with levels) that do not lie in a water polygon, at least 2 m long."""
        if self.cover is None or len(pts) < 2:
            return [(pts, h)]
        line = LineString(pts)
        if not self.cover.intersects(line):
            return [(pts, h)]
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        out = []
        g = line.difference(self.cover)
        for part in getattr(g, "geoms", [g]):
            if part.is_empty or part.geom_type != "LineString" or part.length < 2:
                continue
            q = densify(np.asarray(part.coords)[:, :2], FLOW_STEP_M)
            sq = shapely.line_locate_point(line, shapely.points(q))
            out.append((sq[0], q, np.interp(sq, s, h)))
        return [(q, hq) for _, q, hq in sorted(out, key=lambda x: x[0])]

    # -- River polygons ------------------------------------------------------------------------

    def _references(self, part: Polygon) -> list[tuple[np.ndarray, np.ndarray]]:
        """Centre-line parts inside a river polygon, of the biggest waterway class there."""
        zone = part.buffer(2.0)
        found: dict[int, list[tuple[np.ndarray, np.ndarray]]] = {}
        for pts, h, ww in self.refs:
            line = LineString(pts)
            if not zone.intersects(line):
                continue
            s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
            g = line.intersection(zone)
            for sub in getattr(g, "geoms", [g]):
                if sub.is_empty or sub.geom_type != "LineString" or sub.length < 4:
                    continue
                q = densify(np.asarray(sub.coords)[:, :2], FLOW_STEP_M)
                hq = np.interp(shapely.line_locate_point(line, shapely.points(q)), s, h)
                found.setdefault(RANK.get(ww, 0), []).append((q, hq))
        for rank in sorted(found, reverse=True):
            if sum(float(np.sum(np.linalg.norm(np.diff(q, axis=0), axis=1))) for q, _ in found[rank]) >= 10:
                return found[rank]
        return []

    def river_areas(self, dtm, carver, step_m: float):
        """One entry per river surface: polygon (drawn, a little wider), references, level function.

        The ground under each polygon is carved below its level (into `carver.below`).
        """
        from rasterio import features as rf
        from rasterio.transform import from_origin
        from scipy.ndimage import distance_transform_edt
        from scipy.spatial import cKDTree

        if not self.river_items:
            return []
        # Touching river polygons (OSM often maps a river in several) become one surface.
        merged = _parts(shapely.union_all([p for p, _ in self.river_items]))
        if self.lake_union is not None:
            merged = [q for p in merged for q in _parts(p.difference(self.lake_union)) if q.area >= 20]
        tr = from_origin(dtm.e0 - dtm.step / 2, dtm.n1 + dtm.step / 2, dtm.step, dtm.step)
        out = []
        #: Surfaces per first OSM id (a river leaving and entering the area again gives several).
        count: dict[int, int] = {}
        for part in merged:
            items = sorted((it for p, it in self.river_items if p.intersects(part)), key=lambda it: it["id"])
            biggest = max(((p, it) for p, it in self.river_items if p.intersects(part)), key=lambda x: x[0].intersection(part).area)[1]
            refs = self._references(part)
            mask = rf.rasterize([(part, 1)], out_shape=dtm.h.shape, transform=tr, fill=0).astype(bool)
            rows, cols = np.nonzero(mask)
            if refs:
                allp = np.vstack([q for q, _ in refs])
                allh = np.concatenate([hq for _, hq in refs])
                tree = cKDTree(allp)

                def level_at(e, n, tree=tree, allh=allh):
                    _, i = tree.query(np.column_stack([np.atleast_1d(e), np.atleast_1d(n)]))
                    return allh[i]
            else:
                flat = shore_level(part, self.sample)

                def level_at(e, n, flat=flat):
                    return np.full(np.atleast_1d(e).shape, flat)
            if len(rows):
                e = dtm.e0 + cols * dtm.step
                n = dtm.n1 - rows * dtm.step
                inward = distance_transform_edt(np.pad(mask, 1))[1:-1, 1:-1][rows, cols] * dtm.step
                top, per_m, most = BED_DEPTH_M
                bed = level_at(e, n) - np.minimum(top + per_m * np.maximum(inward - dtm.step, 0), most)
                carver.below[rows, cols] = np.minimum(carver.below[rows, cols], bed)
            # The drawn surface reaches half a terrain cell under the banks (no gap where the
            # carved ground rises between two terrain nodes), but not into a lake.
            drawn = part.buffer(step_m / 2, join_style="mitre", mitre_limit=2.0).intersection(self.clip)
            if self.lake_union is not None:
                drawn = drawn.difference(self.lake_union)
            for d in sorted(_parts(drawn), key=lambda p: -p.area):
                if d.area < 20:
                    continue
                d = d.simplify(0.15)
                first = items[0]["id"]
                count[first] = count.get(first, -1) + 1
                out.append({
                    "item": biggest,
                    "ids": [it["id"] for it in items],
                    "index": count[first],
                    "polygon": d,
                    "areaM2": float(sum(p.area for p, it in self.river_items if p.intersects(part))),
                    "refs": refs,
                    "level": level_at,
                })
        return out
