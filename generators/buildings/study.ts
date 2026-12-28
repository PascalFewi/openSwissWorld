/**
 * kind: building-study. Showroom only (never placed by rules): a row of plots, each a building
 * type on a measured-style footprint (`anchor.type: building`), with the footprint drawn on the
 * ground, so the fit of GPT's model to real plans (gpt/fit.ts) can be checked in the viewer.
 */
import * as THREE from 'three';
import type { Anchor, Built, Generator, Vec2 } from '../../core/generator.ts';

interface Plot {
  type: string;
  seed?: number;
  /** Plot origin in the row, metres (x east, y north). */
  at: [number, number];
  /** Footprint, metres east and north of `at`, counter-clockwise. */
  footprint: [number, number][];
  eaveM: number;
  ridgeM: number;
  roof?: 'flat' | 'gable' | 'hip' | 'half-hip' | 'mansard' | 'shed' | 'complex';
  /** Ridge direction, degrees from east towards north. */
  ridgeDeg?: number;
  frontBearingDeg?: number;
}

export const buildingStudy: Generator = {
  kind: 'building-study',
  build(entry, ctx): Built {
    const plots = (entry.plots as Plot[] | undefined) ?? [];
    const group = new THREE.Group();
    group.name = entry.id;
    const line = ctx.materials.plain('#c8352a', { roughness: 0.9 });
    const fits: unknown[] = [];
    plots.forEach((plot, i) => {
      // Map metres (x east, y north) to anchor metres (x east, z south).
      const ring: Vec2[] = plot.footprint.map(([x, y]) => [x, -y]);
      const anchor: Anchor = {
        type: 'building',
        footprint: ring,
        eaveM: plot.eaveM,
        ridgeM: plot.ridgeM,
        roof: plot.roof ?? 'gable',
        ridgeAngle: plot.ridgeDeg !== undefined ? (-plot.ridgeDeg * Math.PI) / 180 : undefined,
        frontBearingDeg: plot.frontBearingDeg,
      };
      const built = ctx.build(plot.type, { seed: plot.seed ?? ctx.seed + i, lod: ctx.lod, anchor });
      built.object.position.set(plot.at[0], 0, -plot.at[1]);
      group.add(built.object);
      fits.push({ type: plot.type, fit: built.object.userData.fit ?? { method: 'shell' } });
      // The footprint as a thin red line on the ground: flat strips 4 cm up (no side faces that
      // could share a plane with a plinth standing on the footprint edge).
      if (ctx.lod <= 1) {
        for (let k = 0; k < ring.length; k++) {
          const [x0, z0] = ring[k]!, [x1, z1] = ring[(k + 1) % ring.length]!;
          const len = Math.hypot(x1 - x0, z1 - z0);
          const bar = new THREE.Mesh(new THREE.PlaneGeometry(len + 0.12, 0.12).rotateX(-Math.PI / 2), line);
          bar.position.set(plot.at[0] + (x0 + x1) / 2, 0.04, -plot.at[1] + (z0 + z1) / 2);
          bar.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
          group.add(bar);
        }
      }
    });
    group.userData.fits = fits;
    const box = new THREE.Box3().setFromObject(group);
    const size = box.isEmpty() ? { width: 10, depth: 10, height: 8 } : { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y - box.min.y };
    if (!box.isEmpty()) {
      const c = box.getCenter(new THREE.Vector3());
      const span = Math.max(size.width, size.depth, 40);
      // From the south-south-west, where the plots face, as in GPT's studies.
      group.userData.orbit = { eye: [c.x - span * 0.2, c.y + span * 0.5, c.z + span * 0.75], target: c.toArray() };
    }
    return { object: group, size };
  },
};
