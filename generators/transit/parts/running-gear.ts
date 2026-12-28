/**
 * Running gear and roof gear of rail vehicles: bogies (passenger, freight, tram, rack) and
 * current collectors (single-arm pantograph, bow collector).
 *
 * Local frame: x along the track, y up from the top of rail (bogies) or from the roof
 * (collectors), z across. Gauge and collector reach come from the vehicle through inputs
 * (`gaugeMm`, `reachM`), so one part serves every gauge.
 * Ported from GPT chapter 09B `model.ts` (bogie loop and pantograph block).
 */
import type { Entry } from '../../../core/catalogue.ts';
import type { BuildContext } from '../../../core/generator.ts';
import { COLOURS, num, Painter, perLod } from '../common.ts';

export function bogie(p: Painter, entry: Entry, ctx: BuildContext): void {
  const lod = ctx.lod;
  const gauge = num(ctx.inputs.gaugeMm ?? entry.gaugeMm, 1435) / 1000;
  const r = num(entry.wheelRadiusM, 0.43);
  const base = num(entry.wheelbaseM, 2.5);
  const style = String(entry.style ?? 'passenger');
  const frame = String(entry.colour ?? COLOURS.dark);
  const frameLength = base + r * 2 + 0.2;
  // LOD 3: the frame only.
  p.box(frame, 0, r + 0.03, 0, frameLength, 0.35, gauge + 0.3, { finish: 'metal' });
  if (lod >= 3) return;
  const seg = perLod(lod, [14, 10, 6, 6]);
  for (const q of [-1, 1]) {
    const x = (q * base) / 2;
    for (const k of [-1, 1]) {
      p.cylinder(COLOURS.black, x, r, k * (gauge / 2 + 0.04), r, 0.15, 'z', seg, 'metal');
      if (lod === 0) {
        p.cylinder(COLOURS.steel, x, r, k * (gauge / 2 + 0.15), r * 0.63, 0.05, 'z', 10, 'metal');
        p.cylinder(COLOURS.ink, x, r, k * (gauge / 2 + 0.18), r * 0.31, 0.09, 'z', 8, 'metal');
      }
    }
    if (lod <= 1) p.cylinder(COLOURS.ink, x, r, 0, 0.09, gauge + 0.18, 'z', 6, 'metal');
  }
  if (lod <= 1) {
    for (const k of [-1, 1]) {
      // Side frames: deeper and open on freight bogies, with springs on passenger bogies.
      if (style === 'freight') {
        p.box(frame, 0, r + 0.1, k * (gauge / 2 + 0.16), frameLength, 0.12, 0.14, { finish: 'metal' });
        p.box(frame, 0, r - 0.12, k * (gauge / 2 + 0.16), base * 0.5, 0.18, 0.14, { finish: 'metal' });
      } else if (lod === 0) {
        for (const q of [-1, 1]) p.box(COLOURS.dark, (q * base) / 2, r + 0.18, k * (gauge / 2 + 0.16), 0.41, 0.11, 0.16, { finish: 'metal' });
        p.cylinder(COLOURS.steel, 0, r + 0.32, k * (gauge / 2 + 0.05), 0.12, 0.2, 'y', 8, 'metal');
      }
    }
  }
  if (entry.rack && lod <= 2) {
    // The rack drive: a cog wheel between the wheels, engaging the centre rack.
    const cog = num(entry.cogRadiusM, 0.35);
    p.cylinder(COLOURS.dark, 0, cog + 0.05, 0, cog, 0.14, 'z', perLod(lod, [16, 12, 8, 8]), 'metal');
    if (lod === 0) {
      for (let n = 0; n < 16; n++) {
        const a = (n / 16) * Math.PI * 2;
        p.box(COLOURS.steel, Math.cos(a) * cog, cog + 0.05 + Math.sin(a) * cog, 0, 0.07, 0.07, 0.11, { rz: a, finish: 'metal' });
      }
    }
  }
}

export function collector(p: Painter, entry: Entry, ctx: BuildContext): void {
  const lod = ctx.lod;
  const reach = num(ctx.inputs.reachM ?? entry.reachM, 1.25);
  const arm = String(entry.colour ?? COLOURS.red);
  if (entry.style === 'bow') {
    // A bow collector of an old tram: two struts and a curved bow.
    p.box(COLOURS.steel, 0, 0.06, 0, 0.9, 0.12, 0.9, { finish: 'metal' });
    if (lod >= 3) return;
    for (const k of [-1, 1]) p.beam(arm, [0.3, 0.12, k * 0.35], [-0.5, reach, k * 0.45], 0.05, 'metal');
    p.box(COLOURS.black, -0.5, reach, 0, 0.08, 0.06, 1.3, { finish: 'metal' });
    return;
  }
  // Single-arm pantograph: base frame, lower arm, upper arm, collector head.
  p.box(COLOURS.steel, 0, 0.065, 0, 1.92, 0.13, 1.3, { finish: 'metal' });
  if (lod >= 3) return;
  const knee = -0.8;
  for (const k of [-1, 1]) {
    p.beam(COLOURS.ink, [0.49, 0.1, k * 0.38], [knee, reach * 0.5, k * 0.38], 0.077, 'metal');
    p.beam(arm, [knee, reach * 0.5, k * 0.38], [0.42, reach - 0.06, k * 0.38], 0.056, 'metal');
    if (lod >= 2) break;
  }
  p.box(COLOURS.black, 0.42, reach - 0.03, 0, 0.14, 0.09, 1.64, { finish: 'metal' });
  if (lod === 0) for (const k of [-1, 1]) p.cylinder(COLOURS.cream, 0.6, 0.16, k * 0.5, 0.06, 0.18, 'y', 8, 'matte');
}
