"""OpenStreetMap features over one or more areas, in LV95, from the Swiss extract (.osm.pbf).

One pass over the file serves every area that is not cached yet (the pass takes minutes; the
extract of an area is cached as JSON). Ported from openHomeCycling tools/world/world/osm.py, plus
buildings, more point tags and several areas per pass.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import osmium
from pyproj import Transformer

from .area import Area

_TO_LV95 = Transformer.from_crs(4326, 2056, always_xy=True)

#: Ways kept as lines, by key.
LINE_KEYS = ("highway", "railway", "waterway", "barrier", "power", "aerialway", "natural", "man_made")
#: Closed shapes kept as areas.
AREA_KEYS = (
    "landuse", "natural", "leisure", "amenity", "waterway", "water", "man_made", "place", "building", "tourism", "historic",
)
#: Nodes kept as points, by key.
POINT_KEYS = (
    "highway", "amenity", "natural", "tourism", "man_made", "historic", "power", "emergency", "leisure", "shop",
    "craft", "barrier", "railway", "public_transport", "information", "aerialway", "mountain_pass",
)
#: Margin around an area, in metres: lines and areas that reach into it are kept whole.
MARGIN_M = 200
VERSION = 2


def _project(coords: list[tuple[float, float]]) -> list[list[float]]:
    lon, lat = np.array(coords).T
    e, n = _TO_LV95.transform(lon, lat)
    return np.round(np.column_stack([e, n]), 2).tolist()


def _cache_path(cache: Path, area: Area) -> Path:
    return cache / "areas" / f"osm-{area.id}-{area.e0:.0f}-{area.n0:.0f}-{area.size:.0f}-v{VERSION}.json"


def extract_many(pbf: Path, areas: list[Area], cache: Path) -> dict[str, dict]:
    """Lines, areas and points per area id (cached)."""
    out: dict[str, dict] = {}
    todo: list[Area] = []
    for a in areas:
        p = _cache_path(cache, a)
        if p.exists() and p.stat().st_mtime > pbf.stat().st_mtime:
            out[a.id] = json.loads(p.read_text())
        else:
            todo.append(a)
    if not todo:
        return out
    boxes = [a.wgs84_bbox(margin_m=MARGIN_M) for a in todo]
    w = min(b[0] for b in boxes)
    s = min(b[1] for b in boxes)
    e = max(b[2] for b in boxes)
    n = max(b[3] for b in boxes)
    data = {a.id: {"lines": [], "areas": [], "points": []} for a in todo}

    def hit(lons: list[float], lats: list[float]) -> list[int]:
        x0, x1, y0, y1 = min(lons), max(lons), min(lats), max(lats)
        if x0 > e or x1 < w or y0 > n or y1 < s:
            return []
        return [i for i, b in enumerate(boxes) if x0 <= b[2] and x1 >= b[0] and y0 <= b[3] and y1 >= b[1]]

    keys = set(LINE_KEYS) | set(AREA_KEYS) | set(POINT_KEYS)
    proc = osmium.FileProcessor(str(pbf)).with_locations().with_areas().with_filter(osmium.filter.KeyFilter(*keys))
    for obj in proc:
        tags = dict(obj.tags)
        if obj.is_node():
            if not obj.location.valid() or not any(k in tags for k in POINT_KEYS):
                continue
            lon, lat = obj.location.lon, obj.location.lat
            idx = hit([lon], [lat])
            if idx:
                at = _project([(lon, lat)])[0]
                for i in idx:
                    data[todo[i].id]["points"].append({"id": obj.id, "tags": tags, "at": at})
        elif obj.is_way():
            if not any(k in tags for k in LINE_KEYS):
                continue
            try:
                coords = [(nd.lon, nd.lat) for nd in obj.nodes]
            except osmium.InvalidLocationError:
                continue
            if len(coords) < 2:
                continue
            idx = hit([c[0] for c in coords], [c[1] for c in coords])
            if idx:
                line = _project(coords)
                for i in idx:
                    data[todo[i].id]["lines"].append({"id": obj.id, "tags": tags, "line": line})
        elif obj.is_area():
            if not any(k in tags for k in AREA_KEYS):
                continue
            rings = []
            for outer in obj.outer_rings():
                ring = [(nd.lon, nd.lat) for nd in outer]
                holes = [[(nd.lon, nd.lat) for nd in inner] for inner in obj.inner_rings(outer)]
                rings.append((ring, holes))
            if not rings:
                continue
            idx = hit([c[0] for r, _ in rings for c in r], [c[1] for r, _ in rings for c in r])
            if not idx:
                continue
            polys = [[_project(r)] + [_project(h) for h in hs if len(h) > 3] for r, hs in rings]
            kind = "way" if obj.from_way() else "relation"
            for i in idx:
                data[todo[i].id]["areas"].append({"id": obj.orig_id(), "kind": kind, "tags": tags, "polygons": polys})
    for a in todo:
        p = _cache_path(cache, a)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(data[a.id]))
        out[a.id] = data[a.id]
    return out
