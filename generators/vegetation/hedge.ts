/**
 * Hedges (kind `hedge`) along a mapped line: OSM `barrier=hedge`, field boundaries, gardens.
 *
 * Ported from GPT chapter 04 `main.js` (hedge studies 37–40):
 * - clipped garden hedges: a body with alpha-masked leaf cards on both faces and the top
 *   (GPT: 32 cards per 0.81 m on a face, coloured 1.2–2.2 × the hedge colour). The body is
 *   swept along the mapped line, so any shape works.
 * - the mixed field hedge: at the near levels a row of the listed `species` shrubs every 1.23 m,
 *   0.59–0.94 × their size, grown as card plants (cards.ts) into one mesh set.
 * Far levels (2, 3) are the swept body alone.
 *
 * Without an anchor the showroom uses a straight line of `preview.lengthM` (default 10 m).
 * Triangles grow with the length; clipped, 10 m: about 2.7k / 0.8k / 10 / 6 per level; mixed,
 * 12 m: about 13k / 2.3k / 10 / 6. Draw calls: two or three.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Built, Generator, Lod, Vec2 } from '../../core/generator.ts';
import { along, lineLength, MeshBatch } from '../../core/geometry.ts';
import { rng, seedFor } from '../../core/random.ts';
import { Collector, cardsOf, growCards } from './cards.ts';
import { clamp, flat, num, rounded, scaled } from './common.ts';
import { cardInput } from './plant.ts';
import { Soup, TAU } from './shapes.ts';

interface HedgeSpec {
  style: 'clipped' | 'mixed';
  height: number;
  width: number;
  lumpiness: number;
}

/** Cross-section (offset to the left, height as a share of the hedge height) per level. */
function profile(style: HedgeSpec['style'], lod: Lod): Array<[number, number]> {
  const taper = style === 'clipped' ? 0.9 : 0.75;
  if (lod >= 1) return [[0.5, 0], [0.5 * taper, 1], [-0.5 * taper, 1], [-0.5, 0]];
  return [[0.5, 0], [0.48, 0.5], [0.5 * taper, 0.96], [0, 1.02], [-0.5 * taper, 0.96], [-0.48, 0.5], [-0.5, 0]];
}

/** A seeded wave along the hedge, −1…1: uneven tops of a field hedge. */
function wave(seed: number): (s: number) => number {
  const r = rng(seed);
  const parts = [r.range(0.15, 0.3), r.range(0.5, 0.9), r.range(1.4, 2.2)].map((f) => ({ f, p: r.range(0, TAU) }));
  return (s) => (Math.sin(s * parts[0]!.f + parts[0]!.p) * 0.5 + Math.sin(s * parts[1]!.f + parts[1]!.p) * 0.3 + Math.sin(s * parts[2]!.f + parts[2]!.p) * 0.2);
}

/**
 * Height and width factors of a clipped hedge at distance s: a slow seeded wave along the top
 * (±4 %, a hand-clipped hedge is never level) and rounded ends (the last 0.6 m narrow and drop).
 */
function clippedShape(seed: number, total: number): (s: number) => { h: number; w: number } {
  const top = wave(seedFor(seed, 'top'));
  return (s) => {
    const d = Math.min(s, total - s);
    const t = clamp(d / 0.6, 0, 1);
    const e = Math.sqrt(1 - (1 - t) ** 2);
    return { h: (1 + 0.04 * top(s * 1.7)) * (0.86 + 0.14 * e), w: 0.72 + 0.28 * e };
  };
}

/** The swept body: an indexed tube of the profile along the line, plus end caps. */
function body(points: Vec2[], spec: HedgeSpec, lod: Lod, seed: number): THREE.BufferGeometry[] {
  const total = lineLength(points);
  const step = [0.4, 2, Math.max(2, total / Math.max(1, points.length - 1)), 16][lod]!;
  const stations = Math.max(2, Math.ceil(total / step) + 1);
  const shape = profile(spec.style, lod);
  const top = wave(seedFor(seed, 'top'));
  const bumps = wave(seedFor(seed, 'side'));
  const pos: number[] = [];
  const index: number[] = [];
  const ring = (i: number) => {
    const s = (total * i) / (stations - 1);
    const { p, left } = along(points, s);
    const clip = spec.style === 'clipped' ? clippedShape(seed, total)(s) : { h: 1 + 0.15 * top(s), w: 1 };
    const h = spec.height * clip.h;
    return shape.map(([o, y]) => {
      // Lumps only at the nearest level, and never at the foot (it meets the ground).
      const lump = lod === 0 && y > 0 ? spec.lumpiness * spec.width * bumps(s * 3 + o * 7 + y * 5) : 0;
      const off = o * spec.width * clip.w + Math.sign(o) * lump;
      return [p[0] + left[0] * off, y * h + (o === 0 ? lump : 0), p[1] + left[1] * off] as [number, number, number];
    });
  };
  const rings: Array<Array<[number, number, number]>> = [];
  for (let i = 0; i < stations; i++) {
    const r = ring(i);
    rings.push(r);
    for (const v of r) pos.push(...v);
    if (i === 0) continue;
    const a0 = (i - 1) * shape.length, a1 = i * shape.length;
    for (let k = 0; k < shape.length - 1; k++) index.push(a0 + k, a0 + k + 1, a1 + k + 1, a0 + k, a1 + k + 1, a1 + k);
  }
  const tube = new THREE.BufferGeometry();
  tube.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  tube.setIndex(index);
  tube.computeVertexNormals();
  if (lod === 3) return [tube];
  const caps = new Soup();
  for (const r of [rings[0]!, rings[rings.length - 1]!]) caps.fan(r.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  return [tube, caps.geometry()];
}

function previewLine(entry: Entry): Vec2[] {
  const length = num((entry.preview as Record<string, unknown> | undefined)?.lengthM, 10);
  return [[-length / 2, 0], [length / 2, 0]];
}

/**
 * Leaf cards on a clipped hedge (GPT `blade(…, 'leaf')`): upright cards on both faces, flat
 * ones on the top, 32 + 32 + 32 per 0.81 m at the nearest level, a quarter in the middle distance.
 */
function clippedCards(out: Collector, points: Vec2[], spec: HedgeSpec, colour: THREE.Color, lod: Lod, r: ReturnType<typeof rng>, seed: number): void {
  const total = lineLength(points);
  const shapeAt = clippedShape(seed, total);
  const segment = 0.81;
  const perSegment = lod === 0 ? 32 : 8;
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const tint = () => colour.clone().multiplyScalar(1.2 + r.next() * 0.96);
  const card = (x: number, y: number, z: number, w: number, l: number, c: THREE.Color) => out.add('card', new THREE.Vector3(x, y, z), q, w, l, 1, c, 'leaves');
  for (let i = 0; i < Math.ceil(total / segment); i++) {
    for (let k = 0; k < perSegment; k++) {
      const s = Math.min(total, (i + r.next()) * segment);
      const { p, left, dir } = along(points, s);
      const yaw = Math.atan2(-dir[1], dir[0]);
      const { h: hf, w: wf } = shapeAt(s);
      const h = spec.height * hf, width = spec.width * wf;
      // Faces: the body narrows to 0.9 of its width at the top. Cards reach 0.23 m above it.
      for (const side of [1, -1]) {
        const y = r.next() * h - 0.13 + 0.357 / 2;
        const off = side * (width * 0.5 * (1 - 0.1 * clamp(y / h, 0, 1)) + 0.043);
        q.setFromEuler(e.set(0, yaw, 0));
        card(p[0] + left[0] * off, Math.max(0.05, y), p[1] + left[1] * off, 0.49, 0.357, tint());
      }
      const across = (r.next() - 0.5) * width;
      q.setFromEuler(e.set(-Math.PI / 2, yaw, 0, 'YXZ'));
      card(p[0] + left[0] * across, h * 0.985, p[1] + left[1] * across, 0.461, 0.386, colour);
      // Shoots standing out of the top: an uneven, leafy skyline.
      if (k % 4 === 0) {
        q.setFromEuler(e.set((r.next() - 0.5) * 1.2, r.next() * TAU, 0, 'YXZ'));
        const o = (r.next() - 0.5) * width * 0.8;
        card(p[0] + left[0] * o, h * 0.97 + 0.12, p[1] + left[1] * o, 0.42, 0.3, tint());
      }
    }
  }
  // The two rounded ends.
  for (const end of [0, total]) {
    const { p, left, dir } = along(points, end);
    const out1 = end === 0 ? -1 : 1;
    const { h: hf, w: wf } = shapeAt(end);
    for (let k = 0; k < perSegment / 2; k++) {
      const o = (r.next() - 0.5) * spec.width * wf;
      const y = r.next() * spec.height * hf * 0.95 + 0.05;
      q.setFromEuler(e.set(0, Math.atan2(-dir[1], dir[0]) + Math.PI / 2 + (r.next() - 0.5) * 0.8, 0));
      card(p[0] + left[0] * o + dir[0] * out1 * 0.05, y, p[1] + left[1] * o + dir[1] * out1 * 0.05, 0.45, 0.357, tint());
    }
  }
}

/** A field hedge near by: a row of shrubs every 1.23 m (GPT study 37). */
function shrubRow(out: Collector, entry: Entry, ctx: BuildContext, points: Vec2[], lod: Lod, r: ReturnType<typeof rng>): void {
  const species = ((entry.species as string[] | undefined) ?? []).filter((id) => ctx.catalogue.has(id));
  if (!species.length) return;
  const total = lineLength(points);
  const count = Math.max(1, Math.round(total / 1.23));
  for (let j = 0; j < count; j++) {
    const shrub = ctx.catalogue.get(species[j % species.length]!);
    const cards = cardsOf(shrub);
    const input = cards && cardInput(shrub, { ...ctx, seed: seedFor(ctx.seed, `shrub${j % 4}`) }, lod as 0 | 1);
    if (!cards || !input) continue;
    const { p } = along(points, Math.min(total, (j + 0.5) * (total / count)));
    const size = 0.59 + r.next() * 0.35;
    out.place(new THREE.Matrix4().compose(new THREE.Vector3(p[0], 0, p[1]), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.next() * TAU), new THREE.Vector3(size, size, size)));
    growCards(out, cards, input);
  }
  out.place(null);
}

export const hedge: Generator = {
  kind: 'hedge',
  anchor: 'line',
  build(entry: Entry, ctx: BuildContext): Built {
    const lod = ctx.lod;
    const points = ctx.anchor && (ctx.anchor.type === 'line' || ctx.anchor.type === 'path') ? ctx.anchor.points : previewLine(entry);
    const r = rng(seedFor(ctx.seed, 'hedge'));
    const spec: HedgeSpec = {
      style: entry.style === 'mixed' ? 'mixed' : 'clipped',
      height: Math.max(0.3, num(entry.heightM, 1.8)),
      width: Math.max(0.3, num(entry.widthM, 0.9)),
      lumpiness: clamp(num(entry.lumpiness, 0.06), 0, 0.4),
    };
    const colour = ctx.materials.colour(entry.colour as string | undefined, ctx.seed, '#4f7d3a');
    const near = (c: THREE.Color) =>
      lod <= 1
        ? ctx.materials.surface('materials/ground/grass', { tint: rounded(c), projection: 'box', scale: 0.5, side: THREE.DoubleSide, roughness: 0.95 })
        : flat(ctx, c);
    const batch = new MeshBatch();
    const bodyMaterial = near(scaled(colour, spec.style === 'mixed' ? 0.7 : 0.9));
    // Near a field hedge is its shrubs (GPT); the body stands in from the middle distance.
    if (!(spec.style === 'mixed' && lod <= 1)) for (const g of body(points, spec, lod, ctx.seed)) batch.add(g, bodyMaterial);

    const cards = new Collector();
    if (lod <= 1 && spec.style === 'clipped') clippedCards(cards, points, spec, colour, lod, r, ctx.seed);
    if (lod <= 1 && spec.style === 'mixed') shrubRow(cards, entry, ctx, points, lod, r);

    const group = spec.style === 'mixed' && lod <= 1 ? new THREE.Group() : batch.build(entry.id);
    group.name = entry.id;
    if (!cards.empty) for (const mesh of [...cards.build(entry.id, ctx.materials).children]) group.add(mesh);
    const object = group;
    const box = new THREE.Box3().setFromObject(object);
    return { object, size: { width: box.max.x - box.min.x, depth: Math.max(1, box.max.z - box.min.z), height: spec.height } };
  },
};
