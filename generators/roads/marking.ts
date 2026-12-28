/**
 * Road markings in the Swiss manner: white lines, yellow pedestrian crossings, yellow cycle
 * symbols and bus lettering, coloured parking bays. Ported from GPT chapter 05B (`study.js`,
 * markings group) and the dash logic of chapter 05A (`main.js`, `line()`).
 *
 * A marking entry (kind `road-marking`) only holds paint parameters. Profiles, components and
 * junctions refer to marking IDs and call `paintMarking()` to lay them on their own geometry; the
 * generator below shows one marking on a 7 m showroom carriageway.
 *
 *   marking: line | double | crossing | transverse | triangles | symbol | bays
 *   placement: centre | edge | lane | across | side   (showroom position only)
 */
import type { Entry } from '../../core/catalogue.ts';
import type { Generator, Lod } from '../../core/generator.ts';
import { Kit, lineOf, Materials, num, PAINT, Path, sizeOf, STEP, type Sheet } from './common.ts';
import { showroom05b } from './showroom05b.ts';
import { GPT } from './study.ts';

/** Paint sits this far above the surface it is painted on. */
export const PAINT_LIFT = 0.02;

export interface PaintOptions {
  /** Lateral position on the path (positive left). For transverse marks: the centre of the mark. */
  offset: number;
  /** Range along the path. */
  s0: number;
  s1: number;
  /** Half the width that transverse marks span (a lane or the carriageway). */
  spanM?: number;
  /** Height of the surface below the paint. */
  y?: number;
  lod: Lod;
  /** Direction of travel for symbols and arrows: 1 along the path, −1 against it. */
  facing?: number;
}

/** A thin stroke between two local points (u along, v left of the frame at s). */
function stroke(sheet: Sheet, path: Path, s: number, o: number, u0: number, v0: number, u1: number, v1: number, w: number, y: number): void {
  const du = u1 - u0, dv = v1 - v0, l = Math.hypot(du, dv) || 1;
  const nu = (-dv / l) * (w / 2), nv = (du / l) * (w / 2);
  const p = (u: number, v: number) => path.at(s + u, o + v, y);
  sheet.quad(p(u0 - nu, v0 - nv), p(u1 - nu, v1 - nv), p(u1 + nu, v1 + nv), p(u0 + nu, v0 + nv));
}

/** A filled triangle in the local frame at s (u along, v left), facing up. */
function triangle(sheet: Sheet, path: Path, s: number, o: number, a: [number, number], b: [number, number], c: [number, number], y: number): void {
  const p = ([u, v]: [number, number]) => path.at(s + u, o + v, y);
  // Up-facing needs the corners counter-clockwise seen from above in (u, v) with v to the left.
  const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (cross > 0) sheet.tri(p(a), p(b), p(c));
  else sheet.tri(p(a), p(c), p(b));
}

/** Dashed or solid line along the path. */
function line(sheet: Sheet, path: Path, o: number, w: number, dash: number, gap: number, s0: number, s1: number, step: number, y: number): void {
  if (!dash) {
    sheet.band(path, o - w / 2, o + w / 2, y, s0, s1, step);
    return;
  }
  for (let s = s0; s < s1; s += dash + gap) sheet.band(path, o - w / 2, o + w / 2, y, s, Math.min(s1, s + dash), Math.min(step, dash));
}

/** Cycle symbol from GPT 05B (two wheels and a frame), about 1.3 m long. */
const CYCLE_FRAME: Array<[number, number, number, number]> = [
  [0, 0.65, -0.49, 0.26], [-0.4, 0.31, 0, 0.04], [0, 0.04, 0, 0.65], [0, 0.04, -0.44, -0.4],
  [-0.44, -0.4, 0, -0.65], [-0.44, -0.4, -0.44, 0.29], [-0.45, -0.42, -0.62, -0.54], [-0.49, 0.12, -0.49, 0.42],
];

/** Generic 3 × 5 dot letters, row by row; only the plain word BUS is used. */
const LETTERS: Record<string, string> = { B: '110101110101110', U: '101101101101111', S: '111100111001111' };

function symbol(sheet: Sheet, path: Path, s: number, o: number, entry: Entry, facing: number, lod: Lod, y: number): void {
  const kind = String(entry.symbol ?? 'arrow');
  const f = facing;
  if (kind === 'cycle') {
    // GPT draws x across (right positive) and y along (travel towards −y): u = −y, v = −x.
    const seg = (x: number, yy: number, X: number, Y: number) => stroke(sheet, path, s, o, -yy * f, -x * f, -Y * f, -X * f, 0.073, y);
    const n = lod === 0 ? 24 : 10;
    for (const cy of [-0.65, 0.65])
      for (let j = 0; j < n; j++) {
        const a = (j * Math.PI * 2) / n, b = a + (Math.PI * 2) / n;
        seg(0.34 * Math.cos(a), cy + 0.34 * Math.sin(a), 0.34 * Math.cos(b), cy + 0.34 * Math.sin(b));
      }
    for (const [x, yy, X, Y] of CYCLE_FRAME) seg(x, yy, X, Y);
  } else if (kind === 'bus') {
    const word = String(entry.text ?? 'BUS');
    const cell = num(entry.cellM, 0.151), row = num(entry.rowM, 0.32);
    [...word].forEach((ch, j) => {
      const pattern = LETTERS[ch];
      if (!pattern) return;
      for (let a = 0; a < 15; a++) {
        if (pattern[a] !== '1') continue;
        const across = -0.95 + j * 0.61 + (a % 3) * cell; // left to right for the reader
        const ahead = 0.64 - Math.floor(a / 3) * row; // the top row furthest ahead
        const u = ahead * f, v = -across * f;
        stroke(sheet, path, s, o, u - (row / 2) * f, v, u + (row / 2) * f, v, cell, y);
      }
    });
  } else {
    // Arrow: a shaft and two head strokes, pointing in the direction of travel.
    const l = num(entry.lengthM, 3), w = num(entry.widthM, 0.2);
    stroke(sheet, path, s, o, (-l / 2) * f, 0, (l / 2) * f, 0, w, y);
    for (const side of [-1, 1]) stroke(sheet, path, s, o, (l / 2 + 0.1) * f, 0, (l / 2 - 0.95) * f, side * 0.5, w, y);
  }
}

/** Lays one marking entry onto a path. */
export function paintMarking(kit: Kit, mats: Materials, entry: Entry, path: Path, opts: PaintOptions): void {
  const colour = String(entry.colour ?? PAINT.white);
  const sheet = kit.sheet(mats.plain(colour, 0.6));
  const y = (opts.y ?? 0) + PAINT_LIFT;
  const step = STEP[opts.lod]!;
  const w = num(entry.widthM, 0.12);
  const s0 = Math.max(0, opts.s0), s1 = Math.min(path.length, opts.s1);
  if (s1 <= s0) return;
  const mid = (s0 + s1) / 2;
  const span = opts.spanM ?? 3.5;
  const facing = opts.facing ?? 1;
  switch (String(entry.marking)) {
    case 'line':
      line(sheet, path, opts.offset, w, num(entry.dashM, 0), num(entry.gapM, 0), s0, s1, step, y);
      return;
    case 'double': {
      const sep = num(entry.separationM, 0.26) / 2;
      for (const k of [-1, 1]) line(sheet, path, opts.offset + k * sep, w, num(entry.dashM, 0), num(entry.gapM, 0), s0, s1, step, y);
      return;
    }
    case 'crossing': {
      // Yellow stripes parallel to the traffic, across the whole span.
      const stripe = num(entry.stripeM, 0.5), gap = num(entry.gapM, 0.5), depth = num(entry.lengthM, 4);
      const n = Math.max(1, Math.floor((2 * span + gap) / (stripe + gap)));
      const start = opts.offset - ((n - 1) * (stripe + gap)) / 2;
      for (let j = 0; j < n; j++) {
        const o = start + j * (stripe + gap);
        sheet.band(path, o - stripe / 2, o + stripe / 2, y, mid - depth / 2, mid + depth / 2, depth);
      }
      return;
    }
    case 'transverse':
      // A stop line: one solid bar across the span.
      sheet.band(path, opts.offset - span, opts.offset + span, y, mid - w / 2, mid + w / 2, w);
      return;
    case 'triangles': {
      // Give way: a row of triangles pointing at the approaching driver.
      const base = num(entry.baseM, 0.47), high = num(entry.heightM, 0.6), pitch = num(entry.pitchM, 0.57);
      const n = Math.max(1, Math.floor((2 * span) / pitch));
      for (let j = 0; j < n; j++) {
        const v = opts.offset - span + pitch / 2 + j * pitch;
        triangle(sheet, path, mid, 0, [0, v - base / 2], [0, v + base / 2], [-high * facing, v], y);
      }
      return;
    }
    case 'symbol': {
      const every = num(entry.everyM, 0);
      if (!every) symbol(sheet, path, mid, opts.offset, entry, facing, opts.lod, y);
      else for (let s = s0 + every / 2; s < s1 - 1; s += every) symbol(sheet, path, s, opts.offset, entry, facing, opts.lod, y);
      return;
    }
    case 'bays': {
      // Parking bays beside the lane: a separator every bay and an outer line, colours cycling.
      const bay = num(entry.bayM, 6), depth = num(entry.depthM, 2);
      const colours = (entry.colours as string[] | undefined) ?? [colour];
      const side = Math.sign(opts.offset) || 1;
      let j = 0;
      for (let s = s0; s + bay <= s1; s += bay, j++) {
        const c = kit.sheet(mats.plain(colours[j % colours.length]!, 0.6));
        c.band(path, opts.offset, opts.offset + side * depth, y, s, s + w, w);
        c.band(path, opts.offset + side * (depth - w / 2), opts.offset + side * (depth + w / 2), y, s, s + bay, Math.min(step, bay));
      }
      return;
    }
  }
}

/**
 * Showroom: GPT 05B study of a marking on a 7 m road (GPT asphalt #595e64) through the plot.
 * Give-way and stop lines get GPT's crossing road just beyond them; lane and side markings are
 * seen from the rider 2.1 m right of the centre line.
 */
export const roadMarking: Generator = {
  kind: 'road-marking',
  anchor: 'line',
  build(entry, ctx) {
    const mats = new Materials(ctx);
    const kit = new Kit();
    const preview = (entry.preview as Record<string, unknown> | undefined) ?? {};
    const half = num(preview.widthM, 7) / 2;
    const placement = String(entry.placement ?? 'centre');
    const lane = placement === 'lane' || placement === 'side';
    const room = ctx.anchor ? null : showroom05b(ctx, { frameM: num(preview.frameM, 8), riderM: num(preview.riderM, lane ? 2.1 : 0), clearZM: placement === 'across' ? 7 : undefined, name: entry.id });
    const path = room ? room.path : lineOf(ctx, entry).path;
    const L = path.length;
    const step = room ? L / 4 : STEP[ctx.lod]!;
    const asphalt = room ? mats.surface('surfaces/road/worn-asphalt', 'materials/road/asphalt', GPT.A, GPT.A) : mats.surface('surfaces/road/worn-asphalt', 'materials/road/asphalt', '#595e64');
    kit.sheet(asphalt).band(path, -half, half, 0, 0, L, step);
    const across = placement === 'across' && entry.marking !== 'crossing';
    if (room && across) {
      // GPT: a 7 m road crossing 4 m beyond the line.
      const c = path.at(L / 2 + 4);
      const cross = Path.straight(c[0], c[2], 0, 180);
      kit.sheet(asphalt).band(cross, -half, half, 0.007, 0, 180, 45);
    }
    if (ctx.lod <= 2) {
      const paint = (offset: number, s0 = 0, s1 = L, spanM = half, facing = 1) => paintMarking(kit, mats, entry, path, { offset, s0, s1, spanM, lod: ctx.lod, facing });
      if (placement === 'centre') paint(0);
      else if (placement === 'edge') for (const k of [-1, 1]) paint(k * (half - num(entry.insetM, 0.22)));
      else if (placement === 'lane') paint(-half / 2, 0, L, half / 2);
      else if (placement === 'across') paint(entry.marking === 'crossing' ? 0 : -half / 2, L / 2 - 4, L / 2 + 4, entry.marking === 'crossing' ? half : half / 2);
      else if (placement === 'side') {
        const bay = kit.sheet(asphalt);
        bay.band(path, -half, -half - num(entry.depthM, 2) - 0.3, 0.002, 0, L, step);
        paint(-half);
      }
    }
    if (room) return room.finish(kit.build(entry.id, false));
    const object = kit.build(entry.id, false);
    return { object, size: sizeOf(object) };
  },
};
