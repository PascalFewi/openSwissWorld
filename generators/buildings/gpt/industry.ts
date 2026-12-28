/**
 * Our redesigns of some industry forms, on top of GPT's model (gpt/model.ts): the same drawing
 * helpers and colours as GPT's industry branch, passed in as `IndustryTools`. Coordinates are
 * GPT's: front at +z, origin on the ground at the centre of the preview envelope.
 *
 * `industryRedesign` returns true when it drew the type (GPT's own industry model is then skipped).
 */
import * as T from 'three';
import type { GptProp } from './model.ts';

type Box = (x: number, y: number, z: number, a: number, b: number, c: number, t: string, l?: number, rz?: number, rx?: number) => void;

export interface IndustryTools {
  /** Box centred at (x, y, z), size a × b × c, tint, texture layer, rotation about z then x. */
  box: Box;
  /** Plane facing +z centred at (x, y, z), size a × b. */
  face: (x: number, y: number, z: number, a: number, b: number, t: string, l: number) => void;
  /** Square beam from (x, y) to (X, Y) at depth z, thickness b. */
  beam: (x: number, y: number, X: number, Y: number, z: number, b: number, t: string, l?: number) => void;
  /** Flat polygon (3 or 4 points). */
  poly: (points: Array<[number, number, number]>, t: string, l: number) => void;
  /** Any geometry, scaled by (a, b, c), rotated (rx, ry, rz), tinted (vertex colours multiply). */
  put: (g: T.BufferGeometry, x: number, y: number, z: number, a: number, b: number, c: number, tint: string, l?: number, rx?: number, ry?: number, rz?: number) => void;
  /** Cylinder (bottom radius r, top radius t, height h) centred at (x, y, z). */
  round: (x: number, y: number, z: number, r: number, t: number, h: number, c: string, id?: number, n?: number, rx?: number) => void;
  /** Sets the frame to a translation and quarter turns i. */
  at: (x: number, y: number, z: number, i?: number) => void;
  /** Frame on side i of a box centred at (x, y, z) of size a × b (side 0 = front, +z). */
  around: (x: number, y: number, z: number, a: number, b: number, i: number) => void;
  gate: (x: number, y: number, a: number, b: number, c: string, lites?: boolean) => void;
  pane: (x: number, y: number, a: number, b: number, style?: string, c?: string) => void;
  cap: (x: number, y: number, z: number, a: number, b: number, c?: string) => void;
  gable: (x: number, y: number, z: number, a: number, b: number, r: number, e: number, along: boolean, c?: string, id?: number) => void;
  hipCap: (x: number, y: number, z: number, a: number, b: number, r: number, c?: string, id?: number) => void;
  arch: (x: number, y: number, a: number, b: number, c: string, fill: string, door?: boolean) => void;
  canopy: (x: number, y: number, z: number, a: number, depth: number, count: number, c?: string) => void;
  balcony: (x: number, y: number, len: number, depth: number, solid?: boolean) => void;
  slats: (x: number, y: number, a: number, h: number, c: string, p?: number) => void;
  timberRoof: () => void;
  vent: (x: number, y: number, z: number, a: number) => void;
  clock: (y: number, r: number, x?: number) => void;
  cross: (x: number, y: number, z: number, r: number) => void;
  pots: (x: number, y: number, z: number, len: number) => void;
  rail: (x: number, y: number, z: number, len: number, iron?: boolean) => void;
  /** GPT's geometry random stream (deterministic per type and variation). */
  rand: () => number;
  getFrame: () => T.Matrix4;
  setFrame: (m: T.Matrix4) => void;
  near: boolean;
  mid: boolean;
  lod: number;
  /** Catalogue assets placed with the model (vehicles, cabins). */
  props: GptProp[];
  c: Record<'wall' | 'shade' | 'wood' | 'stone' | 'roof' | 'white' | 'dark' | 'metal' | 'brick' | 'zinc' | 'slate' | 'ochre' | 'mortar' | 'turf' | 'iron' | 'light' | 'green' | 'ash' | 'glass' | 'brass' | 'redPump', string>;
  w: number;
  d: number;
  W: number;
  D: number;
  H: number;
  R: number;
  E: number;
  N: number;
  F: number;
  form: number;
  variant: number;
  roofId: number;
  has: (k: string) => boolean;
  geo: { unit: T.BufferGeometry; plane: T.BufferGeometry; post: T.BufferGeometry; bloom: T.BufferGeometry[] };
}


type P3 = [number, number, number];

const scratch = new T.Color();
/** Darker (f < 1) or lighter (f > 1) version of a colour. */
function tone(hex: string, f: number): string {
  scratch.set(hex).multiplyScalar(f);
  return '#' + scratch.getHexString();
}

const CARS = ['assets/vehicles/car-sedan', 'assets/vehicles/car-hatchback', 'assets/vehicles/car-estate', 'assets/vehicles/car-small', 'assets/vehicles/car-suv'];

/** Drawing helpers shared by the redesigns (all in the current frame). */
function kitOf(t: IndustryTools) {
  const { box, face, poly, put, near, mid } = t;
  const reset = () => void t.getFrame().identity();
  /** Cylinder (bottom radius r, top radius top) centred at (x, y, z), texture in metres. */
  function cyl(x: number, y: number, z: number, r: number, top: number, h: number, c: string, l = -1, n = 12, rx = 0, rz = 0, open = false) {
    const g = new T.CylinderGeometry(top, r, h, n, 1, open);
    const uv = g.getAttribute('uv') as T.BufferAttribute, round = Math.PI * (r + top);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * round, uv.getY(i) * h);
    put(g, x, y, z, 1, 1, 1, c, l, rx, 0, rz);
    g.dispose();
  }
  /** Box from one point to another (w across, h up), any direction. */
  function bar(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, w: number, h: number, c: string, l = -1) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    put(t.geo.unit, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, len, h, w, c, l, 0, Math.atan2(-dz, dx), Math.atan2(dy, Math.hypot(dx, dz)));
  }
  /** Smooth blob (shrub, tree crown) or faceted rock. */
  function blob(x: number, y: number, z: number, a: number, b: number, c: number, tint: string, detail = 1, ry = 0) {
    const g = new T.IcosahedronGeometry(1, detail);
    put(g, x, y, z, a, b, c, tint, -1, 0, ry, 0);
    g.dispose();
  }
  function rock(x: number, y: number, z: number, a: number, b: number, c: number, tint: string, ry = 0) {
    const g = new T.DodecahedronGeometry(1, 0);
    const uv = g.getAttribute('uv') as T.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * a * 3, uv.getY(i) * b * 2);
    put(g, x, y, z, a, b, c, tint, 10, 0, ry, 0);
    g.dispose();
  }
  /** Triangle soup (texture coordinates from x and z unless given). */
  function soup(pos: number[], tint: string, l: number, uv?: number[], normal?: number[]) {
    if (!pos.length) return;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    if (!uv) {
      uv = [];
      for (let i = 0; i < pos.length; i += 3) uv.push(pos[i]!, pos[i + 2]!);
    }
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    if (normal) g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
    else g.computeVertexNormals();
    put(g, 0, 0, 0, 1, 1, 1, tint, l);
    g.dispose();
  }
  /** Pitched roof over an a × b box whose eaves are at y: ridge along x (ridgeX) or z. */
  function roof(x: number, y: number, z: number, a: number, b: number, r: number, e: number, ridgeX: boolean, rc: string, rl: number, wc: string, wl: number, trim: string, ends = true) {
    t.at(x, y, z, ridgeX ? 1 : 0);
    const A = (ridgeX ? b : a) / 2, C = (ridgeX ? a : b) / 2, s = Math.atan(r / A), f = r * e / A, L = Math.hypot(A + e, r + f);
    for (const k of [-1, 1]) {
      box(k * (A + e) / 2, (r - f) / 2 + .1, 0, L, .16, 2 * (C + e), rc, rl, -k * s);
      if (ends) poly([[-A, 0, C * k], [A, 0, C * k], [0, r, C * k]], wc, wl);
      box(k * (A + e), -f + .02, 0, .12, .2, 2 * (C + e), trim, 1);
      if (mid) for (const q of [-1, 1]) t.beam(q * (A + e), -f + .08, 0, r + .08, k * (C + e), .14, trim, 1);
    }
    box(0, r + .17, 0, .3, .14, 2 * (C + e) + .04, tone(rc, .85), rl);
    reset();
  }
  /** Segmental (or round, rise = a / 2) opening on the wall plane z = 0 of the current frame. */
  function arched(x: number, y0: number, a: number, b: number, rise: number, fill: string, fl: number, ring: string, bars?: string, sill = '#bdb19a') {
    const hs = b - rise, R = (a * a / 4 + rise * rise) / (2 * rise), cy = y0 + b - R, th = Math.asin(Math.min(1, a / 2 / R));
    const n = near ? 9 : mid ? 5 : 3, z = .03;
    face(x, y0 + hs / 2, z, a, hs, fill, fl);
    const fan = fl >= 11 && fl <= 14 ? -1 : fl;
    for (let j = 0; j < n; j++) {
      const q = -th + 2 * th * j / n, p = -th + 2 * th * (j + 1) / n;
      poly([[x, y0 + hs, z], [x + R * Math.sin(q), cy + R * Math.cos(q), z], [x + R * Math.sin(p), cy + R * Math.cos(p), z]], fill, fan);
    }
    if (!mid) return;
    const Ro = R + .15, m = near ? Math.max(5, Math.round(2 * th * Ro / .3)) : 4;
    for (let j = 0; j < m; j++) {
      const q = -th + 2 * th * j / m, p = -th + 2 * th * (j + 1) / m;
      t.beam(x + Ro * Math.sin(q), cy + Ro * Math.cos(q), x + Ro * Math.sin(p), cy + Ro * Math.cos(p), .06, .3, ring, 19);
    }
    for (const k of [-1, 1]) box(x + k * (a / 2 + .11), y0 + hs / 2, .06, .22, hs, .14, ring, 19);
    if (sill) box(x, y0 - .07, .1, a + .34, .14, .26, sill, 2);
    if (!near || !bars) return;
    const nv = Math.max(2, Math.round(a / .42));
    for (let j = 1; j < nv; j++) {
      const u = x - a / 2 + j * a / nv, top = cy + Math.sqrt(Math.max(0, R * R - (u - x) ** 2));
      box(u, (y0 + top) / 2, .05, .035, top - y0, .03, bars);
    }
    for (let yy = y0 + .45; yy < y0 + hs; yy += .45) box(x, yy, .05, a, .035, .03, bars);
    box(x, y0 + hs, .055, a, .06, .04, bars);
  }
  /** Ribbon window on the wall plane z = 0: glass, frame, mullions, sill. */
  function ribbon(x: number, y: number, len: number, h: number, n: number, frame: string, glass = '#6c8995', sill = '#c9c4b8') {
    face(x, y, .03, len, h, glass, 17);
    if (!mid) return;
    box(x, y + h / 2 + .05, .06, len + .1, .1, .12, frame);
    box(x, y - h / 2 - .06, .1, len + .2, .12, .22, sill, 0);
    for (let j = 0; j <= n; j++) box(x - len / 2 + j * len / n, y, .06, j % n ? .07 : .1, h, .1, frame);
    if (near) box(x, y + h * .22, .05, len, .05, .06, frame);
  }
  /** Simple railing along x on the current frame, top at y + h. */
  function railing(x: number, y: number, z: number, len: number, h: number, c: string, step = 1.5, rails = 2) {
    if (!mid) return;
    box(x, y + h, z, len, .06, .06, c);
    if (near) for (let j = 1; j < rails; j++) box(x, y + h * j / rails, z, len, .04, .04, c);
    const n = Math.max(1, Math.round(len / (near ? step : step * 2)));
    for (let j = 0; j <= n; j++) box(x - len / 2 + j * len / n, y + h / 2, z, .05, h, .05, c);
  }
  /** Edge band round a flat roof (a × b at centre x, z), from y to y + h, its top open. */
  function fascia(x: number, y: number, z: number, a: number, b: number, h: number, c: string, l = 5, w = .14) {
    for (const s of [-1, 1]) {
      box(x, y + h / 2, z + s * (b / 2 - w / 2), a, h, w, c, l);
      box(x + s * (a / 2 - w / 2), y + h / 2, z, w, h, b - 2 * w, c, l);
    }
  }
  return { reset, cyl, bar, blob, rock, soup, roof, arched, ribbon, railing, fascia };
}
type Kit = ReturnType<typeof kitOf>;

/**
 * Old Swiss brick works (Ziegelei): a long, low ring-kiln hall with its tall round chimney rising
 * through the ridge, a two-storey press house with segmental iron windows and a hoist beam in the
 * gable, an open drying shed with slatted timber sides and racks of green bricks, a loading ramp
 * with brick stacks, and a field railway with tipper wagons.
 */
function brickWorks(t: IndustryTools, k: Kit) {
  const { box, face, near, mid, variant } = t;
  const brick = t.c.wall, deep = tone(brick, .78), pale = tone(brick, 1.1);
  const tile = ['#7c5548', '#86594a', '#735046', '#8e6050'][variant % 4]!;
  const sand = '#c2b69c', iron = '#33393b', glass = '#55707b', wood = t.c.wood, soot = '#2b2521', raw = '#b49a7e';
  // Yard: gravel with a beaten earth track.
  box(-1, .03, -1.5, 34, .06, 21, '#a29a89', 7);

  // ——— Ring-kiln hall (18 × 8, eaves 4 m) with the chimney through the ridge.
  const kz = -4, ka = 18, kb = 8, kh = 4;
  box(0, .3, kz, ka + .16, .6, kb + .16, sand, 2);
  box(0, kh / 2, kz, ka, kh, kb, brick, 19);
  box(0, kh - .16, kz, ka + .26, .32, kb + .26, deep, 19);
  for (const i of [0, 2]) {
    t.around(0, 0, kz, ka, kb, i);
    const n = 6;
    for (let j = 0; j <= n; j++) box(ka * (j / n - .5), kh / 2, .1, .5, kh - .1, .2, deep, 19);
    for (let j = 0; j < n; j++) {
      const x = ka * ((j + .5) / n - .5);
      if (j % 2 === (i ? 0 : 1)) k.arched(x, 1.1, 1.25, 2.05, .62, soot, -1, deep);
      else k.arched(x, 1.75, 1.5, 1.75, .32, glass, 17, deep, iron);
    }
  }
  for (const i of [1, 3]) {
    t.around(0, 0, kz, ka, kb, i);
    for (const x of [-2, 2]) k.arched(x, 1.5, 1.3, 1.9, .3, glass, 17, deep, iron);
    k.cyl(0, kh + 1.25, .02, .62, .62, .1, deep, 19, 16, Math.PI / 2);
    k.cyl(0, kh + 1.25, .08, .44, .44, .06, glass, 17, 16, Math.PI / 2);
    if (near) for (const r of [0, 1]) box(0, kh + 1.25, .12, r ? .05 : .88, r ? .88 : .05, .03, iron);
  }
  t.getFrame().identity();
  k.roof(0, kh, kz, ka, kb, 3.1, .6, true, tile, 3, brick, 19, wood);
  // Two louvred ridge lanterns venting the kiln.
  for (const s of [-1, 1]) {
    const x = s * 4.6, y = kh + 3.1;
    box(x, y + .35, kz, 4.2, .9, 1.3, tone(wood, .8), 1);
    if (mid) for (let j = 0; j < (near ? 5 : 2); j++) for (const q of [-1, 1]) box(x, y + .1 + j * (near ? .16 : .36), kz + q * .67, 4.1, .05, .1, tone(wood, .6), 1, 0, q * .5);
    k.roof(x, y + .8, kz, 4.2, 1.3, .45, .25, true, tile, 3, tone(wood, .8), 1, wood);
  }
  // Chimney: square base through the roof, a corbelled collar, a tapering round shaft, iron rings.
  const ch = 27;
  box(0, 4, kz, 2.3, 8, 2.3, brick, 19);
  box(0, 8.05, kz, 2.6, .3, 2.6, deep, 19);
  box(0, 8.3, kz, 2.3, .2, 2.3, deep, 19);
  const seg = near ? 20 : mid ? 12 : 8, r0 = 1.05, r1 = .7;
  k.cyl(0, (8.4 + ch) / 2, kz, r0, r1, ch - 8.4, brick, 19, seg);
  const rAt = (y: number) => r0 + (r1 - r0) * (y - 8.4) / (ch - 8.4);
  if (mid) for (let y = 10.5; y < ch - 1.5; y += near ? 2.6 : 5.2) k.cyl(0, y, kz, rAt(y) + .035, rAt(y) + .035, .1, iron, -1, seg);
  k.cyl(0, ch - .9, kz, rAt(ch - .9), .86, .5, deep, 19, seg);
  k.cyl(0, ch - .35, kz, .86, .86, .6, deep, 19, seg);
  k.cyl(0, ch + .01, kz, .9, .9, .12, iron, -1, seg);
  k.cyl(0, ch + .08, kz, .66, .66, .02, '#151515', -1, seg);
  if (near) {
    k.bar(.7, ch - .5, kz, .7, ch + 1.6, kz, .035, .035, iron);
    for (let y = 9; y < ch - 1; y += .45) box(0, y, kz + rAt(y) + .04, .32, .04, .05, iron);
  }

  // ——— Press house (8 × 13, two storeys) with its gable to the yard.
  const px = -13, pz = -2.5, pa = 8, pb = 13, ph = 7.4;
  box(px, .35, pz, pa + .16, .7, pb + .16, sand, 2);
  box(px, ph / 2, pz, pa, ph, pb, brick, 19);
  box(px, 3.55, pz, pa + .14, .2, pb + .14, sand, 2);
  box(px, ph - .16, pz, pa + .26, .32, pb + .26, deep, 19);
  for (const x of [-1, 1]) for (const z of [-1, 1]) box(px + x * (pa / 2 - .2), ph / 2, pz + z * (pb / 2 - .2), .56, ph, .56, deep, 19);
  // Front: segmental gate, windows, gable oculus, hoist beam.
  t.around(px, 0, pz, pa, pb, 0);
  k.arched(0, .02, 2.5, 3.1, .45, tone(wood, .85), 13, deep, undefined, '');
  if (mid) for (const s of [-1, 1]) box(s * .64, 1.3, .05, .05, 2.5, .04, soot);
  for (const x of [-2.75, 2.75]) k.arched(x, 1.0, 1.25, 2.0, .3, glass, 17, deep, iron);
  for (const x of [-2.6, 0, 2.6]) k.arched(x, 4.25, 1.25, 2.1, .3, glass, 17, deep, iron);
  face(0, 3.86, .03, 3.2, .42, '#d8caa8', 2);
  k.cyl(0, ph + 1.45, .02, .66, .66, .1, deep, 19, 16, Math.PI / 2);
  k.cyl(0, ph + 1.45, .08, .47, .47, .06, glass, 17, 16, Math.PI / 2);
  if (mid) {
    box(0, ph + 2.75, .7, .22, .24, 1.9, wood, 1);
    if (near) {
      k.cyl(0, ph + 2.5, 1.45, .14, .14, .06, iron, -1, 10, Math.PI / 2);
      k.bar(0, ph + 2.45, 1.59, 0, 3.6, 1.59, .02, .02, soot);
    }
  }
  // Sides and back.
  for (const i of [1, 2, 3]) {
    t.around(px, 0, pz, pa, pb, i);
    const len = i % 2 ? pb : pa, n = i % 2 ? 5 : 3;
    for (let j = 0; j < n; j++) {
      const x = len * ((j + .5) / n - .5);
      // Side 1 meets the kiln hall: only the bays clear of it get windows.
      if (i !== 1 || j === 0) k.arched(x, 1.0, 1.2, 2.0, .3, glass, 17, deep, iron);
      if (i !== 1 || j < 2) k.arched(x, 4.25, 1.2, 2.1, .3, glass, 17, deep, iron);
    }
  }
  t.getFrame().identity();
  k.roof(px, ph, pz, pa, pb, 3.6, .55, false, tile, 3, brick, 19, wood);
  if (mid) for (const s of [-1, 1]) k.cyl(px + s * (pa / 2 + .12), ph / 2, pz + pb / 2 + .12, .07, .07, ph, '#5b6062', -1, 6);

  // ——— Open drying shed (5.5 × 16): posts, slatted sides, racks of green bricks.
  const sx = 12.75, sz = -2, sa = 5.5, sb = 16, sh = 3.2;
  box(sx, .18, sz, sa, .36, sb, deep, 19);
  for (const s of [-1, 1]) {
    const x = sx + s * (sa / 2 - .1);
    for (let j = 0; j <= 8; j++) box(x, sh / 2, sz - sb / 2 + .1 + j * (sb - .2) / 8, .2, sh, .2, wood, 1);
    box(x, sh - .1, sz, .22, .22, sb, wood, 1);
    if (mid) {
      const n = Math.round(sb / (near ? .3 : .6));
      for (let j = 0; j < n; j++) box(x + s * .07, (sh + .3) / 2, sz - sb / 2 + (j + .5) * sb / n, .04, sh - .6, near ? .13 : .26, tone(wood, .82), 1);
      box(x + s * .08, .45, sz, .05, .14, sb, tone(wood, .8), 1);
    } else box(x + s * .06, (sh + .3) / 2, sz, .04, sh - .6, sb, tone(wood, .7), 1);
  }
  if (mid) for (const x of [sx - 1.25, sx + 1.25]) {
    for (let j = 0; j <= 4; j++) box(x, 1.25, sz - 7 + j * 3.5, .08, 2.5, .08, wood, 1);
    for (let r = 0; r < 4; r++) {
      const y = .45 + r * .6;
      box(x, y, sz, 1.4, .04, 14.2, tone(wood, .9), 1);
      if (near) box(x, y + .12, sz, 1.2, .2, 13.8, raw, 19);
    }
  }
  k.roof(sx, sh, sz, sa, sb, 1.9, .55, false, tile, 3, tone(wood, .85), 1, wood);

  // ——— Loading ramp in front of the kiln, brick stacks, field railway with tipper wagons.
  box(0, .55, 1.2, 13, 1.1, 2.4, deep, 19);
  box(0, 1.1, 2.33, 13.2, .12, .34, sand, 2);
  for (let j = 0; j < 4; j++) box(7.1 + j * .3, .14 + j * .275, 1.2, .3, .28 + j * .55, 1.6, sand, 2);
  const stack = (x: number, y: number, z: number, h: number) => {
    box(x, y + .06, z, 1.1, .12, 1.0, wood, 1);
    box(x, y + .12 + h / 2, z, 1.0, h, .9, pale, 19);
  };
  if (mid) {
    for (const [x, h] of [[-5, .9], [-3.7, .7], [3.2, .9], [4.5, .55]] as const) stack(x, 1.1, 1.35, h);
    for (const [x, z] of [[9.2, 7.4], [10.5, 7.6], [-8.6, 3.4]] as const) stack(x, 0, z, .8);
  }
  if (mid) {
    for (const z of [3.3, 3.9]) box(-2, .1, z, 21, .08, .06, iron, 5);
    if (near) for (let x = -12; x <= 8; x += .7) box(x, .05, 3.6, .14, .05, 1.0, tone(wood, .7), 1);
    for (const x of [-1.2, .6]) {
      box(x, .42, 3.6, 1.3, .16, .62, iron);
      for (const a of [-1, 1]) for (const b of [-1, 1]) k.cyl(x + a * .42, .2, 3.6 + b * .34, .18, .18, .06, iron, -1, 10, Math.PI / 2);
      if (near) {
        k.bar(x - .6, .95, 3.6, x - .1, .52, 3.6, .9, .06, '#6e4535', 5);
        k.bar(x + .6, .95, 3.6, x + .1, .52, 3.6, .9, .06, '#6e4535', 5);
        box(x, .74, 3.6, 1.0, .38, .1, '#6e4535', 5);
      } else box(x, .78, 3.6, 1.2, .5, .9, '#6e4535', 5);
    }
  }
  t.props.push({ id: 'assets/vehicles/delivery-van', x: -8.4, y: .06, z: 7.4, ry: Math.PI / 2, seed: 5 + variant });
  // A heap of raw clay behind the press house.
  if (mid) {
    k.blob(-12.5, -.2, -11.6, 3.6, 1.3, 1.6, '#7b5c44', near ? 1 : 0);
    k.blob(-9.8, -.2, -11.2, 1.8, .8, 1.2, '#86654a', near ? 1 : 0, 1);
  }
}

/**
 * Bunker in a hill: a rounded, grass-covered earth mound that runs out smoothly into the meadow,
 * with only the concrete front showing: a facade with flared wing walls, a recessed portal with a
 * steel door under a canopy slab, embrasures, a vent pipe and an emergency exit on the mound,
 * shrubs, young spruces and a few rock outcrops.
 */
function bunkerHill(t: IndustryTools, k: Kit) {
  const { box, near, mid, rand, variant } = t;
  const v = variant ? rand() : .5;
  const Rx = 11 + 2 * v, Rb = 9.5, Rf = 6.6, Hm = 5.6, p = 2.3;
  const zf = 2.8, a = 2.5, flare = .7;
  const grass = ['#869a5a', '#7f9554', '#8c9d5e'][variant % 3]!, concrete = '#a5a397', dark = '#34393a';
  const rn = (x: number, z: number) => (Math.abs(x / Rx) ** p + Math.abs(z / (z > 0 ? Rf : Rb)) ** p) ** (1 / p);
  const hAt = (x: number, z: number) => {
    const r = rn(x, z);
    if (r >= 1) return .03 - (r - 1) * .6;
    const s = 1 - r;
    return Hm * s * s * (3 - 2 * s) + .03;
  };
  const xb = (z: number) => z > zf ? a + (z - zf) * flare : a;
  // Grid: rows split at the facade line; columns warped so the notch edges are grid lines.
  const nb = near ? 18 : mid ? 10 : 6, nf = near ? 8 : mid ? 5 : 3;
  const no = near ? 15 : mid ? 8 : 5, ni = near ? 6 : mid ? 4 : 2;
  const z0 = -Rb - .3, z1 = Rf + .3;
  const rows: number[] = [];
  for (let j = 0; j <= nb; j++) rows.push(z0 + (zf - z0) * j / nb);
  for (let j = 1; j <= nf; j++) rows.push(zf + (z1 - zf) * j / nf);
  const cols = 2 * no + ni;
  const xAt = (i: number, z: number) => {
    const b = xb(z), X = Rx + .3;
    if (i < no) return -X + (X - b) * i / no;
    if (i > no + ni) return b + (X - b) * (i - no - ni) / no;
    return -b + 2 * b * (i - no) / ni;
  };
  const pos: number[] = [], nor: number[] = [];
  const normalAt = (x: number, z: number) => {
    const e = .25, dx = (hAt(x + e, z) - hAt(x - e, z)) / (2 * e), dz = (hAt(x, z + e) - hAt(x, z - e)) / (2 * e);
    const l = Math.hypot(dx, 1, dz);
    return [-dx / l, 1 / l, -dz / l];
  };
  const vert = (x: number, z: number) => { pos.push(x, hAt(x, z), z); nor.push(...normalAt(x, z)); };
  for (let j = 0; j < rows.length - 1; j++) {
    const za = rows[j]!, zb = rows[j + 1]!;
    for (let i = 0; i < cols; i++) {
      if (za >= zf - 1e-6 && i >= no && i < no + ni) continue;
      const A: [number, number] = [xAt(i, za), za], B: [number, number] = [xAt(i + 1, za), za], C: [number, number] = [xAt(i + 1, zb), zb], D: [number, number] = [xAt(i, zb), zb];
      for (const q of [A, C, B, A, D, C]) vert(q[0], q[1]);
    }
  }
  k.soup(pos, grass, 9, undefined, nor);

  // Gravel apron in the notch and a path out to the meadow.
  const ze = z1;
  t.poly([[-a, .05, zf], [a, .05, zf], [xb(ze), .05, ze], [-xb(ze), .05, ze]], '#a39d8f', 7);
  box(0, .04, ze + 2.5, 2.2, .06, 5, '#a39d8f', 7);

  // Wing walls following the cut, their tops just above the earth, with a concrete coping.
  const Hf = 3.6;
  for (const s of [-1, 1]) {
    const wall: number[] = [], uv: number[] = [];
    let prev: P3 | null = null, run = 0;
    for (let j = nb; j < rows.length; j++) {
      const z = rows[j]!, x = s * xb(z);
      const top = Math.max(.3, hAt(x + s * .05, z) + .2);
      const cur: P3 = [x, top, z];
      if (prev) {
        const d = Math.hypot(cur[0] - prev[0], cur[2] - prev[2]);
        wall.push(prev[0], 0, prev[2], cur[0], 0, cur[2], cur[0], cur[1], cur[2], prev[0], 0, prev[2], cur[0], cur[1], cur[2], prev[0], prev[1], prev[2]);
        uv.push(run, 0, run + d, 0, run + d, cur[1], run, 0, run + d, cur[1], run, prev[1]);
        run += d;
        if (mid) k.bar(prev[0] + s * .05, prev[1] + .06, prev[2], cur[0] + s * .05, cur[1] + .06, cur[2], .42, .14, tone(concrete, 1.06), 0);
      }
      prev = cur;
    }
    k.soup(wall, concrete, 0, uv);
  }
  // Facade with a protruding portal frame, steel door, canopy slab and embrasures.
  box(0, Hf / 2, zf - .3, 2 * a + .1, Hf, .6, concrete, 0);
  box(0, Hf + .07, zf - .25, 2 * a + .5, .14, .9, tone(concrete, 1.06), 0);
  box(0, .15, zf + .05, 2 * a, .3, .1, tone(concrete, .85), 0);
  for (const s of [-1, 1]) box(s * .98, 1.35, zf + .3, .42, 2.7, .6, concrete, 0);
  box(0, 2.85, zf + .3, 2.38, .3, .6, concrete, 0);
  box(0, 3.12, zf + .8, 3.0, .2, 1.6, tone(concrete, 1.04), 0);
  box(0, 1.15, zf + .04, 1.54, 2.3, .08, '#59614f', 5);
  if (mid) {
    box(0, 2.38, zf + .1, 1.54, .06, .06, dark);
    for (const y of [.5, 1.85]) box(-.7, y, zf + .1, .12, .18, .05, dark);
    box(.55, 1.15, zf + .12, .2, .05, .1, '#bdbdb5');
    if (near) for (let j = 0; j < 4; j++) box(0, 1.9 + j * .09, zf + .09, .5, .04, .02, dark);
    if (near) k.cyl(.95, 2.62, zf + .75, .09, .09, .12, '#f2e7c0', -1, 8);
  }
  for (const s of [-1, 1]) {
    const x = s * 2.05;
    box(x, 1.55, zf + .14, 1.0, .7, .28, tone(concrete, .95), 0);
    box(x, 1.55, zf + .29, .62, .14, .04, '#121414');
    if (mid) box(x, 1.36, zf + .3, .86, .07, .1, tone(concrete, 1.08), 0);
  }
  // On the mound: vent pipe with a mushroom cap, emergency exit hatch, periscope stub.
  const vx = -1.6, vz = -1.2, vy = hAt(vx, vz);
  k.cyl(vx, vy + .5, vz, .16, .16, 1.2, '#6d726f', 5, near ? 12 : 8);
  k.cyl(vx, vy + 1.18, vz, .42, .16, .22, '#6d726f', 5, near ? 12 : 8);
  if (mid) {
    const ex = 5.2, ez = -3.5, ey = hAt(ex, ez);
    box(ex, ey + .2, ez, 1.5, .7, 1.5, concrete, 0);
    box(ex, ey + .57, ez, 1.1, .06, 1.1, '#59614f', 5);
    const qx = 1.3, qz = .6, qy = hAt(qx, qz);
    k.cyl(qx, qy + .2, qz, .3, .26, .5, concrete, 0, 10);
    k.cyl(qx, qy + .5, qz, .14, .14, .2, dark, -1, 8);
  }
  // Vegetation: shrubs, a few young spruces, rock outcrops.
  if (mid) {
    const greens = ['#4f6b35', '#5a7a3c', '#46602f', '#66803f'];
    const n = near ? 11 : 6;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + rand() * .5, r = .45 + rand() * .45;
      const x = Math.cos(ang) * Rx * r, z = Math.sin(ang) * (ang < Math.PI ? Rf : Rb) * r;
      if (z > zf - 2.6 && Math.abs(x) < xb(z) + 1.6) continue;
      const s = .7 + rand() * .8;
      k.blob(x, hAt(x, z) + s * .35, z, s * 1.2, s * .8, s, greens[i % 4]!, near ? 1 : 0, rand() * 3);
    }
    const spruce = (x: number, z: number, h: number) => {
      const y = hAt(x, z);
      k.cyl(x, y + h * .12, z, .1, .08, h * .25, '#5a4433', -1, 6);
      const tiers = near ? 3 : 2;
      for (let j = 0; j < tiers; j++) k.cyl(x, y + h * (.3 + j * .22), z, h * (.3 - j * .07), 0, h * .5, '#344c2f', -1, near ? 9 : 6);
    };
    spruce(-Rx * .62, -Rb * .55, 6.2);
    spruce(-Rx * .45, -Rb * .78, 4.4);
    spruce(Rx * .72, -Rb * .45, 5.2);
    const rocks: Array<[number, number, number]> = [[-6.8, 2.2, 1.1], [7.2, 1.6, .9], [-2.8, -6.4, 1.3], [8.6, -2.5, .8]];
    for (const [x, z, s] of near ? rocks : rocks.slice(0, 2)) k.rock(x, hAt(x, z) - s * .05, z, s * 1.4, s * .55, s, '#7d7b72', x);
  }
}

/**
 * Cable car station. A track hall whose end (+x) is one open portal where the ropes come in: two
 * lanes with platforms, a big horizontal bull wheel at the back with its drive, track and haul
 * ropes running out of the portal over saddles and up (valley) or down (mountain) the line, and a
 * cabin waiting at the platform. The valley station adds a ticket hall with a glazed entrance and
 * canopy; the mountain station stands on a rugged stone plinth with rock outcrops, a timber
 * restaurant and a sun terrace.
 */
function cableStation(t: IndustryTools, k: Kit, mount: boolean) {
  const { box, face, near, mid, lod, variant } = t;
  const accent = t.c.shade, concrete = '#bdb9ae', iron = '#3d4346', steel = '#7c8486', glass = '#6c8995';
  const wood = t.c.wood, stone = t.c.stone, frame = '#3b4144';
  const base = mount ? 4 : 0, yP = base + 1.2, yR = yP + 6.45, lane = 3.2;
  const hx0 = -3, hx1 = 10, hz = 7.5, hcx = (hx0 + hx1) / 2, hl = hx1 - hx0;
  const slope = (mount ? -1 : 1) * Math.tan(.33);

  // ——— Ground or plinth.
  if (mount) {
    box(-1, base / 2, 0, 22.4, base, 16, stone, 2);
    box(-7, base / 2, 9.75, 10.4, base, 3.5, stone, 2);
    box(-1, base + .08, 0, 22.6, .16, 16.2, tone(stone, 1.1), 2);
    box(-7, base + .08, 9.8, 10.6, .16, 3.7, tone(stone, 1.1), 2);
    // Service doors and small windows in the plinth.
    t.around(-1, 0, 0, 22.4, 16, 1);
    t.gate(3, 0, 3.2, 3.0, '#5d6466', false);
    for (const x of [-5, -1.6]) t.pane(x, 2.6, .9, .7, 'plain', '#3b4144');
    t.getFrame().identity();
    t.around(-1, 0, 0, 22.4, 16, 0);
    t.pane(4.5, 1.15, 1.1, 2.2, 'door', '#3b4144');
    for (const x of [7.5, 9.5]) t.pane(x, 2.6, .9, .7, 'plain', '#3b4144');
    t.getFrame().identity();
    // Battered footing and rock outcrops.
    box(-1, .4, 0, 23.2, .8, 16.8, tone(stone, .9), 2);
    if (mid) {
      const rocks: Array<[number, number, number, number]> = [[11, -4, 2.6, 1], [10.8, 5.5, 2.0, 2], [-12.8, -6, 2.8, 3], [2.5, -8.8, 2.2, 4], [-12.6, 4.5, 1.8, 5], [7.5, 9, 1.6, 6], [-3, 12.8, 1.4, 7]];
      for (const [x, z, s, r] of near ? rocks : rocks.slice(0, 4)) k.rock(x, s * .3, z, s * 1.5, s * .9, s * 1.1, '#8b877d', r);
    }
  } else {
    box(-1, .03, 2, 24, .06, 21, '#8f8d88', 6);
  }
  // Platforms: two outer ones along the walls and an island between the lanes, over a pit.
  box(hcx, base + .15, 0, hl, .3, 2 * hz, tone(concrete, .8), 0);
  for (const z of [-(hz - 1.2), 0, hz - 1.2]) box(hcx + .2, (base + yP) / 2, z, hl + .4, yP - base, z ? 2.4 : 3.2, concrete, 0);
  if (mid) for (const z of [-(hz - 2.42), -1.62, 1.62, hz - 2.42]) {
    box(hcx + .2, yP + .01, z, hl + .4, .02, .12, '#d9b23a');
    t.at(hcx + .2, 0, z);
    k.railing(-3.4, yP, 0, hl - 7, 1.0, steel, 1.6);
    t.getFrame().identity();
  }

  // ——— Track hall: concrete base, a clean window band, clad upper walls under a roof that rises
  // towards the line; the last bays before the portal are open at the sides.
  const clad = mount ? wood : '#c9ccc6', cladL = mount ? 1 : 5, band = mount ? tone(wood, .75) : accent;
  const topB = yR + 2.4, topF = yR + 4.4, xo = hx1 - 5.2, roofAt = (x: number) => topB + (topF - topB) * (x - hx0) / hl;
  for (const s of [-1, 1]) {
    const z = s * (hz - .15), wl = xo - hx0, wx = (hx0 + xo) / 2;
    box(hcx, (base + yP + 1.1) / 2, z, hl, yP + 1.1 - base, .3, mount ? tone(stone, 1.05) : concrete, mount ? 2 : 0);
    box(wx, (yP + 1.1 + yP + 2.3) / 2, z, wl, 1.2, .3, mount ? tone(stone, 1.05) : concrete, mount ? 2 : 0);
    box(wx, yP + 3.75, z - s * .02, wl, 2.9, .2, '#2b3236');
    for (const q of [-1, 1]) t.poly([[hx0, yP + 5.2, z + q * .15], [xo, yP + 5.2, z + q * .15], [xo, roofAt(xo), z + q * .15], [hx0, roofAt(hx0), z + q * .15]], clad, cladL);
    if (mid) box(wx, yP + 5.25, z + s * .12, wl, .1, .1, band);
    t.around(wx, 0, 0, wl, 2 * hz, s > 0 ? 0 : 2);
    k.ribbon(0, yP + 3.75, wl - .5, 2.75, 6, frame, glass);
    t.getFrame().identity();
    // Open bays: columns, a platform parapet with a rail.
    for (const x of [xo + .2]) box(x, (yP + roofAt(x)) / 2, z, .36, roofAt(x) - yP, .36, mount ? concrete : '#8e9696', mount ? 0 : 5);
    t.at(hx1 - 2.6, 0, z + s * .1);
    k.railing(0, yP + 1.1, 0, 4.6, .3, frame, 1.2, 1);
    t.getFrame().identity();
  }
  // Portal: piers, a deep lintel in the accent colour, the roof hood reaching out over the ropes.
  for (const s of [-1, 1]) box(hx1 - .35, (base + topF) / 2, s * (hz - .35), .7, topF - base, .7, concrete, 0);
  box(hx1 - .35, topF - .75, 0, .8, 1.5, 2 * hz, band, mount ? 1 : 5);
  const run = hl + 1.8, pitch = Math.atan((topF - topB) / hl), roofC = mount ? '#5f5d58' : '#6f7676';
  box(hcx + .9, (topB + topF) / 2 + .2 + .9 * Math.tan(pitch), 0, run / Math.cos(pitch), .35, 2 * hz + .7, roofC, mount ? 4 : 5, pitch);
  for (const s of [-1, 1]) k.bar(hx0 - .1, topB - .25, s * (hz + .3), hx1 + 1.8, roofAt(hx1 + 1.8) - .25, s * (hz + .3), .16, .95, band, mount ? 1 : 5);
  box(hx1 + 1.8, roofAt(hx1 + 1.8) - .25, 0, .16, .95, 2 * hz + .76, band, mount ? 1 : 5);
  // Back wall of the hall (shared with the front building).
  t.poly([[hx0 + .02, base, -hz], [hx0 + .02, base, hz], [hx0 + .02, topB + .2, hz], [hx0 + .02, topB + .2, -hz]], concrete, 0);

  // ——— Bull wheel at the back, with spokes, hub and the drive above it.
  const bx = hx0 + 3.7, wheel = '#c98f2a';
  const ring = new T.TorusGeometry(lane, .16, near ? 6 : 4, near ? 40 : mid ? 24 : 12);
  t.put(ring, bx, yR, 0, 1, 1, 1, wheel, -1, Math.PI / 2);
  ring.dispose();
  k.cyl(bx, yR, 0, .55, .55, .5, iron, -1, 12);
  if (mid) for (let j = 0; j < (near ? 8 : 4); j++) {
    const ang = j * Math.PI / (near ? 4 : 2);
    k.bar(bx, yR, 0, bx + Math.cos(ang) * lane, yR, Math.sin(ang) * lane, .14, .14, wheel);
  }
  box(bx, yR + .95, 0, 1.4, 1.1, 1.4, '#4f6f5e', 5);
  k.cyl(bx, yR + .4, 0, .2, .2, .5, iron, -1, 8);
  box(bx, roofAt(bx) - .3, 0, .5, .5, 2 * hz - .4, iron, 5);
  box(bx - 1.4, yR + .9, 0, 1.4, .8, .8, '#4f6f5e', 5);
  if (mid) for (const s of [-1, 1]) box(bx, (yR + 1.5 + roofAt(bx)) / 2, s * .55, .2, roofAt(bx) - yR - 1.5, .2, iron);

  // ——— Ropes: haul rope round the wheel and out, two track ropes per lane from their anchors.
  const out = 18, rope = near ? .055 : mid ? .08 : .12, xe = hx1 + 1.2;
  for (const s of [-1, 1]) {
    const z = s * lane;
    k.bar(bx, yR, z, xe, yR, z, rope, rope, '#202325');
    k.bar(xe, yR, z, xe + out, yR + out * slope, z, rope, rope, '#202325');
    for (const q of [-1, 1]) {
      const zz = z + q * .5, y = yR + .45;
      k.bar(hx0 + .6, y, zz, xe, y, zz, rope * 1.3, rope * 1.3, '#26292b');
      k.bar(xe, y, zz, xe + out, y + out * slope, zz, rope * 1.3, rope * 1.3, '#26292b');
      if (mid) k.cyl(hx0 + .9, y, zz, .45, .45, .3, iron, -1, 10, Math.PI / 2);
    }
    // Track rail for the carriage inside the hall, hung from the roof.
    box(hcx + 1.6, yR + .2, z, hl - 3.6, .2, .16, iron, 5);
    if (mid) for (let j = 0; j < 4; j++) box(hx0 + 3.5 + j * 3, (yR + .3 + roofAt(hx0 + 3.5 + j * 3)) / 2, z, .1, roofAt(hx0 + 3.5 + j * 3) - yR - .3, .1, iron);
    // Rope shoes and haul rope sheaves hung from the portal cross beam.
    if (mid) {
      for (const q of [-1, 1]) k.bar(xe - .9, yR + .58, z + q * .5, xe + .9, yR + .58 + .9 * slope, z + q * .5, .22, .2, steel, 5);
      if (near) for (let j = 0; j < 3; j++) k.cyl(xe - .5 + j * .5, yR + .13, z, .14, .14, .08, iron, -1, 10, Math.PI / 2);
      box(xe, yR + .32, z, 1.6, .1, .3, iron);
      for (const q of [-1, 1]) k.bar(xe, yR + .7, z + q * .5, xe, roofAt(xe) - .3, z + q * .5, .12, .12, iron);
    }
  }
  box(xe, roofAt(xe) - .3, 0, .4, .4, 2 * hz - 1, iron, 5);
  // The first line support, where the ropes come to rest on saddles: a tapering steel lattice
  // tower (short on the mountain side, where the line falls away).
  {
    const tx = xe + out, top = yR + out * slope, head = 2 * lane + 1.6;
    const foot = Math.max(1.6, top * .16), crown = .9;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.bar(tx + sx * foot, 0, sz * (foot + lane * .5), tx + sx * crown, top - .4, sz * (crown + lane * .5), .22, .22, steel, 5);
    box(tx, .2, 0, 2 * foot + 1, .4, 2 * foot + lane + 1, concrete, 2);
    if (mid) {
      const rungs = Math.max(1, Math.floor(top / 3.2));
      for (let j = 1; j <= rungs; j++) {
        const y = (top - .4) * j / (rungs + .5), u = foot + (crown - foot) * y / (top - .4);
        for (const sz of [-1, 1]) {
          k.bar(tx - u, y, sz * (u + lane * .5), tx + u, y, sz * (u + lane * .5), .1, .1, steel, 5);
          if (near) k.bar(tx - u, y, sz * (u + lane * .5), tx + u, y - 3.2 * .8, sz * (u + lane * .5), .07, .07, steel, 5);
        }
        for (const sx of [-1, 1]) k.bar(tx + sx * u, y, -(u + lane * .5), tx + sx * u, y, u + lane * .5, .1, .1, steel, 5);
      }
    }
    // Head beam with a saddle under each rope pair and a catwalk.
    box(tx, top - .25, 0, 1.2, .5, head, iron, 5);
    for (const s of [-1, 1]) box(tx, top + .1, s * lane, 2.6, .3, 1.4, steel, 5);
    if (near) box(tx, top - .55, 0, 2.2, .06, head, '#8a8f8f', 5);
  }
  // The waiting cabin (a catalogue part at near levels; a plain body far away).
  const cx = hx0 + 9.6;
  // Cabin liveries seen on Swiss aerial tramways: red, yellow, blue, silver, green.
  const liveries = [['#bc392c', '#f6f0e3'], ['#e4b021', '#2d3033'], ['#2f5f9e', '#f3f1ea'], ['#b9bec2', '#c8352a'], ['#2f7350', '#f1efe6']];
  const [body, trim] = liveries[(variant * 3 + (mount ? 1 : 0)) % liveries.length]!;
  t.props.push({ id: 'parts/rail/lift-cabin-aerial', x: cx, y: yR, z: lane, ry: 0, seed: 11 + variant, maxLod: 1, inputs: { body, trim } });
  if (lod >= 2) {
    box(cx, yR - 3.36 - 1.44, lane, 6.2, 2.88, 3.0, body);
    box(cx, yR - 1.7, lane, .2, 3.3, .2, iron);
  }

  // ——— Front building: ticket hall (valley) or restaurant with terrace (mountain).
  const fx = -7.5, fa = 9, fb = 2 * hz;
  if (!mount) {
    const fh = 8.2;
    box(fx, .3, 0, fa + .12, .6, fb + .12, stone, 2);
    box(fx, (fh + .6) / 2, 0, fa, fh - .6, fb, '#ece5d6', 0);
    box(fx, 4.1, 0, fa + .1, .25, fb + .1, concrete, 0);
    for (let i = 0; i < 4; i++) {
      t.around(fx, 0, 0, fa, fb, i);
      const len = i % 2 ? fb : fa;
      if (i === 1) { t.getFrame().identity(); continue; }
      k.ribbon(0, 6.2, len - 1.6, 1.7, i % 2 ? 9 : 5, frame, glass);
      if (i === 0) {
        // Glazed entrance front with doors, canopy, pictogram sign, steps.
        k.ribbon(-1.3, 2.05, 5.2, 2.7, 4, frame, glass, concrete);
        face(2.6, 1.85, .04, 2.2, 2.5, '#4f6670', 17);
        if (mid) {
          for (const x of [1.5, 2.6, 3.7]) box(x, 1.85, .07, .08, 2.5, .1, frame);
          box(2.6, 3.14, .07, 2.36, .1, .12, frame);
          for (const x of [2.1, 3.1]) box(x, 1.3, .1, .04, .5, .06, '#c8c8c0');
        }
        box(1.2, 3.55, 1.3, 6.8, .22, 2.6, accent, 5);
        box(1.2, 3.4, 1.3, 6.6, .1, 2.4, '#e8e4da');
        for (const x of [-1.9, 4.3]) box(x, 1.75, 2.45, .14, 3.5, .14, frame);
        box(2.6, .1, 1.1, 3.4, .2, 2.2, concrete, 0);
        // Pictogram: a cabin on its rope on a blue panel (no lettering).
        box(-1.3, 3.98, .12, 2.4, .7, .1, '#22508c');
        if (mid) {
          k.bar(-2.3, 3.82, .19, -.3, 4.2, .19, .04, .04, '#ffffff');
          box(-1.3, 3.84, .19, .5, .34, .03, '#ffffff');
          box(-1.3, 4.07, .19, .04, .18, .03, '#ffffff');
        }
        if (near) {
          // Bench, timetable board, flower tubs.
          box(-3.2, .45, .8, 1.8, .06, .45, wood, 1);
          box(-3.2, .72, .58, 1.8, .4, .05, wood, 1);
          for (const x of [-3.9, -2.5]) box(x, .22, .8, .06, .44, .4, frame);
          box(-1, 1.5, 3.2, 1.3, 1.0, .08, '#2b3a44');
          box(-1, 1.5, 3.25, 1.18, .88, .02, '#f2f0ea');
          for (const x of [-1.55, -.45]) box(x, .55, 3.2, .06, 1.1, .06, frame);
          t.pots(-4, .5, .5, 1.0);
        }
      } else {
        const n = i % 2 ? 4 : 2;
        for (let j = 0; j < n; j++) {
          const x = (len - 1.6) * ((j + .5) / n - .5);
          face(x, 2.1, .03, 1.6, 1.6, glass, 17);
          if (mid) box(x, 1.24, .1, 1.8, .1, .2, concrete, 0);
        }
      }
      t.getFrame().identity();
    }
    for (const [x, z, r, i] of [[-5.2, 10.4, .4, 1], [-4.5, 10.9, -2.6, 2], [-9.6, 9.6, 3.1, 3]] as const)
      t.props.push({ id: i === 3 ? 'assets/vehicles/pedestrian' : 'assets/vehicles/hiker', x, y: .06, z, ry: r, seed: 40 + i + variant * 5 });
    // Shallow gable roof with the gable to the front, timber-boarded gable.
    k.roof(fx, fh, 0, fa, fb, 2.4, .7, false, '#6f7676', 5, tone(wood, 1.05), 1, tone(wood, .8));
  } else {
    const fy = base, fh = 3.8;
    box(fx, fy + fh / 2, 0, fa, fh, fb, wood, 1);
    box(fx, fy + .25, 0, fa + .08, .5, fb + .08, tone(stone, .95), 2);
    for (let i = 0; i < 4; i++) {
      if (i === 1) continue;
      t.around(fx, fy, 0, fa, fb, i);
      const len = i % 2 ? fb : fa;
      k.ribbon(0, 2.05, len - 1.4, 2.3, i % 2 ? 9 : 5, frame, '#7898a4', tone(wood, .7));
      t.getFrame().identity();
    }
    k.roof(fx, fy + fh, 0, fa, fb, 2.6, .9, false, '#706d68', 4, wood, 1, tone(wood, .7));
    // Chimney stack in stone.
    box(fx - 2, fy + fh + 2.2, -3, .8, 2.6, .8, stone, 2);
    // Sun terrace: railing, tables with parasols, benches; stairs from the meadow.
    const ty = base;
    t.at(-8.25, 0, 11.45);
    k.railing(0, ty, 0, 7.7, 1.05, '#4a3c30', 1.2, 3);
    t.getFrame().identity();
    t.at(-12.15, 0, 9.75, 1);
    k.railing(0, ty, 0, 3.4, 1.05, '#4a3c30', 1.2, 3);
    t.getFrame().identity();
    if (mid) {
      const shades = ['#c8372d', '#f0ece2', '#c8372d'];
      for (let j = 0; j < 3; j++) {
        const x = -10.5 + j * 3.2, z = 9.6;
        k.cyl(x, ty + .38, z, .45, .45, .05, '#e9e4d8', -1, 10);
        k.cyl(x, ty + .19, z, .05, .05, .38, frame, -1, 6);
        k.cyl(x, ty + 1.25, z, .03, .03, 2.5, '#d8d4cb', -1, 6);
        k.cyl(x, ty + 2.35, z, 1.35, .05, .45, shades[j]!, -1, near ? 12 : 8);
        if (near) for (const s of [-1, 1]) box(x + s * .75, ty + .23, z, .35, .06, 1.2, wood, 1);
      }
    }
    for (let j = 0; j < 14; j++) {
      const h = ty * (14 - j) / 14;
      box(-3, h / 2, 11.5 + (j + .5) * .3, 2.4, h, .3, tone(stone, 1.05), 2);
    }
    // Flagpole with the Swiss flag.
    if (mid) {
      k.cyl(-11.7, ty + 4, 11.1, .06, .04, 8, '#e8e8e8', -1, 6);
      box(-11.1, ty + 7.3, 11.1, 1.2, 1.2, .03, '#d52b1e');
      box(-11.1, ty + 7.3, 11.12, .72, .22, .02, '#ffffff');
      box(-11.1, ty + 7.3, 11.12, .22, .72, .02, '#ffffff');
    }
    // Radio mast with dishes on the hall roof.
    if (mid) {
      k.cyl(hx0 + 2, roofAt(hx0 + 2) + 3.4, -hz + 2, .09, .06, 6, steel, -1, 6);
      for (const [y, r] of [[roofAt(hx0 + 2) + 4.6, 0], [roofAt(hx0 + 2) + 3.4, 2]] as const) k.cyl(hx0 + 2.35, y, -hz + 2, .45, .45, .1, '#e6e6e0', -1, 10, 0, Math.PI / 2 + r * .3);
    }
  }
}

/** Blue parking sign with a white P (boxes only), on the plane z = 0 of the current frame. */
function parkingSign(t: IndustryTools, x: number, y: number, s: number) {
  const { box } = t;
  box(x, y, .06, s, s, .12, '#1d5bb8');
  if (!t.mid) return;
  box(x, y, .125, s * .9, s * .9, .01, '#2a6fd6');
  const w = '#ffffff', z = .14, u = s / 2.2;
  box(x - .38 * u, y, z, .3 * u, 1.5 * u, .03, w);
  box(x, y + .6 * u, z, .76 * u, .28 * u, .03, w);
  box(x + .36 * u, y + .32 * u, z, .28 * u, .84 * u, .03, w);
  box(x, y + .04 * u, z, .76 * u, .28 * u, .03, w);
}

/**
 * Multi-storey car park: open decks on slim columns with crisp slab edges, precast spandrels and
 * steel rails, an external helix ramp, a glazed stair and lift tower with a blue P sign, the entry
 * with barrier, ticket column and height bar, parking bays, lamp posts on the roof deck, and parked
 * cars on every level.
 */
function carPark(t: IndustryTools, k: Kit) {
  const { box, face, near, mid, rand, variant, props } = t;
  const f = 2.9, levels = 4, bx0 = -13, bx1 = 4, bw = bx1 - bx0, bcx = (bx0 + bx1) / 2, D = 8;
  const con = tone(t.c.wall, 1.02), edge = '#e4e1d8', steel = '#5a6266', deck = '#8a8986', line = '#f1efe8';
  const green = '#5f7d45';
  // Apron and ground floor.
  box(2, .03, 1, 34, .06, 24, '#7f7f7b', 6);
  box(bcx, .07, 0, bw, .06, 2 * D, deck, 6);
  // Decks with visible slab edges, spandrels and rails.
  for (let L = 1; L <= levels; L++) {
    const y = L * f;
    box(bcx, y - .15, 0, bw, .3, 2 * D, con, 0);
    box(bcx, y + .015, 0, bw - .1, .03, 2 * D - .1, deck, 6);
    for (const s of [-1, 1]) box(bcx, y - .22, s * (D + .03), bw + .1, .44, .1, edge, 0);
    for (const s of [-1, 1]) box(bx0 - .03 + (s > 0 ? bw + .06 : 0), y - .22, 0, .1, .44, 2 * D + .1, edge, 0);
  }
  for (let L = 0; L <= levels; L++) {
    const y = L * f;
    for (const s of [-1, 1]) {
      const z = s * (D - .1);
      if (L > 0) {
        box(bcx, y + .45, z, bw, .7, .16, con, 0);
        if (mid) box(bcx, y + 1.1, z, bw, .07, .07, steel);
        if (near) box(bcx, y + .92, z, bw, .04, .04, steel);
      } else if (mid) {
        // Ground floor: low kerb wall, with the entry gap at the front.
        if (s < 0) box(bcx, y + .35, z, bw, .6, .2, con, 0);
        else for (const [x0, x1] of [[bx0, -3], [3.2, bx1]] as const) box((x0 + x1) / 2, y + .35, z, x1 - x0, .6, .2, con, 0);
      }
    }
    if (L > 0 && mid) {
      box(bx0 + .1, y + .45, 0, .16, .7, 2 * D, con, 0);
      box(bx0 + .1, y + 1.1, 0, .07, .07, 2 * D, steel);
      // The helix side is open towards the ramp bridge.
      for (const s of [-1, 1]) {
        box(bx1 - .1, y + .45, s * 5.4, .16, .7, 5.2, con, 0);
        box(bx1 - .1, y + 1.1, s * 5.4, .07, .07, 5.2, steel);
      }
    }
  }
  // Columns.
  const colsX = [bx0 + .3, bx0 + 5.3, bx0 + 10.3, bx1 - .3];
  for (let L = 0; L < levels; L++) for (const x of colsX) for (const z of [-D + .3, -2.9, 2.9, D - .3]) box(x, L * f + f / 2, z, .4, f - .3, .4, con, 0);
  // Planters with small trees along the front, a pay station by the tower door, people.
  if (mid) for (const x of [-7.5, -4.6, 5.6]) {
    box(x, .3, D + 1.0, 1.6, .6, 1.2, '#a7a398', 0);
    k.cyl(x, 1.3, D + 1.0, .09, .07, 1.6, '#5a4433', -1, 6);
    k.blob(x, 2.6, D + 1.0, 1.1, 1.0, 1.0, green, near ? 1 : 0);
  }
  if (near) {
    box(bx0 + 4.4, .8, D + .5, .6, 1.6, .45, '#3f4f5a');
    box(bx0 + 4.4, 1.15, D + .74, .4, .3, .02, '#9fd0e8');
  }
  props.push({ id: 'assets/vehicles/pedestrian', x: bx0 + 3.6, y: .06, z: D + 2.2, ry: .5, seed: 71 + variant });
  // Parking bay lines and cars.
  const carAt = (x: number, y: number, z: number, i: number) => {
    const id = CARS[Math.floor(rand() * CARS.length)]!;
    props.push({ id, x, y, z, ry: (z > 0 ? 0 : Math.PI) + (rand() - .5) * .06, seed: 101 + i * 7 + variant * 31 });
  };
  let ci = 0;
  for (let L = 0; L <= levels; L++) {
    const y = L * f + (L ? .03 : .1);
    if (mid) for (const s of [-1, 1]) for (let j = 0; j <= 6; j++) box(bx0 + 1.2 + j * 2.5, y + .01, s * 5.35, .1, .02, 4.6, line);
    const spots = [[0, 1], [2, 1], [5, -1], [3, -1], [1, 1], [4, 1]] as const;
    const n = L === 0 ? 2 : L === levels ? 3 : 2;
    for (let q = 0; q < n; q++) {
      const [j, s] = spots[(q + L * 2) % spots.length]!;
      carAt(bx0 + 2.45 + j * 2.5, y, s * 5.4, ci++);
    }
  }
  // Roof deck lamp posts.
  if (mid) for (const x of [bx0 + 3, bx0 + 9, bx1 - 3]) {
    const y = levels * f;
    k.cyl(x, y + 2.2, 0, .07, .06, 4.4, steel, -1, 6);
    box(x, y + 4.4, 0, .25, .12, 1.0, steel);
    if (near) box(x, y + 4.33, 0, .18, .02, .8, '#fff8dc');
  }

  // ——— Helix ramp: 4 turns of a 4.2 m lane round a core, joined to each deck by a bridge.
  const hx = bx1 + 6.6, rIn = 2.2, rOut = 6.4, seg = near ? 28 : mid ? 16 : 10;
  const top: number[] = [], under: number[] = [], wall: number[] = [], wallUv: number[] = [];
  const P = (r: number, a: number, y: number): P3 => [hx + r * Math.cos(a), y, r * Math.sin(a)];
  const turns = levels, steps = turns * seg;
  for (let j = 0; j < steps; j++) {
    const a0 = Math.PI + j * 2 * Math.PI / seg, a1 = a0 + 2 * Math.PI / seg;
    const y0 = j * f / seg, y1 = (j + 1) * f / seg;
    const i0 = P(rIn, a0, y0 + .02), o0 = P(rOut, a0, y0 + .02), i1 = P(rIn, a1, y1 + .02), o1 = P(rOut, a1, y1 + .02);
    top.push(...i0, ...o0, ...o1, ...i0, ...o1, ...i1);
    const d = .35;
    under.push(i0[0], i0[1] - d, i0[2], o1[0], o1[1] - d, o1[2], o0[0], o0[1] - d, o0[2], i0[0], i0[1] - d, i0[2], i1[0], i1[1] - d, i1[2], o1[0], o1[1] - d, o1[2]);
    const u0 = j * rOut * 2 * Math.PI / seg, u1 = u0 + rOut * 2 * Math.PI / seg;
    const h = 1.05;
    // The wall opens where the lane meets each deck.
    if (j % seg === 0 || j % seg === seg - 1) continue;
    wall.push(o0[0], o0[1] - d, o0[2], o1[0], o1[1] - d, o1[2], o1[0], o1[1] + h, o1[2], o0[0], o0[1] - d, o0[2], o1[0], o1[1] + h, o1[2], o0[0], o0[1] + h, o0[2]);
    wallUv.push(u0, 0, u1, 0, u1, h + d, u0, 0, u1, h + d, u0, h + d);
  }
  k.soup(top, deck, 6);
  k.soup(under, con, 0);
  k.soup(wall, con, 0, wallUv);
  if (mid) {
    const stripe: number[] = [];
    for (let j = 0; j < steps; j++) {
      const a0 = Math.PI + j * 2 * Math.PI / seg, a1 = a0 + 2 * Math.PI / seg, y0 = j * f / seg + .04, y1 = (j + 1) * f / seg + .04;
      const p0 = P(4.25, a0, y0), p1 = P(4.35, a0, y0), p2 = P(4.35, a1, y1), p3 = P(4.25, a1, y1);
      if (j % 2 === 0) stripe.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    }
    k.soup(stripe, line, -1);
    // Top rail of the outer wall.
    for (let j = 0; j < steps; j += near ? 1 : 2) {
      const a0 = Math.PI + j * 2 * Math.PI / seg, a1 = Math.PI + Math.min(steps, j + (near ? 1 : 2)) * 2 * Math.PI / seg;
      const p = P(rOut + .02, a0, j * f / seg + 1.12), q = P(rOut + .02, a1, Math.min(steps, j + (near ? 1 : 2)) * f / seg + 1.12);
      k.bar(p[0], p[1], p[2], q[0], q[1], q[2], .08, .08, steel);
    }
  }
  k.cyl(hx, (levels * f + 1.2) / 2, 0, rIn, rIn, levels * f + 1.2, con, 0, near ? 20 : 12);
  k.cyl(hx, levels * f + 1.25, 0, rIn + .1, rIn + .1, .1, edge, 0, near ? 20 : 12);
  for (let L = 0; L <= levels; L++) box(bx1 + .1, L * f - .15 + (L ? 0 : .17), 0, .4, L ? .3 : .04, 5.4, con, 0);

  // ——— Stair and lift tower, glazed, with the P sign on top.
  const tx = bx0 + 1.9, tz = D + 1.9, ta = 3.8, th = levels * f + 2.6;
  box(tx, th / 2, tz, ta, th, ta, con, 0);
  for (const i of [0, 1]) {
    t.around(tx, 0, tz, ta, ta, i);
    face(0, (th - 1.6) / 2 + .2, .03, ta - .6, th - 1.8, '#5f7f8c', 17);
    if (mid) {
      for (let L = 0; L <= levels; L++) box(0, L * f + .1, .07, ta - .5, .14, .1, '#2f3537');
      for (const x of [-(ta - .6) / 2, 0, (ta - .6) / 2]) box(x, (th - 1.6) / 2 + .2, .07, .08, th - 1.8, .1, '#2f3537');
    }
    if (i === 0) {
      face(0, 1.2, .08, 1.6, 2.2, '#4d6670', 17);
      box(0, 2.45, .5, 2.4, .12, 1.0, steel);
    }
    parkingSign(t, 0, th - .75, 1.3);
    t.getFrame().identity();
  }
  box(tx, th + .1, tz, ta + .2, .2, ta + .2, edge, 0);
  box(tx + .6, th + .7, tz - .5, 1.6, 1.0, 1.8, con, 0);

  // ——— Entry: ticket column, barrier arm, height bar on a gantry.
  const ez = D + 1.2;
  box(-1.2, .55, ez, .45, 1.1, .4, '#d9d9d2');
  box(-1.2, 1.16, ez, .5, .12, .45, '#f0c419');
  box(-1.2, .8, ez + .21, .25, .2, .02, '#2a2a2a');
  box(-.6, .5, ez - .3, .4, 1.0, .35, '#e2e2dc');
  const arm = 3.6, n = mid ? 8 : 1;
  for (let j = 0; j < n; j++) box(-.4 + (j + .5) * arm / n, .95, ez - .3, arm / n, .09, .09, j % 2 ? '#ffffff' : '#d42a20');
  for (const x of [-2.4, 3.7]) box(x, 1.4, ez + 1.6, .14, 2.8, .14, steel);
  box(.65, 2.75, ez + 1.6, 6.3, .12, .12, steel);
  const hb = mid ? 10 : 1;
  for (let j = 0; j < hb; j++) box(-2.1 + (j + .5) * 5.5 / hb, 2.2, ez + 1.6, 5.5 / hb, .18, .14, j % 2 ? '#1d1d1d' : '#f2c21a');
  if (mid) for (const x of [-1.9, 3.2]) box(x, 2.48, ez + 1.6, .02, .4, .02, steel);
  // Lane markings on the apron.
  if (mid) {
    box(.65, .07, ez + 3.6, .15, .02, 5, line);
    for (const s of [-1, 1]) {
      box(.65 + s * 1.7, .07, ez + 3, .5, .02, .12, line);
      box(.65 + s * 1.7, .07, ez + 3.6, .12, .02, 1.4, line);
    }
  }
}

/** Seven-segment digits: lit segments a–g (top, top right, bottom right, bottom, bottom left, top left, middle). */
const SEGMENTS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
const SEGMENT_BOX: Array<[number, number, number, number]> = [[0, .2, .14, .035], [.075, .1, .035, .17], [.075, -.1, .035, .17], [0, -.2, .14, .035], [-.075, -.1, .035, .17], [-.075, .1, .035, .17], [0, 0, .14, .035]];

/** Generic fuel brands: fascia colour, stripe, accent (no names, no logos). */
const BRANDS: Array<[string, string, string]> = [
  ['#c8202f', '#ffffff', '#3a3f44'],
  ['#0f7a6c', '#ffffff', '#f2a541'],
  ['#1d4f9c', '#ffffff', '#7cc242'],
  ['#ee7d11', '#ffffff', '#30343a'],
  ['#4a2f86', '#ffffff', '#38b4c8'],
];

/**
 * Petrol station: a flat canopy on slim columns with a coloured fascia and downlights, three pump
 * islands on raised kerbs with dispensers, bollards and bins, a shop with a fully glazed front, a
 * car wash with brushes, a tall price pylon, an air and water post, gas bottle cage, ice chest,
 * bench, flower tubs, lane markings, and cars at the pumps and in front of the shop.
 */
function fuelStation(t: IndustryTools, k: Kit) {
  const { box, face, near, mid, rand, variant, props } = t;
  const [brand, stripe, accent] = BRANDS[variant % BRANDS.length]!;
  const white = '#f1f0ea', grey = '#d6d5cf', steel = '#8b9396', dark = '#2a2f31', glass = '#6d8e9a', line = '#f3f1ea', yellow = '#f0c419';
  // Forecourt, concrete pads under the canopy, kerbs and verge.
  box(0, .03, 1, 24, .06, 21, '#6f706d', 6);
  box(-1, .07, 4.4, 14, .04, 8.4, '#b9b6ad', 0);
  for (const s of [-1, 1]) box(s * 12.1, .1, 1, .2, .2, 21, grey, 0);
  box(0, .1, -9.6, 24.4, .2, .2, grey, 0);

  // ——— Shop: plastered box, glazed front, fascia band, plant on the roof.
  const sx = -3.2, sz = -6.2, sa = 12, sb = 5.6, sh = 3.6;
  box(sx, sh / 2, sz, sa, sh, sb, white, 0);
  box(sx, sh + .05, sz, sa + .1, .1, sb + .1, '#9a9c98', 5);
  k.fascia(sx, sh - .1, sz, sa + .3, sb + .3, .8, brand);
  if (mid) box(sx, sh + .3, sz + sb / 2 + .16, sa + .32, .1, .02, stripe);
  box(sx, .15, sz, sa + .1, .3, sb + .1, grey, 0);
  t.around(sx, 0, sz, sa, sb, 0);
  face(-.6, 1.65, .03, sa - 2.4, 2.9, glass, 17);
  if (mid) {
    const n = 7;
    for (let j = 0; j <= n; j++) box(-.6 - (sa - 2.4) / 2 + j * (sa - 2.4) / n, 1.65, .06, .08, 2.9, .1, '#3a4044');
    box(-.6, 3.12, .06, sa - 2.3, .1, .12, '#3a4044');
    box(-.6, .22, .07, sa - 2.3, .1, .14, '#3a4044');
    box(-.6, 1.65, .04, 1.55, 2.6, .02, '#45626c');
    for (const s of [-1, 1]) box(-.6 + s * .1, 1.25, .1, .04, .6, .06, '#c8c8c0');
  }
  if (near) {
    // Shelves glimpsed through the glass, ice chest, newspaper stand, bench, bins, flower tubs.
    for (const x of [-4.2, -2.6, 2.2, 3.8]) box(x, 1.0, -.6, 1.2, 1.6, .5, '#c9c2b5');
    box(4.6, .5, .5, 1.5, .9, .75, '#f4f6f8');
    box(4.6, .75, .88, 1.5, .25, .02, '#2a6fd6');
    box(-5.2, .7, .4, .7, 1.4, .35, '#5d6468');
    for (let r = 0; r < 3; r++) box(-5.2, .45 + r * .35, .6, .6, .22, .06, r % 2 ? '#e8e2d0' : '#d8d2c0');
    box(2.8, .45, .6, 1.8, .06, .45, '#8a6a48', 1);
    for (const x of [2.1, 3.5]) box(x, .22, .6, .06, .44, .4, dark);
    for (const x of [-6.2, 6.4]) {
      box(x, .3, .7, .9, .6, .5, '#7a5a3e', 1);
      k.blob(x, .72, .7, .5, .3, .3, '#4f7a37', 1);
      for (let j = 0; j < 4; j++) k.blob(x - .3 + j * .2, .86, .7 + (j % 2 ? .1 : -.1), .1, .1, .1, ['#e04a4a', '#f2d23c', '#f2f0f0', '#d45aa0'][j]!, 0);
    }
  }
  t.getFrame().identity();
  if (mid) {
    box(sx - 3, sh + .8, sz - .8, 1.6, 1.0, 1.4, '#c4c6c4', 5);
    box(sx + 2.5, sh + .7, sz - 1.2, 2.2, .8, 1.0, '#c4c6c4', 5);
  }
  // Gas bottle cage beside the shop.
  if (mid) {
    const gx = sx - sa / 2 - .9, gz = sz + 1.4;
    box(gx, .9, gz, 1.2, 1.8, .7, '#9aa0a2', -1);
    box(gx, 1.82, gz, 1.3, .06, .8, steel);
    if (near) for (let j = 0; j < 4; j++) k.cyl(gx - .42 + j * .28, .45, gz + .37, .12, .12, .7, j % 2 ? '#6e8fa8' : '#c8c8c8', -1, 8);
  }

  // ——— Car wash: a long box with an open front, brushes inside, roll door at the back.
  const wx = 8.6, wz = -4.6, wa = 5.4, wb = 9, wh = 4.2;
  for (const s of [-1, 1]) {
    box(wx + s * (wa / 2 - .15), wh / 2, wz, .3, wh, wb, white, 0);
    if (mid) box(wx + s * (wa / 2 - .12), 2.2, wz, .1, 1.1, wb - 1, '#d9e8ee', 17);
  }
  box(wx, wh + .05, wz, wa + .1, .1, wb + .1, '#9a9c98', 5);
  k.fascia(wx, wh - .1, wz, wa + .3, wb + .3, .8, brand);
  box(wx, wh - .05, wz, wa, .1, wb, grey, 0);
  box(wx, wh / 2, wz - wb / 2 + .1, wa - .4, wh - .2, .1, '#b8bcbe', 5);
  if (mid) {
    box(wx, wh + .32, wz + wb / 2 + .16, wa + .32, .14, .02, stripe);
    box(wx, 3.5, wz + 1, wa - .7, .35, .5, steel, 5);
    for (const s of [-1, 1]) {
      box(wx + s * (wa / 2 - .5), 1.75, wz + 1, .2, 3.5, .3, steel, 5);
      k.cyl(wx + s * 1.25, 1.7, wz + 1, .42, .42, 3.0, s > 0 ? '#2f6db5' : '#c8302c', -1, near ? 10 : 6);
    }
    k.cyl(wx, 3.0, wz + 1, .38, .38, 3.6, '#2f6db5', -1, near ? 10 : 6, 0, Math.PI / 2);
    for (const s of [-1, 1]) box(wx + s * 1.2, .1, wz, .15, .08, wb - .4, yellow);
  }

  // ——— Canopy on slim columns: underside, fascia in the brand colour, stripe, downlights.
  const cx = -1, cz = 4.4, ca = 14.4, cb = 8.6, cy = 5.1;
  box(cx, cy + .35, cz, ca, .5, cb, '#b9bbb8', 5);
  k.fascia(cx, cy, cz, ca + .2, cb + .2, .95, brand);
  box(cx, cy - .04, cz, ca - .1, .06, cb - .1, '#eeeeea');
  if (mid) {
    for (const s of [-1, 1]) {
      box(cx, cy + .55, cz + s * (cb / 2 + .07), ca + .14, .14, .02, stripe);
      box(cx + s * (ca / 2 + .07), cy + .55, cz, .02, .14, cb + .14, stripe);
      box(cx, cy + .2, cz + s * (cb / 2 + .07), ca + .14, .08, .02, accent);
    }
    // Brand block: a raised panel on the front fascia, colours only.
    box(cx + ca / 2 - 2.2, cy + .45, cz + cb / 2 + .1, 2.4, 1.1, .12, white);
    box(cx + ca / 2 - 2.2, cy + .45, cz + cb / 2 + .17, 1.9, .65, .02, brand);
    box(cx + ca / 2 - 2.2, cy + .45, cz + cb / 2 + .19, 1.0, .2, .02, accent);
  }
  if (near) for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) box(cx - ca / 2 + 1.2 + i * (ca - 2.4) / 5, cy - .08, cz - cb / 2 + 1.1 + j * (cb - 2.2) / 3, .7, .03, .7, '#fffbe3');

  // ——— Three pump islands (along z): kerb, columns, dispensers, bollards, bins, towel boxes.
  const islands = [-5.4, -1, 3.4];
  for (const ix of islands) {
    box(ix, .16, cz, 1.3, .2, 5.4, grey, 0);
    if (mid) box(ix, .27, cz, 1.36, .02, 5.46, yellow);
    box(ix, cy / 2, cz, .3, cy, .3, '#c8ccce', 5);
    for (const s of [-1, 1]) {
      const z = cz + s * 1.35;
      box(ix, 1.2, z, .62, 1.9, .95, white, 5);
      box(ix, .55, z, .66, .5, .99, brand, 5);
      box(ix, 2.2, z, .66, .14, 1.0, brand, 5);
      if (mid) for (const q of [-1, 1]) {
        box(ix + q * .32, 1.5, z, .02, .42, .5, '#1d2a30');
        if (near) {
          box(ix + q * .32, 1.55, z, .03, .26, .4, '#7fe0b0');
          for (let n = 0; n < 3; n++) box(ix + q * .33, 1.05, z - .3 + n * .3, .06, .16, .08, ['#2d8a3e', dark, '#2f6db5'][n]!);
          k.bar(ix + q * .34, 1.0, z - .3, ix + q * .5, .45, z - .05, .03, .03, dark);
          k.bar(ix + q * .5, .45, z - .05, ix + q * .34, 1.0, z + .3, .03, .03, dark);
        }
      }
    }
    if (mid) {
      for (const s of [-1, 1]) {
        const z = cz + s * 2.55;
        k.cyl(ix, .65, z, .08, .08, .8, yellow, -1, 8);
        if (near) for (const y of [.55, .8]) k.cyl(ix, y, z, .085, .085, .06, dark, -1, 8);
      }
      if (near) {
        box(ix, .6, cz + .25, .35, .5, .3, '#5c6468');
        box(ix, .6, cz - .25, .3, .45, .25, brand, 5);
      }
    }
  }
  // Lane markings and arrows between the islands and to the exit.
  if (mid) {
    for (const x of [-3.2, 1.2]) {
      box(x, .07, cz + 6.3, .14, .02, 2.2, line);
      for (const s of [-1, 1]) k.bar(x, .075, cz + 5.0, x + s * .5, .075, cz + 5.6, .14, .02, line);
    }
    box(-1, .07, 10.2, 15, .02, .12, line);
    for (let j = 0; j < 4; j++) box(-6.6 + j * 2.4, .07, -1.55, 1.2, .02, .12, line);
    // Bays in front of the shop.
    for (let j = 0; j <= 2; j++) box(-7.8 + j * 2.6, .07, -1.9, .1, .02, 4.6, line);
  }

  // ——— Price pylon at the corner by the road.
  const px = 9.6, pz = 7.8, ph = 6.4;
  box(px, .3, pz, 1.8, .6, .9, grey, 0);
  box(px, ph / 2 + .3, pz, 1.5, ph, .45, white, 5);
  box(px, ph - .3, pz, 1.56, 1.4, .5, brand, 5);
  if (mid) {
    box(px, ph - .3, pz + .26, 1.1, .8, .02, white);
    box(px, ph - .3, pz + .28, .7, .4, .02, accent);
    const grades = ['#2d8a3e', '#1d1d1d', '#2f6db5'];
    for (let r = 0; r < 3; r++) {
      const y = ph - 1.6 - r * .85;
      box(px, y, pz + .24, 1.3, .7, .04, '#1a1d1e');
      box(px - .5, y, pz + .27, .22, .5, .02, grades[r]!);
      if (near) for (let d = 0; d < 3; d++) {
        const x = px - .2 + d * .28;
        // Seven-segment digits of a price (1.xx or 2.xx).
        const digit = d === 0 ? 1 + ((r + variant) % 3 === 1 ? 1 : 0) : Math.floor(rand() * 10);
        const on = SEGMENTS[digit]!;
        for (let q = 0; q < 7; q++) if (on.includes('abcdefg'[q]!)) {
          const [dx, dy, a, b] = SEGMENT_BOX[q]!;
          box(x + dx, y + dy, pz + .27, a, b, .02, '#ffc93a');
        }
        if (d === 0) box(x + .13, y - .2, pz + .27, .04, .04, .02, '#ffc93a');
      }
    }
  }

  // ——— Air and water post, waste bin, a vacuum column by the car wash.
  if (mid) {
    const ax = -10.4, az = 5.5;
    box(ax, .9, az, .45, 1.8, .35, '#2f6db5');
    box(ax, 1.4, az + .18, .32, .3, .02, '#e8eef2');
    if (near) {
      k.cyl(ax + .26, 1.1, az, .2, .2, .06, dark, -1, 10, 0, Math.PI / 2);
      box(ax - .4, .6, az + .5, .5, .5, .5, '#3b6e3b');
      box(4.6, .9, -1.2, .5, 1.8, .5, accent === '#ffffff' ? '#d33' : accent);
      k.bar(4.6, 1.7, -1.2, 5.3, 1.2, -.4, .05, .05, dark);
    }
  }
  // Cars: one at a pump, one in front of the shop (seeded types).
  const car = (x: number, z: number, ry: number, i: number) => props.push({ id: CARS[Math.floor(rand() * CARS.length)]!, x, y: .06, z, ry, seed: 201 + i * 13 + variant * 29 });
  car(-3.2, cz + .3, rand() < .5 ? 0 : Math.PI, 0);
  car(-6.5, -1.9, Math.PI, 1);
  if (variant % 2 === 0) car(1.2, cz - .4, 0, 2);
  props.push({ id: 'assets/vehicles/pedestrian', x: -4.4, y: .1, z: cz + 1.6, ry: Math.PI / 2, seed: 61 + variant });
  props.push({ id: 'assets/vehicles/pedestrian', x: -2.2, y: .1, z: -2.6, ry: .3, seed: 67 + variant });
}

export function industryRedesign(id: string, t: IndustryTools): boolean {
  const k = kitOf(t);
  const done = (() => {
    if (id === 'brickmill') return brickWorks(t, k), true;
    if (id === 'bunker' && t.form === 0) return bunkerHill(t, k), true;
    if (id === 'lift') return cableStation(t, k, t.form === 1), true;
    if (id === 'parking') return carPark(t, k), true;
    if (id === 'petrol') return fuelStation(t, k), true;
    return false;
  })();
  t.getFrame().identity();
  return done;
}
