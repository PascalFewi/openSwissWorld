"""Downloads with a cache, and rasters from swisstopo's STAC catalogue.

Ported from openHomeCycling tools/world/world/fetch.py.
"""

from __future__ import annotations

import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
import requests
from rasterio.merge import merge
from rasterio.warp import Resampling

from .area import Area

STAC = "https://data.geo.admin.ch/api/stac/v0.9"
SESSION = requests.Session()
SESSION.headers["User-Agent"] = "openSwissWorld world builder"


def get(url: str, cache: Path) -> bytes:
    """The body at `url`, kept under `cache/http` so a second build needs no network."""
    name = re.sub(r"[^A-Za-z0-9._-]", "_", url.split("://", 1)[1])
    path = cache / "http" / name[-200:]
    if path.exists():
        return path.read_bytes()
    r = SESSION.get(url, timeout=120)
    r.raise_for_status()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".part")
    tmp.write_bytes(r.content)
    tmp.rename(path)
    return r.content


def get_json(url: str, cache: Path):
    return json.loads(get(url, cache))


def download(url: str, path: Path) -> Path:
    """A large file, streamed to `path` (kept when it exists)."""
    if path.exists():
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    with SESSION.get(url, stream=True, timeout=600) as r:
        r.raise_for_status()
        tmp = path.with_suffix(path.suffix + ".part")
        with open(tmp, "wb") as f:
            for chunk in r.iter_content(1 << 20):
                f.write(chunk)
        tmp.rename(path)
    return path


def stac_assets(collection: str, area: Area, pattern: str, cache: Path, margin_m: float = 50) -> list[str]:
    """Newest asset per 1 km tile in the area whose file name matches `pattern`."""
    bbox = ",".join(f"{v:.6f}" for v in area.wgs84_bbox(margin_m=margin_m))
    url = f"{STAC}/collections/{collection}/items?bbox={bbox}&limit=200"
    newest: dict[str, tuple[str, str]] = {}
    while url:
        page = get_json(url, cache)
        for item in page["features"]:
            m = re.search(r"_(\d{4})_(\d{4}-\d{4})$", item["id"])
            if not m:
                continue
            year, key = m.groups()
            for asset in item["assets"].values():
                href = asset["href"]
                if re.search(pattern, href.rsplit("/", 1)[1]) and (key not in newest or newest[key][0] < year):
                    newest[key] = (year, href)
        url = next((link["href"] for link in page.get("links", []) if link["rel"] == "next"), None)
    return sorted(href for _, href in newest.values())


def download_all(urls: list[str], cache: Path) -> list[Path]:
    folder = cache / "tiles"
    with ThreadPoolExecutor(6) as pool:
        return list(pool.map(lambda u: download(u, folder / u.rsplit("/", 1)[1]), urls))


def mosaic(
    sources: list[str] | list[Path],
    bounds: tuple[float, float, float, float],
    res: float,
    resampling: Resampling = Resampling.bilinear,
) -> np.ndarray:
    """The rasters merged onto a grid with pixel edges at `bounds` (west, south, east, north)."""
    datasets = [rasterio.open(s) for s in sources]
    try:
        array, _ = merge(datasets, bounds=bounds, res=res, resampling=resampling, nodata=0)
    finally:
        for d in datasets:
            d.close()
    return array
