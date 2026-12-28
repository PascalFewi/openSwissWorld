/**
 * Lying deadwood (kind `deadwood`): logs and stumps on forest floors, clear-cuts and verges.
 * Standing dead trees and snags are trees (`crown.shape: bare | snag`).
 *
 * The stump follows GPT chapter 04 (study "Stump": a flared cylinder with a pale cut face);
 * the log is new (listed in docs/SHARED-IDS.md, not designed by GPT). Bark uses the library
 * timber material near by; cut faces are pale wood.
 *
 * Triangles: log 110 / 24 / 16 / 6, stump 76 / 42 / 15 / 8.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Built, Generator } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { rng, seedFor } from '../../core/random.ts';
import { num, rounded } from './common.ts';
import { GOLDEN, limb, Soup, TAU } from './shapes.ts';

const V = THREE.Vector3;

/** A disc as a triangle fan, facing along `normal`. */
function disc(centre: THREE.Vector3, radius: number, segments: number, normal: THREE.Vector3): THREE.BufferGeometry {
  const a = Math.abs(normal.y) < 0.9 ? new V(0, 1, 0) : new V(1, 0, 0);
  const u = new V().crossVectors(normal, a).normalize();
  const v = new V().crossVectors(normal, u).normalize();
  const soup = new Soup();
  for (let i = 0; i < segments; i++) {
    const p = (k: number) => centre.clone().addScaledVector(u, Math.cos((k / segments) * TAU) * radius).addScaledVector(v, Math.sin((k / segments) * TAU) * radius);
    soup.tri(centre, p(i), p(i + 1));
  }
  return soup.geometry();
}

export const deadwood: Generator = {
  kind: 'deadwood',
  build(entry: Entry, ctx: BuildContext): Built {
    const lod = ctx.lod;
    const r = rng(seedFor(ctx.seed, 'deadwood'));
    const barkColour = rounded(ctx.materials.colour((entry.bark as string) ?? '#6b4d35', ctx.seed));
    const bark = lod === 0 ? ctx.materials.surface('materials/timber/planks', { tint: barkColour, projection: 'box', scale: 0.35 }) : ctx.materials.plain(barkColour);
    const wood = ctx.materials.plain(rounded(ctx.materials.colour((entry.wood as string) ?? '#ca995d')), { roughness: 0.9 });
    const radius = (Math.max(0.05, num(entry.diameterM, 0.45)) / 2) * r.range(0.85, 1.15);
    const batch = new MeshBatch();

    if (entry.form === 'log') {
      const length = Math.max(0.3, num(entry.lengthM, 4)) * r.range(0.8, 1.2);
      const segments = [10, 6, 4, 3][lod]!;
      const g = new THREE.CylinderGeometry(radius * 0.85, radius, length, segments, lod === 0 ? 3 : 1, true);
      g.rotateZ(Math.PI / 2);
      g.translate(0, radius * 0.85, 0);
      batch.add(g, bark);
      if (lod <= 2) {
        batch.add(disc(new V(length / 2, radius * 0.85, 0), radius * 0.85, segments, new V(1, 0, 0)), wood);
        batch.add(disc(new V(-length / 2, radius * 0.85, 0), radius, segments, new V(-1, 0, 0)), wood);
      }
      if (lod === 0) {
        for (let i = 0; i < 3; i++) {
          const x = r.range(-0.35, 0.35) * length;
          const a = i * GOLDEN;
          const from = new V(x, radius * 0.85, 0);
          const to = from.clone().add(new V(r.range(-0.2, 0.2), Math.cos(a) * radius * 1.8, Math.sin(a) * radius * 1.8));
          batch.add(limb(from, to, radius * 0.18, radius * 0.08, 5), bark);
        }
      }
      return { object: batch.build(entry.id), size: { width: length, depth: radius * 2, height: radius * 2 } };
    }

    // Stump: flared foot, pale cut face, a few roots.
    const height = Math.max(0.1, num(entry.heightM, 0.6)) * r.range(0.8, 1.2);
    const segments = [12, 8, 5, 4][lod]!;
    const body = new THREE.CylinderGeometry(radius * 0.92, radius * 1.15, height, segments, 1, true);
    body.translate(0, height / 2 - 0.03, 0);
    batch.add(body, bark);
    if (lod <= 2) batch.add(disc(new V(0, height - 0.03, 0), radius * 0.92, segments, new V(0, 1, 0)), wood);
    const roots = [5, 3, 0, 0][lod]!;
    for (let i = 0; i < roots; i++) {
      const a = i * GOLDEN + r.range(-0.3, 0.3);
      const from = new V(Math.cos(a) * radius * 0.7, height * 0.35, Math.sin(a) * radius * 0.7);
      const to = new V(Math.cos(a) * radius * r.range(1.7, 2.2), -0.05, Math.sin(a) * radius * r.range(1.7, 2.2));
      batch.add(limb(from, to, radius * 0.28, radius * 0.08, lod === 0 ? 4 : 3), bark);
    }
    return { object: batch.build(entry.id), size: { width: radius * 4, depth: radius * 4, height } };
  },
};
