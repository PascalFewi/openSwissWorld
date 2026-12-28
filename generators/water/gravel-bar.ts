/**
 * kind: gravel-bar: a long, low bank of gravel in a braided or wide river, with scattered
 * cobbles. From GPT chapter 03 `src/main.js` scene 06 (a flattened, stretched icosahedron per bar
 * and 78 small stones on it).
 *
 * Origin at the water level; the bar's length runs along x, so ensembles can turn it along the
 * flow with `yaw: along` (which maps local +x to the direction of the line).
 */
import * as THREE from 'three';
import type { Generator } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { rng, seedFor } from '../../core/random.ts';
import { byLod, num, sizeOf } from './common.ts';

function span(value: unknown, fallback: [number, number]): [number, number] {
  return Array.isArray(value) && value.length === 2 ? [Number(value[0]), Number(value[1])] : fallback;
}

export const gravelBar: Generator = {
  kind: 'gravel-bar',
  build(entry, ctx) {
    const r = rng(seedFor(ctx.seed, 'gravel-bar'));
    const length = r.span(span(entry.lengthM, [11, 21]));
    const width = r.span(span(entry.widthM, [2.5, 6.2]));
    const height = r.span(span(entry.heightM, [0.8, 1.25]));
    const sink = num(entry.sinkM, 0.38) + height / 2;
    const batch = new MeshBatch();
    const gravel = ctx.lod >= 2
      ? ctx.materials.plain(ctx.materials.colour((entry.colour as string) ?? '#bdaf99'))
      : ctx.materials.surface('materials/road/gravel', { tint: (entry.colour as string) ?? '#bdaf99', seed: ctx.seed, projection: 'top' });

    // The bar: an icosahedron stretched along x and squashed, its edge noise seeded.
    const g = new THREE.IcosahedronGeometry(1, byLod(ctx.lod, [3, 2, 1, 0]));
    const pos = g.getAttribute('position');
    const wobble = r.range(0, 10);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const n = 1 + 0.08 * Math.sin(x * 5.1 + wobble) * Math.cos(z * 4.3 + wobble);
      pos.setXYZ(i, x * n, y, z * n);
    }
    g.computeVertexNormals();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(0, -sink + height / 2, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r.range(-0.15, 0.15), 0)),
      new THREE.Vector3(length / 2, height / 2, width / 2),
    );
    batch.add(g, gravel, m);
    g.dispose();

    // Cobbles on the exposed top (GPT: 78 per bar).
    const stones = byLod(ctx.lod, [78, 24, 0, 0]);
    if (stones) {
      const rock = new THREE.IcosahedronGeometry(1, 0);
      const tints = ['#948e80', '#a39d90', '#857f74'].map((c) => ctx.materials.surface('materials/ground/rock', { tint: c, seed: ctx.seed }));
      const top = -sink + height;
      for (let i = 0; i < stones; i++) {
        const u = r.range(-0.8, 0.8), v = r.range(-0.7, 0.7);
        const inside = 1 - u * u - v * v;
        if (inside <= 0.05) continue;
        const s = r.range(0.06, 0.37);
        const y = -sink + height / 2 + (height / 2) * Math.sqrt(inside) - s * 0.3;
        if (y + s < 0) continue;
        const sm = new THREE.Matrix4().compose(
          new THREE.Vector3((u * length) / 2, Math.min(y, top), (v * width) / 2),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(r.next() * 3, r.next() * 6, 0)),
          new THREE.Vector3(s, s * 0.6, s * 0.8),
        );
        batch.add(rock, tints[r.int(tints.length)]!, sm);
      }
      rock.dispose();
    }
    const group = batch.build(entry.id);
    return { object: group, size: sizeOf(group) };
  },
};
