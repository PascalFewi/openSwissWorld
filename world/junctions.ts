/**
 * Junction layout (docs/EXPLORER.md, "Junctions"): turns the road graph of the pipeline
 * (world/pipeline/junctions.py: junction nodes and the edges that meet there) into geometry, once
 * the rules have chosen each edge's road profile.
 *
 * Per junction, the standard approach of osm2world, Streets GL and CityEngine:
 * 1. Arms, sorted counter-clockwise (seen from above) by their direction away from the node.
 * 2. For each pair of neighbouring arms: the left carriageway edge of one meets the right edge of
 *    the next; a kerb fillet (radius by road class, smaller where the angle is acute or the arm
 *    short) rounds the corner. Where the arms run on nearly straight (165°–195°) the corner is a
 *    straight edge; on the back of a bend (> 195°) the edge goes round the node.
 * 3. Each arm is trimmed where its fillet tangent points lie (+ a margin): the road is drawn from
 *    there on, ending flush with the junction.
 * 4. Junctions closer than their trims (dual carriageways, tram junctions) merge into one cluster;
 *    the edges between them are absorbed by the cluster's patch.
 * 5. The patch: the carriageway polygon (mouths + fillets), with heights from the arm ends, and
 *    along each corner the kerb, sidewalk and verge the neighbouring arms share.
 *
 * Then a fallback for overlaps away from shared nodes (parallel roads, a road ending near another,
 * trams in the street): along every road and corner the side elements (shoulder, kerb, sidewalk,
 * verge) are narrowed or left out where they would lie on another carriageway, on a junction
 * patch or on an embedded tram track at the same level (`inputs.sideReach`).
 *
 * Frames: the placement frame (x east, z south). "Counter-clockwise" means seen from above with
 * north up; the left of a direction (dx, dz) is (dz, −dx), as in core/geometry.ts `along()`.
 */
import type { Entry } from '../core/catalogue.ts';
import type { Vec2 } from '../core/generator.ts';
import type { Placement, Unplaced, Vec3 } from './format.ts';
import { type PatchGrid, unionArea } from '../generators/roads/patch.ts';
import { mappedProfile } from '../generators/roads/profile.ts';

/** Road classes by priority, as world/pipeline/junctions.py. */
export const RANK: Record<string, number> = {
  motorway: 9, trunk: 8, motorway_link: 7, trunk_link: 7, primary: 7, primary_link: 6, secondary: 6, secondary_link: 5,
  tertiary: 5, tertiary_link: 4, unclassified: 3, residential: 3, road: 3, living_street: 2, pedestrian: 2, service: 1, track: 0,
};
const PATHS = new Set(['path', 'footway', 'steps', 'bridleway', 'cycleway']);

/** Kerb radius at a corner by road class (m): 4 residential/service, 6 tertiary/secondary, 9 primary/trunk. */
export function cornerRadius(highway: string): number {
  const r = RANK[highway] ?? 3;
  return r >= 7 ? 9 : r >= 5 ? 6 : 4;
}

/** Junctions whose nodes are further apart than this never merge (m). */
const MAX_MERGE_M = 28;
/** Margin beyond the fillet tangent point (m). */
const TRIM_MARGIN_M = 0.3;
const MIN_TRIM_M = 1.0;
/** No arm is cut back further than this (m): very acute forks overlap beyond. */
const MAX_TRIM_M = 20;
/** Height difference across a corner (per metre between the two mouths) above which it is left open. */
const MAX_TWIST = 0.15;
/** An outline covering more than this times the union of its pieces is replaced by the union. */
const MAX_SPREAD = 1.6;
/** Spacing of the patch height grid (m). */
const GRID_M = 1;
/** Only corners sharper than this (degrees between the arms) are left open: a fork, not a T. */
const MAX_TWIST_ANGLE = 45;
/** Samples per fillet quarter circle. */
const ARC_STEPS = 10;
/** Side elements are not drawn where another carriageway lies within this height difference (m). */
const SAME_LEVEL_M = 1.5;

// ---------------------------------------------------------------- vectors (x, z)

const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const mul = (a: Vec2, k: number): Vec2 => [a[0] * k, a[1] * k];
const dot = (a: Vec2, b: Vec2): number => a[0] * b[0] + a[1] * b[1];
/** Cross product in (x, z); negative when b is counter-clockwise (seen from above) of a. */
const cross = (a: Vec2, b: Vec2): number => a[0] * b[1] - a[1] * b[0];
const len = (a: Vec2): number => Math.hypot(a[0], a[1]);
const unit = (a: Vec2): Vec2 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l];
};
const left = (d: Vec2): Vec2 => [d[1], -d[0]];
/** Angle seen from above, north up, counter-clockwise from east. */
const angle = (d: Vec2): number => Math.atan2(-d[1], d[0]);
const fromAngle = (a: number): Vec2 => [Math.cos(a), -Math.sin(a)];
const wrap = (a: number): number => {
  let x = a % (2 * Math.PI);
  if (x < 0) x += 2 * Math.PI;
  return x;
};
const r2 = (v: number): number => Math.round(v * 100) / 100;

/** Polyline helpers. */
function lengths(pts: Vec2[]): number[] {
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1]! + len(sub(pts[i]!, pts[i - 1]!)));
  return s;
}

function at(pts: Vec2[], s: number[], d: number): { p: Vec2; dir: Vec2; i: number } {
  const total = s[s.length - 1]!;
  const x = Math.max(0, Math.min(total, d));
  let i = 1;
  while (i < pts.length - 1 && s[i]! < x) i++;
  const a = pts[i - 1]!, b = pts[i]!;
  const seg = s[i]! - s[i - 1]! || 1e-9;
  const t = (x - s[i - 1]!) / seg;
  return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], dir: unit(sub(b, a)), i };
}

function valueAt(s: number[], v: number[], d: number): number {
  const total = s[s.length - 1]!;
  const x = Math.max(0, Math.min(total, d));
  let i = 1;
  while (i < s.length - 1 && s[i]! < x) i++;
  const seg = s[i]! - s[i - 1]! || 1e-9;
  return v[i - 1]! + ((v[i]! - v[i - 1]!) * (x - s[i - 1]!)) / seg;
}

/** The part of a polyline (with values) between distances a and b from its start. */
export function cutLine(pts: Vec2[], vals: number[], a: number, b: number): { pts: Vec2[]; vals: number[] } {
  const s = lengths(pts);
  const outP: Vec2[] = [], outV: number[] = [];
  const pa = at(pts, s, a), pb = at(pts, s, b);
  outP.push(pa.p);
  outV.push(valueAt(s, vals, a));
  for (let i = 0; i < pts.length; i++) if (s[i]! > a + 1e-6 && s[i]! < b - 1e-6) {
    outP.push(pts[i]!);
    outV.push(vals[i]!);
  }
  outP.push(pb.p);
  outV.push(valueAt(s, vals, b));
  return { pts: outP, vals: outV };
}

// ---------------------------------------------------------------- road cross-sections

/** What lies beside a carriageway on one side, from the profile (widths in m). */
export interface SideSpec {
  shoulderM: number;
  shoulderSurface?: string;
  kerb?: string;
  /** Width of the kerb component without its sidewalk strip. */
  kerbM: number;
  sidewalkM: number;
  extrasM: number;
  vergeM: number;
  vergeSurface?: string;
  ditchM: number;
}

export function reachOf(s: SideSpec): number {
  return s.shoulderM + s.kerbM + s.sidewalkM + s.extrasM + s.vergeM + s.ditchM;
}

type Lookup = (id: string) => Entry | undefined;

interface Strip { name?: string; widthM: number }

function stripsWidth(e: Entry | undefined, overrides: Record<string, number>): number {
  return ((e?.strips as Strip[] | undefined) ?? []).reduce((w, s) => w + (overrides[s.name ?? ''] ?? s.widthM), 0);
}

const onSide = (sides: unknown, side: number): boolean => (sides === 'left' ? side > 0 : sides === 'right' ? side < 0 : true);

/** Side elements of a road profile on `side` (1 left, −1 right of the direction of the line). */
export function sideSpec(profile: Entry, lookup: Lookup, side: number): SideSpec {
  const p = profile as Record<string, any>;
  const sidewalk = p.sidewalk && onSide(p.sidewalk.sides, side) ? Number(p.sidewalk.widthM) || 0 : 0;
  let kerb: string | undefined, kerbM = 0, sidewalkM = 0;
  if (p.kerb && onSide(p.kerb.sides ?? p.kerb.side, side) && lookup(p.kerb.component)) {
    const e = lookup(p.kerb.component);
    kerb = p.kerb.component;
    kerbM = stripsWidth(e, { sidewalk: 0 });
    sidewalkM = stripsWidth(e, { sidewalk }) - kerbM;
  }
  let extrasM = 0;
  for (const x of (p.extras ?? []) as Array<{ component: string; side?: string; sides?: string }>) {
    if (onSide(x.sides ?? x.side, side)) extrasM += stripsWidth(lookup(x.component), {});
  }
  const ditchM = p.ditch && onSide(p.ditch.sides ?? p.ditch.side, side) ? stripsWidth(lookup(p.ditch.component), {}) : 0;
  return {
    shoulderM: Number(p.shoulder?.widthM) || 0,
    ...(p.shoulder?.surface ? { shoulderSurface: p.shoulder.surface } : {}),
    ...(kerb ? { kerb } : {}),
    kerbM,
    sidewalkM,
    extrasM,
    vergeM: Number(p.verge?.widthM) || 0,
    ...(p.verge?.surface ? { vergeSurface: p.verge.surface } : {}),
    ditchM,
  };
}

/** The side elements a corner shares between its two arms: sidewalk and verge only where both have them. */
export function cornerSpec(a: SideSpec, b: SideSpec): SideSpec {
  const kerbFrom = a.kerb ? a : b.kerb ? b : undefined;
  const both = !!(a.kerb && b.kerb);
  return {
    shoulderM: a.shoulderM > 0 && b.shoulderM > 0 ? Math.min(a.shoulderM, b.shoulderM) : 0,
    ...(a.shoulderSurface ? { shoulderSurface: a.shoulderSurface } : {}),
    ...(kerbFrom ? { kerb: kerbFrom.kerb! } : {}),
    kerbM: kerbFrom?.kerbM ?? 0,
    sidewalkM: both ? Math.min(a.sidewalkM, b.sidewalkM) : 0,
    extrasM: 0,
    vergeM: a.vergeM > 0 && b.vergeM > 0 ? Math.min(a.vergeM, b.vergeM) : 0,
    ...(a.vergeSurface ? { vergeSurface: a.vergeSurface } : {}),
    ditchM: 0,
  };
}

// ---------------------------------------------------------------- one junction

/** An arm as the layout sees it: an edge leaving a node. */
export interface ArmInput {
  /** Road placement fid and which end of it lies at the node. */
  fid: string;
  end: 'start' | 'end';
  /** Centre line from the node outwards (placement frame) and its absolute heights. */
  line: Vec2[];
  heights: number[];
  half: number;
  highway: string;
  /** Side elements on the arm's left and right, looking away from the node. */
  left: SideSpec;
  right: SideSpec;
  /** Longest allowed trim (half the edge when another junction is at its other end). */
  maxTrim: number;
  oneway?: 'out' | 'in';
}

export interface CornerOut {
  /** From the left mouth corner of arm i to the right mouth corner of arm i+1, with heights. */
  path: Vec3[];
  spec: SideSpec;
  kind: 'fillet' | 'sharp' | 'straight' | 'round';
  radius?: number;
  /** Allowed side reach along the path: [s0, s1, metres beyond the edge]; absent = full. */
  reach?: Array<[number, number, number]>;
}

export interface ArmOut {
  fid: string;
  end: 'start' | 'end';
  trim: number;
  /** Mouth centre (with height) and outward direction at the mouth. */
  mouth: Vec3;
  dir: Vec2;
  half: number;
  highway: string;
  giveWay?: 'half' | 'full';
}

export interface Layout {
  arms: ArmOut[];
  corners: CornerOut[];
  /** Patch boundary, counter-clockwise seen from above, with heights. */
  ring: Vec3[];
  /** The ring is star-shaped around `centre`: a fan from there triangulates it. */
  fan: boolean;
  centre: Vec3;
  /** Patch surface heights (relative, like the ring). */
  grid: PatchGrid;
  /** The patch is the union of `pieces` (the outline crossed itself or spread too far); `ring` is their hull. */
  union?: boolean;
  pieces?: Vec2[][];
}

/** What a merged cluster adds: the absorbed edges between its nodes, and the nodes. */
export interface LayoutExtra {
  inner?: Array<{ line: Vec2[]; heights: number[]; half: number }>;
  nodes?: Vec2[];
}

function armDir(a: ArmInput): Vec2 {
  const s = lengths(a.line);
  const far = Math.min(6, s[s.length - 1]! / 2);
  return unit(sub(at(a.line, s, far).p, a.line[0]!));
}

interface Corner {
  needA: number;
  needB: number;
  path: Vec2[];
  kind: CornerOut['kind'];
  radius?: number;
}

/** The corner between arm A's left edge and arm B's right edge (B is next counter-clockwise). */
function corner(A: ArmInput, B: ArmInput, dA: Vec2, dB: Vec2, gap: number, sameNode: boolean): Corner {
  const nA = A.line[0]!, nB = B.line[0]!;
  const a0 = add(nA, mul(left(dA), A.half));
  const b0 = sub(nB, mul(left(dB), B.half));
  const deg = (gap * 180) / Math.PI;
  if (deg > 195) {
    // The back of a bend: round the node (or straight across between two nodes).
    const path: Vec2[] = [a0];
    if (sameNode) {
      const t0 = angle(left(dA)), t1 = angle(mul(left(dB), -1));
      const span = wrap(t1 - t0);
      const n = Math.max(2, Math.ceil((span / (Math.PI / 2)) * ARC_STEPS));
      for (let k = 1; k < n; k++) {
        const f = k / n;
        path.push(add(nA, mul(fromAngle(t0 + span * f), A.half + (B.half - A.half) * f)));
      }
    }
    path.push(b0);
    return { needA: 0, needB: 0, path, kind: 'round' };
  }
  const psi = Math.acos(Math.max(-1, Math.min(1, dot(dA, dB))));
  const denom = cross(dA, dB);
  if (deg >= 165 || psi < (12 * Math.PI) / 180 || Math.abs(denom) < 1e-6) return { needA: 0, needB: 0, path: [], kind: 'straight' };
  const w = sub(b0, a0);
  const t = cross(w, dB) / denom, s = cross(w, dA) / denom;
  const X = add(a0, mul(dA, t));
  const k = 1 / Math.tan(psi / 2);
  const reach = Math.min(reachOf(A.left), reachOf(B.right));
  const r0 = Math.max((cornerRadius(A.highway) + cornerRadius(B.highway)) / 2, Math.min(reach + 0.3, 7));
  const rMin = Math.max(0, (0.3 - t) / k, (0.3 - s) / k);
  const rMax = Math.min((A.maxTrim - TRIM_MARGIN_M - t) / k, (B.maxTrim - TRIM_MARGIN_M - s) / k);
  if (rMax >= rMin && rMax >= 0.5) {
    const r = Math.max(rMin, Math.min(r0, rMax));
    const tl = r * k;
    const TA = add(X, mul(dA, tl)), TB = add(X, mul(dB, tl));
    const u = unit(add(dA, dB));
    const C = add(X, mul(u, r / Math.sin(psi / 2)));
    const g0 = angle(sub(TA, C)), g1 = angle(sub(TB, C));
    let span = g1 - g0;
    while (span > Math.PI) span -= 2 * Math.PI;
    while (span <= -Math.PI) span += 2 * Math.PI;
    const n = Math.max(2, Math.ceil((Math.abs(span) / (Math.PI / 2)) * ARC_STEPS));
    const path: Vec2[] = [];
    for (let i = 0; i <= n; i++) path.push(add(C, mul(fromAngle(g0 + (span * i) / n), r)));
    return { needA: t + tl, needB: s + tl, path, kind: 'fillet', radius: r };
  }
  if (t >= 0.3 && s >= 0.3 && t <= A.maxTrim && s <= B.maxTrim) return { needA: t, needB: s, path: [X], kind: 'sharp' };
  return { needA: 0, needB: 0, path: [], kind: 'straight' };
}

function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const d1 = cross(sub(b, a), sub(c, a)), d2 = cross(sub(b, a), sub(d, a));
  const d3 = cross(sub(d, c), sub(a, c)), d4 = cross(sub(d, c), sub(b, c));
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}

export function isSimple(ring: Vec2[]): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!, b = ring[(i + 1) % n]!;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsCross(a, b, ring[j]!, ring[(j + 1) % n]!)) return false;
    }
  }
  return true;
}

/** Signed area, positive when counter-clockwise seen from above (north up). */
export function ringArea(ring: Vec2[]): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) s -= cross(ring[i]!, ring[(i + 1) % ring.length]!);
  return s / 2;
}

function hull(points: Vec2[]): Vec2[] {
  // Monotone chain in (x, −z) so the result is counter-clockwise seen from above.
  const p = points.map(([x, z]) => [x, -z] as Vec2).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const c = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Vec2[] = [], upper: Vec2[] = [];
  for (const q of p) {
    while (lower.length >= 2 && c(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop();
    lower.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]!;
    while (upper.length >= 2 && c(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1)).map(([x, y]) => [x, -y] as Vec2);
}

/** Trims each arm needs for its corners (before clamping), for merge decisions. */
export function trimsNeeded(arms: ArmInput[], centre: Vec2): number[] {
  return layoutCore(arms, centre).trims;
}

function layoutCore(arms: ArmInput[], centre: Vec2, loose: Set<number> = new Set()) {
  const dirs = arms.map(armDir);
  // Sorted counter-clockwise by the direction of a point a little way out along each arm.
  const order = arms.map((a, i) => i).sort((i, j) => {
    const pi = add(arms[i]!.line[0]!, mul(dirs[i]!, 5)), pj = add(arms[j]!.line[0]!, mul(dirs[j]!, 5));
    return angle(sub(pi, centre)) - angle(sub(pj, centre));
  });
  const n = order.length;
  const corners: Corner[] = [];
  const need = arms.map(() => MIN_TRIM_M);
  for (let k = 0; k < n; k++) {
    const i = order[k]!, j = order[(k + 1) % n]!;
    const A = arms[i]!, B = arms[j]!;
    const same = len(sub(A.line[0]!, B.line[0]!)) < 0.05;
    const gA = angle(sub(add(A.line[0]!, mul(dirs[i]!, 5)), centre)), gB = angle(sub(add(B.line[0]!, mul(dirs[j]!, 5)), centre));
    const gap = n === 1 ? 2 * Math.PI : same ? wrap(angle(dirs[j]!) - angle(dirs[i]!)) || 2 * Math.PI : wrap(gB - gA) || 2 * Math.PI;
    // A loose corner (two arms that part at different heights) is left open: the arms overlap there.
    const c: Corner = loose.has(k) ? { needA: 0, needB: 0, path: [], kind: 'straight' } : corner(A, B, dirs[i]!, dirs[j]!, gap, same);
    corners.push(c);
    need[i] = Math.max(need[i]!, c.needA + TRIM_MARGIN_M);
    need[j] = Math.max(need[j]!, c.needB + TRIM_MARGIN_M);
  }
  return { order, corners, trims: need, dirs };
}

/**
 * Layout of one junction (or merged cluster) from its arms. `centre` is the node (or the mean of
 * the cluster's nodes), `centreH` its height; heights in the result are relative to `centreH`.
 */
export function layoutJunction(arms: ArmInput[], centre: Vec2, centreH: number, extra?: LayoutExtra): Layout {
  const loose = new Set<number>();
  const place = () => {
    const core = layoutCore(arms, centre, loose);
    const trim = arms.map((a, i) => Math.min(core.trims[i]!, Math.max(0.2, a.maxTrim)));
    // Mouth of each arm on its real (possibly curved) centre line.
    const mouths = arms.map((a, i) => {
      const s = lengths(a.line);
      const m = at(a.line, s, trim[i]!);
      const h = valueAt(s, a.heights, trim[i]!) - centreH;
      return { p: m.p, dir: m.dir, h, L: add(m.p, mul(left(m.dir), a.half)), R: sub(m.p, mul(left(m.dir), a.half)) };
    });
    return { ...core, trim, mouths };
  };
  let placed = place();
  // Two arms that part at different heights (a fork on a slope, one branch climbing, the other
  // dropping) would twist the patch between them: leave that corner open and the trims short.
  for (let k = 0; k < placed.order.length; k++) {
    const c = placed.corners[k]!;
    if (c.kind !== 'fillet' && c.kind !== 'sharp') continue;
    const i = placed.order[k]!, j = placed.order[(k + 1) % placed.order.length]!;
    if (dot(placed.dirs[i]!, placed.dirs[j]!) < Math.cos((MAX_TWIST_ANGLE * Math.PI) / 180)) continue;
    const mi = placed.mouths[i]!, mj = placed.mouths[j]!;
    if (Math.abs(mi.h - mj.h) > MAX_TWIST * len(sub(mi.L, mj.R)) + 0.3) loose.add(k);
  }
  if (loose.size) placed = place();
  const { order, corners, trim, mouths } = placed;
  const n = order.length;
  // Heights of the patch: each arm (up to a little past its mouth) and each absorbed edge gives the
  // height of its surface where a point lies alongside it; the nearest weighs most, so at a mouth
  // the patch takes that arm's height and between arms it blends.
  const sources = [
    ...arms.map((a, i) => {
      const cut = cutLine(a.line, a.heights, 0, Math.min(lengths(a.line).at(-1)!, trim[i]! + 10));
      return { line: cut.pts, heights: cut.vals, half: a.half };
    }),
    ...(extra?.inner ?? []),
  ];
  const heightAt = (p: Vec2): number => {
    let sw = 0, sh = 0;
    for (const src of sources) {
      const { dist, h } = nearestOn(src.line, src.heights, p);
      const off = Math.max(0, dist - src.half);
      const w = 1 / (off + 0.1) ** 2;
      sw += w;
      sh += w * h;
    }
    return sw > 0 ? sh / sw - centreH : 0;
  };
  const ring2: Vec2[] = [];
  const outCorners: CornerOut[] = [];
  const cornerPieces: Vec2[][] = [];
  for (let k = 0; k < n; k++) {
    const i = order[k]!, j = order[(k + 1) % n]!;
    const mi = mouths[i]!, mj = mouths[j]!;
    ring2.push(mi.R, mi.L);
    const c = corners[k]!;
    if (loose.has(k)) {
      // Back to the node between the two arms (they overlap beyond it).
      ring2.push(centre);
      continue;
    }
    // Corner path from the left mouth corner of i to the right mouth corner of j.
    // Points of the corner beyond either mouth (the arm curves away from its straight model) are dropped.
    const before = (p: Vec2, m: { p: Vec2; dir: Vec2 }) => dot(sub(p, m.p), m.dir) < -0.02;
    const path2: Vec2[] = [mi.L, ...c.path.filter((p) => before(p, mi) && before(p, mj)), mj.R];
    for (let q = 1; q < path2.length - 1; q++) ring2.push(path2[q]!);
    const nA = arms[i]!.line[0]!, nB = arms[j]!.line[0]!;
    const sameNode = len(sub(nA, nB)) < 0.05;
    if (c.kind === 'fillet' || c.kind === 'sharp' || sameNode) {
      cornerPieces.push(sameNode ? [nA, ...path2] : [nA, ...path2, nB]);
    }
    outCorners.push({
      path: path2.map((p) => [r2(p[0]), r2(heightAt(p)), r2(p[1])] as Vec3),
      spec: cornerSpec(arms[i]!.left, arms[j]!.right),
      kind: c.kind,
      ...(c.radius ? { radius: r2(c.radius) } : {}),
    });
  }
  // The patch as a union of pieces: each arm's carriageway up to its mouth, the absorbed edges,
  // a disc at every node and the corners. Used for merged clusters (their corners only see the
  // outer arms, not the edges between the nodes), where the outline crosses itself and where it
  // would cover much more than the carriageways.
  const strip = (line: Vec2[], half: number): Vec2[] | null => {
    if (line.length < 2 || lengths(line).at(-1)! < 0.05) return null;
    const dirs = line.map((_, q) => unit(sub(line[Math.min(q + 1, line.length - 1)]!, line[Math.max(q - 1, 0)]!)));
    return [...line.map((p, q) => add(p, mul(left(dirs[q]!), half))), ...line.map((p, q) => sub(p, mul(left(dirs[q]!), half))).reverse()];
  };
  const pieces: Vec2[][] = [];
  arms.forEach((a, i) => {
    const s = strip(cutLine(a.line, a.heights, 0, trim[i]!).pts, a.half);
    if (s) pieces.push(s);
  });
  for (const r of extra?.inner ?? []) {
    const s = strip(r.line, r.half);
    if (s) pieces.push(s);
  }
  const nodes = extra?.nodes?.length ? extra.nodes : [centre];
  for (const node of nodes) {
    // As wide as the widest road there, but not past the mouth of an arm (it would lie on that road).
    const here = arms.map((a, i) => ({ a, i })).filter(({ a }) => len(sub(a.line[0]!, node)) < 0.05);
    const inner = (extra?.inner ?? []).filter((r) => len(sub(r.line[0]!, node)) < 0.05 || len(sub(r.line.at(-1)!, node)) < 0.05);
    const widest = Math.max(...here.map(({ a }) => a.half), ...inner.map((r) => r.half), here.length || inner.length ? 0 : Math.max(...arms.map((a) => a.half)));
    const rad = Math.min(widest, ...here.map(({ i }) => trim[i]!));
    pieces.push(Array.from({ length: 16 }, (_, q) => add(node, mul(fromAngle((q / 16) * 2 * Math.PI), rad))));
  }
  pieces.push(...cornerPieces);
  let ring = ring2, union = false;
  if (n < 2 || (extra?.inner?.length ?? 0) > 0 || !isSimple(ring2) || ringArea(ring2) <= 0 || Math.abs(ringArea(ring2)) > MAX_SPREAD * unionArea(pieces)) {
    union = true;
    // The outline (for the anchor and the plan) is the hull of the pieces.
    ring = hull(pieces.flat());
  }
  // Star-shaped around the centre: every edge has the centre on its left (counter-clockwise).
  let fan = true;
  for (let q = 0; q < ring.length; q++) {
    const a = ring[q]!, b = ring[(q + 1) % ring.length]!;
    if (cross(sub(b, a), sub(centre, a)) > 1e-6) {
      fan = false;
      break;
    }
  }
  // Height grid over the patch.
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  const gx0 = Math.floor(Math.min(...xs) - 1), gz0 = Math.floor(Math.min(...zs) - 1);
  const nx = Math.ceil((Math.max(...xs) + 1 - gx0) / GRID_M) + 1, nz = Math.ceil((Math.max(...zs) + 1 - gz0) / GRID_M) + 1;
  const gh: number[] = [];
  for (let k = 0; k < nz; k++) for (let q = 0; q < nx; q++) gh.push(r2(heightAt([gx0 + q * GRID_M, gz0 + k * GRID_M])));
  const top = Math.max(...arms.map((a) => RANK[a.highway] ?? 3));
  const outArms: ArmOut[] = arms.map((a, i) => {
    const m = mouths[i]!;
    const rank = RANK[a.highway] ?? 3;
    // Give way on the lower arms of a junction with a road of tertiary class or above.
    const yields = top >= 5 && rank < top && rank >= 2 && a.oneway !== 'out';
    return {
      fid: a.fid,
      end: a.end,
      trim: r2(trim[i]!),
      mouth: [r2(m.p[0]), r2(m.h), r2(m.p[1])],
      dir: [Math.round(m.dir[0] * 1e4) / 1e4, Math.round(m.dir[1] * 1e4) / 1e4],
      half: a.half,
      highway: a.highway,
      ...(yields ? { giveWay: a.oneway === 'in' ? 'full' : 'half' } : {}),
    } as ArmOut;
  });
  return {
    arms: outArms,
    // With the union, corners are kept where two arms meet in a fillet (side clipping drops the
    // parts that would lie on another piece).
    corners: union ? outCorners.filter((c) => c.kind === 'fillet' || c.kind === 'sharp' || c.kind === 'round') : outCorners,
    ring: ring.map((p) => [r2(p[0]), r2(heightAt(p)), r2(p[1])] as Vec3),
    fan,
    centre: [r2(centre[0]), 0, r2(centre[1])],
    grid: { x0: gx0, z0: gz0, step: GRID_M, nx, nz, h: gh },
    ...(union ? { union: true, pieces: pieces.map((p) => p.map(([x, z]) => [r2(x), r2(z)] as Vec2)) } : {}),
  };
}

/** Nearest point of a polyline: distance and interpolated value there. */
function nearestOn(line: Vec2[], vals: number[], p: Vec2): { dist: number; h: number } {
  let best = Infinity, h = vals[0] ?? 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!;
    const d = sub(b, a);
    const l2 = dot(d, d);
    const t = l2 > 1e-12 ? Math.max(0, Math.min(1, dot(sub(p, a), d) / l2)) : 0;
    const q = add(a, mul(d, t));
    const dist = len(sub(p, q));
    if (dist < best) {
      best = dist;
      h = vals[i - 1]! + (vals[i]! - vals[i - 1]!) * t;
    }
  }
  if (line.length === 1) best = len(sub(p, line[0]!));
  return { dist: best, h };
}

// ---------------------------------------------------------------- the whole area

interface RoadInfo {
  index: number;
  p: Placement;
  /** Centre line in the area frame, with absolute heights. */
  line: Vec2[];
  heights: number[];
  half: number;
  highway: string;
  profile: Entry;
  /** Junction fid at each end. */
  ends: { start?: string; end?: string };
}

function roadInfo(p: Placement, index: number, lookup: Lookup): RoadInfo | null {
  if (p.anchor?.type !== 'line' || !p.heights) return null;
  const profile = lookup(p.id);
  if (!profile || profile.kind !== 'road-profile') return null;
  const [ax, ay, az] = p.at;
  const osm = (p.inputs.osm ?? {}) as Record<string, unknown>;
  return {
    index,
    p,
    line: p.anchor.points.map(([x, z]) => [x + ax, z + az] as Vec2),
    heights: p.heights.map((h) => h + ay),
    half: (Number(mappedProfile(profile, p.inputs).entry.widthM) || 4) / 2,
    highway: String(osm.highway ?? ''),
    profile,
    ends: {},
  };
}

function armOf(road: RoadInfo, end: 'start' | 'end', lookup: Lookup, maxTrim: number): ArmInput {
  const fwd = end === 'start';
  const line = fwd ? road.line : [...road.line].reverse();
  const heights = fwd ? road.heights : [...road.heights].reverse();
  const osm = (road.p.inputs.osm ?? {}) as Record<string, unknown>;
  const ow = String(osm.oneway ?? '');
  const forward = ow === 'yes' || ow === 'true' || ow === '1' || osm.junction === 'roundabout';
  const backward = ow === '-1';
  const oneway = forward ? (fwd ? 'out' : 'in') : backward ? (fwd ? 'in' : 'out') : undefined;
  // A width that follows the facades (`widthsM`, one per point) meets the junction at its end's width.
  const ws = road.p.inputs?.widthsM;
  const endW = Array.isArray(ws) && ws.length === road.line.length ? Number(ws[fwd ? 0 : ws.length - 1]) : NaN;
  return {
    fid: road.p.fid,
    end,
    line,
    heights,
    half: Number.isFinite(endW) && endW > 0 ? Math.min(road.half, endW / 2) : road.half,
    highway: road.highway,
    left: sideSpec(road.profile, lookup, fwd ? 1 : -1),
    right: sideSpec(road.profile, lookup, fwd ? -1 : 1),
    maxTrim,
    ...(oneway ? { oneway } : {}),
  };
}

export interface LayoutStats {
  junctions: number;
  clusters: number;
  absorbed: number;
  union: number;
  clippedRoads: number;
  clippedCorners: number;
}

class UnionFind {
  parent = new Map<string, string>();
  find(a: string): string {
    let p = this.parent.get(a) ?? a;
    if (p !== a) {
      p = this.find(p);
      this.parent.set(a, p);
    }
    return p;
  }
  union(a: string, b: string): void {
    const x = this.find(a), y = this.find(b);
    if (x !== y) this.parent.set(y, x);
  }
}

/**
 * Lays out every junction placement of an area, trims the road placements that meet there,
 * removes the edges a merged cluster absorbs, and clips side elements that would lie on another
 * carriageway. Changes `placements` in place; returns the absorbed edges as unplaced entries.
 */
export function layoutJunctions(placements: Placement[], lookup: Lookup): { unplaced: Unplaced[]; stats: LayoutStats } {
  const stats: LayoutStats = { junctions: 0, clusters: 0, absorbed: 0, union: 0, clippedRoads: 0, clippedCorners: 0 };
  const roads = new Map<string, RoadInfo>();
  placements.forEach((p, i) => {
    if (p.domain !== 'roads') return;
    const r = roadInfo(p, i, lookup);
    if (r) roads.set(p.fid, r);
  });
  const junctions = placements.filter((p) => p.domain === 'junctions');
  type JArm = { fid: string; end: 'start' | 'end' };
  const armsOf = new Map<string, JArm[]>();
  for (const j of junctions) {
    const arms = ((j.inputs.arms ?? []) as JArm[]).filter((a) => roads.has(a.fid));
    armsOf.set(j.fid, arms);
    for (const a of arms) roads.get(a.fid)!.ends[a.end] = j.fid;
  }
  const byFid = new Map(junctions.map((j) => [j.fid, j]));
  const nodeOf = (fid: string): Vec2 => [byFid.get(fid)!.at[0], byFid.get(fid)!.at[2]];
  const uf = new UnionFind();

  /**
   * Arms of a cluster. Without `need` each arm may take its whole edge (to find out what it
   * needs); with it, an edge between two junctions is shared: each end gets what it needs when
   * both fit, else a share in proportion.
   */
  const stubs = new Set<number>();
  const clusterArms = (members: string[], need?: Map<string, number>): ArmInput[] => {
    const set = new Set(members);
    const out: ArmInput[] = [];
    for (const m of members) for (const a of armsOf.get(m) ?? []) {
      const road = roads.get(a.fid)!;
      const other = a.end === 'start' ? road.ends.end : road.ends.start;
      if (other && other !== m && set.has(other)) continue; // internal edge (a loop back to the same node is two arms)
      const L = lengths(road.line).at(-1)!;
      let maxTrim = 60; // what the corners need, whatever the edge allows
      if (need) {
        const mine = need.get(`${a.fid}|${a.end}`) ?? MIN_TRIM_M;
        const theirs = other ? (need.get(`${a.fid}|${a.end === 'start' ? 'end' : 'start'}`) ?? MIN_TRIM_M) : 0;
        const room = L - (other ? 0.3 : 0.5);
        // A stub with a free end, shorter than the junction needs: the patch takes it.
        if (!other && L < mine + 0.5 && L < 8) {
          stubs.add(road.index);
          continue;
        }
        maxTrim = Math.min(MAX_TRIM_M, !other ? room : mine + theirs <= room ? room - theirs : (room * mine) / (mine + theirs));
      }
      out.push(armOf(road, a.end, lookup, Math.max(0.2, maxTrim)));
    }
    return out;
  };
  const centreOf = (members: string[]): Vec2 => {
    const ps = members.map(nodeOf);
    return [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
  };
  const groups = (): Map<string, string[]> => {
    const g = new Map<string, string[]>();
    for (const j of junctions) {
      const r = uf.find(j.fid);
      const list = g.get(r);
      if (list) list.push(j.fid);
      else g.set(r, [j.fid]);
    }
    return g;
  };

  const needs = (): Map<string, number> => {
    const need = new Map<string, number>();
    for (const members of groups().values()) {
      const arms = clusterArms(members);
      if (arms.length < 2) continue;
      const t = trimsNeeded(arms, centreOf(members));
      arms.forEach((a, i) => need.set(`${a.fid}|${a.end}`, t[i]!));
    }
    return need;
  };
  // Merge junctions whose trims do not fit on the edge between them.
  for (let pass = 0; pass < 4; pass++) {
    const need = needs();
    let merged = 0;
    for (const road of roads.values()) {
      const { start, end } = road.ends;
      if (!start || !end || uf.find(start) === uf.find(end)) continue;
      const L = lengths(road.line).at(-1)!;
      const a = need.get(`${road.p.fid}|start`) ?? 0, b = need.get(`${road.p.fid}|end`) ?? 0;
      if (a + b <= L - 1) continue;
      const ms = [...(groups().get(uf.find(start)) ?? []), ...(groups().get(uf.find(end)) ?? [])];
      const c = centreOf(ms);
      if (ms.some((m) => len(sub(nodeOf(m), c)) > MAX_MERGE_M / 2)) continue;
      uf.union(start, end);
      merged++;
    }
    if (!merged) break;
  }

  // Final layout per cluster: the first member carries it, the others are absorbed.
  const remove = new Set<number>();
  const unplaced: Unplaced[] = [];
  const trimsOf = new Map<string, { start: number; end: number }>();
  const patches: Array<{ j: Placement; layout: Layout }> = [];
  const finalNeed = needs();
  for (const members of groups().values()) {
    members.sort();
    const head = byFid.get(members[0]!)!;
    const arms = clusterArms(members, finalNeed);
    if (arms.length < 2) {
      for (const m of members) remove.add(placements.indexOf(byFid.get(m)!));
      for (const m of members) unplaced.push({ fid: m, domain: 'junctions', reason: 'fewer than two drawn arms' });
      continue;
    }
    const centre = centreOf(members);
    const hc = members.reduce((s, m) => s + byFid.get(m)!.at[1], 0) / members.length;
    const set = new Set(members);
    const inner = [...roads.values()].filter((road) => {
      const { start, end } = road.ends;
      if (start && end && start !== end && set.has(start) && set.has(end)) return true;
      return stubs.has(road.index) && ((start && set.has(start)) || (end && set.has(end)));
    }).map((road) => ({ line: road.line, heights: road.heights, half: road.half }));
    const layout = layoutJunction(arms, centre, hc, { inner, nodes: members.map(nodeOf) });
    stats.junctions++;
    if (members.length > 1) stats.clusters++;
    if (layout.union) stats.union++;
    for (const a of layout.arms) {
      const t = trimsOf.get(a.fid) ?? { start: 0, end: 0 };
      t[a.end] = a.trim;
      trimsOf.set(a.fid, t);
    }
    // Edges inside the cluster are covered by its patch.
    for (const road of roads.values()) {
      const { start, end } = road.ends;
      if (start && end && start !== end && set.has(start) && set.has(end)) {
        remove.add(road.index);
        unplaced.push({ fid: road.p.fid, domain: 'roads', reason: `inside the merged junction ${head.fid}` });
        stats.absorbed++;
      }
    }
    for (const m of members.slice(1)) {
      remove.add(placements.indexOf(byFid.get(m)!));
      unplaced.push({ fid: m, domain: 'junctions', reason: `merged into junction ${head.fid}` });
    }
    // The placement: at the centre, the ring relative to it.
    head.at = [r2(centre[0]), Math.round(hc * 1000) / 1000, r2(centre[1])];
    head.anchor = { type: 'area', ring: layout.ring.map(([x, , z]) => [x - centre[0], z - centre[1]] as Vec2) };
    const rel = (v: Vec3): Vec3 => [r2(v[0] - centre[0]), v[1], r2(v[2] - centre[1])];
    layout.ring = layout.ring.map(rel);
    layout.centre = [0, 0, 0];
    layout.arms = layout.arms.map((a) => ({ ...a, mouth: rel(a.mouth) }));
    layout.corners = layout.corners.map((c) => ({ ...c, path: c.path.map(rel) }));
    layout.grid = { ...layout.grid, x0: r2(layout.grid.x0 - centre[0]), z0: r2(layout.grid.z0 - centre[1]) };
    if (layout.pieces) layout.pieces = layout.pieces.map((piece) => piece.map(([x, z]) => [r2(x - centre[0]), r2(z - centre[1])] as Vec2));
    const top = [...arms].sort((a, b) => (RANK[b.highway] ?? 3) - (RANK[a.highway] ?? 3))[0]!;
    const inputs: Record<string, unknown> = { ...head.inputs };
    delete inputs.arms;
    inputs.mergedNodes = members.length;
    inputs.road = roads.get(top.fid)!.p.id;
    // The patch in the main arm's decided surface (generators/roads/junction.ts).
    const surface = roads.get(top.fid)!.p.also?.surface;
    if (surface) inputs.surface = surface;
    inputs.junction = layout;
    head.inputs = inputs;
    patches.push({ j: head, layout });
  }

  for (const index of stubs) {
    if (remove.has(index)) continue;
    remove.add(index);
    unplaced.push({ fid: placements[index]!.fid, domain: 'roads', reason: 'stub shorter than the junction it leaves' });
    stats.absorbed++;
  }

  // Trim the roads.
  for (const [fid, t] of trimsOf) {
    const road = roads.get(fid)!;
    if (remove.has(road.index)) continue;
    const L = lengths(road.line).at(-1)!;
    if (t.start + t.end >= L - 0.3) {
      remove.add(road.index);
      unplaced.push({ fid, domain: 'roads', reason: 'shorter than its junction trims' });
      stats.absorbed++;
      continue;
    }
    const ws = road.p.inputs?.widthsM;
    // A width that follows the facades (one per point) is cut with the line.
    const widths = Array.isArray(ws) && ws.length === road.line.length ? cutLine(road.line, ws as number[], t.start, L - t.end).vals.map((w) => Math.round(w * 100) / 100) : undefined;
    const cut = cutLine(road.line, road.heights, t.start, L - t.end);
    road.line = cut.pts;
    road.heights = cut.vals;
    const p = road.p;
    p.anchor = { type: 'line', points: cut.pts.map(([x, z]) => [r2(x - p.at[0]), r2(z - p.at[2])] as Vec2) };
    p.heights = cut.vals.map((h) => Math.round((h - p.at[1]) * 1000) / 1000);
    p.inputs = { ...p.inputs, trimM: [r2(t.start), r2(t.end)], ...(widths ? { widthsM: widths } : {}) };
  }

  clipSides(placements, roads, patches, remove, lookup, stats);

  const keep = placements.filter((_, i) => !remove.has(i));
  placements.length = 0;
  placements.push(...keep);
  return { unplaced, stats };
}

// ---------------------------------------------------------------- side clipping

interface Obstacle {
  owner: number;
  /** A carriageway strip segment (capsule-free rectangle) or a patch polygon. */
  a?: Vec2;
  b?: Vec2;
  ha?: number;
  hb?: number;
  half?: number;
  ring?: Vec2[];
  h?: number;
}

const CELL = 12;

class Grid {
  cells = new Map<string, Obstacle[]>();
  addBox(o: Obstacle, x0: number, z0: number, x1: number, z1: number): void {
    for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++)
      for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
        const k = `${gx},${gz}`;
        const l = this.cells.get(k);
        if (l) l.push(o);
        else this.cells.set(k, [o]);
      }
  }
  near(p: Vec2): Obstacle[] {
    return this.cells.get(`${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`) ?? [];
  }
}

function inside(ring: Vec2[], p: Vec2): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

/** Whether p lies on an obstacle at about height h (not owned by `self`). */
function blocked(grid: Grid, p: Vec2, h: number, self: Set<number>): boolean {
  for (const o of grid.near(p)) {
    if (self.has(o.owner)) continue;
    if (o.ring) {
      if (Math.abs((o.h ?? h) - h) < SAME_LEVEL_M && inside(o.ring, p)) return true;
      continue;
    }
    const a = o.a!, b = o.b!;
    const d = sub(b, a);
    const l2 = dot(d, d) || 1e-9;
    const t = dot(sub(p, a), d) / l2;
    if (t < 0 || t > 1) continue;
    const q = add(a, mul(d, t));
    if (len(sub(p, q)) >= o.half!) continue;
    const ho = o.ha! + (o.hb! - o.ha!) * t;
    if (Math.abs(ho - h) < SAME_LEVEL_M) return true;
  }
  return false;
}

/**
 * Allowed reach beyond the edge along a line, per side, as ranges [s0, s1, reach]; null when the
 * whole reach is free everywhere. `half` is the distance of the edge from the line.
 */
function reachRanges(grid: Grid, line: Vec2[], heights: number[], half: number, full: number, side: number, self: Set<number>): Array<[number, number, number]> | null {
  if (full <= 0.05) return null;
  const s = lengths(line);
  const L = s[s.length - 1]!;
  const n = Math.max(1, Math.ceil(L / 1.0));
  const values: number[] = [];
  let clipped = false;
  for (let k = 0; k <= n; k++) {
    const d = Math.min(L - 0.15, Math.max(0.15, (L * k) / n));
    const { p, dir } = at(line, s, d);
    const h = valueAt(s, heights, d);
    const nrm = mul(left(dir), side);
    let allowed = full;
    for (let o = 0.1; o <= full + 1e-6; o += 0.2) {
      if (blocked(grid, add(p, mul(nrm, half + o)), h, self)) {
        allowed = Math.max(0, o - 0.15);
        break;
      }
    }
    if (allowed < full - 0.05) clipped = true;
    values.push(Math.floor(allowed * 4) / 4);
  }
  if (!clipped) return null;
  const out: Array<[number, number, number]> = [];
  for (let k = 0; k <= n; k++) {
    const v = values[k]! >= full - 0.05 ? -1 : values[k]!;
    const s0 = k === 0 ? 0 : (L * (k - 0.5)) / n, s1 = k === n ? L : (L * (k + 0.5)) / n;
    const last = out[out.length - 1];
    if (last && last[2] === v) last[1] = r2(s1);
    else out.push([r2(s0), r2(s1), v]);
  }
  // −1 stands for the full reach.
  return out.map(([a, b, v]) => [a, b, v < 0 ? 99 : v]);
}

function clipSides(placements: Placement[], roads: Map<string, RoadInfo>, patches: Array<{ j: Placement; layout: Layout }>, remove: Set<number>, lookup: Lookup, stats: LayoutStats): void {
  const grid = new Grid();
  for (const r of roads.values()) {
    if (remove.has(r.index) || PATHS.has(r.highway) || (r.profile as Record<string, unknown>).steps) continue;
    for (let i = 1; i < r.line.length; i++) {
      const a = r.line[i - 1]!, b = r.line[i]!;
      const o: Obstacle = { owner: r.index, a, b, ha: r.heights[i - 1]!, hb: r.heights[i]!, half: r.half };
      grid.addBox(o, Math.min(a[0], b[0]) - r.half, Math.min(a[1], b[1]) - r.half, Math.max(a[0], b[0]) + r.half, Math.max(a[1], b[1]) + r.half);
    }
  }
  // Embedded tram tracks: rails in the road surface.
  placements.forEach((p, idx) => {
    if (p.domain !== 'rail' || p.anchor?.type !== 'line' || !p.heights) return;
    const e = lookup(p.id) as Record<string, any> | undefined;
    if (!e?.embedding || e.embedding.surface === 'grass') return;
    const half = (Number(e.embedding.widthM) || 2.4) / 2 + 0.3;
    const pts = p.anchor.points.map(([x, z]) => [x + p.at[0], z + p.at[2]] as Vec2);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!, b = pts[i]!;
      const o: Obstacle = { owner: idx, a, b, ha: p.heights[i - 1]! + p.at[1], hb: p.heights[i]! + p.at[1], half };
      grid.addBox(o, Math.min(a[0], b[0]) - half, Math.min(a[1], b[1]) - half, Math.max(a[0], b[0]) + half, Math.max(a[1], b[1]) + half);
    }
  });
  const patchIndex = new Map<Placement, number>();
  for (const { j, layout } of patches) {
    const idx = placements.indexOf(j);
    patchIndex.set(j, idx);
    // A union patch: its pieces, each its own obstacle (so a corner's sides stay off the others).
    const rings = layout.pieces ?? [layout.ring.map(([x, , z]) => [x, z] as Vec2)];
    rings.forEach((piece, q) => {
      const ring = piece.map(([x, z]) => [x + j.at[0], z + j.at[2]] as Vec2);
      const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
      grid.addBox({ owner: layout.pieces ? -1 - idx * 1000 - q : idx, ring, h: j.at[1] }, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
    });
  }
  // Roads: every road, path or not, keeps its sides off other carriageways.
  for (const r of roads.values()) {
    if (remove.has(r.index)) continue;
    const sides: Record<string, Array<[number, number, number]>> = {};
    for (const [name, side] of [['left', 1], ['right', -1]] as const) {
      const full = reachOf(sideSpec(r.profile, lookup, side));
      const ranges = reachRanges(grid, r.line, r.heights, r.half, full, side, new Set([r.index]));
      if (ranges) sides[name] = ranges;
    }
    if (Object.keys(sides).length) {
      r.p.inputs = { ...r.p.inputs, sideReach: sides };
      stats.clippedRoads++;
    }
  }
  // Junction corners.
  for (const { j, layout } of patches) {
    const self = new Set([patchIndex.get(j)!]);
    for (const c of layout.corners) {
      const full = reachOf(c.spec);
      const line = c.path.map(([x, , z]) => [x + j.at[0], z + j.at[2]] as Vec2);
      if (lengths(line).at(-1)! < 0.3) continue;
      // The corner path runs with the carriageway on its left: the sides lie on its right.
      const ranges = reachRanges(grid, line, c.path.map(([, y]) => y + j.at[1]), 0, full, -1, self);
      if (ranges) {
        c.reach = ranges;
        stats.clippedCorners++;
      }
    }
  }
}
