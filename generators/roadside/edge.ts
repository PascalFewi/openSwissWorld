/**
 * Road edges and boundaries (kind `roadside-edge`): what stands along a road or a field
 * boundary, composed of other roadside types.
 *
 * Why not the generic `ensemble` kind: its slots and scatter build children without an anchor
 * and place them by random density. Roadside furniture needs (1) barriers that follow the
 * mapped line at an offset, and (2) delineators and snow poles at a regular spacing, facing the
 * traffic on each side. This generator does both and nothing else.
 *
 *   kind: roadside-edge
 *   anchor: line
 *   edge: true                  # offsets from the road edge (half of widthM); false: from the line
 *   sample: { widthM: 6 }       # data inputs the showroom uses (widthM, `when:` fields)
 *   lines:                      # barriers along the line
 *     - { asset: assets/roadside/pass-parapet, side: right, offsetM: 0.4, gaps: [{ along: 0.5, widthM: 4 }] }
 *   repeat:                     # point objects at a regular spacing
 *     - { asset: assets/roadside/reflector-post, side: both, everyM: 50, offsetM: 0.6 }
 *   slots:                      # one object at a place
 *     - { asset: assets/roadside/field-gate, at: { along: 0.5, offset: 0 }, side: left }
 *
 * Sides follow Swiss right-hand traffic: objects on the right face traffic driving along the
 * line, objects on the left face traffic driving against it. Barriers get their traffic side
 * (−x in barrier.ts) towards the road.
 */
import * as THREE from 'three';
import type { BuildContext, Built, Generator, Vec2 } from '../../core/generator.ts';
import { defaultAnchor, lineLength, MeshBatch, ribbon } from '../../core/geometry.ts';
import { seedFor } from '../../core/random.ts';
import { matches, type Condition } from '../../core/rules.ts';
import { cleanLine, frameAt, offsetLine, splitLine, stations } from './lines.ts';
import { visible } from './pieces.ts';

type Side = 'left' | 'right' | 'both' | 'centre';

interface Row {
  asset: string;
  side?: Side;
  offsetM?: number;
  when?: Record<string, Condition>;
  minLod?: number;
  maxLod?: number;
}

interface LineRow extends Row {
  gaps?: Array<{ along: number; widthM: number }>;
}

interface RepeatRow extends Row {
  everyM: number;
  startM?: number;
  /** Turn in degrees on top of facing the traffic. */
  yawDeg?: number;
}

interface SlotRow extends Row {
  at?: { along?: number; offset?: number };
  yawDeg?: number;
}

function sidesOf(side: Side | undefined): Array<'left' | 'right' | 'centre'> {
  if (side === 'both') return ['right', 'left'];
  return [side ?? 'right'];
}

/**
 * The line a side is measured on, directed so that traffic on that side drives along it, and
 * the lateral position (negative: right of that direction).
 */
function sideFrame(points: Vec2[], side: 'left' | 'right' | 'centre', distance: number): { line: Vec2[]; lateral: number } {
  if (side === 'centre') return { line: points, lateral: distance };
  return { line: side === 'right' ? points : [...points].reverse(), lateral: -distance };
}

export const roadsideEdge: Generator = {
  kind: 'roadside-edge',
  anchor: 'line',
  build(entry, ctx: BuildContext): Built {
    const anchor = ctx.anchor?.type === 'line' || ctx.anchor?.type === 'path' ? ctx.anchor : defaultAnchor('line');
    const points = cleanLine(anchor.type === 'line' || anchor.type === 'path' ? anchor.points : []);
    const inputs: Record<string, unknown> = { ...((entry.sample as Record<string, unknown>) ?? {}), ...ctx.inputs };
    if (ctx.preview === false) delete inputs.showroom;
    const half = entry.edge === false ? 0 : (Number(inputs.widthM) || 6) / 2;
    const shown = (row: Row) => visible(row, ctx.lod) && (!row.when || matches({ when: row.when, then: '' }, inputs));
    const group = new THREE.Group();
    group.name = entry.id;

    // Showroom only: the road the edge belongs to, as a plain strip.
    const preview = (entry.preview as { roadColour?: string } | undefined) ?? {};
    if (!ctx.anchor && half > 0) {
      const batch = new MeshBatch();
      batch.add(ribbon(points, -half, half, () => 0.01, 4), ctx.materials.plain(preview.roadColour ?? '#525960', { roughness: 0.95 }));
      group.add(batch.build('road', false));
    }

    ((entry.lines as LineRow[] | undefined) ?? []).forEach((row, i) => {
      if (!shown(row)) return;
      for (const side of sidesOf(row.side)) {
        const { line, lateral } = sideFrame(points, side, half + (row.offsetM ?? 0));
        // Barriers keep their traffic side (−x) towards the road: run them against the traffic.
        let path = offsetLine(line, lateral);
        if (side !== 'centre') path = path.reverse();
        const length = lineLength(path);
        // Only the right side runs against the anchor's direction.
        const gaps = (row.gaps ?? []).map((g) => {
          const at = (side === 'right' ? 1 - g.along : g.along) * length;
          return [at - g.widthM / 2, at + g.widthM / 2] as [number, number];
        });
        for (const piece of splitLine(path, gaps)) {
          const built = ctx.build(row.asset, { seed: seedFor(ctx.seed, `${entry.id}#line${i}${side}`), anchor: { type: 'line', points: piece } });
          group.add(built.object);
        }
      }
    });

    ((entry.repeat as RepeatRow[] | undefined) ?? []).forEach((row, i) => {
      if (!shown(row)) return;
      const template = ctx.build(row.asset, { seed: seedFor(ctx.seed, `${entry.id}#repeat${i}`) }).object;
      const yaw = new THREE.Matrix4().makeRotationY(((row.yawDeg ?? 0) * Math.PI) / 180);
      for (const side of sidesOf(row.side)) {
        const { line, lateral } = sideFrame(points, side, half + (row.offsetM ?? 0));
        for (const s of stations(lineLength(line), row.everyM, row.startM ?? row.everyM / 2)) {
          const copy = template.clone();
          copy.matrixAutoUpdate = true;
          frameAt(line, s, lateral).multiply(yaw).decompose(copy.position, copy.quaternion, copy.scale);
          group.add(copy);
        }
      }
    });

    ((entry.slots as SlotRow[] | undefined) ?? []).forEach((row, i) => {
      if (!shown(row)) return;
      for (const side of sidesOf(row.side)) {
        const { line, lateral } = sideFrame(points, side, half + (row.at?.offset ?? row.offsetM ?? 0));
        const along = row.at?.along ?? 0.5;
        const s = (side === 'left' ? 1 - along : along) * lineLength(line);
        const built = ctx.build(row.asset, { seed: seedFor(ctx.seed, `${entry.id}#slot${i}${side}`) });
        const yaw = new THREE.Matrix4().makeRotationY(((row.yawDeg ?? 0) * Math.PI) / 180);
        frameAt(line, s, lateral).multiply(yaw).decompose(built.object.position, built.object.quaternion, built.object.scale);
        group.add(built.object);
      }
    });

    const box = new THREE.Box3().setFromObject(group);
    const size = box.isEmpty() ? { width: 80, depth: 12, height: 2 } : { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: Math.max(1, box.max.y) };
    return { object: group, size };
  },
};
