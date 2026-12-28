/**
 * Kind `prop-furniture`: things to sit at, play on and keep in a garden. One generator, several
 * forms (`form:` in the YAML): bench, log-bench, picnic-table, fire-pit, garden-set, parasol,
 * trampoline, swing, slide, seesaw, sandpit, laundry-line, gnome, flower-box.
 *
 * Conventions: metres, origin on the ground, the front (where one sits or looks) faces −Z.
 */
import type { Generator } from '../../core/generator.ts';
import { DEG, Kit } from './kit.ts';

type Build = (k: Kit) => void;

/** A bench: slatted seat, optional backrest and armrests, timber, steel or cast legs. */
const bench: Build = (k) => {
  const length = k.num('lengthM', 1.8);
  const seatH = k.num('seatHeightM', 0.45);
  const depth = k.num('depthM', 0.42);
  const slats = Math.max(1, k.int('slats', 3));
  const legs = k.str('legs', 'timber');
  const wood = k.timber();
  const frame = legs === 'timber' ? wood : k.metal('frame', '#3d4a45');
  const slatW = depth / slats;
  for (let i = 0; i < slats; i++) {
    k.box(wood, length, 0.04, slatW - 0.015, { y: seatH, z: -depth / 2 + slatW * (i + 0.5), role: i === 0 || i === slats - 1 ? 'main' : 'detail' });
  }
  const legX = length / 2 - Math.min(0.2, length * 0.12);
  const back = k.bool('backrest', true);
  for (const s of [-1, 1]) {
    const x = s * legX;
    if (legs === 'timber') {
      k.block(frame, 0.07, seatH - 0.02, 0.07, { x, z: -depth / 2 + 0.06 });
      k.block(frame, 0.07, back ? seatH + 0.4 : seatH - 0.02, 0.07, { x, z: depth / 2 - 0.06, role: 'detail' });
      k.box(frame, 0.06, 0.06, depth, { x, y: seatH - 0.06, role: 'detail' });
    } else {
      // A side frame: two splayed legs and a rail, painted or cast.
      const w = legs === 'cast' ? 0.06 : 0.04;
      k.beam(frame, [x, 0, -depth / 2 - 0.02], [x, seatH - 0.02, -depth / 2 + 0.08], w, 0.05);
      k.beam(frame, [x, 0, depth / 2 + 0.02], [x, seatH - 0.02, depth / 2 - 0.08], w, 0.05, 'detail');
      k.box(frame, 0.05, 0.05, depth + 0.04, { x, y: seatH - 0.05, role: 'detail' });
      if (back) k.beam(frame, [x, seatH - 0.04, depth / 2 - 0.04], [x, seatH + 0.42, depth / 2 + 0.06], w, 0.05, 'detail');
    }
    if (k.bool('armrests', false)) {
      k.box(legs === 'timber' ? wood : frame, 0.06, 0.04, depth * 0.85, { x: s * (legX + 0.05), y: seatH + 0.22, role: 'detail' });
      k.block(legs === 'timber' ? wood : frame, 0.04, 0.22, 0.04, { x: s * (legX + 0.05), y: seatH, z: -depth / 2 + 0.08, role: 'fine' });
    }
  }
  if (back) {
    const boards = Math.max(1, k.int('backSlats', 2));
    for (let i = 0; i < boards; i++) {
      k.box(wood, length, 0.11, 0.03, { y: seatH + 0.16 + i * 0.15, z: depth / 2 - 0.02 + i * 0.03, rx: -12 * DEG, role: i === 0 ? 'main' : 'detail' });
    }
  }
};

/** A rustic bench: a half log or a thick plank on two stumps or stones. */
const logBench: Build = (k) => {
  const length = k.num('lengthM', 2.0);
  const seatH = k.num('seatHeightM', 0.44);
  const r = k.num('logRadiusM', 0.17);
  const wood = k.timber();
  const support = k.str('legs', 'stump');
  const seg = k.segments(10, 5);
  // Half log, flat side up.
  k.cylinder(wood, r, r, length, seg, { y: seatH - r * 0.55, rz: 90 * DEG, sx: 0.55 });
  for (const s of [-1, 1]) {
    const x = s * (length / 2 - 0.25);
    if (support === 'stone') k.lump(k.stone(), 0.24, { x, y: 0.12, sy: (seatH - 0.08) / 0.48, sz: 0.8 });
    else k.post(wood, 0.16, seatH - r * 1.0, { x }, 9);
  }
  if (k.bool('backrest', false)) {
    for (const s of [-1, 1]) k.block(wood, 0.08, seatH + 0.42, 0.08, { x: s * (length / 2 - 0.25), z: r + 0.05, role: 'detail' });
    k.box(wood, length, 0.16, 0.05, { y: seatH + 0.3, z: r + 0.08, rx: -10 * DEG, role: 'detail' });
  }
};

/** Picnic table with fixed benches on A-frame legs. */
const picnicTable: Build = (k) => {
  const length = k.num('lengthM', 2.0);
  const wood = k.timber();
  const topH = 0.76, seatH = 0.45, topD = 0.72, benchZ = 0.62;
  const boards = k.lod === 0 ? 4 : 1;
  for (let i = 0; i < boards; i++) k.box(wood, length, 0.045, topD / boards - 0.012, { y: topH, z: -topD / 2 + (topD / boards) * (i + 0.5) });
  for (const s of [-1, 1]) k.box(wood, length, 0.045, 0.28, { y: seatH, z: s * benchZ });
  for (const s of [-1, 1]) {
    const x = s * (length / 2 - 0.3);
    k.beam(wood, [x, 0, -0.75], [x, topH - 0.03, -0.12], 0.07, 0.11);
    k.beam(wood, [x, 0, 0.75], [x, topH - 0.03, 0.12], 0.07, 0.11, 'detail');
    k.box(wood, 0.07, 0.08, benchZ * 2 + 0.3, { x, y: seatH - 0.06, role: 'detail' });
  }
  k.box(wood, length - 0.6, 0.07, 0.07, { y: seatH - 0.06, role: 'fine' });
};

/** Fire pit: a ring of stones or a steel bowl, ash in the middle, a grate on two posts. */
const firePit: Build = (k) => {
  const r = k.num('radiusM', 0.65);
  const ash = k.paint('ash', '#4b4541', { roughness: 1 });
  if (k.str('style', 'stone-ring') === 'steel-bowl') {
    const steel = k.metal('frame', '#3b3a38');
    k.cylinder(steel, r, r * 0.6, 0.3, 14, { y: 0.45 }, true);
    k.cylinder(steel, r * 0.6, r * 0.6, 0.02, 14, { y: 0.31 });
    k.post(steel, 0.05, 0.3, {}, 6);
  } else {
    const stone = k.stone('stone', 'palettes/master/stone');
    const n = k.lod === 0 ? 11 : k.lod === 1 ? 7 : 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + k.r.range(-0.1, 0.1);
      k.lump(stone, k.r.range(0.13, 0.18), { x: Math.cos(a) * r, y: 0.08, z: Math.sin(a) * r, sy: 0.7, ry: a, role: 'detail' });
    }
    k.cylinder(stone, r + 0.15, r + 0.2, 0.16, 12, { y: 0.08, role: 'coarse' });
    k.cylinder(ash, r - 0.05, r - 0.05, 0.03, 12, { y: 0.02 });
  }
  if (k.bool('grate', true)) {
    const steel = k.metal('grate', '#2f3033');
    for (const s of [-1, 1]) k.block(steel, 0.04, 0.75, 0.04, { x: s * (r + 0.1), role: 'detail' });
    k.box(steel, 0.5, 0.015, 0.4, { x: -r * 0.2, y: 0.55, role: 'fine' });
  }
};

/** A chair (seat, back, four legs) in the current frame, facing −Z. */
function chair(k: Kit, material: ReturnType<Kit['paint']>): void {
  k.box(material, 0.44, 0.04, 0.42, { y: 0.45 });
  k.box(material, 0.44, 0.42, 0.035, { y: 0.68, z: 0.21, rx: -8 * DEG, role: 'detail' });
  for (const x of [-0.19, 0.19]) for (const z of [-0.18, 0.18]) k.block(material, 0.035, 0.44, 0.035, { x, z, role: 'fine' });
  // Further away the four legs become one block.
  k.block(material, 0.36, 0.43, 0.34, { role: 'coarse' });
}

/** Garden table with chairs: plastic, painted metal or timber. */
const gardenSet: Build = (k) => {
  const style = k.str('style', 'plastic');
  const mat = style === 'timber' ? k.timber() : k.paint('frame', '#f0efe8', { roughness: 0.5 });
  const top = style === 'timber' ? mat : k.paint('top', '#f0efe8', { roughness: 0.5 });
  const r = 0.45;
  if (k.bool('round', true)) {
    k.cylinder(top, r, r, 0.035, 16, { y: 0.72 });
    k.post(mat, 0.03, 0.7, {}, 6);
    k.cylinder(mat, 0.25, 0.25, 0.03, 10, { y: 0.015, role: 'detail' });
  } else {
    k.box(top, 1.2, 0.04, 0.8, { y: 0.72 });
    for (const x of [-0.55, 0.55]) for (const z of [-0.35, 0.35]) k.block(mat, 0.05, 0.7, 0.05, { x, z, role: 'detail' });
  }
  const seats = Math.max(1, k.int('seats', 4));
  for (let i = 0; i < seats; i++) {
    const a = (i / seats) * Math.PI * 2 + k.r.range(-0.15, 0.15);
    const d = 0.78;
    // Each chair faces the table.
    k.within({ x: Math.sin(a) * d, z: -Math.cos(a) * d, ry: -a + Math.PI, role: 'detail' }, () => chair(k, mat));
  }
};

/** Garden parasol: a pole, an eight-sided canopy and a base. */
const parasol: Build = (k) => {
  const r = k.num('radiusM', 1.4);
  const h = k.num('heightM', 2.4);
  const cloth = k.paint('cloth', '#d8cfb4', { roughness: 0.9, double: true });
  const pole = k.paint('pole', '#d9d4c5');
  k.post(pole, 0.025, h, {}, 6);
  k.cylinder(cloth, 0.03, r, 0.38, 8, { y: h - 0.19 }, true);
  k.cylinder(cloth, r, r, 0.12, 8, { y: h - 0.44, role: 'detail' }, true);
  k.cylinder(k.paint('base', '#6d6d6a'), 0.25, 0.28, 0.1, 10, { y: 0.05 });
};

/** Trampoline: a round frame on legs, a dark mat, a padded rim and an optional net. */
const trampoline: Build = (k) => {
  const r = k.num('radiusM', 1.7);
  const h = 0.85;
  const frame = k.metal('frame', '#8f979a');
  const pad = k.paint('pad', '#3d6b4e');
  k.cylinder(k.paint('mat', '#232526', { roughness: 0.9 }), r - 0.12, r - 0.12, 0.02, 20, { y: h });
  k.torus(pad, r - 0.05, 0.09, { y: h + 0.02 }, 22);
  const legs = 6;
  for (let i = 0; i < legs; i++) {
    const a = (i / legs) * Math.PI * 2;
    k.beam(frame, [Math.cos(a) * (r - 0.05), 0, Math.sin(a) * (r - 0.05)], [Math.cos(a) * (r - 0.05), h, Math.sin(a) * (r - 0.05)], 0.04, 0.04, i % 2 ? 'detail' : 'main');
  }
  if (k.bool('net', true)) {
    const net = k.paint('net', '#2c2f31', { opacity: 0.35, double: true });
    k.cylinder(net, r - 0.05, r - 0.05, 1.7, 20, { y: h + 0.9, role: 'detail', far: false }, true);
    for (let i = 0; i < legs; i++) {
      const a = (i / legs) * Math.PI * 2 + 0.3;
      k.beam(pad, [Math.cos(a) * (r - 0.05), h, Math.sin(a) * (r - 0.05)], [Math.cos(a) * (r - 0.05), h + 1.75, Math.sin(a) * (r - 0.05)], 0.035, 0.035, 'fine');
    }
  }
};

/** A swing frame with one or two seats. */
const swing: Build = (k) => {
  const width = k.num('widthM', 2.6);
  const h = k.num('heightM', 2.3);
  const wood = k.str('style', 'timber') === 'timber' ? k.timber() : k.metal('frame', '#4f6f61');
  const rope = k.paint('rope', '#3b3631');
  const seatMat = k.paint('seat', '#a2402f');
  for (const s of [-1, 1]) {
    const x = s * width / 2;
    k.beam(wood, [x, 0, -0.75], [x, h, 0], 0.1, 0.1);
    k.beam(wood, [x, 0, 0.75], [x, h, 0], 0.1, 0.1);
  }
  k.cylinder(wood, 0.06, 0.06, width + 0.25, 8, { y: h, rz: 90 * DEG });
  const seats = Math.max(1, k.int('seats', 2));
  for (let i = 0; i < seats; i++) {
    const x = seats === 1 ? 0 : (i - (seats - 1) / 2) * (width / seats);
    for (const dx of [-0.2, 0.2]) k.rod(rope, [x + dx, h, 0], [x + dx, 0.45, 0], 0.012, 'fine', 4);
    k.box(seatMat, 0.45, 0.04, 0.18, { x, y: 0.45, role: 'detail' });
  }
};

/** A slide: ladder, platform with rails and a sloping chute. */
const slide: Build = (k) => {
  const h = k.num('heightM', 1.5);
  const frame = k.metal('frame', '#8c9396');
  const chute = k.paint('chute', '#d6a532');
  const deck = k.timber();
  k.box(deck, 0.6, 0.05, 0.6, { y: h, z: 0.3 });
  for (const x of [-0.28, 0.28]) {
    for (const z of [0.02, 0.58]) k.block(frame, 0.05, h + 0.6, 0.05, { x, z, role: z > 0.3 ? 'main' : 'detail' });
    k.beam(frame, [x, 0, 1.2], [x, h, 0.6], 0.04, 0.04, 'detail');
  }
  for (let i = 1; i <= 4; i++) {
    const t = i / 5;
    k.box(frame, 0.56, 0.03, 0.05, { y: h * t, z: 1.2 - 0.6 * t, role: 'fine' });
  }
  const len = Math.hypot(h, h * 1.8);
  const angle = Math.atan2(h, h * 1.8);
  k.within({ y: h / 2 + 0.05, z: -h * 0.9, rx: -angle }, () => {
    k.box(chute, 0.5, 0.03, len, {});
    for (const s of [-1, 1]) k.box(chute, 0.03, 0.14, len, { x: s * 0.26, y: 0.06, role: 'detail' });
  });
};

/** A seesaw: a plank on a pivot with two handles. */
const seesaw: Build = (k) => {
  const len = k.num('lengthM', 3.2);
  const tilt = k.r.range(-9, 9) * DEG;
  const plank = k.paint('plank', '#3f6a8a');
  const frame = k.metal('frame', '#8c9396');
  k.block(frame, 0.3, 0.45, 0.25, {});
  k.within({ y: 0.5, rz: tilt }, () => {
    k.box(plank, len, 0.06, 0.25, {});
    for (const s of [-1, 1]) k.block(frame, 0.04, 0.3, 0.2, { x: s * (len / 2 - 0.4), y: 0.01, role: 'detail' });
    for (const s of [-1, 1]) k.box(k.paint('seat', '#2d2d2d'), 0.3, 0.04, 0.28, { x: s * (len / 2 - 0.2), y: 0.04, role: 'fine' });
  });
};

/** A sandpit: four timber edges around a sand surface. */
const sandpit: Build = (k) => {
  const w = k.num('widthM', 2.5);
  const wood = k.timber();
  const sand = k.paint('sand', '#d7c49b', { roughness: 1 });
  k.box(sand, w - 0.2, 0.18, w - 0.2, { y: 0.09 });
  for (const s of [-1, 1]) {
    k.box(wood, w, 0.25, 0.12, { y: 0.125, z: s * (w / 2 - 0.06) });
    k.box(wood, 0.12, 0.25, w - 0.24, { x: s * (w / 2 - 0.06), y: 0.125 });
  }
  k.box(k.paint('toy', '#c9473a'), 0.22, 0.12, 0.18, { x: 0.4, y: 0.24, z: -0.3, ry: 0.4, role: 'fine' });
};

/** Laundry: a line between two T-posts, or a rotary dryer; a few pieces hanging. */
const laundryLine: Build = (k) => {
  const pole = k.metal('pole', '#9aa1a1');
  const line = k.paint('line', '#d8d8d2');
  const clothes = ['#e9e6dc', '#7a95ad', '#c06a55', '#d8c67b', '#f4f2ea', '#5e7b63'];
  const hang = (x: number, y: number, z: number, ry: number, i: number) => {
    const c = k.paint(`cloth${i}`, clothes[(i + k.int('palette', 0)) % clothes.length]!, { double: true, roughness: 0.95 });
    const w = k.r.range(0.3, 0.6), h = k.r.range(0.35, 0.7);
    k.plane(c, w, h, { x, y: y - h / 2, z, ry, role: 'fine', far: false });
  };
  if (k.str('style', 'line') === 'rotary') {
    const h = 1.75;
    k.post(pole, 0.025, h, {}, 6);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      k.beam(pole, [0, h - 0.25, 0], [Math.cos(a) * 1.3, h, Math.sin(a) * 1.3], 0.025, 0.025, 'detail');
    }
    for (const rr of [0.6, 1.0, 1.3]) k.torus(line, rr, 0.005, { y: h - 0.25 + (rr / 1.3) * 0.25, ry: 0.4 + Math.PI / 4, role: 'fine', far: false }, 4);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      hang(Math.cos(a) * 1.0, h - 0.05, Math.sin(a) * 1.0, -a + Math.PI / 2, i);
    }
    return;
  }
  const span = k.num('lengthM', 5);
  const h = 1.9;
  for (const s of [-1, 1]) {
    k.post(pole, 0.035, h, { x: s * span / 2 }, 6);
    k.box(pole, 0.05, 0.05, 0.8, { x: s * span / 2, y: h - 0.05, role: 'detail' });
  }
  for (const z of [-0.3, 0, 0.3]) k.box(line, span, 0.008, 0.008, { y: h - 0.08, z, role: 'fine', far: false });
  for (let i = 0; i < 6; i++) hang(-span / 2 + 0.6 + i * (span - 1.2) / 5, h - 0.08, [-0.3, 0, 0.3][i % 3]!, 0, i);
};

/** A garden gnome: boots, coat, beard, head, pointed hat. */
const gnome: Build = (k) => {
  const s = k.num('heightM', 0.4) / 0.4;
  k.within({ sx: s, sy: s, sz: s }, () => {
    k.box(k.paint('boots', '#3b2f2a'), 0.13, 0.04, 0.08, { y: 0.02, z: -0.01 });
    k.cylinder(k.paint('coat', '#3f6aa0'), 0.06, 0.08, 0.16, 8, { y: 0.12 });
    k.cylinder(k.paint('beard', '#f1efe9'), 0.06, 0.02, 0.09, 6, { y: 0.215, z: -0.025, rx: 0.15, role: 'detail' });
    k.sphere(k.paint('skin', '#e2b796'), 0.05, { y: 0.25 }, 8);
    k.cylinder(k.paint('hat', '#c33f31'), 0.0, 0.058, 0.14, 8, { y: 0.34, rz: 0.12 });
  });
};

/** A flower box or planter: a trough in timber or stone with clumps of flowers. */
const flowerBox: Build = (k) => {
  const length = k.num('lengthM', 1.2);
  const w = k.num('widthM', 0.4);
  const h = k.num('heightM', 0.45);
  const box = k.str('style', 'timber') === 'stone' ? k.stone() : k.timber();
  k.block(box, length, h, w, {});
  const leaves = k.paint('leaves', 'palettes/master/vegetation', { roughness: 0.9 });
  const flowers = k.paint('flowers', '#c8463b');
  const n = Math.max(2, Math.round(length / 0.25));
  for (let i = 0; i < n; i++) {
    const x = -length / 2 + (i + 0.5) * (length / n);
    k.lump(leaves, 0.15, { x, y: h + 0.06, sy: 0.7, role: 'detail' });
    k.lump(flowers, 0.08, { x: x + k.r.range(-0.05, 0.05), y: h + 0.14, z: k.r.range(-0.08, 0.08), role: 'fine' });
  }
  k.box(leaves, length - 0.05, 0.14, w - 0.05, { y: h + 0.05, role: 'coarse' });
};

const FORMS: Record<string, Build> = {
  bench,
  'log-bench': logBench,
  'picnic-table': picnicTable,
  'fire-pit': firePit,
  'garden-set': gardenSet,
  parasol,
  trampoline,
  swing,
  slide,
  seesaw,
  sandpit,
  'laundry-line': laundryLine,
  gnome,
  'flower-box': flowerBox,
};

export const furniture: Generator = {
  kind: 'prop-furniture',
  build(entry, ctx) {
    const k = new Kit(entry, ctx);
    const form = FORMS[k.str('form', 'bench')];
    if (!form) throw new Error(`${entry.id}: unknown furniture form "${String(k.p.form)}"`);
    form(k);
    return k.finish();
  },
};

export const FURNITURE_FORMS = Object.keys(FORMS);
