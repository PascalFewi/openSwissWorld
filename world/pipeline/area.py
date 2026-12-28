"""Areas (world/areas.json) and the local frame every package uses.

Local frame, the same as the generators' anchors (core/generator.ts): x = east − E0, z = −(north − N0)
(z points south), y = height above sea level − baseM, in metres. E0/N0 is the centre of the area,
baseM a round number below the lowest terrain point, so every coordinate stays small.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path

from pyproj import Transformer

AREAS_FILE = Path(__file__).resolve().parents[1] / "areas.json"
_TO_WGS = Transformer.from_crs(2056, 4326, always_xy=True)


@dataclass(frozen=True)
class Area:
    id: str
    name: str
    region: str
    canton: str
    #: LV95 bounds: west, south, east, north.
    e0: float
    n0: float
    e1: float
    n1: float
    note: str = ""
    extra: dict = field(default_factory=dict, compare=False, hash=False)

    @property
    def origin(self) -> tuple[float, float]:
        return ((self.e0 + self.e1) / 2, (self.n0 + self.n1) / 2)

    @property
    def size(self) -> float:
        return self.e1 - self.e0

    def wgs84_bbox(self, margin_m: float = 0) -> tuple[float, float, float, float]:
        lons, lats = [], []
        for e in (self.e0 - margin_m, self.e1 + margin_m):
            for n in (self.n0 - margin_m, self.n1 + margin_m):
                lon, lat = _TO_WGS.transform(e, n)
                lons.append(lon)
                lats.append(lat)
        return (min(lons), min(lats), max(lons), max(lats))

    def contains(self, e: float, n: float, margin_m: float = 0) -> bool:
        return self.e0 - margin_m <= e <= self.e1 + margin_m and self.n0 - margin_m <= n <= self.n1 + margin_m

    def local(self, e, n):
        """LV95 → local x, z (arrays or numbers)."""
        e_0, n_0 = self.origin
        return e - e_0, -(n - n_0)


def load_areas(path: Path = AREAS_FILE) -> dict[str, Area]:
    data = json.loads(path.read_text(encoding="utf-8"))
    out: dict[str, Area] = {}
    for a in data["areas"]:
        ce, cn = a["centre"]
        half = a.get("sizeM", 1600) / 2
        out[a["id"]] = Area(
            a["id"], a["name"], a["region"], a["canton"], ce - half, cn - half, ce + half, cn + half, a.get("note", ""), a
        )
    return out
