"""Building study (variant C): the literal swissBUILDINGS3D meshes of an area, for the Explorer.

Writes world/out-study/<area>/meshes.bin (float32 triangles, x y z per vertex in the package's
local frame: x = east - E0, y = height - baseM, z = -(north - N0)) and meshes.json (fid ->
[first triangle, triangle count]), and ground.bin: the terrain (swissALTI3D) around each building on a
1 m grid in the same frame, float32, indexed in meshes.json as ground: fid -> [first value, x0, z0,
nx, nz] (node i, j at x0 + i, z0 + j; row j holds nx values). Study data only: git-ignored, never committed or shipped.

meshes.json also links buildings to what they serve (`links`, by building fid, all relative to the
building's placement, from world/out/<area>/placements.json and the compiled catalogue):

- `rope`: an aerialway ending at the building (a `building` end of a lift line): where the line's
  end is (`at`, x z), the plan direction the ropes leave in (`dir`), the height they arrive at
  (`y`), the rope gauge, and the carrier's size (`hang`: rope to carrier floor, `width` across the
  line, `kind`: the lift system). The height is the lift's own (terrain at the end plus the lift's
  terminal rope height), but never above the station's measured eave at the wall the line crosses
  less ROPE_UNDER_EAVE_M: the ropes come down to the station instead of running into its roof.
  `liftEnds` (by lift fid) carries that height back to the lift: [first end, last end], null for
  an end without a station; `wallM` and `liftWalls` the distance along the line from its end out
  to the station's wall (the lift ends its ropes on the station's rope deck or outdoor wheel just
  beyond it). Surface lifts (T-bar) are linked too: their rope keeps its own height (it ends at an
  outdoor wheel), the cable systems' is kept under the eave.
- `rail`: a railway station's nearest track (`at`: the nearest point of a railway line within
  RAIL_REACH_M, `distM`: its distance from the footprint, `side`: the footprint edge facing it).

    python -m pipeline.literal bergun appenzell zurich
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from shapely.geometry import LineString, Point, Polygon

from .area import load_areas
from .build import default_cache
from .buildings import _shells
from .terrain import load_dtm

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "world" / "out"
STUDY = ROOT / "world" / "out-study"
CATALOGUE = ROOT / "pack" / "out" / "catalogue.json"

#: The ropes arrive at least this far below the eave of the wall they enter (portal lintel, clearance).
ROPE_UNDER_EAVE_M = 1.1
#: A railway station's track within this distance (m) of its footprint.
RAIL_REACH_M = 40.0
#: A lift's building end belongs to the station building within this distance (m) of it.
ROPE_REACH_M = 8.0
#: Lift systems whose ropes run into their station building (surface lifts end at an outdoor wheel).
ROPE_SYSTEMS = {"aerial-tramway", "gondola", "chairlift"}
#: Lift systems linked to the building they end at: the ropes above, and surface lifts, whose rope
#: ends at an outdoor bull wheel by the building (its own height, not kept under the eave).
LINKED_SYSTEMS = ROPE_SYSTEMS | {"t-bar", "material-ropeway"}
STATION_IDS = ("railway-station", "station-town", "station-city", "mountain-railway-station")


def _catalogue() -> dict:
    try:
        entries = json.loads(CATALOGUE.read_text(encoding="utf-8"))["entries"]
    except (OSError, ValueError, KeyError):
        return {}
    return {e["id"]: e for e in (entries if isinstance(entries, list) else entries.values()) if "id" in e}


def _top_at(tri: np.ndarray, x: float, z: float) -> float | None:
    """Highest point of a building's mesh (n, 3, 3 local x y z) over the plan point (x, z)."""
    a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]
    d = (b[:, 2] - c[:, 2]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 2] - c[:, 2])
    ok = np.abs(d) > 1e-9
    d = np.where(ok, d, 1)
    l1 = ((b[:, 2] - c[:, 2]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (z - c[:, 2])) / d
    l2 = ((c[:, 2] - a[:, 2]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (z - c[:, 2])) / d
    l3 = 1 - l1 - l2
    hit = ok & (l1 >= -1e-4) & (l2 >= -1e-4) & (l3 >= -1e-4)
    if not hit.any():
        return None
    return float(np.max((l1 * a[:, 1] + l2 * b[:, 1] + l3 * c[:, 1])[hit]))


def _rope(lift: dict, k: int, b: dict, tri: np.ndarray | None, cat: dict) -> dict | None:
    """The rope link of station `b` at end k (0 first, 1 last) of `lift` (placements)."""
    pts = lift["anchor"]["points"]
    e = np.array(pts[0] if k == 0 else pts[-1], float) + [lift["at"][0], lift["at"][2]]
    o = np.array(pts[1] if k == 0 else pts[-2], float) + [lift["at"][0], lift["at"][2]]
    f = o - e
    if np.hypot(*f) < 1:
        return None
    f /= np.hypot(*f)
    entry = cat.get(lift["id"], {})
    carrier = cat.get(entry.get("carrier", ""), {})
    ground = lift["inputs"].get("groundM") or [0, 0]
    y = lift["at"][1] + float(ground[0] if k == 0 else ground[-1]) + float(entry.get("terminalRopeM", 4.5)) - b["at"][1]
    gauge = float(entry.get("ropeGaugeM", 4.9))
    width = float(carrier.get("widthM", 2.6))
    hang = float(carrier.get("hangerM", 2.3)) + float(carrier.get("heightM", 1.4))
    at = e - [b["at"][0], b["at"][2]]
    # Where the line meets the station: the footprint edge it crosses, on the side it leaves to.
    fp = Polygon(b["anchor"]["footprint"])
    line = LineString([at - f * 300, at + f * 300])
    cross = fp.exterior.intersection(line)
    pts_ = [np.array(g.coords[0]) for g in getattr(cross, "geoms", [cross]) if not g.is_empty and g.geom_type == "Point"]
    c = max(pts_, key=lambda p: float(np.dot(p - at, f))) if pts_ else None
    # The station wall: how far out along the line from its end the line crosses the footprint.
    wall = round(float(np.dot(c - at, f)), 2) if c is not None else None
    system = str(entry.get("system", lift["inputs"].get("osm", {}).get("aerialway", "")))
    if c is not None and tri is not None and system in ROPE_SYSTEMS:
        n = np.array([-f[1], f[0]])
        half = (gauge + width) / 2
        tops = [_top_at(tri, *(c - f * 0.6 + n * s)) for s in np.linspace(-half, half, 7)]
        tops = [t for t in tops if t is not None]
        if tops:
            y = min(y, min(tops) - ROPE_UNDER_EAVE_M)
    return {"at": [round(float(at[0]), 2), round(float(at[1]), 2)], "dir": [round(float(f[0]), 4), round(float(f[1]), 4)], "y": round(float(y), 2),
            "gauge": gauge, "hang": round(hang, 2), "width": width, "kind": system, "wallM": wall}


def _rail(b: dict, rails: list[dict]) -> dict | None:
    """The nearest railway line point within RAIL_REACH_M of a station's footprint."""
    fp = Polygon([(x + b["at"][0], z + b["at"][2]) for x, z in b["anchor"]["footprint"]])
    best = None
    for r in rails:
        line = LineString([(x + r["at"][0], z + r["at"][2]) for x, z in r["anchor"]["points"]])
        d = fp.distance(line)
        if d <= RAIL_REACH_M and (best is None or d < best[0]):
            best = (d, line)
    if best is None:
        return None
    d, line = best
    q = line.interpolate(line.project(fp.centroid))
    # The footprint edge facing the track: the one nearest to that point.
    ring = list(fp.exterior.coords)[:-1]
    side = min(range(len(ring)), key=lambda i: LineString([ring[i], ring[(i + 1) % len(ring)]]).distance(q))
    return {"at": [round(q.x - b["at"][0], 2), round(q.y - b["at"][2], 2)], "distM": round(float(d), 1), "side": side}


def links(area_id: str, local: dict[str, np.ndarray]) -> tuple[dict, dict, dict]:
    """Building links (`rope`, `rail`), the lift end heights and station wall distances, from the area's placements."""
    try:
        ps = json.loads((OUT / area_id / "placements.json").read_text(encoding="utf-8"))["placements"]
    except (OSError, ValueError, KeyError):
        return {}, {}, {}
    cat = _catalogue()
    buildings = [p for p in ps if p["domain"] == "buildings" and (p.get("anchor") or {}).get("type") == "building"]
    out: dict[str, dict] = {}
    lift_ends: dict[str, list] = {}
    lift_walls: dict[str, list] = {}
    for lift in ps:
        a = lift.get("anchor") or {}
        if lift["domain"] != "lifts" or a.get("type") != "line" or len(a.get("points", [])) < 2:
            continue
        ends = lift["inputs"].get("ends") or []
        if cat.get(lift["id"], {}).get("system") not in LINKED_SYSTEMS:
            continue
        for k, kind in enumerate(ends[:2]):
            if kind != "building":
                continue
            pts = a["points"]
            e = np.array(pts[0] if k == 0 else pts[-1], float) + [lift["at"][0], lift["at"][2]]
            near = [(Polygon([(x + b["at"][0], z + b["at"][2]) for x, z in b["anchor"]["footprint"]]).distance(Point(e)), b) for b in buildings if b["inputs"].get("lift")]
            near = [nb for nb in near if nb[0] <= ROPE_REACH_M]
            if not near:
                continue
            b = min(near, key=lambda nb: nb[0])[1]
            rope = _rope(lift, k, b, local.get(b["fid"]), cat)
            if rope is None:
                continue
            out.setdefault(b["fid"], {})["rope"] = rope
            lift_ends.setdefault(lift["fid"], [None, None])[k] = round(rope["y"] + b["at"][1] - lift["at"][1], 2)
            lift_walls.setdefault(lift["fid"], [None, None])[k] = rope["wallM"]
    rails = [p for p in ps if p["domain"] == "rail" and (p.get("anchor") or {}).get("type") == "line" and len(p["anchor"]["points"]) > 1]
    for b in buildings:
        if any(s in b["id"] for s in STATION_IDS) or b["inputs"].get("use") == "station":
            r = _rail(b, rails)
            if r:
                out.setdefault(b["fid"], {})["rail"] = r
    return out, lift_ends, lift_walls


def export(area_id: str) -> tuple[int, int]:
    area = load_areas()[area_id]
    base = json.loads((OUT / area_id / "manifest.json").read_text(encoding="utf-8"))["baseM"]
    e0, n0 = area.origin
    dtm = load_dtm(area, default_cache())
    chunks, index, first = [], {}, 0
    grounds, gindex, gfirst = [], {}, 0
    # Lift stations' meshes relative to their placement (for the rope links).
    placed = {}
    try:
        placed = {p["fid"]: p["at"] for p in json.loads((OUT / area_id / "placements.json").read_text(encoding="utf-8"))["placements"] if p["domain"] == "buildings" and p["inputs"].get("lift")}
    except (OSError, ValueError, KeyError):
        pass
    local_of: dict[str, np.ndarray] = {}
    for uuid, _, p, faces in _shells(area, default_cache()):
        tri = p[faces]  # (n, 3, 3) LV95 east, north, height
        nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        tri = tri[np.linalg.norm(nrm, axis=1) > 1e-6]
        if not len(tri):
            continue
        local = np.stack([tri[..., 0] - e0, tri[..., 2] - base, -(tri[..., 1] - n0)], axis=-1).astype(np.float32)
        chunks.append(local.reshape(-1))
        index[f"b:{uuid}"] = [first, len(tri)]
        if f"b:{uuid}" in placed:
            pa = placed[f"b:{uuid}"]
            local_of[f"b:{uuid}"] = local.astype(np.float64) - np.array(pa, float)
        first += len(tri)
        # Terrain around the building, 2 m beyond its mesh.
        x0, z0 = np.floor(local[..., 0].min()) - 2, np.floor(local[..., 2].min()) - 2
        nx = int(np.ceil(local[..., 0].max()) + 2 - x0) + 1
        nz = int(np.ceil(local[..., 2].max()) + 2 - z0) + 1
        gx, gz = np.meshgrid(x0 + np.arange(nx), z0 + np.arange(nz))
        g = dtm.sample(gx.ravel() + e0, n0 - gz.ravel()) - base
        grounds.append(g.astype(np.float32))
        gindex[f"b:{uuid}"] = [gfirst, float(x0), float(z0), nx, nz]
        gfirst += g.size
    link, lift_ends, lift_walls = links(area_id, local_of)
    out = STUDY / area_id
    out.mkdir(parents=True, exist_ok=True)
    (out / "meshes.bin").write_bytes(np.concatenate(chunks).tobytes() if chunks else b"")
    (out / "ground.bin").write_bytes(np.concatenate(grounds).tobytes() if grounds else b"")
    (out / "meshes.json").write_text(json.dumps({"format": "osw-literal-meshes", "triangles": first, "index": index, "ground": gindex, "links": link, "liftEnds": lift_ends, "liftWalls": lift_walls}), encoding="utf-8")
    return len(index), first


if __name__ == "__main__":
    for a in sys.argv[1:]:
        n, t = export(a)
        print(a, "buildings", n, "triangles", t)
