"""Buildings: swisstopo's swissBUILDINGS3D shells (3D Tiles), measured into the fields of
docs/DATA-INPUTS.md § Buildings and joined with the building register (GWR) and OpenStreetMap.

Per shell: footprint ring, eave and ridge height above the lowest ground point, roof form, ridge
direction, mean pitch, roof material and colour (measured in SWISSIMAGE, aerial.py), whether it
shares a wall with a neighbour, the street it faces. The rules (rules/buildings.yaml, applied by
world/place.ts) decide the catalogue type; the generator builds it on this footprint.

Reading the tiles is ported from openHomeCycling tools/world/world/buildings.py.
"""

from __future__ import annotations

import hashlib
import math
import re
from collections import Counter
from pathlib import Path

import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import polygonize

from . import aerial as aerial_
from . import lifts as lifts_
from . import register as gwr
from .area import Area
from .terrain import Grid
from .tiles3d import decode, ecef_to_lv95, leaf_tiles

TILESET = "ch.swisstopo.swissbuildings3d.3d/v1"
#: Shells without a floor: the walls' outline is cut this far below the lowest eave (_wall_outline).
WALL_CUT_M = 1.0
#: Loose ends of the cut closer than this are joined (a ring left open by a tiny gap in the mesh).
WALL_GAP_M = 1.0

#: OSM keys on a building polygon (or a point inside it) that the building rules read.
OSM_KEYS = (
    "building", "amenity", "shop", "tourism", "historic", "man_made", "power", "leisure", "railway", "aerialway",
    "tower:type", "roof:shape", "ruins", "military", "craft", "sport", "greenhouse", "denomination", "name",
)


def seed_of(text: str) -> int:
    """Stable 32-bit seed."""
    return int.from_bytes(hashlib.blake2b(text.encode(), digest_size=4).digest(), "little")


def _shells(area: Area, cache: Path) -> list[tuple[str, str, np.ndarray, np.ndarray]]:
    """(uuid, objektart, LV95 positions, faces) per building, each building once."""
    urls = leaf_tiles(TILESET, area, cache)
    seen: dict[tuple[str, str], int] = {}
    owner: set[str] = set()
    parts: list = []
    for url in urls:
        tile = decode(url, cache)
        uuids = tile.batch.get("UUID", [])
        kinds = tile.batch.get("OBJEKTART", [])
        index = {u: i for i, u in enumerate(uuids)}
        for mesh in tile.meshes:
            p_all = ecef_to_lv95(mesh.positions)
            if mesh.batch_ids is not None:
                # Draco stores the ids quantized (4.996 for 5): round, never truncate.
                face_batch = np.rint(mesh.batch_ids[mesh.faces[:, 0]]).astype(int)
                groups = [(int(b), mesh.faces[face_batch == b]) for b in np.unique(face_batch)]
            else:
                groups = [(None, mesh.faces)]
            for b, faces in groups:
                if b is not None and b < len(uuids) and uuids[b]:
                    uuid, objektart = str(uuids[b]), str(kinds[b]) if b < len(kinds) else ""
                else:
                    m = re.search(r"ID_([0-9A-Fa-f-]{36})", mesh.name or "")
                    uuid = m.group(1) if m else f"{url}#{len(parts)}"
                    i = index.get(uuid)
                    objektart = str(kinds[i]) if i is not None and i < len(kinds) else ""
                used = np.unique(faces)
                remap = np.full(len(p_all), -1)
                remap[used] = np.arange(len(used))
                p = p_all[used]
                if not area.contains(p[:, 0].mean(), p[:, 1].mean()):
                    continue
                key = (uuid, url)
                if key in seen:
                    i = seen[key]
                    u, o, p0, f0 = parts[i]
                    parts[i] = (u, o or objektart, np.vstack([p0, p]), np.vstack([f0, remap[faces] + len(p0)]))
                    continue
                if uuid in owner:
                    continue
                owner.add(uuid)
                seen[key] = len(parts)
                parts.append((uuid, objektart, p, remap[faces]))
    return parts


def _roof_form(n: np.ndarray, a: np.ndarray) -> tuple[str, float | None, float]:
    """Roof form, ridge direction (radians in the local frame, from +x towards +z) and mean pitch
    from the roof faces' unit normals `n` (LV95: e, n, up) and areas `a`."""
    total = float(a.sum())
    if total <= 0:
        return "flat", None, 0.0
    pitch = np.degrees(np.arccos(np.clip(n[:, 2], -1, 1)))
    flat = pitch < 8
    mean_pitch = float((pitch * a).sum() / total)
    if a[flat].sum() > 0.7 * total:
        return "flat", None, mean_pitch
    sloped = ~flat
    az = (np.degrees(np.arctan2(n[sloped, 0], n[sloped, 1])) + 360) % 360  # direction the face looks
    w = a[sloped]
    bins = np.zeros(36)
    np.add.at(bins, (az // 10).astype(int) % 36, w)
    smooth = bins + np.roll(bins, 1) + np.roll(bins, -1)
    peaks = []
    for k in np.argsort(-smooth):
        if smooth[k] < 0.08 * w.sum():
            break
        if all(min(abs(k - q), 36 - abs(k - q)) > 3 for q in peaks):
            peaks.append(int(k))
    mean_pitch = float((pitch[sloped] * w).sum() / max(w.sum(), 1e-9))
    main = peaks[0] * 10 + 5 if peaks else 0
    # The ridge runs across the main slope. A slope looking towards azimuth A (from north,
    # clockwise) points along (sin A, −cos A) in the local frame (x east, z south); the ridge,
    # turned 90° from it, along (cos A, sin A): its angle from +x towards +z is A itself.
    ridge = math.radians(main)

    def opposite(p: int, q: int) -> bool:
        d = abs(p - q) % 36
        return abs(d - 18) <= 3

    if len(peaks) == 1:
        return "shed", ridge, mean_pitch
    if len(peaks) == 2 and opposite(peaks[0], peaks[1]):
        return "gable", ridge, mean_pitch
    if len(peaks) == 4:
        pair = [q for q in peaks[1:] if opposite(peaks[0], q)]
        others = [q for q in peaks[1:] if q not in pair]
        if pair and len(others) == 2 and opposite(others[0], others[1]):
            minor = smooth[others[0]] + smooth[others[1]]
            major = smooth[peaks[0]] + smooth[pair[0]]
            return ("half-hip" if minor < 0.25 * major else "hip"), ridge, mean_pitch
    if len(peaks) == 2:
        return "complex", ridge, mean_pitch
    return "complex", ridge, mean_pitch


#: Railways a canopy can stand over.
RAIL_UNDER_ROOF = {"rail", "narrow_gauge", "light_rail", "tram", "subway", "funicular", "monorail"}
#: A building is over the tracks when railways run inside it (footprint shrunk by 0.3 m) for at
#: least this share of its longer side.
COVERS_RAIL_SHARE = 0.6


def covers_rail(fp: Polygon, rails: list, tree) -> bool:
    """Whether railways run through the building lengthwise (a station canopy or train shed)."""
    if tree is None:
        return False
    inner = fp.buffer(-0.3)
    if inner.is_empty:
        return False
    inside = sum(rails[int(i)].intersection(inner).length for i in tree.query(inner))
    return inside >= COVERS_RAIL_SHARE * max(_oriented_size(fp))


def _party_walls(ring: np.ndarray, neighbours: list[Polygon], step: float = 0.5, out_m: float = 0.4, share: float = 0.5) -> list[int]:
    """Indices of footprint edges (ring order, as published) shared with a neighbour: on at least
    `share` of their length a neighbouring footprint lies `out_m` outside the wall."""
    signed = float(np.sum(ring[:, 0] * np.roll(ring[:, 1], -1) - np.roll(ring[:, 0], -1) * ring[:, 1]))
    out = []
    for i in range(len(ring)):
        (e0, n0), (e1, n1) = ring[i], ring[(i + 1) % len(ring)]
        length = math.hypot(e1 - e0, n1 - n0)
        if length < 0.3:
            continue
        de, dn = (e1 - e0) / length, (n1 - n0) / length
        oe, on = (dn, -de) if signed > 0 else (-dn, de)  # outward normal
        k = max(1, int(length / step))
        t = (np.arange(k) + 0.5) * length / k
        xe, xn = e0 + de * t + oe * out_m, n0 + dn * t + on * out_m
        hit = np.zeros(k, bool)
        for nb in neighbours:
            hit |= shapely.contains_xy(nb, xe, xn)
        if hit.mean() >= share:
            out.append(i)
    return out


def _oriented_size(poly: Polygon) -> tuple[float, float]:
    r = poly.minimum_rotated_rectangle
    xy = np.asarray(r.exterior.coords)[:4]
    a = float(np.hypot(*(xy[1] - xy[0])))
    b = float(np.hypot(*(xy[2] - xy[1])))
    return max(a, b), min(a, b)


def _wall_outline(tri: np.ndarray, roof: np.ndarray) -> Polygon | None:
    """The walls' outline: a horizontal cut through the shell between the ground and the lowest
    eave (WALL_CUT_M below it): the exact wall line, whatever the roof's overhang. Loose ends
    closer than WALL_GAP_M are joined; a single open chain (a party wall left out of the mesh)
    is closed by the straight line between its ends."""
    z = tri[:, :, 2]
    bottom = float(z.min())
    eave = float(z[roof].min()) if roof.any() else float(z.max())
    h = max(bottom + 0.3, eave - WALL_CUT_M)
    if h >= eave - 0.05:
        return None
    d = z - h
    cross = (d.min(axis=1) < 0) & (d.max(axis=1) > 0)
    segs = set()
    for t, dd in zip(tri[cross], d[cross]):
        pts = []
        for i, j in ((0, 1), (1, 2), (2, 0)):
            if (dd[i] < 0) != (dd[j] < 0):
                u = dd[i] / (dd[i] - dd[j])
                pts.append(tuple(np.round(t[i, :2] + u * (t[j, :2] - t[i, :2]), 2)))
        if len(pts) == 2 and pts[0] != pts[1]:
            segs.add(tuple(sorted(pts)))  # faces stored twice give the same segment once
    if len(segs) < 3:
        return None
    lines = shapely.union_all([LineString(sg) for sg in segs])
    # A ring left open by a tiny missing face or a rounding step: join loose ends that lie close.
    count: Counter = Counter()
    for g in getattr(lines, "geoms", [lines]):
        count[g.coords[0]] += 1
        count[g.coords[-1]] += 1
    loose = [np.array(c) for c, k in count.items() if k == 1]
    closing = []
    while len(loose) >= 2:
        i, j = min(((i, j) for i in range(len(loose)) for j in range(i + 1, len(loose))),
                   key=lambda ij: np.linalg.norm(loose[ij[0]] - loose[ij[1]]))
        if np.linalg.norm(loose[i] - loose[j]) > WALL_GAP_M:
            break
        closing.append(LineString([loose[i], loose[j]]))
        loose = [q for k, q in enumerate(loose) if k not in (i, j)]
    if len(loose) == 2:
        # One open chain: a wall shared with an attached neighbour is not in the mesh (party
        # walls); the line between the chain's ends is that wall.
        closing.append(LineString([loose[0], loose[1]]))
    if closing:
        lines = shapely.union_all([lines, *closing])
    polys = list(polygonize(lines))
    if not polys:
        return None
    out = shapely.union_all(polys)
    if out.geom_type != "Polygon":
        out = max(getattr(out, "geoms", [out]), key=lambda g: g.area)
    return Polygon(out.exterior)


def _footprint(tri: np.ndarray, roof: np.ndarray, under: np.ndarray) -> Polygon | None:
    def union(mask):
        polys = shapely.polygons(np.ascontiguousarray(tri[mask][:, :, :2]))
        polys = polys[shapely.is_valid(polys) & (shapely.area(polys) > 0.005)]
        if not len(polys):
            return None
        try:
            return shapely.union_all(polys)
        except shapely.errors.GEOSException:
            # Nearly coincident triangle edges: union on a 1 cm grid instead.
            return shapely.union_all(polys, grid_size=0.01)

    top = union(roof | (~under))
    floor = union(under) if under.any() else None
    fp = None
    walls = _wall_outline(tri, roof) if floor is None or top is None or floor.area < 0.6 * top.area else None
    if floor is not None and top is not None and floor.area >= 0.6 * top.area:
        fp = floor
    elif walls is not None and top is not None and 0.5 * top.area <= walls.area <= 1.02 * top.area:
        # No floor (roofs as single sheets): the walls' outline, not the roof's.
        fp = walls
    elif top is not None:
        # Roof outline without the overhang.
        shrunk = top.buffer(-0.4, join_style="mitre")
        fp = shrunk if shrunk.area >= 0.5 * top.area else top
    if fp is None or fp.is_empty:
        return None
    if fp.geom_type != "Polygon":
        fp = max(getattr(fp, "geoms", [fp]), key=lambda g: g.area)
    fp = Polygon(fp.exterior).simplify(0.2, preserve_topology=True)
    if not fp.is_valid:
        fp = fp.buffer(0)
        if fp.geom_type != "Polygon":
            fp = max(getattr(fp, "geoms", [fp]), key=lambda g: g.area)
    return fp if fp.area >= 4 else None


class Urban:
    """Settlement density: built-up share within 100 m, on 10 m cells. Gives `urban`."""

    def __init__(self, area: Area, footprints: list[Polygon]):
        from rasterio import features
        from rasterio.transform import from_bounds
        from scipy import ndimage

        self.area = area
        self.cell = 10.0
        size = int(round(area.size / self.cell))
        self.t = from_bounds(area.e0, area.n0, area.e1, area.n1, size, size)
        mask = np.zeros((size, size), np.float32)
        if footprints:
            mask = features.rasterize([(p, 1) for p in footprints], out_shape=(size, size), transform=self.t, fill=0, all_touched=False).astype(np.float32)
        r = int(100 / self.cell)
        yy, xx = np.mgrid[-r : r + 1, -r : r + 1]
        disc = (xx * xx + yy * yy <= r * r).astype(np.float32)
        self.cover = ndimage.convolve(mask, disc / disc.sum(), mode="constant")

    def coverage(self, e, n) -> np.ndarray:
        col = np.clip(((np.asarray(e) - self.area.e0) / self.cell).astype(int), 0, self.cover.shape[1] - 1)
        row = np.clip(((self.area.n1 - np.asarray(n)) / self.cell).astype(int), 0, self.cover.shape[0] - 1)
        return self.cover[row, col]

    def classify(self, e: float, n: float, elevation: float) -> str:
        c = float(self.coverage(e, n))
        city = self.area.region.endswith("-city") or self.area.region in ("geneva", "basel")
        if c >= 0.28:
            return "town-centre"
        if c >= 0.07:
            return "suburb" if city else "village"
        if elevation >= 1500:
            return "alpine"
        return "rural"


def extract(
    area: Area,
    cache: Path,
    dtm: Grid,
    base_m: float,
    register: gwr.Register,
    air: aerial_.Aerial,
    osm_data: dict,
    slope: np.ndarray,
    aspect: np.ndarray,
) -> tuple[list[dict], list[dict], dict, Urban]:
    """Building features, unplaced items (with reasons) and statistics."""
    parts = _shells(area, cache)
    unplaced: list[dict] = []
    shells = []
    for uuid, objektart, p, faces in parts:
        tri = p[faces]
        nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        a2 = np.linalg.norm(nrm, axis=1)
        keep = a2 > 1e-6
        tri, nrm, a2 = tri[keep], nrm[keep] / a2[keep, None], a2[keep] / 2
        if not len(tri):
            unplaced.append({"fid": f"b:{uuid}", "domain": "buildings", "reason": "empty shell"})
            continue
        roof = nrm[:, 2] > 0.3
        under = nrm[:, 2] < -0.3
        fp = _footprint(tri, roof, under)
        if fp is None:
            unplaced.append({"fid": f"b:{uuid}", "domain": "buildings", "reason": "no usable footprint"})
            continue
        shells.append((uuid, objektart, tri, nrm, a2, roof, fp))

    footprints = [s[6] for s in shells]
    urban = Urban(area, footprints)
    fp_tree = STRtree(footprints) if footprints else None
    reg_tree = STRtree([Point(x, y) for x, y in zip(register.e, register.n)]) if len(register.e) else None
    used_register: set[int] = set()

    osm_buildings = [(a["tags"], Polygon(a["polygons"][0][0])) for a in osm_data["areas"] if "building" in a["tags"] and len(a["polygons"][0][0]) >= 4]
    osm_buildings = [(t, p if p.is_valid else p.buffer(0)) for t, p in osm_buildings]
    osm_tree = STRtree([p for _, p in osm_buildings]) if osm_buildings else None
    landuse = [(a["tags"], Polygon(a["polygons"][0][0])) for a in osm_data["areas"] if a["tags"].get("landuse") in ("cemetery",) or a["tags"].get("amenity") == "grave_yard"]
    pois = [(pt["tags"], Point(pt["at"])) for pt in osm_data["points"] if any(k in pt["tags"] for k in ("amenity", "shop", "tourism", "craft"))]
    poi_tree = STRtree([p for _, p in pois]) if pois else None
    roads = [
        LineString(l["line"]) for l in osm_data["lines"]
        if l["tags"].get("highway") in ("primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "pedestrian", "service", "trunk")
        and len(l["line"]) >= 2
    ]
    road_tree = STRtree(roads) if roads else None
    # Ropeway ends: the building standing at one is that lift's station (lifts.py).
    stations = lifts_.assign_stations(footprints, lifts_.station_ends(osm_data, dtm, area))
    # Railways (not in tunnels): a building they run through lengthwise is a roof over the tracks.
    rails = [LineString(l["line"]) for l in osm_data["lines"] if l["tags"].get("railway") in RAIL_UNDER_ROOF
             and len(l["line"]) > 1 and l["tags"].get("tunnel") in (None, "no")]
    rail_tree = STRtree(rails) if rails else None
    e_0, n_0 = area.origin

    feats: list[dict] = []
    stats = Counter()
    for k, (uuid, objektart, tri, nrm, a2, roof, fp) in enumerate(shells):
        ring = np.asarray(fp.exterior.coords)[:-1]
        c = fp.centroid
        # Lowest ground point under the walls (corners and edge midpoints).
        probe = np.vstack([ring, (ring + np.roll(ring, -1, axis=0)) / 2, [[c.x, c.y]]])
        ground = dtm.sample(probe[:, 0], probe[:, 1])
        base = float(ground.min())
        z = tri[:, :, 2]
        if roof.any():
            rz = tri[roof][:, :, 2]
            eave = float(np.percentile(rz, 5) - base)
            ridge = float(rz.max() - base)
        else:
            eave = ridge = float(z.max() - base)
        eave = max(eave, 1.8)
        ridge = max(ridge, eave)
        form, ridge_angle, pitch = _roof_form(nrm[roof], a2[roof]) if roof.any() else ("flat", None, 0.0)
        flat = form == "flat"
        measured = aerial_.roof(air, tri[roof][:, :, :2], flat) if roof.any() else None
        length, width = _oriented_size(fp)
        elev = float(base)
        r_, c_ = int(np.clip((dtm.n1 - c.y) / dtm.step, 0, slope.shape[0] - 1)), int(np.clip((c.x - dtm.e0) / dtm.step, 0, slope.shape[1] - 1))
        urb = urban.classify(c.x, c.y, elev)

        # Register: entries inside the footprint (1 m tolerance); the largest one describes it.
        row = None
        if reg_tree is not None:
            zone = fp.buffer(1.0)
            hits = [int(i) for i in reg_tree.query(zone) if zone.contains(Point(register.e[i], register.n[i]))]
            if hits:
                best = max(hits, key=lambda i: float(register.rows[i].get("GAREA") or 0))
                row = register.rows[best]
                used_register.update(hits)
        reg = gwr.inputs_of(row)
        use = gwr.use_of(row, float(fp.area), eave, urb, objektart)

        # OSM: the building polygon covering most of this footprint, and points inside.
        osm: dict = {}
        if osm_tree is not None:
            best_overlap = 0.0
            for i in osm_tree.query(fp):
                t, poly = osm_buildings[int(i)]
                try:
                    ov = poly.intersection(fp).area
                except shapely.errors.GEOSException:
                    continue
                if ov > best_overlap and ov > 0.3 * min(fp.area, poly.area):
                    best_overlap = ov
                    osm = {key: t[key] for key in OSM_KEYS if key in t}
        near = fp.buffer(0.5) if poi_tree is not None else None
        for t, pt in (pois[int(i)] for i in (sorted(poi_tree.query(near)) if near is not None else [])):  # first one wins, as before
            if near.contains(pt):
                for key in OSM_KEYS:
                    if key in t and key not in osm:
                        osm[key] = t[key]
        for t, poly in landuse:
            if poly.is_valid and poly.contains(c):
                osm["landuse"] = t.get("landuse", "cemetery")
        if "name" in osm:
            osm["name"] = True  # only whether it exists; the text stays at runtime
        station = stations.get(k)

        # Neighbours sharing a wall, and the footprint edges they share (no windows, eaves or
        # designed facades there; gpt/fit.ts keeps the measured shell for mid-row houses).
        neighbours = []
        if fp_tree is not None:
            neighbours = [footprints[int(i)] for i in fp_tree.query(fp.buffer(0.3)) if int(i) != k and footprints[int(i)].distance(fp) < 0.3]
        attached = bool(neighbours)
        party = _party_walls(ring, neighbours) if neighbours else []
        # The street the building faces: the nearest point of a road within 40 m.
        front = None
        if road_tree is not None:
            i = road_tree.nearest(c)
            if i is not None:
                line = roads[int(i)]
                if line.distance(c) < 40:
                    q = line.interpolate(line.project(c))
                    front = (math.degrees(math.atan2(q.x - c.x, q.y - c.y)) + 360) % 360

        inputs: dict = {
            "region": area.region,
            "canton": area.canton,
            "elevationM": round(elev, 1),
            "slopeDeg": round(float(slope[r_, c_]), 1),
            "aspectDeg": round(float(aspect[r_, c_]), 0),
            "urban": urb,
            "use": use,
            **reg,
            "footprintM2": round(float(fp.area), 1),
            "eaveM": round(eave, 2),
            "ridgeM": round(ridge, 2),
            "lengthM": round(length, 2),
            "widthM": round(width, 2),
            "roof": form,
            "roofPitchDeg": round(pitch, 1),
            "roofMaterial": aerial_.ROOF_NAMES[measured.material] if measured is not None else "unknown",
            "attached": attached,
            **({"coversRail": True} if covers_rail(fp, rails, rail_tree) else {}),
        }
        if measured is not None:
            inputs["roofColour"] = "#%02x%02x%02x" % tuple(int(v) for v in measured.rgb)
        if front is not None:
            inputs["frontBearingDeg"] = round(front, 1)
        if osm:
            inputs["osm"] = osm
        if station is not None:
            inputs["lift"] = station["aerialway"]
            inputs["liftEnd"] = station["end"]
            inputs["liftBearingDeg"] = station["bearingDeg"]
            stats["liftStations"] += 1
        if objektart:
            inputs["tlm"] = {"objektart": objektart}
        x, zl = c.x - e_0, -(c.y - n_0)
        footprint = [[round(float(e - c.x), 3), round(float(-(n - c.y)), 3)] for e, n in ring]
        anchor = {"type": "building", "footprint": footprint, "eaveM": inputs["eaveM"], "ridgeM": inputs["ridgeM"], "roof": form}
        if party:
            anchor["partyWalls"] = party
            stats["partyWalls"] += 1
        if ridge_angle is not None and form != "flat":
            anchor["ridgeAngle"] = round(ridge_angle, 4)
        if front is not None:
            anchor["frontBearingDeg"] = inputs["frontBearingDeg"]
        if station is not None:
            # A station opens towards its rope, whatever street it stands on.
            anchor["lineBearingDeg"] = station["bearingDeg"]
        feats.append({
            # One register entry can cover several shells (wings, annexes): the shell names the feature,
            # the entry gives the seed (the same colours for all parts of one building).
            "fid": f"b:{uuid}",
            "domain": "buildings",
            "source": {"swissbuildings3d": uuid, **({"egid": row["EGID"]} if row else {}), **({"aerialway": f"way/{station['way']}"} if station else {})},
            "seed": seed_of(row["EGID"] if row else uuid),
            "at": [round(x, 3), round(base - base_m, 3), round(zl, 3)],
            "inputs": inputs,
            "anchor": anchor,
        })
        stats["buildings"] += 1
        stats["withRegister"] += row is not None
        stats["roofMeasured"] += measured is not None
        stats[f"roof:{form}"] += 1
    # Register entries that no shell holds (new buildings, buildings under construction, errors).
    for i, row in enumerate(register.rows):
        if i in used_register or not area.contains(register.e[i], register.n[i]):
            continue
        unplaced.append({
            "fid": f"b:{row.get('EGID')}", "domain": "buildings", "reason": "register entry without a 3D shell",
            "at": [round(float(register.e[i] - e_0), 1), round(float(-(register.n[i] - n_0)), 1)],
            "gklas": row.get("GKLAS"),
        })
        stats["registerWithoutShell"] += 1
    return feats, unplaced, dict(stats), urban
