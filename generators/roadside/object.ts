/**
 * Point roadside objects (kind `roadside-object`): reflector posts, snow poles, kilometre
 * stones, gates, barrier arms. Solids, references to roadside parts, and printed panels.
 *
 *   kind: roadside-object
 *   pieces: [ … ]                                   # solids, see pieces.ts
 *   parts: [ { part: parts/roadside/timber-post, at: [-1.6, 0, 0], rotDeg: [0, 0, 0] } ]
 *   panels: [ { shape: rect, size: [0.3, 0.3], at: [0, 0.5, -0.17], face: { design: milestone, value: 4 } } ]
 *
 * Origin on the ground at the mapped point; the front (the traffic side) faces −Z.
 */
import * as THREE from 'three';
import type { Built, Generator } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { addShowroom, focusOf, wantsShowroom, type Placement } from './showroom.ts';
import { partEntry, partPieces } from './part.ts';
import { addPieces, visible, type Piece, type Vec3 } from './pieces.ts';
import { barrier } from './barrier.ts';
import { addPanel, type Panel } from './sign.ts';

interface PartRef {
  part: string;
  at?: Vec3;
  rotDeg?: Vec3;
  minLod?: number;
  maxLod?: number;
}

const DEG = Math.PI / 180;

/**
 * Showroom only: a gate set into a 20 m fence run on either side (GPT's gate studies), the
 * street side −Z, and GPT's Close view: from the verge, looking along the fence at the gate.
 */
function addFence(object: THREE.Object3D, from: string, ctx: Parameters<Generator['build']>[1], id: string, gap: number): void {
  const fence = partEntry(ctx, id, from);
  // Lines run along −x so the fence's traffic side (−x of its direction) is −Z, like the gate's.
  for (const points of [[[gap + 20, 0], [gap, 0]], [[-gap, 0], [-gap - 20, 0]]] as Array<Array<[number, number]>>) {
    object.add(barrier.build(fence, { ...ctx, showroom: false, anchor: { type: 'line', points } }).object);
  }
  object.userData.rider = { eye: [-3.4, 1.53, -2.9], target: [0.4, 0.75, 0] };
  object.userData.focus = [0, 0.7, 0];
}

export const roadsideObject: Generator = {
  kind: 'roadside-object',
  anchor: 'point',
  build(entry, ctx): Built {
    const batch = new MeshBatch();
    const origin = new THREE.Matrix4();
    addPieces(batch, ctx, (entry.pieces as Piece[] | undefined) ?? [], origin);
    for (const ref of (entry.parts as PartRef[] | undefined) ?? []) {
      if (!visible(ref, ctx.lod)) continue;
      const r = ref.rotDeg ?? [0, 0, 0];
      const at = ref.at ?? [0, 0, 0];
      const place = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG)).setPosition(at[0], at[1], at[2]);
      addPieces(batch, ctx, partPieces(partEntry(ctx, ref.part, entry.id)), place);
    }
    for (const panel of (entry.panels as Panel[] | undefined) ?? []) addPanel(batch, ctx, panel, origin);
    const object = batch.build(entry.id);
    const box = new THREE.Box3().setFromObject(object);
    const size = box.isEmpty() ? { width: 1, depth: 1, height: 1 } : { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y };
    if (wantsShowroom(ctx)) {
      const preview = (entry.preview as { placement?: Placement; wall?: boolean; fence?: string; gapM?: number } | undefined) ?? {};
      const top = box.isEmpty() ? 1 : box.max.y;
      // Look at the face: the top panel's centre for signs, two thirds up for posts and stones.
      addShowroom(object, ctx, preview.placement ?? 'facing', top, focusOf(entry, top), { wall: preview.wall });
      if (preview.fence) addFence(object, entry.id, ctx, preview.fence, preview.gapM ?? 1);
    }
    return { object, size };
  },
};
