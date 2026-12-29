/**
 * Cross-section components (kind `road-component`): what lies beside a carriageway, as a list of
 * strips from the carriageway edge outwards. Kerbs and sidewalks, shoulders and verges, ditches
 * and gutters, painted or separated cycle lanes, bus lanes, parking strips.
 *
 *   strips:
 *     - { name: kerb, widthM: 0.25, topM: 0.12, form: block, material: materials/stone/masonry, colour: "#cbc6b8" }
 *     - { name: sidewalk, widthM: 2.1, topM: 0.12, surface: surfaces/road/interlocking-pavers }
 *   markings: [{ marking: assets/road/marking/cycle-lane-line, atM: 0 }]
 *
 * Forms: `flat` (a band at topM, with faces down to the road when raised), `block` (a solid
 * kerb or wall), `ditch` (a trough depthM deep), `slope` (from topM to endTopM).
 *
 * Ported from GPT chapter 05B `study.js` (cross-sections 17–29). Profiles refer to components by
 * ID and call `drawComponent()`; the generator shows one beside a 7 m showroom carriageway.
 */
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Generator, Lod } from '../../core/generator.ts';
import { Kit, lineOf, Materials, num, Path, rect, sizeOf, STEP } from './common.ts';
import { paintMarking } from './marking.ts';
import { showroom05b } from './showroom05b.ts';
import { GPT } from './study.ts';

export interface Strip {
  name?: string;
  widthM: number;
  topM?: number;
  endTopM?: number;
  depthM?: number;
  form?: 'flat' | 'block' | 'ditch' | 'slope';
  surface?: string;
  material?: string;
  colour?: string;
  joints?: { everyM: number; colour?: string };
}

interface ComponentMarking {
  marking: string;
  atM: number;
}

/** Total width of a component, with optional width overrides by strip name. */
export function componentWidth(entry: Entry, overrides: Record<string, number> = {}): number {
  return ((entry.strips as Strip[] | undefined) ?? []).reduce((w, s) => w + (overrides[s.name ?? ''] ?? s.widthM), 0);
}

/**
 * Draws a component from offset `edge` outwards on `side` (1 left, −1 right), between s0 and s1.
 * Returns the outer offset (unsigned), where the next element starts.
 */
export function drawComponent(kit: Kit, mats: Materials, ctx: BuildContext, entry: Entry, path: Path, edge: number, side: number, lod: Lod, s0 = 0, s1 = path.length, overrides: Record<string, number> = {}, step = STEP[lod]!): number {
  let o = edge;
  let below = -0.05; // top of what lies inside the strip: the road (faces reach a little under it)
  const signed = (d: number) => side * d;
  for (const strip of (entry.strips as Strip[] | undefined) ?? []) {
    const w = overrides[strip.name ?? ''] ?? strip.widthM;
    if (w <= 0) continue;
    const top = strip.topM ?? 0;
    const a = o, b = o + w;
    const form = strip.form ?? 'flat';
    // A block (kerb, low wall) is mapped along its length on every face, flat strips from above.
    const swept = form === 'block' && !strip.surface;
    const m = strip.surface ? mats.surface(strip.surface, strip.material ?? 'materials/road/asphalt', strip.colour) : swept ? mats.swept(strip.material ?? null, strip.colour ?? '#9a968c') : mats.lib(strip.material ?? null, strip.colour ?? '#9a968c', true);
    const sheet = kit.sheet(m);
    if (form === 'block') {
      sheet.sweep(path, rect(signed(a), signed(b), -0.12, top), s0, s1, step, { uv: swept });
      if (strip.joints && lod === 0) {
        const j = kit.sheet(mats.plain(strip.joints.colour ?? '#313d42', 0.95));
        for (let s = s0 + strip.joints.everyM; s < s1; s += strip.joints.everyM) j.band(path, signed(a) - side * 0.002, signed(b) + side * 0.002, top + 0.002, s, s + 0.016, 0.016);
      }
    } else if (form === 'ditch') {
      const d = strip.depthM ?? 0.4;
      const section: Array<[number, number]> = [[a, top], [a + w * 0.38, top - d], [a + w * 0.62, top - d], [b, top]];
      const mapped = section.map(([x, y]) => [signed(x), y] as [number, number]);
      sheet.sweep(path, side > 0 ? mapped : mapped.reverse(), s0, s1, step, { closed: false });
    } else if (form === 'slope') {
      const end = strip.endTopM ?? top;
      const mapped: Array<[number, number]> = [[signed(a), top], [signed(b), end]];
      sheet.sweep(path, side > 0 ? mapped : mapped.reverse(), s0, s1, step, { closed: false });
    } else {
      sheet.band(path, signed(a), signed(b), top, s0, s1, step);
      // A raised flat strip (sidewalk without its own kerb) gets faces down to the road; behind a
      // kerb at least as high the kerb's back face is already there (no doubled, flickering face).
      if (top > 0.03 && below < top - 0.03) {
        const face: Array<[number, number]> = [[signed(a), below], [signed(a), top]];
        sheet.sweep(path, side > 0 ? face : face.reverse(), s0, s1, step, { closed: false });
      }
    }
    below = form === 'ditch' || form === 'slope' ? -0.05 : top;
    o = b;
  }
  if (lod <= 2) {
    // Paint lies on the strip it is painted on (a raised or cobbled strip, not the road below).
    const strips = (entry.strips as Strip[] | undefined) ?? [];
    const topAt = (at: number): number => {
      let x = 0;
      for (const strip of strips) {
        const w = overrides[strip.name ?? ''] ?? strip.widthM;
        if (at < x + w - 1e-6) return Math.max(0, strip.topM ?? 0);
        x += w;
      }
      return 0;
    };
    for (const mk of (entry.markings as ComponentMarking[] | undefined) ?? []) {
      if (!ctx.catalogue.has(mk.marking)) continue;
      paintMarking(kit, mats, ctx.catalogue.get(mk.marking), path, { offset: signed(edge + mk.atM), s0, s1, lod, spanM: 1, facing: side > 0 ? -1 : 1, y: topAt(mk.atM + 0.05) });
    }
  }
  return o;
}

/** Showroom: a 7 m carriageway with the component on its right side (as GPT showed it). */
export const roadComponent: Generator = {
  kind: 'road-component',
  anchor: 'line',
  build(entry, ctx) {
    const mats = new Materials(ctx);
    const kit = new Kit();
    const preview = (entry.preview as Record<string, unknown> | undefined) ?? {};
    const half = num(preview.roadWidthM, 7) / 2;
    if (!ctx.anchor) {
      // GPT 05B study: a 7 m road (GPT asphalt #595e64) through the plot, the component on the
      // rider's right (or both sides), seen from the rider 2.1 m right of the centre line.
      const room = showroom05b(ctx, { frameM: num(preview.frameM, 8), riderM: num(preview.riderM, 2.1), name: entry.id });
      const { path } = room;
      const road = kit.sheet(mats.surface('surfaces/road/worn-asphalt', 'materials/road/asphalt', GPT.A, GPT.A));
      road.band(path, -half, half, 0, 0, path.length, path.length / 4);
      for (const side of preview.sides === 'both' ? [-1, 1] : [-1]) drawComponent(kit, mats, ctx, entry, path, half, side, ctx.lod);
      return room.finish(kit.build(entry.id, false));
    }
    const { path } = lineOf(ctx, entry);
    kit.sheet(mats.surface('surfaces/road/worn-asphalt', 'materials/road/asphalt', '#595e64')).band(path, -half, half, 0, 0, path.length, STEP[ctx.lod]!);
    const outer = drawComponent(kit, mats, ctx, entry, path, half, -1, ctx.lod);
    // Ground beyond the component, so raised strips do not float in the void.
    kit.sheet(mats.surface('surfaces/ground/meadow', 'materials/ground/grass', '#879c51')).band(path, -outer, -outer - 3, (entry.strips as Strip[] | undefined)?.at(-1)?.topM ?? 0, 0, path.length, STEP[ctx.lod]!);
    const object = kit.build(entry.id, false);
    return { object, size: sizeOf(object) };
  },
};
