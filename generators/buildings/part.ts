/**
 * The `building-part` generator: shows one part from catalogue/parts/building on a small sample
 * wall or roof, with the same builders the building generator uses (so what you see in the
 * showroom is what buildings get). Buildings never build parts through this generator: they call
 * the builders directly, so all parts of a building share its few draw calls.
 */
import * as THREE from 'three';
import type { Generator } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { rng, seedFor } from '../../core/random.ts';
import { finishFor, materialsFor } from './finish.ts';
import { Collector, type Basis, type P2 } from './mesh.ts';
import { balconyPart } from './parts/balcony.ts';
import { element, num, str, type Params, type PartEnv } from './parts/common.ts';
import { arcadePart, bayWindowPart, canopyPart, clockPart, stairPart, woodpilePart } from './parts/extras.ts';
import { doorPart, flowerBox, outline, shutterPart, windowPart, type Spot } from './parts/openings.ts';
import { bandPart, crenellationPart, logCornersPart, quoinsPart, timberFramePart } from './parts/ornament.ts';
import { chimneyPart, dormerPart, gutterPart, roofWindowPart, snowGuardPart } from './parts/roof-parts.ts';
import { towerPart } from './parts/tower.ts';
import { readSpec } from './spec.ts';

/** Sample colours: a plain lime-plaster house with green shutters. */
const SAMPLE = readSpec({
  id: 'parts/building/sample',
  kind: 'building',
  name: 'Sample',
  palette: {
    facade: 'palettes/architecture/lime',
    accent: 'palettes/architecture/shutter',
    timber: 'palettes/architecture/timber',
    stone: 'palettes/architecture/base-stone',
  },
  roof: { cover: 'materials/roof/clay-tiles', colours: ['#9e5133'] },
});

/** A wall of width w facing −z (towards the default camera), its left end at x = −w/2. */
function sampleWall(w: number): Basis {
  return { o: [w / 2, 0, 0], x: [-1, 0, 0], y: [0, 1, 0], z: [0, 0, -1] };
}

function wallPatch(env: PartEnv, b: Basis, w: number, h: number, holes: P2[][] = []): void {
  env.out.polygon(env.mats.wall, b, [[0, 0], [w, 0], [w, h], [0, h]], holes);
}

/** A roof patch sloping down towards −z, with its eave at height y. */
function roofPatch(env: PartEnv, w: number, d: number, y: number, slope: number): void {
  env.out.quad(env.mats.roof, [-w / 2, y, 0], [w / 2, y, 0], [w / 2, y + d * slope, d], [-w / 2, y + d * slope, d], [0, 1, 0]);
}

function showOpening(env: PartEnv, p: Params, kind: string): void {
  const w = kind === 'door' ? 3.6 : 3.2, h = kind === 'door' ? 3.6 : 3.4;
  const b = sampleWall(w);
  const ow = num(p, 'widthM', kind === 'door' ? 1.1 : 0.9), oh = num(p, 'heightM', kind === 'door' ? 2.2 : 1.25);
  const spot: Spot = { basis: b, u: w / 2, y: kind === 'door' ? 0 : num(p, 'sillM', 0.9), w: ow, h: oh };
  const hole = env.lod === 0 && str(p, 'style', '') !== 'sliding';
  wallPatch(env, b, w, Math.max(h, spot.y + oh + 0.6), hole ? [outline(spot, p, 10)] : []);
  if (kind === 'door') doorPart(env, p, spot, { hole });
  else windowPart(env, p, spot, { hole, shutters: kind === 'shutter-window' ? p : null });
}

export const buildingPart: Generator = {
  kind: 'building-part',
  build(entry, ctx) {
    const finish = finishFor(SAMPLE, ctx.seed, ctx.materials);
    const mats = materialsFor(SAMPLE, finish, ctx.materials);
    const out = new Collector();
    const env: PartEnv = { out, mats, lod: ctx.lod, rng: rng(seedFor(ctx.seed, 'part')) };
    const p: Params = { ...entry };
    switch (element(p)) {
      case 'window':
        showOpening(env, p, 'window');
        break;
      case 'door':
        showOpening(env, p, 'door');
        break;
      case 'shutter': {
        const b = sampleWall(3.2);
        const spot: Spot = { basis: b, u: 1.6, y: 0.9, w: 0.9, h: 1.25 };
        wallPatch(env, b, 3.2, 3.2, env.lod === 0 ? [outline(spot, {}, 8)] : []);
        windowPart(env, { style: 'sash' }, spot, { hole: env.lod === 0 });
        if (env.lod <= 2) shutterPart(env, p, spot, env.lod > 0);
        break;
      }
      case 'flower-box': {
        const b = sampleWall(3);
        wallPatch(env, b, 3, 2.6);
        if (env.lod === 0) flowerBox(env, b, 1.5, 1, num(p, 'lengthM', 1.1));
        break;
      }
      case 'balcony': {
        const b = sampleWall(6);
        wallPatch(env, b, 6, 5.5);
        balconyPart(env, p, b, 0.5, 5.5, 2.9);
        break;
      }
      case 'chimney':
        roofPatch(env, 3, 3, 0, 0.6);
        chimneyPart(env, p, 0, 1.5, 0.9, Math.PI / 2);
        break;
      case 'dormer':
        roofPatch(env, 4, 4, 0, 0.7);
        dormerPart(env, p, 0, 1.2, 0.84, -Math.PI / 2, 0.7);
        break;
      case 'roof-window':
        roofPatch(env, 3, 3, 0, 0.6);
        roofWindowPart(env, p, [0, 0.9, 1.5], [0, -0.51, -0.86], [1, 0, 0], [0, 0.86, -0.51]);
        break;
      case 'snow-guard':
        roofPatch(env, 4, 3, 0, 0.6);
        snowGuardPart(env, [-1.8, 0.45, 0.75], [1.8, 0.45, 0.75], [0, 0.86, -0.51]);
        break;
      case 'gutter':
        roofPatch(env, 4, 2, 2.6, 0.6);
        gutterPart(env, [-2, 2.6, 0], [2, 2.6, 0], [0, 0, -1], [-1.8, 2.6, 0.2]);
        break;
      case 'band': {
        const b = sampleWall(5);
        wallPatch(env, b, 5, 3);
        bandPart(env, p, b, 0, 5, 1.6);
        break;
      }
      case 'quoins': {
        const b = sampleWall(3);
        wallPatch(env, b, 3, 4);
        quoinsPart(env, p, b, 3, 1, 0, 4);
        quoinsPart(env, p, b, 0, -1, 0, 4);
        break;
      }
      case 'timber-frame': {
        const b = sampleWall(6);
        wallPatch(env, b, 6, 3);
        timberFramePart(env, p, b, 0, 6, 0, 2.9, [[2.4, 3.6]]);
        break;
      }
      case 'log-corners': {
        const b = sampleWall(3);
        env.out.polygon(mats.timber, b, [[0, 0], [3, 0], [3, 4], [0, 4]]);
        logCornersPart(env, p, b, 3, 1, 0, 4);
        logCornersPart(env, p, b, 0, -1, 0, 4);
        break;
      }
      case 'crenellation': {
        const b = sampleWall(6);
        wallPatch(env, b, 6, 4);
        crenellationPart(env, p, b, 0, 6, 4);
        break;
      }
      case 'arcade': {
        const b = sampleWall(9);
        wallPatch(env, b, 9, 7);
        arcadePart(env, p, b, 0.3, 8.7, 0, 3.4);
        break;
      }
      case 'bay-window': {
        const b = sampleWall(5);
        wallPatch(env, b, 5, 9);
        bayWindowPart(env, p, b, 2.5, 3.2, 8.4);
        break;
      }
      case 'external-stair': {
        const b = sampleWall(6);
        wallPatch(env, b, 6, 5);
        stairPart(env, p, b, 0.4, 1, 2.8);
        break;
      }
      case 'canopy': {
        const b = sampleWall(4);
        wallPatch(env, b, 4, 3.6);
        canopyPart(env, p, b, 2, 2.6, num(p, 'widthM', 2));
        break;
      }
      case 'woodpile': {
        const b = sampleWall(4);
        wallPatch(env, b, 4, 3);
        woodpilePart(env, p, b, 2, 3);
        break;
      }
      case 'clock': {
        const b = sampleWall(3);
        wallPatch(env, b, 3, 3);
        clockPart(env, b, 1.5, 1.6, num(p, 'radiusM', 0.7));
        break;
      }
      case 'tower':
        towerPart(env, p, 0, 0, 0, -Math.PI / 2);
        break;
      default: {
        const b = sampleWall(3);
        wallPatch(env, b, 3, 3);
      }
    }
    const batch = new MeshBatch();
    out.flush(batch);
    const object = batch.build(entry.id);
    const box = new THREE.Box3().setFromObject(object);
    const size = box.isEmpty() ? { width: 3, depth: 3, height: 3 } : { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y - box.min.y };
    return { object, size };
  },
};
