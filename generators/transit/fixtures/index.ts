/**
 * Kind `rail-fixture`: station and lineside fittings, selected by `fixture`.
 * Platforms follow a line anchor; everything else stands on a point, front towards −Z.
 * Level crossings return `update(seconds)` that cycles the barriers in the showroom and
 * `object.userData.setBarriers(closed01)` for the game to drive them from train positions.
 */
import * as THREE from 'three';
import type { Entry } from '../../../core/catalogue.ts';
import type { BuildContext, Built, Generator, Vec2 } from '../../../core/generator.ts';
import { COLOURS, num, Painter, sizeOf } from '../common.ts';
import { linePoints } from '../line.ts';
import { crossing, setBarriers } from './crossing.ts';
import { bufferStop, clock, lamp, nameBoard, shelter, signal, ticketMachine } from './furniture.ts';
import { platform } from './platform.ts';

const POINT_FIXTURES = {
  shelter,
  clock,
  lamp,
  'name-board': nameBoard,
  'ticket-machine': ticketMachine,
  signal,
  'buffer-stop': bufferStop,
} as const;

export const railFixture: Generator = {
  kind: 'rail-fixture',
  build(entry, ctx): Built {
    const fixture = String(entry.fixture);
    const p = new Painter(ctx);
    const object = new THREE.Group();
    if (ctx.anchor?.type === 'point') {
      object.position.set(ctx.anchor.at[0], 0, ctx.anchor.at[1]);
      object.rotation.y = ((ctx.anchor.heading ?? 0) * Math.PI) / 180;
    }

    if (fixture === 'platform') {
      const mapped = ctx.anchor && (ctx.anchor.type === 'line' || ctx.anchor.type === 'path');
      const length = num((entry.preview as Record<string, unknown> | undefined)?.lengthM, 40);
      const points: Vec2[] = mapped ? linePoints(ctx.anchor).points : [[-length / 2, 0], [length / 2, 0]];
      platform(p, entry, ctx, points);
      object.add(p.build(entry.id));
      return { object, size: sizeOf(object) };
    }

    if (fixture === 'level-crossing') {
      const parts = crossing(p, entry, ctx);
      object.add(p.build(entry.id));
      for (const arm of parts.arms) object.add(arm.group);
      setBarriers(parts, 0);
      object.userData.setBarriers = (closed: number) => setBarriers(parts, closed);
      const cycle = num(entry.cycleS, 24);
      return {
        object,
        size: sizeOf(object),
        update(seconds) {
          // Showroom cycle: lower, stay closed, raise, stay open.
          const t = (seconds % cycle) / cycle;
          setBarriers(parts, t < 0.15 ? t / 0.15 : t < 0.5 ? 1 : t < 0.65 ? 1 - (t - 0.5) / 0.15 : 0);
        },
      };
    }

    const draw = POINT_FIXTURES[fixture as keyof typeof POINT_FIXTURES];
    if (!draw) throw new Error(`${entry.id}: unknown fixture "${fixture}"`);
    draw(p, entry, ctx);
    object.add(p.build(entry.id));
    const preview = (entry.preview as Record<string, unknown> | undefined) ?? {};
    if (fixture === 'shelter' && ctx.showroom && !ctx.anchor && typeof preview.platform === 'string') {
      const scene = platformScene(entry, ctx, preview, object);
      return { object: scene, size: sizeOf(scene) };
    }
    return { object, size: sizeOf(object) };
  },
};

/**
 * Viewer showroom only: the shelter on GPT's platform scene (chapter 09A, entry `platform`):
 * a platform edge with the track in front, the clock under the roof edge and two lamps.
 * The shelter opens towards −Z, so the track runs along the front at z = −3.99.
 */
function platformScene(entry: Entry, ctx: BuildContext, preview: Record<string, unknown>, shelter: THREE.Object3D): THREE.Group {
  const lod = ctx.lod;
  const L = num(preview.lengthM, 27);
  const line = (z: number) => ({ type: 'line' as const, points: [[-L / 2, z], [L / 2, z]] as Vec2[] });
  const scene = new THREE.Group();
  let top = 0;
  if (ctx.catalogue.has(String(preview.platform))) {
    const platform = ctx.build(String(preview.platform), { lod, seed: ctx.seed, anchor: line(-0.185), inputs: { widthM: 4.37 } }).object;
    top = new THREE.Box3().setFromObject(platform).max.y;
    scene.add(platform);
  }
  if (typeof preview.track === 'string' && ctx.catalogue.has(preview.track)) {
    scene.add(ctx.build(preview.track, { lod, seed: ctx.seed, anchor: line(-3.99) }).object);
  }
  if (typeof preview.lamp === 'string' && ctx.catalogue.has(preview.lamp)) {
    for (const k of [-1, 1]) {
      const lamp = ctx.build(preview.lamp, { lod, seed: ctx.seed, anchor: { type: 'point', at: [k * 10.56, 0.41] } }).object;
      lamp.position.y = top;
      scene.add(lamp);
    }
  }
  shelter.position.y = top;
  scene.add(shelter);
  if (preview.clock && lod <= 2) {
    // GPT's clock hanging from the roof edge, its face towards the track.
    const p = new Painter(ctx);
    const y = top + 2.556;
    p.box(COLOURS.dark, 0, y + 0.737, -1.902, 0.069, 0.641, 0.066, { finish: 'metal' });
    p.cylinder(COLOURS.dark, 0, y, -1.902, 0.519, 0.132, 'z', lod === 0 ? 32 : 12, 'metal');
    p.cylinder(COLOURS.cream, 0, y, -1.98, 0.47, 0.037, 'z', lod === 0 ? 32 : 12, 'matte');
    if (lod === 0) {
      for (let j = 0; j < 12; j++) {
        const a = (j * Math.PI) / 6;
        p.box(COLOURS.ink, 0.394 * Math.cos(a), y + 0.394 * Math.sin(a), -2.009, 0.091, 0.019, 0.018, { rz: a });
      }
      p.beam(COLOURS.dark, [0, y, -2.03], [0.261, y + 0.273, -2.03], 0.037, 'metal');
      p.beam(COLOURS.dark, [0, y, -2.03], [-0.228, y + 0.101, -2.03], 0.04, 'metal');
    }
    scene.add(p.build(`${entry.id}#clock`));
  }
  return scene;
}
