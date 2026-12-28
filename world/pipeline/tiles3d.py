"""Reads swisstopo's 3D Tiles (3d.geo.admin.ch): finds the leaf tiles over an area and decodes
b3dm (meshes with a batch table), i3dm (instances) and cmpt (several of those), into LV95.

Ported from openHomeCycling tools/world/world/tiles3d.py; probes now cover lowland heights too.
"""

from __future__ import annotations

import json
import math
import struct
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urljoin

import DracoPy
import numpy as np
import requests
from pyproj import Transformer

from .area import Area
from .fetch import get, get_json

BASE = "https://3d.geo.admin.ch/"
_TO_ECEF = Transformer.from_crs(2056, 4978, always_xy=True)
_TO_LV95 = Transformer.from_crs(4978, 2056, always_xy=True)


def ecef_to_lv95(xyz: np.ndarray) -> np.ndarray:
    """ECEF points to LV95 east, north and height above the ellipsoid (not yet above sea)."""
    e, n, h = _TO_LV95.transform(xyz[:, 0], xyz[:, 1], xyz[:, 2])
    return np.column_stack([e, n, h])


def _probe_points(area: Area) -> np.ndarray:
    es = np.linspace(area.e0, area.e1, 9)
    ns = np.linspace(area.n0, area.n1, 9)
    pts = [(e, n, h) for e in es for n in ns for h in (300.0, 600.0, 900.0, 1300.0, 1700.0, 2200.0, 2600.0, 3200.0)]
    x, y, z = _TO_ECEF.transform(*np.array(pts).T)
    return np.column_stack([x, y, z])


def _overlaps(bv: dict, area: Area, probes: np.ndarray) -> bool:
    if "region" in bv:
        w, s, e, n = bv["region"][:4]
        aw, as_, ae, an = (math.radians(v) for v in area.wgs84_bbox(margin_m=30))
        return w <= ae and e >= aw and s <= an and n >= as_
    if "box" in bv:
        c = np.array(bv["box"][:3])
        axes = np.array(bv["box"][3:]).reshape(3, 3)
        d = probes - c
        inside = np.ones(len(d), bool)
        for a in axes:
            inside &= np.abs(d @ a) <= (a @ a) * 1.0001
        if inside.any():
            return True
        # A small box inside the area holds none of the probe points: test its centre.
        e, n, _ = ecef_to_lv95(c[None])[0]
        return area.contains(e, n, margin_m=30)
    return True


def leaf_tiles(tileset: str, area: Area, cache: Path) -> list[str]:
    """Content URLs of the most detailed tiles over the area."""
    probes = _probe_points(area)
    found: list[str] = []

    def walk(url: str, node: dict) -> None:
        if not _overlaps(node["boundingVolume"], area, probes):
            return
        content = node.get("content")
        if content:
            href = urljoin(url, content.get("uri") or content.get("url"))
            if href.endswith(".json"):
                walk(href, get_json(href, cache)["root"])
            elif not node.get("children") or node.get("refine", "").upper() == "ADD":
                found.append(href)
        for child in node.get("children", []):
            walk(url, child)

    root_url = BASE + tileset + "/tileset.json"
    walk(root_url, get_json(root_url, cache)["root"])
    return found


# ---------------------------------------------------------------------------------------------
# Decoding


@dataclass
class Mesh:
    """Triangles in ECEF, with the node or batch they belong to."""

    positions: np.ndarray  # (n, 3) float64, ECEF
    faces: np.ndarray  # (m, 3) int
    name: str | None
    batch_ids: np.ndarray | None = None


@dataclass
class Tile:
    meshes: list[Mesh] = field(default_factory=list)
    batch: dict = field(default_factory=dict)
    #: For i3dm: instance positions (ECEF) and scales, per glTF model URL.
    instances: list[tuple[str, np.ndarray, np.ndarray]] = field(default_factory=list)


def _quat_matrix(q: list[float]) -> np.ndarray:
    x, y, z, w = q
    return np.array(
        [
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
        ]
    )


def _node_matrix(node: dict) -> np.ndarray:
    m = np.eye(4)
    if "matrix" in node:
        return np.array(node["matrix"]).reshape(4, 4).T
    r = _quat_matrix(node.get("rotation", [0, 0, 0, 1]))
    s = np.diag(node.get("scale", [1, 1, 1]))
    m[:3, :3] = r @ s
    m[:3, 3] = node.get("translation", [0, 0, 0])
    return m


# glTF is Y up; 3D Tiles are Z up.
_Y_UP_TO_Z_UP = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]], float)


def _decode_glb(glb: bytes, rtc: np.ndarray | None) -> list[Mesh]:
    json_len = struct.unpack("<I", glb[12:16])[0]
    gltf = json.loads(glb[20 : 20 + json_len])
    off = 20 + json_len
    bin_chunk = b""
    if off < len(glb):
        bin_len = struct.unpack("<I", glb[off : off + 4])[0]
        bin_chunk = glb[off + 8 : off + 8 + bin_len]

    def view(i: int) -> bytes:
        bv = gltf["bufferViews"][i]
        start = bv.get("byteOffset", 0)
        return bin_chunk[start : start + bv["byteLength"]]

    def accessor(i: int) -> np.ndarray:
        a = gltf["accessors"][i]
        dtype = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[
            a["componentType"]
        ]
        n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        raw = view(a["bufferView"])
        start = a.get("byteOffset", 0)
        return np.frombuffer(raw, dtype, a["count"] * n, start).reshape(-1, n)

    meshes: list[Mesh] = []

    def visit(index: int, parent: np.ndarray) -> None:
        node = gltf["nodes"][index]
        m = parent @ _node_matrix(node)
        if "mesh" in node:
            for prim in gltf["meshes"][node["mesh"]]["primitives"]:
                draco = prim.get("extensions", {}).get("KHR_draco_mesh_compression")
                batch = None
                if draco:
                    d = DracoPy.decode(view(draco["bufferView"]))
                    pos = np.asarray(d.points, np.float64).reshape(-1, 3)
                    faces = np.asarray(d.faces, np.int64).reshape(-1, 3)
                    bid = draco["attributes"].get("_BATCHID")
                    if bid is not None:
                        attr = d.get_attribute_by_unique_id(bid)
                        if attr is not None:
                            batch = np.asarray(attr["data"]).reshape(-1)
                else:
                    pos = accessor(prim["attributes"]["POSITION"]).astype(np.float64)
                    faces = accessor(prim["indices"]).reshape(-1, 3).astype(np.int64)
                    if "_BATCHID" in prim["attributes"]:
                        batch = accessor(prim["attributes"]["_BATCHID"]).reshape(-1)
                world = (_Y_UP_TO_Z_UP @ m @ np.column_stack([pos, np.ones(len(pos))]).T).T[:, :3]
                if rtc is not None:
                    world = world + rtc
                meshes.append(Mesh(world, faces, node.get("name"), batch))
        for child in node.get("children", []):
            visit(child, m)

    scene = gltf["scenes"][gltf.get("scene", 0)]
    for root in scene["nodes"]:
        visit(root, np.eye(4))
    return meshes


def _tables(data: bytes, off: int, ft_json: int, ft_bin: int, bt_json: int, bt_bin: int):
    ft = json.loads(data[off : off + ft_json]) if ft_json else {}
    off += ft_json
    ftb = data[off : off + ft_bin]
    off += ft_bin
    bt = json.loads(data[off : off + bt_json]) if bt_json else {}
    off += bt_json + bt_bin
    return ft, ftb, bt, off


#: Leaves the tileset lists but the server does not have (403/404), per build: they are empty.
MISSING: list[str] = []


def decode(url: str, cache: Path, tile: Tile | None = None) -> Tile:
    """The tile at `url`. A leaf the tileset lists but the server refuses (403 or 404: it does not
    exist) is an empty tile, noted in MISSING, so one gap in swisstopo's data does not stop a build."""
    try:
        data = get(url, cache)
    except requests.HTTPError as e:
        if e.response is None or e.response.status_code not in (403, 404):
            raise
        MISSING.append(url)
        return tile or Tile()
    return _decode_bytes(data, url, cache, tile or Tile())


def _decode_bytes(data: bytes, url: str, cache: Path, tile: Tile) -> Tile:
    magic = data[:4]
    if magic == b"cmpt":
        count = struct.unpack("<I", data[12:16])[0]
        off = 16
        for _ in range(count):
            length = struct.unpack("<I", data[off + 8 : off + 12])[0]
            _decode_bytes(data[off : off + length], url, cache, tile)
            off += length
    elif magic == b"b3dm":
        _, _, _, ftj, ftb, btj, btb = struct.unpack("<4sIIIIII", data[:28])
        ft, _, bt, off = _tables(data, 28, ftj, ftb, btj, btb)
        rtc = np.array(ft["RTC_CENTER"]) if "RTC_CENTER" in ft else None
        tile.meshes.extend(_decode_glb(data[off:], rtc))
        tile.batch = bt
    elif magic == b"i3dm":
        _, _, _, ftj, ftb, btj, btb, fmt = struct.unpack("<4sIIIIIII", data[:32])
        ft, fbin, _, off = _tables(data, 32, ftj, ftb, btj, btb)
        n = ft["INSTANCES_LENGTH"]

        def prop(name: str, dtype, k: int):
            p = ft.get(name)
            if p is None:
                return None
            return np.frombuffer(fbin, dtype, n * k, p["byteOffset"]).reshape(n, k)

        pos = prop("POSITION", np.float32, 3)
        if pos is None:
            q = prop("POSITION_QUANTIZED", np.uint16, 3).astype(np.float64)
            pos = np.array(ft["QUANTIZED_VOLUME_OFFSET"]) + q / 65535.0 * np.array(ft["QUANTIZED_VOLUME_SCALE"])
        pos = pos.astype(np.float64)
        if "RTC_CENTER" in ft:
            pos = pos + np.array(ft["RTC_CENTER"])
        scale = prop("SCALE", np.float32, 1)
        if scale is None:
            nonuni = prop("SCALE_NON_UNIFORM", np.float32, 3)
            scale = nonuni[:, 2:3] if nonuni is not None else np.ones((n, 1), np.float32)
        model = data[off:].split(b"\0", 1)[0].decode() if fmt == 0 else "embedded"
        if fmt == 0:
            model = urljoin(url, model)
        tile.instances.append((model, pos, scale.reshape(-1).astype(np.float64)))
    else:
        raise ValueError(f"unknown tile format {magic!r} at {url}")
    return tile
