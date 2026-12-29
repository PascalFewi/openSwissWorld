/**
 * Road cross-section profiles (kind `road-profile`): one generator for every road class, from the
 * motorway to the alpine route. The YAML says what the cross-section is made of; this file lays it
 * along the mapped centreline (`ctx.anchor`, a line or path) or, in the showroom, along the default
 * S-curve, or the special showroom geometries GPT designed: hairpins (pass road), a four-arm
 * roundabout and a flight of steps.
 *
 * Order across, from the centre outwards on each side:
 *   median → carriageway (lanes, markings) → shoulder → kerb component (kerb + sidewalk)
 *   → extra components (cycle track, parking) → verge → ditch component → roadside assets.
 *
 * Ported from GPT chapter 05A (`main.js` build(), `route.mjs`): widths, line positions, dash
 * lengths, shoulders, posts, parapets, the roundabout and the steps. Houses, trees and terrain of
 * GPT's showroom are left to their own domains.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Generator, Lod, Vec2 } from '../../core/generator.ts';
import { seedFor } from '../../core/random.ts';
import { Kit, Materials, num, PAINT, Path, rect, sizeOf, STEP, tryBuild } from './common.ts';
import { componentWidth, drawComponent } from './component.ts';
import { paintMarking } from './marking.ts';
import { drawScenery } from './scenery.ts';
import { Study } from './study.ts';
import { drawSurface } from './surface.ts';

type Sides = 'both' | 'left' | 'right';

interface Ref {
  component: string;
  sides?: Sides;
}

interface RoadsideRow {
  asset: string;
  everyM?: number;
  offsetM?: number;
  side?: Sides;
  continuous?: boolean;
  maxLod?: number;
}

export interface Profile {
  widthM: number;
  lanes?: number;
  oneway?: boolean;
  surface?: string;
  surfaceTint?: string;
  /** Texture scale of the running surface on this profile (GPT 05A layer repeat); default: the surface's. */
  surfaceScale?: number;
  gradePct?: number;
  edgeWiggleM?: number;
  raiseM?: number;
  tracks?: { gaugeM: number; widthM: number; colour?: string; material?: string; centre?: { widthM: number; colour?: string; material?: string; dashM?: number; gapM?: number } };
  markings?: {
    centre?: string;
    edge?: string;
    lane?: string;
    edgeInsetM?: number;
    hardShoulderM?: number;
    symbols?: Array<{ marking: string; offsetM: number }>;
  };
  median?: { widthM: number; heightM?: number; material?: string; colour?: string };
  shoulder?: { widthM: number; surface?: string };
  kerb?: Ref;
  sidewalk?: { widthM: number; sides?: Sides };
  extras?: Array<{ component: string; side?: Sides }>;
  verge?: { widthM: number; surface?: string };
  ditch?: Ref;
  steps?: { treadM: number; riseM: number; flight: number; landingTreads: number; handrail?: boolean };
  roadside?: RoadsideRow[];
  preview?: Record<string, unknown>;
}

const signs = (sides: Sides | undefined): number[] => (sides === 'left' ? [1] : sides === 'right' ? [-1] : [1, -1]);

export interface DrawOptions {
  lod: Lod;
  /** Markings are drawn only between these stations (junction mouths stay clear). */
  markFrom?: number;
  markTo?: number;
  roadside?: boolean;
  /** Showroom ground beyond the outermost element. */
  ground?: boolean;
  /** Side elements narrowed or left out where they would lie on another carriageway. */
  sideReach?: SideReach;
}

/** Height of a flight of steps at distance s (GPT `stepY`, generalised). */
export function stepHeight(s: number, st: NonNullable<Profile['steps']>): number {
  const per = st.flight + st.landingTreads;
  const k = Math.floor(s / st.treadM + 1e-5);
  const q = Math.floor(k / per);
  return (q * st.flight + Math.min(st.flight, k - q * per)) * st.riseM;
}

/** The carriageway, with optional ragged edges for trails (GPT `wiggle`). */
function drawCarriageway(kit: Kit, mats: Materials, ctx: BuildContext, p: Profile, path: Path, lod: Lod): void {
  const half = p.widthM / 2;
  const surfaceEntry = p.surface ? ctx.catalogue.entries.get(p.surface) : undefined;
  const wiggle = p.edgeWiggleM ?? 0;
  const raise = p.raiseM ?? 0;
  drawTracks(kit, mats, p, path, lod);
  if (!wiggle || lod > 1) {
    // Without a kerb the edge crumbles onto the shoulder or verge (the road shader's ragged edge).
    drawSurface(kit, mats, p.surface, surfaceEntry, path, -half, half, raise, lod, 0, path.length, p.surfaceTint, p.surfaceScale, true, !p.kerb && !raise && lod <= 1);
    if (raise > 0) for (const k of [-1, 1]) kit.sheet(mats.lib('materials/road/cobbles', '#bbb7ac')).sweep(path, rect(k * half - 0.12, k * half + 0.12, -0.05, raise + 0.01), 0, path.length, STEP[lod]!);
    return;
  }
  const sheet = kit.sheet(mats.surface(p.surface, undefined, undefined, p.surfaceTint, p.surfaceScale));
  const w = (s: number) => wiggle * (0.55 * Math.sin(s * 2.13) + 0.45 * Math.sin(s * 3.9));
  const st = path.stations(0, path.length, STEP[lod]! / 3);
  for (let i = 1; i < st.length; i++) {
    const a = st[i - 1]!, b = st[i]!;
    sheet.quad(path.at(a, -half - w(a)), path.at(b, -half - w(b)), path.at(b, half + w(b + 7)), path.at(a, half + w(a + 7)));
  }
}

/** Wheel tracks and a grass centre on farm tracks (GPT 05A, grades 2–5). */
function drawTracks(kit: Kit, mats: Materials, p: Profile, path: Path, lod: Lod): void {
  const t = p.tracks;
  if (!t || lod > 2) return;
  const step = STEP[lod]!;
  const m = kit.sheet(mats.lib(t.material ?? 'materials/road/gravel', t.colour ?? '#927457', true));
  for (const k of [-1, 1]) m.band(path, k * t.gaugeM / 2 - t.widthM / 2, k * t.gaugeM / 2 + t.widthM / 2, 0.02, 0, path.length, step);
  const c = t.centre;
  if (!c) return;
  const g = kit.sheet(mats.lib(c.material ?? 'materials/ground/grass', c.colour ?? '#879c51', true));
  const dash = c.dashM ?? 0, gap = c.gapM ?? 0;
  if (!dash) g.band(path, -c.widthM / 2, c.widthM / 2, 0.012, 0, path.length, step);
  else for (let s = 0; s < path.length; s += dash + gap) g.band(path, -c.widthM / 2, c.widthM / 2, 0.012, s, Math.min(path.length, s + dash), Math.min(step, dash));
}

/** Lane, centre and edge lines, as GPT placed them. */
function drawMarkings(kit: Kit, mats: Materials, ctx: BuildContext, p: Profile, path: Path, opts: DrawOptions): void {
  const m = p.markings;
  if (!m || opts.lod > 2) return;
  const s0 = opts.markFrom ?? 0, s1 = opts.markTo ?? path.length;
  const get = (id?: string) => (id && ctx.catalogue.has(id) ? ctx.catalogue.get(id) : undefined);
  const paint = (id: string | undefined, offset: number) => {
    const e = get(id);
    if (e) paintMarking(kit, mats, e, path, { offset, s0, s1, lod: opts.lod, y: p.raiseM ?? 0 });
  };
  const half = p.widthM / 2;
  const inset = m.edgeInsetM ?? 0.22;
  const outerLine = half - (m.hardShoulderM ?? 0) - inset;
  const inner = p.median ? p.median.widthM / 2 : 0;
  const lanes = Math.max(1, p.lanes ?? 2);
  for (const sym of m.symbols ?? []) {
    const e = get(sym.marking);
    if (e) paintMarking(kit, mats, e, path, { offset: sym.offsetM, s0, s1, lod: opts.lod, facing: sym.offsetM > 0 ? -1 : 1, y: p.raiseM ?? 0 });
  }
  if (m.edge) for (const k of [-1, 1]) {
    paint(m.edge, k * outerLine);
    if (p.median) paint(m.edge, k * (inner + inset));
  }
  if (p.oneway) {
    for (let j = 1; j < lanes; j++) paint(m.lane, -outerLine + (2 * outerLine * j) / lanes);
    return;
  }
  if (!p.median && m.centre && lanes >= 2) paint(m.centre, 0);
  const perSide = Math.max(1, Math.round(lanes / 2));
  const from = p.median ? inner + inset : 0;
  for (const k of [-1, 1]) for (let j = 1; j < perSide; j++) paint(m.lane, k * (from + ((outerLine - from) * j) / perSide));
}

/**
 * How far beyond the carriageway edge the side elements may reach, per side and stretch:
 * [s0, s1, metres]. Mapped roads get it from world/junctions.ts where another carriageway, a
 * junction patch or a tram track lies beside them; elsewhere the whole cross-section is drawn.
 */
export type SideReach = { left?: Array<[number, number, number]>; right?: Array<[number, number, number]> };

/**
 * The profile as drawn on a mapped way. A width tagged in OSM (`inputs.widthM`) is the
 * carriageway's. A width fitted between buildings (`inputs.widthFrom: buildings`, from
 * world/pipeline/facades.py) is the whole street between the facades: the carriageway at most
 * that, and the sides (sidewalk, verge…) only what is left on each side (`sideBudget`).
 */
export function mappedProfile(entry: Entry, inputs: Record<string, unknown>): { entry: Entry; sideBudget?: number } {
  entry = withSurface(entry, inputs);
  const w = Number(inputs.widthM);
  const base = Number((entry as Record<string, unknown>).widthM);
  if (!(w > 0) || !(base > 0)) return { entry };
  if (inputs.widthFrom === 'buildings') {
    const carriage = Math.min(base, w);
    return { entry: { ...entry, widthM: carriage } as Entry, sideBudget: Math.max(0, (w - carriage) / 2) };
  }
  return { entry: { ...entry, widthM: w } as Entry };
}

/**
 * A street whose width follows the facades (`inputs.widthsM`, one width per point of its line,
 * world/pipeline/facades.py): stretches [s0, s1, width] along a path of `length` over which the
 * width varies by less than WIDTH_STEP_M, each drawn at the narrowest width in it, so the street
 * is never wider than the gap anywhere. Null for a street of one width.
 */
export const WIDTH_STEP_M = 0.2;
export function widthStretches(inputs: Record<string, unknown>, points: ReadonlyArray<readonly number[]>, length: number): Array<[number, number, number]> | null {
  const ws = inputs.widthsM;
  if (inputs.widthFrom !== 'buildings' || !Array.isArray(ws) || ws.length !== points.length || ws.length < 2) return null;
  if (!ws.every((w) => typeof w === 'number' && w > 0)) return null;
  const st = [0];
  for (let i = 1; i < points.length; i++) st.push(st[i - 1]! + Math.hypot(points[i]![0]! - points[i - 1]![0]!, points[i]![1]! - points[i - 1]![1]!));
  const k = st[st.length - 1]! > 0 ? length / st[st.length - 1]! : 1;
  const out: Array<[number, number, number]> = [];
  let from = 0, lo = ws[0] as number, hi = lo;
  for (let i = 1; i < ws.length; i++) {
    const w = ws[i] as number;
    if (Math.max(hi, w) - Math.min(lo, w) >= WIDTH_STEP_M) {
      // The stretch ends half way to the next point, the narrower width reaching over the joint.
      const cut = (st[i - 1]! + st[i]!) / 2;
      out.push([from * k, cut * k, Math.min(lo, w)]);
      from = cut;
      lo = hi = w;
    } else {
      lo = Math.min(lo, w);
      hi = Math.max(hi, w);
    }
  }
  out.push([from * k, length, lo]);
  return out.length > 1 ? out : null;
}

/**
 * The running surface the rules decided for a mapped way (`inputs.surface`, from
 * rules/road-surface.yaml: a mapped `surface=sett` is setts, not the class's asphalt). The
 * profile's own tint is its class colour for its own surface: kept when the decision is that
 * surface, dropped (the decided surface's colour) when it is another. The profile's texture scale
 * belonged to the showroom textures and is dropped.
 */
export function withSurface(entry: Entry, inputs: Record<string, unknown>): Entry {
  const s = inputs.surface;
  const p = entry as unknown as Profile;
  if (typeof s !== 'string' || !s.startsWith('surfaces/road/') || p.steps) return entry;
  if (s === p.surface) return p.surfaceScale === undefined ? entry : ({ ...entry, surfaceScale: undefined } as Entry);
  return { ...entry, surface: s, surfaceTint: undefined, surfaceScale: undefined } as Entry;
}

/** Everything beside the carriageway on one side between s0 and s1, within `budget` of the edge. Returns the outer offset reached. */
function drawSide(kit: Kit, mats: Materials, ctx: BuildContext, p: Profile, path: Path, lod: Lod, side: number, s0: number, s1: number, budget: number): number {
  const step = STEP[lod]!;
  const half = p.widthM / 2;
  let o = half;
  const room = () => budget - (o - half);
  if (p.shoulder) {
    const w = Math.min(p.shoulder.widthM, room());
    if (w < 0.15) return o;
    // Shoulders sit a little lower than the carriageway (GPT: −0.018 m).
    kit.sheet(mats.surface(p.shoulder.surface, 'materials/road/gravel')).band(path, side * o, side * (o + w), -0.018, s0, s1, step);
    o += w;
  }
  const component = (ref: { component: string; sides?: Sides; side?: Sides } | undefined, overrides: Record<string, number> = {}): boolean => {
    if (!ref || !ctx.catalogue.has(ref.component)) return true;
    if (!signs(ref.sides ?? ref.side).includes(side)) return true;
    const e = ctx.catalogue.get(ref.component);
    let ov = overrides;
    if (componentWidth(e, ov) > room() + 1e-6) {
      // Not enough room: a narrower sidewalk, or nothing.
      const kerbOnly = componentWidth(e, { ...ov, sidewalk: 0 });
      if (!('sidewalk' in ov) || kerbOnly > room()) return false;
      const sw = room() - kerbOnly;
      ov = { ...ov, sidewalk: sw >= 0.3 ? sw : 0 };
    }
    o = drawComponent(kit, mats, ctx, e, path, o, side, lod, s0, s1, ov);
    return true;
  };
  const sidewalkHere = p.sidewalk && signs(p.sidewalk.sides).includes(side);
  if (!component(p.kerb, sidewalkHere ? { sidewalk: p.sidewalk!.widthM } : { sidewalk: 0 })) return o;
  for (const extra of p.extras ?? []) if (!component(extra)) return o;
  if (p.verge) {
    const w = Math.min(p.verge.widthM, room());
    // `spill`: the verge knows how far it is from the road (dust and gravel thrown onto it).
    if (w >= 0.2) kit.sheet(mats.surface(p.verge.surface, 'materials/ground/grass', '#879c51')).band(path, side * o, side * (o + w), -0.03, s0, s1, step, 'spill');
    if (w < p.verge.widthM) return o + Math.max(0, w);
    o += w;
  }
  component(p.ditch);
  return o;
}

/** Everything beside the carriageway on both sides. Returns the outer offset reached. */
function drawSides(kit: Kit, mats: Materials, ctx: BuildContext, p: Profile, path: Path, lod: Lod, limits?: SideReach): number {
  let reach = p.widthM / 2;
  for (const side of [1, -1]) {
    const ranges = (side > 0 ? limits?.left : limits?.right) ?? [[0, path.length, Infinity] as [number, number, number]];
    for (const [s0, s1, budget] of ranges) {
      const a = Math.max(0, s0), b = Math.min(path.length, s1);
      if (b - a < 0.05) continue;
      reach = Math.max(reach, drawSide(kit, mats, ctx, p, path, lod, side, a, b, budget));
    }
  }
  return reach;
}

/** A central reserve with a concrete barrier (motorway). */
function drawMedian(kit: Kit, mats: Materials, p: Profile, path: Path, lod: Lod): void {
  if (!p.median) return;
  const m = mats.part(p.median, 'materials/wall/plaster', '#bbb7ac');
  const w = p.median.widthM / 2, h = p.median.heightM ?? 0.62;
  // GPT's median: a plain concrete block, vertical faces from 0.12 m below the road.
  kit.sheet(m).sweep(path, [[-w, -0.12], [-w, h], [w, h], [w, -0.12]], 0, path.length, STEP[lod]!, { caps: false });
}

/** Steps: treads, stone side kerbs and handrails (GPT steps, i = 25). */
function drawSteps(kit: Kit, mats: Materials, ctx: BuildContext, p: Profile, path: Path, lod: Lod): void {
  const st = p.steps!;
  const half = p.widthM / 2;
  const tread = kit.sheet(mats.surface(p.surface, 'materials/road/cobbles', '#bbb7ac', p.surfaceTint));
  if (lod >= 2) {
    tread.band(path, -half, half, 0, 0, path.length, STEP[lod]!);
    return;
  }
  const stone = kit.sheet(mats.lib('materials/ground/rock', '#948e80'));
  const steel = kit.sheet(mats.plain(PAINT.dark, 0.5, 0.4));
  const n = Math.floor(path.length / st.treadM);
  for (let j = 0; j < n; j++) {
    const s = (j + 0.5) * st.treadM;
    tread.block(path, s, 0, -0.43, st.treadM, p.widthM + 0.04, 0.43);
    if (lod === 0) for (const k of [-1, 1]) stone.block(path, s, k * (half + 0.09), -0.55, st.treadM + 0.008, 0.18, 0.67);
  }
  if (st.handrail === false) return;
  for (const k of [-1, 1]) {
    let last: [number, number, number] | null = null;
    for (let s = 0.2; s < path.length; s += 1.2) {
      const base = path.at(s, k * (half - 0.11));
      steel.box(base[0], base[1], base[2], 0.055, 1.0, 0.066, path.yaw(s));
      const top: [number, number, number] = [base[0], base[1] + 1.0, base[2]];
      if (last) steel.beam(last, top, 0.07);
      last = top;
    }
  }
}

/** Roadside assets from other domains: posts placed by distance, rails along the edge. Offsets are measured from the carriageway edge. */
function placeRoadside(group: THREE.Group, ctx: BuildContext, p: Profile, path: Path, reachOf: (side: number) => number, showroom = false, limits?: SideReach): void {
  (p.roadside ?? []).forEach((row, i) => {
    if (ctx.lod > (row.maxLod ?? 2) || !ctx.catalogue.has(row.asset)) return;
    for (const side of signs(row.side)) {
      const offset = side * (reachOf(side) + (row.offsetM ?? 0));
      // No post where the side is cut back (another carriageway lies there).
      const ranges = side > 0 ? limits?.left : limits?.right;
      const free = (s: number) => !ranges || ranges.every(([a, b, budget]) => s < a || s > b || budget >= (row.offsetM ?? 0) + 0.3);
      if (row.continuous) {
        const line = path.slice(0, path.length, offset, 4);
        const obj = tryBuild(ctx, row.asset, { seed: seedFor(ctx.seed, `roadside${i}${side}`), anchor: { type: 'line', points: line.points } });
        if (obj) group.add(obj);
        continue;
      }
      // The showroom may space posts closer than the real rule, as GPT's studies did.
      const every = (showroom ? num(p.preview?.roadsideEveryM, 0) : 0) || (row.everyM ?? 50);
      const proto = tryBuild(ctx, row.asset, { seed: seedFor(ctx.seed, `roadside${i}`) });
      if (!proto) continue;
      for (let s = every / 2; s < path.length; s += every) {
        if (!free(s)) continue;
        const copy = proto.clone();
        const at = path.at(s, offset);
        copy.position.set(at[0], at[1], at[2]);
        copy.rotation.y = path.yaw(s) + (side < 0 ? Math.PI / 2 : -Math.PI / 2);
        group.add(copy);
      }
    }
  });
}

/** Draws a profile along a path into a kit; returns the outer offset reached on each side. */
export function drawProfile(kit: Kit, mats: Materials, ctx: BuildContext, entry: Entry, path: Path, opts: DrawOptions): number {
  const p = entry as unknown as Profile;
  if (p.steps) drawSteps(kit, mats, ctx, p, path, opts.lod);
  else drawCarriageway(kit, mats, ctx, p, path, opts.lod);
  drawMedian(kit, mats, p, path, opts.lod);
  drawMarkings(kit, mats, ctx, p, path, opts);
  const reach = drawSides(kit, mats, ctx, p, path, opts.lod, opts.sideReach);
  if (opts.ground) {
    for (const k of [-1, 1]) kit.sheet(mats.surface('surfaces/ground/meadow', 'materials/ground/grass', '#879c51')).band(path, k * reach, k * (reach + 8), -0.05, 0, path.length, STEP[opts.lod]! * 2);
  }
  return reach;
}

/** Framing size the showroom study reports to the viewer (metres). */
function showroomFrame(p: Profile): number {
  return num(p.preview?.frameM, 24);
}

/** Showroom path for a profile: hairpins, steps or the default S-curve. */
function showroomPath(ctx: BuildContext, entry: Entry, p: Profile): { path: Path; mapped: boolean } {
  const geometry = String(p.preview?.geometry ?? 's-curve');
  if (ctx.anchor && (ctx.anchor.type === 'line' || ctx.anchor.type === 'path')) {
    const path = new Path(ctx.anchor.points, p.steps ? (s) => stepHeight(s, p.steps!) : undefined);
    return { path, mapped: true };
  }
  if (geometry === 'hairpins') {
    // GPT route 27: three 62 m straights joined by two 12 m hairpins, climbing at the grade.
    const L = num(p.preview?.straightM, 62), r = num(p.preview?.radiusM, 12), arc = Math.PI * r;
    const pts: Vec2[] = [];
    const total = 3 * L + 2 * arc;
    for (let s = 0; s <= total + 1e-6; s += 1) {
      let q: Vec2;
      if (s < L) q = [-2 * r, L / 2 - s];
      else if (s < L + arc) { const a = (s - L) / r; q = [-r - r * Math.cos(a), -L / 2 - r * Math.sin(a)]; }
      else if (s < 2 * L + arc) q = [0, -L / 2 + (s - L - arc)];
      else if (s < 2 * (L + arc)) { const a = (s - 2 * L - arc) / r; q = [r - r * Math.cos(a), L / 2 + r * Math.sin(a)]; }
      else q = [2 * r, L / 2 - (s - 2 * (L + arc))];
      pts.push(q);
    }
    const grade = p.gradePct ?? 0;
    return { path: new Path(pts, (s) => ((s - total / 2) * grade) / 100), mapped: false };
  }
  if (geometry === 'steps' && p.steps) {
    const l = num(p.preview?.lengthM, 32);
    const h = stepHeight(l, p.steps);
    return { path: new Path([[0, l / 2], [0, -l / 2]], (s) => stepHeight(s, p.steps!) - h / 2), mapped: false };
  }
  // GPT route.mjs: a 148 m stretch, straight or gently curving (amplitude and period by class),
  // turned to run towards +z so the rider's view looks along the travel direction.
  const route = (p.preview?.route as { lengthM?: number; amplitudeM?: number; periodM?: number } | undefined) ?? {};
  const L = num(route.lengthM, 148), amp = num(route.amplitudeM, 0), period = num(route.periodM, 25);
  const pts: Vec2[] = [];
  for (let s = 0; s <= L + 1e-6; s += 1) {
    const z = s - L / 2;
    pts.push([-amp * Math.sin(z / period), z]);
  }
  // The grade is a plane climbing along z, the plane of the scenery plot: a winding route and
  // its cross-section lie on that ground instead of climbing by arc length above it.
  const grade = p.gradePct ?? 0;
  return { path: new Path(pts, undefined, (_x, z) => (z * grade) / 100), mapped: false };
}

/** GPT's four-arm roundabout (05A, i = 28), for the showroom of the roundabout profile. */
function drawRoundabout(kit: Kit, mats: Materials, ctx: BuildContext, entry: Entry, lod: Lod): void {
  const p = entry as unknown as Profile;
  const pv = p.preview ?? {};
  const R = num(pv.outerRadiusM, 14.5), inner = num(pv.islandRadiusM, 8.5), apron = num(pv.apronM, 1.37);
  const armHalf = num(pv.armWidthM, 7.58) / 2, armLength = num(pv.armLengthM, 45), arms = num(pv.arms, 4);
  const segs = [144, 72, 36, 16][lod]!;
  const asphalt = kit.sheet(mats.surface(p.surface, 'materials/road/asphalt', '#616469'));
  const ring = (r1: number, r2: number, y: number, sheet = asphalt) => {
    for (let j = 0; j < segs; j++) {
      const a0 = (j / segs) * Math.PI * 2, a1 = ((j + 1) / segs) * Math.PI * 2;
      const pt = (r: number, a: number): [number, number, number] => [r * Math.cos(a), y, r * Math.sin(a)];
      // Counter-clockwise from above in (x, −z): outer before inner keeps the face up.
      sheet.quad(pt(r2, a0), pt(r1, a0), pt(r1, a1), pt(r2, a1));
    }
  };
  ring(inner, R, 0.006);
  ring(inner - apron, inner, 0.013, kit.sheet(mats.surface('surfaces/road/stone-setts', 'materials/road/cobbles', '#948e80')));
  ring(0, inner - apron + 0.01, 0.105, kit.sheet(mats.surface('surfaces/ground/meadow', 'materials/ground/grass', '#4c7437')));
  const kerb = kit.sheet(mats.lib('materials/road/cobbles', '#bbb7ac'));
  ring(inner - apron - 0.13, inner - apron + 0.11, 0.123, kerb);
  const giveWay = typeof pv.giveWay === 'string' && ctx.catalogue.has(pv.giveWay) ? ctx.catalogue.get(pv.giveWay) : undefined;
  const crossing = typeof pv.crossing === 'string' && ctx.catalogue.has(pv.crossing) ? ctx.catalogue.get(pv.crossing) : undefined;
  const centre = p.markings?.centre && ctx.catalogue.has(p.markings.centre) ? ctx.catalogue.get(p.markings.centre) : undefined;
  const slices = [60, 30, 12, 4][lod]!;
  for (let k = 0; k < arms; k++) {
    const a = (k * Math.PI * 2) / arms;
    // Local frame of the arm: d across, z outwards from the centre.
    const F = (d: number, z: number, y: number): [number, number, number] => [Math.cos(a) * d + Math.sin(a) * z, y, Math.cos(a) * z - Math.sin(a) * d];
    for (let n = 0; n < slices; n++) {
      const x0 = -7.8 + (15.6 * n) / slices, x1 = -7.8 + (15.6 * (n + 1)) / slices;
      const side = (d: number) => F(d, Math.sqrt(Math.max(0, R * R - d * d)) - 0.025, 0.003);
      // Flare from the ring to the arm at 24 m.
      asphalt.quad(side(x1), side(x0), F(x0 * 0.486, 24, 0.003), F(x1 * 0.486, 24, 0.003));
    }
    const p0 = F(0, 24, 0), p1 = F(0, 24 + armLength, 0);
    const arm = new Path([[p0[0], p0[2]], [p1[0], p1[2]]]);
    asphalt.band(arm, -armHalf, armHalf, 0.003, 0, arm.length, STEP[lod]!);
    for (const s of [-1, 1]) kit.sheet(mats.surface('surfaces/ground/meadow', 'materials/ground/grass', '#879c51')).band(arm, s * armHalf, s * (armHalf + 6), -0.03, 0, arm.length, STEP[lod]! * 2);
    if (lod > 2) continue;
    // Splitter island, give-way triangles at the ring, crossing beyond the island, centre line.
    const inward = new Path([[F(0, 24, 0)[0], F(0, 24, 0)[2]], [F(0, 15, 0)[0], F(0, 15, 0)[2]]]);
    kerb.sweep(inward, rect(-0.47, 0.47, 0, 0.137), 0, 7.5, 7.5);
    if (giveWay) paintMarking(kit, mats, giveWay, inward, { offset: -2, spanM: 1.5, s0: 7.6, s1: 8.4, lod, y: 0.003 });
    if (crossing) paintMarking(kit, mats, crossing, arm, { offset: 0, spanM: armHalf - 0.3, s0: 1, s1: 3.8, lod, y: 0.003 });
    if (centre) paintMarking(kit, mats, centre, arm, { offset: 0, s0: 4, s1: arm.length, lod, y: 0.003 });
  }
}

export const roadProfile: Generator = {
  kind: 'road-profile',
  anchor: 'line',
  build(entry, ctx) {
    const p = entry as unknown as Profile;
    const mats = new Materials(ctx);
    const kit = new Kit();
    const group = new THREE.Group();
    group.name = entry.id;
    if (!ctx.anchor && String(p.preview?.geometry) === 'roundabout') {
      drawRoundabout(kit, mats, ctx, entry, ctx.lod);
      group.add(kit.build(entry.id, false));
      const scenery = (p.preview?.scenery as Array<Record<string, unknown> & { item: string }> | undefined) ?? [];
      if (!scenery.length || ctx.lod > 2 || !ctx.showroom) return { object: group, size: sizeOf(group) };
      // GPT route 28: the rider comes in on the +z arm, 1.85 m right of its centre line.
      const st = new Study(ctx, 'profile-study');
      st.keepOrbitClear(showroomFrame(p));
      const approach = new Path([[0, -56], [0, 56]]);
      drawScenery(st, approach, ctx.lod <= 1 ? scenery : scenery.filter((i) => i.item === 'plot'), p.widthM / 2, 0);
      group.add(st.build('scenery'));
      group.userData = { rider: { eye: [1.85, 2.5, 31], target: [1.85, 2.5 - 20 * Math.tan(0.071), 11] }, focus: [0, 0, 0] };
      return { object: group, size: { width: showroomFrame(p), depth: showroomFrame(p), height: 2 }, ownGround: true };
    }
    const { path, mapped } = showroomPath(ctx, entry, p);
    const scenery = mapped || !ctx.showroom ? [] : ((p.preview?.scenery as Array<Record<string, unknown> & { item: string }> | undefined) ?? []);
    let sideReach = mapped ? (ctx.inputs.sideReach as SideReach | undefined) : undefined;
    // Mapped: the measured or fitted width (mappedProfile); a width that follows the facades
    // is drawn stretch by stretch.
    const stretches = mapped && ctx.anchor && (ctx.anchor.type === 'line' || ctx.anchor.type === 'path') ? widthStretches(ctx.inputs, ctx.anchor.points, path.length) : null;
    if (stretches) {
      for (const [a, b, w] of stretches) {
        const part = mappedProfile(entry, { ...ctx.inputs, widthM: w });
        const shift = (r?: Array<[number, number, number]>) =>
          (r ?? [[0, Infinity, Infinity]]).filter(([s0, s1]) => s1 > a && s0 < b).map(([s0, s1, c]) => [Math.max(0, s0 - a), Math.min(b, s1) - a, Math.min(c, part.sideBudget ?? Infinity)] as [number, number, number]);
        const reach = { left: shift(sideReach?.left), right: shift(sideReach?.right) };
        drawProfile(kit, mats, ctx, part.entry, path.slice(a, b), { lod: ctx.lod, roadside: true, ground: false, sideReach: reach });
      }
      group.add(kit.build(entry.id, false));
      const q0 = mappedProfile(entry, ctx.inputs).entry as unknown as Profile;
      placeRoadside(group, ctx, q0, path, () => q0.widthM / 2, false, sideReach);
      return { object: group, size: sizeOf(group) };
    }
    const drawn = mapped ? mappedProfile(entry, ctx.inputs) : { entry };
    const q = drawn.entry as unknown as Profile;
    if (drawn.sideBudget !== undefined) {
      const b = drawn.sideBudget;
      const clamp = (r?: Array<[number, number, number]>) => (r ?? [[0, Infinity, Infinity]]).map(([s0, s1, c]) => [s0, s1, Math.min(c, b)] as [number, number, number]);
      sideReach = { left: clamp(sideReach?.left), right: clamp(sideReach?.right) };
    }
    drawProfile(kit, mats, ctx, drawn.entry, path, { lod: ctx.lod, roadside: true, ground: !mapped && !scenery.length, sideReach });
    group.add(kit.build(entry.id, false));
    placeRoadside(group, ctx, q, path, () => q.widthM / 2, !mapped, sideReach);
    if (!scenery.length) return { object: group, size: sizeOf(group) };
    // Showroom study around the stretch (GPT 05A build()): plot, trees, houses and the rest.
    // Viewer hints (GPT 05A draw()): the rider 2.5 m up in the lane `riderM` right of centre,
    // 36 m into the stretch, looking 20 m ahead and a little down; the orbit view frames the road
    // `focusAtM` in. Hairpins and steps give their own stations.
    const sEye = num(p.preview?.riderAtM, 36), sFocus = num(p.preview?.focusAtM, 60), rider = num(p.preview?.riderM, 0);
    const eye = path.at(sEye, -rider, 2.5);
    const pitch = num(p.preview?.riderPitch, -0.071 + (p.gradePct ?? 0) * 0.009);
    const look = path.at(sEye + 20, -rider);
    const ahead: [number, number, number] = [look[0], eye[1] + 20 * Math.tan(pitch), look[2]];
    const focus = path.at(sFocus, 0, 0);
    group.userData = { rider: { eye, target: ahead }, focus };
    const st = new Study(ctx, 'profile-study');
    st.keepOrbitClear(showroomFrame(p), 9, [focus[0], focus[2]]);
    if (ctx.lod <= 2) drawScenery(st, path, ctx.lod <= 1 ? scenery : scenery.filter((i) => i.item === 'plot'), p.widthM / 2, p.gradePct ?? 0);
    group.add(st.build('scenery'));
    // The illustrated grade runs below y = 0 in the first half; the sky's far terrain covers
    // everything under −0.4 m near the origin, so the study is lifted to stay above it.
    const grade = p.gradePct ?? 0;
    const geometry = String(p.preview?.geometry ?? '');
    group.position.y = num(p.preview?.liftM, geometry === 'steps' ? 0 : geometry === 'hairpins' ? path.length / 2 * grade / 100 + 4 : (path.length / 2 + 42) * grade / 100);
    const frame = showroomFrame(p);
    return { object: group, size: { width: frame, depth: frame, height: 2 }, ownGround: ctx.lod <= 2 };
  },
};
