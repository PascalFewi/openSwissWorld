"""Roads and paths, railways, waterways, water areas, hedges and tree rows from OpenStreetMap, as
line (or area) features with the inputs of docs/DATA-INPUTS.md and a height profile.

The terrain under roads and railways is carved to the road's height (so the generated
cross-section lies on it instead of cutting through a hillside), river channels are lowered under
the water, and lakes get a flat level with the ground below it. Carving is ported from
openHomeCycling tools/world/world/roads.py.
"""

from __future__ import annotations

import math
from collections import Counter

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box

from . import aerial as aerial_
from . import bridges as bridges_
from . import facades as facades_
from . import junctions as junctions_
from . import portals as portals_
from . import profiles as profiles_
from . import rivers as rivers_
from .area import Area
from .buildings import Urban, seed_of
from .terrain import Grid

ROAD_TAGS = (
    "highway", "tracktype", "surface", "smoothness", "lanes", "width", "sidewalk", "cycleway", "maxspeed", "oneway",
    "bridge", "tunnel", "layer", "junction", "service", "footway", "sac_scale", "bicycle", "bridge:structure", "covered",
)
RAIL_TAGS = ("railway", "gauge", "electrified", "rack", "usage", "service", "embedded", "surface", "bridge", "tunnel", "layer")
WATER_TAGS = ("waterway", "water", "natural", "landuse", "man_made", "leisure", "intermittent", "tunnel", "width")
#: Roads whose surface may be paved or gravel when not tagged (the aerial photo may tell).
MINOR = {"track", "service", "unclassified", "residential", "living_street", "road"}
DEFAULT_WIDTH = {
    "motorway": 11.0, "trunk": 9.0, "primary": 7.0, "secondary": 6.4, "tertiary": 5.6, "unclassified": 4.6,
    "residential": 4.8, "living_street": 4.0, "service": 3.4, "pedestrian": 4.0, "track": 3.0, "cycleway": 2.2,
    "footway": 1.6, "bridleway": 1.6, "path": 1.2, "steps": 1.6,
}
PATHS = {"path", "footway", "steps", "bridleway", "cycleway"}
RAILWAYS = {"rail", "narrow_gauge", "light_rail", "tram", "funicular", "monorail", "subway"}
WATERWAYS = {"river", "stream", "canal", "ditch", "drain"}
#: The street space: a facade within this distance of a road's edge bounds a pavement or forecourt
#: at the road's height, carved flat from the edge to the facade (Carver.road `space`) (m).
STREET_SPACE_M = 6.0


def num(value) -> float | None:
    try:
        return float(str(value).split(";")[0].split()[0].replace(",", "."))
    except (ValueError, IndexError):
        return None


def densify(line: np.ndarray, step: float) -> np.ndarray:
    seg = np.linalg.norm(np.diff(line, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    if s[-1] == 0:
        return line[:1]
    if seg.max() <= step + 1e-6:
        return line[:, :2]  # already dense (a fitted alignment, alignment.py): kept as it is
    t = np.linspace(0, s[-1], max(2, int(math.ceil(s[-1] / step)) + 1))
    return np.column_stack([np.interp(t, s, line[:, 0]), np.interp(t, s, line[:, 1])])


def kind_of(t: dict) -> tuple[str, float] | None:
    """Clearance and grade class (bridges.py) and half width of a drawn way, None if not drawn."""
    hw, rw, ww = t.get("highway"), t.get("railway"), t.get("waterway")
    if hw in DEFAULT_WIDTH and t.get("area") != "yes":
        cls = "path" if hw in PATHS else "minor" if hw in ("track", "service") else "road"
        return cls, (num(t.get("width")) or DEFAULT_WIDTH[hw]) / 2
    if rw in RAILWAYS and t.get("service") != "yard":
        return ("tram" if rw == "tram" else "rail"), 2.2
    if ww in WATERWAYS:
        return ("river" if ww in ("river", "canal") else "stream"), (num(t.get("width")) or 2.0) / 2
    return None


def profile_class(t: dict) -> str | None:
    """Vertical-curve class of a way whose profile is fitted as a whole (profiles.py), or None
    (paths, street trams, tunnels and ways not drawn keep their own heights)."""
    if t.get("tunnel") not in (None, "no") or t.get("covered") == "yes":
        return None
    hw, rw = t.get("highway"), t.get("railway")
    if hw in DEFAULT_WIDTH and hw not in PATHS and t.get("area") != "yes":
        return hw if hw in profiles_.CURVE_R_M else "road"
    if rw in RAILWAYS and rw != "tram" and t.get("service") != "yard":
        if rw == "funicular":
            return "funicular"
        return "rack" if t.get("rack") not in (None, "no") else "rail"
    return None


def smooth_heights(h: np.ndarray, bridge: bool) -> np.ndarray:
    if bridge and len(h) > 1:
        return np.linspace(h[0], h[-1], len(h))  # ends on the banks, straight across
    if len(h) >= 5:
        k = np.ones(5) / 5
        return np.convolve(np.concatenate([[h[0]] * 2, h, [h[-1]] * 2]), k, "valid")
    return h


class Carver:
    """Collects where the terrain should lie (under roads, in river channels) and applies it once."""

    def __init__(self, dtm: Grid):
        self.dtm = dtm
        self.best = np.zeros_like(dtm.h)
        self.target = np.zeros_like(dtm.h)
        self.closest = np.full_like(dtm.h, np.inf)
        self.below = np.full_like(dtm.h, np.inf)
        #: Nodes fully under a way's own carriageway or shoulder (not a filler such as a corner).
        self.taken = np.zeros(dtm.h.shape, bool)

    def _cells(self, a, b, reach):
        dtm = self.dtm
        lo = np.minimum(a, b) - reach
        hi = np.maximum(a, b) + reach
        c0 = max(0, int((lo[0] - dtm.e0) / dtm.step))
        c1 = min(dtm.h.shape[1] - 1, int(math.ceil((hi[0] - dtm.e0) / dtm.step)))
        r0 = max(0, int((dtm.n1 - hi[1]) / dtm.step))
        r1 = min(dtm.h.shape[0] - 1, int(math.ceil((dtm.n1 - lo[1]) / dtm.step)))
        if c1 < c0 or r1 < r0:
            return None
        cols = np.arange(c0, c1 + 1)
        rows = np.arange(r0, r1 + 1)
        ee = dtm.e0 + cols[None, :] * dtm.step
        nn = dtm.n1 - rows[:, None] * dtm.step
        d = b - a
        length2 = max(float(d @ d), 1e-9)
        t = np.clip(((ee - a[0]) * d[0] + (nn - a[1]) * d[1]) / length2, 0, 1)
        dist = np.hypot(ee - (a[0] + t * d[0]), nn - (a[1] + t * d[1]))
        return (slice(r0, r1 + 1), slice(c0, c1 + 1)), t, dist

    def road(self, pts: np.ndarray, h: np.ndarray, half: float, fade: float = 2.5,
             space: np.ndarray | None = None, floor: np.ndarray | None = None, filler: bool = False,
             stop: tuple[float | None, float | None] = (None, None)) -> None:
        """The terrain under the road at its height, a flat shoulder one cell wide, fading out.

        `filler` (the ground between the arms of a junction): never takes a node that lies fully
        under a way's own carriageway or shoulder, or another way's height shows through it (the
        terrain poking through a road at a hairpin or a junction).

        `space` (n × 2, left and right of the direction of travel): where facades line the
        street, the distance from the centre line to them (the street space, street_space()); the
        terrain is flat out to it, at the road's height but not below `floor` (n × 2: the base of
        the facing building, so no wall is left standing on air).

        `stop` (start, end): at an end that is a tunnel portal, the carve ends this far beyond the
        end on a plane square to the line (portals.py: the portal face stands there and its cap
        covers the rest), not with a rounded pit into the hillside."""
        shoulder = half + self.dtm.step + 0.3
        far = shoulder if space is None else max(shoulder, float(np.max(space)))
        planes = []
        for at, nb, beyond in ((pts[0], pts[min(1, len(pts) - 1)], stop[0]), (pts[-1], pts[max(len(pts) - 2, 0)], stop[1])):
            if beyond is not None:
                d = np.asarray(at, float) - np.asarray(nb, float)
                n = float(np.linalg.norm(d))
                if n > 1e-6:
                    planes.append((np.asarray(at, float), d / n, float(beyond)))
        for i in range(len(pts) - 1):
            got = self._cells(pts[i], pts[i + 1], far + fade)
            if got is None:
                continue
            sl, t, dist = got
            hh = h[i] + t * (h[i + 1] - h[i]) - 0.04
            flat = np.full_like(dist, shoulder)
            if space is not None:
                a, d = pts[i], pts[i + 1] - pts[i]
                ee = self.dtm.e0 + np.arange(sl[1].start, sl[1].stop)[None, :] * self.dtm.step
                nn = self.dtm.n1 - np.arange(sl[0].start, sl[0].stop)[:, None] * self.dtm.step
                left = (ee - a[0]) * -d[1] + (nn - a[1]) * d[0] > 0
                side = np.where(left, 0, 1)
                sp = space[i][side] * (1 - t) + space[i + 1][side] * t
                flat = np.maximum(flat, sp)
                if floor is not None:
                    fl = np.maximum(floor[i][side], floor[i + 1][side])
                    hh = np.where(dist > shoulder, np.maximum(hh, fl), hh)
            reach = flat + fade
            x = np.clip((reach - dist) / fade, 0, 1)
            w = x * x * (3 - 2 * x)
            if planes:
                ee = self.dtm.e0 + np.arange(sl[1].start, sl[1].stop)[None, :] * self.dtm.step
                nn = self.dtm.n1 - np.arange(sl[0].start, sl[0].stop)[:, None] * self.dtm.step
                for at, out, beyond in planes:
                    w = np.where((ee - at[0]) * out[0] + (nn - at[1]) * out[1] > beyond, 0.0, w)
            sb, st, sc, tk = self.best[sl], self.target[sl], self.closest[sl], self.taken[sl]
            better = (w > sb) | ((w >= 1) & (sb >= 1) & (dist < sc))
            if filler:
                better &= ~tk
            else:
                tk |= (dist <= shoulder) & better
            sb[better] = w[better]
            st[better] = hh[better]
            sc[better] = dist[better]

    def channel(self, pts: np.ndarray, h: np.ndarray, half: float, depth: float) -> None:
        """The ground under water at least `depth` below the water level."""
        for i in range(len(pts) - 1):
            got = self._cells(pts[i], pts[i + 1], half + 1.0)
            if got is None:
                continue
            sl, t, dist = got
            hh = h[i] + t * (h[i + 1] - h[i]) - np.where(dist <= half, depth, depth * np.clip((half + 1.0 - dist), 0, 1))
            sub = self.below[sl]
            np.minimum(sub, np.where(dist <= half + 1.0, hh, np.inf), out=sub)

    def apply(self) -> None:
        h = self.dtm.h
        h[:] = h * (1 - self.best) + self.target * self.best
        np.minimum(h, self.below, out=h)


def street_space(facades, dtm: Grid, pts: np.ndarray, half: float) -> tuple[np.ndarray, np.ndarray] | None:
    """Where facades line a road (within STREET_SPACE_M of its edge), the street space: per point
    left and right, the distance from the centre line to the facade (half a metre past it, under
    the wall), else 0; and the lowest ground of that building (buildings.py measures its base the
    same way), else -inf. None when no facade is near."""
    if facades is None or facades.tree is None or len(pts) < 2:
        return None
    if not hasattr(facades, "bases"):
        bases = []
        for p in facades.polys:
            ring = np.asarray(p.exterior.coords)[:-1]
            probe = np.vstack([ring, (ring + np.roll(ring, -1, axis=0)) / 2])
            bases.append(float(dtm.sample(probe[:, 0], probe[:, 1]).min()))
        facades.bases = np.array(bases)
    d = np.gradient(pts, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
    left = np.column_stack([-d[:, 1], d[:, 0]])
    space = np.zeros((len(pts), 2))
    floor = np.full((len(pts), 2), -np.inf)
    for k, normal in enumerate((left, -left)):
        dist, which = facades.facing(pts, normal, half + STREET_SPACE_M)
        near = (which >= 0) & (dist > half)
        space[near, k] = dist[near] + 0.5
        floor[near, k] = facades.bases[which[near]]
    if not np.any(space > 0):
        return None
    return space, floor


def _clip_lines(line: np.ndarray, clip: Polygon) -> list[np.ndarray]:
    g = facades_.tidy_ends(LineString(line).intersection(clip))
    out = []
    for part in getattr(g, "geoms", [g]):
        if part.is_empty or part.geom_type != "LineString" or part.length < 1:
            continue
        out.append(np.asarray(part.coords)[:, :2])
    return out


def _is_carriageway(item: dict) -> bool:
    """A road that can be an arm of a junction (not a path, an area or a tunnel)."""
    t = item["tags"]
    return (
        t.get("highway") in DEFAULT_WIDTH and t["highway"] not in PATHS and t.get("area") != "yes"
        and t.get("tunnel") in (None, "no") and t.get("covered") != "yes" and len(item["line"]) > 1
    )


def _tags(t: dict, keys) -> dict:
    return {k: t[k] for k in keys if k in t}


def extract(area: Area, osm_data: dict, dtm: Grid, base_m: float, air: aerial_.Aerial, urban: Urban,
            surface: bridges_.Surface | None = None, buildings: list[Polygon] = ()):
    """(features, unplaced, stats, carver, clear lines for trees). `surface`: the surface model
    bridge decks are measured on (bridges.py); without it decks run straight between their ends.
    `buildings`: footprints (LV95) the roads keep clear of (facades.py)."""
    facades = facades_.Facades(list(buildings)) if len(buildings) else None
    clip = box(area.e0, area.n0, area.e1, area.n1)
    e_0, n_0 = area.origin
    feats: list[dict] = []
    unplaced: list[dict] = []
    stats = Counter()
    carver = Carver(dtm)
    clear: list[tuple[np.ndarray, float]] = []
    decks: list[tuple[np.ndarray, np.ndarray, float]] = []
    # Water polygons first: centre-line parts inside them are not drawn (rivers.py).
    waters = rivers_.Waters(osm_data, clip, dtm.sample)

    def local(pts: np.ndarray, h: np.ndarray) -> tuple[list[float], list[list[float]]]:
        m = len(pts) // 2
        at = [round(float(pts[m, 0] - e_0), 2), round(float(h[m] - base_m), 2), round(float(-(pts[m, 1] - n_0)), 2)]
        rel = [[round(float(p[0] - e_0 - at[0]), 2), round(float(hh - base_m - at[1]), 3), round(float(-(p[1] - n_0) - at[2]), 2)] for p, hh in zip(pts, h)]
        return at, rel

    def common(pts: np.ndarray, h: np.ndarray) -> dict:
        m = pts[len(pts) // 2]
        length = float(np.sum(np.linalg.norm(np.diff(pts, axis=0), axis=1)))
        grade = abs(float(h[-1] - h[0])) / max(length, 1) * 100
        return {
            "region": area.region,
            "canton": area.canton,
            "elevationM": round(float(np.mean(h)), 1),
            "urban": urban.classify(m[0], m[1], float(np.mean(h))),
            "lengthM": round(length, 1),
            "gradePct": round(grade, 1),
        }

    # Footpaths mapped along or across a road would lie on it: they are left out there.
    paved = shapely.union_all([
        LineString(l["line"]).buffer((num(l["tags"].get("width")) or DEFAULT_WIDTH.get(l["tags"]["highway"], 4)) / 2 + 0.3)
        for l in osm_data["lines"]
        if l["tags"].get("highway") in DEFAULT_WIDTH and l["tags"]["highway"] not in PATHS and len(l["line"]) > 1
        and l["tags"].get("tunnel") in (None, "no") and l["tags"].get("bridge") in (None, "no")
    ] or [Polygon()])

    # The carriageway graph: junction nodes, edges between them (junctions.py).
    net = junctions_.Network(osm_data["lines"], _is_carriageway, dtm)
    # Bridge decks (bridges.py): measured heights, clearance over the ways below, end pins that
    # the approaches and junctions on the deck take.
    # Bridge ways of one bridge (an OSM outline, or decks side by side) share one deck.
    outlines = [
        (item["id"], Polygon(poly[0], [h for h in poly[1:] if len(h) >= 4]).buffer(0), item["tags"])
        for item in osm_data["areas"] if item["tags"].get("man_made") == "bridge"
        for poly in item["polygons"] if len(poly[0]) >= 4
    ]
    # Water a bridge may cross (its openings, bridges.py point 5).
    water_areas = [
        Polygon(poly[0], [h for h in poly[1:] if len(h) >= 4]).buffer(0)
        for item in osm_data["areas"] if rivers_.is_water_area(item["tags"])
        for poly in item["polygons"] if len(poly[0]) >= 4
    ]
    # Railways and carriageways: one smooth profile along each line (profiles.py); junction
    # nodes take the fitted heights.
    fitted = [
        (item["id"], cls, piece, item["tags"].get("bridge") not in (None, "no"))
        for item in osm_data["lines"] if len(item["line"]) > 1 and (cls := profile_class(item["tags"]))
        for piece in _clip_lines(np.array(item["line"], float), clip)
    ]
    # Tunnel mouths (portals.py): the carve of a way ends at the portal face.
    mouths = portals_.mouth_points(osm_data)
    portals = {
        junctions_.key(item["line"][e]) for item in osm_data["lines"] if len(item["line"]) > 1
        and (item["tags"].get("tunnel") not in (None, "no") or item["tags"].get("covered") == "yes") for e in (0, -1)
    }
    water = [
        (piece, (num(item["tags"].get("width")) or 2.0) / 2)
        for item in osm_data["lines"] if item["tags"].get("waterway") in WATERWAYS and len(item["line"]) > 1
        for piece in _clip_lines(np.array(item["line"], float), clip)
    ]
    # The ways below the bridges as they will be drawn (a first fit without the bridges): the
    # decks keep their clearance over the drawn way, not over the terrain (bridges.py).
    # If the final fit draws a way below higher (it joins a bridge further on), the decks are
    # laid out once more over the ways as drawn.
    below = profiles_.Profiles([f for f in fitted if not f[3]], dtm, lambda wid, pts: None, Counter(), portals, water, surface)
    under_height = below.height
    for attempt in range(2):
        d_stats, p_stats = Counter(), Counter()
        decks_ = bridges_.Decks(osm_data["lines"], kind_of, dtm, clip, surface, d_stats,
                                lambda t: profiles_.CURVE_R_M.get(profile_class(t) or "road", 150.0), outlines, water_areas,
                                under_height)
        profiles = profiles_.Profiles(fitted, dtm, decks_.height, p_stats, portals, water, surface)
        if attempt == 1 or not decks_.short_of(profiles.height):
            break
        first, drawn = below.height, profiles.height

        def under_height(wid, pts, first=first, drawn=drawn):
            a, b = first(wid, pts), drawn(wid, pts)
            return b if a is None else a if b is None else np.maximum(a, b)

        stats["bridges:relaidOverDrawnWays"] += 1
    stats.update(d_stats)
    stats.update(p_stats)
    net.heights.update(decks_.vertex_heights(osm_data["lines"]))
    net.heights.update(profiles.fixed)

    # Street trams after the roads: their heights follow the road surface they run on.
    lines = sorted(osm_data["lines"], key=lambda l: (l["tags"].get("highway") in PATHS, l["tags"].get("railway") == "tram", l["id"]))
    for item in lines:
        t = item["tags"]
        line = np.array(item["line"], float)
        hw, rw, ww = t.get("highway"), t.get("railway"), t.get("waterway")
        tunnel = t.get("tunnel") not in (None, "no") or t.get("covered") == "yes"
        bridge = t.get("bridge") not in (None, "no")
        if hw in DEFAULT_WIDTH and t.get("area") != "yes":
            domain, keys = "roads", ROAD_TAGS
        elif rw in RAILWAYS and t.get("service") != "yard":
            domain, keys = "rail", RAIL_TAGS
        elif ww in WATERWAYS:
            domain, keys = "waterways", WATER_TAGS
        elif t.get("barrier") == "hedge" or t.get("natural") == "tree_row":
            domain, keys = "hedges", ("barrier", "natural", "leaf_type", "denotation", "species", "genus")
        else:
            # Aerialways: lifts.py.
            if t.get("barrier") or t.get("power"):
                kind = t.get("barrier") and f"barrier={t['barrier']}" or f"power={t['power']}"
                if _clip_lines(line, clip):
                    unplaced.append({"fid": f"w:{item['id']}", "domain": "lines", "reason": f"no rule table for {kind}"})
                    stats[f"unhandled:{kind}"] += 1
            continue
        pieces = _clip_lines(line, clip)
        if not pieces:
            continue
        if tunnel or (domain == "waterways" and t.get("tunnel") in ("culvert", "yes")):
            unplaced.append({"fid": f"w:{item['id']}", "domain": domain, "reason": "tunnel or culvert (not drawn)"})
            stats[f"{domain}:tunnel"] += 1
            continue
        if _is_carriageway(item):
            pieces = [q for p in pieces for q in net.split(p)]  # edges between junctions
        for k, piece in enumerate(pieces):
            # A street fitted between the facades before a cut (below): (fitted line, width, widths).
            prefit = None
            if domain == "roads" and hw in PATHS:
                g = LineString(piece).difference(paved)
                if facades is not None and not g.is_empty:
                    # Passages: the part inside a building is under it (facades.py).
                    before = g.length
                    g = facades.outside(g)
                    if g.length < before - 1.0:
                        stats["roads:passageM"] += int(before - g.length)
                subs = [np.asarray(p.coords)[:, :2] for p in getattr(g, "geoms", [g]) if not p.is_empty and p.geom_type == "LineString" and p.length >= 2]
                if not subs:
                    stats["roads:pathOnRoad"] += 1
                    continue
            elif domain == "waterways":
                # The whole piece sets the level and carves the channel; only the parts outside
                # water polygons are drawn (inside, the line is the polygon's flow reference).
                wpts, wh, wparts = waters.waterway(piece, ww, dtm)
                width, width_from = rivers_.waterway_width(t)
                carver.channel(wpts, wh, width / 2, 0.6 if ww in ("river", "canal") else 0.35)
                clear.append((wpts, width))
                subs = [q for q, _ in wparts]
                if not subs:
                    unplaced.append({"fid": f"w:{item['id']}" + (f":{k}" if len(pieces) > 1 else ""), "domain": domain, "reason": "inside a water area (its flow reference)"})
                    stats["waterways:inWaterArea"] += 1
                    continue
            elif facades is not None and not bridge and (
                    (domain == "roads" and hw in facades_.DRIVE_IN | facades_.PASSAGE)
                    or (domain == "rail" and t.get("service") in ("siding", "spur"))):
                # Drive-ins and arcades: a minor street's part inside a building (a garage, an
                # underground car park, a passage through the ground floor) is under its roof;
                # residential streets and sidings only where they pass at least PASSAGE_MIN_M
                # through it (a passage, a goods shed), not across a corner.
                g = LineString(piece)
                drive_in = domain == "roads" and hw in facades_.DRIVE_IN
                if domain == "roads" and num(t.get("width")) is None:
                    # The street moves off the facades first, over the whole piece (its move fades
                    # out towards the piece's own ends), and is cut after: a cut piece keeps the
                    # line it had, instead of a new fade towards the cut bending its last metres.
                    w0 = DEFAULT_WIDTH[hw]
                    if (lanes := num(t.get("lanes"))):
                        w0 = max(w0, lanes * 3.1)
                    fpts, fw, fws = facades.fit(densify(piece, 2.0), w0, facades_.MIN_WIDTH_M.get(hw, 2.5), widths=True)
                    prefit = (LineString(fpts), fw, fws)
                    g = prefit[0]
                # A free end stops where the street no longer fits beside a building: END_CLEAR_M in
                # front of a wall, or half the class's least width beside one.
                margin = max(facades_.END_CLEAR_M, facades_.MIN_WIDTH_M.get(hw, 0.0) / 2) if domain == "roads" else facades_.END_CLEAR_M
                inner = facades.clear_ends(facades.outside(g, 0.0 if drive_in else facades_.PASSAGE_MIN_M),
                                           [q for q in (piece[0], piece[-1]) if domain == "rail" or net.shared(q)], margin)
                if inner.length < g.length - 0.05:
                    # However short: a road end left inside a building puts the rider in it.
                    stats[f"{domain}:driveInM"] += int(round(g.length - inner.length))
                    g = inner
                subs = [np.asarray(p.coords)[:, :2] for p in getattr(g, "geoms", [g]) if not p.is_empty and p.geom_type == "LineString" and p.length >= 2]
                if not subs:
                    unplaced.append({"fid": f"w:{item['id']}" + (f":{k}" if len(pieces) > 1 else ""), "domain": domain, "reason": "inside a building (drive-in or passage)"})
                    stats[f"{domain}:insideBuilding"] += 1
                    continue
            else:
                subs = [piece]
            for j, sub in enumerate(subs):
                pts = densify(sub, 2.0)
                if len(pts) < 2:
                    continue
                # Streets fit between the facades (facades.py); a tagged width is kept.
                fitted_w = None
                fitted_ws = None
                if prefit is not None:
                    fitted_w = prefit[1]
                    if prefit[2] is not None:
                        at_s = np.array([prefit[0].project(Point(*q)) for q in pts])
                        fl = np.asarray(prefit[0].coords)
                        fs = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(fl, axis=0), axis=1))])
                        fitted_ws = np.round(np.interp(at_s, fs, prefit[2]), 2)
                elif domain == "roads" and facades is not None and num(t.get("width")) is None and not bridge:
                    w0 = DEFAULT_WIDTH[hw]
                    if (lanes := num(t.get("lanes"))):
                        w0 = max(w0, lanes * 3.1)
                    pts, fitted_w, fitted_ws = facades.fit(pts, w0, facades_.MIN_WIDTH_M.get(hw, 2.5), widths=True)
                raw = dtm.sample(pts[:, 0], pts[:, 1])
                fid = f"w:{item['id']}" + (f":{k}" if len(pieces) > 1 else "") + (f".{j}" if len(subs) > 1 else "")
                inputs: dict
                if domain == "waterways":
                    # Water level: the terrain along the line, never rising downstream (rivers.py).
                    pts, h = wparts[j]
                    inputs = common(pts, h)
                    inputs["widthM"] = width
                    inputs["widthFrom"] = width_from
                    inputs["braided"] = False
                else:
                    fit = profiles.height(item["id"], pts)
                    deck = decks_.height(item["id"], pts) if bridge else None
                    if fit is not None:
                        h = fit
                    elif deck is not None:
                        h = deck
                    else:
                        h = smooth_heights(raw, bridge)
                        if not bridge:
                            cls = kind_of(t)
                            h = decks_.ramp(pts, h, bridges_.GRADE.get(cls[0], 0.08) if cls else 0.08)
                    if _is_carriageway(item):
                        # Arms of a junction meet at the node's height, within the class's curve.
                        h = net.pin(pts, h, profiles_.CURVE_R_M.get(hw, 150.0))
                    elif rw == "tram" and t.get("embedded") != "no" and t.get("surface") != "grass":
                        h = net.on_road(pts, h)  # rails in the road surface
                    inputs = common(pts, h)
                    if domain == "roads":
                        w = num(t.get("width"))
                        width = w or DEFAULT_WIDTH[hw]
                        if (lanes := num(t.get("lanes"))) and not w:
                            width = max(width, lanes * 3.1)
                        if w:
                            inputs["widthM"] = w
                        elif fitted_w is not None and (fitted_w < width or fitted_ws is not None):
                            width = min(width, fitted_w)
                            inputs["widthM"] = width
                            inputs["widthFrom"] = "buildings"
                            stats["roads:fitBetweenBuildings"] += 1
                            if fitted_ws is not None and len(fitted_ws) == len(pts):
                                # The street's width at each point of its line (facades.py).
                                inputs["widthsM"] = [float(x) for x in fitted_ws]
                                stats["roads:widthAlong"] += 1
                        if not t.get("surface") and hw in MINOR:
                            seen = aerial_.road_surface(air, pts, width)
                            if seen:
                                inputs["surfaceGuess"] = seen
                                stats[f"roads:surfaceGuess:{seen}"] += 1
                        if hw not in PATHS and not bridge:
                            # Pavements and forecourts up to the facades at the road's height.
                            street = street_space(facades, dtm, pts, width / 2)
                            carver.road(pts, h, width / 2, space=street[0] if street else None, floor=street[1] if street else None,
                                        stop=portals_.carve_stops(mouths, pts))
                        if bridge:
                            decks.append((pts, h, width / 2))
                        clear.append((pts, width))
                    elif domain == "rail":
                        g = num(t.get("gauge"))
                        if g is None and rw == "narrow_gauge":
                            g = 1000
                        if g is None and rw in ("rail", "light_rail", "tram"):
                            g = 1435 if area.region not in ("grisons", "engadin", "val-muestair") else 1000
                            inputs["gaugeGuessed"] = True
                        if g is not None:
                            inputs["gaugeMm"] = g
                        if not bridge:
                            carver.road(pts, h, 2.2, stop=portals_.carve_stops(mouths, pts))
                        else:
                            decks.append((pts, h, 2.2))
                        clear.append((pts, 4.4))
                    else:  # hedges, tree rows
                        h = raw
                        inputs = common(pts, h)
                if domain == "roads" and "cycleway" not in t:
                    side = t.get("cycleway:both") or t.get("cycleway:left") or t.get("cycleway:right")
                    if side:
                        t = {**t, "cycleway": side}
                osm = _tags(t, keys)
                if osm:
                    inputs["osm"] = osm
                if bridge and domain in ("roads", "rail"):
                    # Height of the structure below the deck (the bridge's piers and abutments).
                    inputs["heightM"] = round(max(2.0, float(np.max(h - raw)) + 0.5), 1)
                    inputs["deckWidthM"] = round((width + 1.0) if domain == "roads" else 4.4, 1)
                at, rel = local(pts, h)
                feats.append({
                    "fid": fid,
                    "domain": domain,
                    "source": {"osm": f"way/{item['id']}"},
                    "seed": seed_of(fid),
                    "at": at,
                    "inputs": inputs,
                    "line": rel,
                    **({"bridge": True} if bridge else {}),
                })
                stats[domain] += 1
                if _is_carriageway(item):
                    net.attach(fid, pts, h, hw, width, int(num(t.get("layer")) or 0))

    # One structure per bridge (bridges.py point 4): its axis, deck heights and extents; the ways
    # on it are drawn on top.
    for g in decks_.groups:
        for k, piece in enumerate(_clip_lines(g["axis"], clip)):
            if len(piece) > 5:
                piece = np.vstack([piece[:-1:4], piece[-1:]])  # the axis is sampled every metre
            s_ax = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(g["axis"], axis=0), axis=1))])
            t = np.asarray([LineString(g["axis"]).project(Point(q)) for q in piece])
            h = np.interp(t, s_ax, g["heights"])
            raw = dtm.sample(piece[:, 0], piece[:, 1])
            fid = f"br:{g['id']}" + (f":{k}" if k else "")
            inputs = common(piece, h)
            osm = _tags(g["tags"], ROAD_TAGS + RAIL_TAGS + ("bridge:material", "name"))
            if osm:
                inputs["osm"] = osm
            inputs["heightM"] = round(max(2.0, float(np.max(h - raw)) + 0.5), 1)
            inputs["deckLeftM"] = g["leftM"]
            inputs["deckRightM"] = g["rightM"]
            inputs["deckWidthM"] = round(g["leftM"] + g["rightM"], 1)
            inputs["carries"] = g["carries"]
            inputs["ways"] = len(g["members"])
            inputs.update(bridges_.piece_inputs(g, piece))
            at, rel = local(piece, h)
            feats.append({
                "fid": fid,
                "domain": "bridges",
                "source": {"osm": f"way/{g['id']}" if g["outline"] else ",".join(f"way/{m}" for m in g["members"])},
                "seed": seed_of(fid),
                "at": at,
                "inputs": inputs,
                "line": rel,
            })
            stats["bridges"] += 1

    j_feats, j_stats = net.features(area, clip, e_0, n_0, base_m, urban, carver, seed_of)
    feats.extend(j_feats)
    stats.update(j_stats)

    # Water areas: lakes and ponds with a flat level; river polygons follow (rivers.py).
    for item in osm_data["areas"]:
        t = item["tags"]
        if not rivers_.is_water_area(t):
            continue
        for k, poly in enumerate(item["polygons"]):
            if len(poly[0]) < 4:
                continue
            p = Polygon(poly[0], [h for h in poly[1:] if len(h) >= 4])
            if not p.is_valid:
                p = p.buffer(0)
            g = p.intersection(clip)
            for j, part in enumerate(getattr(g, "geoms", [g])):
                if part.is_empty or part.geom_type != "Polygon" or part.area < 20:
                    continue
                fid = f"a:{item['id']}:{k}.{j}"
                if rivers_.is_river_area(t):
                    continue
                ring = np.asarray(part.exterior.coords)[:-1]
                level = rivers_.shore_level(part, dtm.sample)
                c = part.representative_point()
                inputs = {
                    "region": area.region,
                    "canton": area.canton,
                    "elevationM": round(level, 1),
                    "areaM2": round(float(p.area), 0),  # the whole water body, not only the part in the area
                    "urban": urban.classify(c.x, c.y, level),
                    "osm": _tags(t, WATER_TAGS),
                }
                cx, cz = float(c.x - e_0), float(-(c.y - n_0))
                feats.append({
                    "fid": fid,
                    "domain": "water",
                    "source": {"osm": f"{item.get('kind', 'way')}/{item['id']}"},
                    "seed": seed_of(fid),
                    "at": [round(cx, 2), round(level - base_m, 3), round(cz, 2)],
                    "inputs": inputs,
                    "ring": [[round(float(e - e_0 - cx), 2), round(float(-(n - n_0) - cz), 2)] for e, n in ring],
                })
                stats["water"] += 1
                # Ground under the lake a metre below its level, so the shore meets the water.
                from rasterio import features as rf
                from rasterio.transform import from_origin

                tr = from_origin(dtm.e0 - dtm.step / 2, dtm.n1 + dtm.step / 2, dtm.step, dtm.step)
                mask = rf.rasterize([(part, 1)], out_shape=dtm.h.shape, transform=tr, fill=0).astype(bool)
                carver.below[mask] = np.minimum(carver.below[mask], level - 1.0)
    feats.extend(_river_features(waters, area, dtm, carver, base_m, urban, stats))
    carver.apply()
    # Under a bridge the ground stays below the deck.
    for pts, h, half in decks:
        c2 = Carver(dtm)
        c2.road(pts, h - 0.8, half + 0.5, fade=0.01)
        inside = c2.best >= 1
        dtm.h[inside] = np.minimum(dtm.h[inside], c2.target[inside])
    return feats, unplaced, dict(stats), clear


def _river_features(waters: rivers_.Waters, area: Area, dtm: Grid, carver: Carver, base_m: float, urban: Urban, stats: Counter) -> list[dict]:
    """River polygons as sloped water surfaces with their flow reference (rivers.py)."""
    e_0, n_0 = area.origin
    out = []
    for r in waters.river_areas(dtm, carver, dtm.step):
        item, poly, refs = r["item"], r["polygon"], r["refs"]
        t = item["tags"]
        c = poly.representative_point()
        level = float(r["level"](c.x, c.y)[0])
        osm = _tags(t, WATER_TAGS)
        if "water" not in osm:
            osm["water"] = "river"  # legacy waterway=riverbank
        fid = f"a:{r['ids'][0]}:r{r['index']}"
        cx, cz = float(c.x - e_0), float(-(c.y - n_0))
        y0 = level - base_m
        ring = np.asarray(poly.exterior.coords)[:-1]
        levels = np.concatenate([hq for _, hq in refs]) if refs else np.array([level])
        inputs = {
            "region": area.region,
            "canton": area.canton,
            "elevationM": round(float(np.mean(levels)), 1),
            "areaM2": round(r["areaM2"], 0),
            "urban": urban.classify(c.x, c.y, level),
            "braided": False,
            "osm": osm,
        }
        if refs:
            inputs["dropM"] = round(float(levels.max() - levels.min()), 2)
        feat = {
            "fid": fid,
            "domain": "water",
            "source": {"osm": f"{item.get('kind', 'way')}/{item['id']}"},
            "seed": seed_of(fid),
            "at": [round(cx, 2), round(y0, 3), round(cz, 2)],
            "inputs": inputs,
            "ring": [[round(float(e - e_0 - cx), 2), round(float(-(n - n_0) - cz), 2)] for e, n in ring],
        }
        holes = [np.asarray(h.coords)[:-1] for h in poly.interiors if Polygon(h).area >= 4]
        if holes:
            feat["holes"] = [[[round(float(e - e_0 - cx), 2), round(float(-(n - n_0) - cz), 2)] for e, n in h] for h in holes]
        if refs:
            feat["flow"] = [
                [[round(float(e - e_0 - cx), 2), round(float(hh - base_m - y0), 3), round(float(-(n - n_0) - cz), 2)] for (e, n), hh in zip(q, hq)]
                for q, hq in refs
            ]
            stats["water:river"] += 1
        else:
            stats["water:riverFlat"] += 1
        out.append(feat)
    return out
