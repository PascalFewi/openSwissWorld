"""The measured swissBUILDINGS3D meshes of an area, for the Explorer's buildings
(generators/buildings/literal.ts; the default, `#buildings=generated` shows the generated ones).

Writes world/out/<area>/meshes.bin (float32 triangles, x y z per vertex in the package's local
frame: x = east - E0, y = height - baseM, z = -(north - N0)) and meshes.json (fid -> [first triangle,
triangle count]), and ground.bin: the terrain (swissALTI3D) around each building on a 1 m grid in
the same frame, float32, indexed in meshes.json as ground: fid -> [first value, x0, z0, nx, nz] (node
i, j at x0 + i, z0 + j; row j holds nx values). Part of every area build (pipeline.build, after the
manifest); git-ignored like the rest of world/out, never committed or shipped.

What a building serves (the rope of a lift ending at it, a station's track) depends on the rules'
choices and is linked by world/place.ts (world/literal-links.ts, links.json).

    python -m pipeline.literal bergun appenzell zurich     (only the meshes, from world/)
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

from .area import load_areas
from .buildings import _shells
from .terrain import load_dtm

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "world" / "out"
FORMAT = "osw-literal-meshes"


def export(area_id: str, out_root: Path = OUT, cache: Path | None = None) -> tuple[int, int]:
    """Writes the area's meshes next to its package (out_root/<area>, which has the manifest)."""
    area = load_areas()[area_id]
    out = out_root / area_id
    base = json.loads((out / "manifest.json").read_text(encoding="utf-8"))["baseM"]
    e0, n0 = area.origin
    if cache is None:
        from .build import default_cache  # build.py runs this export: import it lazily

        cache = default_cache()
    dtm = load_dtm(area, cache)
    chunks, index, first = [], {}, 0
    grounds, gindex, gfirst = [], {}, 0
    for uuid, _, p, faces in _shells(area, cache):
        tri = p[faces]  # (n, 3, 3) LV95 east, north, height
        nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        tri = tri[np.linalg.norm(nrm, axis=1) > 1e-6]
        if not len(tri):
            continue
        local = np.stack([tri[..., 0] - e0, tri[..., 2] - base, -(tri[..., 1] - n0)], axis=-1).astype(np.float32)
        chunks.append(local.reshape(-1))
        index[f"b:{uuid}"] = [first, len(tri)]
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
    (out / "meshes.bin").write_bytes(np.concatenate(chunks).tobytes() if chunks else b"")
    (out / "ground.bin").write_bytes(np.concatenate(grounds).tobytes() if grounds else b"")
    (out / "meshes.json").write_text(json.dumps({"format": FORMAT, "triangles": first, "index": index, "ground": gindex}), encoding="utf-8")
    return len(index), first


if __name__ == "__main__":
    for a in sys.argv[1:]:
        n, t = export(a)
        print(a, "buildings", n, "triangles", t)
