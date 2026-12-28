/**
 * Working along a mapped line: frames (point, direction, left normal) at regular steps that
 * keep every corner of the polyline, and sweeping a cross-section along them (rails, ballast,
 * kerbs, wires).
 *
 * Cross-sections are given as [offset, height] pairs, offset positive to the left of the
 * direction of travel (as `along` in core/geometry.ts).
 */
import * as THREE from 'three';
import type { Anchor, Vec2 } from '../../core/generator.ts';
import { along, defaultAnchor, lineLength } from '../../core/geometry.ts';
import { headingYaw, placement } from './common.ts';

export interface Frame {
  /** Distance along the line. */
  s: number;
  p: Vec2;
  dir: Vec2;
  left: Vec2;
}

/** The polyline of a line or path anchor, or the showroom line when there is none. */
export function linePoints(anchor: Anchor | undefined, fallbackScale = 1): { points: Vec2[]; mapped: boolean; loop: boolean } {
  if (anchor && (anchor.type === 'line' || anchor.type === 'path') && anchor.points.length >= 2) {
    const loop = anchor.type === 'path' && !!anchor.loop;
    return { points: loop ? [...anchor.points, anchor.points[0]!] : anchor.points, mapped: true, loop };
  }
  const fallback = defaultAnchor('line', fallbackScale) as { points: Vec2[] };
  return { points: fallback.points, mapped: false, loop: false };
}

/** Frames every `step` metres plus at every corner, with mitred directions at corners. */
export function frames(points: Vec2[], step: number): Frame[] {
  const out: Frame[] = [];
  let s = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!, b = points[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) continue;
    const dir: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const n = Math.max(1, Math.ceil(len / step));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      let d = dir;
      if (j === 0 && out.length) {
        // Corner: average the incoming and outgoing directions.
        const prev = out[out.length - 1]!.dir;
        const mx = prev[0] + dir[0], mz = prev[1] + dir[1];
        const ml = Math.hypot(mx, mz) || 1;
        d = [mx / ml, mz / ml];
      }
      out.push({ s: s + len * t, p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], dir: d, left: [d[1], -d[0]] });
    }
    s += len;
  }
  const last = points[points.length - 1]!;
  const end = along(points, s);
  out.push({ s, p: last, dir: end.dir, left: end.left });
  return out;
}

/** Positions at regular spacing along a line, starting half a spacing in (sleepers, masts). */
export function stations(points: Vec2[], spacing: number, offsetStart = spacing / 2): Frame[] {
  const total = lineLength(points);
  const out: Frame[] = [];
  for (let s = offsetStart; s <= total - 1e-6; s += spacing) {
    const a = along(points, s);
    out.push({ s, p: a.p, dir: a.dir, left: a.left });
  }
  return out;
}

/** Matrix placing a local object (x along, z across) at a frame, offset sideways and lifted. */
export function frameMatrix(f: Frame, offset = 0, y = 0, extraYaw = 0): THREE.Matrix4 {
  const x = f.p[0] + f.left[0] * offset;
  const z = f.p[1] + f.left[1] * offset;
  return placement(x, y, z, headingYaw(f.dir[0], f.dir[1]) + extraYaw);
}

/**
 * Sweeps an open or closed cross-section along frames. Local offsets are positive to the left;
 * `y` may vary along the line through `lift(s)`.
 */
export function sweep(fr: Frame[], section: Array<[number, number]>, closed = false, lift: (s: number) => number = () => 0): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const m = section.length;
  for (const f of fr) {
    const y0 = lift(f.s);
    for (const [o, y] of section) pos.push(f.p[0] + f.left[0] * o, y0 + y, f.p[1] + f.left[1] * o);
  }
  const edges = closed ? m : m - 1;
  for (let i = 0; i < fr.length - 1; i++) {
    for (let e = 0; e < edges; e++) {
      const a = i * m + e, b = i * m + ((e + 1) % m), c = (i + 1) * m + e, d = (i + 1) * m + ((e + 1) % m);
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A polyline parallel to another, `offset` metres to its left (negative: right). */
export function offsetLine(points: Vec2[], offset: number): Vec2[] {
  if (!offset) return points;
  return points.map((p, i) => {
    const a = points[Math.max(0, i - 1)]!, b = points[Math.min(points.length - 1, i + 1)]!;
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    // Left of the direction of travel: [dz, −dx] (see core/geometry.ts `along`).
    return [p[0] + (dz / l) * offset, p[1] + (-dx / l) * offset];
  });
}

/** A rectangle cross-section centred on an offset: width across, from y0 to y1. */
export function rect(offset: number, width: number, y0: number, y1: number): Array<[number, number]> {
  return [
    [offset - width / 2, y0],
    [offset - width / 2, y1],
    [offset + width / 2, y1],
    [offset + width / 2, y0],
  ];
}
