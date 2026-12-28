/**
 * Kind `prop-shopfront`: what a shop adds to the ground floor of a real building: a fascia sign
 * with a generic pictogram and a blank name field, an awning, a hanging blade sign, a menu board
 * and goods or furniture outside. No brand names, logos or baked text: the shop name (OSM
 * `name`) may be drawn into the name field at runtime.
 *
 * Origin: on the ground at the middle of the shop, on the wall face; the wall is the plane z = 0
 * and the street is towards −Z. The building itself comes from the data.
 *
 * Why the outdoor things are children here and not ensemble slots: the generic ensemble places
 * point slots without turning their offsets by the anchor heading, so a café's tables would not
 * follow a wall that faces east. Inside one asset they turn with it. (See docs/domains/props.md.)
 */
import type { Generator } from '../../core/generator.ts';
import { DEG, Kit } from './kit.ts';
import { drawPictogram, drawPictogramBothSides } from './pictograms.ts';

interface Outdoor {
  asset: string;
  x?: number;
  z?: number;
  yaw?: number;
}

function fascia(k: Kit, width: number, y: number): void {
  const bg = k.paint('sign', '#2f4a3f', { roughness: 0.55 });
  const ink = k.paint('ink', '#f1ead6', { roughness: 0.55 });
  const accent = k.paint('accent', '#c98a3a', { roughness: 0.55 });
  const h = k.num('signHeightM', 0.5);
  k.box(bg, width, h, 0.06, { y, z: -0.03 });
  // Pictogram on the left, a pale name field to its right (text is added at runtime).
  const picto = h * 0.85;
  const left = -width / 2 + h * 0.6;
  drawPictogram(k, k.str('pictogram', 'bag'), [ink, bg, accent], { x: left, y, z: -0.061, ry: Math.PI }, picto, 'detail');
  k.box(k.paint('nameField', '#e9e3d1', { roughness: 0.6 }), width - h * 1.6, h * 0.42, 0.02, { x: h * 0.45, y, z: -0.06, role: 'fine' });
}

/**
 * Showroom only: the plastered ground floor a shopfront hangs on (in the game the wall comes from
 * the mapped building). Its face is 5 mm behind z = 0 so the backs of the sign and window frame
 * never share its plane. Built when the viewer shows the shopfront itself, or with the input
 * `wallOnly` (a shop ensemble's `preview.slots` adds it behind the shopfront child).
 */
function showroomWall(k: Kit, width: number, signY: number): void {
  const w = Math.max(7, width + 2.4), h = signY + 1.3, d = 0.5;
  k.block(k.plaster('plaster', '#ddd2bd'), w, h, d, { z: 0.005 + d / 2 });
  k.block(k.stone('plinth', '#8d877c'), w - 0.02, 0.37, 0.12, { y: -0.02, z: -0.025 + 0.06 });
}

function awning(k: Kit, width: number, y: number): void {
  const depth = k.num('awningDepthM', 1.3);
  const drop = k.num('awningDropM', 0.45);
  const slope = Math.atan2(drop, depth);
  const length = Math.hypot(depth, drop);
  const cloth = k.paint('awning', '#7a3b32', { roughness: 0.9, double: true });
  const stripes = (k.p.colours as Record<string, unknown> | undefined)?.awning2 !== undefined && k.lod === 0;
  k.within({ y: y - drop / 2, z: -depth / 2, rx: -slope }, () => {
    k.box(cloth, width, 0.02, length, {});
    if (stripes) {
      const second = k.paint('awning2', '#efe8d6', { roughness: 0.9, double: true });
      const n = Math.max(3, Math.round(width / 0.35)) | 1;
      // Stripes 1 cm proud of the cloth on both faces and at both ends (no shared planes).
      for (let i = 1; i < n; i += 2) k.box(second, width / n, 0.04, length + 0.02, { x: -width / 2 + (i + 0.5) * (width / n), role: 'fine' });
    }
  });
  // Valance along the front edge.
  k.box(cloth, width, 0.22, 0.015, { y: y - drop - 0.11, z: -depth, role: 'detail' });
  // Folding arms.
  const arm = k.metal('arms', '#4b4f50');
  for (const s of [-1, 1]) k.rod(arm, [s * (width / 2 - 0.1), y - 0.9, -0.02], [s * (width / 2 - 0.1), y - drop, -depth + 0.05], 0.015, 'fine', 4);
}

function bladeSign(k: Kit, x: number, y: number): void {
  const iron = k.metal('bracket', '#2f3433');
  const reach = 0.85;
  k.box(iron, 0.03, 0.03, reach, { x, y, z: -reach / 2 });
  if (k.str('bladeStyle', 'plain') === 'wrought') {
    // Old-town bracket: a diagonal brace and a scroll.
    k.beam(iron, [x, y - 0.4, -0.02], [x, y, -reach * 0.7], 0.025, 0.025, 'detail');
    k.torus(iron, 0.09, 0.01, { x, y: y - 0.12, z: -0.25, rz: 90 * DEG, role: 'fine' }, 10);
  }
  const bg = k.paint('blade', '#efe6cf', { roughness: 0.55 });
  const ink = k.paint('bladeInk', '#7a3b32', { roughness: 0.55 });
  const accent = k.paint('accent', '#c98a3a', { roughness: 0.55 });
  const size = 0.6;
  for (const dz of [-0.15, -reach + 0.1]) k.rod(iron, [x, y, dz], [x, y - 0.08, dz], 0.006, 'fine', 3);
  k.within({ x, y: y - 0.08 - size / 2, z: -reach / 2 - 0.02, ry: 90 * DEG }, () => {
    k.box(bg, size, size, 0.03, {});
    drawPictogramBothSides(k, k.str('pictogram', 'bag'), [ink, bg, accent], {}, size * 0.78, 0.03, 'fine');
  });
}

function menuBoard(k: Kit, x: number, z: number): void {
  const frame = k.timber();
  const slate = k.paint('slate', '#2e3331', { roughness: 0.8 });
  const h = 1.0, w = 0.6, lean = 12 * DEG;
  for (const s of [-1, 1]) {
    k.within({ x, z: z + s * 0.1, rx: s * lean }, () => {
      k.box(frame, w, h, 0.03, { y: h / 2 - 0.02 });
      k.box(slate, w - 0.1, h - 0.15, 0.01, { y: h / 2, z: s * -0.025, role: 'fine' });
    });
  }
}

function display(k: Kit, width: number): void {
  const wood = k.timber();
  const goods = ['#b8443a', '#cfa64f', '#6c8a3f', '#d86d8c', '#e1d6b7'];
  const w = Math.min(width * 0.6, 2.2);
  k.box(wood, w, 0.05, 0.6, { y: 0.75, z: -0.5, rx: -10 * DEG });
  for (const s of [-1, 1]) k.block(wood, 0.06, 0.72, 0.5, { x: s * (w / 2 - 0.05), z: -0.5, role: 'detail' });
  const n = Math.max(2, Math.round(w / 0.45));
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * (w / n);
    k.block(wood, w / n - 0.04, 0.12, 0.4, { x, y: 0.78, z: -0.5, rx: -10 * DEG, role: 'detail' });
    const c = k.paint(`goods${i}`, goods[(i + k.int('mix', 0)) % goods.length]!);
    for (let j = 0; j < 2; j++) k.lump(c, 0.07, { x: x - 0.08 + j * 0.16, y: 0.93, z: -0.5 - j * 0.04, role: 'fine' });
  }
}

export const shopfront: Generator = {
  kind: 'prop-shopfront',
  build(entry, ctx) {
    const k = new Kit(entry, ctx);
    const width = k.num('widthM', 3.2);
    const signY = k.num('signYM', 3.1);
    if (ctx.showroom || ctx.inputs?.wallOnly === true) showroomWall(k, width, signY);
    if (ctx.inputs?.wallOnly === true) return k.finish();
    fascia(k, width, signY);
    if (k.bool('awning', true)) awning(k, width - 0.1, signY - 0.35);
    if (k.bool('blade', false)) bladeSign(k, width / 2 + 0.3, signY + 0.5);
    if (k.bool('menuBoard', false)) menuBoard(k, -width / 2 + 0.2, -1.2);
    if (k.bool('display', false)) display(k, width);
    // A shop window frame, thin, on the wall: reads as a shopfront even on a plain wall.
    if (k.bool('window', true)) {
      const frame = k.paint('frame', '#3a3f3d');
      const glass = k.paint('glass', '#36464f', { roughness: 0.15 });
      const ww = width - 0.6, wh = signY - 0.8;
      k.box(glass, ww, wh, 0.01, { y: 0.45 + wh / 2, z: -0.012, role: 'detail' });
      for (const s of [-1, 1]) k.box(frame, 0.08, wh + 0.08, 0.04, { x: s * ww / 2, y: 0.45 + wh / 2, z: -0.02, role: 'fine' });
      k.box(frame, ww + 0.08, 0.08, 0.04, { y: 0.45, z: -0.02, role: 'fine' });
    }
    for (const [i, o] of ((k.p.outdoor as Outdoor[] | undefined) ?? []).entries()) {
      k.child(o.asset, { x: o.x ?? 0, z: o.z ?? -1.5, ry: (o.yaw ?? 0) * DEG, role: 'detail' }, `outdoor${i}`);
    }
    return k.finish();
  },
};
