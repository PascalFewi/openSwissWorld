/**
 * Kind `prop-fountain`: the Swiss village fountain (Brunnen) in its common shapes. Forms:
 *
 *   trough        timber trough of planks or a squared log, timber post (Brunnenstock) with a pipe
 *   stone-trough  rectangular stone basin, stone pillar with a cap, optional small pre-basin
 *   town-fountain round or octagonal basin, column with a generic painted figure, two to four spouts
 *   tap           drinking tap: a small cast post or steel pillar with a bowl
 *
 * The water level is a flat plane a few centimetres below the rim; the jet is a thin translucent
 * rod. Origin on the ground at the centre of the basin; the post or column stands at +X.
 */
import type { Generator } from '../../core/generator.ts';
import { DEG, Kit } from './kit.ts';

type Build = (k: Kit) => void;

/** Four walls and a floor of a rectangular basin, water inside. */
function basin(k: Kit, material: ReturnType<Kit['stone']>, length: number, width: number, height: number, wall: number): void {
  for (const s of [-1, 1]) {
    k.block(material, length, height, wall, { z: s * (width / 2 - wall / 2) });
    k.block(material, wall, height, width - 2 * wall, { x: s * (length / 2 - wall / 2), role: s < 0 ? 'main' : 'detail' });
  }
  // Water kept 1 cm off the inner walls and the floor, so no faces share a plane (z-fighting).
  k.block(k.water(), length - 2 * wall - 0.02, height - 0.08, width - 2 * wall - 0.02, { y: 0.02 });
}

/** Pipe from a post at (x, y) towards −X, and the falling jet. */
function spout(k: Kit, x: number, y: number, z: number, reach: number, fall: number, dir = -1): void {
  const pipe = k.metal('pipe', '#5d5f5c');
  const jet = k.paint('jet', '#c9dfe4', { opacity: 0.55, roughness: 0.1 });
  k.rod(pipe, [x, y, z], [x + dir * reach, y + 0.03, z], 0.018, 'detail', 6);
  k.rod(jet, [x + dir * reach, y, z], [x + dir * (reach + 0.12), y - fall, z], 0.012, 'fine', 5);
}

const trough: Build = (k) => {
  const length = k.num('lengthM', 2.6);
  const width = k.num('widthM', 0.7);
  const h = k.num('heightM', 0.7);
  const wood = k.timber();
  basin(k, wood, length, width, h, 0.09);
  // Two cross bearers lift it off the ground.
  for (const s of [-1, 1]) k.box(wood, 0.14, 0.12, width + 0.12, { x: s * length * 0.32, y: 0.06, role: 'detail' });
  const postH = k.num('postHeightM', 1.45);
  const x = length / 2 + 0.12;
  k.block(wood, 0.2, postH, 0.2, { x });
  if (k.bool('postRoof', false)) k.gableRoof(wood, 0.36, 0.34, 0.12, { x, y: postH, ry: 90 * DEG, role: 'detail' });
  spout(k, x - 0.1, postH * 0.7, 0, 0.35, postH * 0.7 - h + 0.06);
};

const stoneTrough: Build = (k) => {
  const length = k.num('lengthM', 2.4);
  const width = k.num('widthM', 1.0);
  const h = k.num('heightM', 0.75);
  const stone = k.stone();
  basin(k, stone, length, width, h, 0.14);
  // Rim caps, slightly proud.
  for (const s of [-1, 1]) k.box(stone, length + 0.06, 0.06, 0.2, { y: h + 0.03, z: s * (width / 2 - 0.07), role: 'detail' });
  const postH = k.num('postHeightM', 1.6);
  const x = length / 2 + 0.16;
  k.block(stone, 0.3, postH, 0.3, { x });
  k.block(stone, 0.4, 0.1, 0.4, { x, y: postH, role: 'detail' });
  k.sphere(stone, 0.12, { x, y: postH + 0.18, role: 'fine' }, 8);
  spout(k, x - 0.15, postH * 0.65, 0, 0.35, postH * 0.65 - h + 0.06);
  if (k.bool('preBasin', false)) {
    k.within({ x: -length / 2 - 0.45 }, () => basin(k, stone, 0.8, 0.7, 0.55, 0.1));
  }
};

/** A generic standing figure on a column: a bannerman or a guard, painted in calm colours. */
function figure(k: Kit, y: number): void {
  const coat = k.paint('figure', '#7a3e33');
  const dress = k.paint('figure2', '#3f5a6b');
  const skin = k.paint('skin', '#d8b79a');
  const metal = k.metal('gilt', '#b79a55');
  k.within({ y }, () => {
    for (const s of [-1, 1]) k.block(dress, 0.12, 0.7, 0.14, { x: s * 0.09 });
    k.cylinder(coat, 0.16, 0.2, 0.62, 8, { y: 1.0 });
    for (const s of [-1, 1]) k.beam(coat, [s * 0.2, 1.25, 0], [s * 0.3, 0.9, -0.08], 0.09, 0.09, 'detail');
    k.sphere(skin, 0.11, { y: 1.42 }, 8);
    k.cylinder(dress, 0.13, 0.12, 0.08, 8, { y: 1.53, role: 'detail' });
    // A staff with a small banner on one side, a shield on the other.
    k.rod(metal, [0.3, 0.2, -0.1], [0.3, 1.9, -0.1], 0.02, 'detail', 5);
    k.plane(k.paint('banner', '#b34b3b', { double: true }), 0.35, 0.28, { x: 0.48, y: 1.72, z: -0.1, role: 'fine', far: false });
    k.cylinder(metal, 0.17, 0.17, 0.03, 10, { x: -0.3, y: 0.95, z: -0.14, rx: 90 * DEG, role: 'fine' });
  });
}

const townFountain: Build = (k) => {
  const r = k.num('radiusM', 2.2);
  const h = k.num('heightM', 0.8);
  const sides = Math.max(6, k.int('sides', 8));
  const stone = k.stone();
  const wall = 0.2;
  const side = 2 * r * Math.tan(Math.PI / sides);
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    k.within({ x: Math.cos(a) * (r - wall / 2), z: Math.sin(a) * (r - wall / 2), ry: -a + Math.PI / 2 }, () => {
      k.block(stone, side + 0.02, h, wall, {});
      k.box(stone, side + 0.08, 0.07, wall + 0.1, { y: h + 0.035, role: 'detail' });
    });
  }
  k.cylinder(k.water(), r - wall, r - wall, 0.02, sides, { y: h - 0.08 });
  k.cylinder(stone, r - wall, r - wall, 0.04, sides, { y: 0.02, role: 'coarse' });
  // Column: base, shaft, capital, figure.
  const colH = k.num('columnHeightM', 2.8);
  k.block(stone, 0.7, 0.6, 0.7, {});
  k.cylinder(stone, 0.2, 0.26, colH, 12, { y: 0.6 + colH / 2 });
  k.block(stone, 0.6, 0.18, 0.6, { y: 0.6 + colH, role: 'detail' });
  if (k.bool('figure', true)) figure(k, 0.78 + colH);
  else k.sphere(stone, 0.25, { y: 0.9 + colH }, 10);
  const spouts = Math.max(1, k.int('spouts', 4));
  for (let i = 0; i < spouts; i++) {
    const a = (i / spouts) * Math.PI * 2 + Math.PI / 4;
    k.within({ ry: -a }, () => spout(k, 0.35, 1.3, 0, 0.45, 1.3 - h + 0.08, 1));
  }
  // A small trough for animals or bottles on one side (common in towns).
  if (k.bool('sideTrough', false)) {
    k.within({ x: r + 0.5, ry: 90 * DEG }, () => basin(k, stone, 1.2, 0.6, 0.5, 0.1));
  }
};

const tap: Build = (k) => {
  const style = k.str('style', 'cast');
  const body = style === 'cast' ? k.metal('body', '#3b4a46') : k.metal('body', '#9aa0a0');
  const h = k.num('heightM', 1.0);
  if (style === 'cast') {
    k.cylinder(body, 0.09, 0.12, 0.2, 8, { y: 0.1 });
    k.cylinder(body, 0.07, 0.08, h - 0.2, 8, { y: 0.2 + (h - 0.2) / 2 });
    k.sphere(body, 0.09, { y: h + 0.02 }, 8);
  } else {
    k.block(body, 0.16, h, 0.16, {});
  }
  k.rod(k.metal('pipe', '#6b6d6a'), [0, h - 0.18, 0], [0, h - 0.18, -0.2], 0.015, 'detail', 5);
  k.cylinder(k.stone(), 0.25, 0.2, 0.12, 10, { y: 0.35, z: -0.2 });
  k.cylinder(k.water(), 0.2, 0.2, 0.01, 10, { y: 0.4, z: -0.2, role: 'detail' });
};

const FORMS: Record<string, Build> = { trough, 'stone-trough': stoneTrough, 'town-fountain': townFountain, tap };

export const fountain: Generator = {
  kind: 'prop-fountain',
  build(entry, ctx) {
    const k = new Kit(entry, ctx);
    const form = FORMS[k.str('form', 'trough')];
    if (!form) throw new Error(`${entry.id}: unknown fountain form "${String(k.p.form)}"`);
    form(k);
    return k.finish();
  },
};
