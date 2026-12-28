/**
 * Measured buildings (variant C): what a building does, cut into the measured shape (literal.ts).
 * General rules, the same everywhere; each reads only the building's own inputs and its measured
 * walls.
 *
 * - Aerialway station (a lift line ends at the building: `rope` from links.json, world/literal-links.ts, else `lift`,
 *   `liftEnd`, `liftBearingDeg`): the wall the line leaves through gets a portal sized from the
 *   ropes (both ropes and the carriers on them, from the carrier floor to above the ropes, up to
 *   the eave if need be), a hall behind it with the platform, the horizontal bull wheel at rope
 *   height and a cabin or chair waiting; the lift's own ropes run in through the portal to it.
 * - Shop behind a shop POI (`shopFronts`: the points the pipeline moved onto the facade, bakery,
 *   café, pharmacy …): the ground floor bay of the wall it stands on becomes a shop window (the
 *   POI ensemble brings its own sign and awning).
 * - Railway station (`railAt`: the nearest point of a railway, from links.json):
 *   the longest ground wall facing the track gets a platform canopy along it, on posts, with a
 *   clock above.
 * - Measured tower (churches, town halls: walls standing well above the building's eave on a
 *   small plan): the type's kit tower is not added a second time; the tower walls get belfry
 *   openings under their top and a clock below them.
 */
import { canopyPart, clockPart } from './parts/extras.ts';
import type { PartEnv } from './parts/common.ts';
import type { Params } from './parts/common.ts';
import type { Layout, Opening } from './layout.ts';
import { at, type Basis, type P2, type P3 } from './mesh.ts';
import { storeyHeight, topMinOver, type Shell, type Wall } from './shell.ts';
import { stationRopeEnd } from '../transit/lift.ts';

const LIFTS = new Set(['cable_car', 'gondola', 'mixed_lift', 'chair_lift']);

/**
 * The rope of a lift ending at the station (relative to the building): the line's end point, the
 * plan direction the ropes leave in, the height they arrive at, the rope gauge and the carrier
 * (`hang`: rope to carrier floor, `width` across the line). From links.json (`inputs.rope`,
 * world/literal-links.ts: the lift's own end height, kept under the eave); without it, one is
 * made from the line's bearing for the wall facing it.
 */
export interface Rope {
  at: P2;
  dir: P2;
  y: number;
  gauge: number;
  hang: number;
  width: number;
  kind: string;
  /** Distance along the line from its end out to the station's wall (links.json), if known. */
  wallM?: number;
}

/** Clearance around the carriers and ropes in the portal (m), and above the ropes. */
const PORTAL_CLEAR_M = 0.6;
const ROPE_HEAD_M = 0.8;
/** The portal is cut up to the eave (a slot) when its head would come this close to the wall's top. */
const SLOT_M = 0.3;

export interface Portal {
  wall: Wall;
  rope: Rope;
  /** Opening on the wall (u, y). */
  u0: number;
  u1: number;
  y0: number;
  y1: number;
  /** Cut up to the eave. */
  slot: boolean;
  /** Hall depth behind the wall; the line crosses the wall's face at `cross` (distance along the line from its end, + outward). */
  depth: number;
  cross: number;
  /** Bull wheel centre: distance along the line from its end (negative: into the building). */
  wheel: number;
}

function ropeOf(walls: Wall[], shell: Shell, inputs: Record<string, unknown>): Rope | undefined {
  const r = inputs.rope as Partial<Rope> | undefined;
  if (r && Array.isArray(r.at) && Array.isArray(r.dir) && Number.isFinite(r.y)) {
    const wallM = Number(r.wallM);
    return { at: r.at as P2, dir: r.dir as P2, y: Number(r.y), gauge: Number(r.gauge) || 4.9, hang: Number(r.hang) || 4, width: Number(r.width) || 2.6, kind: String(r.kind ?? ''), ...(r.wallM !== null && r.wallM !== undefined && Number.isFinite(wallM) ? { wallM } : {}) };
  }
  const kind = String(inputs.lift ?? '');
  const bearing = Number(inputs.liftBearingDeg);
  if (!LIFTS.has(kind) || !Number.isFinite(bearing)) return undefined;
  const b = (bearing * Math.PI) / 180;
  // Local frame: x east, z south. The line leaves a valley station along the bearing and a
  // mountain station against it.
  const f: P2 = inputs.liftEnd === 'top' ? [-Math.sin(b), Math.cos(b)] : [Math.sin(b), -Math.cos(b)];
  const wall = walls
    .filter((w) => !w.party && w.len >= 4)
    .map((w) => ({ w, d: w.out[0] * f[0] + w.out[1] * f[1] }))
    .filter((c) => c.d > 0.5)
    .sort((p, q) => q.d - p.d)[0]?.w;
  if (!wall) return undefined;
  const chair = kind === 'chair_lift';
  const hang = chair ? 3.7 : 4.7;
  const y = Math.max(shell.baseY + hang + 0.4, Math.min(shell.baseY + 6, topMinOver(wall, 0, wall.len) - 1.1));
  const mid: P2 = [wall.a[0] + wall.dir[0] * (wall.len / 2), wall.a[1] + wall.dir[1] * (wall.len / 2)];
  return { at: [mid[0] + f[0] * 2, mid[1] + f[1] * 2], dir: f, y, gauge: 4.9, hang, width: chair ? 2.6 : 2, kind: chair ? 'chairlift' : 'gondola' };
}

/**
 * The portal of an aerialway station, sized and placed from its rope: on the wall the line crosses
 * where it leaves the building (the last crossing along the line, the wall facing it), wide enough
 * for both ropes and the carriers on them with PORTAL_CLEAR_M either side, from the carrier floor
 * (or the ground floor) to ROPE_HEAD_M above the ropes; where that comes within SLOT_M of the wall's
 * top the portal is cut up to the eave. The hall behind it is as deep as the measured roof covers
 * the line above the portal's head (up to 15 m, at least the wheel's size); the bull wheel stands
 * where the line ends if that is in the hall, else as near to it as the hall allows. The hall floor
 * is never below the terrain inside it. Undefined when the building is no station or the line meets no wall.
 */
export function aerialwayPortal(walls: Wall[], shell: Shell, inputs: Record<string, unknown>, roofAt: (x: number, z: number) => number | undefined, groundAt?: (x: number, z: number) => number): Portal | undefined {
  const rope = ropeOf(walls, shell, inputs);
  if (!rope) return undefined;
  const f = rope.dir, e = rope.at;
  // The wall the line leaves through: crossing inside the wall, facing the line, the farthest out.
  let best: { w: Wall; u: number; t: number; c: number } | undefined;
  for (const w of walls) {
    if (w.party || w.len < 2) continue;
    const c = w.out[0] * f[0] + w.out[1] * f[1];
    if (c < 0.3) continue;
    // e + t·f on the wall's plane: (e + t f − a)·out = 0.
    const t = -((e[0] - w.a[0]) * w.out[0] + (e[1] - w.a[1]) * w.out[1]) / c;
    const u = (e[0] + f[0] * t - w.a[0]) * w.dir[0] + (e[1] + f[1] * t - w.a[1]) * w.dir[1];
    if (u < 0 || u > w.len) continue;
    if (topMinOver(w, Math.max(0, u - 0.5), Math.min(w.len, u + 0.5)) < rope.y - 1.5) continue;
    if (!best || t > best.t) best = { w, u, t, c };
  }
  if (!best) return undefined;
  const { w: wall, u, t, c } = best;
  // Half width along the wall: the outer rope plus half a carrier, seen obliquely, and clearance.
  const half = (rope.gauge / 2 + rope.width / 2) / c + PORTAL_CLEAR_M;
  const u0 = Math.max(0.3, u - half), u1 = Math.min(wall.len - 0.3, u + half);
  if (u1 - u0 < 2.5) return undefined;
  const y0 = Math.max(shell.baseY, rope.y - rope.hang - 0.4);
  let y1 = rope.y + ROPE_HEAD_M;
  const top = topMinOver(wall, u0, u1);
  const slot = y1 > top - SLOT_M;
  if (slot) y1 = wall.topMax + 1;
  if (Math.min(y1, top) - y0 < 2.5) return undefined;
  // Hall: as deep as the measured roof covers the line behind the portal above the portal's head.
  const head = Math.min(y1, top);
  let depth = 0;
  for (let d = 1; d <= 15; d++) {
    const s = t - d / c, y = roofAt(e[0] + f[0] * s, e[1] + f[1] * s);
    if (y === undefined || y < head) break;
    depth = d;
  }
  const r = rope.gauge / 2;
  depth = Math.max(2 * r + 2, depth - 0.4);
  // The hall floor stands on the terrain inside it (the measured ground under a station on a slope).
  let floor = y0;
  if (groundAt)
    for (let i = 0; i <= 4; i++)
      for (let d = 0; d <= depth; d += 1) {
        const uu = u0 + ((u1 - u0) * i) / 4;
        floor = Math.max(floor, groundAt(wall.a[0] + wall.dir[0] * uu - wall.out[0] * d, wall.a[1] + wall.dir[1] * uu - wall.out[1] * d) + 0.05);
      }
  if (Math.min(y1, top) - floor < 2.5) return undefined;
  // In line distance from the line's end: the face at t, the back of the hall at t − depth / c.
  // The wheel stands where the line ends if that is in the hall, else as near to it as the hall allows.
  const back = t - depth / c + r + 0.3, front = t - r - 1.0;
  const wheel = Math.min(front, Math.max(back, 0));
  return { wall, rope, u0, u1, y0: floor, y1, slot, depth, cross: t, wheel };
}

/** Openings of the layout the portal leaves room for. */
export function clearPortal(layout: Layout, p: Portal): void {
  layout.openings = layout.openings.filter((o: Opening) => o.wall !== p.wall || o.spot.u + o.spot.w / 2 < p.u0 - 0.3 || o.spot.u - o.spot.w / 2 > p.u1 + 0.3 || (!p.slot && o.spot.y > p.y1 + 0.4));
}

/** The hole in the wall (u, y outline). */
export function portalOutline(p: Portal): P2[] {
  return [[p.u0, p.y0], [p.u1, p.y0], [p.u1, p.y1], [p.u0, p.y1]];
}

/**
 * Hall recess, platform at the carrier floor, lintel, the bull wheel at rope height, the ropes from
 * the wheel to the line's end where that lies outside the hall (the lift draws them from there on)
 * and a carrier waiting at the platform.
 */
export function buildPortal(env: PartEnv, p: Portal, wallTop: number): void {
  const { out, mats, lod } = env;
  const b = p.wall.basis, rope = p.rope;
  const y1 = Math.min(p.y1, wallTop), y0 = p.y0, d = -p.depth;
  const P = (u: number, y: number, w: number): P3 => at(b, u, y, w);
  const concrete = mats.plain('stone', 0.9);
  const inner = mats.dark;
  // Reveals and the hall: sides, ceiling, back wall, floor.
  // (Also into the study's seal collector: the lining that closes the hole.)
  for (const o of env.seal ? [out, env.seal] : [out]) {
    o.quad(concrete, P(p.u0, y0, 0), P(p.u0, y0, d), P(p.u0, y1, d), P(p.u0, y1, 0));
    o.quad(concrete, P(p.u1, y0, d), P(p.u1, y0, 0), P(p.u1, y1, 0), P(p.u1, y1, d));
    o.quad(inner, P(p.u0, y1, 0), P(p.u0, y1, d), P(p.u1, y1, d), P(p.u1, y1, 0));
    o.quad(inner, P(p.u0, y0, d), P(p.u1, y0, d), P(p.u1, y1, d), P(p.u0, y1, d));
    o.quad(concrete, P(p.u0, y0, 0), P(p.u1, y0, 0), P(p.u1, y0, d), P(p.u0, y0, d));
  }
  const accent = mats.plain('accent', 0.6);
  if (!p.slot) out.box(accent, b, (p.u0 + p.u1) / 2, y1 + 0.3, 0.12, p.u1 - p.u0 + 0.8, 0.6, 0.24);
  // Platform: the carrier floor, across the hall.
  const floor = Math.max(y0, rope.y - rope.hang);
  if (floor - y0 > 0.05) out.box(concrete, b, (p.u0 + p.u1) / 2, (y0 + floor) / 2, d / 2, p.u1 - p.u0, floor - y0, -d - 0.2);
  if (lod >= 2) return;
  // The line's frame: x along the line (outward), z across it, origin at its end.
  const f = rope.dir, n: P2 = [-f[1], f[0]];
  const L = { o: [rope.at[0], 0, rope.at[1]] as P3, x: [f[0], 0, f[1]] as P3, y: [0, 1, 0] as P3, z: [n[0], 0, n[1]] as P3 };
  const r = rope.gauge / 2, steel = mats.metal;
  // Bull wheel, horizontal at rope height, on its drive post from the hall floor.
  out.prism(steel, { ...L, o: at(L, p.wheel, 0, 0) }, 0, rope.y - 0.12, 0, r, r, 0.24, lod === 0 ? 24 : 12);
  out.prism(inner, { ...L, o: at(L, p.wheel, 0, 0) }, 0, floor, 0, 0.35, 0.35, rope.y - 0.12 - floor, 8);
  // Ropes from the wheel to the line's end (when the end lies outward of the wheel).
  if (p.wheel < -0.05) for (const k of [-1, 1]) out.beam(steel, at(L, p.wheel, rope.y, k * r), at(L, 0, rope.y, k * r), 0.045);
  // A carrier waiting on one rope between the wheel and the portal.
  const s = (p.wheel + p.cross) / 2, k = -r;
  if (rope.kind === 'chairlift') {
    out.beam(steel, at(L, s, rope.y, k), at(L, s, floor + 1.0, k), 0.05);
    out.box(accent, L, s, floor + 0.55, k, 0.55, 0.1, Math.min(2.4, rope.width));
    out.box(accent, L, s - 0.25, floor + 0.9, k, 0.08, 0.6, Math.min(2.4, rope.width));
  } else {
    const ch = Math.min(2.9, rope.hang * 0.5), cl = Math.min(Math.max(2, rope.width * 1.6), p.cross - p.wheel - r - 0.5);
    if (cl > 1.2) {
      out.beam(steel, at(L, s, rope.y, k), at(L, s, floor + ch, k), 0.06);
      out.box(accent, L, s, floor + 0.15 + ch / 2, k, cl, ch, rope.width * 0.9);
      out.box(mats.glass, L, s, floor + 0.15 + ch * 0.62, k, cl + 0.02, ch * 0.4, rope.width * 0.9 + 0.02);
    }
  }
}

/*
 * Study step 3 (round 8): the station end of a lift on the measured shape, after A's cable station
 * (gpt/industry.ts `cableStation`) and the lift's own terminal (transit/parts/lift-gear.ts).
 * - Cable systems (aerial tramway, gondola, chairlift) whose wall takes it: a hall mouth, an open,
 *   dark opening (no glass, no frame) with the cabin deck, the track rails and the bull wheel inside,
 *   the rope deck carrying the ropes out to where the lift's ropes end (`stationRopeEnd`: half the
 *   gauge and ROPE_DECK_M beyond the wall), and a short roof hood where the eave is close above it.
 * - Surface lifts (T-bar), and cable systems whose wall cannot take a mouth: an open drive frame
 *   outside the wall, the horizontal bull wheel where the lift's ropes end, on a deck under a canopy.
 * The line's first tower outside the station is the lift's (transit/lift.ts, STATION_TOWER_M).
 */

/** Cable systems: their ropes run into the station through a hall mouth. */
const CABLE = new Set(['aerial-tramway', 'gondola', 'chairlift']);
/** The hood over the mouth: this deep, where the eave is within HOOD_REACH_M above the mouth's head. */
const HOOD_M = 1.8;
const HOOD_REACH_M = 3;
/** A's cable station colours: bull wheel, drive, hall in shadow, hall walls, iron. */
const WHEEL = '#c98f2a', DRIVE = '#4f6f5e', SHADOW = '#1b1e20', HALL = '#3a3e40', IRON = '#3d4346';
/** A waiting carrier rides on the lane's rail at most this far above the rope. */
const CARRIER_LIFT_M = 0.7;
/** The carrier waiting in the hall: the lift system's catalogue part and its length along the rope. */
const CARRIERS: Record<string, { id: string; len: number }> = {
  'aerial-tramway': { id: 'parts/rail/lift-cabin-aerial', len: 6.3 },
  gondola: { id: 'parts/rail/lift-cabin-gondola', len: 2.4 },
  chairlift: { id: 'parts/rail/lift-chair', len: 1 },
};

/** Where a lift ends at its station building, and how the station takes the ropes. */
export interface StationEnd {
  rope: Rope;
  /** The wall the line crosses where it leaves the building, the crossing along it (u), the line distance from its end out to it, and the cosine between line and wall normal. */
  wall: Wall;
  u: number;
  cross: number;
  c: number;
  /** Line distance from its end to where the lift's ropes end (rope deck's end, or the outdoor wheel's centre). */
  deck: number;
  /** The hall mouth (cable systems whose wall takes it). */
  mouth?: Portal;
}

/** The station end of a lift ending at this building (undefined: no lift, or the line meets no wall). */
export function stationEnd(walls: Wall[], shell: Shell, inputs: Record<string, unknown>, roofAt: (x: number, z: number) => number | undefined, groundAt?: (x: number, z: number) => number): StationEnd | undefined {
  const rope = ropeOf(walls, shell, inputs);
  if (!rope) return undefined;
  const f = rope.dir, e = rope.at;
  let best: { w: Wall; u: number; t: number; c: number } | undefined;
  for (const w of walls) {
    if (w.party || w.len < 2) continue;
    const c = w.out[0] * f[0] + w.out[1] * f[1];
    if (c < 0.3) continue;
    const t = -((e[0] - w.a[0]) * w.out[0] + (e[1] - w.a[1]) * w.out[1]) / c;
    const u = (e[0] + f[0] * t - w.a[0]) * w.dir[0] + (e[1] + f[1] * t - w.a[1]) * w.dir[1];
    if (u < 0 || u > w.len) continue;
    if (!best || t > best.t) best = { w, u, t, c };
  }
  if (!best) return undefined;
  const deck = stationRopeEnd(rope.wallM ?? best.t, rope.gauge);
  const m = CABLE.has(rope.kind) ? aerialwayPortal(walls, shell, inputs, roofAt, groundAt) : undefined;
  // A mouth only where both lanes pass through it with LANE_CLEAR_M either side (a mouth narrowed
  // by a short wall would put one rope through the wall beside it): else the outdoor frame.
  const mouth = m && lanesThrough(m) ? m : undefined;
  return { rope, wall: best.w, u: best.u, cross: best.t, c: best.c, deck, mouth };
}

/** Clearance between a lane's rope and the mouth's sides where it crosses the wall. */
const LANE_CLEAR_M = 0.3;
function lanesThrough(m: Portal): boolean {
  const { rope, wall } = m, f = rope.dir, n: P2 = [-f[1], f[0]], c = wall.out[0] * f[0] + wall.out[1] * f[1];
  return [-1, 1].every((k) => {
    const p: P2 = [rope.at[0] + n[0] * k * (rope.gauge / 2), rope.at[1] + n[1] * k * (rope.gauge / 2)];
    const t = -((p[0] - wall.a[0]) * wall.out[0] + (p[1] - wall.a[1]) * wall.out[1]) / c;
    const u = (p[0] + f[0] * t - wall.a[0]) * wall.dir[0] + (p[1] + f[1] * t - wall.a[1]) * wall.dir[1];
    return u >= m.u0 + LANE_CLEAR_M && u <= m.u1 - LANE_CLEAR_M;
  });
}

/** The line's frame: x along the line (outward), y up, z across, origin at the line's end. */
function lineFrame(rope: Rope): Basis {
  const f = rope.dir;
  return { o: [rope.at[0], 0, rope.at[1]], x: [f[0], 0, f[1]], y: [0, 1, 0], z: [-f[1], 0, f[0]] };
}

/** The mouth gets a hood: cut up to the eave, or the eave within HOOD_REACH_M above its head (`wallTop`: the wall's top over it). */
export function mouthHood(m: Portal, wallTop: number): boolean {
  return m.slot || wallTop - Math.min(m.y1, wallTop) <= HOOD_REACH_M;
}

/** Openings the station leaves room for: in front of the frame or under the mouth's deck and hood. */
export function clearStation(layout: Layout, st: StationEnd, wallTop: number): void {
  const m = st.mouth;
  if (m) {
    // Under the hood (or up to the deck beams over the mouth's head): no window right over the mouth.
    const hood = mouthHood(m, wallTop);
    const upTo = hood ? Infinity : m.y1 + 1.5;
    layout.openings = layout.openings.filter((o) => o.wall !== m.wall || o.spot.u + o.spot.w / 2 < m.u0 - 0.3 || o.spot.u - o.spot.w / 2 > m.u1 + 0.3 || o.spot.y > upTo);
    return;
  }
  const r = st.rope.gauge / 2, half = (r + 0.8) / st.c;
  layout.openings = layout.openings.filter((o) => o.wall !== st.wall || o.spot.u + o.spot.w / 2 < st.u - half || o.spot.u - o.spot.w / 2 > st.u + half || o.spot.y > st.rope.y + 2.2);
}

/** A horizontal wheel: rim, spokes, hub (A's bull wheel). */
function bullWheel(env: PartEnv, L: Basis, s: number, y: number, r: number): void {
  const { out, mats, lod } = env;
  const wheel = mats.kit.plain(WHEEL, { roughness: 0.5, metalness: 0.4 }), iron = mats.kit.plain(IRON, { roughness: 0.6, metalness: 0.4 });
  const n = lod === 0 ? 32 : 16;
  const p = (a: number, rr: number): P3 => at(L, s + Math.cos(a) * rr, y, Math.sin(a) * rr);
  for (let i = 0; i < n; i++) out.beam(wheel, p((i / n) * 2 * Math.PI, r), p(((i + 1) / n) * 2 * Math.PI, r), 0.22);
  const spokes = lod === 0 ? 8 : 4;
  for (let i = 0; i < spokes; i++) out.beam(wheel, p((i / spokes) * 2 * Math.PI, 0.5), p((i / spokes) * 2 * Math.PI, r), 0.12);
  out.prism(iron, L, s, y - 0.25, 0, 0.55, 0.55, 0.5, lod === 0 ? 12 : 8);
}

/**
 * The hall mouth on the measured wall (basis `b`, the hole's own plane): the hole's lining in shadow
 * (into the seal too: it closes the hole), the cabin deck at the carrier floor, a rail per lane
 * from the hall's back out to the rope deck's end, hung from the ceiling inside and carrying the
 * rope shoes outside, the bull wheel with its drive at the back, the ropes from the deck's end to
 * the wheel (and the aerial tramway's track ropes to their anchors), and the hood. Returns where
 * a carrier waits (catalogue part, point, direction), if one fits in the hall.
 */
export function buildMouth(env: PartEnv, st: StationEnd, b: Basis, wallTop: number): { id: string; at: P3; dir: P2 } | undefined {
  const p = st.mouth!, rope = p.rope, { out, mats, lod } = env;
  const kit = mats.kit;
  const shadow = kit.plain(SHADOW, { roughness: 0.95 }), hall = kit.plain(HALL, { roughness: 0.9 });
  const iron = kit.plain(IRON, { roughness: 0.6, metalness: 0.4 }), steel = mats.metal;
  const y1 = Math.min(p.y1, wallTop), y0 = p.y0, d = -p.depth;
  const P = (u: number, y: number, w: number): P3 => at(b, u, y, w);
  for (const o of env.seal ? [out, env.seal] : [out]) {
    o.quad(hall, P(p.u0, y0, 0), P(p.u0, y0, d), P(p.u0, y1, d), P(p.u0, y1, 0));
    o.quad(hall, P(p.u1, y0, d), P(p.u1, y0, 0), P(p.u1, y1, 0), P(p.u1, y1, d));
    o.quad(shadow, P(p.u0, y1, 0), P(p.u0, y1, d), P(p.u1, y1, d), P(p.u1, y1, 0));
    o.quad(shadow, P(p.u0, y0, d), P(p.u1, y0, d), P(p.u1, y1, d), P(p.u0, y1, d));
    o.quad(hall, P(p.u0, y0, 0), P(p.u1, y0, 0), P(p.u1, y0, d), P(p.u0, y0, d));
  }
  // The cabin deck: the carrier floor across the hall.
  const floor = Math.max(y0, rope.y - rope.hang);
  if (floor - y0 > 0.05) out.box(hall, b, (p.u0 + p.u1) / 2, (y0 + floor) / 2, d / 2, p.u1 - p.u0, floor - y0, -d - 0.1);
  // The hood: the roof reaching out over the mouth and the rope deck, its fascia in the accent colour (A's band).
  if (mouthHood(p, wallTop)) {
    const w = p.u1 - p.u0 + 1.2, um = (p.u0 + p.u1) / 2;
    out.box(mats.roof, b, um, wallTop - 0.15, HOOD_M / 2, w, 0.3, HOOD_M);
    out.box(mats.plain('accent', 0.6), b, um, wallTop - 0.55, HOOD_M - 0.08, w, 0.8, 0.16);
  }
  const L = lineFrame(rope), r = rope.gauge / 2, back = p.cross - p.depth / st.c;
  // Rails per lane, from the hall's back out to the deck's end: hung from the ceiling inside, the
  // rope shoes under them at the deck's end, a cross beam there.
  const ry = rope.y + 0.5;
  for (const k of [-1, 1]) {
    out.beam(iron, at(L, back + 0.4, ry, k * r), at(L, st.deck, ry, k * r), 0.25);
    if (lod <= 1) {
      for (let s = back + 1; s < p.cross - 0.5; s += 3) out.beam(iron, at(L, s, ry, k * r), at(L, s, y1 - 0.05, k * r), 0.1);
      out.box(steel, L, st.deck - 0.8, rope.y + 0.2, k * r, 1.6, 0.14, 0.3);
      out.beam(iron, at(L, st.deck - 0.8, ry, k * r), at(L, st.deck - 0.8, rope.y + 0.27, k * r), 0.08);
    }
  }
  out.beam(iron, at(L, st.deck - 0.1, ry, -r - 0.3), at(L, st.deck - 0.1, ry, r + 0.3), 0.25);
  // The deck's outer part is cantilevered: cross beams every 2 m, and a tie from each rail's end up
  // to the wall over the mouth (where the wall reaches high enough).
  const n: P2 = [-rope.dir[1], rope.dir[0]], out2 = p.wall.out, c = st.c;
  const wallAt = (z: number) => p.cross - (z * (n[0] * out2[0] + n[1] * out2[1])) / c;
  for (let s = p.cross + 2; s < st.deck - 0.6; s += 2) out.beam(iron, at(L, s, ry, -r - 0.3), at(L, s, ry, r + 0.3), 0.16);
  const tieY = Math.min(wallTop - 0.3, ry + 0.6 + (st.deck - p.cross) * 0.45);
  if (st.deck - p.cross > 1.5 && tieY > y1 + 0.3)
    for (const k of [-1, 1]) out.beam(iron, at(L, st.deck - 0.3, ry + 0.1, k * r), at(L, wallAt(k * r) + 0.1, tieY, k * r), 0.14);
  if (lod >= 2) return undefined;
  // The bull wheel at rope height with its drive post, the drive above it where the hall is high enough.
  bullWheel(env, L, p.wheel, rope.y, r);
  out.prism(iron, L, p.wheel, floor, 0, 0.35, 0.35, rope.y - 0.25 - floor, 8);
  if (y1 - rope.y > 2) out.box(kit.plain(DRIVE, { roughness: 0.7 }), L, p.wheel, rope.y + 1.1, 0, 1.4, 1.0, 1.4);
  // Ropes from the deck's end (where the lift's end) to the wheel; the track ropes to their anchors at the back.
  for (const k of [-1, 1]) {
    out.beam(mats.dark, at(L, p.wheel, rope.y, k * r), at(L, st.deck, rope.y, k * r), 0.05);
    if (rope.kind === 'aerial-tramway') {
      out.beam(steel, at(L, back + 0.6, rope.y + 0.24, k * r), at(L, st.deck, rope.y + 0.24, k * r), 0.06);
      out.box(iron, L, back + 0.5, rope.y + 0.24, k * r, 0.6, 0.8, 0.8);
    }
  }
  // A carrier waiting on one lane between the wheel and the deck's end, its floor on the cabin deck
  // (on the rail, up to CARRIER_LIFT_M above the rope where the hall floor stands higher).
  const car = CARRIERS[rope.kind];
  const cy = Math.max(rope.y, y0 + rope.hang + 0.05);
  if (!car || cy > rope.y + CARRIER_LIFT_M) return undefined;
  const lo = p.wheel + car.len / 2 + 0.3, hi = Math.min(p.cross + car.len * 0.2, st.deck - car.len / 2);
  if (lo > hi) return undefined;
  return { id: car.id, at: at(L, (lo + hi) / 2, cy, -r), dir: rope.dir };
}

/**
 * The outdoor drive frame (surface lifts; cable systems whose wall takes no mouth): the horizontal
 * bull wheel centred where the lift's ropes end, a deck under it on posts from the terrain, the
 * drive on the hub and a canopy over it where the station's own roof does not already cover it.
 */
export function buildWheelFrame(env: PartEnv, st: StationEnd, shell: Shell, roofAt: (x: number, z: number) => number | undefined, groundAt?: (x: number, z: number) => number): void {
  const { out, mats, lod } = env;
  const rope = st.rope, L = lineFrame(rope), r = rope.gauge / 2;
  const iron = mats.kit.plain(IRON, { roughness: 0.6, metalness: 0.4 }), steel = mats.metal;
  const s0 = Math.max(st.cross + 0.3, st.deck - r - 0.8), s1 = st.deck + r + 0.6, half = r + 0.5;
  const yD = rope.y - 0.55, yR = rope.y + 1.6;
  const g = (s: number, z: number) => {
    const q = at(L, s, 0, z);
    return groundAt ? groundAt(q[0], q[2]) : shell.baseY;
  };
  // Deck (grating) under the wheel, on four posts.
  out.box(steel, L, (s0 + s1) / 2, yD, 0, s1 - s0, 0.12, 2 * half);
  const roofed = [s0, (s0 + s1) / 2, s1].some((s) => [-half, 0, half].some((z) => {
    const q = at(L, s, 0, z), y = roofAt(q[0], q[2]);
    return y !== undefined && y < yR + 0.6;
  }));
  for (const s of [s0 + 0.15, s1 - 0.15]) for (const z of [-half + 0.15, half - 0.15]) {
    const foot = g(s, z), top = roofed ? yD : yR;
    if (top - foot > 0.1) out.box(steel, L, s, (foot + top) / 2, z, 0.22, top - foot, 0.22);
  }
  if (!roofed) out.box(mats.kit.plain(IRON, { roughness: 0.5 }), L, (s0 + s1) / 2, yR + 0.12, 0, s1 - s0 + 0.6, 0.25, 2 * half + 0.6);
  if (lod >= 2) {
    out.prism(iron, L, st.deck, rope.y - 0.15, 0, r + 0.15, r + 0.15, 0.3, 12);
    return;
  }
  bullWheel(env, L, st.deck, rope.y, r);
  out.prism(iron, L, st.deck, yD, 0, 0.3, 0.3, rope.y - 0.25 - yD, 8);
  if (!roofed) out.box(mats.kit.plain(DRIVE, { roughness: 0.7 }), L, st.deck, rope.y + 0.7, 0, 1.2, 0.8, 1.2);
}

/** A face whose top rises more than this times its width is a spire face, not a tower wall. */
const SPIRE_RISE = 1.5;

/**
 * Walls of a measured tower: standing 6 m above the eave, narrow, at least three of them; or, for a
 * building that is a tower itself (plan at most 12 m across, 15 m high and twice as high as
 * wide), its walls reaching above 60 % of its height. Level and gabled tops count (a belfry storey
 * often has a gable on each face); the steep faces of a spire do not.
 */
export function towerWalls(walls: Wall[], shell: Shell): Wall[] {
  walls = walls.filter((w) => w.topMax - w.topMin <= SPIRE_RISE * w.len);
  const tall = walls.filter((w) => w.topMin > shell.eave + 6 && w.len >= 2 && w.len <= 10);
  if (tall.length >= 3) return tall;
  if (!walls.length) return [];
  const xs = walls.flatMap((w) => [w.a[0], w.b[0]]), zs = walls.flatMap((w) => [w.a[1], w.b[1]]);
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
  const height = Math.max(...walls.map((w) => w.topMin));
  if (span > 12 || height < 15 || height < 2 * span) return [];
  const shaft = walls.filter((w) => w.len >= 2 && w.topMin >= 0.6 * height);
  return shaft.length >= 2 ? shaft : [];
}

/**
 * Belfry openings under the tower's top and a clock below them, on each tower wall, within the
 * wall's measured height (`bottomOf`: its bottom line's highest point) and only where nothing of
 * the building stands in front of it (`inside`: the measured solid; a shaft inside a wider
 * belfry storey keeps no hidden openings). A wall whose top is covered gets the clock just under
 * what covers it.
 */
export function towerDetails(env: PartEnv, layout: Layout, tower: Wall[], window: Params, bottomOf: (w: Wall) => number, inside: (x: number, y: number, z: number) => boolean): number {
  let made = 0;
  for (const w of tower) {
    const u = w.len / 2, bw = Math.min(1.3, w.len * 0.3);
    const top = topMinOver(w, u - bw / 2 - 0.2, u + bw / 2 + 0.2), bottom = bottomOf(w) + 0.3;
    const covered = (y: number) => {
      const p = at(w.basis, u, y, 0.25);
      return inside(p[0], p[1], p[2]);
    };
    let visible = top;
    while (visible > bottom && covered(visible - 0.25)) visible -= 0.5;
    const r = Math.min(0.9, w.len * 0.17);
    let clockY = visible - r - 0.5;
    const bh = Math.min(2.2, w.len * 0.5, top - 0.8 - bottom);
    if (visible === top && bh >= 1) {
      const y = top - 0.8 - bh;
      layout.openings = layout.openings.filter((o) => o.wall !== w || o.spot.y + o.spot.h < y - 2.6);
      layout.openings.push({ wall: w, kind: 'belfry', spot: { basis: w.basis, u, y, w: bw, h: bh }, params: { ...window, arch: true, splayM: 0, surround: 'none' }, row: 9, shutters: false, flowerBox: false });
      made++;
      clockY = y - r - 0.6;
    }
    if (env.lod <= 1 && clockY - r > bottom) clockPart(env, w.basis, u, clockY, r);
  }
  return made;
}

/**
 * What a shop POI's ensemble covers on the wall (assets/props/shopfront/generic: up to 3.6 m wide,
 * its fascia centred 3.1 m above the point, 0.5 m tall, the blade sign 0.3 m beyond its side): half
 * width and height above the point, with a margin. Openings reaching into it would show as
 * fragments behind the sign and the awning.
 */
const SHOPFRONT_HALF_M = 2.1;
const SHOPFRONT_TOP_M = 3.6;
/** The shop window cut behind the ensemble: inside the ensemble's own window frame (2.2 m wide, from 0.45 m up). */
const SHOP_WINDOW_W = 2.2;
const SHOP_WINDOW_Y = 0.45;

/**
 * Shop windows behind the shop POIs on the facade (`points`: [x, z] or [x, z, y] relative to the
 * building, y the ground the ensemble stands on): on the nearest ground wall within 1.2 m, every
 * opening reaching into what the ensemble covers (SHOPFRONT_HALF_M either side, up to
 * SHOPFRONT_TOP_M) is replaced by one shop window behind the ensemble's own. Returns how many were placed.
 */
export function shopFronts(layout: Layout, walls: Wall[], shell: Shell, points: unknown, shop: Params): number {
  if (!Array.isArray(points)) return 0;
  let made = 0;
  for (const pt of points) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const [x, z] = pt as [number, number];
    const ground = typeof pt[2] === 'number' && Number.isFinite(pt[2]) ? Math.max(shell.baseY, pt[2] as number) : shell.baseY;
    let best: { w: Wall; u: number; d: number } | undefined;
    for (const w of walls) {
      if (w.party || w.len < 2.4) continue;
      const u = (x - w.a[0]) * w.dir[0] + (z - w.a[1]) * w.dir[1];
      const d = Math.abs((x - w.a[0]) * w.out[0] + (z - w.a[1]) * w.out[1]);
      if (u < 0 || u > w.len || d > 1.2) continue;
      if (!best || d < best.d) best = { w, u, d };
    }
    if (!best) continue;
    const { w } = best;
    // The covered zone follows the POI; the window stays on the wall.
    const width = Math.min(SHOP_WINDOW_W, w.len - 0.6), u = Math.min(w.len - width / 2 - 0.3, Math.max(width / 2 + 0.3, best.u));
    const y = ground + SHOP_WINDOW_Y, h = Math.min(2.3, storeyHeight(shell, 0) - 0.8);
    layout.openings = layout.openings.filter((o) => o.wall !== w || o.spot.y > ground + SHOPFRONT_TOP_M || o.spot.y + o.spot.h < ground || o.spot.u + o.spot.w / 2 < best.u - SHOPFRONT_HALF_M || o.spot.u - o.spot.w / 2 > best.u + SHOPFRONT_HALF_M);
    if (y + h > topMinOver(w, u - width / 2, u + width / 2) - 0.3) continue;
    layout.openings.push({ wall: w, kind: 'shop', spot: { basis: w.basis, u, y, w: width, h }, params: { ...shop, poi: true }, row: 0, shutters: false, flowerBox: false });
    made++;
  }
  return made;
}

/** The platform wall of a station: the longest ground wall (6 m or more) facing the track within 30 m. */
export function platformWall(walls: Wall[], railAt: unknown): Wall | undefined {
  if (!Array.isArray(railAt) || railAt.length < 2) return undefined;
  const [x, z] = railAt as [number, number];
  return walls
    .filter((w) => !w.party && w.len >= 6)
    .filter((w) => {
      const mx = (w.a[0] + w.b[0]) / 2, mz = (w.a[1] + w.b[1]) / 2, d = Math.hypot(x - mx, z - mz) || 1;
      return ((x - mx) * w.out[0] + (z - mz) * w.out[1]) / d > 0.6 && d < 30;
    })
    .sort((p, q) => q.len - p.len)[0];
}

/**
 * Height of the platform canopy: the ground storey's height above the platform's floor. `floor`: the
 * terrain on the platform side (a station on a slope has its platform at an upper storey), never
 * below the building's ground floor.
 */
export function platformY(shell: Shell, floor = shell.baseY): number {
  return Math.max(shell.baseY, floor) + Math.min(3.4, storeyHeight(shell, 0) - 0.2);
}

/** Terrain in front of the platform wall: the median 1.5 m out, along the whole wall. */
export function platformFloor(w: Wall, groundAt: (x: number, z: number) => number): number {
  const ys: number[] = [];
  for (let u = 0.5; u < w.len; u += 1) ys.push(groundAt(w.a[0] + w.dir[0] * u + w.out[0] * 1.5, w.a[1] + w.dir[1] * u + w.out[1] * 1.5));
  ys.sort((p, q) => p - q);
  return ys[Math.floor(ys.length / 2)] ?? 0;
}

/** Canopy depth: CANOPY_DEPTH_M, less where the track (its centre line at `railAt`) is closer to the wall. */
const CANOPY_DEPTH_M = 3.5;
const CANOPY_MIN_DEPTH_M = 1.5;
/** Clear space from the track's centre line to the canopy's edge and posts. */
const TRACK_CLEAR_M = 2;
export function platformDepth(w: Wall, railAt: unknown): number {
  if (!Array.isArray(railAt) || railAt.length < 2) return CANOPY_DEPTH_M;
  const [x, z] = railAt as [number, number];
  const gap = (x - w.a[0]) * w.out[0] + (z - w.a[1]) * w.out[1];
  return Math.max(CANOPY_MIN_DEPTH_M, Math.min(CANOPY_DEPTH_M, gap - TRACK_CLEAR_M));
}

/**
 * Platform canopy along the wall (`d` deep, 3.5 m by default, on posts every 6 m) and a clock above it. `basis`:
 * the measured face's own plane (study step 3), else the wall's frame; `span`: the part of the wall
 * it runs along; `groundAt`: the terrain under the posts (else the ground floor); `y`: its height.
 */
export function buildPlatform(env: PartEnv, w: Wall, shell: Shell, basis = w.basis, span: [number, number] = [0, w.len], groundAt?: (x: number, z: number) => number, y = platformY(shell), d = CANOPY_DEPTH_M): void {
  const [s0, s1] = span, len = s1 - s0, mid = (s0 + s1) / 2;
  canopyPart(env, { depthM: d, colour: 'light' }, basis, mid, y, len);
  const n = Math.max(1, Math.round(len / 6));
  if (env.lod <= 1)
    for (let k = 0; k <= n; k++) {
      const u = s0 + 0.3 + ((len - 0.6) * k) / n;
      const foot = at(basis, u, 0, d - 0.3);
      const g = groundAt ? Math.min(y - 0.5, groundAt(foot[0], foot[2])) : shell.baseY;
      env.out.prism(env.mats.metal, basis, u, g, d - 0.3, 0.08, 0.08, y - g, env.lod === 0 ? 8 : 4, false);
    }
  const r = 0.5;
  if (topMinOver(w, mid - 1, mid + 1) > y + 2 * r + 0.8) clockPart(env, basis, mid, y + r + 0.5, r);
}
