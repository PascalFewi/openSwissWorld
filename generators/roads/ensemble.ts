/**
 * Road ensembles (kind `road-ensemble`): a road profile or junction laid along the ensemble's own
 * anchor, structures over parts of it, then the usual bands, scatter and slots.
 *
 * Why not the generic `ensemble` kind: its slots and scatter build children without an anchor,
 * so a road profile, a bridge or a wall would be drawn along its own showroom line instead of the
 * ensemble's line. This generator passes the anchor (or a slice of it) to the road and the
 * structures, and hands everything else to the generic ensemble generator unchanged.
 *
 *   road: profiles/road/pass-road             # built along the whole anchor
 *   structures:
 *     - { asset: assets/structures/stone-parapet, from: 0.1, to: 0.9, offsetM: 3.6, side: right }
 *     - { asset: assets/structures/road-portal, at: 1.0 }      # point structures: at a fraction
 *
 * Children that do not exist yet (other domains still porting) are skipped in the showroom;
 * validation still reports them.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { Anchor, BuildContext, Generator } from '../../core/generator.ts';
import { defaultAnchor } from '../../core/geometry.ts';
import { seedFor } from '../../core/random.ts';
import { ensemble } from '../core/ensemble.ts';
import { Path, sizeOf } from './common.ts';

interface StructureRow {
  asset: string;
  from?: number;
  to?: number;
  at?: number;
  offsetM?: number;
  side?: 'left' | 'right';
  reverse?: boolean;
}

interface Row {
  asset?: string;
  ensemble?: string;
}

/** The anchor this ensemble is laid on: the mapped one, or the showroom default of its type. */
function anchorOf(entry: Entry, ctx: BuildContext): Anchor {
  return ctx.anchor ?? defaultAnchor((entry.anchor as Anchor['type']) ?? 'line', Number(entry.previewScale) || 1);
}

function exists(ctx: BuildContext, row: Row): boolean {
  const id = row.asset ?? row.ensemble;
  return !!id && ctx.catalogue.has(id);
}

export const roadEnsemble: Generator = {
  kind: 'road-ensemble',
  build(entry, ctx) {
    const anchor = anchorOf(entry, ctx);
    const group = new THREE.Group();
    group.name = entry.id;

    const road = entry.road as string | undefined;
    if (road && ctx.catalogue.has(road)) group.add(ctx.build(road, { seed: seedFor(ctx.seed, 'road'), anchor }).object);

    if (anchor.type === 'line' || anchor.type === 'path') {
      const line = new Path(anchor.points);
      ((entry.structures as StructureRow[] | undefined) ?? []).forEach((row, i) => {
        if (!ctx.catalogue.has(row.asset)) return;
        const seed = seedFor(ctx.seed, `structure${i}`);
        const offset = (row.offsetM ?? 0) * (row.side === 'right' ? -1 : 1);
        let child: Anchor;
        if (row.at !== undefined) {
          const s = Math.min(line.length - 0.01, Math.max(0, row.at * line.length));
          const p = line.at(s, offset);
          const heading = (line.yaw(s) * 180) / Math.PI + (row.reverse ? 180 : 0);
          child = { type: 'point', at: [p[0], p[2]], heading };
        } else {
          const part = line.slice((row.from ?? 0) * line.length, (row.to ?? 1) * line.length, offset, 2);
          child = { type: 'line', points: row.reverse ? [...part.points].reverse() : part.points };
        }
        group.add(ctx.build(row.asset, { seed, anchor: child }).object);
      });
    }

    // Bands, scatter and slots: the generic ensemble generator, on the same anchor.
    const rest: Entry = {
      ...entry,
      scatter: ((entry.scatter as Row[] | undefined) ?? []).filter((r) => exists(ctx, r)),
      slots: ((entry.slots as Row[] | undefined) ?? []).filter((r) => exists(ctx, r)),
      bands: ((entry.bands as Array<{ surface: string }> | undefined) ?? []).filter((b) => b.surface === 'inherit' || ctx.catalogue.has(b.surface)),
    };
    group.add(ensemble.build(rest, { ...ctx, anchor }).object);
    return { object: group, size: sizeOf(group) };
  },
};
