/**
 * Lineside parts: overhead line masts and a short straight track panel.
 *
 * Masts stand at the origin with their cantilever reaching towards −z (the track). The track
 * profile passes `reachM` (mast to track centre), `wireHeightM` (contact wire above the mast
 * foot), `systemHeightM` (contact wire to messenger) and `spanWire` (tram lines with span wires
 * across the street, no cantilever).
 * Ported from GPT chapter 09A `model.ts` (`wires()`), with a lattice and a pole variant added.
 */
import type { Entry } from '../../../core/catalogue.ts';
import type { BuildContext } from '../../../core/generator.ts';
import { COLOURS, num, Painter, perLod } from '../common.ts';

export function mast(p: Painter, entry: Entry, ctx: BuildContext): void {
  const lod = ctx.lod;
  const reach = num(ctx.inputs.reachM ?? entry.reachM, 2.6);
  const wire = num(ctx.inputs.wireHeightM ?? entry.wireHeightM, 5.85);
  const system = num(ctx.inputs.systemHeightM ?? entry.systemHeightM, 1.2);
  const spanWire = Boolean(ctx.inputs.spanWire ?? entry.spanWire);
  const colour = String(entry.colour ?? COLOURS.steel);
  const style = String(entry.style ?? 'h-beam');
  const top = wire + Math.max(system, 0.6) + 0.35;

  // Foundation and mast.
  p.box(COLOURS.concrete, 0, 0.15, 0, 0.63, 0.5, 0.69, { finish: 'concrete' });
  if (style === 'pole') {
    p.cylinder(colour, 0, top / 2, 0, 0.11, top, 'y', perLod(lod, [12, 8, 6, 4]), 'metal');
  } else if (style === 'lattice' && lod <= 1) {
    for (const x of [-0.18, 0.18]) for (const z of [-0.12, 0.12]) p.box(colour, x, top / 2, z, 0.05, top, 0.05, { finish: 'metal' });
    for (let y = 0.4; y < top - 0.4; y += 0.6) {
      for (const z of [-0.12, 0.12]) p.beam(colour, [-0.18, y, z], [0.18, y + 0.6, z], 0.03, 'metal');
      if (lod === 0) for (const x of [-0.18, 0.18]) p.beam(colour, [x, y, -0.12], [x, y + 0.6, 0.12], 0.03, 'metal');
    }
  } else {
    p.box(colour, 0, top / 2, 0, 0.19, top, 0.17, { finish: 'metal' });
  }
  if (lod >= 3 || spanWire) {
    if (spanWire && lod <= 1) p.box(COLOURS.dark, 0, wire + 0.35, -0.2, 0.04, 0.04, 0.4, { finish: 'metal' });
    return;
  }

  // Cantilever: a top tube to the messenger, a brace, the registration arm to the contact wire.
  const messenger = wire + system;
  p.box(colour, 0, messenger + 0.05, -reach / 2 - 0.1, 0.13, 0.12, reach + 0.4, { finish: 'metal' });
  p.beam(colour, [0, messenger - 1.4, 0], [0, messenger + 0.02, -reach * 0.8], 0.084, 'metal');
  if (lod <= 1) p.box(COLOURS.dark, 0, wire + 0.08, -reach / 2 - 0.15, 0.06, 0.07, reach * 0.7, { finish: 'metal' });
  if (lod === 0) {
    // Ceramic insulators near the mast.
    for (const y of [wire + 0.08, messenger + 0.05]) {
      for (let j = 0; j < 5; j++) p.cylinder('#644334', 0, y, -0.25 - j * 0.062, 0.105, 0.044, 'z', 8, 'matte');
    }
  }
}

/** A straight panel of track: sleepers and two rails (for buffer stops, sidings, showroom). */
export function trackPanel(p: Painter, entry: Entry, ctx: BuildContext): void {
  const lod = ctx.lod;
  const gauge = num(ctx.inputs.gaugeMm ?? entry.gaugeMm, 1435) / 1000;
  const length = num(entry.lengthM, 12);
  const spacing = num(entry.sleeperSpacingM, 0.6);
  const timber = entry.sleepers === 'timber';
  const sleeperTop = 0.2;
  p.box(COLOURS.ballast, 0, 0.08, 0, length, 0.16, gauge + 1.6, { finish: 'ballast' });
  if (lod >= 3) return;
  if (lod <= 1) {
    const n = Math.round(length / spacing);
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * (length / n) - length / 2;
      p.box(timber ? COLOURS.wood : COLOURS.concrete, x, sleeperTop - 0.07, 0, 0.24, 0.14, gauge + 1.1, { finish: timber ? 'timber' : 'concrete' });
    }
  }
  for (const k of [-1, 1]) {
    p.box(COLOURS.silver, 0, sleeperTop + 0.13, k * (gauge / 2 + 0.035), length, 0.05, 0.07, { finish: 'metal' });
    if (lod <= 1) p.box(COLOURS.dark, 0, sleeperTop + 0.06, k * (gauge / 2 + 0.035), length, 0.1, 0.045, { finish: 'metal' });
  }
}
