/**
 * Car bodies: the shell between the noses, side windows and doors, livery bands, roof
 * equipment; plus locomotive sides, power modules, freight wagons and the stepped funicular car.
 *
 * Every function draws one car centred at x = 0 (the vehicle generator places the cars) in the
 * track frame: x along, y up from the top of rail, z across.
 * Ported from GPT chapter 09B `model.ts` (the car loop) and 09A (`freight()`, funicular bays).
 */
import type { Lod } from '../../../core/generator.ts';
import { COLOURS, Painter, perLod } from '../common.ts';
import { drawNose } from './nose.ts';
import { colourOf, liveryOf, noseOf, type Band, type CarLayout, type Livery, type VehicleSpec } from './spec.ts';

const SIDES = [-1, 1] as const;

/** A panel on the side k of the body, standing proud of the skin by `off`. */
function panel(p: Painter, W: number, k: number, x: number, y: number, w: number, h: number, colour: string, off = 0.014): void {
  p.box(colour, x, y, k * (W + off), w, h, 0.018, { finish: colour === COLOURS.glass ? 'glass' : 'paint' });
}

function bandsFor(livery: Livery, passenger: boolean): Band[] {
  return livery.bands.filter((b) => (b.on ?? 'passenger') === 'all' || (b.on ?? 'passenger') === (passenger ? 'passenger' : 'loco'));
}

function drawBands(p: Painter, W: number, k: number, u: number, l: number, bands: Band[], livery: Livery, lod: Lod): void {
  for (const b of bands) {
    const colour = colourOf(b.colour, livery);
    if (b.repeatM) {
      if (lod >= 2) continue;
      const w = b.widthM ?? b.repeatM / 2;
      for (let t = w; t < l - w / 2; t += b.repeatM) p.box(colour, u - l / 2 + t, b.y, k * (W + 0.02), w, b.heightM, 0.021, { rz: ((b.slantDeg ?? 0) * Math.PI) / 180 });
    } else {
      panel(p, W, k, u, b.y, l, b.heightM, colour);
    }
  }
}

/** Door positions along one car. */
function doorSlots(spec: VehicleSpec, c: CarLayout, u: number, l: number): number[] {
  const car = c.car;
  const fast = spec.nose.shape === 'streamlined' || spec.nose.shape === 'ice' || spec.nose.shape === 'swept-high-speed';
  const two = spec.doors.perSide === 2 || (spec.doors.perSide === 'auto' && l > 11 && !fast && !car.panorama && spec.doors.single !== 'quarter');
  if (spec.doors.single === 'quarter' && !c.first && !c.last) return [];
  if (two) return [u - (l / 2 - spec.doors.insetM), u + (l / 2 - spec.doors.insetM)];
  if (spec.doors.single === 'centre') return [u];
  const towardsRear = c.first ? -1 : 1;
  if (spec.doors.single === 'quarter') return [u + towardsRear * l * 0.183];
  return [u + towardsRear * (l / 2 - 1.082)];
}

function drawWindowsAndDoors(p: Painter, spec: VehicleSpec, c: CarLayout, livery: Livery, k: number, u: number, l: number, lod: Lod): void {
  const W = spec.width / 2;
  const car = c.car;
  const win = spec.windows;
  const wh = car.panorama ? Math.max(win.height, 1.702) : win.height;
  const wy = win.y;
  const window = (x: number, y: number, w: number, h: number) => {
    // Layers stand ≥ 8 mm apart (glass 1 cm proud of its frame) so no faces share a plane.
    panel(p, W, k, x, y, w, h, COLOURS.black, 0.052);
    if (lod <= 1) panel(p, W, k, x, y, w - 0.098, h - 0.109, COLOURS.glass, 0.08);
    if (lod === 0 && win.classic) panel(p, W, k, x, y + h * 0.26, w - 0.076, 0.037, COLOURS.ink, 0.105);
  };
  if (win.band) panel(p, W, k, u, wy, l, wh + 0.126, car.deck ? livery.accent : COLOURS.black, 0.04);
  if (car.deck) panel(p, W, k, u, 3.424, l, 1.077, livery.accent, 0.018);
  if (lod >= 3) return;

  const slots = doorSlots(spec, c, u, l);
  const dw = spec.doors.width;
  let start = u - l / 2 + 0.091;
  const ends = [...slots, u + l / 2 + dw / 2 + 0.044];
  ends.forEach((a, t) => {
    const span = a - dw / 2 - 0.115 - start;
    if (span > 0.49) {
      const count = Math.max(1, Math.round(span / win.pitch));
      for (let q = 0; q < count; q++) {
        const cx = start + ((q + 0.5) * span) / count;
        const w = span / count - (win.band ? 0.086 : 0.173);
        window(cx, wy, w, wh);
        if (car.deck) window(cx, 3.424, w, 0.849);
        if (car.panorama && lod <= 1) window(cx, Math.min(spec.height, car.heightM ?? spec.height) - 0.56, w, 0.269);
      }
    }
    start = a + dw / 2 + 0.112;
    if (t === slots.length) return;
    // A door: frame, leaf, two windows, and near detail.
    const bottom = spec.doors.bottom, top = car.deck ? 2.667 : spec.doors.top;
    panel(p, W, k, a, (top + bottom) / 2, dw + 0.087, top - bottom + 0.086, COLOURS.black, 0.066);
    panel(p, W, k, a, (top + bottom) / 2, dw, top - bottom, livery.doors, 0.095);
    for (const e of SIDES) {
      panel(p, W, k, a + e * dw * 0.245, car.deck ? 1.957 : wy, dw * 0.358, 0.956, COLOURS.black, 0.122);
      if (lod <= 1) panel(p, W, k, a + e * dw * 0.245, car.deck ? 1.957 : wy, dw * 0.282, 0.851, COLOURS.glass, 0.15);
    }
    if (lod === 0) {
      panel(p, W, k, a, (top + bottom) / 2, 0.023, top - bottom, COLOURS.ink, 0.122);
      panel(p, W, k, a, bottom - 0.048, dw, 0.045, COLOURS.ochre, 0.122);
      p.cylinder('#7da258', a + 0.113, bottom + 0.732, k * (W + 0.13), 0.057, 0.034, 'z', 9);
    }
  });
}

function drawLocoSide(p: Painter, spec: VehicleSpec, livery: Livery, k: number, u: number, l: number, lod: Lod, motor: boolean): void {
  const W = spec.width / 2;
  if (!motor) {
    for (const s of SIDES) panel(p, W, k, u + s * (l / 2 - 0.663), 2.77, 1.09, 1.063, COLOURS.glass, 0.026);
    const band = livery.bands.find((b) => b.on === 'loco');
    panel(p, W, k, u, band?.y ?? 1.79, l, band?.heightM ?? 0.193, colourOf(band?.colour ?? 'silver', livery));
    const w = l - 3.6;
    for (let n = -1; n <= 1; n++) {
      panel(p, W, k, u + n * w * 0.308, 2.747, w * 0.254, 0.737, COLOURS.ink, 0.034);
      if (lod <= 1) for (let t = 0; t < 8; t++) panel(p, W, k, u + n * w * 0.308, 2.444 + t * 0.085, w * 0.236, 0.039, COLOURS.steel, 0.053);
    }
    return;
  }
  // Power module between two passenger cars: grille panel and vertical ribs.
  const w = l - 0.3;
  panel(p, W, k, u, 2.54, w, 1.227, COLOURS.steel);
  if (lod <= 1) for (let t = 0; t < 13; t++) panel(p, W, k, u, 1.975 + t * 0.092, w, 0.046, livery.body, 0.033);
  if (lod === 0) for (let t = 0.08; t < w; t += 0.91) panel(p, W, k, u - w / 2 + t, 2.54, 0.062, 1.249, livery.body, 0.047);
}

function drawRoof(p: Painter, spec: VehicleSpec, c: CarLayout, livery: Livery, u: number, l: number, h: number, lod: Lod): void {
  const car = c.car;
  if (lod >= 2) return;
  if (car.roofEquipment !== false && !car.deck) {
    const w = Math.min(l * 0.52, 4.266);
    p.box(COLOURS.steel, u, h + 0.093, 0, w, 0.203, 1.61, { finish: 'metal' });
    p.box(COLOURS.dark, u, h + 0.209, 0, w * 0.947, 0.065, 1.508);
    if (lod === 0) for (let t = -w * 0.42; t < w * 0.45; t += 0.177) p.box(COLOURS.steel, u + t, h + 0.249, 0, 0.073, 0.039, 1.428, { finish: 'metal' });
    if (lod === 0 && l > 6) {
      // Roof insulators and the roof cable.
      for (const k of SIDES) {
        for (let j = 0; j < 3; j++) {
          const px = u + l * 0.37 + j * 0.231;
          p.cylinder(COLOURS.ink, px, h + 0.124, k * 0.539, 0.074, 0.248, 'y', 8);
          for (let n = 0; n < 3; n++) p.cylinder(COLOURS.dark, px, h + 0.086 + n * 0.048, k * 0.539, 0.097, 0.019, 'y', 8);
        }
        p.box(livery.roofCable, u, h + 0.244, k * 0.539, l * 0.87, 0.036, 0.04);
      }
    }
  }
  if ((spec.tram || spec.nose.shape === 'tram') && !spec.windows.classic && lod === 0) {
    // Roof fairings and the skirt seams of a low-floor tram.
    const W = spec.width / 2;
    for (const k of SIDES) {
      p.box(livery.body, u, h + 0.142, k * (W - 0.073), l, 0.309, 0.099);
      p.box(COLOURS.steel, u, h + 0.305, k * (W - 0.073), l - 0.02, 0.041, 0.12, { finish: 'metal' });
      for (let q = 0; q < 3; q++) p.box(COLOURS.dark, u + (q - 1) * l * 0.3, 0.529, k * (W + 0.017), l * 0.288, 0.018, 0.016);
    }
  }
}

/** One passenger car, locomotive or power module. */
export function drawCar(p: Painter, spec: VehicleSpec, c: CarLayout, lod: Lod): void {
  const car = c.car;
  const livery = liveryOf(spec, car);
  const W = spec.width / 2;
  const len = car.lengthM;
  const h = car.heightM ?? spec.height;
  const base = spec.floor;
  const loco = car.type === 'loco', motor = car.type === 'motor-module';
  const bodyColour = loco ? livery.cab : livery.body;
  const u = (c.rear - c.front) / 2;
  const l = len - c.front - c.rear;

  // Underframe.
  p.box(COLOURS.black, 0, 0.686, 0, Math.max(1, len - 1.39 - (c.front + c.rear) * 0.5), 0.32, W * 1.52);

  // Shell with a chamfered shoulder, roof tray and skirt.
  p.box(bodyColour, u, (base + h) / 2 - 0.086, 0, l, h - base - 0.172, W * 2);
  p.box(colourOf(livery.roofTray, livery, bodyColour), u, h - 0.108, 0, l, 0.215, W * 1.747);
  if (lod <= 2) {
    p.box(livery.skirt, u, base + 0.074, 0, l - 0.02, 0.151, W * 2 + 0.018);
    const shoulder = car.panorama ? COLOURS.glass : colourOf(livery.shoulder, livery, bodyColour);
    for (const k of SIDES) {
      p.quad(shoulder, [[u - l / 2, h - 0.172, k * W], [u + l / 2, h - 0.172, k * W], [u + l / 2, h, k * W * 0.87], [u - l / 2, h, k * W * 0.87]], car.panorama ? 'glass' : 'paint');
    }
  }

  // Noses.
  const nose = noseOf(spec, car);
  const noseLivery = { ...livery, body: bodyColour };
  const ends = { halfWidth: W, floor: base, height: h, loco, tram: spec.tram };
  if (c.front) drawNose(p, nose, { ...ends, x: len / 2 - c.front, k: 1 }, noseLivery, lod);
  if (c.rear) drawNose(p, nose, { ...ends, x: -len / 2 + c.rear, k: -1 }, noseLivery, lod);

  // Sides.
  for (const k of SIDES) {
    if (loco || motor) {
      if (lod <= 2) drawLocoSide(p, spec, livery, k, u, l, lod, motor);
      continue;
    }
    if (lod <= 2) drawBands(p, W, k, u, l, bandsFor(livery, true), livery, lod);
    drawWindowsAndDoors(p, spec, c, livery, k, u, l, lod);
  }
  drawRoof(p, spec, c, livery, u, l, h, lod);
}

/** Freight wagons: a sliding-wall box wagon, a tank wagon, an open mineral wagon. */
export function drawWagon(p: Painter, spec: VehicleSpec, c: CarLayout, lod: Lod): void {
  const W = spec.width / 2;
  const len = c.car.lengthM;
  const livery = liveryOf(spec, c.car);
  p.box(COLOURS.ink, 0, 1.063, 0, len - 0.25, 0.33, W * 2);
  const seg = perLod(lod, [28, 14, 8, 6]);
  if (c.car.type === 'wagon-box') {
    p.box(livery.body, 0, 2.506, 0, len - 0.636, 2.592, W * 1.879);
    if (lod >= 3) return;
    for (const k of SIDES) {
      if (lod <= 1) for (let n = 0; n < 36; n++) p.box(livery.body, (n - 17.5) * ((len - 1.2) / 36), 2.509, k * W * 0.951, 0.098, 2.439, 0.066);
      for (const t of SIDES) p.box(COLOURS.steel, t * (len / 2 - 0.38), 2.502, k * W * 0.951, 0.129, 2.58, 0.111, { finish: 'metal' });
    }
  } else if (c.car.type === 'wagon-tank') {
    p.cylinder('#e1dfcf', 0, 2.54, 0, 1.256, len - 1.623, 'x', seg);
    if (lod >= 3) return;
    for (const k of SIDES) {
      p.cylinder(COLOURS.dark, k * (len / 2 - 3.26), 2.54, 0, 1.289, 0.138, 'x', Math.min(seg, 20));
      p.box(COLOURS.steel, k * (len / 2 - 3.31), 1.388, 0, 0.466, 0.35, 2.56, { finish: 'metal' });
    }
    p.box(COLOURS.steel, 0, 3.835, 0, 4.39, 0.084, 1.08, { finish: 'metal' });
    p.cylinder(livery.accent, 0, 3.944, 0, 0.52, 0.21, 'y', Math.min(seg, 16));
    if (lod === 0) for (let i = 0; i < 9; i++) p.box(COLOURS.dark, 0, 1.196 + i * 0.307, 1.297, 0.587, 0.045, 0.05);
  } else {
    p.box('#99563d', 0, 2.173, 0, len - 0.486, 1.863, W * 1.945);
    if (lod >= 3) return;
    p.box('#716e67', 0, 3.154, 0, len - 0.851, 0.154, W * 1.778, { finish: 'ballast' });
    if (lod <= 1) for (let j = -5; j <= 5; j++) for (const k of SIDES) p.box('#703d2e', j * ((len - 1) / 11), 2.137, k * W, 0.087, 1.964, 0.093);
  }
}

/**
 * A funicular car: compartments stepped so their floors stay level on the design gradient,
 * on a chassis that follows the track. Built in the track frame (pitched with the track).
 */
export function drawFunicular(p: Painter, spec: VehicleSpec, c: CarLayout, lod: Lod): void {
  const W = spec.width / 2;
  const len = c.car.lengthM;
  const livery = liveryOf(spec, c.car);
  const angle = Math.atan(spec.gradePct / 100);
  const bays = 5, pitch = len / bays;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  p.box(COLOURS.ink, 0, 0.763, 0, len - 0.767, 0.284, 2 * W - 0.264);
  // A box in the level frame of a compartment, at (dx, dy) from the compartment centre.
  const cabin = (u: number, dx: number, dy: number, z: number, l: number, h: number, d: number, colour: string) =>
    p.box(colour, u + dx * cos + dy * sin, 2.082 + dy * cos - dx * sin, z, l, h, d, { rz: -angle, finish: colour === COLOURS.glass ? 'glass' : 'paint' });
  for (let i = 0; i < bays; i++) {
    const u = (i - (bays - 1) / 2) * pitch;
    const w = pitch * cos;
    cabin(u, 0, 0, 0, w, 2.447, W * 2, livery.body);
    if (lod >= 3) continue;
    cabin(u, 0, 1.308, 0, w + 0.117, 0.205, W * 2 + 0.173, livery.accent);
    for (const k of SIDES) {
      cabin(u, 0, 0.283, k * W, w * 0.88, 1.39, 0.084, COLOURS.ink);
      if (lod <= 1) cabin(u, 0, 0.283, k * (W + 0.053), w * 0.81, 1.239, 0.033, COLOURS.glass);
      if (lod === 0) cabin(u, 0, 0.283, k * (W + 0.072), 0.069, 1.329, 0.044, livery.accent);
      cabin(u, 0, -0.531, k * (W + 0.021), w, 0.077, 0.052, livery.accent);
      const end = (k === 1 && i === bays - 1) || (k === -1 && i === 0);
      if (end && lod <= 1) {
        cabin(u, (k * w) / 2, 0.283, 0, 0.084, 1.39, W * 1.87, COLOURS.ink);
        for (const t of SIDES) {
          cabin(u, k * (w / 2 + 0.051), 0.283, t * W * 0.454, 0.031, 1.261, W * 0.856, COLOURS.glass);
          cabin(u, k * (w / 2 + 0.045), -0.783, t * W * 0.718, 0.118, 0.173, 0.264, COLOURS.cream);
        }
      }
    }
  }
}
