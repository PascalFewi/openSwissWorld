/**
 * Tunnel portals, the spiral tunnel study and the protective gallery.
 *
 * Portal frame: the face at x = 0, the bore going into the hill towards −x, the track leaving
 * towards +x; the formation at y = 0. Gallery bays run from x = 0 to x = bay, the uphill wall on
 * the left (−z) unless the data says otherwise. Ported from GPT chapter 09A `model.ts`
 * (`portal()`, tunnel, spiral and gallery blocks), shifted so the formation is at y = 0.
 */
import type { Lod } from '../../../core/generator.ts';
import { COLOURS, Painter, perLod, type P3 } from '../common.ts';

export interface PortalParams {
  radius: number;
  springing: number;
  width: number;
  height: number;
  stone: string;
}

export function portal(p: Painter, o: PortalParams, lod: Lod, closed = true): void {
  const { radius: r, springing: h, stone } = o;
  const half = o.width / 2;
  const n = perLod(lod, [28, 16, 10, 4]);
  const pier = half - r;
  for (const k of [-1, 1]) {
    // Abutments either side of the opening, quoins, impost blocks.
    p.box(stone, 0, o.height / 2, k * (r + pier / 2), 0.976, o.height, pier, { finish: 'stone' });
    if (lod <= 1) p.box('#ccbfaa', 0.342, h / 2, k * (r + 0.16), 0.49, h, 0.324, { finish: 'stone' });
    if (lod <= 2) p.box('#d0c6b5', 0.31, h, k * (r + 0.18), 0.589, 0.193, 0.6, { finish: 'stone' });
  }
  for (let j = 0; j < n; j++) {
    const a = (j * Math.PI) / n, b = ((j + 1) * Math.PI) / n;
    const pt = (q: number, x: number): P3 => [x, h + r * Math.sin(q), r * Math.cos(q)];
    const pa = pt(a, 0.498), pb = pt(b, 0.498);
    p.quad(stone, [pa, pb, [pb[0], o.height - 0.15, pb[2]], [pa[0], o.height - 0.15, pa[2]]], 'stone');
    p.quad('#776f63', [pa, pb, pt(b, -1.533), pt(a, -1.533)], 'stone');
    if (lod <= 1) p.beam(j % 3 ? '#c9bba7' : '#b2a38b', pa, pb, 0.327, 'stone', 0.15);
  }
  // Coping across the top.
  p.box(COLOURS.concrete, 0, o.height, 0, 1.184, 0.291, o.width, { finish: 'concrete' });
  // A dark plane closes the bore a little way in (only as high as the arch, so it never shows
  // above the portal).
  if (closed) p.box('#23282a', -1.6, (h + r) / 2, 0, 0.05, h + r, r * 2, { finish: 'matte' });
}

/**
 * Showroom context of a portal (GPT `tunnel` block): lined bore, wing walls, the roof slab over
 * the bore and the rocky mound wrapping round the portal, with a grassy crown.
 * GPT's coordinates are shifted by the portal position (x 2.344) and the formation (y +0.603).
 */
export function portalCut(p: Painter, o: PortalParams, lod: Lod): void {
  const X = -2.344, Y = 0.603;
  for (const k of [-1, 1]) {
    p.box('#716b61', -3.697 + X, 1.969 + Y, k * 3.176, 11.64, 5.066, 1.728, { finish: 'stone' });
    if (lod <= 2) p.box(o.stone, 3.977 + X, 0.675 + Y, k * 4.212, 4.452, 2.529, 0.608, { ry: -k * 0.391, finish: 'stone' });
  }
  p.box('#5f5b54', -3.897 + X, 5.483 + Y, 0, 11.27, 0.566, 7.414, { finish: 'rock' });
  p.box('#23282a', -7.943 + X, 2.416 + Y, 0, 0.193, 5.777, 5.469, { finish: 'matte' });
  const n = perLod(lod, [14, 10, 6, 3]);
  const hill = (x: number, q: number): P3 => [x + X, -0.568 + Y + Math.sin(q) * 8.76, Math.cos(q) * 8.305];
  const front = (q: number): P3 => [1.811 + X, Math.min(5.729, -0.569 + Math.sin(q) * 7.63) + Y, Math.cos(q) * 3.94];
  for (let j = 0; j < n; j++) {
    const a = (Math.PI * j) / n, b = (Math.PI * (j + 1)) / n;
    const crown = j > (n * 5) / 14 && j < (n * 10) / 14;
    p.quad(crown ? COLOURS.moss : '#868175', [hill(-9.483, a), hill(-9.483, b), hill(-0.132, b), hill(-0.132, a)], crown ? 'grass' : 'rock');
    p.quad('#958e80', [hill(-0.132, a), hill(-0.132, b), front(b), front(a)], 'rock');
    p.quad('#817d71', [hill(-9.483, a), hill(-9.483, b), [-9.483 + X, -0.579 + Y, 0]], 'rock');
  }
}

/** The cutaway study of a spiral tunnel: one climbing turn, its walls and partial roof. */
export function spiral(p: Painter, o: PortalParams & { turnRadius: number; rise: number }, lod: Lod): void {
  const n = perLod(lod, [150, 90, 54, 16]);
  const R = o.turnRadius;
  const pt = (t: number, off: number, y: number): P3 => [Math.sin(t * Math.PI * 2) * (R + off), o.rise * t + y, Math.cos(t * Math.PI * 2) * (R + off) - R];
  for (let j = 0; j < n; j++) {
    const a = j / n, b = (j + 1) / n;
    p.quad('#938a80', [pt(a, -2.14, 0.32), pt(a, 2.14, 0.32), pt(b, 2.14, 0.32), pt(b, -2.14, 0.32)], 'ballast');
    if (lod >= 3) continue;
    for (const k of [-1, 1]) {
      if (lod <= 2) p.beam(COLOURS.silver, pt(a, k * 0.531, 0.565), pt(b, k * 0.531, 0.565), 0.09, 'metal');
      p.quad(k === 1 ? '#948979' : '#ada493', [pt(a, k * 2.14, 0.15), pt(b, k * 2.14, 0.15), pt(b, k * 2.14, 3.48), pt(a, k * 2.14, 3.48)], 'stone');
    }
    if (lod <= 1) p.beam(COLOURS.wood, pt(a, -1.04, 0.44), pt(a, 1.04, 0.44), 0.174, 'timber');
    if (j % 6 === 0 || j < n * 0.136 || j > n * 0.814) {
      const arc = perLod(lod, [10, 6, 4, 2]);
      for (let q = 0; q < arc; q++) {
        const edge = (t: number, s: number) => pt(t, 2.14 * Math.cos((Math.PI * s) / arc), 3.48 + 2.14 * Math.sin((Math.PI * s) / arc));
        p.quad('#b7aa91', [edge(a, q), edge(a, q + 1), edge(b, q + 1), edge(b, q)], 'stone');
      }
    }
  }
  // One masonry face from the lower portal's coping up to the upper portal.
  if (o.rise > o.height) p.box(o.stone, 0, (o.height + o.rise) / 2, 0, 0.976, o.rise - o.height, o.width, { finish: 'stone' });
  // Approach decks with track to the lower and the upper portal (GPT `spiral`, y + 0.6).
  for (const k of [-1, 1]) {
    const y = (k > 0 ? o.rise : 0) + 0.6;
    p.box('#a59d89', k * 5.278, y - 0.329, 0, 10.556, 0.303, 2.744, { finish: 'ballast' });
    if (lod >= 3) continue;
    for (const e of [-1, 1]) p.box(COLOURS.steel, k * 5.278, y - 0.054, e * 0.532, 10.556, 0.091, 0.084, { finish: 'metal' });
    if (lod <= 1) for (let j = 0; j < 15; j++) p.box(COLOURS.wood, k * (j + 0.5) * 0.705, y - 0.144, 0, 0.186, 0.094, 1.97, { finish: 'timber' });
  }
}

export interface GalleryParams {
  bay: number;
  height: number;
  width: number;
  /** −1: uphill wall on the left (−z); +1 on the right. */
  uphill: number;
}

/** One bay of a protective gallery: uphill wall, roof slab, downhill pier and strut. */
export function galleryBay(p: Painter, g: GalleryParams, lod: Lod): void {
  // Faithful port of GPT chapter 09A `gallery` (y + 0.607: GPT's y = 0 is the top of rail;
  // its −Z, the uphill side, is our z·uphill). One bay of the GPT block, repeated along the line.
  const u = g.uphill;
  const y0 = 0.607;
  p.box(COLOURS.stone, g.bay / 2, 2.418 + y0, u * 2.599, g.bay, g.height, 0.604, { finish: 'stone' });
  p.box(COLOURS.concrete, g.bay / 2, 5.576 + y0, 0, g.bay, 0.524, g.width + 0.809, { rx: 0.046 * u, finish: 'concrete' });
  p.box(COLOURS.concrete, 0.262, 2.321 + y0, -u * 2.246, 0.524, 5.848, 0.612, { finish: 'concrete' });
  if (lod <= 1) p.beam(COLOURS.concrete, [0.262, 3.631 + y0, -u * 2.25], [0.262, 5.341 + y0, -u * 1.165], 0.424, 'concrete');
  p.box(COLOURS.concrete, g.bay / 2, 0.099 + y0, -u * 2.269, g.bay, 0.694, 0.391, { finish: 'concrete' });
  if (lod >= 3) return;
  // The slope above: grass on the roof slab and a rock face behind it.
  const moss: P3[] = [[0, 5.889 + y0, u * 2.911], [g.bay, 5.889 + y0, u * 2.911], [g.bay, 8.322 + y0, u * 6.475], [0, 8.322 + y0, u * 6.475]];
  p.quad(COLOURS.moss, moss, 'grass');
  p.box(COLOURS.stone, g.bay / 2, 3.849 + y0, u * 6.48, g.bay, 8.906, 0.15, { finish: 'rock' });
}

/** The rock end of the slope at either end of a gallery (GPT `gallery` end polygons). */
export function galleryEnd(p: Painter, g: GalleryParams): void {
  const u = g.uphill;
  const y0 = 0.607;
  const face: P3[] = [[0, -0.58 + y0, u * 2.711], [0, 5.889 + y0, u * 2.711], [0, 8.322 + y0, u * 6.475], [0, -0.58 + y0, u * 6.475]];
  p.quad(COLOURS.stone, face, 'rock');
  p.quad(COLOURS.stone, [...face].reverse(), 'rock');
}
