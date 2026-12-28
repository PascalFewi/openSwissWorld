/**
 * Showroom-only setting of roadside types (only with `ctx.showroom` and no mapped anchor): GPT
 * chapter 06/07 showed every barrier and sign beside its test road, with gravel verges, white
 * delineators, trees and barns. That setting is the environment domain's `dressing()` (GPT's
 * shared showroom of chapters 01–10), reused here: it lays the road along z, 4 m beyond the −x
 * edge of a plot. The plot is placed so the type stands where GPT put it (barriers 4 m, signs
 * 4.5 m from the road centre), then turned so the road runs past the type's front:
 *
 *   - `side`: a barrier, gate or barrier arm faces the road across (its front is −x for barriers,
 *     −Z for gates); the road runs along it.
 *   - `facing`: a sign, stone or post faces oncoming traffic (−Z); the road runs towards it.
 *
 * Extras GPT showed with some studies: the grass slope under snow fences and avalanche racks, and
 * the house wall behind a house-number plate. The viewer gets hints (`focus`, `rider`) so the
 * orbit view frames the type, not the dressing, and the cyclist view rides up to it.
 */
import * as THREE from 'three';
import type { BuildContext, Vec2 } from '../../core/generator.ts';
import { seedFor } from '../../core/random.ts';
import { dressing } from '../environment/showroom.ts';
import { Instances } from '../environment/instances.ts';

export type Placement = 'barrier' | 'side' | 'facing';

export interface ShowroomExtras {
  /** Grass slope rising behind (to +x of) a barrier line: snow fences, avalanche racks. */
  slope?: boolean;
  /** A plastered house wall behind a wall plate (house numbers), 3 × 3.2 m. */
  wall?: boolean;
}

/** Level of GPT's showroom floor: road boxes and tree bases reach down to it. */
const FLOOR = -0.4;

/** The straight showroom line of a barrier: 96 m along +z (traffic side −x), as GPT's studies. */
export function showroomLine(): Vec2[] {
  return [[0, -48], [0, 48]];
}

/** True when the showroom setting applies (the viewer's own entry, no mapped geometry). */
export function wantsShowroom(ctx: BuildContext): boolean {
  return ctx.showroom === true && !ctx.anchor && ctx.lod < 3;
}

/**
 * Adds the setting to `group` (the built type, origin at the type) and sets the viewer hints.
 * `height` is the type's height, `focusY` the height to look at.
 */
export function addShowroom(group: THREE.Object3D, ctx: BuildContext, placement: Placement, height: number, focusY: number, extras: ShowroomExtras = {}): void {
  const instances = new Instances();
  // Plot bounds in the dressing frame: the road centre is at minX − 4.
  const facing = placement === 'facing';
  const offset = facing ? 4.5 : 4;
  const minX = 4 - offset;
  // How far ahead of the rider the type stands: close for small things, as GPT's Close view.
  // Signs: in front of the face and 0.33 m towards the road, as GPT's Close view (a little further
  // back, as our field of view is narrower).
  const ahead = facing ? Math.min(4, Math.max(1.4, height * 1.3)) : 12;
  const bounds = facing
    ? { minX, maxX: minX + 10, minZ: -40, maxZ: ahead + 6 }
    : { minX, maxX: minX + 10, minZ: -48, maxZ: 48 };
  const site = { ctx, instances, lod: ctx.lod, bounds, height: () => FLOOR };
  dressing(site, FLOOR, seedFor(ctx.seed, 'roadside-showroom'));

  // The rider on the road (right lane, GPT: 1.54 m right of the centre line).
  const lane = minX - 4 + 1.54;
  const eyeZ = facing ? ahead : placement === 'side' ? 6 : 14;
  const eye: [number, number, number] = facing ? [-0.33, Math.max(0.55, focusY), eyeZ] : [lane, 1.6, eyeZ];
  // Barriers: turned towards the barrier as GPT's Close view, a few metres ahead.
  const target: [number, number, number] = placement === 'barrier' ? [0, focusY, eyeZ - 5] : facing ? [0, focusY - 0.04 * ahead, 0] : [0, focusY, 0];

  const setting = instances.build('showroom');
  const extra = new THREE.Group();
  if (extras.slope) {
    // GPT: a 15 m slab tilted 0.44 rad, rising from the fence foot uphill (+x).
    const tilt = 0.44, width = 15, thick = 0.44;
    const xc = (width / 2) * Math.cos(tilt);
    const yc = xc * Math.tan(tilt) - thick / 2 / Math.cos(tilt) - 0.02;
    const grass = ctx.materials.surface('materials/ground/grass', { tint: '#879e51', projection: 'box' });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(width, thick, 100), grass);
    slab.position.set(xc, yc, 0);
    slab.rotation.z = tilt;
    slab.receiveShadow = true;
    extra.add(slab);
  }
  if (extras.wall) {
    const plaster = ctx.materials.surface('materials/wall/plaster', { tint: '#d5c4a9', projection: 'box' });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(3, 3.24, 0.6), plaster);
    wall.position.set(0.31, 1.58, 0.3);
    wall.castShadow = wall.receiveShadow = true;
    extra.add(wall);
  }

  // Dressing frame → type frame: barriers as is (front −x), gates and arms turned so the road
  // passes in front (−Z), signs turned half round so the rider comes from −Z towards the face.
  const turn = placement === 'barrier' ? 0 : placement === 'side' ? -Math.PI / 2 : Math.PI;
  setting.rotation.y = turn;
  group.add(setting);
  group.add(extra);
  const rotate = (v: [number, number, number]): number[] => {
    const p = new THREE.Vector3(...v).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
    return [p.x, p.y, p.z];
  };
  group.userData.rider = { eye: rotate(eye), target: rotate(target) };
  group.userData.focus = placement === 'barrier' ? [0, focusY, 6] : [0, focusY, 0];
}

/** Height to look at: the mean centre of the panels (the faces), else two thirds up. */
export function focusOf(entry: Record<string, unknown>, top: number): number {
  const panels = (entry.panels as Array<{ at?: number[] }> | undefined) ?? [];
  const ys = panels.map((p) => p.at?.[1]).filter((y): y is number => typeof y === 'number');
  return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : top * 0.65;
}
