/**
 * Junction patch surfaces (docs/EXPLORER.md, "Junctions"): a height grid sampled from the arms
 * meeting there, and the patch outline cut into grid cells so that the surface follows that grid
 * (and the carved ground under it) instead of spanning the junction with a few large triangles.
 *
 * Shared by world/junctions.ts (which writes the grid), generators/roads/junction.ts (which builds
 * the mesh) and the Explorer (which keeps the patch above the ground).
 */
import * as THREE from 'three';
import type { Vec2 } from '../../core/generator.ts';

/** Heights (relative to the placement) on a regular grid; row-major, `nz` rows of `nx` values. */
export interface PatchGrid {
  x0: number;
  z0: number;
  step: number;
  nx: number;
  nz: number;
  h: number[];
}

/** Bilinear height from the grid (clamped at its border). */
export function gridHeight(g: PatchGrid, x: number, z: number): number {
  const fx = Math.max(0, Math.min(g.nx - 1, (x - g.x0) / g.step));
  const fz = Math.max(0, Math.min(g.nz - 1, (z - g.z0) / g.step));
  const i = Math.min(g.nx - 2, Math.floor(fx)), k = Math.min(g.nz - 2, Math.floor(fz));
  if (g.nx < 2 || g.nz < 2) return g.h[0] ?? 0;
  const tx = fx - i, tz = fz - k;
  const h = (c: number, r: number) => g.h[r * g.nx + c]!;
  return (h(i, k) * (1 - tx) + h(i + 1, k) * tx) * (1 - tz) + (h(i, k + 1) * (1 - tx) + h(i + 1, k + 1) * tx) * tz;
}

/** Even-odd point in polygon. */
export function insidePolygon(ring: Vec2[], p: Vec2): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

function bounds(polys: Vec2[][]): [number, number, number, number] {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const r of polys) for (const [x, z] of r) {
    x0 = Math.min(x0, x);
    z0 = Math.min(z0, z);
    x1 = Math.max(x1, x);
    z1 = Math.max(z1, z);
  }
  return [x0, z0, x1, z1];
}

/** Sutherland–Hodgman: the polygon clipped to an axis-aligned cell. */
function clipToCell(poly: Vec2[], x0: number, z0: number, x1: number, z1: number): Vec2[] {
  let out = poly;
  const edges: Array<[(p: Vec2) => number]> = [[(p) => p[0] - x0], [(p) => x1 - p[0]], [(p) => p[1] - z0], [(p) => z1 - p[1]]];
  for (const [f] of edges) {
    const src = out;
    out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[i]!, b = src[(i + 1) % src.length]!;
      const fa = f(a), fb = f(b);
      if (fa >= 0) out.push(a);
      if ((fa >= 0) !== (fb >= 0)) {
        const t = fa / (fa - fb);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    if (out.length < 3) return [];
  }
  return out;
}

function area(poly: Vec2[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

function triangulate(poly: Vec2[], out: Array<[Vec2, Vec2, Vec2]>): void {
  if (poly.length === 3) {
    out.push([poly[0]!, poly[1]!, poly[2]!]);
    return;
  }
  const faces = THREE.ShapeUtils.triangulateShape(poly.map(([x, z]) => new THREE.Vector2(x, z)), []);
  for (const [a, b, c] of faces) out.push([poly[a!]!, poly[b!]!, poly[c!]!]);
}

/**
 * Triangles covering a patch, cut at a regular grid of `cell` metres. With `ring` the patch is that
 * simple polygon (cut exactly); with `pieces` it is the union of those polygons (overlapping arm
 * strips, corners, node discs), traced per cell by marching squares.
 */
export function patchTriangles(ring: Vec2[] | null, pieces: Vec2[][] | null, cell: number): Array<[Vec2, Vec2, Vec2]> {
  const polys = ring ? [ring] : (pieces ?? []);
  const out: Array<[Vec2, Vec2, Vec2]> = [];
  if (!polys.length) return out;
  const [bx0, bz0, bx1, bz1] = bounds(polys);
  const gx0 = Math.floor(bx0 / cell) * cell, gz0 = Math.floor(bz0 / cell) * cell;
  const nx = Math.max(1, Math.ceil((bx1 - gx0) / cell)), nz = Math.max(1, Math.ceil((bz1 - gz0) / cell));
  if (ring) {
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      const x0 = gx0 + i * cell, z0 = gz0 + k * cell;
      const piece = clipToCell(ring, x0, z0, x0 + cell, z0 + cell);
      if (piece.length < 3 || Math.abs(area(piece)) < 1e-6) continue;
      triangulate(piece, out);
    }
    return out;
  }
  // Union: inside any piece. Corner values on the grid, edge crossings by bisection.
  const boxes = polys.map((p) => bounds([p]));
  const isIn = (p: Vec2) => polys.some((poly, q) => {
    const b = boxes[q]!;
    return p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3] && insidePolygon(poly, p);
  });
  const vals: boolean[] = [];
  for (let k = 0; k <= nz; k++) for (let i = 0; i <= nx; i++) vals.push(isIn([gx0 + i * cell, gz0 + k * cell]));
  const cross = (a: Vec2, b: Vec2, ina: boolean): Vec2 => {
    let lo = a, hi = b;
    for (let it = 0; it < 10; it++) {
      const m: Vec2 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
      if (isIn(m) === ina) lo = m;
      else hi = m;
    }
    return [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  };
  // A cell on the border is split twice more (to a quarter of its size), so the corners of the
  // pieces that marching squares cuts off stay small.
  const march = (x0: number, z0: number, size: number, ins: boolean[], depth: number): void => {
    const cs: Vec2[] = [[x0, z0], [x0 + size, z0], [x0 + size, z0 + size], [x0, z0 + size]];
    const n = ins.filter(Boolean).length;
    if (n === 4 && depth > 0) {
      out.push([cs[0]!, cs[1]!, cs[2]!], [cs[0]!, cs[2]!, cs[3]!]);
      return;
    }
    if (depth < 2 && (n > 0 || depth === 0)) {
      const h = size / 2;
      const mid = (x: number, z: number) => isIn([x, z]);
      const e0 = mid(x0 + h, z0), e1 = mid(x0 + size, z0 + h), e2 = mid(x0 + h, z0 + size), e3 = mid(x0, z0 + h), c = mid(x0 + h, z0 + h);
      if (n === 4 && e0 && e1 && e2 && e3 && c && depth === 0) {
        out.push([cs[0]!, cs[1]!, cs[2]!], [cs[0]!, cs[2]!, cs[3]!]);
        return;
      }
      if (n === 0 && !(e0 || e1 || e2 || e3 || c)) return;
      march(x0, z0, h, [ins[0]!, e0, c, e3], depth + 1);
      march(x0 + h, z0, h, [e0, ins[1]!, e1, c], depth + 1);
      march(x0 + h, z0 + h, h, [c, e1, ins[2]!, e2], depth + 1);
      march(x0, z0 + h, h, [e3, c, e2, ins[3]!], depth + 1);
      return;
    }
    if (n === 0) return;
    if (n === 4) {
      out.push([cs[0]!, cs[1]!, cs[2]!], [cs[0]!, cs[2]!, cs[3]!]);
      return;
    }
    const poly: Vec2[] = [];
    for (let c = 0; c < 4; c++) {
      const d = (c + 1) % 4;
      if (ins[c]) poly.push(cs[c]!);
      if (ins[c] !== ins[d]) poly.push(cross(cs[c]!, cs[d]!, ins[c]!));
    }
    if (poly.length >= 3 && Math.abs(area(poly)) > 1e-6) triangulate(poly, out);
  };
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const ins = [vals[k * (nx + 1) + i]!, vals[k * (nx + 1) + i + 1]!, vals[(k + 1) * (nx + 1) + i + 1]!, vals[(k + 1) * (nx + 1) + i]!];
    march(gx0 + i * cell, gz0 + k * cell, cell, ins, 0);
  }
  return out;
}

/** Area of the union of polygons, by sampling at `cell` metres. */
export function unionArea(pieces: Vec2[][], cell = 0.5): number {
  if (!pieces.length) return 0;
  const [x0, z0, x1, z1] = bounds(pieces);
  let n = 0;
  for (let x = x0 + cell / 2; x < x1; x += cell) for (let z = z0 + cell / 2; z < z1; z += cell) {
    if (pieces.some((p) => insidePolygon(p, [x, z]))) n++;
  }
  return n * cell * cell;
}
