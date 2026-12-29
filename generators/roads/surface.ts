/**
 * Road surfaces (kind `road-surface`): a library material and tint, plus `shading` parameters for
 * what the game's road shader draws on top: wheel-path wear, patches, cracks, loose chips, wheel
 * strips, a grass centre and paving patterns (setts, cobbles, flagstones, pavers, slabs, boards).
 *
 * Ported from GPT chapter 05B `study.js` (surfaces 0–16), where these were drawn as geometry. The
 * showroom draws them as GPT did (patch slabs, crack strokes, gravel chips, individual setts,
 * cobbles, flagstones, pavers and boards) on GPT's study plot; the game is expected to read the
 * same parameters in its shader (see docs/domains/roads.md).
 *
 * `drawSurface()` is also used by profiles for wheel strips and grass centres (structural, visible
 * from afar); the fine overlays stay in this showroom.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { Generator, Lod } from '../../core/generator.ts';
import { Kit, lineOf, Materials, num, Path, sizeOf, STEP } from './common.ts';
import { showroom05b } from './showroom05b.ts';
import { GPT, Shape, type Study } from './study.ts';

interface Strips {
  offsetsM: number[];
  widthM: number;
  colour?: string;
  material?: string;
  liftM?: number;
  scale?: number;
}

interface Pattern {
  type: 'setts' | 'cobbles' | 'flagstones' | 'pavers' | 'slabs' | 'boards';
  rowM: number;
  unitM?: [number, number];
  jointM?: number;
  jointColour?: string;
  bond?: 'random' | 'stretcher' | 'none';
  /** Stones: colour, material and brightness variation (GPT `tint(c, a)`). */
  colour?: string;
  material?: string;
  variation?: number;
}

interface Shading {
  wear?: number;
  wheelPaths?: Strips;
  centreStrip?: { widthM: number; colour?: string; material?: string; scale?: number };
  patches?: { per100m2: number; sizeM: [number, number]; colour: string };
  cracks?: { per100m2: number; segmentM?: number; segments?: number; colour?: string };
  chips?: { per100m2: number; sizeM: number; colour: string };
  pattern?: Pattern;
  rails?: { colour?: string; heightM?: number };
}

/** Structural parts of a surface: the base band, wheel paths and a grass centre. */
export function drawSurface(kit: Kit, mats: Materials, surfaceId: string | undefined, entry: Entry | undefined, path: Path, from: number, to: number, y: number, lod: Lod, s0 = 0, s1 = path.length, tint?: string, scale?: number, faint = false, ragged = false): void {
  const step = STEP[lod]!;
  // The band carries its lateral coordinate: the road shader draws wheel paths, patches and the
  // edge from it (core/materials.ts).
  kit.sheet(mats.surface(surfaceId, undefined, undefined, tint, scale, ragged)).band(path, from, to, y, s0, s1, step, 'road');
  const shading = (entry?.shading as Shading | undefined) ?? {};
  if (lod > 1) return;
  const mid = (from + to) / 2;
  const wp = shading.wheelPaths;
  // On a profile the road shader darkens the wheel paths itself (with a texture library);
  // without one (Node, tests) the faint strips stand in.
  if (wp && !(faint && mats.textured)) {
    // On a profile (GPT 05A), wheel paths are only a faint darkening of the road itself, as GPT's
    // road shader drew them; the swatch (05B) keeps the surface's own stronger strips.
    const base = tint ?? (entry?.colour as string | undefined);
    const m = faint && base
      ? mats.surface(surfaceId, undefined, undefined, '#' + new THREE.Color(base).multiplyScalar(0.96).getHexString(), scale)
      : mats.lib(wp.material ?? null, wp.colour ?? '#747575', true, wp.scale);
    for (const o of wp.offsetsM) kit.sheet(m).band(path, mid + o - wp.widthM / 2, mid + o + wp.widthM / 2, y + (wp.liftM ?? 0.01), s0, s1, step);
  }
  const cs = shading.centreStrip;
  if (cs) kit.sheet(mats.lib(cs.material ?? 'materials/ground/grass', cs.colour ?? '#879c51', true, cs.scale)).band(path, mid - cs.widthM / 2, mid + cs.widthM / 2, y + 0.01, s0, s1, step);
}

/** GPT `tint(c, a)`: the colour, brightness varied by ±a/2. */
function tint(st: Study, c: string, a = 0.25): THREE.Color {
  return new THREE.Color(c).multiplyScalar(1 - a / 2 + st.rand() * a);
}

/** GPT layer of a library material, for the stones of a pattern. */
function layerOf(material: string | undefined): number {
  return material === 'materials/timber/planks' ? 1 : material === 'materials/stone/masonry' ? 2 : material === 'materials/road/cobbles' ? 8 : material === 'materials/wall/plaster' ? 0 : -1;
}

/**
 * GPT 05B surface details (study.js 0–16), in GPT's frame: x across (right of the rider, our −x
 * from the road centre `cx`), z along. Patches, cracks, chips, slab joints and individual stones.
 */
function drawDetail(st: Study, shading: Shading, cx: number, half: number): void {
  const R = () => st.rand();
  const X = (x: number) => cx - x;
  const stroke = (x: number, z: number, b: number, l: number, c: string, r = 0, h = 0.028) => st.box(X(x), h, z, b, 0.011, l, c, -1, -r);
  const slab = (x: number, z: number, b: number, l: number, c: string | THREE.Color, h = 0.014, m = -1) => st.box(X(x), h - 0.018, z, b, 0.036, l, c, m);
  const across = Math.min(half - 1, 2.5);
  if (shading.patches) {
    const p = shading.patches, [a, b] = p.sizeM;
    const n = Math.round((p.per100m2 * across * 2 * 90) / 100);
    for (let j = 0; j < n; j++) slab(R() * across * 2 - across, R() * 90 - 45, a + R() * (b - a), a + 0.05 + R() * 2 * (b - a), tint(st, p.colour), 0.01 + j * 0.0002, 6);
  }
  if (shading.cracks) {
    const c = shading.cracks, seg = c.segmentM ?? 0.26;
    const n = Math.round((c.per100m2 * across * 2 * 86) / 100);
    for (let j = 0; j < n; j++) {
      let x = R() * across * 2 - across, z = R() * 86 - 43;
      for (let a = 0; a < (c.segments ?? 12); a++) {
        const r = R() * 2 - 1;
        stroke(x + (seg / 2) * Math.sin(r), z + (seg / 2) * Math.cos(r), 0.023, seg + 0.03, c.colour ?? GPT.D, r);
        x += seg * Math.sin(r);
        z += seg * Math.cos(r);
      }
    }
  }
  if (shading.chips) {
    const c = shading.chips;
    const n = Math.min(4000, Math.round((c.per100m2 * half * 2 * 80) / 100));
    for (let j = 0; j < n; j++) {
      const r = R() * c.sizeM;
      st.put(Shape.Rock, X(R() * 2 * half - half), 0.002, R() * 80 - 40, r, r * 0.28, r * 0.8, tint(st, c.colour, 0.78), -1, R() * 5);
    }
  }
  const p = shading.pattern;
  if (!p) return;
  if (p.type === 'slabs') {
    // Concrete slabs: a centre joint and transverse joints (GPT 4).
    const jc = p.jointColour ?? GPT.D, jw = p.jointM ?? 0.025;
    stroke(0, 0, 0.023, 180, jc);
    for (let z = -88; z < 90; z += p.rowM) stroke(0, z, half * 2, jw, jc);
    return;
  }
  // Individual stones row by row (GPT 11–15): setts, river cobbles, flagstones, pavers, boards.
  const l = p.rowM, [u0, u1] = p.unitM ?? [0.24, 0.32];
  const colour = p.colour ?? GPT.S, layer = layerOf(p.material), vary = p.variation ?? 0.45;
  const reach = 38;
  for (let j = -Math.ceil(reach / l); j < reach / l; j++) {
    let x = -half;
    while (x < half - 0.018) {
      const b = Math.min(half - x, p.type === 'boards' ? 2 * half : p.bond === 'stretcher' ? (x === -half && j % 2 ? u0 / 2 : u0) : u0 + R() * (u1 - u0));
      if (p.type === 'cobbles') st.put(Shape.Blob, X(x + b / 2), -0.026, j * l, b * 0.49, 0.054, l * 0.49, tint(st, colour, vary));
      else slab(x + b / 2, j * l, b - 0.012, l - 0.012, tint(st, colour, vary), 0.016, layer);
      x += b;
    }
  }
}

/** GPT `rail()`: timber posts every 2 m and two rails, both sides (boardwalk). */
function drawRails(st: Study, rails: NonNullable<Shading['rails']>, cx: number, half: number): void {
  const c = rails.colour ?? GPT.B, h = rails.heightM ?? 1.1;
  for (const k of [-1, 1]) {
    const x = cx + k * half;
    for (let z = -40; z <= 40; z += 2) st.box(x, h / 2 - 0.02, z, 0.1, h, 0.1, c);
    for (const y of [0.47, h - 0.05]) st.box(x, y, 0, 0.08, 0.09, 80, c);
  }
}

/** Showroom: GPT's study of the surface on a 180 m road through a grass plot, seen up close. */
export const roadSurface: Generator = {
  kind: 'road-surface',
  anchor: 'line',
  build(entry, ctx) {
    const mats = new Materials(ctx);
    const kit = new Kit();
    const preview = (entry.preview as Record<string, unknown> | undefined) ?? {};
    const half = num(preview.widthM, 7) / 2;
    const shading = (entry.shading as Shading | undefined) ?? {};
    if (ctx.anchor) {
      const { path } = lineOf(ctx, entry);
      drawSurface(kit, mats, entry.id, entry, path, -half, half, 0, ctx.lod);
      const object = kit.build(entry.id, false);
      return { object, size: sizeOf(object) };
    }
    const room = showroom05b(ctx, { frameM: num(preview.frameM, 4), name: entry.id });
    const { st, path } = room;
    drawSurface(kit, mats, entry.id, entry, path, -half, half, 0, ctx.lod);
    // GPT's road is a 0.21 m slab: its edges show above the plot.
    const sides = kit.sheet(mats.surface(entry.id));
    for (const k of [-1, 1]) sides.sweep(path, k > 0 ? [[half, -0.12], [half, 0]] : [[-half, 0], [-half, -0.12]], 0, path.length, path.length, { closed: false });
    const cx = path.at(0)[0];
    if (ctx.lod === 0) drawDetail(st, shading, cx, half);
    if (shading.rails && ctx.lod <= 1) drawRails(st, shading.rails, cx, half);
    return room.finish(kit.build(entry.id, false));
  },
};
