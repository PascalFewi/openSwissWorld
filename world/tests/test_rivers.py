"""River areas (pipeline/rivers.py): widths, centre lines hidden under water polygons, the sloped
level of a river polygon and the junction with lakes.

    cd world && ~/venvs/osw-world/bin/python -m unittest discover -s tests
"""

from __future__ import annotations

import unittest

import numpy as np
from shapely.geometry import box

from pipeline import rivers
from pipeline.terrain import Grid
from pipeline.ways import Carver


def sloped_grid(size: float = 400.0, step: float = 2.0, drop_per_m: float = 0.01) -> Grid:
    """Terrain falling towards the east: 500 m at e = 0, `drop_per_m` lower per metre."""
    n = int(size / step) + 1
    e = np.arange(n) * step
    h = np.tile(500.0 - drop_per_m * e, (n, 1)).astype(np.float32)
    return Grid(e0=0.0, n1=size, step=step, h=h)


def square(e0, n0, e1, n1):
    return [[e0, n0], [e1, n0], [e1, n1], [e0, n1], [e0, n0]]


class Widths(unittest.TestCase):
    def test_osm_name_class(self):
        self.assertEqual(rivers.waterway_width({"waterway": "river", "width": "18 m"}), (18.0, "osm"))
        self.assertEqual(rivers.waterway_width({"waterway": "river", "name": "Limmat"}), (40.0, "name"))
        self.assertEqual(rivers.waterway_width({"waterway": "river", "name": "Rhône / Rotten"})[1], "name")
        self.assertEqual(rivers.waterway_width({"waterway": "river", "name": "Albula / Alvra"}), (15.0, "name"))
        self.assertEqual(rivers.waterway_width({"waterway": "river", "name": "Hinterrhein"}), (12.0, "class"))
        self.assertEqual(rivers.waterway_width({"waterway": "river"}), (12.0, "class"))
        self.assertEqual(rivers.waterway_width({"waterway": "stream", "name": "Aare-Kanal"}), (2.5, "class"))
        self.assertEqual(rivers.waterway_width({"waterway": "ditch"}), (1.2, "class"))


class RiverAreas(unittest.TestCase):
    def setUp(self):
        self.dtm = sloped_grid()
        # A river polygon 40 m wide from e = 100 to 300, a lake east of e = 300.
        self.osm = {
            "lines": [],
            "points": [],
            "areas": [
                {"id": 1, "kind": "way", "tags": {"natural": "water", "water": "river"}, "polygons": [[square(100, 180, 300, 220)]]},
                {"id": 2, "kind": "way", "tags": {"natural": "water"}, "polygons": [[square(300, 100, 398, 300)]]},
            ],
        }
        self.waters = rivers.Waters(self.osm, box(0, 0, 400, 400), self.dtm.sample)

    def test_centre_line_inside_water_is_not_drawn(self):
        # A river line from e = 20 to 380 along n = 200: drawn only west of the river polygon.
        line = np.array([[20.0, 200.0], [380.0, 200.0]])
        pts, h, parts = self.waters.waterway(line, "river", self.dtm)
        self.assertEqual(len(parts), 1)
        q, hq = parts[0]
        self.assertAlmostEqual(q[0, 0], 20.0)
        self.assertAlmostEqual(q[-1, 0], 100.0, places=3)
        # Levels of the drawn part are those of the whole line at the same points.
        self.assertTrue(np.allclose(hq, np.interp(q[:, 0], pts[:, 0], h), atol=1e-6))
        # A line that never meets water is drawn whole.
        far = np.array([[20.0, 50.0], [200.0, 50.0]])
        _, _, parts = self.waters.waterway(far, "stream", self.dtm)
        self.assertEqual(len(parts), 1)
        self.assertAlmostEqual(parts[0][0][-1, 0], 200.0)

    def test_levels_blend_into_the_lake(self):
        line = np.array([[20.0, 200.0], [380.0, 200.0]])
        pts, h, _ = self.waters.waterway(line, "river", self.dtm)
        lake = self.waters.lakes[0][1]
        on_lake = pts[:, 0] >= 300
        self.assertTrue(np.allclose(h[on_lake], lake), "on the lake: the lake's level")
        far = pts[:, 0] <= 300 - rivers.LAKE_BLEND_M
        terrain = np.minimum.accumulate(self.dtm.sample(pts[far, 0], pts[far, 1])) - 0.15
        self.assertTrue(np.allclose(h[far][2:-2], terrain[2:-2], atol=0.02), "far from the lake: the terrain")

    def test_river_polygon_is_sloped_and_carved(self):
        line = np.array([[20.0, 200.0], [380.0, 200.0]])
        _, h, _ = self.waters.waterway(line, "river", self.dtm)
        carver = Carver(self.dtm)
        areas = self.waters.river_areas(self.dtm, carver, self.dtm.step)
        self.assertEqual(len(areas), 1)
        r = areas[0]
        self.assertTrue(r["refs"], "the centre line is the flow reference")
        # Every point takes the level of the nearest centre-line point: a bank point at e = 150
        # has the centre line's level at e = 150.
        expect = float(np.interp(150.0, np.linspace(20, 380, len(h)), h))
        self.assertAlmostEqual(float(r["level"](150.0, 219.0)[0]), expect, places=2)
        self.assertGreater(float(r["level"](110.0, 200.0)[0]), float(r["level"](290.0, 200.0)[0]), "falls downstream")
        # The drawn surface reaches under the banks but not into the lake.
        poly = r["polygon"]
        self.assertGreater(poly.bounds[3], 220.5)
        self.assertLessEqual(poly.bounds[2], 300.0 + 1e-6)
        # The ground under the river lies below the water.
        rows, cols = np.nonzero(np.isfinite(carver.below))
        e = self.dtm.e0 + cols * self.dtm.step
        n = self.dtm.n1 - rows * self.dtm.step
        self.assertTrue(len(rows) > 0)
        self.assertTrue(np.all(carver.below[rows, cols] < r["level"](e, n) - 0.4))

    def test_river_polygon_without_a_centre_line_is_flat(self):
        areas = self.waters.river_areas(self.dtm, Carver(self.dtm), self.dtm.step)
        self.assertEqual(len(areas), 1)
        self.assertFalse(areas[0]["refs"])
        lv = areas[0]["level"](np.array([120.0, 280.0]), np.array([200.0, 200.0]))
        self.assertAlmostEqual(float(lv[0]), float(lv[1]))


if __name__ == "__main__":
    unittest.main()
