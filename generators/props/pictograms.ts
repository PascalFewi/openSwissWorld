/**
 * Generic pictograms for shop signs, bus stops, information boards and booths, drawn as flat
 * geometry (no textures, no text, no logos). Each pictogram is a short list of shapes in a unit
 * square (−0.5…0.5, y up), in up to three colours:
 *
 *   0 ink         the symbol itself
 *   1 background  cut-outs (holes in the cheese, the slice taken from the pizza)
 *   2 accent      a second colour (apples in the basket, a coin)
 *
 * Geometry instead of a canvas texture: it costs a few dozen triangles, works in Node (tests,
 * pack) without a DOM, stays sharp near and is dropped with the other fine pieces further away.
 */
import * as THREE from 'three';
import type { Kit, Place, Role } from './kit.ts';

type Ink = 0 | 1 | 2;
type Op =
  | ['disc', Ink, number, number, number]
  | ['ellipse', Ink, number, number, number, number]
  | ['ring', Ink, number, number, number, number, number?, number?]
  | ['rect', Ink, number, number, number, number, number?]
  | ['line', Ink, number, number, number, number, number]
  | ['poly', Ink, Array<[number, number]>];

const PI = Math.PI;

export const PICTOGRAMS: Record<string, Op[]> = {
  bread: [
    ['ellipse', 0, 0, 0, 0.42, 0.25],
    ['rect', 1, -0.17, 0.02, 0.05, 0.3, 0.5],
    ['rect', 1, 0, 0.02, 0.05, 0.32, 0.5],
    ['rect', 1, 0.17, 0.02, 0.05, 0.3, 0.5],
  ],
  cleaver: [
    ['poly', 0, [[-0.4, -0.12], [0.12, -0.12], [0.12, 0.28], [-0.34, 0.28]]],
    ['rect', 0, 0.28, 0.08, 0.34, 0.1],
    ['disc', 1, -0.24, 0.17, 0.05],
  ],
  cheese: [
    ['poly', 0, [[-0.42, -0.22], [0.42, -0.22], [0.42, 0.08], [-0.42, 0.28]]],
    ['disc', 1, -0.22, 0.02, 0.07],
    ['disc', 1, 0.08, -0.08, 0.05],
    ['disc', 1, 0.26, 0.0, 0.04],
    ['disc', 1, -0.02, 0.1, 0.035],
  ],
  chocolate: [
    ['rect', 0, -0.05, 0, 0.62, 0.46],
    ['rect', 1, -0.15, 0, 0.025, 0.46],
    ['rect', 1, 0.07, 0, 0.025, 0.46],
    ['rect', 1, -0.05, 0, 0.62, 0.025],
    ['poly', 2, [[0.12, -0.24], [0.4, -0.24], [0.4, 0.24], [0.04, 0.24]]],
  ],
  basket: [
    ['disc', 2, -0.12, 0.08, 0.12],
    ['disc', 2, 0.11, 0.1, 0.11],
    ['ring', 0, 0, 0.02, 0.3, 0.05, 0, PI],
    ['poly', 0, [[-0.38, 0.04], [0.38, 0.04], [0.28, -0.32], [-0.28, -0.32]]],
  ],
  newspaper: [
    ['rect', 0, 0, 0, 0.6, 0.74],
    ['rect', 1, 0, 0.25, 0.46, 0.09],
    ['rect', 1, -0.12, 0.05, 0.2, 0.18],
    ['rect', 1, 0.13, 0.1, 0.18, 0.03],
    ['rect', 1, 0.13, 0.02, 0.18, 0.03],
    ['rect', 1, 0, -0.13, 0.46, 0.03],
    ['rect', 1, 0, -0.21, 0.46, 0.03],
    ['rect', 1, 0, -0.29, 0.46, 0.03],
  ],
  cup: [
    ['ring', 0, 0.2, 0.0, 0.12, 0.045, -PI / 2, PI],
    ['poly', 0, [[-0.26, 0.15], [0.2, 0.15], [0.14, -0.2], [-0.2, -0.2]]],
    ['rect', 0, -0.03, -0.25, 0.64, 0.05],
    ['rect', 0, -0.1, 0.32, 0.035, 0.16, 0.25],
    ['rect', 0, 0.04, 0.34, 0.035, 0.16, -0.25],
  ],
  cutlery: [
    ['rect', 0, -0.18, -0.12, 0.06, 0.5],
    ['rect', 0, -0.18, 0.16, 0.2, 0.07],
    ['rect', 0, -0.25, 0.29, 0.035, 0.2],
    ['rect', 0, -0.18, 0.29, 0.035, 0.2],
    ['rect', 0, -0.11, 0.29, 0.035, 0.2],
    ['rect', 0, 0.18, -0.12, 0.07, 0.5],
    ['poly', 0, [[0.14, 0.12], [0.25, 0.12], [0.25, 0.42], [0.14, 0.3]]],
  ],
  glass: [
    ['poly', 0, [[-0.22, 0.38], [0.22, 0.38], [0.18, 0.12], [0.06, 0.02], [-0.06, 0.02], [-0.18, 0.12]]],
    ['rect', 0, 0, -0.14, 0.045, 0.32],
    ['rect', 0, 0, -0.31, 0.3, 0.045],
    ['rect', 1, 0, 0.28, 0.36, 0.035],
  ],
  pizza: [
    ['disc', 2, 0, 0, 0.42],
    ['disc', 0, 0, 0, 0.35],
    ['disc', 2, -0.15, 0.1, 0.05],
    ['disc', 2, 0.02, -0.18, 0.05],
    ['disc', 2, -0.12, -0.12, 0.04],
    ['disc', 2, 0.05, 0.2, 0.04],
    ['poly', 1, [[0.02, 0], [0.46, 0.2], [0.46, -0.2]]],
  ],
  bicycle: [
    ['ring', 0, -0.25, -0.12, 0.17, 0.04],
    ['ring', 0, 0.25, -0.12, 0.17, 0.04],
    ['line', 0, -0.25, -0.12, 0.0, -0.12, 0.04],
    ['line', 0, 0.0, -0.12, -0.07, 0.14, 0.04],
    ['line', 0, -0.07, 0.12, 0.18, 0.12, 0.04],
    ['line', 0, 0.0, -0.12, 0.18, 0.12, 0.04],
    ['line', 0, 0.18, 0.14, 0.25, -0.12, 0.04],
    ['line', 0, -0.25, -0.12, -0.07, 0.12, 0.035],
    ['rect', 0, -0.08, 0.18, 0.14, 0.04],
    ['line', 0, 0.18, 0.12, 0.14, 0.24, 0.035],
  ],
  cross: [
    ['rect', 0, 0, 0, 0.24, 0.72],
    ['rect', 0, 0, 0, 0.72, 0.24],
  ],
  coins: [
    ['rect', 0, -0.1, -0.26, 0.44, 0.09],
    ['rect', 0, -0.1, -0.15, 0.44, 0.09],
    ['rect', 0, -0.1, -0.04, 0.44, 0.09],
    ['disc', 2, 0.2, 0.17, 0.2],
    ['ring', 0, 0.2, 0.17, 0.2, 0.035],
  ],
  envelope: [
    ['rect', 0, 0, 0, 0.78, 0.52],
    ['line', 1, -0.37, 0.24, 0, -0.03, 0.045],
    ['line', 1, 0, -0.03, 0.37, 0.24, 0.045],
  ],
  scissors: [
    ['ring', 0, -0.15, -0.26, 0.1, 0.035],
    ['ring', 0, 0.15, -0.26, 0.1, 0.035],
    ['line', 0, -0.1, -0.17, 0.13, 0.38, 0.06],
    ['line', 0, 0.1, -0.17, -0.13, 0.38, 0.06],
    ['disc', 1, 0, 0.0, 0.025],
  ],
  shirt: [
    ['poly', 0, [[-0.4, 0.15], [-0.18, 0.32], [-0.06, 0.32], [0, 0.26], [0.06, 0.32], [0.18, 0.32], [0.4, 0.15], [0.3, 0.02], [0.2, 0.1], [0.2, -0.36], [-0.2, -0.36], [-0.2, 0.1], [-0.3, 0.02]]],
  ],
  cowbell: [
    ['ring', 2, 0, 0.2, 0.13, 0.05, 0, PI],
    ['poly', 0, [[-0.15, 0.22], [0.15, 0.22], [0.29, -0.24], [-0.29, -0.24]]],
    ['disc', 0, 0, -0.29, 0.06],
  ],
  churn: [
    ['rect', 0, 0, -0.12, 0.38, 0.46],
    ['poly', 0, [[-0.19, 0.1], [0.19, 0.1], [0.08, 0.24], [-0.08, 0.24]]],
    ['rect', 0, 0, 0.29, 0.16, 0.1],
    ['rect', 0, 0, 0.36, 0.24, 0.05],
    ['rect', 1, 0, -0.05, 0.38, 0.03],
  ],
  bag: [
    ['ring', 0, 0, 0.14, 0.13, 0.04, 0, PI],
    ['rect', 0, 0, -0.1, 0.5, 0.5],
  ],
  stop: [
    ['rect', 0, -0.2, 0, 0.12, 0.7],
    ['rect', 0, 0.2, 0, 0.12, 0.7],
    ['rect', 0, 0, 0, 0.42, 0.12],
  ],
  info: [
    ['disc', 0, 0, 0.26, 0.08],
    ['rect', 0, 0, -0.08, 0.13, 0.42],
    ['rect', 0, -0.04, 0.1, 0.13, 0.06],
    ['rect', 0, 0, -0.28, 0.24, 0.06],
  ],
  parking: [
    ['rect', 0, -0.13, 0, 0.13, 0.72],
    ['rect', 0, -0.04, 0.3, 0.2, 0.12],
    ['rect', 0, -0.04, 0.03, 0.2, 0.12],
    ['ring', 0, 0.05, 0.165, 0.195, 0.12, -PI / 2, PI],
  ],
  phone: [
    ['rect', 0, 0, 0.12, 0.52, 0.1],
    ['rect', 0, -0.22, 0.0, 0.15, 0.22, 0.2],
    ['rect', 0, 0.22, 0.0, 0.15, 0.22, -0.2],
    ['rect', 0, 0, -0.24, 0.4, 0.2],
  ],
};

export type PictogramName = keyof typeof PICTOGRAMS;

/**
 * Draws a pictogram facing +Z in the given frame (centre of the symbol), `size` metres across.
 * Shapes are stacked 4.5 mm apart so later ones sit on top without z-fighting.
 */
export function drawPictogram(
  kit: Kit,
  name: string,
  inks: [THREE.Material, THREE.Material, THREE.Material],
  place: Place,
  size: number,
  role: Role = 'fine',
): void {
  const ops = PICTOGRAMS[name] ?? PICTOGRAMS.bag!;
  const n = kit.segments(14, 6);
  kit.within({ ...place, role: undefined }, () => {
    ops.forEach((op, i) => {
      const z = 0.0045 * (i + 1); // just over the z-fight check's 4 mm plane tolerance
      const ink = inks[op[1]];
      const at = (x: number, y: number, extra: Place = {}): Place => ({ x: x * size, y: y * size, z, role, far: false, ...extra });
      switch (op[0]) {
        case 'disc':
          kit.add(new THREE.CircleGeometry(op[4] * size, n), ink, at(op[2], op[3], { role, far: false }));
          break;
        case 'ellipse':
          kit.add(new THREE.CircleGeometry(size, n), ink, at(op[2], op[3], { sx: op[4], sy: op[5] }));
          break;
        case 'ring': {
          const [, , x, y, r, w, a0, a1] = op;
          kit.add(new THREE.RingGeometry((r - w) * size, r * size, n, 1, a0 ?? 0, a1 ?? PI * 2), ink, at(x, y));
          break;
        }
        case 'rect':
          kit.add(new THREE.PlaneGeometry(op[4] * size, op[5] * size), ink, at(op[2], op[3], { rz: op[6] ?? 0 }));
          break;
        case 'line': {
          const [, , x1, y1, x2, y2, w] = op;
          const length = Math.hypot(x2 - x1, y2 - y1);
          kit.add(new THREE.PlaneGeometry(length * size, w * size), ink, at((x1 + x2) / 2, (y1 + y2) / 2, { rz: Math.atan2(y2 - y1, x2 - x1) }));
          break;
        }
        case 'poly': {
          const shape = new THREE.Shape(op[2].map(([x, y]) => new THREE.Vector2(x * size, y * size)));
          kit.add(new THREE.ShapeGeometry(shape), ink, at(0, 0));
          break;
        }
      }
    });
  });
}

/** A pictogram on both faces of a board of the given thickness (hanging and blade signs). */
export function drawPictogramBothSides(kit: Kit, name: string, inks: [THREE.Material, THREE.Material, THREE.Material], place: Place, size: number, thickness: number, role: Role = 'fine'): void {
  kit.within({ ...place, role: undefined }, () => {
    drawPictogram(kit, name, inks, { z: thickness / 2 }, size, role);
    // The back face: turned round, so the symbol reads the right way from that side too.
    drawPictogram(kit, name, inks, { z: -thickness / 2, ry: Math.PI }, size, role);
  });
}
