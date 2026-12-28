/**
 * Showroom scenery around a road profile, ported from GPT chapter 05A `main.js` `build()`: the
 * grass plot, trees, village houses, planters and benches, parked cars, grass tufts and stones
 * along tracks, cairns, the village side spur and the residential crossing. Only drawn without an
 * anchor; the game places its own trees and houses.
 *
 * Each profile lists its scenery under `preview.scenery` (one item per GPT feature), e.g.
 *   - { item: trees, count: 155, offsetM: 2, spreadM: 44, heightM: [4, 16], pineShare: 0.66 }
 *   - { item: houses, everyM: 13, setbackM: 1.54, widthM: 10.7, heightM: 9 }
 *
 * Offsets in the items are GPT's: measured to the right of travel (our paths measure to the left,
 * `P()` converts). Distances along the path start where the showroom stretch starts.
 */
import { GPT, house, Shape, type Study } from './study.ts';
import type { Path, Vec3 } from './common.ts';

type Item = Record<string, unknown> & { item: string };

const n = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const pair = (v: unknown, d: [number, number]): [number, number] => (Array.isArray(v) && v.length === 2 ? [Number(v[0]), Number(v[1])] : d);

/** GPT `P(s, d)`: the point d to the right of the path at s, and GPT's heading angle there. */
export function gptPoint(path: Path, s: number, d = 0, y = 0): [number, number, number, number] {
  const p = path.at(s, -d, y);
  const a = path.at(s - 0.02), b = path.at(s + 0.02);
  return [p[0], p[1], p[2], Math.atan2(b[0] - a[0], a[2] - b[2])];
}

/** GPT `item(s, d, y, w, h, l, c, m, r)`: a box on the path, turned with it. */
function item(st: Study, path: Path, s: number, d: number, y: number, w: number, h: number, l: number, c: string, m = -1, r = 0): void {
  const [x, v, z, a] = gptPoint(path, s, d);
  st.box(x, v + y, z, w, h, l, c, m, -a, r);
}

/** GPT `band(a, b, h, c, m, start, end, step)`: a strip between two offsets right of the path. */
export function gptBand(st: Study, path: Path, a: number | ((s: number) => number), b: number | ((s: number) => number), h: number, c: string, m: number, start: number, end: number, step: number): void {
  const at = (s: number, d: number | ((s: number) => number)): Vec3 => {
    const p = gptPoint(path, s, typeof d === 'function' ? d(s) : d, h);
    return [p[0], p[1], p[2]];
  };
  for (let s = start; s < end - 1e-5; s += step) {
    const e = Math.min(end, s + step);
    st.quad(at(s, a), at(s, b), at(e, b), at(e, a), c, m);
  }
}

/**
 * The grass (or rock) plot under the stretch: a level rectangle centred on the origin, ±halfWidthM
 * across and 42 m beyond both ends (GPT: 144 m to each side), following the illustrated grade,
 * with a skirt down its outer edge as GPT closed the underside of its plot.
 */
function plot(st: Study, path: Path, it: Item, grade: number): void {
  const L = path.length, w = n(it.halfWidthM, 70), z0 = -L / 2 - n(it.beforeM, 42), z1 = -z0;
  const colour = String(it.colour ?? GPT.grass), layer = n(it.layer, 9), skirt = n(it.skirtM, 16);
  const step = st.lod === 0 ? 4 : 12;
  const y = (z: number) => (z * grade) / 100 - 0.052;
  for (let z = z0; z < z1 - 1e-6; z += step) {
    const e = Math.min(z1, z + step);
    for (let x = -w; x < w - 1e-6; x += step * 4) {
      const X = Math.min(w, x + step * 4);
      st.quad([x, y(z), z], [x, y(e), e], [X, y(e), e], [X, y(z), z], colour, layer);
    }
    for (const k of [-1, 1]) st.quad([k * w, y(z), z], [k * w, y(e), e], [k * w, y(e) - skirt, e], [k * w, y(z) - skirt, z], colour, layer);
  }
  for (const z of [z0, z1]) st.quad([-w, y(z), z], [w, y(z), z], [w, y(z) - skirt, z], [-w, y(z) - skirt, z], colour, layer);
}

/** GPT's 155 trees around the plot. */
function trees(st: Study, path: Path, it: Item, half: number): void {
  const L = path.length;
  const count = st.lod === 0 ? n(it.count, 155) : Math.round(n(it.count, 155) / 3);
  const [h0, h1] = pair(it.heightM, [4, 16]);
  const near = n(it.nearM, half) + n(it.offsetM, 2);
  const spread = n(it.spreadM, 44), minD = n(it.minDistM, 0), pine = n(it.pineShare, 0.66);
  const skip = it.skip as { side?: number; s: number; halfM: number } | undefined;
  for (let j = 0; j < count; j++) {
    const s = st.rand() * L, k = st.rand() < 0.5 ? 1 : -1;
    const d = near + st.rand() * spread;
    const h = h0 + st.rand() * (h1 - h0), isPine = st.rand() < pine;
    if (d < minD) continue;
    if (skip && (skip.side ?? k) === k && Math.abs(s - skip.s) < skip.halfM) continue;
    const [x, y, z] = gptPoint(path, s, k * d);
    if (st.clear(x, z)) st.tree(x, z, h, isPine, y, String(it.leaf ?? GPT.leaf));
  }
}

/** GPT village houses on one or both sides, with optional street trees between them. */
function houses(st: Study, path: Path, it: Item, half: number): void {
  const L = path.length, every = n(it.everyM, 13);
  const sides = it.sides === 'left' ? [-1] : it.sides === 'right' ? [1] : [-1, 1];
  const setback = half + n(it.setbackM, 1.2), w = n(it.widthM, 10.7), h = n(it.heightM, 9), depth = n(it.depthM, 7);
  const skip = it.skip as { side: number; s: number; halfM: number } | undefined;
  const street = it.streetTrees as { offsetM?: number; aheadM?: number; heightM?: number } | undefined;
  for (const k of sides)
    for (let s = n(it.startM, 6); s < L - n(it.endM, 5); s += every) {
      if (skip && k === skip.side && Math.abs(s - skip.s) < skip.halfM) continue;
      const [x, y, z, a] = gptPoint(path, s, k * (setback + depth / 2));
      if (!st.clear(x, z)) continue;
      house(st, [x, y, z], a, k, w, h, depth);
      if (street) {
        const [tx, ty, tz] = gptPoint(path, s + n(street.aheadM, 5), k * n(street.offsetM, 5));
        st.tree(tx, tz, n(street.heightM, 5), false, ty);
      }
    }
}

/** Stone planters with a tree, alternating sides; optional benches (GPT 7, 8). */
function planters(st: Study, path: Path, it: Item, half: number): void {
  const L = path.length;
  for (let s = n(it.startM, 7); s < L; s += n(it.everyM, 11)) {
    const k = Math.round(s) % 2 ? 1 : -1;
    const d = k * (half - 0.68);
    item(st, path, s, d, 0.37, 0.98, 0.74, 2.47, GPT.stone, 10);
    const [x, y, z] = gptPoint(path, s, d);
    st.tree(x, z, n(it.treeM, 3.9), false, y);
    if (it.benches) {
      item(st, path, s + 3, k * 3, 0.46, 0.69, 0.154, 2, GPT.wood, 1);
      for (const m of [-0.72, 0.72]) item(st, path, s + 3 + m, k * 3, 0.214, 0.42, 0.432, 0.14, GPT.dark);
    }
  }
}

/** A stone gutter strip on the centre line (GPT 7–9: central drainage). */
function gutter(st: Study, path: Path, it: Item): void {
  const w = n(it.widthM, 0.356) / 2;
  gptBand(st, path, -w, w, 0.024, String(it.colour ?? GPT.stone), 8, 0, path.length, st.lod === 0 ? 1 : 4);
}

/** Parked cars in bays on both sides (GPT 12). */
function cars(st: Study, path: Path, it: Item): void {
  const L = path.length, off = n(it.offsetM, 5.82);
  const colours = ['#903e35', '#355869', '#d8dbdb', '#485155'];
  for (let j = 2; j < 54; j += 3) {
    const k = j % 2 ? 1 : -1, s = 3.3 + j * 2.6, d = k * off, c = colours[j % 4]!;
    if (s > L - 2) break;
    item(st, path, s, d, 0.536, 4.26, 0.69, 1.826, c);
    item(st, path, s, d, 1.031, 2.61, 0.696, 1.66, '#293945');
    item(st, path, s, d, 1.366, 2.636, 0.118, 1.693, c);
    if (st.lod > 0) continue;
    const [x, y, z, a] = gptPoint(path, s, d);
    // Wheels: short cylinders across the car (axis along the bay).
    for (const b of [-1, 1])
      for (const w of [-1, 1]) {
        const ax = b * 1.42, az = w * 0.854;
        st.put(Shape.Cylinder, x + Math.cos(a) * az + Math.sin(a) * ax, y + 0.319, z + Math.sin(a) * az - Math.cos(a) * ax, 0.31, 0.191, 0.31, GPT.dark, -1, -a, Math.PI / 2);
      }
  }
}

/** Grass tufts and stones along the edges of tracks and trails (GPT: 1800 random items). */
function edges(st: Study, path: Path, it: Item, half: number): void {
  const L = path.length, count = st.lod === 0 ? n(it.count, 1800) : Math.round(n(it.count, 1800) / 4);
  const rockEvery = n(it.rockEvery, 0), rockMax = n(it.rockM, 0.5), tufts = it.tufts !== false;
  for (let j = 0; j < count; j++) {
    const s = st.rand() * L, k = st.rand() < 0.5 ? 1 : -1, d = k * (half + st.rand() * n(it.spreadM, 3));
    const p = gptPoint(path, s, d);
    const size = st.rand();
    if (rockEvery && j % rockEvery === 0) st.rock(p[0], p[1], p[2], Math.min(Math.abs(d) - half + 0.128, size * rockMax));
    else if (tufts) st.put(Shape.Cone, p[0], p[1] + 0.049, p[2], 0.064, 0.126 + size * 0.26, 0.066, GPT.grass);
  }
}

/** Cairns: four stacked stones every 17 m (GPT 24, alpine route). */
function cairns(st: Study, path: Path, it: Item): void {
  for (let s = 6; s < path.length; s += n(it.everyM, 17)) {
    const [x, h, z] = gptPoint(path, s, n(it.offsetM, 1.12));
    for (let j = 0; j < 4; j++) st.put(Shape.Rock, x, h + j * 0.162, z, 0.364 - j * 0.059, 0.123, 0.291 - j * 0.04, GPT.stone);
  }
}

/** The unmarked side junction of the village road (GPT 5): a spur flaring into the street. */
function spur(st: Study, path: Path, it: Item, half: number): void {
  const s0 = n(it.atM, 74), k = n(it.side, 1), colour = String(it.colour ?? '#616469');
  const at = (u: number, f: number): Vec3 => {
    const reach = 2.24 + 1.76 * (1 - Math.min(1, u / 4)) ** 2;
    const p = gptPoint(path, s0 + k * f * reach, half + u, 0.003);
    return [p[0], p[1], p[2]];
  };
  for (const kk of [-1, 1]) {
    const spurAt = (u: number, f: number) => at(u, kk * f);
    for (let j = 0; j < (st.lod === 0 ? 168 : 42); j++) {
      const a = (j * 42) / (st.lod === 0 ? 168 : 42), b = a + 42 / (st.lod === 0 ? 168 : 42);
      st.quad(spurAt(a, 0), spurAt(a, 1), spurAt(b, 1), spurAt(b, 0), colour, 6);
    }
  }
}

/** Yellow pedestrian crossing stripes across the street (GPT 6). */
function crossing(st: Study, path: Path, it: Item): void {
  const s0 = n(it.atM, 58), l = n(it.lengthM, 3);
  for (let j = -2; j <= 2; j++) gptBand(st, path, j - 0.24, j + 0.24, 0.026, String(it.colour ?? GPT.yellow), -1, s0, s0 + l, l);
}

/** Loose rocks on the slopes around a pass road (GPT 27: 210 rocks). */
function boulders(st: Study, path: Path, it: Item): void {
  const count = st.lod === 0 ? n(it.count, 210) : Math.round(n(it.count, 210) / 3);
  const [x0, z0] = [n(it.clearXM, 30), n(it.clearZM, 48)];
  for (let j = 0; j < count; j++) {
    const x = st.rand() * 100 - 50, z = st.rand() * 117 - 58, r = st.rand() * n(it.sizeM, 3);
    if (Math.abs(x) < x0 && Math.abs(z) < z0) continue;
    st.rock(x, land(x, z), z, r);
  }
}

/** GPT's pass-road hillside: rises towards +x, folded along z (05A `land()`). */
export function land(x: number, z: number): number {
  return x * 0.291 - 0.07 * Math.cos(((x + 24) * Math.PI) / 24) * Math.max(-31, Math.min(31, z)) - 2.24;
}

/** The hillside the hairpins climb (GPT 27): a 152 m square of grass on `land()`. */
function terrain(st: Study, it: Item): void {
  const w = n(it.halfWidthM, 76), dx = st.lod === 0 ? 1 : 4, dz = st.lod === 0 ? 4 : 8;
  const colour = String(it.colour ?? GPT.grass);
  for (let x = -w; x < w; x += dx)
    for (let z = -w; z < w; z += dz)
      st.quad([x, land(x, z), z], [x, land(x, z + dz), z + dz], [x + dx, land(x + dx, z + dz), z + dz], [x + dx, land(x + dx, z), z], colour, 9);
}

/** Grass and cut rock fitting the road ribbon into the hillside (GPT 27: 4 m bands to 12 m out). */
function banks(st: Study, path: Path, it: Item): void {
  const L = path.length, step = st.lod === 0 ? 0.5 : 2;
  for (let s = 0; s < L; s += step)
    for (const k of [-1, 1]) {
      const e = Math.min(L, s + step);
      const a = (u: number, d: number): Vec3 => {
        const p = gptPoint(path, u, k * d);
        const lift = -0.06 + Math.max(0, d - 4) * (k * Math.cos(p[3]) * n(it.slope, 0.265));
        return [p[0], p[1] + lift, p[2]];
      };
      for (const d of [0, 4, 8]) st.quad(a(s, d), a(s, d + 4), a(e, d + 4), a(e, d), d === 8 ? GPT.stone : GPT.grass, d === 8 ? 10 : 9);
    }
}

/** GPT `wall(d, h, c, m, start, end, w, offset)`: a wall along the path, d right of centre. */
function wall(st: Study, path: Path, it: Item): void {
  const d = n(it.offsetM, 3.58), h = n(it.heightM, 0.81), w = n(it.widthM, 0.467), off = n(it.liftM, 0);
  const c = String(it.colour ?? GPT.stone), m = n(it.layer, 8);
  const ranges = (it.ranges as Array<[number, number]> | undefined) ?? [[0, path.length]];
  const step = st.lod === 0 ? 0.5 : 2;
  const pos = (s: number, o: number, y: number): Vec3 => {
    const p = gptPoint(path, s, o, y);
    return [p[0], p[1], p[2]];
  };
  for (const [a, b0] of ranges) {
    const b = Math.min(path.length, b0);
    gptBand(st, path, d - w / 2, d + w / 2, h + off, c, m, a, b, step);
    for (const k of [-1, 1])
      for (let s = a; s < b; s += step) {
        const e = Math.min(b, s + step), o = d + (w * k) / 2;
        st.quad(pos(s, o, off - 0.12), pos(e, o, off - 0.12), pos(e, o, h + off), pos(s, o, h + off), c, m);
      }
    for (const s of [a, b]) st.quad(pos(s, d - w / 2, off - 0.12), pos(s, d + w / 2, off - 0.12), pos(s, d + w / 2, off + h), pos(s, d - w / 2, off + h), c, m);
  }
}

/** The grassed hillside either side of a flight of steps and the landing at the top (GPT 25). */
function stepSlopes(st: Study, it: Item): void {
  const shift = n(it.dropM, 0), top = n(it.topM, 11.2);
  for (const k of [-1, 1]) {
    st.box(k * 35, 5.55 + shift - 8, -51, 70, 11.29 + 16, 70, GPT.grass, 9);
    for (let z = -16; z < 16; z += 0.4) {
      const h = (16 - z) * 0.35 - 0.118 + shift;
      st.quad([k * 1.1, h, z], [k * 70, h, z], [k * 70, h + 0.14, z - 0.4], [k * 1.1, h + 0.14, z - 0.4], GPT.grass, 9);
    }
    // Below the first step: level ground to the plot's edge, with a skirt.
    st.box(k * 35, shift - 8.12, 51, 70, 16, 70, GPT.grass, 9);
  }
  st.box(0, shift - 8.12, 51, 2.2, 16, 70, GPT.grass, 9);
  st.box(0, top + shift - 0.08, -36, 2.2, 0.16, 40, GPT.grey, 8);
}

/** The roundabout island planting and the trees along the arms (GPT 28). */
function island(st: Study, it: Item): void {
  st.tree(0, 0, n(it.treeM, 8), false, 0.105);
  for (let j = 0; j < 31; j++) st.put(Shape.Rock, 4.84 * Math.cos(j), 0.43, 4.84 * Math.sin(j), 0.93, 0.69, 0.96, GPT.green);
  const arms = n(it.arms, 4);
  for (let k = 0; k < arms; k++) {
    const a = (k * Math.PI * 2) / arms;
    for (const q of [-1, 1])
      for (let s = 25; s < 77; s += 10) {
        const x = Math.cos(a) * 10 * q + Math.sin(a) * s, z = Math.cos(a) * s - Math.sin(a) * 10 * q;
        if (st.clear(x, z)) st.tree(x, z, 6 + st.rand() * 3, false);
      }
  }
}

/** Builds every scenery item of a profile into the study. */
export function drawScenery(st: Study, path: Path, items: Item[], half: number, grade = 0): void {
  for (const it of items) {
    switch (it.item) {
      case 'terrain': terrain(st, it); break;
      case 'banks': banks(st, path, it); break;
      case 'wall': wall(st, path, it); break;
      case 'step-slopes': stepSlopes(st, it); break;
      case 'island': island(st, it); break;
      case 'plot': plot(st, path, it, grade); break;
      case 'trees': trees(st, path, it, half); break;
      case 'houses': houses(st, path, it, half); break;
      case 'planters': planters(st, path, it, half); break;
      case 'gutter': gutter(st, path, it); break;
      case 'cars': cars(st, path, it); break;
      case 'edges': edges(st, path, it, half); break;
      case 'cairns': cairns(st, path, it); break;
      case 'spur': spur(st, path, it, half); break;
      case 'crossing': crossing(st, path, it); break;
      case 'boulders': boulders(st, path, it); break;
    }
  }
}
