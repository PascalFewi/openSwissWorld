/**
 * Kind `rail-part`: small reusable pieces of rail and ropeway equipment, selected by `shape`.
 * Vehicles, track profiles and lifts build them by ID (`ctx.build`) and merge the copies into
 * their own batches, so a composition stays a reference to the part.
 */
import type { Built, Generator } from '../../../core/generator.ts';
import { Painter, sizeOf } from '../common.ts';
import { carrier, pylon, terminal } from './lift-gear.ts';
import { mast, trackPanel } from './lineside.ts';
import { bogie, collector } from './running-gear.ts';

const SHAPES = {
  bogie,
  collector,
  mast,
  'track-panel': trackPanel,
  pylon,
  carrier,
  terminal,
} as const;

export type PartShape = keyof typeof SHAPES;

export const railPart: Generator = {
  kind: 'rail-part',
  build(entry, ctx): Built {
    const draw = SHAPES[entry.shape as PartShape];
    if (!draw) throw new Error(`${entry.id}: unknown rail-part shape "${String(entry.shape)}"`);
    const p = new Painter(ctx);
    draw(p, entry, ctx);
    const object = p.build(entry.id);
    return { object, size: sizeOf(object) };
  },
};
