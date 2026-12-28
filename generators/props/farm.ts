/**
 * Kind `farm-item`: the small things of Swiss farming that sit in meadows and yards. Forms:
 *
 *   round-bale    a round bale lying on its side, bare hay or wrapped in film (`wrapped: true`)
 *   square-bale   small (0.9 m) or big (2.4 m) square bales, single or stacked (`stack`)
 *   hay-rack      Heinzen: posts with pegs, bare or with hay draped over them
 *   trough        cattle trough: galvanised tub, concrete trough or a round tank
 *   feeding-rack  a round-bale feeder ring, or a timber hay crib with a roof
 *   salt-lick     a salt block on a post, or in a ground holder
 *   manure-heap   a concrete slab with low walls and a heap
 *   beehive       a stand of hive boxes, or a bee house with coloured fronts
 *   milk-churns   a few churns on a bench at the road
 *   woodpile      stacked split logs under a board roof, against a wall or free-standing
 *
 * Origin on the ground at the centre; long sides along X, fronts towards −Z.
 */
import * as THREE from 'three';
import type { Generator } from '../../core/generator.ts';
import { DEG, Kit } from './kit.ts';
import { churn } from './fixture.ts';

type Build = (k: Kit) => void;

const roundBale: Build = (k) => {
  const r = k.num('radiusM', 0.62);
  const w = k.num('widthM', 1.2);
  const wrapped = k.bool('wrapped', false);
  const body = wrapped
    ? k.paint('film', '#e6e8e3', { roughness: 0.35 })
    : k.surface('materials/ground/grass', 'hay', '#cfc480');
  // Lying on its side: axis along X. A slight squash where it sits.
  k.cylinder(body, r, r, w, 16, { y: r * 0.96, rz: 90 * DEG, sx: 0.96 });
  if (!wrapped) {
    const end = k.paint('ends', '#b9a967', { roughness: 1 });
    // 4 cm thick, sunk 3 cm into the body: the face shows 1 cm proud, no shared plane (z-fighting).
    for (const s of [-1, 1]) k.cylinder(end, r * 0.7, r * 0.7, 0.04, 12, { x: s * (w / 2 - 0.01), y: r * 0.96, rz: 90 * DEG, role: 'fine' });
  } else {
    // Overlapping film seams: two slightly bigger bands.
    for (const s of [-1, 1]) k.cylinder(body, r + 0.008, r + 0.008, 0.08, 16, { x: s * w * 0.3, y: r * 0.96, rz: 90 * DEG, sx: 0.96, role: 'fine' });
  }
};

const squareBale: Build = (k) => {
  const big = k.str('size', 'small') === 'big';
  const [l, w, h] = big ? [2.4, 1.2, 0.9] : [0.9, 0.46, 0.36];
  const hay = k.surface('materials/ground/grass', 'hay', '#cfc480');
  const twine = k.paint('twine', big ? '#d7c06a' : '#c98d3a');
  const layers = Math.max(1, k.int('layers', 1));
  const perLayer = Math.max(1, k.int('perLayer', 1));
  for (let y = 0; y < layers; y++) {
    for (let i = 0; i < perLayer; i++) {
      // Each layer turned crosswise on the one below, a few centimetres off.
      const turn = y % 2 === 1 && perLayer > 1;
      const x = turn ? 0 : (i - (perLayer - 1) / 2) * (w + 0.02);
      const z = turn ? (i - (perLayer - 1) / 2) * (w + 0.02) : 0;
      k.within({ x: x + k.r.range(-0.03, 0.03), y: y * h, z, ry: (turn ? 0 : 90 * DEG) + k.r.range(-0.04, 0.04) }, () => {
        k.block(hay, l, h, w, { role: y === layers - 1 || i === 0 ? 'main' : 'detail' });
        for (const s of [-1, 1]) k.box(twine, 0.02, h + 0.01, w + 0.01, { x: s * l * 0.25, y: h / 2, role: 'fine' });
      });
    }
  }
};

const hayRack: Build = (k) => {
  const style = k.str('style', 'line');
  const wood = k.timber('timber', 'palettes/architecture/aged');
  const loaded = k.bool('loaded', true);
  const hay = k.surface('materials/ground/grass', 'hay', '#cfc480');
  if (style === 'single') {
    // Heinze: one post with cross pegs, hay hung over it like a cloak.
    const h = 1.9;
    k.post(wood, 0.04, h, {}, 6);
    for (let i = 0; i < 3; i++) k.box(wood, 0.6, 0.03, 0.03, { y: 0.6 + i * 0.4, ry: i * 60 * DEG, role: 'detail' });
    if (loaded) {
      k.cylinder(hay, 0.12, 0.45, 1.4, 9, { y: 0.95 });
      k.cylinder(hay, 0.0, 0.14, 0.3, 7, { y: 1.8, role: 'detail' });
    }
    return;
  }
  // A line of posts with rails, hay draped as a long ridge.
  const length = k.num('lengthM', 6);
  const posts = Math.max(2, Math.round(length / 1.5) + 1);
  for (let i = 0; i < posts; i++) {
    const x = -length / 2 + (i * length) / (posts - 1);
    k.beam(wood, [x, 0, -0.35], [x, 1.6, 0], 0.06, 0.06, i % 2 ? 'detail' : 'main');
    k.beam(wood, [x, 0, 0.35], [x, 1.6, 0], 0.06, 0.06, 'detail');
  }
  for (const y of [0.6, 1.1, 1.55]) k.box(wood, length, 0.04, 0.04, { y, role: 'fine' });
  if (loaded) k.prism(hay, [[-0.5, 0], [0.5, 0], [0.05, 1.65], [-0.05, 1.65]], length - 0.1, { y: 0.2, ry: 90 * DEG });
};

const trough: Build = (k) => {
  const style = k.str('style', 'tub');
  const water = k.water();
  if (style === 'round') {
    const r = k.num('radiusM', 1.0);
    const tank = k.metal('body', '#8f989a');
    k.cylinder(tank, r, r, 0.6, 18, { y: 0.3 }, true);
    k.cylinder(tank, r, r, 0.02, 18, { y: 0.01, role: 'detail' });
    k.cylinder(water, r - 0.01, r - 0.01, 0.01, 18, { y: 0.52, role: 'detail' });
    k.post(k.metal('valve', '#4f5556'), 0.03, 0.8, { x: r - 0.1, role: 'fine' }, 6);
    return;
  }
  const length = k.num('lengthM', 2.0);
  const width = k.num('widthM', 0.6);
  const h = k.num('heightM', 0.55);
  const wallMat = style === 'concrete' ? k.stone('stone', '#b5b1a7') : k.metal('body', '#9aa3a5');
  const wall = style === 'concrete' ? 0.1 : 0.02;
  for (const s of [-1, 1]) {
    k.block(wallMat, length, h, wall, { z: s * (width / 2 - wall / 2) });
    k.block(wallMat, wall, h, width, { x: s * (length / 2 - wall / 2), role: 'detail' });
  }
  // Water kept 1 cm off the inner walls and the floor (no shared planes: z-fighting).
  k.block(water, length - 2 * wall - 0.02, h - 0.1, width - 2 * wall - 0.02, { y: 0.02 });
  if (style === 'tub') {
    // Rolled rim and a float valve box.
    for (const s of [-1, 1]) k.cylinder(wallMat, 0.02, 0.02, length, 6, { y: h, z: s * width / 2, rz: 90 * DEG, role: 'fine' });
    k.block(wallMat, 0.25, 0.2, width, { x: length / 2 - 0.15, y: h - 0.1, role: 'fine' });
  }
};

const feedingRack: Build = (k) => {
  if (k.str('style', 'ring') === 'ring') {
    const r = 1.0;
    const steel = k.metal('frame', '#7d8b86');
    for (const y of [0.35, 1.1]) k.torus(steel, r, 0.03, { y }, 18);
    const bars = k.lod === 0 ? 14 : 6;
    for (let i = 0; i < bars; i++) {
      const a = (i / bars) * Math.PI * 2;
      k.beam(steel, [Math.cos(a) * r, 0, Math.sin(a) * r], [Math.cos(a) * r, 1.1, Math.sin(a) * r], 0.03, 0.03, i % 2 ? 'fine' : 'detail');
    }
    k.cylinder(steel, r, r, 1.1, 10, { y: 0.55, role: 'coarse' }, true);
    const hay = k.surface('materials/ground/grass', 'hay', '#cfc480');
    k.cylinder(hay, 0.6, 0.62, 1.0, 12, { y: 0.5 });
    return;
  }
  // Timber hay crib: a V of slats under a little roof, a manger board below.
  const length = k.num('lengthM', 3);
  const wood = k.timber('timber', 'palettes/architecture/aged');
  for (const s of [-1, 1]) {
    k.block(wood, 0.1, 1.9, 0.1, { x: s * length / 2 });
    k.beam(wood, [s * length / 2, 0.6, 0], [s * length / 2, 1.5, -0.45], 0.06, 0.06, 'detail');
    k.beam(wood, [s * length / 2, 0.6, 0], [s * length / 2, 1.5, 0.45], 0.06, 0.06, 'detail');
  }
  const slats = k.lod === 0 ? Math.round(length / 0.15) : 0;
  for (let i = 0; i < slats; i++) {
    const x = -length / 2 + (i + 0.5) * (length / slats);
    for (const s of [-1, 1]) k.beam(wood, [x, 0.6, 0], [x, 1.5, s * 0.45], 0.025, 0.025, 'fine');
  }
  for (const s of [-1, 1]) k.box(wood, length, 0.9, 0.03, { y: 1.05, z: s * 0.22, rx: s * 26 * DEG, role: 'coarse' });
  k.box(wood, length, 0.3, 0.9, { y: 0.45, role: 'detail' });
  k.gableRoof(k.sheet('roof', 'palettes/architecture/metal'), length + 0.4, 1.3, 0.3, { y: 1.9 }, 0.03);
};

const saltLick: Build = (k) => {
  const salt = k.paint('salt', '#d9d2c4', { roughness: 0.9 });
  if (k.str('style', 'post') === 'post') {
    const wood = k.timber('timber', 'palettes/architecture/aged');
    k.post(wood, 0.07, 1.0, {}, 7);
    k.block(salt, 0.2, 0.12, 0.2, { y: 1.0, ry: 0.4 });
    k.box(k.metal('holder', '#5c6160'), 0.24, 0.04, 0.24, { y: 1.0, ry: 0.4, role: 'fine' });
  } else {
    k.block(k.metal('holder', '#5c6160'), 0.32, 0.12, 0.32, {});
    k.block(salt, 0.24, 0.1, 0.24, { y: 0.12 });
  }
};

const manureHeap: Build = (k) => {
  const w = k.num('widthM', 5);
  const d = k.num('depthM', 4);
  const slab = k.stone('stone', '#b2aea4');
  const dung = k.paint('dung', '#5a4535', { roughness: 1 });
  k.block(slab, w, 0.15, d, {});
  for (const s of [-1, 1]) k.block(slab, 0.2, 1.0, d, { x: s * (w / 2 - 0.1), y: 0.15, role: s < 0 ? 'main' : 'detail' });
  k.block(slab, w, 1.0, 0.2, { y: 0.15, z: d / 2 - 0.1, role: 'detail' });
  // The heap: a flattened lumpy dome.
  k.sphere(dung, 1, { y: 0.15, sx: w * 0.42, sy: 1.1, sz: d * 0.42 }, 10);
  for (let i = 0; i < 4; i++) k.lump(dung, 0.5, { x: k.r.range(-w * 0.3, w * 0.3), y: 0.7, z: k.r.range(-d * 0.25, d * 0.2), sy: 0.6, role: 'fine' });
};

/** A hive box with a lid and an entrance slot, in the current frame, facing −Z. */
function hive(k: Kit, colour: string, i: number): void {
  const body = k.paint(`hive${i}`, colour);
  k.block(body, 0.5, 0.5, 0.45, {});
  k.block(k.paint('lid', '#6b6f6c'), 0.56, 0.06, 0.51, { y: 0.5, role: 'detail' });
  k.box(k.paint('slot', '#262626'), 0.3, 0.03, 0.01, { y: 0.06, z: -0.226, role: 'fine' });
}

const beehive: Build = (k) => {
  const colours = ['#d7b14a', '#6f8fa8', '#b9573f', '#7e9a63', '#e7e1d0'];
  if (k.str('style', 'stand') === 'house') {
    // Bienenhaus: a timber shed whose front is a row of coloured hive fronts.
    const w = k.num('widthM', 3.2);
    const wood = k.timber();
    k.block(wood, w, 2.0, 1.6, {});
    k.gableRoof(k.surface('materials/roof/clay-tiles', 'roof', '#996d55'), w + 0.6, 2.2, 0.6, { y: 2.0 }, 0.05);
    const n = Math.max(3, Math.round(w / 0.45));
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < n; i++) {
        const c = k.paint(`front${(i + row) % colours.length}`, colours[(i * 2 + row) % colours.length]!);
        k.box(c, w / n - 0.05, 0.42, 0.02, { x: -w / 2 + (i + 0.5) * (w / n), y: 0.75 + row * 0.55, z: -0.81, role: 'detail' });
      }
    }
    return;
  }
  const n = Math.max(1, k.int('hives', 3));
  const wood = k.timber('timber', 'palettes/architecture/aged');
  const span = n * 0.6;
  k.box(wood, span + 0.1, 0.08, 0.6, { y: 0.4 });
  for (const s of [-1, 1]) k.block(wood, 0.08, 0.36, 0.5, { x: s * span / 2 });
  for (let i = 0; i < n; i++) {
    const storeys = 1 + Math.floor(k.r.next() * 2);
    k.within({ x: -span / 2 + 0.3 + i * 0.6, y: 0.44 }, () => {
      for (let s = 0; s < storeys; s++) k.within({ y: s * 0.5 }, () => hive(k, colours[(i + k.int('mix', 0)) % colours.length]!, i));
    });
  }
};

const milkChurns: Build = (k) => {
  const n = Math.max(1, k.int('count', 3));
  const metal = k.metal('churn', '#aab2b4');
  const bench = k.bool('bench', true);
  const wood = k.timber('timber', 'palettes/architecture/aged');
  const y = bench ? 0.5 : 0;
  if (bench) {
    k.box(wood, n * 0.42 + 0.2, 0.06, 0.5, { y: 0.47 });
    for (const s of [-1, 1]) k.block(wood, 0.08, 0.44, 0.45, { x: s * (n * 0.21), role: 'detail' });
  }
  for (let i = 0; i < n; i++) churn(k, metal, { x: (i - (n - 1) / 2) * 0.42, y, z: k.r.range(-0.05, 0.05) }, k.r.range(0.9, 1.05));
};

const woodpile: Build = (k) => {
  const length = k.num('lengthM', 3);
  const h = k.num('heightM', 1.5);
  const depth = k.num('depthM', 0.5);
  const wood = k.timber('logs', 'palettes/master/wood');
  const ends = k.paint('ends', '#c49a6c', { roughness: 0.95 });
  const board = k.timber('roof', 'palettes/architecture/aged');
  // Bearers on the ground, then rows of log ends facing −Z.
  for (const s of [-1, 1]) k.box(board, length, 0.08, 0.1, { y: 0.04, z: s * depth * 0.3, role: 'detail' });
  const r = 0.08;
  const rows = Math.floor((h - 0.1) / (r * 1.8));
  const perRow = Math.floor(length / (r * 2.05));
  if (k.lod === 0) {
    for (let row = 0; row < rows; row++) {
      for (let i = 0; i < perRow; i++) {
        const x = -length / 2 + r + i * r * 2.05 + (row % 2) * r * 0.5;
        if (x > length / 2 - r) continue;
        const rr = r * k.r.range(0.8, 1.1);
        // Split logs: 3-sided wedges or round billets.
        const sides = k.r.chance(0.5) ? 3 : 5;
        // A flat end face, turned to the front: 3 or 5 triangles per log.
        k.add(new THREE.CircleGeometry(rr, sides, k.r.range(0, 3)), ends, { x, y: 0.1 + r + row * r * 1.8, z: -depth / 2 - 0.005, ry: Math.PI, role: 'fine' });
      }
    }
  }
  k.block(wood, length, rows * r * 1.8, depth, { y: 0.08 });
  // A board roof on top, sloping back.
  if (k.bool('roof', true)) k.box(board, length + 0.2, 0.03, depth + 0.3, { y: 0.08 + rows * r * 1.8 + 0.06, rx: 8 * DEG, role: 'detail' });
  if (k.bool('freeStanding', false)) for (const s of [-1, 1]) k.block(board, 0.1, h + 0.1, 0.1, { x: s * (length / 2 + 0.05), role: 'detail' });
};

const FORMS: Record<string, Build> = {
  'round-bale': roundBale,
  'square-bale': squareBale,
  'hay-rack': hayRack,
  trough,
  'feeding-rack': feedingRack,
  'salt-lick': saltLick,
  'manure-heap': manureHeap,
  beehive,
  'milk-churns': milkChurns,
  woodpile,
};

export const farm: Generator = {
  kind: 'farm-item',
  build(entry, ctx) {
    const k = new Kit(entry, ctx);
    const form = FORMS[k.str('form', 'round-bale')];
    if (!form) throw new Error(`${entry.id}: unknown farm item form "${String(k.p.form)}"`);
    form(k);
    return k.finish();
  },
};
