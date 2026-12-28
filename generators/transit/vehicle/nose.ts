/**
 * Driving ends, ported line by line from GPT chapter 09B `model.ts`: `cab()` for the ringed
 * fronts and `drivingEnd()` for the three swept elevation profiles (Giruno-like high-speed,
 * IC2000-like driving trailer, FINK-like regional rack unit).
 *
 * A ringed front is a stack of horizontal rings from the skirt (fraction 0) to the roof
 * (fraction 1); each ring is a superellipse reaching `reach × lengthM` ahead of the body on the
 * centre line. The exponent sets how square the plan view is. Paint follows GPT's rules (dark
 * skirt, windscreen and black mask, coupler recess, roof edge), then the type's own `cabBands`
 * (GPT's per-kind and per-entry rules, as data).
 *
 * A swept front has its own rows and reach per row, a per-row width, side corrections that let
 * the cheeks reach further back than the glass, and its paint layout in code (as in GPT).
 */
import type { Lod } from '../../../core/generator.ts';
import { COLOURS, Painter, perLod, type P3 } from '../common.ts';
import { colourOf, type Livery, type NoseSpec } from './spec.ts';

interface Shape {
  rows: number[];
  reach: number[];
  exponent: number;
  fast?: boolean;
  ice?: boolean;
  classic?: boolean;
  tram?: boolean;
  /** GPT drivingEnd() profile. */
  swept?: 'gir' | 'ic' | 'fink';
}

const ROWS = [0, 0.08, 0.16, 0.28, 0.36, 0.42, 0.53, 0.7, 0.82, 0.89, 0.95, 1];
const ROWS_FAST = [0, 0.08, 0.18, 0.29, 0.36, 0.42, 0.51, 0.59, 0.7, 0.82, 0.88, 0.94, 1];

export const NOSE_SHAPES: Record<string, Shape> = {
  blunt: { rows: ROWS, reach: [0.59, 0.807, 0.94, 1, 0.972, 0.941, 0.886, 0.761, 0.66, 0.58, 0.46, 0.16], exponent: 0.51 },
  rounded: { rows: ROWS, reach: [0.68, 0.89, 0.967, 1, 0.997, 0.99, 0.951, 0.867, 0.767, 0.676, 0.51, 0.13], exponent: 0.72 },
  tram: { rows: ROWS, reach: [0.77, 0.92, 0.971, 1, 0.998, 0.976, 0.945, 0.847, 0.779, 0.74, 0.62, 0.27], exponent: 0.51, tram: true },
  classic: { rows: ROWS, reach: [0.87, 0.99, 1, 1, 1, 1, 0.984, 0.96, 0.94, 0.9, 0.82, 0.22], exponent: 0.29, classic: true },
  loco: { rows: ROWS, reach: [0.69, 0.88, 0.95, 1, 0.985, 0.962, 0.918, 0.83, 0.76, 0.73, 0.63, 0.28], exponent: 0.51 },
  streamlined: { rows: ROWS_FAST, reach: [0.665, 0.861, 0.956, 1, 0.99, 0.958, 0.85, 0.76, 0.642, 0.55, 0.49, 0.36, 0.08], exponent: 0.92, fast: true },
  ice: { rows: ROWS_FAST, reach: [0.67, 0.86, 0.974, 1, 0.986, 0.953, 0.87, 0.751, 0.62, 0.48, 0.39, 0.28, 0.075], exponent: 0.92, fast: true, ice: true },
  'swept-high-speed': {
    rows: [0, 0.085, 0.162, 0.232, 0.318, 0.397, 0.466, 0.537, 0.649, 0.758, 0.818, 0.865, 0.917, 0.957, 1],
    reach: [0.677, 0.857, 0.972, 1, 0.987, 0.945, 0.856, 0.773, 0.656, 0.531, 0.458, 0.403, 0.314, 0.198, 0.022],
    exponent: 0.91,
    swept: 'gir',
  },
  'swept-driving-trailer': {
    rows: [0, 0.061, 0.112, 0.202, 0.281, 0.356, 0.428, 0.493, 0.596, 0.692, 0.758, 0.796, 0.872, 0.945, 1],
    reach: [0.674, 0.841, 0.978, 1, 0.992, 0.981, 0.963, 0.935, 0.856, 0.787, 0.739, 0.702, 0.64, 0.528, 0.17],
    exponent: 0.381,
    swept: 'ic',
  },
  'swept-regional': {
    rows: [0, 0.076, 0.149, 0.236, 0.312, 0.39, 0.452, 0.52, 0.653, 0.764, 0.814, 0.878, 0.925, 0.963, 1],
    reach: [0.681, 0.838, 0.949, 1, 1, 0.977, 0.956, 0.932, 0.865, 0.812, 0.785, 0.748, 0.649, 0.483, 0.148],
    exponent: 0.479,
    swept: 'fink',
  },
};

export interface NoseFrame {
  /** Where the nose meets the body, along x. */
  x: number;
  /** +1 for the front end, −1 for the rear end. */
  k: number;
  /** Half width of the body. */
  halfWidth: number;
  floor: number;
  height: number;
  /** The car is a locomotive (black band under the windscreen, centre post). */
  loco?: boolean;
  /** Street vehicle: low windscreen, no buffer beam, no mirrors. */
  tram?: boolean;
}

/** The colour of one patch of a ringed front, by height fraction f and side fraction q (GPT cab()). */
function patchColour(shape: Shape, f: number, q: number, livery: Livery, tram: boolean, loco: boolean): string {
  const fast = !!shape.fast, old = !!shape.classic;
  const mask = livery.cab;
  const screen = f >= (fast ? 0.51 : tram ? 0.28 : 0.42) && f < 0.82;
  let c = f < 0.08 ? COLOURS.dark : mask;
  if (f >= 0.95) c = old ? COLOURS.steel : livery.body;
  if (screen) c = q < 0.59 ? COLOURS.glass : q < 0.76 ? COLOURS.black : q < 0.94 && !fast ? COLOURS.glass : mask;
  if (f >= 0.82 && f < 0.89 && !fast && !old && q < 0.78) c = COLOURS.black;
  if (f >= 0.16 && f < 0.28 && q < 0.21 && !tram && !fast) c = COLOURS.ink;
  if (f >= 0.42 && f < 0.53 && loco) c = COLOURS.black;
  if (fast && f >= 0.51 && f < 0.82 && q > 0.76) c = shape.ice ? COLOURS.white : COLOURS.black;
  for (const b of livery.cabBands) {
    if (f >= b.from && f < b.to && q >= (b.sideFrom ?? 0) && q <= (b.sideTo ?? 1)) c = colourOf(b.colour, livery);
  }
  return c;
}

const fin = (c: string) => (c === COLOURS.glass ? 'glass' : 'paint');

export function drawNose(p: Painter, nose: NoseSpec, frame: NoseFrame, livery: Livery, lod: Lod): void {
  const shape = NOSE_SHAPES[nose.shape] ?? NOSE_SHAPES.blunt!;
  if (shape.swept) return drawSwept(p, shape, nose, frame, livery, lod);
  const near = lod === 0, mid = lod <= 1;
  const fast = !!shape.fast, old = !!shape.classic;
  const tram = !!(frame.tram || shape.tram), loco = !!frame.loco;
  const exp = nose.exponent ?? shape.exponent;
  const { x, k, halfWidth: W, floor: base, height: h } = frame;
  const H = h - base;
  const d = nose.lengthM;
  const ns = perLod(lod, [16, 9, 6, 2]);
  // Far level: three rings (skirt, screen bottom, roof) on the measured profile.
  const ring = lod >= 3 ? [0, fast ? 6 : 5, shape.rows.length - 1] : shape.rows.map((_, i) => i);
  const at = (i: number, j: number): P3 => {
    const y = shape.rows[i]!;
    const a = ((j / ns) * Math.PI) / 2;
    const z = W * (y === 1 ? 0.85 : y === 0 ? 0.9 : y > 0.94 ? 0.96 : 1);
    const vee = nose.veeM && i >= 3 && i <= 4 ? (nose.veeM * Math.abs(j)) / ns : 0;
    return [x + k * d * shape.reach[i]! * Math.pow(Math.max(0, Math.cos(a)), exp) * (Math.abs(j) === ns ? 0 : 1), base + y * H - vee, z * Math.sign(j) * Math.pow(Math.abs(Math.sin(a)), exp)];
  };
  for (let r = 0; r < ring.length - 1; r++) {
    const i = ring[r]!, i1 = ring[r + 1]!;
    const f = shape.rows[i]!;
    for (let j = -ns; j < ns; j++) {
      const side = Math.abs(j + 0.5) / ns;
      const colour = lod >= 3 ? livery.cab : patchColour(shape, f, side, livery, tram, loco);
      p.quad(colour, [at(i, j), at(i1, j), at(i1, j + 1), at(i, j + 1)], fin(colour));
      if (r === 0) p.quad(COLOURS.dark, [[x, base, 0], at(i, j), at(i, j + 1)]);
      if (r === ring.length - 2) p.quad(COLOURS.steel, [[x, h, 0], at(i1, j + 1), at(i1, j)]);
    }
  }
  if (!mid) return;

  // Head and tail lights: round lamps on classic fronts, a recessed strip along the cheek otherwise.
  const row = 3;
  for (const e of [-1, 1]) {
    if (old) {
      const a = at(row, Math.round(ns * 0.22) * e);
      a[0] += 0.036 * k;
      p.cylinder(COLOURS.ink, a[0], a[1], a[2], 0.139, 0.14, 'x', 12);
      p.cylinder(COLOURS.cream, a[0] + k * 0.076, a[1], a[2], 0.099, 0.027, 'x', 12);
      continue;
    }
    const m0 = Math.round(ns * (fast ? 0.15 : tram ? 0.22 : 0.24)), m1 = Math.round(ns * (fast ? 0.32 : tram ? 0.48 : 0.49));
    const point = (q: number, t: number, r: number): P3 => {
      const u = at(row - 1, q * e), v = at(row, q * e);
      return [u[0] * (1 - t) + v[0] * t + k * r, u[1] * (1 - t) + v[1] * t, u[2] + e * r * 0.67];
    };
    for (let z = m0; z < m1; z++) {
      for (const [lo, hi, r, cl] of [[0.22, 0.93, 0.019, COLOURS.black], [0.49, 0.68, 0.042, k > 0 ? '#fff9db' : '#ea6446']] as const) {
        p.quad(cl, [point(z, lo, r), point(z, hi, r), point(z + 1, hi, r), point(z + 1, lo, r)]);
      }
    }
  }
  if (!fast) {
    // Destination display with its LED line, centre post, mirrors, buffer beam and coupler.
    const d8 = at(8, 0);
    if (!old) {
      p.box(COLOURS.black, d8[0] - 0.062 * k, d8[1] + 0.093, 0, 0.142, 0.212, 1.06);
      if (near) for (let t = 0; t < 15; t++) p.box(COLOURS.ochre, d8[0] + 0.016 * k, d8[1] + 0.088, (t - 7) * 0.048, 0.022, 0.041 + (t % 3) * 0.015, 0.026);
    }
    if (old || loco || nose.centrePost) for (let q = 5; q < 8; q++) p.beam(COLOURS.ink, at(q, 0), at(q + 1, 0), 0.056);
    if (near && !old && !tram) {
      for (const t of [-1, 1]) {
        const a = at(6, ns * t);
        p.beam(COLOURS.black, a, [x + k * 0.196, a[1] + 0.116, (W + 0.201) * t], 0.036);
        p.box(COLOURS.black, x + k * 0.217, a[1] + 0.012, (W + 0.193) * t, 0.127, 0.241, 0.089);
      }
    }
    if (!tram) {
      p.box(COLOURS.ink, x + k * d * 0.864, base + 0.22, 0, d * 0.293, 0.157, 0.199);
      p.box(COLOURS.dark, x + k * d * 1.015, base + 0.22, 0, 0.115, 0.216, 0.412, { finish: 'metal' });
    }
  }
  if (near) {
    // Wipers.
    for (const e of [-1, 1]) {
      const s = at(fast ? 6 : 5, 0), b = at(fast ? 7 : 6, Math.round(ns * 0.26) * e);
      p.beam(COLOURS.ink, [s[0] + k * 0.024, s[1], e * 0.19], [b[0] + k * 0.044, b[1], b[2]], 0.026);
    }
  }
}

/** GPT drivingEnd(): separate outlines in elevation; the cheeks reach further back than the glass. */
function drawSwept(p: Painter, shape: Shape, nose: NoseSpec, frame: NoseFrame, livery: Livery, lod: Lod): void {
  const gir = shape.swept === 'gir', ic = shape.swept === 'ic';
  const near = lod === 0, mid = lod <= 1;
  const { x, k, halfWidth: W, floor: base, height: h } = frame;
  const d = nose.lengthM;
  const rows = shape.rows, reach = shape.reach;
  const face = livery.cab, white = COLOURS.white, black = COLOURS.black, skirt = COLOURS.skirt, roof = livery.roof, glass = COLOURS.glass, navy = livery.accent;
  const n = perLod(lod, [18, 10, 6, 2]);
  const exp = nose.exponent ?? shape.exponent;
  const match: Record<number, number> = gir ? { 2: 0.171, 6: 0.3856, 10: 0.7265, 12: 0.918, 13: 0.957 } : ic ? { 2: 0.039, 5: 0.374, 6: 0.482, 11: 0.809, 12: 0.873, 13: 0.957 } : { 2: 0.073, 5: 0.396, 12: 0.848, 13: 0.944 };
  const sweep = [1, 1, 1.17, 1.29, 1.37, 1.55, 1.74, 1.53, 1.3, 1.15, 1.08, 1, 0.89, 0.88, 1];
  const surface = (i: number, t: number): P3 => {
    let y = rows[i]!;
    if (Math.abs(t) > 0.67) {
      const to = match[i];
      if (to !== undefined) y += (to - y) * ((Math.abs(t) - 0.67) / 0.33);
      if (ic && i === 1) y = 0.028;
      if (gir && i === 5) y = 0.355;
      if (gir && i === 9) y = 0.692;
      if (ic && i === 7) y = 0.523;
    }
    const width = Math.abs(t) === 1 ? (i === 14 ? 0.87 : 1) : i === 14 ? 0.818 : i === 13 ? 0.934 : i === 12 ? 0.985 : i === 0 ? 0.847 : i === 1 ? 0.962 : 1;
    // Sweep the paint boundary back along the shoulder of the nose.
    const u = gir ? Math.pow(Math.abs(t), sweep[i]!) : Math.abs(t);
    return [x + k * d * reach[i]! * (u === 1 ? 0 : Math.cos((u * Math.PI) / 2) ** exp), base + y * (h - base), Math.sign(t) * W * width * Math.sin((u * Math.PI) / 2) ** exp];
  };
  const colourOfPatch = (i: number, q: number): string => {
    let col = face;
    if (gir) {
      if (i < 2) col = skirt;
      else if (i < 6) col = q < 0.62 ? face : white;
      else if (i < 10) col = black;
      else if (i === 10) col = q < 0.58 ? black : white;
      else if (i === 11) col = q < 0.56 ? face : white;
      else if (i === 12) col = face;
      else col = white;
      if (i >= 7 && i < 10 && q < 0.435) col = glass;
      if (i >= 7 && i < 10 && q > 0.64 && q < 0.93) col = glass;
      if (i === 2 && q < 0.112) col = '#a52528';
    } else if (ic) {
      if (i < 2) col = skirt;
      if (i >= 2 && i < 5 && q > 0.673) col = navy;
      if (i === 5 && q > 0.673) col = white;
      if (i >= 6 && i <= 10) col = black;
      if (i >= 7 && i <= 9 && (q < 0.54 || (q > 0.74 && q < 0.94))) col = glass;
      if (i === 11 && q > 0.68) col = white;
      if (i > 11) col = roof;
    } else {
      if (i < 2) col = skirt;
      if (i >= 2 && i <= 4 && q > 0.57) col = white;
      if (i >= 6 && i <= 10) col = q < 0.81 ? black : face;
      if (i >= 7 && i <= 9 && (q < 0.514 || (q > 0.724 && q < 0.934))) col = glass;
      if (i >= 12) col = roof;
    }
    if (!gir && i === 2 && q < 0.205) col = COLOURS.ink;
    return col;
  };
  // Far level: a few rows of the profile, in the front colour.
  const ring = lod >= 3 ? [0, 3, 7, 11, 14] : rows.map((_, i) => i);
  for (let z = -n; z < n; z++) {
    const a = z / n, b = (z + 1) / n, q = Math.abs((z + 0.5) / n);
    for (let r = 0; r < ring.length - 1; r++) {
      const i = ring[r]!, i1 = ring[r + 1]!;
      const col = lod >= 3 ? face : colourOfPatch(i, q);
      p.quad(col, [surface(i, a), surface(i1, a), surface(i1, b), surface(i, b)], fin(col));
    }
    p.quad(gir ? white : roof, [[x, h, 0], surface(14, b), surface(14, a)]);
    if (lod <= 2) p.quad(skirt, [[x, base, 0], surface(0, a), surface(0, b)]);
  }
  if (!mid) return;
  for (const e of [-1, 1]) {
    const start = Math.round((gir ? 0.177 : 0.23) * n), stop = Math.round((gir ? 0.376 : 0.445) * n);
    const hi = gir ? 5 : 4;
    const light = (t: number, f: number, r: number): P3 => {
      const l = surface(hi - 1, (t / n) * e), u = surface(hi, (t / n) * e);
      return [l[0] + (u[0] - l[0]) * f + k * r, l[1] + (u[1] - l[1]) * f, l[2] + (u[2] - l[2]) * f + e * r * 0.47];
    };
    for (let z = start; z < stop; z++) {
      const lo = (z - start) / (stop - start), up = (z + 1 - start) / (stop - start);
      const tilt = gir ? 0.38 : 0.06;
      for (const [f, g, r, c] of [[0.01, 0.86, 0.014, COLOURS.ink], [0.22, 0.49, 0.031, k > 0 ? '#fff4c6' : '#da352d']] as const) {
        p.quad(c, [light(z, f + lo * tilt, r), light(z, g + lo * tilt, r), light(z + 1, g + up * tilt, r), light(z + 1, f + up * tilt, r)]);
      }
    }
    if (near) {
      // Wiper, and on the non-high-speed fronts a mirror on an arm.
      const a = surface(7, e * 0.11), b = surface(8, e * 0.25);
      p.beam(COLOURS.ink, [a[0] + 0.04 * k, a[1], a[2]], [b[0] + 0.04 * k, b[1], b[2]], 0.027);
      if (!gir) {
        const m = surface(8, e);
        p.beam(COLOURS.ink, m, [x + k * 0.235, m[1] + 0.066, e * (W + 0.152)], 0.048);
        p.box(COLOURS.ink, x + k * 0.235, m[1] - 0.065, e * (W + 0.152), 0.119, 0.261, 0.082);
      }
    }
  }
  if (!gir) {
    if (ic) for (let i = 7; i < 10; i++) p.beam(COLOURS.ink, surface(i, 0), surface(i + 1, 0), 0.068);
    const a = surface(10, 0);
    p.box(black, a[0] - 0.019 * k, a[1] + 0.066, 0, 0.078, 0.162, 1.101);
    if (near) for (let j = -6; j <= 6; j++) p.box(COLOURS.ochre, a[0] + 0.029 * k, a[1] + 0.064, j * 0.064, 0.019, 0.042 + (j % 3) * 0.011, 0.038);
    p.box(COLOURS.ink, x + k * d * 0.946, 0.896, 0, 0.391, 0.232, 0.249);
    p.box(COLOURS.steel, x + k * (d + 0.096), 0.896, 0, 0.141, 0.217, 0.386, { finish: 'metal' });
  }
}
