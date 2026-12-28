"""Colours measured from the air.

- Roofs: SWISSIMAGE under each roof, with shadows, overhanging trees and glare left out; gives
  the roof's colour and a guess at what it is made of.
- Road surfaces: paved or gravel, for roads whose surface OpenStreetMap does not give.
- Trees: conifer or broadleaf from the national forest inventory's forest mix map
  (Waldmischungsgrad, BAFU/WSL, share of broadleaf trees per 10 m), and the crown colour. Trees
  outside the forest, where the map has no value, are judged by their colour, compared with the
  trees of this area whose kind the map does know.

Everything is measured once when a package is built; the browser only reads the results.

Ported from openHomeCycling tools/world/world/aerial.py (unchanged apart from the cache name and
`forest_mix`, which keeps a cached copy of the window).
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import rasterio
from rasterio import features
from rasterio.enums import Resampling
from rasterio.transform import Affine
from rasterio.windows import from_bounds
from scipy import ndimage
from shapely.geometry import Polygon

from .area import Area
from .fetch import mosaic, stac_assets

#: Metres per pixel of the aerial image used for measuring. SWISSIMAGE has an overview at 0.4 m;
#: a small house still covers a few hundred pixels.
RES_M = 0.4

MIX_URL = (
    "https://data.geo.admin.ch/ch.bafu.landesforstinventar-waldmischungsgrad/"
    "landesforstinventar-waldmischungsgrad/landesforstinventar-waldmischungsgrad_2056.tif"
)

# Roof materials, as in the browser's shader.
ROOF_UNKNOWN, TILES, STONE, METAL, FLAT, COPPER, SHINGLES = range(7)
ROOF_NAMES = ["unknown", "tiles", "stone", "metal", "flat", "copper", "shingles"]

CONIFER, BROADLEAF = 0, 1


def lab(rgb: np.ndarray) -> np.ndarray:
    """sRGB (0..255) to CIELAB (D65): L 0..100, a green..red, b blue..yellow."""
    c = np.asarray(rgb, float) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = c @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


@dataclass
class Aerial:
    """SWISSIMAGE over an area, north up: pixel (row, col) covers e0 + col * res, n1 - row * res."""

    e0: float
    n1: float
    res: float
    rgb: np.ndarray  # (rows, cols, 3) uint8

    def pixel(self, e, n) -> tuple[np.ndarray, np.ndarray]:
        rows, cols = self.rgb.shape[:2]
        c = np.clip(((np.asarray(e) - self.e0) / self.res).astype(int), 0, cols - 1)
        r = np.clip(((self.n1 - np.asarray(n)) / self.res).astype(int), 0, rows - 1)
        return r, c

    def resized(self, size: int) -> np.ndarray:
        """The whole image `size` pixels wide, for draping over the terrain."""
        from PIL import Image

        return np.asarray(Image.fromarray(self.rgb).resize((size, size), Image.Resampling.BOX))

    def mask(self, polygons: list[Polygon], margin_m: float = 1.0):
        """Pixels covered by `polygons`: (row slice, col slice, boolean mask) or None."""
        e_min = min(p.bounds[0] for p in polygons) - margin_m
        n_min = min(p.bounds[1] for p in polygons) - margin_m
        e_max = max(p.bounds[2] for p in polygons) + margin_m
        n_max = max(p.bounds[3] for p in polygons) + margin_m
        rows, cols = self.rgb.shape[:2]
        c0 = max(0, int((e_min - self.e0) / self.res))
        c1 = min(cols, int(np.ceil((e_max - self.e0) / self.res)))
        r0 = max(0, int((self.n1 - n_max) / self.res))
        r1 = min(rows, int(np.ceil((self.n1 - n_min) / self.res)))
        if c1 - c0 < 2 or r1 - r0 < 2:
            return None
        transform = Affine(self.res, 0, self.e0 + c0 * self.res, 0, -self.res, self.n1 - r0 * self.res)
        m = features.rasterize(polygons, out_shape=(r1 - r0, c1 - c0), transform=transform, fill=0, default_value=1)
        return slice(r0, r1), slice(c0, c1), m.astype(bool)


def load(area: Area, cache: Path) -> Aerial:
    path = cache / "areas" / f"aerial-{area.id}-{area.e0:.0f}-{area.n0:.0f}-{area.size:.0f}-{RES_M}.npy"
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        rgb = np.load(path)
    else:
        urls = stac_assets("ch.swisstopo.swissimage-dop10", area, r"_0\.1_2056\.tif$", cache)
        bands = mosaic(["/vsicurl/" + u for u in urls], (area.e0, area.n0, area.e1, area.n1), RES_M, Resampling.average)
        rgb = np.ascontiguousarray(np.moveaxis(bands[:3], 0, -1).astype(np.uint8))
        np.save(path, rgb)
    return Aerial(area.e0, area.n1, RES_M, rgb)


# ---------------------------------------------------------------------------------------------
# Roofs


@dataclass
class Roof:
    rgb: np.ndarray  # measured colour, 0..255
    material: int
    pixels: int
    texture: float  # how uneven the roof is at a metre's scale, in L units


def roof(aerial: Aerial, triangles: np.ndarray, flat: bool) -> Roof | None:
    """The roof made of `triangles` (m, 3, 2), LV95 east/north.

    Leaves out the edge (SWISSIMAGE is not a true orthophoto: tall roofs lean a little away from
    where they stand), green pixels of overhanging trees, the darkest third (shadows, the slope
    turned away from the sun) and glare.
    """
    polys = [Polygon(t) for t in triangles if Polygon(t).area > 0.01]
    if not polys:
        return None
    window = aerial.mask(polys)
    if window is None:
        return None
    rs, cs, m = window
    inner = ndimage.binary_erosion(m, iterations=2 if m.sum() > 400 else 1)
    if inner.sum() < 12:
        inner = m
    if inner.sum() < 6:
        return None
    px = aerial.rgb[rs, cs][inner].astype(float)
    lx = lab(px)
    L, a, b = lx[:, 0], lx[:, 1], lx[:, 2]
    green = (a < -6) & (b > 8)
    if green.mean() < 0.6:  # mostly green is a green roof; otherwise green is a tree in front
        keep = ~green
        px, lx, L = px[keep], lx[keep], L[keep]
    if len(L) < 6:
        return None
    lo, hi = np.percentile(L, [33, 97])
    sel = (L >= lo) & (L <= hi)
    rgb = np.median(px[sel], axis=0)
    Lm, am, bm = np.median(lx[sel], axis=0)
    # Unevenness: what is left after a blur of about a metre, inside the roof.
    whole = lab(aerial.rgb[rs, cs].astype(float))[..., 0]
    detail = whole - ndimage.gaussian_filter(whole, 1.5)
    texture = float(np.std(detail[inner]))
    return Roof(rgb, _material(Lm, am, bm, texture, flat), int(inner.sum()), texture)


def _material(L: float, a: float, b: float, texture: float, flat: bool) -> int:
    chroma = float(np.hypot(a, b))
    hue = float(np.degrees(np.arctan2(b, a)))
    if a < -5 and b < 10 and chroma > 6:
        return COPPER
    if flat:
        return FLAT
    # Warm colours are clay tiles or, dark and uneven, wooden shingles. At 0.4 m an old tile roof
    # looks only faintly warm, so the bar is low.
    if chroma >= 7 and 15 <= hue <= 85 and a > 3:
        return SHINGLES if L < 38 and texture > 4.5 else TILES
    # Grey: uneven is stone slabs (the Engadin and Albula roofs), smooth is sheet metal or fibre
    # cement. This is the weakest guess here; the colour, which matters more, is measured either way.
    if chroma < 12:
        return STONE if texture > 3.8 else METAL
    return ROOF_UNKNOWN


# ---------------------------------------------------------------------------------------------
# Road surfaces


def road_surface(aerial: Aerial, line: np.ndarray, width: float) -> str | None:
    """'paved', 'gravel' or None (can't tell: under trees, too narrow, too few pixels)."""
    pts = []
    for p, q in zip(line[:-1], line[1:]):
        d = float(np.hypot(*(q - p)))
        k = max(1, int(d / 1.5))
        pts.append(p + (q - p) * (np.arange(k) / k)[:, None])
    if not pts:
        return None
    pts = np.vstack(pts)
    if len(pts) < 3:  # a stub of a road: too few pixels to tell
        return None
    # Across the road, within its middle half.
    seg = np.gradient(pts, axis=0)
    nrm = np.column_stack([-seg[:, 1], seg[:, 0]])
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1), 1e-9)[:, None]
    offsets = np.linspace(-width / 4, width / 4, 3)
    samples = (pts[:, None, :] + offsets[None, :, None] * nrm[:, None, :]).reshape(-1, 2)
    r, c = aerial.pixel(samples[:, 0], samples[:, 1])
    lx = lab(aerial.rgb[r, c].astype(float))
    L, a, b = lx[:, 0], lx[:, 1], lx[:, 2]
    open_ = ~((a < -6) & (b > 6)) & (L > 25)  # not under trees, not in shadow
    if open_.sum() < 12 or open_.mean() < 0.35:
        return None
    Lm, am, bm = np.median(lx[open_], axis=0)
    if bm > 7 and Lm > 52:
        return "gravel"
    if np.hypot(am, bm) < 8:
        return "paved"
    return None


# ---------------------------------------------------------------------------------------------
# Trees


_MIX_CACHE: dict = {}


def forest_mix(area: Area) -> tuple[np.ndarray, Affine]:
    """Share of broadleaf trees in percent, -1 outside the forest; 10 m cells."""
    if area.id in _MIX_CACHE:
        return _MIX_CACHE[area.id]
    with rasterio.open("/vsicurl/" + MIX_URL) as src:
        w = from_bounds(area.e0 - 20, area.n0 - 20, area.e1 + 20, area.n1 + 20, src.transform)
        a = src.read(1, window=w, boundless=True, fill_value=src.nodata).astype(np.int16)
        t = src.window_transform(w)
    a[(a < 0) | (a > 100)] = -1
    _MIX_CACHE[area.id] = (a, t)
    return a, t


def mix_at(area: Area, e: np.ndarray, n: np.ndarray) -> np.ndarray:
    """Broadleaf share (0–100) at points, -1 outside the forest."""
    mix, t = forest_mix(area)
    col, row = ~t * (np.asarray(e, float), np.asarray(n, float))
    row = np.clip(row.astype(int), 0, mix.shape[0] - 1)
    col = np.clip(col.astype(int), 0, mix.shape[1] - 1)
    return mix[row, col]


def trees(aerial: Aerial, area: Area, e: np.ndarray, n: np.ndarray, h: np.ndarray, seeds: np.ndarray):
    """Kind (CONIFER/BROADLEAF) and crown colour (n, 3 uint8) of trees at e, n with heights h."""
    count = len(e)
    if count == 0:
        return np.zeros(0, np.uint8), np.zeros((0, 3), np.uint8), {}
    mix, t = forest_mix(area)
    col, row = ~t * (e, n)
    row = np.clip(row.astype(int), 0, mix.shape[0] - 1)
    col = np.clip(col.astype(int), 0, mix.shape[1] - 1)
    share = mix[row, col]

    # Crown colour: the brighter half of a disc a little smaller than the crown.
    crown = np.zeros((count, 3))
    rings = [(0, 0)] + [(np.cos(t_), np.sin(t_)) for t_ in np.linspace(0, 2 * np.pi, 8, endpoint=False)]
    for i in range(count):
        rad = float(np.clip(0.12 * h[i], 0.8, 3.0))
        ee = np.array([e[i] + rad * dx * f for dx, _ in rings for f in (0.5, 1.0)])
        nn = np.array([n[i] + rad * dy * f for _, dy in rings for f in (0.5, 1.0)])
        r, c = aerial.pixel(ee, nn)
        px = aerial.rgb[r, c].astype(float)
        lum = px @ np.array([0.2126, 0.7152, 0.0722])
        crown[i] = np.median(px[lum >= np.median(lum)], axis=0)
    lx = lab(crown)

    # The map knows the kind in pure stands; those trees teach what each kind looks like here.
    conifers = share == 0
    broadleaves = share >= 90
    ref_c = np.median(lx[conifers], axis=0) if conifers.sum() >= 30 else np.array([35.0, -12.0, 14.0])
    if broadleaves.sum() >= 30:
        ref_b = np.median(lx[broadleaves], axis=0)
    else:  # broadleaf crowns are lighter and yellower than conifers in summer images
        ref_b = ref_c + np.array([9.0, -2.0, 8.0])
    w = np.array([1.0, 0.5, 1.0])
    d_c = np.sqrt((((lx - ref_c) * w) ** 2).sum(1))
    d_b = np.sqrt((((lx - ref_b) * w) ** 2).sum(1))
    looks_broad = d_b < d_c

    # Light crowns are not always broadleaf: larches, common in the Alps, are conifers that look
    # light in summer. So the map's share decides, from the nearest forest (within about 100 m)
    # for trees outside it, and colour only tips trees at the margin. Far from any forest (in a
    # village) the colour decides.
    valid = (mix >= 0).astype(float)
    near_sum = ndimage.uniform_filter(np.where(mix >= 0, mix, 0).astype(float), 21)
    near_n = ndimage.uniform_filter(valid, 21)
    nearby = np.where(near_n > 0.02, near_sum / np.maximum(near_n, 1e-9), -1)[row, col]
    in_forest = share >= 0
    prior = np.where(in_forest, share, nearby)
    tip = np.where(in_forest, 0.1, 0.25)
    p = np.clip(prior / 100 + np.where(looks_broad, tip, -tip), 0, 1)
    kind = np.where(looks_broad, BROADLEAF, CONIFER).astype(np.uint8)
    known = prior >= 0
    kind[known] = (seeds[known] < p[known]).astype(np.uint8)
    kind[share == 0] = CONIFER
    stats = {
        "inForest": int(in_forest.sum()),
        "broadleaf": int(kind.sum()),
        "conifer": int(count - kind.sum()),
        "outsideForestBroadleaf": int(kind[~in_forest].sum()),
        "farFromForest": int((~known).sum()),
        "referenceTrees": {"conifer": int(conifers.sum()), "broadleaf": int(broadleaves.sum())},
    }
    return kind, np.clip(crown, 0, 255).astype(np.uint8), stats
