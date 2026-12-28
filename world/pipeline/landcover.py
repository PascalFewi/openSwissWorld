"""Land cover from OpenStreetMap polygons: one ground feature per polygon (clipped to the area)
with `landcover` simplified as in docs/DATA-INPUTS.md § Ground, and a raster of which feature
covers each pixel (later, smaller polygons win), for the Explorer's ground materials.

swissTLM3D Bodenbedeckung is not read yet; ground without a polygon gets the area default
(see world/place.ts).
"""

from __future__ import annotations

from collections import Counter

import numpy as np
from PIL import Image
from rasterio import features as rf
from rasterio.transform import from_bounds
from shapely.geometry import Polygon, box

from .area import Area
from .buildings import Urban, seed_of
from .terrain import Grid

OSM_KEYS = ("landuse", "natural", "leisure", "amenity", "place", "crop", "sport", "wetland", "leaf_type", "surface", "meadow", "water")


def classify(t: dict, elevation: float) -> str | None:
    lu, nat, lei, am = t.get("landuse"), t.get("natural"), t.get("leisure"), t.get("amenity")
    if nat == "glacier":
        return "glacier"
    if nat in ("bare_rock", "cliff", "rock", "stone"):
        return "rock"
    if nat in ("scree", "shingle"):
        return "scree"
    if nat == "water" or t.get("water") or lu in ("reservoir", "basin") or t.get("waterway") == "riverbank":
        return "water"
    if nat == "wetland":
        return "wetland"
    if lu == "forest" or nat == "wood":
        return "forest"
    if nat == "grassland":
        return "alpine-meadow" if elevation >= 1800 else "meadow"
    if lu == "meadow":
        return "pasture" if t.get("meadow") == "pasture" else ("alpine-meadow" if elevation >= 1800 else "meadow")
    if lu == "pasture":
        return "pasture"
    if lu in ("grass", "village_green", "greenfield"):
        return "meadow"
    if lu == "farmland":
        return "field"
    if lu == "vineyard":
        return "vineyard"
    if lu == "orchard":
        return "orchard"
    if lei == "garden" or lu == "allotments":
        return "garden"
    if lei in ("park", "playground"):
        return "park"
    if lu == "cemetery" or am == "grave_yard":
        return "cemetery"
    if lei in ("pitch", "sports_centre", "track", "stadium", "golf_course"):
        return "sports"
    if lu in ("residential", "commercial", "retail") or t.get("place") == "square" or am in ("parking", "school"):
        return "urban"
    if lu == "industrial":
        return "industrial"
    if lu == "railway":
        return "railway"
    if lu == "construction":
        return "construction"
    if lu in ("quarry", "landfill") or nat == "sand":
        return "gravel"
    return None


def _relevant(t: dict) -> bool:
    if "building" in t:
        return False
    return any(k in t for k in ("landuse", "natural", "leisure", "place")) or t.get("amenity") in ("parking", "school", "grave_yard")


class Landcover:
    def __init__(self, area: Area, size: int):
        self.area = area
        self.size = size
        self.t = from_bounds(area.e0, area.n0, area.e1, area.n1, size, size)
        self.index = np.zeros((size, size), np.uint32)  # feature index + 1
        self.classes: list[str | None] = [None]

    def at(self, e, n) -> list[str | None]:
        col = np.clip(((np.asarray(e) - self.area.e0) / self.area.size * self.size).astype(int), 0, self.size - 1)
        row = np.clip(((self.area.n1 - np.asarray(n)) / self.area.size * self.size).astype(int), 0, self.size - 1)
        return [self.classes[i] for i in self.index[row, col]]

    def png(self) -> Image.Image:
        """Feature index + 1 as RGB (r + 256 g + 65536 b), north up."""
        i = self.index
        rgb = np.stack([(i & 255), (i >> 8) & 255, (i >> 16) & 255], -1).astype(np.uint8)
        return Image.fromarray(rgb, "RGB")


def extract(area: Area, osm_data: dict, dtm: Grid, base_m: float, slope, aspect, urban: Urban, size: int = 1024):
    clip = box(area.e0, area.n0, area.e1, area.n1)
    e_0, n_0 = area.origin
    items = []
    for a in osm_data["areas"]:
        t = a["tags"]
        if not _relevant(t):
            continue
        for k, poly in enumerate(a["polygons"]):
            if len(poly[0]) < 4:
                continue
            p = Polygon(poly[0], [h for h in poly[1:] if len(h) >= 4])
            if not p.is_valid:
                p = p.buffer(0)
            whole = float(p.area)
            g = p.intersection(clip)
            for j, part in enumerate(getattr(g, "geoms", [g])):
                if part.is_empty or part.geom_type != "Polygon" or part.area < 25:
                    continue
                items.append((a, k, j, part, whole))
    # Large first, so smaller (more specific) polygons are drawn over them.
    items.sort(key=lambda x: -x[3].area)
    lc = Landcover(area, size)
    feats = []
    stats = Counter()
    forests = []
    for a, k, j, part, whole in items:
        t = a["tags"]
        c = part.representative_point()
        elev = float(dtm.sample(c.x, c.y))
        r_ = int(np.clip((dtm.n1 - c.y) / dtm.step, 0, slope.shape[0] - 1))
        c_ = int(np.clip((c.x - dtm.e0) / dtm.step, 0, slope.shape[1] - 1))
        cls = classify(t, elev)
        if cls == "water":
            continue  # water bodies are features of their own (ways.py)
        inputs = {
            "region": area.region,
            "canton": area.canton,
            "elevationM": round(elev, 1),
            "slopeDeg": round(float(slope[r_, c_]), 1),
            "aspectDeg": round(float(aspect[r_, c_]), 0),
            "urban": urban.classify(c.x, c.y, elev),
            "areaM2": round(whole, 0),
        }
        if cls:
            inputs["landcover"] = cls
        osm = {key: t[key] for key in OSM_KEYS if key in t}
        if osm:
            inputs["osm"] = osm
        if cls == "forest":
            forests.append(part)
        fid = f"g:{a['id']}:{k}.{j}"
        cx, cz = float(c.x - e_0), float(-(c.y - n_0))
        simple = part.simplify(1.0, preserve_topology=True)
        ring = np.asarray(simple.exterior.coords)[:-1]
        feats.append({
            "fid": fid,
            "domain": "ground",
            "source": {"osm": f"{a.get('kind', 'way')}/{a['id']}"},
            "seed": seed_of(fid),
            "at": [round(cx, 2), round(elev - base_m, 2), round(cz, 2)],
            "inputs": inputs,
            "ring": [[round(float(e - e_0 - cx), 2), round(float(-(n - n_0) - cz), 2)] for e, n in ring],
            "partM2": round(float(part.area), 0),
        })
        lc.classes.append(cls)
        mask = rf.rasterize([(part, 1)], out_shape=(size, size), transform=lc.t, fill=0).astype(bool)
        lc.index[mask] = len(feats)
        stats[f"landcover:{cls}"] += 1
    from shapely import union_all

    forest_geom = union_all(forests) if forests else None
    return feats, lc, forest_geom, dict(stats)
