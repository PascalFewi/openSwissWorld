/**
 * Line helpers for linear roadside things: offsetting and simplifying a mapped polyline, the
 * local frame at a distance along it, and sweeping a cross-section (a rail, a wall body, a
 * concrete barrier) along it.
 *
 * Local frame along a line: +z along the direction of the line, +x to its left, +y up. By
 * convention the traffic side of a road barrier is −x (the right of the direction of travel).
 */
import * as THREE from 'three';
import type { Vec2 } from '../../core/generator.ts';
import { along, lineLength } from '../../core/geometry.ts';

/** Left normal of the segment a → b. */
function leftOf(a: Vec2, b: Vec2): Vec2 {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
  return [dz, -dx];
}

/** Removes repeated points, which have no direction. */
export function cleanLine(points: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-4) out.push(p);
  }
  return out;
}

/**
 * Mitred normals at each vertex, scaled so that a parallel line keeps its distance. Sharp
 * corners are limited to twice the distance.
 */
export function vertexNormals(points: Vec2[]): Vec2[] {
  const n = points.length;
  return points.map((p, i) => {
    const before = i > 0 ? leftOf(points[i - 1]!, p) : null;
    const after = i < n - 1 ? leftOf(p, points[i + 1]!) : null;
    if (!before) return after ?? [0, -1];
    if (!after) return before;
    const mx = before[0] + after[0], mz = before[1] + after[1];
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-6) return after;
    const cos = (mx / ml) * after[0] + (mz / ml) * after[1];
    const k = 1 / Math.max(0.5, cos);
    return [(mx / ml) * k, (mz / ml) * k];
  });
}

/** A line parallel to the given one, `offset` metres to its left (negative: right). */
export function offsetLine(points: Vec2[], offset: number): Vec2[] {
  if (!offset) return points;
  const normals = vertexNormals(points);
  return points.map((p, i) => [p[0] + normals[i]![0] * offset, p[1] + normals[i]![1] * offset]);
}

/** Douglas–Peucker simplification: keeps points that deviate more than `tolerance` metres. */
export function simplifyLine(points: Vec2[], tolerance: number): Vec2[] {
  if (points.length <= 2 || tolerance <= 0) return points;
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, az] = points[a]!, [bx, bz] = points[b]!;
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    let worst = -1, index = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, pz] = points[i]!;
      const d = Math.abs((px - ax) * dz - (pz - az) * dx) / len;
      if (d > worst) {
        worst = d;
        index = i;
      }
    }
    if (worst > tolerance && index > 0) {
      keep[index] = true;
      stack.push([a, index], [index, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** How much a line may be simplified at each level of detail, in metres. */
export const SIMPLIFY_M = [0, 0.05, 0.3, 1.2] as const;

/** The local frame at distance `s` along a line: origin on the line, axes as described above. */
export function frameAt(points: Vec2[], s: number, lateral = 0, height = 0): THREE.Matrix4 {
  const { p, dir, left } = along(points, s);
  return new THREE.Matrix4().set(
    left[0], 0, dir[0], p[0] + left[0] * lateral,
    0, 1, 0, height,
    left[1], 0, dir[1], p[1] + left[1] * lateral,
    0, 0, 0, 1,
  );
}

/** Distances along a line at a regular spacing, centred so both ends get the same margin. */
export function stations(length: number, spacing: number, margin = 0): number[] {
  if (spacing <= 0 || length <= 0) return [];
  const usable = Math.max(0, length - 2 * margin);
  const count = Math.floor(usable / spacing + 1e-6) + 1;
  const start = margin + (usable - (count - 1) * spacing) / 2;
  return Array.from({ length: count }, (_, i) => start + i * spacing);
}

/**
 * Sweeps a closed cross-section along a line. The section is a list of [x, y] points around the
 * rail axis (x to the left of the line, y up); either winding is accepted. The axis runs at
 * `lateral` metres from the line and `height` metres above the ground. UVs: u along the line,
 * v around the section, in metres. Ends are capped unless `caps` is false.
 */
export function sweep(points: Vec2[], given: Vec2[], lateral: number, height: number, caps = true): THREE.BufferGeometry {
  // Outward faces need a counter-clockwise section (x left, y up).
  const section = sectionArea(given) < 0 ? [...given].reverse() : given;
  const line = cleanLine(points);
  const normals = vertexNormals(line);
  const position: number[] = [];
  const uv: number[] = [];
  const ring = (i: number): THREE.Vector3[] =>
    section.map(([x, y]) => {
      const [px, pz] = line[i]!;
      const [nx, nz] = normals[i]!;
      const o = lateral + x;
      return new THREE.Vector3(px + nx * o, height + y, pz + nz * o);
    });
  // Perimeter distance of each section point, for v.
  const around: number[] = [0];
  for (let k = 1; k <= section.length; k++) {
    const a = section[k - 1]!, b = section[k % section.length]!;
    around.push(around[k - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ua: number[], ub: number[], uc: number[]) => {
    position.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    uv.push(...ua, ...ub, ...uc);
  };
  let s = 0;
  let previous = ring(0);
  for (let i = 1; i < line.length; i++) {
    const current = ring(i);
    const ds = Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]);
    for (let k = 0; k < section.length; k++) {
      const k2 = (k + 1) % section.length;
      const a = previous[k]!, b = previous[k2]!, c = current[k]!, d = current[k2]!;
      const v0 = around[k]!, v1 = around[k + 1]!;
      // Counter-clockwise section (x left, y up): outward faces wind a, b, c.
      tri(a, b, c, [s, v0], [s, v1], [s + ds, v0]);
      tri(b, d, c, [s, v1], [s + ds, v1], [s + ds, v0]);
    }
    s += ds;
    previous = current;
  }
  if (caps && section.length >= 3) {
    const faces = THREE.ShapeUtils.triangulateShape(section.map(([x, y]) => new THREE.Vector2(x, y)), []);
    const start = ring(0), end = ring(line.length - 1);
    for (const face of faces) {
      const [a, b, c] = counterClockwise(section, face);
      // Counter-clockwise in the section faces forwards: the end cap as is, the start reversed.
      tri(end[a]!, end[b]!, end[c]!, section[a]!, section[b]!, section[c]!);
      tri(start[a]!, start[c]!, start[b]!, section[a]!, section[c]!, section[b]!);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Signed area of a section: positive when counter-clockwise (x left, y up). */
function sectionArea(section: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < section.length; i++) {
    const [x1, y1] = section[i]!, [x2, y2] = section[(i + 1) % section.length]!;
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

/** The corners of a triangle of a section, ordered counter-clockwise (x left, y up). */
function counterClockwise(section: Vec2[], face: number[]): [number, number, number] {
  const [a, b, c] = [face[0]!, face[1]!, face[2]!];
  const [ax, ay] = section[a]!, [bx, by] = section[b]!, [cx, cy] = section[c]!;
  const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  return area >= 0 ? [a, b, c] : [a, c, b];
}

/** A rectangle section of width × height, standing on the axis (bottom at y = 0). */
export function rectSection(width: number, height: number): Vec2[] {
  const w = width / 2;
  return [[w, 0], [w, height], [-w, height], [-w, 0]];
}

/** Splits a line at the given distance intervals (gaps), keeping the pieces in between. */
export function splitLine(points: Vec2[], gaps: Array<[number, number]>): Vec2[][] {
  const length = lineLength(points);
  const cuts = gaps.map(([a, b]) => [Math.max(0, Math.min(a, b)), Math.min(length, Math.max(a, b))] as [number, number]).sort((x, y) => x[0] - y[0]);
  const keep: Array<[number, number]> = [];
  let from = 0;
  for (const [a, b] of cuts) {
    if (a > from) keep.push([from, a]);
    from = Math.max(from, b);
  }
  if (from < length) keep.push([from, length]);
  return keep.filter(([a, b]) => b - a > 0.05).map(([a, b]) => subLine(points, a, b));
}

/** The part of a line between two distances along it. */
export function subLine(points: Vec2[], from: number, to: number): Vec2[] {
  const out: Vec2[] = [along(points, from).p];
  let s = 0;
  for (let i = 1; i < points.length; i++) {
    s += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
    if (s > from && s < to) out.push(points[i]!);
  }
  out.push(along(points, to).p);
  return cleanLine(out);
}
