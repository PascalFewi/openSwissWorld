"""Builds the data part of an area package: terrain, aerial texture, land cover raster and the
features with their rule inputs. world/place.ts then applies the rules (placements.json).

    python -m pipeline.build --area bergun          (from world/; see docs/EXPLORER.md)

Cache (downloads, never committed): $OSW_WORLD_CACHE or ~/.cache/osw-world. Output (git-ignored):
world/out/<area>/ (with the measured building meshes, pipeline/literal.py).
"""

from __future__ import annotations

import argparse
import json
import os
import time
from pathlib import Path

import numpy as np
from PIL import Image
from pyproj import Transformer

from . import aerial, alignment, bridges, buildings, landcover, lifts, literal, osm, points, portals, register, terrain, trees, ways
from shapely.geometry import box
from .area import load_areas

WORLD = Path(__file__).resolve().parents[1]
FORMAT = "osw-area"
VERSION = 1
ATTRIBUTION = [
    "© swisstopo: swissALTI3D, swissSURFACE3D, SWISSIMAGE, swissBUILDINGS3D, Vegetation 3D",
    "Forest mix rate NFI © BAFU/WSL",
    "Bundesamt für Statistik; Eidg. Gebäude- und Wohnungsregister (GWR)",
    "© OpenStreetMap contributors, ODbL",
]


def default_cache() -> Path:
    return Path(os.environ.get("OSW_WORLD_CACHE") or Path.home() / ".cache" / "osw-world")


def default_pbf(cache: Path) -> Path:
    return Path(os.environ.get("OSW_WORLD_PBF") or cache / "switzerland-latest.osm.pbf")


def build(area_id: str, cache: Path, pbf: Path, out_root: Path, ortho_size: int = 4096) -> Path:
    areas = load_areas()
    area = areas[area_id]
    out = out_root / area.id
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    timings: dict[str, float] = {}
    last = [t0]

    def step(name: str, msg: str = "") -> None:
        now = time.time()
        timings[name] = round(now - last[0], 1)
        last[0] = now
        print(f"[{now - t0:6.1f} s] {name} {msg}", flush=True)

    dtm = terrain.load_dtm(area, cache)
    slope, aspect = dtm.slope_aspect()
    base_m = float(np.floor(dtm.h.min()) - 2)
    step("terrain", f"{dtm.h.shape} {dtm.h.min():.0f}–{dtm.h.max():.0f} m")
    air = aerial.load(area, cache)
    step("aerial", f"{air.rgb.shape}")
    osm_data = osm.extract_many(pbf, [area], cache)[area.id]
    step("osm", f"{len(osm_data['lines'])} lines, {len(osm_data['areas'])} areas, {len(osm_data['points'])} points")
    reg = register.load(area, cache)
    step("register", f"{len(reg.rows)} entries")
    b_feats, b_unplaced, b_stats, urban = buildings.extract(area, cache, dtm, base_m, reg, air, osm_data, slope, aspect)
    step("buildings", json.dumps(b_stats))
    # Horizontal alignment of roads, railways and trams (docs/domains/infrastructure.md, part 1),
    # clear of the buildings (not of canopies over the tracks, which stand on posts).
    solid = [f for f in b_feats if not ((f.get("inputs") or {}).get("coversRail") or ((f.get("inputs") or {}).get("osm") or {}).get("building") == "roof")]
    osm_data, a_stats = alignment.align(osm_data, area.region, points.footprints_of(area, solid))
    step("alignment", json.dumps(a_stats))
    uncarved = dtm.h.copy()  # the hillside the portals' wing walls retain (portals.py)
    w_feats, w_unplaced, w_stats, clear = ways.extract(area, osm_data, dtm, base_m, air, urban, bridges.Surface(area, cache), points.footprints_of(area, b_feats))
    step("ways", json.dumps(w_stats))
    pt_feats, pt_unplaced, pt_stats = portals.extract(area, osm_data, dtm, base_m, w_feats, box(area.e0, area.n0, area.e1, area.n1), uncarved)
    step("portals", json.dumps(pt_stats))
    g_feats, lc, forests, g_stats = landcover.extract(area, osm_data, dtm, base_m, slope, aspect, urban)
    step("landcover", f"{len(g_feats)} polygons")
    t_feats, t_unplaced, t_stats = trees.extract(area, cache, dtm, base_m, air, clear, lc.at, urban, forests)
    step("trees", json.dumps(t_stats))
    p_feats, p_unplaced, p_stats = points.extract(area, osm_data, dtm, base_m, urban, lifts.station_polygons(area, b_feats), lifts.station_ends(osm_data, dtm, area),
                                                 points.footprints_of(area, b_feats), points.Decks(area, base_m, osm_data, w_feats))
    step("points", json.dumps(p_stats))
    l_feats, l_unplaced, l_stats = lifts.extract(area, osm_data, dtm, base_m, b_feats)
    step("lifts", json.dumps(l_stats))

    # Background ground: what ground without a polygon is (median height, the area's settlement).
    centre_h = float(np.median(dtm.h))
    background = {
        "region": area.region,
        "canton": area.canton,
        "elevationM": round(centre_h, 1),
        "landcover": "alpine-meadow" if centre_h >= 1800 else "meadow",
        "urban": "alpine" if centre_h >= 1500 else "rural",
    }

    # Terrain after carving, as 16-bit heights.
    h = dtm.h
    lo, hi = float(h.min()), float(h.max())
    scale = (hi - lo) / 65535 or 1.0
    q = np.round((h - lo) / scale).astype("<u2")
    (out / "terrain.bin").write_bytes(q.tobytes())
    Image.fromarray(air.resized(ortho_size)).save(out / "ortho.jpg", quality=88)
    lc.png().save(out / "landcover.png")
    features = {
        "format": "osw-features",
        "version": VERSION,
        "area": area.id,
        "background": background,
        "features": b_feats + w_feats + pt_feats + g_feats + t_feats + p_feats + l_feats,
        "unplaced": b_unplaced + w_unplaced + pt_unplaced + t_unplaced + p_unplaced + l_unplaced,
        "stats": {"alignment": a_stats, "buildings": b_stats, "ways": w_stats, "portals": pt_stats, "landcover": g_stats, "trees": t_stats, "points": p_stats, "lifts": l_stats},
    }
    (out / "features.json").write_text(json.dumps(features, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    to_wgs = Transformer.from_crs(2056, 4326, always_xy=True)
    lon0, lat0 = to_wgs.transform(*area.origin)
    step("writing")
    manifest = {
        "format": FORMAT,
        "version": VERSION,
        "id": area.id,
        "name": area.name,
        "region": area.region,
        "canton": area.canton,
        "note": area.note,
        "origin": {"e": area.origin[0], "n": area.origin[1], "lat": lat0, "lon": lon0},
        "bounds": {"e0": area.e0, "n0": area.n0, "e1": area.e1, "n1": area.n1},
        "sizeM": area.size,
        "baseM": base_m,
        "terrain": {"file": "terrain.bin", "encoding": "uint16le", "cols": h.shape[1], "rows": h.shape[0], "stepM": dtm.step, "minM": lo, "scaleM": scale},
        "ortho": {"file": "ortho.jpg", "size": ortho_size},
        "landcover": {"file": "landcover.png", "size": lc.size, "encoding": "feature index + 1 as r + 256 g + 65536 b; 0 = background"},
        "features": "features.json",
        "placements": "placements.json",
        "attribution": ATTRIBUTION,
        "built": time.strftime("%Y-%m-%d %H:%M"),
        "timings": {**timings, "pipeline": round(time.time() - t0, 1)},
    }
    (out / "manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False), encoding="utf-8")
    # The measured building meshes (the Explorer's default buildings, literal.py), in the same frame.
    n_mesh, n_tri = literal.export(area.id, out_root, cache)
    step("meshes", f"{n_mesh} buildings, {n_tri} triangles")
    manifest["meshes"] = {"file": "meshes.json", "data": "meshes.bin", "ground": "ground.bin", "buildings": n_mesh, "triangles": n_tri}
    manifest["timings"] = {**timings, "pipeline": round(time.time() - t0, 1)}
    (out / "manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"[{time.time() - t0:6.1f} s] done: {out}", flush=True)
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--area", required=True, help="area id from world/areas.json, or 'all'")
    ap.add_argument("--cache", type=Path, default=None)
    ap.add_argument("--pbf", type=Path, default=None)
    ap.add_argument("--out", type=Path, default=WORLD / "out")
    ap.add_argument("--ortho", type=int, default=4096, help="aerial texture size in pixels")
    args = ap.parse_args()
    cache = args.cache or default_cache()
    pbf = args.pbf or default_pbf(cache)
    if not pbf.exists():
        raise SystemExit(f"OpenStreetMap extract not found: {pbf} (download switzerland-latest.osm.pbf from Geofabrik)")
    ids = sorted(load_areas()) if args.area == "all" else args.area.split(",")
    if len(ids) > 1:
        osm.extract_many(pbf, [load_areas()[i] for i in ids], cache)  # one pass for all
    failed = []
    for i in ids:
        try:
            build(i, cache, pbf, args.out, args.ortho)
        except Exception:  # one broken area must not stop the others
            import traceback

            traceback.print_exc()
            failed.append(i)
    if failed:
        raise SystemExit(f"failed: {', '.join(failed)}")


if __name__ == "__main__":
    main()
