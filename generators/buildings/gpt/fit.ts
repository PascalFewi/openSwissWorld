/**
 * Fits GPT's model to a measured building (swissBUILDINGS3D / OSM anchor).
 *
 * 1. Frame: the footprint's oriented bounding rectangle (smallest area over the edge directions).
 * 2. Rectangles: the largest rectangle inside the footprint, in that frame. If it covers most of
 *    the footprint (≥ 85 %), GPT's model is built once on it. Otherwise a second rectangle that
 *    adds the most uncovered area becomes a wing (L, T and long stepped plans). The fit must then
 *    pass FIT_LIMITS (coverage ≥ 85 %, ≥ 95 % when attached without listed party walls; listed
 *    party walls met; at most 35 % of the perimeter shared); landmarks only need 80 %. Footprints
 *    that do not pass return undefined and the caller keeps the measured shell (shell generator,
 *    in GPT's colours).
 * 3. Heights: houses get the floor count nearest to the measured eave and are then scaled to it
 *    exactly; civic and farm types (whose eave height is a type parameter) take it directly. The
 *    roof rise follows the measured ridge; a flat measured roof makes a pitched house roof flat.
 * 4. Orientation: GPT's gable types have the ridge front to back (z), `long` types along the front
 *    (x). The measured ridge decides which rectangle side is which; the street bearing (if known)
 *    decides which end is the front, and turns a gable type into a `long` one (and back) when the
 *    street runs along the ridge. Without either: the type's own proportions, front towards −z.
 *    Lift stations (`lineBearingDeg`) turn their rope side (GPT's +x) to the line instead.
 * Assets (cars, cabins) only come with the main piece.
 */
import * as THREE from 'three';
import type { Anchor, Vec2 } from '../../../core/generator.ts';
import type { GptType } from './data.ts';
import type { GptPiece } from './index.ts';

type BuildingAnchor = Extract<Anchor, { type: 'building' }>;

interface Rect {
  /** Centre in the frame. */
  u: number;
  v: number;
  /** Size along the frame's u and v axes. */
  a: number;
  b: number;
}

export interface GptFit {
  pieces: GptPiece[];
  /** Fit summary for tests and the viewer's inspector. */
  info: { method: 'gpt' | 'gpt-wings'; angle: number; rects: Rect[]; coverage: number; floors: number; scaleY: number; landmark: boolean };
}

const HOUSE_ROOFS = new Set(['gable', 'long', 'hip', 'halfhip', 'mansard']);

function area(ring: Vec2[]): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i]!, [x1, z1] = ring[(i + 1) % ring.length]!;
    s += x0 * z1 - x1 * z0;
  }
  return Math.abs(s) / 2;
}

function inside(p: Vec2, ring: Vec2[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

/** Footprint in a frame turned by `angle` (u along the angle, v across). */
function toFrame(ring: Vec2[], angle: number): Vec2[] {
  const c = Math.cos(angle), s = Math.sin(angle);
  return ring.map(([x, z]) => [x * c + z * s, -x * s + z * c]);
}

/** Direction of the oriented bounding rectangle with the smallest area. */
function frameAngle(ring: Vec2[]): number {
  let best = 0, bestArea = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i]!, [x1, z1] = ring[(i + 1) % ring.length]!;
    if (Math.hypot(x1 - x0, z1 - z0) < 0.3) continue;
    const angle = Math.atan2(z1 - z0, x1 - x0);
    const f = toFrame(ring, angle);
    const us = f.map((p) => p[0]), vs = f.map((p) => p[1]);
    const a = (Math.max(...us) - Math.min(...us)) * (Math.max(...vs) - Math.min(...vs));
    if (a < bestArea - 1e-6) {
      bestArea = a;
      best = angle;
    }
  }
  return best;
}

/** Whether an axis-aligned rectangle (in the frame) lies inside the frame footprint. */
function rectInside(r: Rect, ring: Vec2[]): boolean {
  const u0 = r.u - r.a / 2, u1 = r.u + r.a / 2, v0 = r.v - r.b / 2, v1 = r.v + r.b / 2;
  const e = 0.02;
  // No footprint corner strictly inside.
  for (const [x, z] of ring) if (x > u0 + e && x < u1 - e && z > v0 + e && z < v1 - e) return false;
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const pts: Vec2[] = [[u0 + e + (u1 - u0 - 2 * e) * t, v0 + e], [u0 + e + (u1 - u0 - 2 * e) * t, v1 - e], [u0 + e, v0 + e + (v1 - v0 - 2 * e) * t], [u1 - e, v0 + e + (v1 - v0 - 2 * e) * t]];
    for (const p of pts) if (!inside(p, ring)) return false;
  }
  return true;
}

function overlap(a: Rect, b: Rect): number {
  const du = Math.min(a.u + a.a / 2, b.u + b.a / 2) - Math.max(a.u - a.a / 2, b.u - b.a / 2);
  const dv = Math.min(a.v + a.b / 2, b.v + b.b / 2) - Math.max(a.v - a.b / 2, b.v - b.b / 2);
  return du > 0 && dv > 0 ? du * dv : 0;
}

/** A span between two grid coordinates on one frame axis (i < j index the sorted grid). */
interface Span {
  i: number;
  j: number;
  lo: number;
  hi: number;
  len: number;
}

/** A candidate: a u span × a v span. `key` orders equal areas as the exhaustive list did. */
interface Cand {
  r: Rect;
  area: number;
  key: [number, number, number, number];
}

/**
 * Spans of the candidate grid on one axis: the footprint's coordinates and a coarse grid (for
 * slanted plans), every pair at least 3 m apart, longest first (ties in index order).
 */
function spans(vals: number[]): Span[] {
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const set = new Set(vals.map((x) => Math.round(x * 100) / 100));
  for (let i = 0; i <= 8; i++) set.add(Math.round((lo + ((hi - lo) * i) / 8) * 100) / 100);
  const g = [...set].sort((x, y) => x - y);
  const out: Span[] = [];
  for (let i = 0; i < g.length; i++)
    for (let j = i + 1; j < g.length; j++) {
      const len = g[j]! - g[i]!;
      if (len >= 3) out.push({ i, j, lo: g[i]!, hi: g[j]!, len });
    }
  return out.sort((x, y) => y.len - x.len || x.i - y.i || x.j - y.j);
}

function cand(su: Span, sv: Span): Cand {
  return { r: { u: (su.lo + su.hi) / 2, v: (sv.lo + sv.hi) / 2, a: su.len, b: sv.len }, area: su.len * sv.len, key: [su.i, su.j, sv.i, sv.j] };
}

/** Whether `x` came before `y` in the exhaustive list (area descending, then index order). */
function earlier(x: Cand, y: Cand): boolean {
  if (x.area !== y.area) return x.area > y.area;
  for (let n = 0; n < 4; n++) if (x.key[n] !== y.key[n]) return x.key[n]! < y.key[n]!;
  return false;
}

/**
 * The rectangles of the fit: the largest candidate inside the footprint and, when it covers
 * less than 85 %, the inside candidate (sides ≥ 4 m) that adds the most uncovered area.
 *
 * Same result as listing every candidate (all pairs of grid coordinates on both axes), sorting
 * by area and testing each, but found by branch and bound: spans are visited longest first and
 * a branch stops as soon as its area cannot beat the best so far. Complex plans (100 corners:
 * tens of millions of candidates) take milliseconds instead of a quarter second.
 */
function fitRects(frame: Vec2[], total: number): { main: Rect; wing?: Rect; gain: number } | undefined {
  const us = spans(frame.map((p) => p[0])), vs = spans(frame.map((p) => p[1]));
  if (!us.length || !vs.length) return undefined;
  const vMax = vs[0]!.len;
  let main: Cand | undefined;
  for (const su of us) {
    if (main && su.len * vMax < main.area) break;
    for (const sv of vs) {
      const c = cand(su, sv);
      if (main && !earlier(c, main)) {
        if (c.area < main.area) break;
        continue;
      }
      // Later v spans of this u span are shorter (or equal and later in order): stop at a hit.
      if (rectInside(c.r, frame)) {
        main = c;
        break;
      }
    }
  }
  if (!main) return undefined;
  if (main.area / total >= 0.85) return { main: main.r, gain: 0 };
  // Wing: the most added area; near ties (1e-6 m²) keep the earlier candidate, as the list did.
  let wing: Cand | undefined, gain = 0;
  for (const su of us) {
    if (su.len < 4 || su.len * vMax < gain - 1e-6) break;
    for (const sv of vs) {
      if (sv.len < 4) break;
      const c = cand(su, sv);
      if (c.area < gain - 1e-6) break;
      const g = c.area - overlap(c.r, main.r);
      const beats = !wing ? g > 1e-6 : g > gain + 1e-6 || (Math.abs(g - gain) <= 1e-6 && earlier(c, wing));
      if (beats && rectInside(c.r, frame)) {
        wing = c;
        gain = g;
      }
    }
  }
  return { main: main.r, wing: wing?.r, gain };
}

/** Fits per footprint (the same anchor is fitted again for every level of detail). */
const fitCache = new WeakMap<Vec2[], { angle: number; got: ReturnType<typeof fitRects> }>();

/** Floor height and raised base of a GPT house type (as in its model). */
function storey(spec: GptType): { F: number; B: number } {
  const has = (k: string) => spec.kit.includes(k);
  const F = has('market') ? 5.14 : has('arcade') ? 3.43 : has('classic') ? 3.082 : has('raised') ? 2.42 : has('lowhip') ? 2.47 : 2.86;
  return { F, B: has('raised') ? 1.55 : 0 };
}

/**
 * Fit quality: when GPT's designed model may stand in for the measured shell. Below any limit the
 * caller keeps the measured shell (shell generator, in the type's look). The same numbers apply
 * everywhere; they are measured per footprint, never per place.
 * - `coverage`: share of the footprint the fitted rectangles cover. Less leaves a visible gap
 *   between the model and its plot (in a row: a hole in the street wall).
 * - `attachedCoverage`: the same for buildings that touch a neighbour when the shared edges are
 *   not listed (`partyWalls` missing): any uncovered strip may lie on a shared wall.
 * - `partyOpen`: listed shared edges (anchor.partyWalls) must be met by a fitted wall; more than
 *   this share of their length further than `partyReach` from one opens a gap to the neighbour.
 * - Street front: for attached buildings and buildings with a shop or café, the footprint edges
 *   facing the street (frontBearingDeg ± 40°) must be met the same way (`partyOpen`), so the
 *   street wall stays on its measured line and shopfronts stand on a wall.
 * - `shared`: share of the perimeter shared with neighbours. A designed type is a free-standing
 *   house (four facades, eaves on every side): mid-row and block buildings, whose roofs and walls
 *   run on into the neighbours', keep the measured shell.
 * - `squeeze` (checked by the caller after building): bespoke layouts squeezed below this
 *   (landmarks exempt).
 */
export const FIT_LIMITS = { coverage: 0.85, attachedCoverage: 0.95, partyOpen: 0.1, partyReach: 0.5, shared: 0.35, squeeze: 0.85 };

/** Kit tags of landmark types: their design matters more than a gap-free plot (coverage 0.8). */
const LANDMARKS = new Set(['church', 'chapel', 'bell', 'castle', 'abbey', 'tower', 'lookout', 'lift', 'station', 'mountainrail', 'cemetery']);
const LANDMARK_COVERAGE = 0.8;

/** OSM amenities that open a ground floor onto the street (as rules/pois.yaml's shopfronts). */
const GROUND_FLOOR = new Set(['cafe', 'restaurant', 'fast_food', 'bar', 'pub', 'ice_cream', 'pharmacy', 'bank', 'post_office']);

/** Why a fit was refused, with its measures (for the inspector and statistics). */
export interface FitRefusal {
  reason: 'shape' | 'coverage' | 'party-gap' | 'front-gap' | 'shared' | 'squeeze';
  coverage?: number;
  shared?: number;
  open?: number;
}

/** Indices of the footprint edges that face the street front (outward normal within ±40°). */
function frontEdges(ring: Vec2[], bearingDeg: number | undefined): number[] {
  if (bearingDeg === undefined) return [];
  const b = (bearingDeg * Math.PI) / 180, fx = Math.sin(b), fz = -Math.cos(b);
  const ccw = ring.reduce((s, [x0, z0], i) => { const [x1, z1] = ring[(i + 1) % ring.length]!; return s + x0 * z1 - x1 * z0; }, 0) > 0;
  const out: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i]!, [x1, z1] = ring[(i + 1) % ring.length]!;
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 2) continue;
    // Outward normal of a counter-clockwise ring (x right, z down: positive shoelace) is (dz, −dx).
    const ox = (ccw ? z1 - z0 : z0 - z1) / len, oz = (ccw ? x0 - x1 : x1 - x0) / len;
    if (ox * fx + oz * fz > 0.77) out.push(i);
  }
  return out;
}

/** Share of the perimeter the edges take, and of their length the part no fitted wall meets. */
function edgesMet(ring: Vec2[], party: number[], angle: number, rects: Rect[]): { shared: number; open: number } {
  let perimeter = 0, shared = 0, open = 0;
  const c = Math.cos(angle), s = Math.sin(angle);
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i]!, [x1, z1] = ring[(i + 1) % ring.length]!;
    const len = Math.hypot(x1 - x0, z1 - z0);
    perimeter += len;
    if (!party.includes(i) || len < 1e-3) continue;
    shared += len;
    const steps = Math.max(1, Math.round(len / 0.5));
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      const u = x * c + z * s, v = -x * s + z * c;
      // Distance to the nearest fitted wall (outside or inside a rectangle).
      const d = Math.min(...rects.map((r) => {
        const du = Math.abs(u - r.u) - r.a / 2, dv = Math.abs(v - r.v) - r.b / 2;
        return du > 0 || dv > 0 ? Math.hypot(Math.max(0, du), Math.max(0, dv)) : -Math.max(du, dv);
      }));
      if (d > FIT_LIMITS.partyReach) open += len / steps;
    }
  }
  return { shared: perimeter ? shared / perimeter : 0, open: shared ? open / shared : 0 };
}

export function fitGpt(base: GptType, anchor: BuildingAnchor, inputs: Record<string, unknown> = {}, why?: { refusal?: FitRefusal }): GptFit | undefined {
  const refuse = (r: FitRefusal) => {
    if (why) why.refusal = r;
    return undefined;
  };
  const ring = anchor.footprint;
  if (ring.length < 3 || anchor.roofParts?.length) return refuse({ reason: 'shape' });
  const total = area(ring);
  if (total < 12) return refuse({ reason: 'shape' });
  let cached = fitCache.get(ring);
  if (!cached) {
    const a = frameAngle(ring);
    cached = { angle: a, got: fitRects(toFrame(ring, a), total) };
    fitCache.set(ring, cached);
  }
  const { angle, got } = cached;
  if (!got) return refuse({ reason: 'shape' });
  const main = got.main;
  const rects = [main];
  let covered = main.a * main.b;
  if (got.wing) {
    rects.push(got.wing);
    covered += got.gain;
  }
  const coverage = covered / total;
  // Landmarks (churches, towers, castles, stations) keep their design wherever it fits at all.
  const landmark = anchor.lineBearingDeg !== undefined || base.kit.some((k) => LANDMARKS.has(k));
  const party = anchor.partyWalls ?? (Array.isArray(inputs.partyWalls) ? (inputs.partyWalls as number[]) : undefined);
  const attached = inputs.attached === true || !!party?.length;
  if (landmark) {
    if (coverage < LANDMARK_COVERAGE) return refuse({ reason: 'coverage', coverage });
  } else if (coverage < (attached && !party ? FIT_LIMITS.attachedCoverage : FIT_LIMITS.coverage)) return refuse({ reason: 'coverage', coverage });
  if (party?.length && !landmark) {
    const { shared, open } = edgesMet(ring, party, angle, rects);
    if (shared > FIT_LIMITS.shared) return refuse({ reason: 'shared', coverage, shared });
    if (open > FIT_LIMITS.partyOpen) return refuse({ reason: 'party-gap', coverage, shared, open });
  }
  // The street wall: in a row, and wherever a shop or café opens onto the street (its shopfront
  // stands on the measured wall), the fitted front must stay on the measured building line.
  const osm = (inputs.osm ?? {}) as Record<string, unknown>;
  const business = osm.shop !== undefined || osm.craft !== undefined || (typeof osm.amenity === 'string' && GROUND_FLOOR.has(osm.amenity));
  if (!landmark && (attached || business)) {
    const front = frontEdges(ring, anchor.frontBearingDeg);
    const { open } = edgesMet(ring, front, angle, rects);
    if (front.length && open > FIT_LIMITS.partyOpen) return refuse({ reason: 'front-gap', coverage, open });
  }

  const has = (k: string) => base.kit.includes(k);
  const civic = has('industry') || has('public'), farm = has('agriculture');
  const pitched = anchor.roof !== 'flat' && anchor.ridgeM > anchor.eaveM + 0.3;
  const { F, B } = storey(base);
  // Heights shared by every piece.
  let floors = base.floors, scaleY = 1;
  const eave = Math.max(2.2, anchor.eaveM);
  const set: Partial<GptType> = {};
  if (civic || farm) {
    if (base.eaveHeight) set.eaveHeight = Math.max(0.6 * base.eaveHeight, Math.min(1.6 * base.eaveHeight, eave));
  } else {
    floors = Math.max(1, Math.min(14, Math.round((eave - B) / F)));
    scaleY = Math.max(0.8, Math.min(1.25, eave / (F * floors + B)));
    set.floors = floors;
  }
  if (HOUSE_ROOFS.has(base.roof) || base.roof === 'flat') {
    if (!pitched) set.roof = 'flat';
    else if (base.roof === 'flat') set.roof = 'gable';
    else if (anchor.roof === 'hip') set.roof = 'hip';
    else if (anchor.roof === 'half-hip') set.roof = 'halfhip';
    else if (anchor.roof === 'mansard') set.roof = 'mansard';
    else if (anchor.roof === 'gable' && (base.roof === 'hip' || base.roof === 'halfhip' || base.roof === 'mansard')) set.roof = 'gable';
  }
  const rise = pitched ? (anchor.ridgeM - anchor.eaveM) / scaleY : base.rise;

  const pieces: GptPiece[] = [];
  const c = Math.cos(angle), s = Math.sin(angle);
  const bearing = anchor.frontBearingDeg !== undefined ? (anchor.frontBearingDeg * Math.PI) / 180 : undefined;
  // Street direction in anchor coordinates (x east, z south).
  const street = bearing !== undefined ? new THREE.Vector2(Math.sin(bearing), -Math.cos(bearing)) : new THREE.Vector2(0, -1);
  rects.forEach((r, i) => {
    const spec: GptType = { ...base, ...set };
    // Frame axes in anchor coordinates.
    const U = new THREE.Vector2(c, s), Vv = new THREE.Vector2(-s, c);
    // Which frame axis carries GPT's x (the front width)?
    const roof = spec.roof;
    const ridgeAlongZ = roof === 'gable' || roof === 'halfhip';
    let xAlongU: boolean;
    const ridge = i === 0 && anchor.ridgeAngle !== undefined ? new THREE.Vector2(Math.cos(anchor.ridgeAngle), Math.sin(anchor.ridgeAngle)) : undefined;
    const ridgeOnU = ridge ? Math.abs(ridge.dot(U)) >= Math.abs(ridge.dot(Vv)) : r.a >= r.b;
    if (pitched && HOUSE_ROOFS.has(roof) && roof !== 'hip' && roof !== 'mansard') {
      // Ridge along z for gable types, along x for long ones.
      xAlongU = ridgeAlongZ ? !ridgeOnU : ridgeOnU;
      if (bearing !== undefined && i === 0) {
        // Street along the ridge: the eave side is the front, so a gable type becomes `long`.
        const frontOnU = Math.abs(street.dot(U)) >= Math.abs(street.dot(Vv));
        const wantX = !frontOnU; // the front face's normal is along z, so x runs across it
        if (wantX !== xAlongU && (roof === 'gable' || roof === 'long')) {
          spec.roof = roof === 'gable' ? 'long' : 'gable';
          xAlongU = wantX;
        }
      }
    } else if (bearing !== undefined) {
      xAlongU = Math.abs(street.dot(U)) < Math.abs(street.dot(Vv));
    } else {
      xAlongU = (base.width >= base.depth) === (r.a >= r.b);
    }
    let w = xAlongU ? r.a : r.b, d = xAlongU ? r.b : r.a;
    // GPT's +z (front) in anchor coordinates: the frame axis across x, signed towards the street.
    const zAxis = xAlongU ? Vv.clone() : U.clone();
    if (zAxis.dot(street) < 0) zAxis.multiplyScalar(-1);
    const xAxis = new THREE.Vector2(zAxis.y, -zAxis.x);
    // Wings keep the main piece's roof pitch.
    if (i > 0 && pitched) {
      const span = (q: Rect, along: boolean) => (along ? q.b : q.a);
      const mainSpan = Math.min(main.a, main.b), wingSpan = span(r, r.a >= r.b);
      spec.rise = Math.max(1, (rise * wingSpan) / Math.max(1, mainSpan));
      spec.roof = HOUSE_ROOFS.has(spec.roof) ? (w >= d ? 'long' : 'gable') : spec.roof;
    } else spec.rise = rise;
    if (anchor.lineBearingDeg !== undefined && i === 0) {
      // Lift station: GPT's +x (the portal the ropes leave through) along the frame axis nearest
      // the line, pointing along it.
      const b = (anchor.lineBearingDeg * Math.PI) / 180, rope = new THREE.Vector2(Math.sin(b), -Math.cos(b));
      const onU = Math.abs(rope.dot(U)) >= Math.abs(rope.dot(Vv));
      xAxis.copy(onU ? U : Vv);
      if (xAxis.dot(rope) < 0) xAxis.multiplyScalar(-1);
      zAxis.set(-xAxis.y, xAxis.x);
      w = onU ? r.a : r.b;
      d = onU ? r.b : r.a;
    }
    const centre = new THREE.Vector2(r.u * c - r.v * s, r.u * s + r.v * c);
    const m = new THREE.Matrix4().set(
      xAxis.x, 0, zAxis.x, centre.x,
      0, scaleY, 0, 0,
      xAxis.y, 0, zAxis.y, centre.y,
      0, 0, 0, 1,
    );
    pieces.push({ spec, matrix: m, fit: { w, d, wing: i > 0 && r.a * r.b - overlap(r, main) < 0.6 * main.a * main.b }, props: i === 0, maxHeight: Math.max(anchor.ridgeM, anchor.eaveM) + 1.6 });
  });
  return { pieces, info: { method: rects.length > 1 ? 'gpt-wings' : 'gpt', angle, rects, coverage, floors, scaleY, landmark } };
}
