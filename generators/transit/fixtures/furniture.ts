/**
 * Station and lineside furniture standing on a point: shelters, a platform clock, lamps,
 * a name board (blank: place names are runtime text), a ticket machine, signals, a buffer stop.
 * Front faces −Z (the catalogue convention); lengths run along x.
 * Ported from GPT chapter 09A `model.ts` (platform block) with the signals, buffer stop and
 * small furniture added for TYPES.md §9.
 *
 * No real operator artwork: the clock is a plain round dial without a seconds disc, boards are
 * blank colour panels.
 */
import type { Entry } from '../../../core/catalogue.ts';
import type { BuildContext } from '../../../core/generator.ts';
import { COLOURS, num, Painter, perLod } from '../common.ts';

/**
 * A glazed steel shelter with benches and bins (the GPT platform shelter): posts with raking
 * braces under a slightly tilted roof slab, a glass back wall with mullions, slatted benches.
 * GPT's proportions (12.75 m long, 4.02 m deep, 3.65 m to the roof) scale with the entry.
 * `style: timber` gives a closed timber shelter for small halts.
 */
export function shelter(p: Painter, entry: Entry, ctx: BuildContext): void {
  const lod = ctx.lod;
  const length = num(entry.lengthM, 12.75);
  const depth = num(entry.depthM, 4.02);
  const frame = String(entry.colour ?? '#32605b');
  const timber = entry.style === 'timber';
  const height = num(entry.heightM, 3.65);
  const bays = Math.max(1, Math.round(length / 5));
  const back = depth * 0.206;
  const metal = timber ? 'timber' : 'metal';
  // Posts, roof beams and braces.
  for (let i = 0; i <= bays; i++) {
    const x = (i / bays - 0.5) * Math.max(0.5, length - 2.75);
    p.box(frame, x, height / 2, back, 0.147, height, 0.143, { finish: metal });
    p.box(frame, x, height - 0.15, 0, 0.133, 0.158, depth * 0.963, { finish: metal });
    if (lod <= 1) p.beam(frame, [x, height * 0.7, back], [x, height - 0.16, -depth * 0.215], 0.087, metal);
  }
  p.box(timber ? COLOURS.wood : frame, 0, height + 0.035, 0.022, length, 0.182, depth, { rx: -0.048, finish: metal });
  if (lod >= 3) return;
  // Back wall: glass panes between mullions, or timber boards.
  if (timber) p.box(COLOURS.wood, 0, height * 0.45, back + 0.07, length - 0.4, height * 0.8, 0.06, { finish: 'timber' });
  else {
    for (const k of [-1, 1]) {
      p.box(COLOURS.glass, k * length * 0.197, height * 0.398, back + 0.15, length * 0.382, height * 0.762, 0.067, { finish: 'glass' });
      if (lod <= 1) for (let j = 0; j < 3; j++) p.box(frame, k * length * (0.0988 + j * 0.0954), height * 0.398, back + 0.07, 0.065, height * 0.766, 0.071, { finish: 'metal' });
    }
  }
  if (lod >= 2) return;
  // Slatted benches and waste bins.
  const seat = Math.min(3, length * 0.3);
  for (const k of [-1, 1]) {
    const bx = k * length * 0.2;
    p.box(COLOURS.wood, bx, 0.478, back - 0.678, seat, 0.152, 0.507, { finish: 'timber' });
    for (const y of [0.754, 0.971]) p.box(COLOURS.wood, bx, y, back - 0.442, seat, 0.152, 0.094, { finish: 'timber' });
    if (lod === 0) for (const u of [-1, 1]) p.box(COLOURS.steel, bx + (u * seat) / 3, 0.252, back - 0.68, 0.112, 0.49, 0.35, { finish: 'metal' });
    const bin = k * (length / 2 - 0.23);
    p.cylinder(COLOURS.steel, bin, 0.481, back - 0.5, 0.284, 0.96, 'y', perLod(lod, [16, 10, 6, 6]), 'metal');
    p.cylinder(COLOURS.dark, bin, 0.921, back - 0.5, 0.299, 0.105, 'y', perLod(lod, [16, 10, 6, 6]), 'metal');
  }
}

/** A plain round platform clock on a short bracket. */
export function clock(p: Painter, entry: Entry, ctx: BuildContext): void {
  const lod = ctx.lod;
  const r = num(entry.radiusM, 0.52);
  const y = num(entry.heightM, 3.12);
  p.box(COLOURS.dark, 0, (y + r + 0.5) / 2, 0.25, 0.1, y + r + 0.5, 0.1, { finish: 'metal' });
  p.box(COLOURS.dark, 0, y + r + 0.2, 0.1, 0.07, 0.07, 0.35, { finish: 'metal' });
  const seg = perLod(lod, [32, 16, 10, 6]);
  p.cylinder(COLOURS.dark, 0, y, 0, r, 0.13, 'z', seg, 'metal');
  for (const k of [-1, 1]) p.cylinder(COLOURS.cream, 0, y, k * 0.085, r * 0.9, 0.02, 'z', seg, 'matte');
  if (lod >= 2) return;
  for (const k of [-1, 1]) {
    for (let j = 0; j < 12; j++) {
      const a = (j * Math.PI) / 6;
      p.box(COLOURS.ink, 0.76 * r * Math.cos(a), y + 0.76 * r * Math.sin(a), k * 0.105, 0.09, 0.02, 0.01, { rz: a });
    }
    p.beam(COLOURS.ink, [0, y, k * 0.13], [0.26, y + 0.27, k * 0.13], 0.037);
    p.beam(COLOURS.ink, [0, y, k * 0.13], [-0.23, y + 0.1, k * 0.13], 0.04);
  }
}

/** A platform lamp on a tall pole. */
export function lamp(p: Painter, entry: Entry, ctx: BuildContext): void {
  const lod = ctx.lod;
  const h = num(entry.heightM, 4.6);
  p.cylinder(COLOURS.dark, 0, h / 2, 0, 0.078, h, 'y', perLod(lod, [10, 8, 6, 4]), 'metal');
  p.box(COLOURS.cream, 0, h + 0.1, -0.35, 0.5, 0.12, 1.2, { finish: 'lamp' });
  if (lod <= 1) p.box(COLOURS.dark, 0, h + 0.18, -0.35, 0.56, 0.06, 1.26, { finish: 'metal' });
}

/** A blank station name board on two posts (the name is runtime text). */
export function nameBoard(p: Painter, entry: Entry, ctx: BuildContext): void {
  const w = num(entry.widthM, 3.2), h = num(entry.heightM, 2.6);
  for (const k of [-1, 1]) p.cylinder(COLOURS.dark, k * (w / 2 - 0.2), h / 2, 0, 0.05, h, 'y', perLod(ctx.lod, [8, 6, 4, 4]), 'metal');
  p.box(String(entry.colour ?? '#1d4f91'), 0, h - 0.3, -0.06, w, 0.55, 0.05);
  if (ctx.lod <= 1) p.box(COLOURS.white, 0, h - 0.3, -0.1, w - 0.12, 0.43, 0.01, { finish: 'matte' });
}

/** A ticket machine: a box with a screen and a hood. */
export function ticketMachine(p: Painter, entry: Entry, ctx: BuildContext): void {
  const colour = String(entry.colour ?? '#c8ccc9');
  p.box(colour, 0, 0.85, 0, 0.7, 1.7, 0.5);
  if (ctx.lod >= 2) return;
  p.box(COLOURS.glass, 0, 1.25, -0.255, 0.42, 0.32, 0.02, { finish: 'glass' });
  p.box(COLOURS.dark, 0, 1.76, -0.05, 0.8, 0.08, 0.7, { finish: 'metal' });
  if (ctx.lod === 0) p.box(COLOURS.black, 0, 0.9, -0.255, 0.3, 0.12, 0.02);
}

/** A main light signal: mast, black screen with lamps; or a dwarf shunting signal. */
export function signal(p: Painter, entry: Entry, ctx: BuildContext): void {
  const lod = ctx.lod;
  const dwarf = entry.style === 'dwarf';
  const lamps = Math.max(1, Math.round(num(entry.lamps, dwarf ? 3 : 4)));
  const colours = ['#3dbf6b', '#e8b931', '#d8402f', '#f4f1e6'];
  if (dwarf) {
    p.box(COLOURS.dark, 0, 0.35, 0, 0.45, 0.7, 0.3, { finish: 'metal' });
    if (lod <= 1) for (let i = 0; i < lamps; i++) p.cylinder(colours[i % 4]!, -0.12 + (i % 2) * 0.24, 0.5 - Math.floor(i / 2) * 0.22, -0.16, 0.06, 0.03, 'z', 8, 'lamp');
    return;
  }
  const h = num(entry.heightM, 4.2);
  p.box(COLOURS.concrete, 0, 0.15, 0, 0.6, 0.3, 0.6, { finish: 'concrete' });
  p.cylinder(COLOURS.steel, 0, h / 2, 0, 0.08, h, 'y', perLod(lod, [10, 8, 6, 4]), 'metal');
  const screenH = 0.35 * lamps + 0.3;
  p.box(COLOURS.black, 0, h + screenH / 2 - 0.4, -0.1, 0.9, screenH, 0.08, { finish: 'matte' });
  if (lod >= 2) return;
  p.box(COLOURS.white, 0, h + screenH / 2 - 0.4, -0.06, 0.96, screenH + 0.06, 0.02, { finish: 'matte' });
  for (let i = 0; i < lamps; i++) {
    const y = h - 0.4 + 0.3 + i * 0.35;
    p.cylinder(colours[i % 4]!, 0, y, -0.168, 0.09, 0.04, 'z', 10, 'lamp');
    if (lod === 0) p.box(COLOURS.black, 0, y + 0.1, -0.2, 0.24, 0.03, 0.1);
  }
}

/** A buffer stop at the end of a siding: steel frame, two buffers, a striped board. */
export function bufferStop(p: Painter, entry: Entry, ctx: BuildContext): void {
  const lod = ctx.lod;
  const gauge = num(entry.gaugeMm, 1435) / 1000;
  // The track runs along z and ends here; trains come from −z.
  p.box(COLOURS.dark, 0, 0.6, 0.4, gauge + 0.4, 1.2, 0.4, { finish: 'metal' });
  p.box(COLOURS.red, 0, 1.25, 0.25, gauge + 0.6, 0.35, 0.05);
  if (lod >= 3) return;
  for (const k of [-1, 1]) {
    p.cylinder(COLOURS.steel, k * 0.875, 1.06, 0, 0.19, 0.6, 'z', perLod(lod, [14, 10, 6, 6]), 'metal');
    p.beam(COLOURS.dark, [k * (gauge / 2 + 0.04), 0.2, 1.6], [k * (gauge / 2 + 0.04), 1.1, 0.4], 0.14, 'metal');
  }
  if (lod <= 1) for (let i = 0; i < 4; i++) p.box(COLOURS.white, -0.6 + i * 0.4, 1.25, 0.22, 0.18, 0.33, 0.01, { rz: 0.6 });
}
