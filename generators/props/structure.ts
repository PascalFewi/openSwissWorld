/**
 * Kind `prop-structure`: small structures one can walk into or that mark a place. Forms:
 *
 *   bus-shelter   glass and steel (`style: glass`) or a timber shelter (`style: timber`), open to −Z
 *   phone-booth   a glazed booth with a generic handset symbol
 *   wayside-cross timber cross with a little roof (`style: timber`) or an iron cross on a plinth
 *   shrine        Bildstock: a plastered pillar with a niche and a small tiled roof
 *   memorial      stone stele or obelisk with a plaque
 *   honesty-stall self-service stand at the road: table, roof, crates of produce, cash box
 *
 * Origin on the ground at the centre; front faces −Z.
 */
import type { Generator } from '../../core/generator.ts';
import { DEG, Kit } from './kit.ts';
import { drawPictogram } from './pictograms.ts';

type Build = (k: Kit) => void;

const busShelter: Build = (k) => {
  const w = k.num('widthM', 3.6);
  const d = k.num('depthM', 1.5);
  const h = k.num('heightM', 2.4);
  const style = k.str('style', 'glass');
  const timber = style === 'timber';
  const frame = timber ? k.timber() : k.metal('frame', '#5b6467');
  const panel = timber ? k.timber('boards', 'palettes/architecture/aged') : k.paint('glass', '#b9cbd0', { opacity: 0.35, roughness: 0.1, double: true });
  const roof = timber ? k.surface('materials/roof/clay-tiles', 'roof', '#996d55') : k.metal('roof', '#6f7a7e');
  // Posts at the corners.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.block(frame, 0.08, h, 0.08, { x: sx * (w / 2 - 0.05), z: sz * (d / 2 - 0.05), role: sz > 0 ? 'main' : 'detail' });
  // Back wall and one side wall.
  k.block(panel, w - 0.1, h - (timber ? 0.1 : 0.25), 0.03, { y: timber ? 0 : 0.2, z: d / 2 - 0.05 });
  k.block(panel, 0.03, h - (timber ? 0.1 : 0.25), d - 0.15, { x: -(w / 2 - 0.05), y: timber ? 0 : 0.2, role: 'detail' });
  if (timber) {
    k.gableRoof(roof, w + 0.5, d + 0.6, 0.55, { y: h, role: 'main' }, 0.06);
    k.box(frame, w + 0.1, 0.12, 0.12, { y: h, role: 'detail' });
  } else {
    // A thin flat roof falling to the back, with a fascia band.
    k.box(roof, w + 0.3, 0.08, d + 0.35, { y: h + 0.06, rx: -3 * DEG });
    k.box(k.paint('fascia', '#e2e3dd'), w + 0.3, 0.16, 0.03, { y: h + 0.06, z: -(d + 0.35) / 2, role: 'detail' });
    const plate = k.paint('sign', '#e2c348');
    k.box(plate, 0.34, 0.34, 0.02, { x: w / 2 - 0.3, y: h + 0.32, z: -(d + 0.35) / 2 + 0.02, role: 'detail' });
    drawPictogram(k, 'stop', [k.paint('ink', '#2f6b4a'), plate, plate], { x: w / 2 - 0.3, y: h + 0.32, z: -(d + 0.35) / 2 + 0.005, ry: Math.PI }, 0.28, 'fine');
  }
  // A bench along the back wall.
  const seat = timber ? frame : k.timber('seat', 'palettes/architecture/timber');
  k.box(seat, w * 0.6, 0.04, 0.36, { y: 0.46, z: d / 2 - 0.28, role: 'detail' });
  for (const s of [-1, 1]) k.block(frame, 0.05, 0.44, 0.3, { x: s * w * 0.27, z: d / 2 - 0.28, role: 'fine' });
};

const phoneBooth: Build = (k) => {
  const w = 1.0, h = 2.35;
  const frame = k.metal('frame', '#5f6b70');
  const glass = k.paint('glass', '#b9cbd0', { opacity: 0.35, roughness: 0.1, double: true });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.block(frame, 0.06, h, 0.06, { x: sx * (w / 2 - 0.03), z: sz * (w / 2 - 0.03) });
  for (const [x, z, ry] of [[0, w / 2 - 0.03, 0], [-(w / 2 - 0.03), 0, 90 * DEG], [w / 2 - 0.03, 0, 90 * DEG], [0, -(w / 2 - 0.03), 0]] as const) {
    k.box(glass, w - 0.08, h - 0.45, 0.012, { x, y: 0.15 + (h - 0.45) / 2, z, ry, role: 'detail' });
  }
  k.block(frame, w + 0.06, 0.22, w + 0.06, { y: h - 0.08 });
  const band = k.paint('band', '#e9e9e3');
  k.box(band, w - 0.2, 0.14, 0.01, { y: h + 0.03, z: -(w + 0.06) / 2 - 0.005, role: 'detail' });
  drawPictogram(k, 'phone', [k.paint('ink', '#34505f'), band, band], { y: h + 0.03, z: -(w + 0.06) / 2 - 0.011, ry: Math.PI }, 0.13, 'fine');
  k.block(k.paint('phone', '#2e3437'), 0.22, 0.32, 0.1, { y: 1.25, z: w / 2 - 0.1, role: 'fine' });
  k.block(frame, w, 0.05, w, { role: 'detail' });
};

const waysideCross: Build = (k) => {
  const style = k.str('style', 'timber');
  const h = k.num('heightM', 3.2);
  if (style === 'timber') {
    const wood = k.timber('timber', 'palettes/architecture/aged');
    k.block(k.stone(), 0.5, 0.3, 0.5, {});
    k.block(wood, 0.16, h - 0.3, 0.14, { y: 0.3 });
    k.box(wood, 1.3, 0.14, 0.12, { y: h - 0.75 });
    // Two boards as a little roof over the head of the cross.
    k.gableRoof(wood, 0.4, 1.6, 0.35, { y: h - 0.2, ry: 90 * DEG, role: 'detail' }, 0.03);
    k.box(k.metal('plate', '#a58d55'), 0.18, 0.24, 0.01, { y: h - 1.1, z: -0.075, role: 'fine' });
  } else {
    const iron = k.metal('iron', '#33383a');
    const stone = k.stone();
    k.block(stone, 0.7, 0.25, 0.5, {});
    k.cylinder(stone, 0.22, 0.28, 0.9, 4, { y: 0.7, ry: 45 * DEG });
    k.block(iron, 0.06, h - 1.15, 0.05, { y: 1.15 });
    k.box(iron, 0.7, 0.06, 0.05, { y: h - 0.55 });
    k.torus(iron, 0.14, 0.012, { y: h - 0.55, rx: 90 * DEG, role: 'fine' }, 12);
    k.sphere(k.metal('gilt', '#b79a55'), 0.04, { y: h + 0.02, role: 'fine' }, 6);
  }
};

const shrine: Build = (k) => {
  const w = k.num('widthM', 0.8);
  const h = k.num('heightM', 2.4);
  const wall = k.plaster('plaster', 'palettes/architecture/lime');
  k.block(k.stone(), w + 0.1, 0.25, w + 0.1, {});
  k.block(wall, w, h - 0.25, w, { y: 0.25 });
  // Niche: a dark recess with a painted panel, and a small grille.
  k.box(k.paint('niche', '#3c3631'), w * 0.5, 0.6, 0.02, { y: h - 0.65, z: -w / 2 - 0.005, role: 'detail' });
  k.box(k.paint('picture', '#7c8fa3'), w * 0.36, 0.42, 0.01, { y: h - 0.65, z: -w / 2 - 0.016, role: 'fine' });
  k.box(k.paint('candle', '#e7d9b4'), 0.05, 0.1, 0.05, { y: h - 0.92, z: -w / 2 - 0.03, role: 'fine' });
  const roof = k.surface('materials/roof/clay-tiles', 'roof', '#996d55');
  k.gableRoof(roof, w + 0.35, w + 0.4, 0.35, { y: h, ry: 90 * DEG }, 0.06);
  k.box(roof, 0.06, 0.35, w + 0.05, { y: h + 0.15, role: 'coarse' });
};

const memorial: Build = (k) => {
  const stone = k.stone('stone', 'palettes/architecture/base-stone');
  const bronze = k.metal('plaque', '#6f6a4a');
  k.block(stone, 1.1, 0.3, 0.6, {});
  if (k.str('style', 'stele') === 'obelisk') {
    const h = k.num('heightM', 3);
    k.block(stone, 0.6, 0.5, 0.6, { y: 0.3 });
    k.cylinder(stone, 0.18, 0.28, h, 4, { y: 0.8 + h / 2, ry: 45 * DEG });
    k.cylinder(stone, 0, 0.18, 0.25, 4, { y: 0.8 + h + 0.125, ry: 45 * DEG, role: 'detail' });
    k.box(bronze, 0.36, 0.28, 0.02, { y: 0.55, z: -0.31, role: 'detail' });
  } else {
    const h = k.num('heightM', 1.6);
    k.block(stone, 0.8, h, 0.25, { y: 0.3 });
    k.cylinder(stone, 0.4, 0.4, 0.25, 10, { y: 0.3 + h, rx: 90 * DEG, sz: 0.5, role: 'detail' });
    k.box(bronze, 0.5, 0.4, 0.02, { y: 0.3 + h * 0.6, z: -0.135, role: 'detail' });
  }
  if (k.bool('flowers', true)) {
    const leaves = k.paint('leaves', 'palettes/master/vegetation');
    for (let i = 0; i < 3; i++) k.lump(leaves, 0.12, { x: -0.3 + i * 0.3, y: 0.36, z: -0.45, sy: 0.6, role: 'fine' });
  }
};

const honestyStall: Build = (k) => {
  const w = k.num('widthM', 1.8);
  const wood = k.timber();
  const roof = k.surface('materials/timber/planks', 'roof', 'palettes/architecture/aged');
  // Table on four legs.
  k.box(wood, w, 0.05, 0.7, { y: 0.88 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.block(wood, 0.07, 0.86, 0.07, { x: sx * (w / 2 - 0.06), z: sz * 0.3, role: 'detail' });
  // Back posts carry a single-pitch roof.
  for (const sx of [-1, 1]) k.block(wood, 0.09, 2.1, 0.09, { x: sx * (w / 2 - 0.05), z: 0.4 });
  k.box(roof, w + 0.4, 0.05, 1.2, { y: 2.05, z: 0.05, rx: 12 * DEG });
  k.box(wood, w, 0.6, 0.03, { y: 1.2, z: 0.42, role: 'detail' });
  // Crates with produce, an egg box and the cash box.
  const crates = Math.max(1, k.int('crates', 3));
  const produce = ['#b8443a', '#cfa64f', '#8a5a3a', '#6c8a3f', '#e1d6b7'];
  for (let i = 0; i < crates; i++) {
    const x = -w / 2 + 0.3 + i * ((w - 0.6) / Math.max(1, crates - 1 || 1));
    k.block(wood, 0.4, 0.15, 0.3, { x, y: 0.905, z: -0.1, role: 'detail' });
    const c = k.paint(`produce${i}`, produce[(i + k.int('mix', 0)) % produce.length]!);
    for (let j = 0; j < 3; j++) k.lump(c, 0.07, { x: x - 0.12 + j * 0.12, y: 1.07, z: -0.1, role: 'fine' });
  }
  k.block(k.metal('cashbox', '#4e5a5e'), 0.2, 0.14, 0.14, { x: w / 2 - 0.2, y: 0.905, z: 0.2, role: 'detail' });
  const board = k.paint('board', '#f1ede1');
  k.box(board, 0.5, 0.34, 0.02, { y: 1.65, z: 0.4, role: 'detail' });
  drawPictogram(k, k.str('pictogram', 'basket'), [k.paint('ink', '#4f6c3f'), board, k.paint('accent', '#b8443a')], { y: 1.65, z: 0.388, ry: Math.PI }, 0.3, 'fine');
};

const FORMS: Record<string, Build> = {
  'bus-shelter': busShelter,
  'phone-booth': phoneBooth,
  'wayside-cross': waysideCross,
  shrine,
  memorial,
  'honesty-stall': honestyStall,
};

export const structure: Generator = {
  kind: 'prop-structure',
  build(entry, ctx) {
    const k = new Kit(entry, ctx);
    const form = FORMS[k.str('form', 'shrine')];
    if (!form) throw new Error(`${entry.id}: unknown structure form "${String(k.p.form)}"`);
    form(k);
    return k.finish();
  },
};
