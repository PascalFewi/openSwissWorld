/**
 * The shell: footprint, heights, roof and walls of one building.
 *
 * With a `building` anchor the shell is the measured one (swissBUILDINGS3D): footprint ring, eave
 * and ridge heights, roof type and ridge direction are kept as they are. The type only decides
 * storeys, materials and what is added onto the walls and roof. Without an anchor (showroom) the
 * shell is built from the type's `preview:` dimensions.
 */
import type { Anchor } from '../../core/generator.ts';
import type { Basis, P2 } from './mesh.ts';
import { circleRing, cleanRing, isReflex, shoelace } from './polygon.ts';
import { heightAt, profile, roofModel, type RoofModel } from './roof-model.ts';
import type { BuildingSpec, RoofShape } from './spec.ts';

export interface Shell {
  ring: P2[];
  eave: number;
  ridge: number;
  shape: RoofShape;
  ridgeAngle: number;
  /** Bottom of the walls: above ground for raised granaries. */
  baseY: number;
  floors: number;
  storey: number;
  groundStorey: number;
  /** True when the shell comes from mapped data. */
  measured: boolean;
  roof: RoofModel;
}

export type WallRole = 'front' | 'back' | 'side';

export interface Wall {
  index: number;
  a: P2;
  b: P2;
  len: number;
  dir: P2;
  out: P2;
  /** x along the wall (to the right seen from outside), y up, z out; origin at a, on the ground. */
  basis: Basis;
  /** Top line of the wall: (u, height) from u = 0 to u = len. */
  top: Array<[number, number]>;
  topMin: number;
  topMax: number;
  /** The wall rises into a gable (or half-hip) above the eave. */
  gable: boolean;
  reflexStart: boolean;
  reflexEnd: boolean;
  role: WallRole;
  /** Shared with a neighbour (row houses): no openings, no kit. */
  party: boolean;
}

type BuildingAnchor = Extract<Anchor, { type: 'building' }>;

const COMPACT_TOWER_M2 = 120;

function longestEdgeAngle(ring: P2[]): number {
  let best = 0, angle = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > best) {
      best = l;
      angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
  }
  return angle;
}

/** Storeys that fit the wall height, scaled so they fill it (within limits). */
function storeys(spec: BuildingSpec, wallHeight: number, given?: number): { floors: number; storey: number; ground: number } {
  const g = spec.groundStoreyM, s = spec.storeyM;
  const floors = given && given >= 1 ? Math.round(given) : Math.max(1, Math.round((wallHeight - g) / s) + 1);
  const nominal = g + (floors - 1) * s;
  const k = Math.min(1.6, Math.max(0.75, wallHeight / nominal));
  return { floors, storey: s * k, ground: g * k };
}

function effectiveShape(spec: BuildingSpec, anchor: BuildingAnchor, ring: P2[]): RoofShape {
  const rise = anchor.ridgeM - anchor.eaveM;
  const wanted = spec.roof.shape;
  const area = Math.abs(shoelace(ring));
  if (wanted === 'tower' && area <= COMPACT_TOWER_M2 && (!anchor.roof || anchor.roof === 'hip' || anchor.roof === 'flat')) return 'tower';
  if (wanted === 'none' && (anchor.roof === 'flat' || rise < 0.3)) return 'none';
  // A complex measured roof (several wings) is approximated by a hip roof until roofParts are used.
  if (anchor.roof === 'complex') return rise < 0.3 ? 'flat' : 'hip';
  if (anchor.roof) return anchor.roof;
  if (rise < 0.3) return 'flat';
  // No measured type: the type's shape if it is one that real data can have.
  return ['gable', 'hip', 'half-hip', 'mansard', 'shed'].includes(wanted) ? wanted : 'gable';
}

/** A register's storey count is kept while its storeys stay at least this share of the type's. */
const MIN_STOREY_SCALE = 0.85;

/**
 * Storeys for a measured wall height (ground to the main eave): the given count (the register's)
 * while its storeys stay at least MIN_STOREY_SCALE of the type's, else fewer (the rest are attic
 * floors in the roof); without a count, as many as fit. Scaled to fill the height, within limits.
 */
export function measuredStoreys(spec: BuildingSpec, wallHeight: number, given?: number): { floors: number; storey: number; ground: number } {
  const g = spec.groundStoreyM, s = spec.storeyM;
  let floors = given && given >= 1 ? Math.round(given) : Math.max(1, Math.round((wallHeight - g) / s) + 1);
  while (floors > 1 && wallHeight / (g + (floors - 1) * s) < MIN_STOREY_SCALE) floors--;
  const k = Math.min(1.6, Math.max(0.75, wallHeight / (g + (floors - 1) * s)));
  return { floors, storey: s * k, ground: g * k };
}

export function shellFromAnchor(spec: BuildingSpec, anchor: BuildingAnchor, inputs: Record<string, unknown>): Shell {
  let ring = cleanRing(anchor.footprint);
  if (ring.length < 3) ring = cleanRing([[-4, 4], [4, 4], [4, -4], [-4, -4]]);
  const eave = Math.max(1.8, anchor.eaveM);
  const ridge = Math.max(eave, anchor.ridgeM);
  const shape = effectiveShape(spec, anchor, ring);
  const raised = spec.walls.raised ? Math.min(spec.walls.raised.heightM ?? 1.5, eave - 1.6) : 0;
  const given = typeof inputs.floors === 'number' ? inputs.floors : undefined;
  const st = storeys(spec, eave - raised, given);
  const ridgeAngle = anchor.ridgeAngle ?? longestEdgeAngle(ring);
  return finish({ ring, eave, ridge, shape, ridgeAngle, baseY: raised, floors: st.floors, storey: st.storey, groundStorey: st.ground, measured: true }, spec);
}

export function shellFromPreview(spec: BuildingSpec): Shell {
  const p = spec.preview;
  const w = p.width, d = p.depth;
  let ring: P2[];
  if (p.footprint === 'circle') ring = circleRing(w / 2, 16);
  else if (p.footprint === 'l')
    ring = cleanRing([[-w / 2, d / 2], [w * 0.1, d / 2], [w * 0.1, 0], [w / 2, 0], [w / 2, -d / 2], [-w / 2, -d / 2]]);
  else ring = cleanRing([[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]]);
  const raised = spec.walls.raised ? (spec.walls.raised.heightM ?? 1.5) : 0;
  const nominal = spec.groundStoreyM + (p.floors - 1) * spec.storeyM;
  const eave = p.eaveM ?? raised + nominal;
  const st = storeys(spec, eave - raised, p.floors);
  const shape = spec.roof.shape;
  const ridge = shape === 'flat' || shape === 'none' ? eave : eave + p.riseM;
  const ridgeAngle = p.ridge === 'across' ? Math.PI / 2 : 0;
  return finish({ ring, eave, ridge, shape, ridgeAngle, baseY: raised, floors: st.floors, storey: st.storey, groundStorey: st.ground, measured: false }, spec);
}

function finish(s: Omit<Shell, 'roof'>, spec: BuildingSpec): Shell {
  const spans = spec.roof.spans ?? (s.shape === 'sawtooth' ? 4 : 2);
  return { ...s, roof: roofModel(s.shape, s.ring, s.eave, s.ridge, s.ridgeAngle, spans) };
}

/** Floor level (bottom of storey `row`), from the ground. */
export function floorY(shell: Shell, row: number): number {
  return shell.baseY + (row <= 0 ? 0 : shell.groundStorey + (row - 1) * shell.storey);
}

export function storeyHeight(shell: Shell, row: number): number {
  return row === 0 ? shell.groundStorey : shell.storey;
}

/** One wall per footprint edge, with its top line from the roof. */
export function wallsOf(shell: Shell): Wall[] {
  const ring = shell.ring;
  const walls: Wall[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-3) continue;
    const dir: P2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const out: P2 = [-dir[1], dir[0]];
    const top = profile(shell.roof, a, b).map(([t, h]) => [t * len, h] as [number, number]);
    const hs = top.map((p) => p[1]);
    const topMin = Math.min(...hs), topMax = Math.max(...hs);
    walls.push({
      index: i,
      a,
      b,
      len,
      dir,
      out,
      basis: { o: [a[0], 0, a[1]], x: [dir[0], 0, dir[1]], y: [0, 1, 0], z: [out[0], 0, out[1]] },
      top,
      topMin,
      topMax,
      gable: topMax - topMin > 0.6,
      reflexStart: isReflex(ring, i),
      reflexEnd: isReflex(ring, (i + 1) % ring.length),
      role: 'side',
      party: false,
    });
  }
  return walls;
}

/** Height of the wall top at u (the lower value at a step). */
export function topAt(wall: Wall, u: number): number {
  const t = wall.top;
  let best = Infinity;
  for (let i = 0; i + 1 < t.length; i++) {
    const [u0, h0] = t[i]!, [u1, h1] = t[i + 1]!;
    if (u < u0 - 1e-6 || u > u1 + 1e-6) continue;
    const h = u1 - u0 < 1e-9 ? Math.min(h0, h1) : h0 + ((h1 - h0) * (u - u0)) / (u1 - u0);
    best = Math.min(best, h);
  }
  return best === Infinity ? wall.topMin : best;
}

/** Lowest wall top between u0 and u1. */
export function topMinOver(wall: Wall, u0: number, u1: number): number {
  let best = Math.min(topAt(wall, u0), topAt(wall, u1));
  for (const [u, h] of wall.top) if (u > u0 && u < u1) best = Math.min(best, h);
  return best;
}

export function roofHeight(shell: Shell, x: number, z: number): number {
  return heightAt(shell.roof, [x, z]);
}

/**
 * Picks the street front and marks back, sides and party walls.
 * - `inputs.frontBearingDeg` (direction the front faces, 0 = north, clockwise) wins when given.
 * - In the showroom the wall facing −z is the front.
 * - Otherwise the type's preference: a gable end (`gable`), a long eave side (`eave`) or the
 *   longest wall; ties go to the wall facing most to the south.
 */
export function assignRoles(walls: Wall[], shell: Shell, front: BuildingSpec['front'], inputs: Record<string, unknown>): Wall | undefined {
  if (!walls.length) return undefined;
  const usable = walls.filter((w) => w.len >= 2);
  const pool = usable.length ? usable : walls;
  let chosen: Wall | undefined;
  const bearing = inputs.frontBearingDeg;
  if (typeof bearing === 'number') {
    const r = (bearing * Math.PI) / 180;
    const want: P2 = [Math.sin(r), -Math.cos(r)];
    chosen = pool.reduce((b, w) => (w.out[0] * want[0] + w.out[1] * want[1] > b.out[0] * want[0] + b.out[1] * want[1] ? w : b));
  } else if (!shell.measured) {
    chosen = pool.reduce((b, w) => (-w.out[1] * w.len > -b.out[1] * b.len ? w : b));
  } else {
    const ridge: P2 = [Math.cos(shell.ridgeAngle), Math.sin(shell.ridgeAngle)];
    const across = (w: Wall) => Math.abs(w.dir[0] * ridge[0] + w.dir[1] * ridge[1]) < 0.5;
    let candidates = pool;
    if (front === 'gable') candidates = pool.filter((w) => w.gable || across(w));
    else if (front === 'eave') candidates = pool.filter((w) => !across(w));
    if (!candidates.length) candidates = pool;
    const longest = Math.max(...candidates.map((w) => w.len));
    const near = candidates.filter((w) => w.len >= longest * 0.85);
    chosen = near.reduce((b, w) => (w.out[1] > b.out[1] ? w : b));
  }
  for (const w of walls) {
    const d = w.out[0] * chosen.out[0] + w.out[1] * chosen.out[1];
    w.role = w === chosen ? 'front' : d < -0.7 ? 'back' : 'side';
  }
  // Party walls: listed edge indices from the pipeline, or, for attached buildings without that
  // list, the side walls (row houses share their long sides).
  const listed = inputs.partyWalls;
  if (Array.isArray(listed)) for (const w of walls) w.party = listed.includes(w.index);
  else if (inputs.attached === true) for (const w of walls) w.party = w.role === 'side' && Math.abs(w.out[0] * chosen.out[0] + w.out[1] * chosen.out[1]) < 0.4;
  return chosen;
}
