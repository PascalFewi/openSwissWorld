/**
 * Kind `rail-ensemble`: a rail composition (station platform, halt, line section, tram stop,
 * ropeway line).
 *
 * Why not the generic `ensemble`: rail compositions need two things it cannot express.
 * 1. Things that follow the anchor line itself (`along:` a platform, a track profile, a lift),
 *    built with the ensemble's own line, optionally shifted sideways by `offset` (the track
 *    beside a platform), instead of a default line of their own.
 * 2. Moving vehicles on that line (`preview.vehicles`), whose `update(seconds)` is passed on.
 * Everything else (`bands`, `scatter`, `slots`, `sample`, `ground`) goes to the generic
 * ensemble generator unchanged, so the YAML reads like any other ensemble. Children that do not
 * exist yet (other domains still porting) are skipped instead of failing the whole composition;
 * validation still reports them as unknown references.
 *
 * In the game the track along a way is drawn by the profile chosen in rules/transit.yaml and
 * trains come from the timetable, so `preview.along` and `preview.vehicles` are showroom only.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { Anchor, Built, Generator, Vec2 } from '../../core/generator.ts';
import { defaultAnchor } from '../../core/geometry.ts';
import { ensemble } from '../core/ensemble.ts';
import { num, sizeOf } from './common.ts';
import { offsetLine } from './line.ts';
import { railTopM } from './profile.ts';

/** An item built along the anchor: an ID, or an ID with a sideways offset and a lift. */
type AlongItem = string | { id: string; offset?: number; lift?: number };

interface VehicleRun {
  vehicle: string;
  /** Sideways offset of the track it runs on, from the anchor line. */
  offset?: number;
  speedKmh?: number;
  /** Where the head of the train starts, in metres along the line. */
  startM?: number;
  /** Standing still (a train at the platform). */
  stopped?: boolean;
}

type Catalogue = { has(id: string): boolean };

/** The entry for the generic ensemble generator, without children that do not exist yet. */
function genericPart(entry: Entry, catalogue: Catalogue): Entry {
  const keep = (row: { asset?: string; ensemble?: string }) => catalogue.has((row.asset ?? row.ensemble)!);
  return {
    ...entry,
    kind: 'ensemble',
    bands: ((entry.bands as Array<{ surface: string }>) ?? []).filter((b) => b.surface === 'inherit' || catalogue.has(b.surface)),
    scatter: ((entry.scatter as Array<{ asset?: string; ensemble?: string }>) ?? []).filter(keep),
    slots: ((entry.slots as Array<{ asset?: string; ensemble?: string }>) ?? []).filter(keep),
  };
}

function shifted(anchor: Anchor, offset: number): Anchor {
  if (anchor.type !== 'line' && anchor.type !== 'path') return anchor;
  return { ...anchor, points: offsetLine(anchor.points, offset) as Vec2[] };
}

export const railEnsemble: Generator = {
  kind: 'rail-ensemble',
  build(entry, ctx): Built {
    const anchorType = (entry.anchor as Anchor['type']) ?? 'line';
    const anchor: Anchor = ctx.anchor ?? defaultAnchor(anchorType, num(entry.previewScale, 1));
    const showroom = !ctx.anchor;
    const preview = (entry.preview as { along?: AlongItem[]; vehicles?: VehicleRun[] }) ?? {};
    const inputs: Record<string, unknown> = { ...((entry.sample as Record<string, unknown>) ?? {}), ...ctx.inputs };
    if (ctx.preview === false) delete inputs.showroom;
    const updates: Array<(s: number) => void> = [];
    const group = new THREE.Group();
    group.name = entry.id;

    const base = ensemble.build(genericPart(entry, ctx.catalogue), ctx);
    group.add(base.object);
    if (base.update) updates.push(base.update);

    // Things along the line; the highest track profile decides where vehicles stand.
    const items = [...((entry.along as AlongItem[]) ?? []), ...(showroom ? (preview.along ?? []) : [])];
    const railTop = new Map<number, number>();
    for (const item of items) {
      const { id, offset = 0, lift = 0 } = typeof item === 'string' ? { id: item } : item;
      if (!ctx.catalogue.has(id)) continue;
      const child = ctx.catalogue.get(id);
      if (child.kind === 'rail-profile') railTop.set(offset, Math.max(railTop.get(offset) ?? 0, railTopM(child) + lift));
      const built = ctx.build(id, { seed: ctx.seed, anchor: shifted(anchor, offset), inputs });
      built.object.position.y += lift;
      group.add(built.object);
      if (built.update) updates.push(built.update);
    }

    if (showroom && (anchor.type === 'line' || anchor.type === 'path')) {
      (preview.vehicles ?? []).forEach((run, i) => {
        if (!ctx.catalogue.has(run.vehicle)) return;
        const offset = run.offset ?? 0;
        const runInputs = { ...inputs, startM: run.startM, speedMs: run.stopped ? 0 : run.speedKmh !== undefined ? run.speedKmh / 3.6 : undefined };
        const built = ctx.build(run.vehicle, { seed: ctx.seed + i, anchor: shifted(anchor, offset), inputs: runInputs });
        built.object.position.y = railTop.get(offset) ?? 0;
        group.add(built.object);
        if (built.update) updates.push(built.update);
      });
    }

    return {
      object: group,
      size: sizeOf(group),
      update: updates.length ? (s) => updates.forEach((u) => u(s)) : undefined,
    };
  },
};
