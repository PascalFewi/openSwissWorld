/**
 * Biomes (kind `biome`): landscape defaults for a region by altitude — which ground classes,
 * ensembles, trees and palettes a zone uses. The game reads the data; this generator only
 * builds a showroom sample: one 30 × 30 m square per altitude zone, side by side from the
 * lowest to the highest, each with its main ground class and its ensembles placed on it.
 *
 * Children are built through ctx.build on an `area` anchor (the square), so ground classes and
 * ensembles fit the sample instead of their own showroom shapes. Ensembles are left out at
 * LOD 2 and 3; at LOD 3 only the flat ground remains.
 */
import * as THREE from 'three';
import type { Built, Generator, Vec2 } from '../../core/generator.ts';
import { seedFor } from '../../core/random.ts';

interface Zone {
  name?: string;
  elevationM?: { min?: number; max?: number };
  cover?: Array<{ surface: string; share?: number }>;
  ensembles?: string[];
}

const SIDE = 30;
const GAP = 2;

function square(cx: number): Vec2[] {
  const h = SIDE / 2;
  // Counter-clockwise seen from above (x east, z south).
  return [[cx - h, h], [cx + h, h], [cx + h, -h], [cx - h, -h]];
}

export const biome: Generator = {
  kind: 'biome',
  build(entry, ctx): Built {
    const zones = (entry.zones as Zone[] | undefined) ?? [];
    const group = new THREE.Group();
    group.name = entry.id;
    const disposers: Array<() => void> = [];
    const total = zones.length * SIDE + Math.max(0, zones.length - 1) * GAP;

    zones.forEach((zone, i) => {
      const cx = -total / 2 + SIDE / 2 + i * (SIDE + GAP);
      const ring = square(cx);
      const seed = seedFor(ctx.seed, `${entry.id}#zone${i}`);
      const ground = zone.cover?.[0]?.surface;
      if (ground && ctx.catalogue.has(ground)) {
        const built = ctx.build(ground, { seed, anchor: { type: 'area', ring } });
        group.add(built.object);
        if (built.dispose) disposers.push(built.dispose);
      }
      if (ctx.lod >= 2) return;
      (zone.ensembles ?? []).forEach((id, k) => {
        if (!ctx.catalogue.has(id)) return;
        try {
          const built = ctx.build(id, { seed: seedFor(seed, `ensemble${k}`), anchor: { type: 'area', ring } });
          group.add(built.object);
          if (built.dispose) disposers.push(built.dispose);
        } catch {
          // A child from another domain is not designed yet: the sample shows the rest.
        }
      });
    });

    return {
      object: group,
      size: { width: Math.max(SIDE, total), depth: SIDE, height: 12 },
      dispose: () => disposers.forEach((d) => d()),
    };
  },
};
