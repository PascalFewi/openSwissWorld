/**
 * Boulders and stones (kind `rock`), for verges, pastures, forest floors and shores.
 *
 * Ported from GPT chapter 04 `main.js` (studies "Stones" and "Boulders": instanced
 * icosahedra squashed and tinted per copy). Here each stone is a seeded, lumpy, flat-shaded
 * icosphere with a flat underside sunk a little into the ground, in the library's rock material.
 * Optional moss on the faces that look up.
 *
 * Levels: a boulder is 180 / 80 / 20 / 8 triangles; a cluster of stones uses fewer, coarser
 * stones further away.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Built, Generator, Lod } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { rng, seedFor, type Rng } from '../../core/random.ts';
import { clamp, num, rounded, scaled } from './common.ts';
import { blob, GOLDEN, pebble, placed, splitByFacing, TAU } from './shapes.ts';

interface Stone {
  x: number;
  z: number;
  size: number;
}

function stoneGeometry(lod: Lod, seed: number, coarse: boolean): THREE.BufferGeometry {
  if (lod === 3 || (coarse && lod === 2)) return pebble();
  const detail = coarse ? [1, 0, 0][lod]! : [2, 1, 0][lod]!;
  return blob({ detail, seed, lumpiness: 0.3, faceted: true, floor: -0.4 });
}

function layout(entry: Entry, lod: Lod, r: Rng): Stone[] {
  const size = Math.max(0.05, num(entry.sizeM, 1.4));
  if (entry.form !== 'stones') return [{ x: 0, z: 0, size: size * r.range(0.8, 1.2) }];
  const all = Math.max(1, Math.round(num(entry.count, 9)));
  const spread = num(entry.patchM, 1.6) / 2;
  const stones = Array.from({ length: all }, (_, i) => {
    const a = i * GOLDEN + r.range(-0.4, 0.4);
    const d = spread * Math.sqrt((i + 0.5) / all);
    return { x: Math.cos(a) * d, z: Math.sin(a) * d, size: size * r.range(0.3, 1) };
  });
  // Far away only the biggest stones remain.
  stones.sort((a, b) => b.size - a.size);
  return stones.slice(0, [all, all, Math.min(all, 3), 1][lod]!);
}

export const rock: Generator = {
  kind: 'rock',
  build(entry: Entry, ctx: BuildContext): Built {
    const lod = ctx.lod;
    const r = rng(seedFor(ctx.seed, 'rock'));
    const colour = ctx.materials.colour(entry.colour as string | undefined, ctx.seed, '#8e8b84');
    const tint = rounded(scaled(colour, r.range(0.88, 1.1)));
    const stoneMaterial = lod <= 1 ? ctx.materials.surface('materials/ground/rock', { tint, projection: 'box', scale: 0.4 }) : ctx.materials.plain(tint);
    const moss = clamp(num(entry.moss, 0), 0, 1);
    const mossMaterial = moss > 0 && lod <= 1 ? ctx.materials.surface('materials/ground/grass', { tint: rounded(ctx.materials.colour((entry.mossColour as string) ?? '#687c44')), projection: 'top', scale: 0.4 }) : null;
    const heightRatio = clamp(num(entry.heightRatio, 0.65), 0.2, 1.5);
    const coarse = entry.form === 'stones';
    const batch = new MeshBatch();
    let top = 0;
    let reach = 0;
    for (const [i, stone] of layout(entry, lod, r).entries()) {
      const half = stone.size / 2;
      const sx = half * r.range(0.95, 1.25), sy = half * heightRatio * r.range(0.8, 1.15), sz = half * r.range(0.75, 1);
      const matrix = placed(stone.x, sy * 0.25, stone.z, sx, sy, sz, r.next() * TAU);
      const g = stoneGeometry(lod, seedFor(ctx.seed, `stone${i}`), coarse);
      if (mossMaterial) {
        g.applyMatrix4(matrix);
        const [sides, tops] = splitByFacing(g, 1 - moss * 0.6);
        batch.add(sides, stoneMaterial);
        if (tops.getAttribute('position').count) batch.add(tops, mossMaterial);
      } else batch.add(g, stoneMaterial, matrix);
      top = Math.max(top, sy * 1.25);
      reach = Math.max(reach, Math.hypot(stone.x, stone.z) + sx);
    }
    return { object: batch.build(entry.id), size: { width: reach * 2, depth: reach * 2, height: top } };
  },
};
