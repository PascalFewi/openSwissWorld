"""Single trees from swisstopo's vegetation layer (3D Tiles): position and height; conifer or
broadleaf and the crown colour measured from the air (aerial.py). Ported from openHomeCycling
tools/world/world/trees.py; the rules (rules/vegetation.yaml) now pick the species.
"""

from __future__ import annotations

from collections import Counter
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import LineString

from . import aerial as aerial_
from .area import Area
from .fetch import get
from .terrain import Grid
from . import tiles3d
from .tiles3d import _decode_glb, decode, ecef_to_lv95, leaf_tiles

TILESET = "ch.swisstopo.vegetation.3d/v1"
#: Trees keep this far from the edge of roads, railways and rivers (crowns overhang them in the
#: surface model the layer comes from; drawn whole, the tree would stand on the road).
CLEARANCE_M = 1.5


def _model_height(url: str, cache: Path) -> float:
    meshes = _decode_glb(get(url, cache), None)
    z = np.concatenate([m.positions[:, 2] for m in meshes])
    return float(z.max() - z.min()) or 1.0


def extract(area: Area, cache: Path, dtm: Grid, base_m: float, air: aerial_.Aerial, clear, landcover_at, urban, forests):
    """Tree features, unplaced trees and statistics.

    `landcover_at(e, n)` gives the landcover class at points; `forests` is a shapely geometry of
    mapped forest (or None)."""
    keep_off = shapely.union_all([LineString(l).buffer(w / 2 + CLEARANCE_M) for l, w in clear if len(l) > 1]) if clear else None
    if keep_off is not None:
        shapely.prepare(keep_off)
    heights: dict[str, float] = {}
    rows = []
    removed = 0
    for url in leaf_tiles(TILESET, area, cache):
        for model, pos, scale in decode(url, cache).instances:
            if model not in heights:
                heights[model] = _model_height(model, cache)
            p = ecef_to_lv95(pos)
            inside = (p[:, 0] >= area.e0) & (p[:, 0] <= area.e1) & (p[:, 1] >= area.n0) & (p[:, 1] <= area.n1)
            p, s = p[inside], scale[inside]
            if keep_off is not None and len(p):
                free = ~shapely.contains_xy(keep_off, p[:, 0], p[:, 1])
                removed += int((~free).sum())
                p, s = p[free], s[free]
            for (e, n, _), hh in zip(p, s * heights[model]):
                rows.append((e, n, hh))
    stats: Counter = Counter()
    stats["removedFromRoads"] = removed
    if tiles3d.MISSING:
        stats["missingTiles"] = len(tiles3d.MISSING)
    if not rows:
        return [], [], dict(stats)
    arr = np.array(rows, float)
    # Copies of a tree in two tiles: keep one per 0.5 m.
    key = np.round(arr[:, :2] * 2).astype(np.int64)
    _, first = np.unique(key[:, 0] * 10_000_000 + key[:, 1], return_index=True)
    arr = arr[np.sort(first)]
    e, n, h = arr[:, 0], arr[:, 1], arr[:, 2]
    seeds = (np.sin(e * 12.9898 + n * 78.233) * 43758.5453) % 1.0
    kind, crown, kstats = aerial_.trees(air, area, e, n, h, seeds)
    mix = aerial_.mix_at(area, e, n)
    ground = dtm.sample(e, n)
    classes = landcover_at(e, n)
    in_osm_forest = shapely.contains_xy(forests, e, n) if forests is not None else np.zeros(len(e), bool)
    e_0, n_0 = area.origin
    feats = []
    for i in range(len(e)):
        inputs = {
            "region": area.region,
            "canton": area.canton,
            "elevationM": round(float(ground[i]), 1),
            "heightM": round(float(h[i]), 1),
            "leaf": "broadleaf" if kind[i] == aerial_.BROADLEAF else "conifer",
            "crownColour": "#%02x%02x%02x" % tuple(int(v) for v in crown[i]),
            "inForest": bool(mix[i] >= 0 or in_osm_forest[i]),
            "urban": urban.classify(e[i], n[i], float(ground[i])),
        }
        if mix[i] >= 0:
            inputs["forestMixPct"] = int(mix[i])
        if classes[i]:
            inputs["landcover"] = classes[i]
        fid = f"t:{e[i]:.1f}:{n[i]:.1f}"
        seed = int((seeds[i] * 4294967295)) & 0xFFFFFFFF
        feats.append({
            "fid": fid,
            "domain": "trees",
            "source": {"vegetation": "swisstopo"},
            "seed": seed,
            "at": [round(float(e[i] - e_0), 2), round(float(ground[i] - base_m), 2), round(float(-(n[i] - n_0)), 2)],
            "yaw": round(float(seeds[i] * 6.2832), 3),
            "inputs": inputs,
        })
    stats["trees"] = len(feats)
    stats.update({f"leaf:{k}": v for k, v in kstats.items() if isinstance(v, int)})
    return feats, [], dict(stats)
