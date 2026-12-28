/**
 * Level crossings on a point (OSM `railway=level_crossing`): the rail runs along x, the road
 * along z, the origin on the road surface at the crossing (top of rail). Guarded crossings get
 * two half barriers whose arms move; unguarded ones only crosses and warning lamps.
 * Ported from GPT chapter 09A `model.ts` (crossing block).
 */
import * as THREE from 'three';
import type { Entry } from '../../../core/catalogue.ts';
import type { BuildContext } from '../../../core/generator.ts';
import { COLOURS, num, Painter, perLod } from '../common.ts';

export interface CrossingParts {
  /** Barrier arms, each pivoting about its post; `side` is ±1. */
  arms: Array<{ group: THREE.Group; side: number }>;
}

export function crossing(p: Painter, entry: Entry, ctx: BuildContext): CrossingParts {
  const lod = ctx.lod;
  const road = num(ctx.inputs.roadWidthM ?? entry.roadWidthM, 6.6);
  const gauge = num(entry.gaugeMm, 1435) / 1000;
  const barriers = entry.barriers !== false;
  const stripe = String(entry.colour ?? COLOURS.red);
  const half = road / 2;
  // Road deck across the track, with panels between and beside the rails.
  for (const k of [-1, 1]) p.box('#6c7071', 0, -0.17, k * 4.68, road, 0.32, 7.69, { finish: 'asphalt' });
  p.box('#54585a', 0, -0.04, 0, road, 0.07, gauge + 1.9, { finish: 'concrete' });
  if (lod <= 1) for (const k of [-1, 1]) for (const z of [3.9, 6.92]) p.box(COLOURS.cream, 0, 0.003, k * z, 0.111, 0.012, 1.787, { finish: 'matte' });
  if (lod >= 3) return { arms: [] };

  for (const k of [-1, 1]) {
    const px = k * (half + 0.2), pz = k * 2.93;
    // Drive cabinet and post with lamps and the St Andrew's cross.
    if (barriers) p.box('#667476', px, 0.58, pz, 0.46, 1.29, 0.49, { finish: 'metal' });
    const cx = k * (half + 0.6), cz = k * 3.45;
    p.box(COLOURS.steel, cx, 1.61, cz, 0.109, 3.29, 0.112, { finish: 'metal' });
    for (const t of [-1, 1]) p.box(COLOURS.cream, cx, 3.02, cz, 1.664, 0.187, 0.097, { rz: t * 0.536 });
    if (lod <= 1) for (const t of [-1, 1]) p.box(stripe, cx, 3.02, cz - k * 0.05, 0.42, 0.19, 0.02, { rz: t * 0.536 });
    p.box(COLOURS.dark, cx, 2.14, cz, 1.021, 0.549, 0.174);
    for (const t of [-1, 1]) p.cylinder('#dd472a', cx + t * 0.233, 2.14, cz + k * 0.1, 0.182, 0.068, 'z', perLod(lod, [16, 10, 6, 6]), 'lamp');
  }
  const arms: CrossingParts['arms'] = [];
  if (!barriers) return { arms };
  for (const k of [-1, 1]) {
    // The arm is its own mesh so it can turn about the pivot.
    const arm = new Painter(ctx);
    const reach = road * 0.9;
    const pieces = perLod(lod, [10, 5, 2, 2]);
    // Red pieces overlap into the cream ones and stand 6 mm proud, so no faces share a plane.
    for (let j = 0; j < pieces; j++) {
      const red = j % 2 === 0;
      arm.box(red ? stripe : COLOURS.cream, -k * (j + 0.5) * (reach / pieces), 0, 0, reach / pieces + (red ? 0.02 : 0), red ? 0.149 : 0.137, red ? 0.122 : 0.11);
    }
    const group = new THREE.Group();
    group.add(arm.build('barrier-arm'));
    group.position.set(k * (half + 0.2), 1.17, k * 2.93);
    arms.push({ group, side: k });
  }
  return { arms };
}

/** Arm angle for a closing fraction 0 (open, upright) to 1 (closed, across the road). */
export function setBarriers(parts: CrossingParts, closed: number): void {
  const c = Math.min(1, Math.max(0, closed));
  for (const { group, side } of parts.arms) group.rotation.z = -side * (0.11 + 1.28 * (1 - c));
}
