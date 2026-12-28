"""Measured building meshes (pipeline/literal.py): the triangles in the package's local frame, the
index by building fid, degenerate faces dropped, and the terrain grid around each building.

    cd world && ~/venvs/osw-world/bin/python -m unittest discover -s tests
"""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np

from pipeline import literal
from pipeline.area import Area
from pipeline.terrain import Grid

AREA = Area("t", "Test", "graubuenden", "GR", 2599800.0, 1199800.0, 2600200.0, 1200200.0)
BASE = 1000.0


def flat_grid() -> Grid:
    """Terrain at 1005 m around the area."""
    e0, n0 = AREA.origin
    h = np.full((201, 201), 1005.0, np.float32)
    return Grid(e0=e0 - 200, n1=n0 + 200, step=2.0, h=h)


def shells():
    e0, n0 = AREA.origin
    # One triangle 10 m east and 20 m north of the origin, from 1005 to 1011 m, plus a degenerate one.
    p = np.array([[e0 + 10, n0 + 20, 1005.0], [e0 + 14, n0 + 20, 1005.0], [e0 + 10, n0 + 20, 1011.0], [e0 + 10, n0 + 20, 1011.0]])
    yield "A", "Gebaeude", p, np.array([[0, 1, 2], [2, 3, 2]])
    # A building with only degenerate faces is left out.
    yield "B", "Gebaeude", p, np.array([[2, 3, 2]])


class ExportTest(unittest.TestCase):
    def test_meshes_in_the_local_frame_with_their_ground(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d)
            (out / "t").mkdir()
            (out / "t" / "manifest.json").write_text(json.dumps({"baseM": BASE}), encoding="utf-8")
            with mock.patch.object(literal, "load_areas", return_value={"t": AREA}), mock.patch.object(literal, "load_dtm", return_value=flat_grid()), mock.patch.object(literal, "_shells", side_effect=lambda *_: shells()):
                n, tris = literal.export("t", out, cache=out)
            self.assertEqual((n, tris), (1, 1))
            meta = json.loads((out / "t" / "meshes.json").read_text(encoding="utf-8"))
            self.assertEqual(meta["format"], literal.FORMAT)
            self.assertEqual(meta["index"], {"b:A": [0, 1]})
            v = np.frombuffer((out / "t" / "meshes.bin").read_bytes(), np.float32).reshape(-1, 3)
            # x = east - E0, y = height - baseM, z = -(north - N0)
            np.testing.assert_allclose(v, [[10, 5, -20], [14, 5, -20], [10, 11, -20]])
            first, x0, z0, nx, nz = meta["ground"]["b:A"]
            self.assertEqual((first, x0, z0), (0, 8.0, -22.0))
            g = np.frombuffer((out / "t" / "ground.bin").read_bytes(), np.float32)
            self.assertEqual(g.size, nx * nz)
            np.testing.assert_allclose(g, 5.0)


if __name__ == "__main__":
    unittest.main()
