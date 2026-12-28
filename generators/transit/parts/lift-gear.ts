/**
 * Ropeway parts: pylons, carriers (cabins, chairs, T-bars, baskets) and terminals.
 *
 * Local frame: x along the rope (uphill = +x), y up, z across. Pylons stand at the origin with
 * the ropes at y = heightM and z = ±ropeGaugeM/2. Carriers hang from the grip at the origin
 * (y = 0 is the rope). Terminals have the bull wheel at the origin, ropes leaving towards +x.
 * The lift passes `heightM`, `ropeGaugeM`, `body` and `trim` colours through inputs.
 * Ported from GPT chapter 09A `model.ts` (the `lift` block).
 */
import type { Entry } from '../../../core/catalogue.ts';
import type { BuildContext } from '../../../core/generator.ts';
import { COLOURS, num, Painter, perLod } from '../common.ts';

const GREEN = '#4c645c';

export function pylon(p: Painter, entry: Entry, ctx: BuildContext): void {
  const lod = ctx.lod;
  const h = num(ctx.inputs.heightM ?? entry.heightM, 10);
  const gauge = num(ctx.inputs.ropeGaugeM ?? entry.ropeGaugeM, 4.9);
  const z = gauge / 2;
  const colour = String(entry.colour ?? GREEN);
  const lattice = entry.style === 'lattice';
  p.box(COLOURS.concrete, 0, 0.35, 0, 2.47, 0.9, 2.47, { finish: 'concrete' });
  if (lattice && lod <= 2) {
    const foot = num(entry.footM, 1.07), head = 0.41;
    const bays = perLod(lod, [7, 5, 0, 0]);
    for (const k of [-1, 1]) for (const t of [-1, 1]) {
      p.beam(colour, [k * foot, 0.79, t * foot], [k * head, h - 0.37, t * head], 0.176, 'metal');
      for (let j = 0; j < bays; j++) {
        const u = j / bays, v = (j + 1) / bays;
        const a = foot - (foot - head) * u, b = foot - (foot - head) * v;
        const y0 = 0.79 + (h - 1.16) * u, y1 = 0.79 + (h - 1.16) * v;
        p.beam(colour, [k * a, y0, t * a], [-k * b, y1, t * b], 0.086, 'metal');
        if (lod === 0) p.beam(colour, [k * b, y1, t * b], [-k * b, y1, t * b], 0.12, 'metal');
      }
    }
  } else {
    p.cylinder(String(entry.colour ?? COLOURS.steel), 0, h / 2, 0, lattice ? 0.6 : num(entry.radiusM, 0.37), h - 0.5, 'y', perLod(lod, [16, 10, 8, 4]), 'metal');
  }
  // Head beam across, with roller banks under each rope.
  p.box(colour, 0, h - 0.49, 0, 0.46, 0.35, gauge + 0.47, { finish: 'metal' });
  if (lod >= 3) return;
  for (const k of [-1, 1]) {
    p.beam(colour, [0, h - 1.97, 0], [0, h - 0.53, k * z * 0.9], 0.138, 'metal');
    p.box(COLOURS.steel, 0, h - 0.33, k * z, 2.13, 0.17, 0.18, { finish: 'metal' });
    if (lod <= 1) for (const t of [-0.88, -0.46, 0.46, 0.88]) p.cylinder(COLOURS.dark, t, h - 0.19, k * z, 0.188, 0.28, 'z', perLod(lod, [12, 8, 6, 6]), 'metal');
  }
  if (lod === 0 && !lattice) {
    // Maintenance ladder up the tube.
    for (let y = 0.47; y < h - 0.6; y += 0.36) p.box(COLOURS.dark, num(entry.radiusM, 0.37) + 0.01, y, 0, 0.053, 0.052, 0.42, { finish: 'metal' });
  }
}

export function carrier(p: Painter, entry: Entry, ctx: BuildContext): void {
  const lod = ctx.lod;
  const style = String(entry.style ?? 'gondola');
  const body = String(ctx.inputs.body ?? entry.colour ?? '#bc392c');
  const trim = String(ctx.inputs.trim ?? entry.trim ?? '#f6f0e3');
  const hang = num(entry.hangerM, style === 't-bar' ? 2.71 : style === 'aerial-cabin' ? 3.36 : 2.29);
  const bar = style === 'chair' ? 0.088 : 0.103;

  // Grip and C-shaped hanger.
  p.box(COLOURS.dark, 0, -0.05, 0, 0.47, 0.12, 0.14, { finish: 'metal' });
  p.beam(COLOURS.steel, [0, 0, 0], [0, -0.38, -0.39], bar, 'metal');
  p.beam(COLOURS.dark, [0, -0.38, -0.39], [0, -hang + 0.35, -0.39], bar, 'metal');
  p.beam(COLOURS.steel, [0, -hang + 0.35, -0.39], [0, -hang, 0], bar, 'metal');

  if (style === 't-bar') {
    p.box(body, 0, -hang, 0, 0.1, 0.11, 1.67);
    if (lod <= 1) p.cylinder(body, 0, -0.42, -0.37, 0.21, 0.23, 'z', perLod(lod, [12, 8, 6, 6]));
    return;
  }
  if (style === 'chair') {
    const seats = Math.max(1, Math.round(num(entry.seats, 4)));
    const half = (seats * 0.574) / 2 + 0.3;
    p.box(COLOURS.dark, 0, -hang - 1.67, 0, 0.74, 0.15, seats * 0.574);
    p.box(body, 0.31, -hang - 1.32, 0, 0.14, 0.68, seats * 0.574, { rz: -0.131 });
    if (lod >= 3) return;
    for (const t of [-1, 1]) {
      p.beam(COLOURS.steel, [0, -hang, 0], [0, -hang - 0.32, t * half], 0.063, 'metal');
      p.beam(COLOURS.dark, [0, -hang - 0.32, t * half], [0.22, -hang - 1.59, t * half], 0.071, 'metal');
      p.beam(COLOURS.dark, [0.22, -hang - 1.59, t * half], [-0.5, -hang - 1.21, t * half], 0.061, 'metal');
    }
    if (lod <= 1) {
      // Lap bar and footrest.
      p.box(COLOURS.dark, -0.51, -hang - 1.21, 0, 0.09, 0.09, seats * 0.6, { finish: 'metal' });
      p.box(COLOURS.steel, -0.53, -hang - 2.25, 0, 0.12, 0.064, seats * 0.53, { finish: 'metal' });
      if (lod === 0) for (let r = 1; r < seats; r++) p.box(COLOURS.ink, 0, -hang - 1.58, (r - seats / 2) * 0.574, 0.7, 0.05, 0.03);
    }
    return;
  }
  if (style === 'basket') {
    p.box(COLOURS.steel, 0, -hang - 1.7, 0, 2.75, 0.18, 1.83, { finish: 'metal' });
    if (lod >= 3) return;
    for (const t of [-1, 1]) {
      p.beam(COLOURS.dark, [0, -hang, 0], [t * 1.28, -hang - 1.71, 0], 0.091, 'metal');
      const slats = perLod(lod, [4, 2, 1, 1]);
      for (let s = 0; s < slats; s++) {
        p.box(COLOURS.wood, 0, -hang - 1.47 + s * 0.24, t * 0.83, 2.75, 0.19, 0.1, { finish: 'timber' });
        p.box(COLOURS.wood, t * 1.3, -hang - 1.47 + s * 0.24, 0, 0.09, 0.19, 1.62, { finish: 'timber' });
      }
      if (lod <= 1) for (const r of [-1, 1]) p.box(body, t * 1.27, -hang - 1.21, r * 0.83, 0.11, 1.03, 0.13);
    }
    return;
  }
  // Cabins: the large aerial tramway cabin and the gondola share one design.
  const a = num(entry.lengthM, 2.32), b = num(entry.widthM, 1.95), f = num(entry.heightM, 2.39);
  p.box(trim, 0, -hang - 0.07, 0, a, 0.17, b);
  p.box(COLOURS.ink, 0, -hang - f * 0.458, 0, a - 0.09, f * 0.751, b - 0.09);
  p.box(body, 0, -hang - f * 0.856, 0, a - 0.047, f * 0.28, b - 0.047);
  if (lod >= 3) return;
  p.box(COLOURS.ink, 0, -hang - f + 0.047, 0, a - 0.28, 0.156, b - 0.22);
  const panes = perLod(lod, [style === 'aerial-cabin' ? 6 : 3, 2, 1, 1]);
  for (const t of [-1, 1]) {
    for (let r = 0; r < panes; r++) p.box(COLOURS.glass, a * ((r + 0.5) / panes - 0.5), -hang - f * 0.397, t * (b / 2 - 0.035), a / panes - 0.099, f * 0.546, 0.049, { finish: 'glass' });
    p.box(COLOURS.glass, t * (a / 2 - 0.035), -hang - f * 0.397, 0, 0.05, f * 0.546, b - 0.24, { finish: 'glass' });
    if (lod <= 1) p.box(trim, 0, -hang - f * 0.695, t * b / 2, a - 0.083, 0.076, 0.066);
    if (lod === 0) p.box(COLOURS.ink, t * 0.017, -hang - f * 0.842, t * b / 2, 0.031, f * 0.282, 0.02);
  }
}

export function terminal(p: Painter, entry: Entry, ctx: BuildContext): void {
  const lod = ctx.lod;
  const length = num(entry.lengthM, 14);
  const width = num(entry.widthM, 9);
  const height = num(entry.heightM, 6);
  const rope = num(ctx.inputs.ropeHeightM ?? entry.ropeHeightM, 4.5);
  const gauge = num(ctx.inputs.ropeGaugeM ?? entry.ropeGaugeM, 4.9);
  const colour = String(entry.colour ?? COLOURS.concrete);
  const roof = String(entry.roofColour ?? COLOURS.dark);
  const open = Boolean(entry.open);
  // Building behind the bull wheel (towards −x), platform under it.
  p.box(COLOURS.concrete, -length / 2 + 1, 0.4, 0, length, 0.8, width, { finish: 'concrete' });
  if (open) {
    // Open drive frame of a chairlift or T-bar: posts and a canopy.
    for (const x of [-length + 2, 0.5]) for (const k of [-1, 1]) p.box(COLOURS.steel, x, (rope + 1.2) / 2 + 0.4, k * (width / 2 - 0.3), 0.3, rope + 1.2, 0.3, { finish: 'metal' });
    p.box(roof, -length / 2 + 1.2, rope + 1.9, 0, length + 0.4, 0.3, width + 0.4, { finish: 'metal' });
  } else {
    p.box(colour, -length / 2 + 0.6, height / 2 + 0.8, 0, length - 1.2, height, width - 0.6, { finish: 'concrete' });
    p.box(roof, -length / 2 + 0.6, height + 0.95, 0, length, 0.3, width + 0.5, { finish: 'metal' });
    if (lod <= 1) {
      // Glazed front towards the line and an entrance at the back.
      p.box(COLOURS.glass, 0.02, height * 0.55 + 0.8, 0, 0.08, height * 0.6, width - 1.2, { finish: 'glass' });
      p.box(COLOURS.dark, -length + 1.12, 1.9, 0, 0.1, 2.2, 1.8);
    }
  }
  if (lod >= 3) return;
  // Bull wheel and rope exits.
  p.cylinder(COLOURS.dark, 0.5, rope, 0, gauge / 2 + 0.2, 0.35, 'y', perLod(lod, [28, 16, 10, 8]), 'metal');
  if (lod <= 1) for (const k of [-1, 1]) p.box(COLOURS.steel, 1.2, rope - 0.2, k * gauge / 2, 1.6, 0.2, 0.3, { finish: 'metal' });
}
