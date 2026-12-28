"""Terrain from swissALTI3D (2 m), with slope and aspect for the rules.

Ported from openHomeCycling tools/world/world/terrain.py.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .area import Area
from .fetch import download_all, mosaic, stac_assets


@dataclass
class Grid:
    """Heights at grid nodes: node (row, col) is at east e0 + col*step, north n1 - row*step."""

    e0: float
    n1: float
    step: float
    h: np.ndarray  # (rows, cols) float32

    def sample(self, e, n) -> np.ndarray:
        col = (np.asarray(e, float) - self.e0) / self.step
        row = (self.n1 - np.asarray(n, float)) / self.step
        r0 = np.clip(np.floor(row).astype(int), 0, self.h.shape[0] - 2)
        c0 = np.clip(np.floor(col).astype(int), 0, self.h.shape[1] - 2)
        fr = np.clip(row - r0, 0, 1)
        fc = np.clip(col - c0, 0, 1)
        h = self.h
        return (
            h[r0, c0] * (1 - fr) * (1 - fc)
            + h[r0, c0 + 1] * (1 - fr) * fc
            + h[r0 + 1, c0] * fr * (1 - fc)
            + h[r0 + 1, c0 + 1] * fr * fc
        )

    def slope_aspect(self) -> tuple[np.ndarray, np.ndarray]:
        """Slope in degrees and aspect in degrees from north, clockwise (direction the slope faces)."""
        dn, de = np.gradient(self.h.astype(float), self.step)
        dn = -dn  # rows run south
        slope = np.degrees(np.arctan(np.hypot(de, dn)))
        aspect = (np.degrees(np.arctan2(-de, -dn)) + 360) % 360
        return slope.astype(np.float32), aspect.astype(np.float32)


def load_dtm(area: Area, cache: Path, step: float = 2.0) -> Grid:
    urls = stac_assets("ch.swisstopo.swissalti3d", area, r"_2_2056_5728\.tif$", cache)
    paths = download_all(urls, cache)
    half = step / 2
    bounds = (area.e0 - half, area.n0 - half, area.e1 + half, area.n1 + half)
    h = mosaic(paths, bounds, step)[0].astype(np.float32)
    if (h <= 0).any():
        bad = float((h <= 0).mean())
        if bad > 0.02:
            raise RuntimeError(f"swissALTI3D does not cover the area ({bad:.1%} missing)")
        # Single holes at tile seams: fill from the neighbours.
        from scipy import ndimage

        idx = ndimage.distance_transform_edt(h <= 0, return_distances=False, return_indices=True)
        h = h[tuple(idx)]
    return Grid(area.e0, area.n1, step, h)
