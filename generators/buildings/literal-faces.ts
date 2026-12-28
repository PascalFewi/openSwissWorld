/**
 * Building study, variant C: a measured wall drawn from its own triangles (literal.ts).
 *
 * A facade is all of a building's wall triangles in one plane, however the mesh splits them into
 * pieces. An opening region (window, door, shutter: convex) fits where the pieces cover it (seams
 * up to SEAM_M do not count). The regions are cut out of each measured triangle and drawn as the
 * parts of the triangles inside them, so every piece lies on the measured surface: every measured
 * corner and edge stays; new corners lie only on region edges and band lines, at the measured
 * surface. A region over a seam is cut onto each piece; over the seam itself nothing is drawn.
 */
import type * as THREE from 'three';
import type { Basis, Collector, P2, P3 } from './mesh.ts';
import type { Wall } from './shell.ts';

/** A point of a wall face: (u, y) in the wall's frame and its position. */
export interface FaceVertex {
  u: number;
  y: number;
  p: P3;
}

/** Gaps between the pieces of a facade up to this wide (m) do not reject an opening over them. */
export const SEAM_M = 0.1;
/** Sample spacing over an opening (m). */
const SAMPLE_M = 0.2;

/** Distance from (u, y) to a triangle in the plane (0 inside). */
function distTo(t: readonly [P2, P2, P2], u: number, y: number): number {
  const [a, b, c] = t;
  const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
  if (Math.abs(d) > 1e-12) {
    const l1 = ((b[1] - c[1]) * (u - c[0]) + (c[0] - b[0]) * (y - c[1])) / d;
    const l2 = ((c[1] - a[1]) * (u - c[0]) + (a[0] - c[0]) * (y - c[1])) / d;
    if (l1 >= 0 && l2 >= 0 && l1 + l2 <= 1) return 0;
  }
  let best = Infinity;
  for (const [p, q] of [[a, b], [b, c], [c, a]] as Array<[P2, P2]>) {
    const du = q[0] - p[0], dy = q[1] - p[1], l2 = du * du + dy * dy || 1e-12;
    const k = Math.max(0, Math.min(1, ((u - p[0]) * du + (y - p[1]) * dy) / l2));
    best = Math.min(best, Math.hypot(p[0] + du * k - u, p[1] + dy * k - y));
  }
  return best;
}

/**
 * Whether a convex region (u, y) lies on a facade: every sample of it (its corners pulled in by
 * 1 cm and a SAMPLE_M grid inside) on one of the facade's measured triangles or within SEAM_M of
 * one. A region off the facade, over the roof line, over a lower roof or a hole is rejected; one
 * over the seams between the pieces the mesh splits a facade into is not.
 */
export function coverage(w: Wall, tris: ReadonlyArray<readonly [P3, P3, P3]>): (region: P2[]) => boolean {
  const flat = tris.map((t) => t.map((p) => [(p[0] - w.a[0]) * w.dir[0] + (p[2] - w.a[1]) * w.dir[1], p[1]] as P2) as [P2, P2, P2]);
  const on = (u: number, y: number) => flat.some((t) => {
    const us = t.map((p) => p[0]), ys = t.map((p) => p[1]);
    if (u < Math.min(...us) - SEAM_M || u > Math.max(...us) + SEAM_M || y < Math.min(...ys) - SEAM_M || y > Math.max(...ys) + SEAM_M) return false;
    return distTo(t, u, y) <= SEAM_M;
  });
  return (region) => {
    const cu = region.reduce((s, p) => s + p[0], 0) / region.length, cy = region.reduce((s, p) => s + p[1], 0) / region.length;
    const pts: P2[] = region.map(([u, y]) => {
      const l = Math.hypot(cu - u, cy - y) || 1;
      return [u + ((cu - u) / l) * 0.01, y + ((cy - y) / l) * 0.01];
    });
    const us = region.map((p) => p[0]), ys = region.map((p) => p[1]);
    const u0 = Math.min(...us), u1 = Math.max(...us), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const nu = Math.max(1, Math.ceil((u1 - u0) / SAMPLE_M)), ny = Math.max(1, Math.ceil((y1 - y0) / SAMPLE_M));
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= ny; j++) {
        const u = u0 + ((u1 - u0) * i) / nu, y = y0 + ((y1 - y0) * j) / ny;
        if (inConvex(region, u, y)) pts.push([u, y]);
      }
    return pts.every(([u, y]) => on(u, y));
  };
}

function inConvex(r: P2[], u: number, y: number): boolean {
  let sign = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!;
    const c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (u - a[0]);
    if (Math.abs(c) < 1e-9) continue;
    if (sign === 0) sign = Math.sign(c);
    else if (Math.sign(c) !== sign) return false;
  }
  return true;
}

/** The part of a convex polygon on one side of u = v (axis 'u') or y = v (axis 'y'). */
function clip(poly: FaceVertex[], axis: 'u' | 'y', v: number, keepAbove: boolean): FaceVertex[] {
  const out: FaceVertex[] = [];
  const inside = (q: FaceVertex) => (keepAbove ? q[axis] >= v : q[axis] <= v);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    if (inside(a)) out.push(a);
    if (inside(a) !== inside(b)) {
      const t = (v - a[axis]) / (b[axis] - a[axis]);
      out.push({ u: a.u + (b.u - a.u) * t, y: a.y + (b.y - a.y) * t, p: [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t, a.p[2] + (b.p[2] - a.p[2]) * t] });
    }
  }
  return out;
}

/** The part of a convex polygon inside a box (infinite sides allowed). */
export function clipBox(poly: FaceVertex[], u0: number, u1: number, y0: number, y1: number): FaceVertex[] {
  let p = poly;
  if (u0 > -Infinity) p = clip(p, 'u', u0, true);
  if (p.length && u1 < Infinity) p = clip(p, 'u', u1, false);
  if (p.length && y0 > -Infinity) p = clip(p, 'y', y0, true);
  if (p.length && y1 < Infinity) p = clip(p, 'y', y1, false);
  return p.length >= 3 ? p : [];
}

/** A convex polygon less a box: up to four pieces (left, right, below, above). */
export function cutBox(poly: FaceVertex[], u0: number, u1: number, y0: number, y1: number): FaceVertex[][] {
  return [clipBox(poly, -Infinity, u0, -Infinity, Infinity), clipBox(poly, u1, Infinity, -Infinity, Infinity), clipBox(poly, u0, u1, -Infinity, y0), clipBox(poly, u0, u1, y1, Infinity)].filter((p) => p.length >= 3);
}

/** The part of a convex polygon left of the line a → b (in u, y), or right of it. */
function clipLine(poly: FaceVertex[], a: P2, b: P2, left: boolean): FaceVertex[] {
  const side = (q: FaceVertex) => ((b[0] - a[0]) * (q.y - a[1]) - (b[1] - a[1]) * (q.u - a[0])) * (left ? 1 : -1);
  const out: FaceVertex[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!, q = poly[(i + 1) % poly.length]!;
    const sp = side(p), sq = side(q);
    if (sp >= 0) out.push(p);
    if (sp >= 0 !== sq >= 0) {
      const t = sp / (sp - sq);
      out.push({ u: p.u + (q.u - p.u) * t, y: p.y + (q.y - p.y) * t, p: [p.p[0] + (q.p[0] - p.p[0]) * t, p.p[1] + (q.p[1] - p.p[1]) * t, p.p[2] + (q.p[2] - p.p[2]) * t] });
    }
  }
  return out;
}

/**
 * A convex polygon less a convex region (u, y): the pieces outside each edge of the region, each
 * also inside the edges before it, so they do not overlap. The polygon's own edges and corners are
 * kept; new corners lie on the region's edges.
 */
export function minusConvex(poly: FaceVertex[], region: P2[]): FaceVertex[][] {
  let r = region;
  let s = 0;
  for (let i = 0; i < r.length; i++) s += r[i]![0] * r[(i + 1) % r.length]![1] - r[(i + 1) % r.length]![0] * r[i]![1];
  if (s < 0) r = [...r].reverse();
  const us = r.map((q) => q[0]), ys = r.map((q) => q[1]);
  if (poly.every((q) => q.u <= Math.min(...us)) || poly.every((q) => q.u >= Math.max(...us)) || poly.every((q) => q.y <= Math.min(...ys)) || poly.every((q) => q.y >= Math.max(...ys))) return [poly];
  const pieces: FaceVertex[][] = [];
  let rest = poly;
  for (let i = 0; i < r.length && rest.length >= 3; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!;
    const outside = clipLine(rest, a, b, false);
    if (outside.length >= 3 && Math.abs(areaOf(outside)) > 1e-8) pieces.push(outside);
    rest = clipLine(rest, a, b, true);
  }
  return pieces;
}

/** The part of a convex polygon inside a convex region (u, y). */
export function andConvex(poly: FaceVertex[], region: P2[]): FaceVertex[] {
  let r = region;
  let s = 0;
  for (let i = 0; i < r.length; i++) s += r[i]![0] * r[(i + 1) % r.length]![1] - r[(i + 1) % r.length]![0] * r[i]![1];
  if (s < 0) r = [...r].reverse();
  let rest = poly;
  for (let i = 0; i < r.length && rest.length >= 3; i++) rest = clipLine(rest, r[i]!, r[(i + 1) % r.length]!, true);
  return rest.length >= 3 && Math.abs(areaOf(rest)) > 1e-8 ? rest : [];
}

/** Share of a convex region (u, y) that a wall's triangles cover (1 = all of it, to the mm²). */
export function coveredShare(w: Wall, tris: ReadonlyArray<readonly [P3, P3, P3]>, region: P2[]): number {
  let r = 0;
  for (let i = 0; i < region.length; i++) r += region[i]![0] * region[(i + 1) % region.length]![1] - region[(i + 1) % region.length]![0] * region[i]![1];
  r = Math.abs(r / 2);
  if (r < 1e-9) return 0;
  let a = 0;
  for (const t of tris) a += Math.abs(areaOf(andConvex(faceOf(w, t), region)));
  return a / r;
}

function areaOf(q: FaceVertex[]): number {
  let s = 0;
  for (let i = 0; i < q.length; i++) s += q[i]!.u * q[(i + 1) % q.length]!.y - q[(i + 1) % q.length]!.u * q[i]!.y;
  return s / 2;
}

/** A measured triangle as a face polygon in the wall's frame. */
export function faceOf(w: Wall, t: readonly [P3, P3, P3]): FaceVertex[] {
  return t.map((p) => ({ u: (p[0] - w.a[0]) * w.dir[0] + (p[2] - w.a[1]) * w.dir[1], y: p[1], p }));
}

/** Emits a convex polygon as a fan, facing the wall's outside. */
export function emit(out: Collector, m: THREE.Material, w: Wall, poly: FaceVertex[]): void {
  const facing: P3 = [w.out[0], 0, w.out[1]];
  for (let i = 1; i + 1 < poly.length; i++) out.tri(m, poly[0]!.p, poly[i]!.p, poly[i + 1]!.p, facing);
}

/**
 * The frame of the measured face under a region of a facade (stage 3): every triangle reaching
 * into the region grown by `margin` (u, y) must lie in one plane, within `tol` at the grown
 * region's corners; otherwise none. The frame is sheared so that w = 0 is that plane exactly at
 * every (u, y) of the wall: a hole cut into the measured triangles at (u, y) and a reveal starting
 * at (u, y, 0) in this frame share their edge. Its z axis is the plane's normal (outwards).
 */
export function planeBasis(w: Wall, tris: ReadonlyArray<readonly [P3, P3, P3]>, region: P2[], margin: [number, number], tol: number): Basis | undefined {
  const us = region.map((p) => p[0]), ys = region.map((p) => p[1]);
  const u0 = Math.min(...us) - margin[0], u1 = Math.max(...us) + margin[0], y0 = Math.min(...ys) - margin[1], y1 = Math.max(...ys) + margin[1];
  const box: P2[] = [[u0, y0], [u1, y0], [u1, y1], [u0, y1]];
  let plane: [number, number, number] | undefined;
  for (const t of tris) {
    if (!andConvex(faceOf(w, t), box).length) continue;
    const q = t.map((p) => [(p[0] - w.a[0]) * w.dir[0] + (p[2] - w.a[1]) * w.dir[1], p[1], (p[0] - w.a[0]) * w.out[0] + (p[2] - w.a[1]) * w.out[1]] as const);
    const pl = planeThrough(q[0]!, q[1]!, q[2]!);
    if (!pl) continue;
    if (!plane) plane = pl;
    else if (box.some(([u, y]) => Math.abs(pl[0] + pl[1] * u + pl[2] * y - (plane![0] + plane![1] * u + plane![2] * y)) > tol)) return undefined;
  }
  if (!plane) return undefined;
  const [A, B, C] = plane;
  const b = w.basis;
  const add = (p: P3, q: P3, k: number): P3 => [p[0] + q[0] * k, p[1] + q[1] * k, p[2] + q[2] * k];
  const n: P3 = add(add(b.z, b.x, -B), b.y, -C);
  const l = Math.hypot(n[0], n[1], n[2]);
  return { o: add(b.o, b.z, A), x: add(b.x, b.z, B), y: add(b.y, b.z, C), z: [n[0] / l, n[1] / l, n[2] / l] };
}

/** The plane w = A + B·u + C·y through three points (u, y, w); none for a sliver. */
function planeThrough(p: readonly number[], q: readonly number[], r: readonly number[]): [number, number, number] | undefined {
  const du1 = q[0]! - p[0]!, dy1 = q[1]! - p[1]!, dw1 = q[2]! - p[2]!;
  const du2 = r[0]! - p[0]!, dy2 = r[1]! - p[1]!, dw2 = r[2]! - p[2]!;
  const det = du1 * dy2 - du2 * dy1;
  if (Math.abs(det) < 1e-6) return undefined;
  const B = (dw1 * dy2 - dw2 * dy1) / det, C = (du1 * dw2 - du2 * dw1) / det;
  return [p[2]! - B * p[0]! - C * p[1]!, B, C];
}
