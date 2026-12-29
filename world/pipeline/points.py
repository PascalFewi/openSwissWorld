"""Points from OpenStreetMap (street furniture, amenities, shops, POIs) with the inputs of
rules/pois.yaml and rules/props.yaml, and a heading towards the nearest road."""

from __future__ import annotations

import math
from collections import Counter

import numpy as np
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon

from .area import Area
from . import lifts
from .buildings import Urban, seed_of
from .junctions import key
from .terrain import Grid
from .ways import DEFAULT_WIDTH, PATHS, num

#: Node tags that belong to roads, signs or rail: decided by their own domains, not here.
SKIP = {
    ("highway", "crossing"), ("highway", "traffic_signals"), ("highway", "give_way"), ("highway", "stop"),
    ("highway", "turning_circle"), ("highway", "motorway_junction"), ("highway", "speed_camera"), ("highway", "traffic_calming"),
    ("railway", "level_crossing"), ("railway", "crossing"), ("railway", "switch"), ("railway", "buffer_stop"), ("railway", "signal"),
    ("natural", "peak"), ("natural", "saddle"), ("natural", "spring"), ("natural", "tree"), ("power", "pole"), ("power", "tower"),
    ("barrier", "gate"), ("barrier", "lift_gate"), ("barrier", "kissing_gate"), ("barrier", "stile"), ("barrier", "cattle_grid"),
}
#: Amenities that open a ground floor onto the street (rules/pois.yaml shopfronts) or hang on a
#: wall. With every shop and craft, a point of these mapped inside a building goes onto its facade.
FACADE_AMENITIES = {
    "cafe", "restaurant", "fast_food", "bar", "pub", "ice_cream", "pharmacy", "bank", "atm", "post_office",
    "post_box", "parcel_locker", "vending_machine", "telephone",
}
#: Wall samples: spacing, how far out a wall must be free (no neighbour, no own wing), shortest wall.
FACADE_STEP_M, FACADE_CLEAR_M, FACADE_MIN_WALL_M = 0.5, 1.5, 2.5
#: Score of a wall spot: distance from its clear point to the nearest way, plus this many metres per
#: metre from the mapped node (the node often marks the shop's own part of the building).
FACADE_NODE_WEIGHT = 0.5
#: Two shops on one building keep this far apart along the walls (their fronts do not overlap).
FACADE_SPACING_M = 4.0
#: A shop mapped outside every building goes onto the nearest one within this distance.
FACADE_REACH_M = 2.5
#: Props on bridges (docs/domains/infrastructure.md 2.7): a point within a deck strip stands on the
#: deck, unless the deck is at least UNDER_DECK_M above the ground there and a way passes below
#: within UNDER_WAY_M (it stands under the bridge). A deck lower than DECK_ON_M above the ground
#: is not a deck there (the bridge end).
UNDER_DECK_M, UNDER_WAY_M, DECK_ON_M = 4.0, 3.0, 0.3

KEYS = (
    "amenity", "shop", "tourism", "leisure", "aerialway", "craft", "cuisine", "self_service", "mountain_pass", "building",
    "fee", "highway", "historic", "man_made", "barrier", "emergency", "information", "shelter", "shelter_type", "waste",
    "vending", "power", "railway", "public_transport", "parking", "natural",
)


class Decks:
    """Deck strips of the bridge structures (`bridges` features) and the ways below them: where a
    prop mapped on a bridge stands (docs/domains/infrastructure.md 2.7)."""

    def __init__(self, area: Area, base_m: float, osm_data: dict, features: list[dict]):
        from .bridges import deck_strip

        e0, n0 = area.origin
        self.strips, self.axes = [], []
        for f in features:
            if f.get("domain") != "bridges" or len(f.get("line") or []) < 2:
                continue
            ax, ay, az = f["at"]
            xy = np.array([[e0 + ax + q[0], n0 - (az + q[2])] for q in f["line"]])
            h = np.array([base_m + ay + q[1] for q in f["line"]])
            inp = f["inputs"]
            # LV95: north is up, so left and right are the local frame's (z south) swapped back.
            self.strips.append(deck_strip(xy, float(inp.get("deckRightM", 2)), float(inp.get("deckLeftM", 2))))
            ls = LineString(xy)
            s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))])
            self.axes.append((ls, s, h))
        self.tree = STRtree(self.strips) if self.strips else None
        self.on_bridge = {key(v) for l in osm_data["lines"] if l["tags"].get("bridge") not in (None, "no") for v in l["line"]}
        # The ways below as drawn (roads and railways off the bridges): a way that is not drawn
        # (a path on a paved square, a passage under a building) has nothing to stand beside.
        below = [LineString([(e0 + f["at"][0] + q[0], n0 - (f["at"][2] + q[2])) for q in f["line"]]) for f in features
                 if f.get("domain") in ("roads", "rail") and not f.get("bridge") and len(f.get("line") or []) >= 2]
        self.below = STRtree(below) if below else None
        self.below_lines = below

    def height(self, e: float, n: float, ground: float, tags: dict, node: tuple | None) -> tuple[str, float]:
        """("ground" | "deck" | "under", height) of a prop at (e, n)."""
        if self.tree is None:
            return "ground", ground
        pt = Point(e, n)
        for j in self.tree.query(pt, predicate="intersects"):
            ls, s, h = self.axes[int(j)]
            deck = float(np.interp(ls.project(pt), s, h))
            if deck - ground < DECK_ON_M:
                continue
            on_way = node is not None and node in self.on_bridge
            layered = (num(tags.get("layer")) or 0) >= 1
            if not on_way and not layered and deck - ground >= UNDER_DECK_M and self.below is not None:
                near = self.below.query(pt.buffer(UNDER_WAY_M), predicate="intersects")
                if len(near):
                    return "under", ground
            return "deck", deck
        return "ground", ground


def extract(area: Area, osm_data: dict, dtm: Grid, base_m: float, urban: Urban, stations: list | None = None, lift_ends: list | None = None,
            footprints: list | None = None, decks: Decks | None = None):
    """Point features. `stations`: footprints of lift station buildings (lifts.py); a lift station
    node mapped inside one is moved out in front of it, towards the nearest road. `lift_ends`:
    ropeway ends (lifts.station_ends); a station node gets the `lift` it belongs to. `footprints`:
    all building footprints (LV95); a shop, café or wall amenity mapped inside one is moved onto
    its street wall, facing out (onto_facade). `decks`: a point on a bridge deck stands on the deck
    (Decks.height)."""
    e_0, n_0 = area.origin
    roads = [LineString(l["line"]) for l in osm_data["lines"] if l["tags"].get("highway") and len(l["line"]) >= 2]
    tree = STRtree(roads) if roads else None
    # Carriageways (not paths) with their half width: points mapped on them are moved to the side.
    car = [
        (LineString(l["line"]), (num(l["tags"].get("width")) or DEFAULT_WIDTH[l["tags"]["highway"]]) / 2)
        for l in osm_data["lines"]
        if l["tags"].get("highway") in DEFAULT_WIDTH and l["tags"]["highway"] not in PATHS and len(l["line"]) >= 2
        and l["tags"].get("bridge") in (None, "no") and l["tags"].get("tunnel") in (None, "no")
    ]
    car_tree = STRtree([c[0] for c in car]) if car else None
    fp_tree = STRtree(footprints) if footprints else None
    taken: list = []  # facade spots in use
    feats, unplaced = [], []
    stats = Counter()
    for p in osm_data["points"]:
        e, n = p["at"]
        if not area.contains(e, n):
            continue
        t = p["tags"]
        if any((k, t.get(k)) in SKIP for k in ("highway", "railway", "natural", "power", "barrier")):
            continue
        osm = {k: t[k] for k in KEYS if k in t}
        if not osm:
            continue
        if "name" in t:
            osm["name"] = True
        lift = lifts.lift_of(Point(e, n), lift_ends) if lift_ends and t.get("aerialway") == "station" else None
        if stations and t.get("aerialway") == "station":
            near = tree.nearest(Point(e, n)) if tree is not None else None
            toward = None
            if near is not None and roads[int(near)].distance(Point(e, n)) < 60:
                toward = roads[int(near)].interpolate(roads[int(near)].project(Point(e, n)))
            out = lifts.out_of_station(Point(e, n), stations, toward)
            if out is not None:
                e, n = out.x, out.y
                stats["points:outOfStation"] += 1
        wall = None
        if fp_tree is not None and on_facade(t):
            wall = onto_facade(Point(e, n), footprints, fp_tree, roads, tree, taken)
            if wall is not None:
                e, n = wall[0], wall[1]
                stats["points:ontoFacade"] += 1
        if car_tree is not None and wall is None:
            e, n, moved = _off_road(e, n, car, car_tree)
            if moved:
                stats["points:movedOffRoad"] += 1
        h = float(dtm.sample(e, n))
        if decks is not None:
            moved_any = (e, n) != tuple(p["at"][:2])
            where, h = decks.height(e, n, h, t, None if moved_any else key(p["at"]))
            if where != "ground":
                stats["points:onDeck" if where == "deck" else "points:underDeck"] += 1
        inputs = {
            "region": area.region,
            "canton": area.canton,
            "elevationM": round(h, 1),
            "urban": urban.classify(e, n, h),
            "osm": osm,
        }
        if lift:
            inputs["lift"] = lift
        yaw = 0.0
        if wall is not None:
            yaw = -math.radians(wall[2])  # facing out of the wall (see the road case below)
        elif tree is not None:
            i = tree.nearest(Point(e, n))
            if i is not None and roads[int(i)].distance(Point(e, n)) < 30:
                line = roads[int(i)]
                q = line.interpolate(line.project(Point(e, n)))
                if q.distance(Point(e, n)) > 0.2:
                    bearing = math.atan2(q.x - e, q.y - n)  # towards the road, from north clockwise
                    # Local frame: an object faces −z; turning by yaw about +y (three.js) makes it face
                    # (−sin yaw, −cos yaw) in (x, z). Facing the bearing b: (sin b, cos b) in (east, north)
                    # = (sin b, −cos b) in (x, z) → yaw = −b.
                    yaw = -bearing
        fid = f"p:{p['id']}"
        feats.append({
            "fid": fid,
            "domain": "points",
            "source": {"osm": f"node/{p['id']}"},
            "seed": seed_of(fid),
            "at": [round(e - e_0, 2), round(h - base_m, 2), round(-(n - n_0), 2)],
            "yaw": round(yaw, 3),
            "inputs": inputs,
        })
        stats["points"] += 1
    return feats, unplaced, dict(stats)


def footprints_of(area: Area, building_feats: list[dict]) -> list[Polygon]:
    """Footprints (LV95) of all building features, valid polygons only."""
    e_0, n_0 = area.origin
    out = []
    for f in building_feats:
        ax, _, az = f["at"]
        poly = Polygon([(e_0 + ax + x, n_0 - (az + z)) for x, z in f["anchor"]["footprint"]])
        if poly.is_valid and poly.area > 1:
            out.append(poly)
    return out


def on_facade(tags: dict) -> bool:
    """Whether a point belongs on a building's street wall when it is mapped inside one."""
    return "shop" in tags or "craft" in tags or tags.get("amenity") in FACADE_AMENITIES


def onto_facade(pt: Point, footprints: list, fp_tree, roads: list, road_tree, taken: list | None = None) -> tuple[float, float, float] | None:
    """A point mapped inside a building (or within FACADE_REACH_M in front of one), moved onto that
    building's street wall: (e, n, bearing of the wall's outward normal, degrees from north
    clockwise). None when no building is that close or the building has no free wall.

    Walls are sampled every FACADE_STEP_M; a spot counts when the ground FACADE_CLEAR_M in front of
    it is free (not inside a neighbour or another part of the same building: no shared or inner
    walls) and its wall is at least FACADE_MIN_WALL_M long. The spot whose clear point is nearest a
    way wins, plus FACADE_NODE_WEIGHT per metre from the mapped node. Spots within FACADE_SPACING_M
    of one in `taken` (shops already moved, (e, n)) are skipped; the chosen spot is added to it."""
    hosts = [int(i) for i in fp_tree.query(pt) if footprints[int(i)].buffer(0.3).contains(pt)]
    if hosts:
        host = footprints[min(hosts, key=lambda i: footprints[i].area)]
    else:
        # Mapped just in front of a building (on the pavement, or in front of the walls where the
        # roof overhangs): the nearest building within FACADE_REACH_M.
        near = [int(i) for i in fp_tree.query(pt.buffer(FACADE_REACH_M)) if footprints[int(i)].distance(pt) <= FACADE_REACH_M]
        if not near:
            return None
        host = footprints[min(near, key=lambda i: footprints[i].distance(pt))]
    ring = np.asarray(host.exterior.coords)
    ccw = host.exterior.is_ccw
    others = [footprints[int(i)] for i in fp_tree.query(host.buffer(FACADE_CLEAR_M + 0.5)) if footprints[int(i)] is not host]
    best = None
    for (e0, n0), (e1, n1) in zip(ring[:-1], ring[1:]):
        length = math.hypot(e1 - e0, n1 - n0)
        if length < FACADE_MIN_WALL_M:
            continue
        de, dn = (e1 - e0) / length, (n1 - n0) / length
        oe, on = (dn, -de) if ccw else (-dn, de)  # outward normal (east, north)
        steps = max(1, int(length / FACADE_STEP_M))
        for k in range(steps):
            t = (k + 0.5) * length / steps
            if t < 0.9 or t > length - 0.9:
                continue  # keep a shopfront off the corners
            se, sn = e0 + de * t, n0 + dn * t
            if taken and any(math.hypot(se - a, sn - b) < FACADE_SPACING_M for a, b in taken):
                continue
            clear = Point(se + oe * FACADE_CLEAR_M, sn + on * FACADE_CLEAR_M)
            if host.contains(clear) or any(o.contains(clear) for o in others):
                continue
            street = 60.0
            if road_tree is not None:
                i = road_tree.nearest(clear)
                if i is not None:
                    street = min(street, roads[int(i)].distance(clear))
            score = street + FACADE_NODE_WEIGHT * math.hypot(se - pt.x, sn - pt.y)
            if best is None or score < best[0]:
                best = (score, se + oe * 0.02, sn + on * 0.02, (math.degrees(math.atan2(oe, on)) + 360) % 360)
    if best is None:
        return None
    if taken is not None:
        taken.append((best[1], best[2]))
    return best[1:]


def _off_road(e: float, n: float, car, car_tree) -> tuple[float, float, bool]:
    """A point closer to a carriageway than half its width + 0.6 m (a bus stop or bench mapped on
    the centre line) is moved to half the width + 1.5 m, on its own side or, on the line itself,
    to the right-hand side of the way (traffic drives on the right)."""
    pt = Point(e, n)
    for _ in range(3):
        idx = car_tree.query(pt.buffer(12))
        hit = None
        for i in idx:
            line, half = car[int(i)]
            d = line.distance(pt)
            if d < half + 0.6 and (hit is None or d - half < hit[1] - hit[2]):
                hit = (line, d, half)
        if hit is None:
            return pt.x, pt.y, (pt.x, pt.y) != (e, n)
        line, d, half = hit
        s = line.project(pt)
        q = line.interpolate(s)
        if d > 0.05:
            ux, uy = (pt.x - q.x) / d, (pt.y - q.y) / d
        else:
            a = line.interpolate(max(0.0, s - 1.0))
            b = line.interpolate(min(line.length, s + 1.0))
            tx, ty = b.x - a.x, b.y - a.y
            tl = math.hypot(tx, ty) or 1.0
            ux, uy = ty / tl, -tx / tl  # right of the direction of travel
        pt = Point(q.x + ux * (half + 1.5), q.y + uy * (half + 1.5))
    return pt.x, pt.y, True
