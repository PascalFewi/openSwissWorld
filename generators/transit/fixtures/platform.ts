/**
 * Platforms along a mapped line (OSM `railway=platform` / `public_transport=platform` ways,
 * drawn along the platform's centre line). Top at `heightM` above the ground at the line; edges
 * with a contrasting safety line and, near, a tactile strip.
 * Ported from GPT chapter 09A `model.ts` (platform block).
 */
import type { Entry } from '../../../core/catalogue.ts';
import type { BuildContext, Vec2 } from '../../../core/generator.ts';
import { COLOURS, num, Painter, perLod } from '../common.ts';
import { frames, rect, sweep } from '../line.ts';

export function platform(p: Painter, entry: Entry, ctx: BuildContext, points: Vec2[]): void {
  const lod = ctx.lod;
  const width = num(ctx.inputs.widthM ?? entry.widthM, 4.4);
  const height = num(entry.heightM, 1.1);
  const half = width / 2;
  const fr = frames(points, perLod(lod, [2, 5, 12, 40]));
  const finish = entry.surface === 'setts' ? 'setts' : 'asphalt';
  // Body and top surface.
  p.add(sweep(fr, rect(0, width, 0, height - 0.03), true), String(entry.colour ?? COLOURS.concrete), 'concrete');
  p.add(sweep(fr, [[half - 0.3, height], [-half + 0.3, height]]), String(entry.surfaceColour ?? '#8d8e8c'), finish);
  if (lod >= 3) return;
  const edges = entry.edges === 'left' ? [1] : entry.edges === 'right' ? [-1] : [-1, 1];
  for (const k of [-1, 1]) {
    const edge = edges.includes(k);
    // Edge kerb stones (light) or plain border.
    p.add(sweep(fr, [[k * half, height], [k * (half - 0.3), height]]), edge ? '#b7b4a6' : '#8d8e8c', 'concrete');
    if (!edge || lod >= 2) continue;
    p.add(sweep(fr, [[k * (half - 0.8), height + 0.004], [k * (half - 0.9), height + 0.004]]), COLOURS.cream, 'matte');
    if (lod === 0) p.add(sweep(fr, [[k * (half - 1.0), height + 0.006], [k * (half - 1.3), height + 0.006]]), '#e8dfc9', 'matte');
  }
}
