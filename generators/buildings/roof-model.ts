/**
 * Roofs as height fields over the footprint.
 *
 * A roof is a set of regions, each a convex area (half-planes) with one plane
 * h = a + s·S + t·T, in a frame where S runs along the ridge and T across it. Most shapes are
 * "the lowest of several planes" (gable: 2, hip: 4, mansard: 8, a hip on a convex polygon: one
 * per edge); strip roofs (sawtooth, twin, barrel spans) repeat that per strip.
 *
 * The same model gives
 * - the roof surface: the footprint (grown by the overhang) clipped to each region and lifted,
 * - the top line of every wall: the roof height along the wall, with a break wherever the wall
 *   crosses a region boundary, so gable walls, hips and half-hips meet the roof exactly,
 * - heights for chimneys, dormers and snow guards.
 *
 * This works for any footprint. On rectangles it gives the textbook shapes. On L-shapes and other
 * concave outlines one roof is spread over the whole outline (oriented by the ridge angle), so a
 * wing gets the slope of the main roof rather than its own ridge: see docs/domains/buildings.md.
 */
import type { P2 } from './mesh.ts';
import { clipAll, isConvex, type HalfPlane } from './polygon.ts';
import type { RoofShape } from './spec.ts';

export interface Plane {
  a: number;
  s: number;
  t: number;
}

export interface Region {
  clip: HalfPlane[];
  plane: Plane;
}

export interface RoofModel {
  shape: RoofShape;
  eave: number;
  ridge: number;
  /** Unit vector along the ridge, and across it, in (x, z). */
  along: P2;
  across: P2;
  /** Footprint bounds in the ridge frame. */
  s0: number;
  s1: number;
  t0: number;
  t1: number;
  regions: Region[];
}

const EPS = 1e-7;

export function toST(m: Pick<RoofModel, 'along' | 'across'>, [x, z]: P2): P2 {
  return [x * m.along[0] + z * m.along[1], x * m.across[0] + z * m.across[1]];
}

export function fromST(m: Pick<RoofModel, 'along' | 'across'>, [s, t]: P2): P2 {
  return [s * m.along[0] + t * m.across[0], s * m.along[1] + t * m.across[1]];
}

const value = (p: Plane, s: number, t: number) => p.a + p.s * s + p.t * t;
const inside = (r: Region, s: number, t: number, eps = EPS) => r.clip.every(([a, b, c]) => a * s + b * t + c >= -eps);

/** Regions where each plane is the lowest, optionally limited to a strip. */
function lowest(planes: Plane[], extra: HalfPlane[] = []): Region[] {
  return planes.map((p, i) => ({
    plane: p,
    clip: [...extra, ...planes.filter((_, j) => j !== i).map((q): HalfPlane => [q.s - p.s, q.t - p.t, q.a - p.a])],
  }));
}

/** Planes rising inwards from each side of the ridge-frame rectangle at slope k (per metre). */
function sidePlanes(base: number, k: number, s0: number, s1: number, t0: number, t1: number): Plane[] {
  return [
    { a: base - k * t0, s: 0, t: k },
    { a: base + k * t1, s: 0, t: -k },
    { a: base - k * s0, s: k, t: 0 },
    { a: base + k * s1, s: -k, t: 0 },
  ];
}

export function roofModel(shape: RoofShape, ring: P2[], eave: number, ridge: number, ridgeAngle: number, spans = 2): RoofModel {
  const along: P2 = [Math.cos(ridgeAngle), Math.sin(ridgeAngle)];
  const across: P2 = [-Math.sin(ridgeAngle), Math.cos(ridgeAngle)];
  const frame = { along, across };
  const st = ring.map((p) => toST(frame, p));
  const s0 = Math.min(...st.map((p) => p[0])), s1 = Math.max(...st.map((p) => p[0]));
  const t0 = Math.min(...st.map((p) => p[1])), t1 = Math.max(...st.map((p) => p[1]));
  const hs = Math.max(0.5, (t1 - t0) / 2), hl = Math.max(0.5, (s1 - s0) / 2);
  const R = Math.max(0, ridge - eave);
  const model: RoofModel = { shape, eave, ridge: eave + R, along, across, s0, s1, t0, t1, regions: [] };
  const flat: Region[] = [{ clip: [], plane: { a: eave, s: 0, t: 0 } }];

  if (R < 0.15 || shape === 'flat' || shape === 'none' || shape === 'tower') {
    model.regions = flat;
    model.ridge = eave;
    return model;
  }
  const cap: Plane = { a: eave + R, s: 0, t: 0 };
  switch (shape) {
    case 'gable':
      model.regions = lowest([
        { a: eave - (R * t0) / hs, s: 0, t: R / hs },
        { a: eave + (R * t1) / hs, s: 0, t: -R / hs },
      ]);
      break;
    case 'shed':
      model.regions = [{ clip: [], plane: { a: eave - (R * t0) / (2 * hs), s: 0, t: R / (2 * hs) } }];
      break;
    case 'hip': {
      if (isConvex(ring) && ring.length > 4) {
        // One plane per edge: a straight-skeleton roof (a cone on a round silo).
        const k = R / Math.min(hs, hl);
        const planes: Plane[] = [cap];
        for (let i = 0; i < st.length; i++) {
          const a = st[i]!, b = st[(i + 1) % st.length]!;
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (l < 1e-6) continue;
          // Inward normal: the opposite of the outward (-dt, ds).
          const n: P2 = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
          planes.push({ a: eave - k * (n[0] * a[0] + n[1] * a[1]), s: k * n[0], t: k * n[1] });
        }
        model.regions = lowest(planes);
      } else {
        const k = R / Math.min(hs, hl);
        model.regions = lowest([...sidePlanes(eave, k, s0, s1, t0, t1), cap]);
      }
      break;
    }
    case 'half-hip': {
      const k = R / hs;
      const f = 0.62;
      model.regions = lowest([
        { a: eave - k * t0, s: 0, t: k },
        { a: eave + k * t1, s: 0, t: -k },
        { a: eave + f * R - k * s0, s: k, t: 0 },
        { a: eave + f * R + k * s1, s: -k, t: 0 },
      ]);
      break;
    }
    case 'mansard': {
      const m = Math.min(hs, hl);
      const inset = Math.max(0.6, 0.22 * m);
      const brk = 0.62 * R;
      const lower = sidePlanes(eave, brk / inset, s0, s1, t0, t1);
      const upper = sidePlanes(eave + brk - ((R - brk) / Math.max(0.5, m - inset)) * inset, (R - brk) / Math.max(0.5, m - inset), s0, s1, t0, t1);
      model.regions = lowest([...lower, ...upper, cap]);
      break;
    }
    case 'sawtooth': {
      const n = Math.max(2, spans);
      const d = (s1 - s0) / n;
      for (let j = 0; j < n; j++) {
        const a = s0 + j * d;
        const extra: HalfPlane[] = [];
        if (j > 0) extra.push([1, 0, -a]);
        if (j < n - 1) extra.push([-1, 0, a + d]);
        model.regions.push({ clip: extra, plane: { a: eave - (R * a) / d, s: R / d, t: 0 } });
      }
      break;
    }
    case 'twin':
    case 'barrel': {
      const n = Math.max(1, spans);
      const d = (t1 - t0) / n;
      for (let j = 0; j < n; j++) {
        const a = t0 + j * d, b = a + d, c = (a + b) / 2, hw = d / 2;
        const extra: HalfPlane[] = [];
        if (j > 0) extra.push([0, 1, -a]);
        if (j < n - 1) extra.push([0, -1, b]);
        let planes: Plane[];
        if (shape === 'twin') {
          planes = [
            { a: eave - (R * a) / hw, s: 0, t: R / hw },
            { a: eave + (R * b) / hw, s: 0, t: -R / hw },
          ];
        } else {
          // Tangents to an elliptical arch: the lowest of them follows the curve.
          planes = [];
          for (let k = -3; k <= 3; k++) {
            const phi = (k / 3) * (Math.PI / 2) * 0.86;
            const slope = -(R / hw) * Math.tan(phi);
            const tt = c + hw * Math.sin(phi);
            const hh = eave + R * Math.cos(phi);
            planes.push({ a: hh - slope * tt, s: 0, t: slope });
          }
        }
        model.regions.push(...lowest(planes, extra));
      }
      break;
    }
    default:
      model.regions = flat;
  }
  return model;
}

/** Roof height at a point (x, z). On a boundary between two regions, the lower one. */
export function heightAt(m: RoofModel, p: P2): number {
  const [s, t] = toST(m, p);
  let best = Infinity;
  for (const r of m.regions) if (inside(r, s, t, 1e-6)) best = Math.min(best, value(r.plane, s, t));
  if (best === Infinity) best = Math.min(...m.regions.map((r) => value(r.plane, s, t)));
  return Math.max(m.eave - 50, best);
}

/**
 * Roof height along a segment a→b: points (fraction 0..1, height). Breaks where the segment
 * crosses a region boundary; a step (two points at the same fraction) where the roof jumps.
 */
export function profile(m: RoofModel, a: P2, b: P2): Array<[number, number]> {
  const pa = toST(m, a), pb = toST(m, b);
  const ts = new Set<number>([0, 1]);
  for (const r of m.regions)
    for (const [ha, hb, hc] of r.clip) {
      const fa = ha * pa[0] + hb * pa[1] + hc, fb = ha * pb[0] + hb * pb[1] + hc;
      if ((fa > 0 && fb < 0) || (fa < 0 && fb > 0)) ts.add(fa / (fa - fb));
    }
  const sorted = [...ts].sort((x, y) => x - y).filter((t, i, list) => i === 0 || t - list[i - 1]! > 1e-6);
  const out: Array<[number, number]> = [];
  const point = (t: number): P2 => [pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t];
  for (let i = 0; i + 1 < sorted.length; i++) {
    const t0 = sorted[i]!, t1 = sorted[i + 1]!;
    const [ms, mt] = point((t0 + t1) / 2);
    let region = m.regions.find((r) => inside(r, ms, mt));
    if (!region) region = m.regions.reduce((best, r) => (value(r.plane, ms, mt) < value(best.plane, ms, mt) ? r : best));
    const h0 = value(region.plane, ...point(t0)), h1 = value(region.plane, ...point(t1));
    const last = out[out.length - 1];
    if (!last || Math.abs(last[0] - t0) > 1e-9 || Math.abs(last[1] - h0) > 1e-4) out.push([t0, h0]);
    out.push([t1, h1]);
  }
  return out;
}

/** The parts of a polygon (in x, z) under each region, as polygons in the ridge frame. */
export function regionPieces(m: RoofModel, ringXZ: P2[]): Array<{ poly: P2[]; plane: Plane }> {
  const st = ringXZ.map((p) => toST(m, p));
  const out: Array<{ poly: P2[]; plane: Plane }> = [];
  for (const r of m.regions) {
    const poly = clipAll(st, r.clip);
    if (poly.length >= 3) out.push({ poly, plane: r.plane });
  }
  return out;
}

export function planeHeight(p: Plane, [s, t]: P2): number {
  return value(p, s, t);
}
