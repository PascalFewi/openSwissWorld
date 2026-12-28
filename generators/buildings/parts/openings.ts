/**
 * Windows, shutters and doors, fitted to a spot on a wall.
 *
 * Levels of detail (DESIGN-SPEC §3.4: geometry near, trim sheet further away):
 * - LOD 0: the wall has a real hole (see walls.ts); reveals run back to a recessed pane or door
 *   leaf; sill, surround, shutters and hood are thin boxes.
 * - LOD 1: no hole; the window is a trim-sheet quad on the wall, shutters and surround are flat
 *   quads, the sill stays a box.
 * - LOD 2: the trim quad only (shutters as flat quads on small buildings).
 * - LOD 3: nothing; the wall colour carries the building.
 */
import { at, sub3, type Basis, type Collector, type P2 } from '../mesh.ts';
import { bool, num, role, span, str, type Params, type PartEnv } from './common.ts';

/** Where an opening goes: wall basis, centre u, sill (bottom) y, clear width and height. */
export interface Spot {
  basis: Basis;
  u: number;
  y: number;
  w: number;
  h: number;
}

const WINDOW_TRIM = 'materials/trims/generic/window-6';
const SHUTTER_TRIM = 'materials/trims/generic/shutter-louvred';
const DOOR_TRIM = 'materials/trims/generic/door-pair';

/** Extra width on each side for splayed (funnel) reveals: the hole is wider than the pane. */
export function splayOf(p: Params): number {
  return num(p, 'splayM', 0);
}

/** Whether the opening has a round arched head. */
export function isArched(p: Params): boolean {
  return bool(p, 'arch', false);
}

/** Outline of the hole in wall coordinates (u, y): a rectangle or a round-headed arch. */
export function outline(spot: Spot, p: Params, segments: number): P2[] {
  const s = splayOf(p);
  const u0 = spot.u - spot.w / 2 - s, u1 = spot.u + spot.w / 2 + s;
  const y0 = spot.y - (str(p, 'element', 'window') === 'door' ? 0 : s * 0.6), y1 = spot.y + spot.h + s * 0.6;
  if (!isArched(p)) return [[u0, y0], [u1, y0], [u1, y1], [u0, y1]];
  const r = (u1 - u0) / 2;
  const spring = Math.max(y0 + 0.1, y1 - r);
  const pts: P2[] = [[u0, y0], [u1, y0], [u1, spring]];
  for (let i = 1; i < segments; i++) {
    const a = (i / segments) * Math.PI;
    pts.push([spot.u + Math.cos(a) * r, spring + Math.sin(a) * r]);
  }
  pts.push([u0, spring]);
  return pts;
}

/** Reveals from the wall face (w = 0) back to the inner outline at depth `recess`. */
function reveals(env: PartEnv, spot: Spot, outer: P2[], inner: P2[], recess: number): void {
  const b = spot.basis;
  const cu = spot.u, cy = spot.y + spot.h / 2;
  const m = env.mats.wall;
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length;
    const a = outer[i]!, c = outer[j]!, d = inner[j]!, e = inner[i]!;
    const mid = at(b, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, -recess / 2);
    const centre = at(b, cu, cy, -recess / 2);
    for (const o of linings(env)) o.quad(m, at(b, a[0], a[1], 0), at(b, c[0], c[1], 0), at(b, d[0], d[1], -recess), at(b, e[0], e[1], -recess), sub3(centre, mid));
  }
}

/** Where an opening's lining goes: the output, and the study's seal collector if there is one. */
function linings(env: PartEnv): Collector[] {
  return env.seal ? [env.out, env.seal] : [env.out];
}

/** Inner outline: the outer one shrunk to the clear opening (no splay). */
function innerOutline(spot: Spot, p: Params, segments: number): P2[] {
  return outline(spot, { ...p, splayM: 0 }, segments);
}

export interface WindowOptions {
  hole: boolean;
  shutters?: Params | null;
  flowerBox?: boolean;
  /** Fewer boxes per window on buildings with very many windows. */
  lean?: boolean;
}

export function windowPart(env: PartEnv, p: Params, spot: Spot, opt: WindowOptions): void {
  const { out, mats, lod } = env;
  if (lod >= 3) return;
  const b = spot.basis;
  const style = str(p, 'style', 'sash');
  const trim = mats.trim(str(p, 'trim', WINDOW_TRIM));
  const frameRole = role(p, 'frame', 'frame');
  const frame = mats.plain(frameRole, 0.6);
  const cu = spot.u, cy = spot.y + spot.h / 2;
  const recess = span(p, 'recessM', 0.12, env.rng);
  const glazing = style === 'shop' || style === 'ribbon' || style === 'industrial' || style === 'curtain';
  const arched = isArched(p);
  // Arched windows (GPT `arch`): glass with an iron cross, transoms and a rim of bars.
  const pane = style === 'vent' ? mats.dark : glazing || arched ? mats.glass : trim;
  const segments = lod === 0 ? 10 : 6;

  if (lod === 0 && opt.hole) {
    const outer = outline(spot, p, segments);
    const inner = innerOutline(spot, p, segments);
    reveals(env, spot, outer, inner, recess);
    for (const o of linings(env)) {
      if (arched) o.polygon(pane, b, inner, [], -recess + 0.002);
      else o.panel(pane, b, cu, cy, -recess + 0.002, spot.w, spot.h);
    }
    if (glazing) mullions(env, spot, -recess + 0.03, num(p, 'mullionM', 1.2), frame);
    if (arched && lod <= 1 && bool(p, 'bars', true)) archBars(env, spot, -recess + 0.03, style === 'church' ? 4 : 3);
  } else if (arched) {
    out.polygon(pane, b, innerOutline(spot, p, segments), [], 0.014);
    if (lod <= 1) archBars(env, spot, 0.03, style === 'church' ? 4 : 3);
  } else {
    out.panel(pane, b, cu, cy, 0.014, spot.w, spot.h);
  }
  if (lod >= 2) {
    if (opt.shutters && lod === 2 && !opt.lean) shutterPart(env, opt.shutters, spot, true);
    return;
  }

  // Surround: painted band, projecting casing or sgraffito frame.
  const surround = str(p, 'surround', 'painted');
  const sw = num(p, 'surroundM', 0.12);
  const ou = spot.w / 2 + splayOf(p), oy0 = spot.y - splayOf(p) * 0.6, oy1 = spot.y + spot.h + splayOf(p) * 0.6;
  if (arched && surround !== 'none' && lod <= 1) {
    // Round-headed casing: jambs and a ring of arch stones following the opening.
    const c = role(p, 'casing', 'frame') === 'stone' ? mats.stone : frame;
    archRing(env, spot, ou, oy0, oy1, sw, c);
  } else if (surround === 'casing' && lod === 0 && !opt.lean) {
    const c = role(p, 'casing', 'frame') === 'stone' ? mats.stone : frame;
    for (const k of [-1, 1]) out.box(c, b, cu + k * (ou + sw / 2), (oy0 + oy1) / 2, 0.03, sw, oy1 - oy0 + 2 * sw, 0.06, ['z-']);
    out.box(c, b, cu, oy1 + sw / 2, 0.035, 2 * ou + 2 * sw + 0.06, sw, 0.07, ['z-']);
  } else if (surround === 'painted' || surround === 'sgraffito' || (surround === 'casing' && (lod === 1 || opt.lean))) {
    const m = surround === 'sgraffito' ? mats.trim('materials/trims/generic/ornament-band', 'light') : mats.plain(surround === 'casing' && role(p, 'casing', 'frame') === 'stone' ? 'stone' : 'light', 0.9);
    const z = 0.006;
    for (const k of [-1, 1]) out.panel(m, b, cu + k * (ou + sw / 2), (oy0 + oy1) / 2, z, sw, oy1 - oy0 + 2 * sw);
    out.panel(m, b, cu, oy1 + sw / 2, z, 2 * ou, sw);
    out.panel(m, b, cu, oy0 - sw / 2, z, 2 * ou, sw);
  }

  // Sill: a box at every near level.
  const sill = str(p, 'sill', 'stone');
  if (sill !== 'none' && !glazing) {
    const m = sill === 'timber' ? mats.timber : sill === 'metal' ? mats.metal : mats.stone;
    const depth = (opt.hole && lod === 0 ? recess : 0) + 0.07;
    out.box(m, b, cu, oy0 - 0.03, 0.07 - depth / 2, 2 * ou + 0.12, 0.06, depth);
  }

  // Small roof over the window (Central Switzerland, Appenzell): a tilted board.
  if (bool(p, 'hood', false) && lod === 0) {
    const y = oy1 + 0.18;
    const len = 2 * ou + 0.5;
    out.beam(mats.timber, at(b, cu - len / 2, y, 0.25), at(b, cu + len / 2, y, 0.25), 0.06, [0, 1, 0]);
    out.quad(mats.roof, at(b, cu - len / 2, y + 0.03, 0.5), at(b, cu + len / 2, y + 0.03, 0.5), at(b, cu + len / 2, y + 0.2, 0), at(b, cu - len / 2, y + 0.2, 0), [0, 1, 0]);
  }

  if (opt.shutters) shutterPart(env, opt.shutters, spot, lod > 0 || !!opt.lean);
  if (opt.flowerBox && lod === 0) flowerBox(env, b, cu, oy0 - 0.06, 2 * ou);
}

/** Bars of an arched window: a mullion, transoms below the springing and a rim round the head. */
function archBars(env: PartEnv, spot: Spot, w: number, transoms: number): void {
  const { out, mats } = env;
  const b = spot.basis, r = spot.w / 2, spring = spot.y + spot.h - r, iron = mats.dark;
  out.box(iron, b, spot.u, spot.y + spot.h / 2, w, 0.045, spot.h, 0.04, ['z-']);
  for (let j = 1; j <= transoms; j++) out.box(iron, b, spot.u, spot.y + ((spring - spot.y) * j) / (transoms + 1), w, spot.w, 0.04, 0.04, ['z-']);
  out.box(iron, b, spot.u, spring, w, spot.w, 0.05, 0.045, ['z-']);
  const n = 10, rr = r - 0.03;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI, a1 = ((i + 1) / n) * Math.PI;
    out.beam(iron, at(b, spot.u + Math.cos(a0) * rr, spring + Math.sin(a0) * rr, w), at(b, spot.u + Math.cos(a1) * rr, spring + Math.sin(a1) * rr, w), 0.05, b.z, ['z-']);
  }
}

/** Jambs and a ring of arch stones round a round-headed opening (outer half-width `ou`). */
function archRing(env: PartEnv, spot: Spot, ou: number, y0: number, y1: number, t: number, m: ReturnType<PartEnv['mats']['plain']>): void {
  const { out, lod } = env;
  const b = spot.basis, spring = Math.max(y0 + 0.1, y1 - ou);
  const n = lod === 0 ? 11 : 6;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI, a1 = ((i + 1) / n) * Math.PI, R = ou + t / 2;
    out.beam(m, at(b, spot.u + Math.cos(a0) * R, spring + Math.sin(a0) * R, 0.03), at(b, spot.u + Math.cos(a1) * R, spring + Math.sin(a1) * R, 0.03), t, b.z, ['z-']);
  }
  for (const k of [-1, 1]) out.box(m, b, spot.u + k * (ou + t / 2), (y0 + spring) / 2, 0.03, t, spring - y0, 0.06, ['z-']);
}

/** Vertical glazing bars. */
function mullions(env: PartEnv, spot: Spot, w: number, every: number, m: ReturnType<PartEnv['mats']['plain']>): void {
  const n = Math.max(1, Math.round(spot.w / every));
  for (let i = 1; i < n; i++) env.out.box(m, spot.basis, spot.u - spot.w / 2 + (i * spot.w) / n, spot.y + spot.h / 2, w, 0.06, spot.h, 0.05, ['z-']);
  if (spot.h > 1.6) env.out.box(m, spot.basis, spot.u, spot.y + spot.h * 0.72, w, spot.w, 0.05, 0.05, ['z-']);
}

/** Shutters beside a window: swing (two leaves), sliding (one leaf), roller (box above). */
export function shutterPart(env: PartEnv, p: Params, spot: Spot, flat: boolean): void {
  const { out, mats } = env;
  const b = spot.basis;
  const style = str(p, 'style', 'swing');
  const m = style === 'plank' ? mats.surface('materials/timber/planks', 'accent') : mats.trim(str(p, 'trim', SHUTTER_TRIM), 'accent');
  const cy = spot.y + spot.h / 2;
  if (style === 'roller') {
    if (flat) out.panel(mats.plain('frame', 0.7), b, spot.u, spot.y + spot.h + 0.12, 0.01, spot.w + 0.1, 0.22);
    else out.box(mats.plain('frame', 0.7), b, spot.u, spot.y + spot.h + 0.12, 0.06, spot.w + 0.12, 0.24, 0.12, ['z-']);
    return;
  }
  const leaves = style === 'sliding' ? [1] : [-1, 1];
  const leaf = style === 'sliding' ? spot.w + 0.04 : spot.w / 2 + 0.02;
  for (const k of leaves) {
    const u = spot.u + k * (spot.w / 2 + leaf / 2 + 0.06);
    if (flat) out.panel(m, b, u, cy, 0.018, leaf, spot.h);
    else {
      out.box(m, b, u, cy, 0.05, leaf, spot.h, 0.045, ['z-']);
      if (style === 'chevron') {
        // Painted diagonal flames (Engadin, Valais): two thin stripes on the leaf.
        const light = mats.plain('light', 0.8);
        out.beam(light, at(b, u - leaf * 0.4, cy - spot.h * 0.3, 0.075), at(b, u + leaf * 0.4, cy, 0.075), 0.035, b.z, ['z-']);
        out.beam(light, at(b, u - leaf * 0.4, cy + spot.h * 0.3, 0.075), at(b, u + leaf * 0.4, cy, 0.075), 0.035, b.z, ['z-']);
      }
    }
  }
}

/** Flower box with a strip of geraniums under a window. */
export function flowerBox(env: PartEnv, b: Basis, u: number, y: number, w: number): void {
  const { out, mats } = env;
  out.box(mats.timber, b, u, y - 0.08, 0.16, w + 0.1, 0.18, 0.22);
  const green = mats.kit.plain('#4c6b33', { roughness: 0.9 });
  const bloom = mats.kit.plain('#b8342a', { roughness: 0.8 });
  out.box(green, b, u, y + 0.06, 0.17, w + 0.04, 0.12, 0.2, ['y-']);
  const n = Math.max(2, Math.round(w / 0.3));
  for (let i = 0; i < n; i++) out.box(bloom, b, u - w / 2 + ((i + 0.5) * w) / n, y + 0.15, 0.2 + 0.04 * Math.sin(i * 2.1), 0.14, 0.1, 0.12, ['y-']);
}

export interface DoorOptions {
  hole: boolean;
}

/** Doors and gates: house door, arched door, barn gate, sliding barn door, shop and garage doors
 *  (`barn`: a planked leaf in a cut opening). */
export function doorPart(env: PartEnv, p: Params, spot: Spot, opt: DoorOptions): void {
  const { out, mats, lod } = env;
  if (lod >= 3) return;
  const b = spot.basis;
  const style = str(p, 'style', 'house');
  const leafRole = role(p, 'leaf', 'timber');
  const leaf = style === 'shop' ? mats.glass : style === 'garage' ? mats.plain(leafRole, 0.6, 0.2) : style === 'barn' ? mats.surface('materials/timber/planks', leafRole) : mats.trim(str(p, 'trim', DOOR_TRIM), leafRole);
  const recess = style === 'sliding' ? 0 : span(p, 'recessM', 0.16, env.rng);
  const cu = spot.u, cy = spot.y + spot.h / 2;
  const segments = lod === 0 ? 12 : 6;

  if (style === 'sliding') {
    // Planked leaf on the wall face with its rail: no hole.
    const planks = mats.surface('materials/timber/planks', leafRole);
    if (lod === 0) out.box(planks, b, cu, cy, 0.05, spot.w, spot.h, 0.06, ['z-']);
    else out.panel(planks, b, cu, cy, 0.02, spot.w, spot.h);
    if (lod <= 1) out.box(mats.metal, b, cu + spot.w * 0.25, spot.y + spot.h + 0.08, 0.1, spot.w * 1.5, 0.08, 0.08);
    return;
  }
  if (lod === 0 && opt.hole) {
    const outer = outline(spot, p, segments);
    reveals(env, spot, outer, outer, recess);
    for (const o of linings(env)) {
      if (isArched(p)) o.polygon(leaf, b, outer, [], -recess + 0.002, b.z, [cu - spot.w / 2, spot.y, cu + spot.w / 2, spot.y + spot.h]);
      else o.panel(leaf, b, cu, cy, -recess + 0.002, spot.w, spot.h);
    }
    if (style === 'garage') for (let i = 1; i < 5; i++) out.box(mats.metal, b, cu, spot.y + (spot.h * i) / 5, -recess + 0.02, spot.w, 0.03, 0.03, ['z-']);
  } else {
    out.panel(leaf, b, cu, cy, 0.016, spot.w, spot.h);
  }
  if (lod >= 2) return;

  // Frame: stone arch stones round an arched door, a painted or stone casing round others.
  const frameRole = role(p, 'frame', 'light');
  const fm = frameRole === 'stone' ? mats.stone : mats.plain(frameRole, 0.85);
  const t = num(p, 'frameM', 0.16);
  if (isArched(p)) {
    const r = spot.w / 2, spring = spot.y + spot.h - r;
    const n = lod === 0 ? 9 : 5;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI, a1 = ((i + 1) / n) * Math.PI;
      const p0 = at(b, cu + Math.cos(a0) * (r + t / 2), spring + Math.sin(a0) * (r + t / 2), 0.03);
      const p1 = at(b, cu + Math.cos(a1) * (r + t / 2), spring + Math.sin(a1) * (r + t / 2), 0.03);
      out.beam(fm, p0, p1, t, b.z, ['z-']);
    }
    for (const k of [-1, 1]) out.box(fm, b, cu + k * (r + t / 2), (spot.y + spring) / 2, 0.03, t, spring - spot.y, 0.06, ['z-']);
  } else if (style !== 'garage') {
    for (const k of [-1, 1]) out.box(fm, b, cu + k * (spot.w / 2 + t / 2), cy, 0.03, t, spot.h, 0.06, ['z-']);
    out.box(fm, b, cu, spot.y + spot.h + t / 2, 0.035, spot.w + 2 * t, t, 0.07, ['z-']);
  }
  // Steps and a small canopy.
  const steps = Math.round(num(p, 'steps', style === 'house' || style === 'arched' ? 1 : 0));
  for (let i = 0; i < steps; i++) out.box(mats.stone, b, cu, spot.y - 0.09 - i * 0.17 + 0.08, 0.18 + i * 0.28, spot.w + 0.5 + i * 0.2, 0.17, 0.36 + i * 0.28 * 2);
  if (bool(p, 'canopy', false) && lod === 0) {
    const y = spot.y + spot.h + 0.35;
    out.quad(mats.roof, at(b, cu - spot.w / 2 - 0.4, y, 0.9), at(b, cu + spot.w / 2 + 0.4, y, 0.9), at(b, cu + spot.w / 2 + 0.4, y + 0.3, 0), at(b, cu - spot.w / 2 - 0.4, y + 0.3, 0), [0, 1, 0]);
    out.quad(mats.timber, at(b, cu - spot.w / 2 - 0.4, y - 0.06, 0.9), at(b, cu + spot.w / 2 + 0.4, y - 0.06, 0.9), at(b, cu + spot.w / 2 + 0.4, y + 0.24, 0), at(b, cu - spot.w / 2 - 0.4, y + 0.24, 0), [0, -1, 0]);
  }
}

/** World point helper for callers placing things in front of a spot. */
export function spotPoint(spot: Spot, du: number, dy: number, dw: number) {
  return at(spot.basis, spot.u + du, spot.y + dy, dw);
}

