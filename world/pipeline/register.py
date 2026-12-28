"""The federal building register (GWR, © BFS): what a building is, when it was built, its floors.

Per canton from https://public.madd.bfs.admin.ch/<canton>.zip (tab-separated
gebaeude_batiment_edificio.csv), kept in `cache/gwr/<canton>/`. Credit: "Bundesamt für Statistik;
Eidg. Gebäude- und Wohnungsregister".

The `use` field of docs/DATA-INPUTS.md is simplified here from GKAT/GKLAS; everything else is
passed on as is (gkat, gklas, year, floors, dwellings).
"""

from __future__ import annotations

import csv
import io
import zipfile
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .area import Area
from .fetch import SESSION

URL = "https://public.madd.bfs.admin.ch/{canton}.zip"
FILE = "gebaeude_batiment_edificio.csv"

#: Middle year of each GBAUP period.
PERIOD_YEAR = {
    8011: 1900, 8012: 1932, 8013: 1953, 8014: 1966, 8015: 1976, 8016: 1983, 8017: 1988, 8018: 1993,
    8019: 1998, 8020: 2003, 8021: 2008, 8022: 2013, 8023: 2019,
}


@dataclass
class Register:
    e: np.ndarray
    n: np.ndarray
    rows: list[dict]


def _ensure(canton: str, cache: Path) -> Path:
    folder = cache / "gwr" / canton.lower()
    path = folder / FILE
    if path.exists():
        return path
    folder.mkdir(parents=True, exist_ok=True)
    r = SESSION.get(URL.format(canton=canton.lower()), timeout=900)
    r.raise_for_status()
    with zipfile.ZipFile(io.BytesIO(r.content)) as z:
        for name in (FILE, "kodes_codes_codici.csv", "license.pdf"):
            if name in z.namelist():
                (folder / name).write_bytes(z.read(name))
    return path


def load(area: Area, cache: Path, margin_m: float = 60) -> Register:
    path = _ensure(area.canton, cache)
    e, n, rows = [], [], []
    with open(path, encoding="utf-8") as f:
        for row in csv.DictReader(f, delimiter="\t"):
            if row.get("GSTAT") != "1004" or not row.get("GKODE"):
                continue
            x, y = float(row["GKODE"]), float(row["GKODN"])
            if area.contains(x, y, margin_m=margin_m):
                e.append(x)
                n.append(y)
                rows.append(row)
    return Register(np.array(e), np.array(n), rows)


def _int(v) -> int | None:
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def year_of(row: dict) -> int | None:
    y = _int(row.get("GBAUJ"))
    if y and 1000 < y < 2100:
        return y
    return PERIOD_YEAR.get(_int(row.get("GBAUP")) or 0)


def _outbuilding(footprint_m2: float, eave_m: float, urban: str) -> str:
    """Use of a building that is no dwelling and not further classified, from its size."""
    if footprint_m2 < 25:
        return "shed"
    if footprint_m2 < 70 and eave_m < 3.6 and urban in ("village", "suburb", "town-centre"):
        return "garage"
    if urban in ("rural", "alpine", "village") and footprint_m2 < 600:
        return "barn" if eave_m >= 3 else "shed"
    return "other"


def use_of(row: dict | None, footprint_m2: float, eave_m: float, urban: str, objektart: str) -> str:
    """docs/DATA-INPUTS.md `use`, from GKAT/GKLAS (and, without a register entry, from the shell)."""
    if row is None:
        if "Offen" in objektart:
            return "shed"
        if "Kapelle" in objektart:
            return "chapel"
        if "Sakral" in objektart or "Kirche" in objektart:
            return "church"
        if footprint_m2 < 15:
            return "shed"
        if urban in ("rural", "alpine") and footprint_m2 < 400:
            # Unregistered buildings in the open country are almost all barns and huts.
            return "barn" if eave_m >= 3 else "shed"
        # The register lists every dwelling: unregistered buildings in villages and suburbs are
        # outbuildings (garages, sheds, barns and stables of the village farms).
        return _outbuilding(footprint_m2, eave_m, urban)
    gkat = _int(row.get("GKAT")) or 0
    gklas = _int(row.get("GKLAS")) or 0
    if gkat == 1010:
        return "shed"
    if gklas in (1110, 1121):
        # Houses with a secondary use (GKAT 1030) in the country are mostly farmhouses with a barn.
        if gkat in (1030, 1040) and urban in ("rural", "alpine", "village") and footprint_m2 >= 160:
            return "farmhouse"
        return "house"
    if gklas in (1122, 1130, 1275):
        return "apartment"
    if gklas in (1211, 1212):
        return "hotel"
    if gklas == 1220:
        return "office"
    if gklas in (1230, 1231):
        return "commercial"
    if gklas == 1241:
        return "station"
    if gklas == 1242:
        return "garage"
    if gklas == 1251:
        return "industrial"
    if gklas == 1252:
        tall = eave_m > 1.3 * max(footprint_m2, 1) ** 0.5
        return "silo" if footprint_m2 < 120 and tall else "industrial"
    if gklas == 1263:
        return "school"
    if gklas in (1261, 1262, 1264, 1265):
        return "public"
    if gklas == 1272:
        return "chapel" if footprint_m2 < 120 else "church"
    if gklas == 1276:
        return "stable"
    if gklas == 1277:
        return "greenhouse"
    if gklas in (1271, 1278):
        return "barn"
    if gklas in (1273, 1274):
        # "Other structures": huts, garages, shelters, outbuildings.
        return "shed" if footprint_m2 < 30 else _outbuilding(footprint_m2, eave_m, urban)
    if gkat in (1020, 1030, 1040):
        return "house"
    if gkat == 1060 and not gklas:
        # Non-residential, class not recorded: mostly outbuildings.
        return "shed" if footprint_m2 < 30 else _outbuilding(footprint_m2, eave_m, urban)
    return "other"


def inputs_of(row: dict | None) -> dict:
    """Raw register fields for the rules (absent when unknown)."""
    if row is None:
        return {}
    out: dict = {}
    for key, field in (("gkat", "GKAT"), ("gklas", "GKLAS"), ("floors", "GASTW"), ("dwellings", "GANZWHG"), ("municipality", "GGDENR")):
        v = _int(row.get(field))
        if v is not None and v > 0:
            out[key] = v
    y = year_of(row)
    if y:
        out["year"] = y
    if row.get("EGID"):
        out["egid"] = row["EGID"]
    return out
