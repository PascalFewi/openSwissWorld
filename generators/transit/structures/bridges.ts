/**
 * Rail bridges as repeatable modules: one arch span of a masonry viaduct, one panel of a steel
 * through truss, and the piers and abutments at their ends.
 *
 * Module frame: x along the line from 0 to the module length, y up with the deck top (the
 * track formation) at 0, z across. Ported from GPT chapter 09A `model.ts` (viaduct and truss),
 * shifted so the formation is at y = 0.
 */
import type { Lod } from '../../../core/generator.ts';
import { COLOURS, Painter, perLod, type P3 } from '../common.ts';

export interface ViaductParams {
  span: number;
  height: number;
  deckWidth: number;
  stone: string;
}

/** Depth from the deck top to the arch springing. */
function springing(span: number): { r: number; y: number; pier: number } {
  const pier = Math.min(2.26, span * 0.2);
  const r = (span - pier) / 2;
  return { r, y: -(2.76 + r), pier };
}

export function viaductPier(p: Painter, v: ViaductParams, x: number): void {
  const { y, pier } = springing(v.span);
  const ground = -Math.max(v.height, -y + 1.5);
  const d = v.deckWidth - 0.1;
  p.box(v.stone, x, (ground + y) / 2, 0, pier, y - ground, d, { finish: 'stone' });
  p.box('#998e7f', x, ground + 0.362, 0, pier + 0.48, 0.724, d + 0.49, { finish: 'stone' });
  p.box('#a99e8e', x, y, 0, pier + 0.42, 0.416, d + 0.17, { finish: 'stone' });
  p.box(v.stone, x, (y - 0.37) / 2, 0, pier, -0.37 - y, d, { finish: 'stone' });
}

/** One arch span from x = 0 to x = span, with the pier at x = 0. */
export function viaductSpan(p: Painter, v: ViaductParams, lod: Lod): void {
  const { r, y } = springing(v.span);
  const half = v.deckWidth / 2;
  viaductPier(p, v, 0);
  // Deck slab, parapets and railing.
  p.box(v.stone, v.span / 2, -0.2, 0, v.span, 0.4, v.deckWidth, { finish: 'stone' });
  for (const k of [-1, 1]) {
    p.box(v.stone, v.span / 2, 0.35, k * (half - 0.16), v.span, 0.73, 0.316, { finish: 'stone' });
    if (lod <= 1) {
      p.box(COLOURS.dark, v.span / 2, 1.36, k * (half - 0.16), v.span, 0.09, 0.089, { finish: 'metal' });
      for (let j = 0.6; j < v.span; j += 1.24) p.box(COLOURS.steel, j, 1.0, k * (half - 0.16), 0.058, 0.81, 0.055, { finish: 'metal' });
    }
  }
  // Arch ring: spandrel faces, voussoirs and soffit.
  const n = perLod(lod, [32, 16, 8, 4]);
  const cx = v.span / 2;
  const point = (i: number, z: number): P3 => [cx + r * Math.cos((i * Math.PI) / n), y + r * Math.sin((i * Math.PI) / n), z];
  const zf = half - 0.05;
  for (let i = 0; i < n; i++) {
    for (const k of [-1, 1]) {
      const a = point(i, k * zf), b = point(i + 1, k * zf);
      p.quad(v.stone, [a, b, [b[0], -0.37, k * zf], [a[0], -0.37, k * zf]], 'stone');
      if (lod <= 1) p.beam(i % 3 === 1 ? '#b0a08b' : '#c8b9a5', [a[0], a[1], k * (zf + 0.02)], [b[0], b[1], k * (zf + 0.02)], 0.319, 'stone', 0.1);
    }
    p.quad('#978d7f', [point(i, -zf), point(i + 1, -zf), point(i + 1, zf), point(i, zf)], 'stone');
  }
}

export interface TrussParams {
  panel: number;
  depth: number;
  width: number;
  colour: string;
  stone: string;
}

/** One truss panel from x = 0 to x = panel; diagonals lean one way or the other. */
export function trussPanel(p: Painter, t: TrussParams, flip: boolean, lod: Lod): void {
  const z = t.width / 2, top = t.depth - 0.13, bottom = -0.125;
  p.box(COLOURS.stone, t.panel / 2, -0.2, 0, t.panel, 0.4, t.width - 0.6, { finish: 'concrete' });
  for (const k of [-1, 1]) {
    for (const y of [bottom, top]) p.box(t.colour, t.panel / 2, y, k * z, t.panel, 0.326, 0.321, { finish: 'metal' });
    p.box(t.colour, 0, (bottom + top) / 2, k * z, 0.221, top - bottom, 0.248, { finish: 'metal' });
    p.beam(t.colour, [0, flip ? top : bottom, k * z], [t.panel, flip ? bottom : top, k * z], 0.23, 'metal');
    if (lod === 0) for (const y of [bottom + 0.05, top - 0.03]) p.box(t.colour, 0, y, k * (z + 0.17), 0.544, 0.503, 0.081, { finish: 'metal' });
  }
  if (lod <= 2) p.box(t.colour, 0, top + 0.02, 0, 0.204, 0.208, t.width + 0.37, { finish: 'metal' });
  if (lod <= 1) {
    p.beam(t.colour, [0, top, z], [t.panel, top, -z], 0.107, 'metal');
    p.box(t.colour, 0, bottom, 0, 0.18, 0.3, t.width, { finish: 'metal' });
  }
}

export interface GirderParams {
  span: number;
  depth: number;
  width: number;
  height: number;
  colour: string;
}

/** One span of a deck girder bridge from x = 0 to x = span, with its concrete pier at x = 0. */
export function girderSpan(p: Painter, g: GirderParams, lod: Lod, pier: boolean): void {
  const half = g.width / 2;
  p.box(COLOURS.concrete, g.span / 2, -0.15, 0, g.span, 0.3, g.width, { finish: 'concrete' });
  for (const k of [-1, 1]) {
    // Plate girder: web with top and bottom flanges.
    const z = k * (half - 0.7);
    p.box(g.colour, g.span / 2, -0.3 - g.depth / 2, z, g.span, g.depth, 0.04, { finish: 'metal' });
    if (lod <= 2) for (const y of [-0.32, -0.28 - g.depth]) p.box(g.colour, g.span / 2, y, z, g.span, 0.05, 0.45, { finish: 'metal' });
    if (lod <= 1) {
      for (let x = 1; x < g.span; x += 2) p.box(g.colour, x, -0.3 - g.depth / 2, z + k * 0.08, 0.12, g.depth - 0.1, 0.12, { finish: 'metal' });
      p.box(COLOURS.steel, g.span / 2, 1.05, k * (half - 0.05), g.span, 0.06, 0.06, { finish: 'metal' });
      for (let x = 0.5; x < g.span; x += 1.5) p.box(COLOURS.steel, x, 0.55, k * (half - 0.05), 0.05, 1.0, 0.05, { finish: 'metal' });
    }
  }
  if (lod <= 1) for (let x = 2; x < g.span; x += 4) p.box(g.colour, x, -0.3 - g.depth / 2, 0, 0.1, g.depth * 0.6, g.width - 1.4, { finish: 'metal' });
  if (pier) {
    const h = Math.max(1, g.height - g.depth - 0.3);
    p.box(COLOURS.concrete, 0, -g.depth - 0.3 - h / 2, 0, 1.6, h, g.width - 0.4, { finish: 'concrete' });
    p.box(COLOURS.concrete, 0, -g.depth - 0.4, 0, 2.0, 0.2, g.width, { finish: 'concrete' });
  }
}

/** A masonry abutment under the end of a truss, the bridge extending towards +x. */
export function trussAbutment(p: Painter, t: TrussParams, height: number): void {
  p.box(t.stone, -0.6, -height / 2 - 0.4, 0, 2.49, height, t.width + 0.8, { finish: 'stone' });
}
