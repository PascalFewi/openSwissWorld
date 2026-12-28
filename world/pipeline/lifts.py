"""Aerial ropeways from OpenStreetMap (`aerialway=*` ways) and their stations.

A ropeway is drawn straight from its first to its last point (ropeways are straight in plan),
clipped to the area. Its inputs carry what the lift generator needs to stand on the real ground:
the terrain profile under the line, the mapped pylons (`aerialway=pylon` nodes on the way) and
what is at each end:

- `building`: a measured building stands at the end (within STATION_REACH_M). That building *is*
  the station: buildings.py gives it `lift`/`liftEnd`, the rules turn it into a cable-car station
  on its own footprint, and the lift draws no terminal of its own there.
- `open`: nothing mapped; the lift draws its own terminal (an open drive station).
- `cut`: the line leaves the area here; no terminal, the rope runs on to the edge.

OSM draws aerialways uphill (first point = bottom station); the terrain decides when both ends
lie in the area.
"""

from __future__ import annotations

import math
from collections import Counter

import numpy as np
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon, box

from .area import Area
from .terrain import Grid

#: aerialway values drawn as ropeways (their ends can have a station building).
ROPEWAYS = {"cable_car", "gondola", "mixed_lift", "chair_lift", "t-bar", "j-bar", "platter", "drag_lift", "rope_tow", "goods"}
#: Conveyor belts on the ground: drawn along the terrain, no stations. zip_line and the rest are not drawn.
CONVEYORS = {"magic_carpet"}
#: Profile spacing for conveyors (m): they lie on the ground.
CONVEYOR_STEP_M = 1.0
#: A building this close to a line end (m) is its station.
STATION_REACH_M = 6.0
#: Mapped pylon nodes this close to a vertex of the way (m) count as that vertex.
PYLON_MATCH_M = 1.0
#: Terrain profile spacing along the line (m); coarser for long lines.
PROFILE_STEP_M = 5.0
PROFILE_MAX = 400
OSM_TAGS = ("aerialway", "usage", "aerialway:occupancy")


def ropeways(osm_data: dict) -> list[dict]:
    return [l for l in osm_data["lines"] if l["tags"].get("aerialway") in ROPEWAYS and len(l["line"]) >= 2]


def _bottom_first(line: list, dtm: Grid, area: Area) -> bool:
    """Whether the way's first point is its lower end (OSM convention; the terrain when both ends are in the area)."""
    a, b = line[0], line[-1]
    if area.contains(*a) and area.contains(*b):
        ha, hb = dtm.sample([a[0], b[0]], [a[1], b[1]])
        if abs(hb - ha) > 2:
            return bool(ha < hb)
    return True


def station_ends(osm_data: dict, dtm: Grid, area: Area) -> list[dict]:
    """Both ends of every ropeway: point (LV95), the way, its aerialway, whether it is the top, and
    the bearing the rope leaves in (degrees from north, clockwise, towards the next vertex)."""
    out = []
    for l in ropeways(osm_data):
        up = _bottom_first(l["line"], dtm, area)
        line = l["line"]
        for i, pt, nxt in ((0, line[0], line[1]), (1, line[-1], line[-2])):
            bearing = math.degrees(math.atan2(nxt[0] - pt[0], nxt[1] - pt[1])) % 360
            out.append({"way": l["id"], "aerialway": l["tags"]["aerialway"], "end": "top" if (i == 1) == up else "bottom",
                        "at": Point(pt), "bearingDeg": round(bearing, 1)})
    return out


def assign_stations(footprints: list[Polygon], ends: list[dict]) -> dict[int, dict]:
    """Footprint index to the lift end it is the station of. Every end goes to the nearest
    footprint within STATION_REACH_M (one building per end; a building at two ends keeps the nearer)."""
    out: dict[int, tuple[float, dict]] = {}
    tree = STRtree(footprints) if footprints and ends else None
    for e in ends if tree is not None else []:
        best = None
        for k in (int(i) for i in tree.query(e["at"].buffer(STATION_REACH_M))):
            d = footprints[k].distance(e["at"])
            if d <= STATION_REACH_M and (best is None or d < best[0]):
                best = (d, k)
        if best is not None and (best[1] not in out or best[0] < out[best[1]][0]):
            out[best[1]] = (best[0], e)
    return {k: e for k, (_, e) in out.items()}


#: A station node this close to a line end (m) belongs to that lift.
NODE_REACH_M = 60.0


def lift_of(pt: Point, ends: list[dict]) -> str | None:
    """The aerialway of the ropeway with the end nearest to a station node (within NODE_REACH_M)."""
    best = min(((e["at"].distance(pt), e) for e in ends), key=lambda x: x[0], default=None)
    return best[1]["aerialway"] if best and best[0] <= NODE_REACH_M else None


def station_polygons(area: Area, building_feats: list[dict]) -> list[Polygon]:
    """Footprints (LV95) of the buildings that became lift stations."""
    e_0, n_0 = area.origin
    out = []
    for f in building_feats:
        if not f["inputs"].get("liftEnd"):
            continue
        ax, _, az = f["at"]
        out.append(Polygon([(e_0 + ax + x, n_0 - (az + z)) for x, z in f["anchor"]["footprint"]]))
    return out


def out_of_station(pt: Point, stations: list[Polygon], toward: Point | None) -> Point | None:
    """A station node mapped inside its station building: the spot 3 m in front of the wall, on
    the side of `toward` (the nearest road) when given. None when the node is not inside one."""
    for poly in stations:
        if poly.buffer(1.0).contains(pt):
            ring = poly.buffer(3.0, join_style=2).exterior
            target = toward if toward is not None else pt
            return ring.interpolate(ring.project(target))
    return None


def extract(area: Area, osm_data: dict, dtm: Grid, base_m: float, building_feats: list[dict]):
    """Lift features (domain `lifts`), unplaced items and statistics."""
    e_0, n_0 = area.origin
    frame = box(area.e0, area.n0, area.e1, area.n1)
    # Which line ends got a building (buildings.py decided it).
    with_building: set[tuple[int, str]] = set()
    for f in building_feats:
        way = f.get("source", {}).get("aerialway")
        if way:
            with_building.add((int(way.split("/")[1]), f["inputs"]["liftEnd"]))
    pylon_pts = np.array([p["at"] for p in osm_data["points"] if p["tags"].get("aerialway") == "pylon"], float).reshape(-1, 2)

    feats, unplaced = [], []
    stats = Counter()
    for l in osm_data["lines"]:
        kind = l["tags"].get("aerialway")
        if not kind or len(l["line"]) < 2:
            continue
        fid = f"w:{l['id']}"
        if not LineString(l["line"]).intersects(frame):
            continue
        if kind not in ROPEWAYS and kind not in CONVEYORS:
            unplaced.append({"fid": fid, "domain": "lifts", "reason": f"aerialway={kind} is neither a ropeway nor a conveyor (not drawn)"})
            stats[f"skipped:{kind}"] += 1
            continue
        up = _bottom_first(l["line"], dtm, area)
        pts = l["line"] if up else l["line"][::-1]  # bottom to top
        a, b = np.array(pts[0], float), np.array(pts[-1], float)
        length = float(np.hypot(*(b - a)))
        least = 4 if kind in CONVEYORS else 10
        if length < least:
            unplaced.append({"fid": fid, "domain": "lifts", "reason": f"shorter than {least} m"})
            continue
        whole = LineString([a, b])
        straight = whole.intersection(frame)
        if straight.is_empty or straight.geom_type != "LineString" or straight.length < least:
            unplaced.append({"fid": fid, "domain": "lifts", "reason": "its straight line misses the area"})
            continue
        s0, s1 = sorted((whole.project(Point(straight.coords[0])), whole.project(Point(straight.coords[-1]))))
        u = (b - a) / length
        p0, p1 = a + u * s0, a + u * s1
        span = s1 - s0

        def end_kind(cut: bool, which: str) -> str:
            if cut:
                return "cut"
            return "building" if (l["id"], which) in with_building else "open"

        ends = [end_kind(s0 > 0.5, "bottom"), end_kind(s1 < length - 0.5, "top")]

        # Terrain under the line, relative to its first point.
        step = CONVEYOR_STEP_M if kind in CONVEYORS else PROFILE_STEP_M
        n = min(PROFILE_MAX, max(2, int(math.ceil(span / step)) + 1))
        ss = np.linspace(0, span, n)
        xy = p0[None, :] + u[None, :] * ss[:, None]
        hs = dtm.sample(xy[:, 0], xy[:, 1])
        h0 = float(hs[0])

        # Mapped pylons: inner vertices of the way that are aerialway=pylon nodes, as distances along the clipped line.
        pylons: list[float] = []
        if len(pylon_pts):
            for v in np.array(pts[1:-1], float).reshape(-1, 2):
                if np.min(np.hypot(*(pylon_pts - v).T)) <= PYLON_MATCH_M:
                    s = float(np.dot(v - a, u)) - s0
                    if 1.0 < s < span - 1.0:
                        pylons.append(round(s, 1))

        t = l["tags"]
        osm = {k: t[k] for k in OSM_TAGS if k in t}
        if "name" in t:
            osm["name"] = True
        inputs = {
            "region": area.region,
            "canton": area.canton,
            "elevationM": round(h0, 1),
            "osm": osm,
            "lengthM": round(span, 1),
            "riseM": round(float(hs[-1]) - h0, 1),
            "groundM": [round(float(h) - h0, 1) for h in hs],
            "ends": ends,
        }
        if pylons:
            inputs["pylonsM"] = sorted(pylons)
        dx, dz = float(p1[0] - p0[0]), float(-(p1[1] - p0[1]))
        feats.append({
            "fid": fid,
            "domain": "lifts",
            "source": {"osm": f"way/{l['id']}"},
            "seed": _seed(fid),
            "at": [round(float(p0[0] - e_0), 2), round(h0 - base_m, 2), round(float(-(p0[1] - n_0)), 2)],
            "inputs": inputs,
            "line": [[0.0, 0.0, 0.0], [round(dx, 2), inputs["riseM"], round(dz, 2)]],
        })
        stats["lifts"] += 1
        stats[f"lifts:{kind}"] += 1
        stats["lifts:pylonsMapped"] += len(pylons)
        for e in ends:
            stats[f"lifts:end:{e}"] += 1
    return feats, unplaced, dict(stats)


def _seed(text: str) -> int:
    from .buildings import seed_of

    return seed_of(text)
