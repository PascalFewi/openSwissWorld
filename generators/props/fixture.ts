/**
 * Kind `prop-fixture`: small things on a post or standing on the pavement. Forms:
 *
 *   pole-sign       bus stop pole: round post, square sign with a generic stop symbol, timetable case
 *   post-box        letter box, parcel lockers, farm mailbox (`style: letter | parcel | farm | churn`)
 *   bin             waste bin (`style: round | box`), dog-waste bin with bag dispenser (`dog`)
 *   bike-rack       hoops or a wheel rack, optionally with parked bikes
 *   bollard         steel, stone or timber
 *   hydrant         overground hydrant with two outlets
 *   flagpole        pole, ball and a waving flag (`flag.design`) or a hanging banner
 *   telescope       coin-operated viewpoint telescope on a pedestal
 *   info-board      two posts, a board with a generic map, optional roof
 *   parking-meter   post with a ticket machine head
 *   alphorn         an alphorn resting on its stand (a fun set piece)
 *   summit-marker   two posts and a board (the name is runtime text), optional cairn
 *   none            nothing: the default of the props and POI rules
 *
 * Front (sign faces, slots, doors) faces −Z; origin on the ground at the post.
 */
import * as THREE from 'three';
import type { Generator } from '../../core/generator.ts';
import { seedFor, rng } from '../../core/random.ts';
import { DEG, Kit, type Role } from './kit.ts';
import { drawPictogram, drawPictogramBothSides } from './pictograms.ts';

type Build = (k: Kit) => void;

const poleSign: Build = (k) => {
  const h = k.num('heightM', 2.7);
  const pole = k.metal('pole', '#8e9799');
  k.post(pole, 0.035, h, {}, 8);
  const plate = k.paint('sign', '#e2c348', { roughness: 0.5 });
  const ink = k.paint('ink', '#2f6b4a', { roughness: 0.5 });
  const size = k.num('signM', 0.42);
  k.box(plate, size, size, 0.02, { y: h - size / 2, z: -0.05 });
  drawPictogramBothSides(k, k.str('pictogram', 'stop'), [ink, plate, ink], { y: h - size / 2, z: -0.05 }, size * 0.8, 0.02, 'detail');
  if (k.bool('timetable', true)) {
    k.box(k.paint('case', '#e9e8e2'), 0.34, 0.48, 0.05, { y: 1.45, z: -0.06, role: 'detail' });
    k.box(k.paint('paper', '#f6f5ef'), 0.28, 0.4, 0.02, { y: 1.45, z: -0.09, role: 'fine' });
  }
};

/** A box with a rounded top in the current frame: the classic letter box. */
function letterBox(k: Kit): void {
  const body = k.paint('body', '#d6ab3d', { roughness: 0.45 });
  k.block(body, 0.4, 0.42, 0.28, { y: 0 });
  k.cylinder(body, 0.14, 0.14, 0.4, 10, { y: 0.42, rz: 90 * DEG, sx: 0.5 });
  k.box(k.paint('slot', '#2b2b2b'), 0.24, 0.025, 0.01, { y: 0.34, z: -0.145, role: 'fine' });
  k.box(k.paint('plate', '#efefe8'), 0.12, 0.06, 0.01, { y: 0.16, z: -0.145, role: 'fine' });
}

const postBox: Build = (k) => {
  const style = k.str('style', 'letter');
  if (style === 'letter') {
    const post = k.metal('post', '#646a6b');
    if (k.bool('onPost', true)) {
      k.block(post, 0.08, 0.95, 0.08, { z: 0.1 });
      k.within({ y: 0.95 }, () => letterBox(k));
    } else {
      k.block(k.paint('base', '#7b7e7d'), 0.44, 0.75, 0.32, {});
      k.within({ y: 0.75 }, () => letterBox(k));
    }
    return;
  }
  if (style === 'parcel') {
    const w = k.num('widthM', 1.8);
    const body = k.paint('body', '#d0ccc1', { roughness: 0.5 });
    const door = k.paint('door', '#8f9aa1', { roughness: 0.5 });
    k.block(body, w, 1.9, 0.6, {});
    k.box(k.paint('roof', '#5d6366'), w + 0.1, 0.06, 0.7, { y: 1.93, role: 'detail' });
    const cols = Math.max(2, Math.round(w / 0.45));
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < 4; r++) {
        const x = -w / 2 + (c + 0.5) * (w / cols);
        if (c === Math.floor(cols / 2) && r === 2) continue;
        k.box(door, w / cols - 0.03, 0.38, 0.01, { x, y: 0.2 + 0.21 + r * 0.42, z: -0.305, role: 'fine' });
      }
    }
    k.box(k.paint('screen', '#2a3236', { roughness: 0.2 }), 0.25, 0.18, 0.01, { x: -w / 2 + (Math.floor(cols / 2) + 0.5) * (w / cols), y: 1.25, z: -0.31, role: 'detail' });
    return;
  }
  // Farm mailboxes at the road: a timber box with a little roof, or an old milk churn.
  const wood = k.timber('timber', 'palettes/architecture/aged');
  k.block(wood, 0.1, 1.05, 0.1, {});
  if (style === 'churn') {
    churn(k, k.paint('body', '#a6aeb1'), { y: 1.05 }, 0.6);
    return;
  }
  k.block(k.paint('body', '#4f6c58'), 0.45, 0.32, 0.32, { y: 1.05 });
  k.gableRoof(wood, 0.55, 0.42, 0.12, { y: 1.37, ry: 90 * DEG, role: 'detail' });
  k.box(k.paint('slot', '#262626'), 0.22, 0.025, 0.01, { y: 1.28, z: -0.165, role: 'fine' });
};

/** A milk churn standing at the place, scaled (1 = a 40 l churn, 0.65 m tall). */
export function churn(k: Kit, material: THREE.Material, place: { x?: number; y?: number; z?: number; role?: Role }, scale = 1): void {
  k.within({ x: place.x, y: place.y, z: place.z, sx: scale, sy: scale, sz: scale }, () => {
    k.cylinder(material, 0.17, 0.17, 0.42, 10, { y: 0.21, role: place.role ?? 'main' });
    k.cylinder(material, 0.09, 0.17, 0.12, 10, { y: 0.48, role: 'detail' });
    k.cylinder(material, 0.09, 0.09, 0.08, 8, { y: 0.58, role: 'detail' });
    k.cylinder(material, 0.11, 0.11, 0.03, 8, { y: 0.635, role: 'fine' });
    for (const s of [-1, 1]) k.box(material, 0.02, 0.08, 0.06, { x: s * 0.1, y: 0.55, role: 'fine' });
  });
}

const bin: Build = (k) => {
  const style = k.str('style', 'round');
  const body = k.paint('body', '#3f5f50', { roughness: 0.5 });
  const post = k.metal('post', '#6a7071');
  if (style === 'round') {
    k.block(post, 0.06, 1.05, 0.06, { z: 0.22 });
    k.cylinder(body, 0.21, 0.19, 0.55, 12, { y: 0.65 }, true);
    k.cylinder(k.paint('lid', '#2f3133'), 0.22, 0.22, 0.04, 12, { y: 0.94, role: 'detail' });
    k.cylinder(body, 0.19, 0.19, 0.02, 12, { y: 0.38, role: 'detail' });
  } else if (style === 'box') {
    k.block(body, 0.5, 0.9, 0.45, {});
    k.box(k.paint('lid', '#2f3133'), 0.54, 0.05, 0.49, { y: 0.93, role: 'detail' });
    k.box(k.paint('slot', '#1f2122'), 0.3, 0.08, 0.01, { y: 0.78, z: -0.23, role: 'fine' });
  } else {
    // Dog-waste station: a small bin and a bag dispenser on one post, with a pictogram plate.
    k.block(post, 0.06, 1.4, 0.06, { z: 0.15 });
    k.block(body, 0.32, 0.42, 0.28, { y: 0.5 });
    k.box(k.paint('lid', '#2f3133'), 0.34, 0.04, 0.3, { y: 0.94, role: 'detail' });
    k.block(body, 0.2, 0.28, 0.12, { y: 1.05, z: 0.05 });
    const plate = k.paint('plate', '#f0efe8');
    k.box(plate, 0.18, 0.18, 0.01, { y: 1.2, z: -0.015, role: 'detail' });
  }
};

/** A simple parked bike in the current frame, along X, wheels on the ground. */
function bike(k: Kit, frame: THREE.Material): void {
  const tyre = k.paint('tyre', '#262626');
  for (const x of [-0.53, 0.53]) {
    k.torus(tyre, 0.33, 0.02, { x, y: 0.35, rx: 90 * DEG, role: 'fine' }, 14);
    // Further away a wheel is a thin disc.
    k.cylinder(tyre, 0.34, 0.34, 0.03, 8, { x, y: 0.35, rx: 90 * DEG, role: 'coarse' });
  }
  k.beam(frame, [-0.53, 0.35, 0], [0, 0.32, 0], 0.03, 0.03, 'fine');
  k.beam(frame, [0, 0.32, 0], [-0.12, 0.85, 0], 0.035, 0.035, 'fine');
  k.beam(frame, [-0.12, 0.8, 0], [0.42, 0.85, 0], 0.035, 0.035, 'detail');
  k.beam(frame, [0, 0.32, 0], [0.42, 0.82, 0], 0.04, 0.04, 'detail');
  k.beam(frame, [0.42, 0.9, 0], [0.53, 0.35, 0], 0.03, 0.03, 'fine');
  k.box(tyre, 0.22, 0.05, 0.1, { x: -0.13, y: 0.9, role: 'fine' });
  k.box(tyre, 0.04, 0.04, 0.5, { x: 0.4, y: 0.98, role: 'fine' });
}

const bikeRack: Build = (k) => {
  const places = Math.max(1, k.int('places', 5));
  const steel = k.metal('frame', '#8c9496');
  const spacing = 0.75;
  const width = (places - 1) * spacing;
  if (k.str('style', 'hoops') === 'hoops') {
    for (let i = 0; i < places; i++) {
      const x = -width / 2 + i * spacing;
      k.within({ x, ry: 90 * DEG }, () => {
        for (const s of [-1, 1]) k.block(steel, 0.05, 0.7, 0.05, { x: s * 0.3, role: 'fine' });
        k.box(steel, 0.65, 0.05, 0.05, { y: 0.72, role: 'fine' });
        // Further away each hoop is one thin panel.
        k.block(steel, 0.65, 0.745, 0.04, { role: 'coarse' });
      });
    }
  } else {
    k.box(steel, width + 0.4, 0.04, 0.04, { y: 0.32, z: 0.15 });
    k.box(steel, width + 0.4, 0.04, 0.04, { y: 0.05, z: -0.15 });
    for (let i = 0; i < places; i++) {
      const x = -width / 2 + i * spacing;
      for (const dx of [-0.04, 0.04]) k.beam(steel, [x + dx, 0.05, -0.15], [x + dx, 0.32, 0.15], 0.02, 0.02, 'fine');
    }
    for (const s of [-1, 1]) k.block(steel, 0.04, 0.34, 0.36, { x: s * (width / 2 + 0.2) });
  }
  const bikes = Math.min(places, Math.max(0, k.int('bikes', 0)));
  const colours = ['#3e5c7a', '#8a3b32', '#2f3436', '#c2b9a3', '#46624b'];
  const r = rng(seedFor(k.seed, 'bikes'));
  const free = Array.from({ length: places }, (_, i) => i);
  for (let i = 0; i < bikes; i++) {
    // Each bike gets its own slot, so two bikes never fill the same space (z-fighting).
    const slot = free.splice(r.int(free.length), 1)[0]!;
    const frame = k.paint(`bike${i}`, colours[r.int(colours.length)]!);
    k.within({ x: -width / 2 + slot * spacing + 0.15, z: 0.1, ry: 90 * DEG }, () => bike(k, frame));
  }
};

const bollard: Build = (k) => {
  const style = k.str('style', 'steel');
  const h = k.num('heightM', 0.9);
  if (style === 'stone') {
    const stone = k.stone();
    k.cylinder(stone, 0.13, 0.18, h, 4, { y: h / 2, ry: 45 * DEG });
    k.cylinder(stone, 0.0, 0.13, 0.12, 4, { y: h + 0.06, ry: 45 * DEG, role: 'detail' });
  } else if (style === 'timber') {
    k.post(k.timber(), 0.08, h, {}, 8);
  } else {
    const steel = k.metal('body', '#4a5152');
    k.post(steel, 0.07, h, {}, 10);
    k.sphere(steel, 0.07, { y: h, sy: 0.5, role: 'detail' }, 8);
    k.cylinder(k.paint('band', '#e8e6de', { roughness: 0.3 }), 0.082, 0.082, 0.06, 10, { y: h - 0.12, role: 'fine' });
  }
};

const hydrant: Build = (k) => {
  const body = k.paint('body', '#b8463a', { roughness: 0.5 });
  const cap = k.paint('cap', '#a63f35', { roughness: 0.5 });
  const h = k.num('heightM', 0.95);
  k.cylinder(body, 0.11, 0.13, 0.1, 10, { y: 0.05 });
  k.cylinder(body, 0.09, 0.1, h - 0.15, 10, { y: 0.1 + (h - 0.15) / 2 });
  k.sphere(cap, 0.11, { y: h - 0.05, sy: 0.7 }, 10);
  k.cylinder(cap, 0.025, 0.025, 0.06, 6, { y: h + 0.04, role: 'fine' });
  for (const s of [-1, 1]) k.cylinder(cap, 0.045, 0.045, 0.1, 8, { x: s * 0.13, y: h - 0.25, rz: 90 * DEG, role: 'detail' });
  k.cylinder(cap, 0.055, 0.055, 0.08, 8, { y: h - 0.35, z: -0.12, rx: 90 * DEG, role: 'fine' });
};

// ── Flags ──────────────────────────────────────────────────────────────────

/** A cloth strip x0…x1 × y0…y1 of a flag of width w, waving in Z, offset by eps. */
function cloth(x0: number, x1: number, y0: number, y1: number, w: number, wave: (u: number) => number, eps: number, segments: number): THREE.BufferGeometry {
  const n = Math.max(1, Math.ceil((segments * (x1 - x0)) / w));
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const z = wave(x / w) + eps;
    pos.push(x, y0, z, x, y1, z);
    uv.push(x / w, 0, x / w, 1);
    if (i > 0) {
      const a = 2 * (i - 1);
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Rectangles of a flag design, in flag units (0…1 across, 0…1 up), drawn in the charge colour. */
const DESIGNS: Record<string, Array<[number, number, number, number]>> = {
  plain: [],
  // Square flag with a free-standing white cross: arms 6/32 wide, 20/32 across.
  swiss: [[6 / 32, 26 / 32, 13 / 32, 19 / 32], [13 / 32, 19 / 32, 6 / 32, 26 / 32]],
  'split-h': [[0, 1, 0, 0.5]],
  'split-v': [[0.5, 1, 0, 1]],
  quarters: [[0.5, 1, 0.5, 1], [0, 0.5, 0, 0.5]],
  'band-h': [[0, 1, 1 / 3, 2 / 3]],
  'band-v': [[1 / 3, 2 / 3, 0, 1]],
  'cross-full': [[0, 1, 0.4, 0.6], [0.4, 0.6, 0, 1]],
};

function flag(k: Kit, poleH: number): void {
  const spec = (k.p.flag as Record<string, unknown> | undefined) ?? {};
  const design = typeof spec.design === 'string' ? spec.design : 'swiss';
  const w = Number(spec.widthM) || 1.5;
  const h = Number(spec.heightM) || (design === 'swiss' ? w : w * 0.66);
  const field = k.paint('field', '#c9322b', { double: true, roughness: 0.85 });
  const charge = k.paint('charge', '#f4f2ea', { double: true, roughness: 0.85 });
  const phase = rng(seedFor(k.seed, 'flag')).range(0, Math.PI * 2);
  const amp = Number(spec.waveM ?? 0.08);
  const wave = (u: number) => amp * Math.sin(u * 5 + phase) * u;
  const segs = k.lod === 0 ? 10 : k.lod === 1 ? 4 : 1;
  const top = poleH - 0.12;
  const y0 = top - h;
  k.add(cloth(0.06, w + 0.06, y0, top, w, wave, 0, segs), field, { role: 'main', far: false });
  for (const [ux0, ux1, uy0, uy1] of DESIGNS[design] ?? []) {
    for (const eps of [0.01, -0.01]) {
      k.add(cloth(0.06 + ux0 * w, 0.06 + ux1 * w, y0 + uy0 * h, y0 + uy1 * h, w, wave, eps, segs), charge, { role: 'detail', far: false });
    }
  }
}

/** A long banner hanging from a crossbar at the top of the pole (municipal style). */
function banner(k: Kit, poleH: number, pole: THREE.Material): void {
  const w = k.num('bannerWidthM', 0.8);
  const h = k.num('bannerLengthM', 3.2);
  const field = k.paint('field', '#c9322b', { double: true, roughness: 0.85 });
  const charge = k.paint('charge', '#f4f2ea', { double: true, roughness: 0.85 });
  k.box(pole, w + 0.1, 0.04, 0.04, { x: w / 2, y: poleH - 0.15, role: 'detail' });
  k.plane(field, w, h, { x: w / 2 + 0.04, y: poleH - 0.17 - h / 2, z: 0.03, far: false });
  for (const eps of [0.042, 0.018]) k.plane(charge, w / 3, h, { x: w / 2 + 0.04, y: poleH - 0.17 - h / 2, z: eps, role: 'detail', far: false });
}

const flagpole: Build = (k) => {
  const h = k.num('heightM', 7);
  const pole = k.paint('pole', '#eeeeea', { roughness: 0.4 });
  k.cylinder(pole, 0.035, 0.06, h, 8, { y: h / 2 });
  k.sphere(k.metal('ball', '#b9a25e'), 0.06, { y: h + 0.05, role: 'detail' }, 8);
  k.cylinder(k.stone('stone', 'palettes/master/stone'), 0.22, 0.25, 0.15, 8, { y: 0.075, role: 'detail' });
  const kind = k.str('flagType', 'flag');
  if (kind === 'banner') banner(k, h, pole);
  else if (kind === 'flag') flag(k, h);
};

const telescope: Build = (k) => {
  const metal = k.metal('body', '#3f5a62');
  k.block(k.metal('base', '#575d5f'), 0.35, 0.05, 0.35, {});
  k.cylinder(metal, 0.06, 0.08, 1.1, 8, { y: 0.6 });
  k.within({ y: 1.25, rx: 8 * DEG }, () => {
    k.block(metal, 0.3, 0.32, 0.38, { y: -0.12 });
    k.cylinder(metal, 0.09, 0.11, 0.55, 10, { z: -0.35, rx: 90 * DEG });
    for (const s of [-1, 1]) k.cylinder(k.paint('eyepiece', '#1f2224'), 0.04, 0.04, 0.12, 6, { x: s * 0.07, z: 0.24, rx: 90 * DEG, role: 'fine' });
    k.box(k.paint('coin', '#b9a25e'), 0.08, 0.05, 0.01, { x: 0.155, y: -0.05, rz: 90 * DEG, ry: 90 * DEG, role: 'fine' });
  });
};

const infoBoard: Build = (k) => {
  const w = k.num('widthM', 1.4);
  const h = k.num('boardHeightM', 1.0);
  const bottom = 0.75;
  const wood = k.timber();
  for (const s of [-1, 1]) k.block(wood, 0.1, bottom + h + 0.2, 0.1, { x: s * (w / 2 + 0.05), z: 0.06 });
  k.box(wood, w + 0.04, h + 0.04, 0.04, { y: bottom + h / 2 });
  // A generic map: green ground, a blue lake, a few roads, an info symbol. No real place.
  // Layers step forward 1 cm each (no shared planes: z-fighting); each slab reaches back into the
  // board. The cross road is split around the main road so the two never overlap.
  const roadY0 = -h * 0.4, roadY1 = h * 0.2;
  const face: [number, string, number, number, number, number, number][] = [
    [0, '#dfe4cf', 0, 0, w - 0.08, h - 0.08, 0.025],
    [1, '#a9c49a', -w * 0.18, -h * 0.12, w * 0.45, h * 0.5, 0.035],
    [2, '#8bb4c4', w * 0.2, h * 0.15, w * 0.3, h * 0.25, 0.035],
    [3, '#d1553f', -w * 0.05, 0, w * 0.8, 0.02, 0.045],
    [4, '#d1553f', w * 0.1, (roadY0 - 0.01) / 2, 0.02, -0.01 - roadY0, 0.045],
    [4, '#d1553f', w * 0.1, (roadY1 + 0.01) / 2, 0.02, roadY1 - 0.01, 0.045],
  ];
  for (const [i, colour, x, y, fw, fh, front] of face) {
    // Backs end at different depths inside the board, so they share no plane either.
    const back = (front - 0.035) / 2;
    k.box(k.paint(`map${i}`, colour, { roughness: 0.7 }), fw, fh, front + back, { x, y: bottom + h / 2 + y, z: (back - front) / 2, role: i === 0 ? 'detail' : 'fine' });
  }
  const ink = k.paint('ink', '#f4f2ea');
  const disc = k.paint('symbol', '#2f5c86');
  k.cylinder(disc, 0.09, 0.09, 0.02, 12, { x: -w / 2 + 0.15, y: bottom + h - 0.15, z: -0.032, rx: 90 * DEG, role: 'fine' });
  drawPictogram(k, 'info', [ink, disc, ink], { x: -w / 2 + 0.15, y: bottom + h - 0.15, z: -0.045, ry: Math.PI }, 0.15, 'fine');
  if (k.bool('roof', true)) k.gableRoof(wood, w + 0.4, 0.5, 0.18, { y: bottom + h + 0.2, role: 'detail' });
};

const parkingMeter: Build = (k) => {
  const body = k.paint('body', '#5d6a72', { roughness: 0.45 });
  k.block(k.metal('post', '#6a7071'), 0.09, 1.0, 0.09, {});
  k.block(body, 0.3, 0.55, 0.22, { y: 1.0 });
  k.box(k.paint('screen', '#24303a', { roughness: 0.2 }), 0.18, 0.1, 0.02, { y: 1.38, z: -0.11, role: 'detail' });
  const plate = k.paint('plate', '#2f5c86');
  k.box(plate, 0.16, 0.16, 0.02, { y: 1.18, z: -0.11, role: 'detail' });
  drawPictogram(k, 'parking', [k.paint('ink', '#f4f2ea'), plate, plate], { y: 1.18, z: -0.121, ry: Math.PI }, 0.13, 'fine');
};

const alphorn: Build = (k) => {
  const wood = k.timber('timber', '#9a6a40');
  const band = k.paint('band', '#3a2c24');
  const length = k.num('lengthM', 3.4);
  const rise = 4 * DEG;
  // Tube from the mouthpiece (raised, at +X) down to the bell resting on the ground (−X).
  k.within({ y: 0.42, rz: -rise }, () => {
    k.cylinder(wood, 0.018, 0.06, length, 10, { x: -0.1, rz: 90 * DEG });
    for (const t of [0.2, 0.45, 0.7]) k.cylinder(band, 0.035 + 0.02 * t, 0.035 + 0.02 * t, 0.04, 8, { x: length / 2 - 0.1 - t * length, rz: 90 * DEG, role: 'fine' });
  });
  // The bell turns up at the end.
  k.cylinder(wood, 0.16, 0.06, 0.32, 12, { x: -length / 2 - 0.25, y: 0.3, rz: 40 * DEG });
  k.cylinder(k.paint('bellInside', '#3d2a1f'), 0.14, 0.14, 0.01, 12, { x: -length / 2 - 0.36, y: 0.43, rz: 40 * DEG, role: 'fine' });
  // Stand: a little forked support near the mouthpiece.
  k.beam(wood, [length / 2 - 0.4, 0, -0.08], [length / 2 - 0.4, 0.55, 0], 0.03, 0.03, 'detail');
  k.beam(wood, [length / 2 - 0.4, 0, 0.08], [length / 2 - 0.4, 0.55, 0], 0.03, 0.03, 'detail');
};

const summitMarker: Build = (k) => {
  const w = k.num('widthM', 1.6);
  const h = k.num('heightM', 2.4);
  const wood = k.timber('timber', 'palettes/architecture/aged');
  const board = k.paint('board', '#f1ede1', { roughness: 0.6 });
  const edge = k.paint('edge', '#7d4a33');
  for (const s of [-1, 1]) k.block(wood, 0.14, h, 0.14, { x: s * (w / 2 - 0.1) });
  k.box(edge, w + 0.08, 0.62, 0.05, { y: h - 0.45 });
  k.box(board, w - 0.04, 0.52, 0.01, { y: h - 0.45, z: -0.03, role: 'detail' });
  // Name line and elevation plate are runtime text: here only the blank fields.
  k.box(k.paint('plate', '#2f4f6b'), 0.5, 0.16, 0.02, { y: h - 0.95, z: -0.02, role: 'detail' });
  k.gableRoof(wood, w + 0.3, 0.35, 0.12, { y: h, role: 'detail' });
  if (k.bool('cairn', false)) {
    const stone = k.stone('stone', 'palettes/master/stone');
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      const y = i < 5 ? 0.15 : 0.42;
      const rr = i < 5 ? 0.35 : 0.12;
      k.lump(stone, i < 5 ? 0.24 : 0.2, { x: w / 2 + 0.7 + Math.cos(a) * rr, y, z: Math.sin(a) * rr, sy: 0.7, role: 'detail' });
    }
    k.cylinder(stone, 0.2, 0.5, 0.7, 6, { x: w / 2 + 0.7, y: 0.35, role: 'coarse' });
  }
};

const FORMS: Record<string, Build> = {
  'pole-sign': poleSign,
  'post-box': postBox,
  bin,
  'bike-rack': bikeRack,
  bollard,
  hydrant,
  flagpole,
  telescope,
  'info-board': infoBoard,
  'parking-meter': parkingMeter,
  alphorn,
  'summit-marker': summitMarker,
  // The rules default: a point no rule knows gets nothing visible.
  none: () => {},
};

export const fixture: Generator = {
  kind: 'prop-fixture',
  build(entry, ctx) {
    const k = new Kit(entry, ctx);
    const form = FORMS[k.str('form', 'bollard')];
    if (!form) throw new Error(`${entry.id}: unknown fixture form "${String(k.p.form)}"`);
    form(k);
    return k.finish();
  },
};
