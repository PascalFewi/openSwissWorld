/**
 * Kind `prop-lamp`: street lamps. Forms:
 *
 *   lantern   old town: cast post on a round plinth, four-sided lantern with a little roof
 *   standard  tapered grey mast with a curved outreach arm and a flat head (1970s–2000s roads)
 *   modern    slim mast with a thin LED head, post-top or side-mounted
 *   mountain  timber pole (or galvanised tube) with a steel bracket and an enamel shade
 *
 * Daylight only for now: the glass is a pale plain colour, not emissive (night is out of scope).
 * Origin on the ground at the foot of the pole; arms reach towards −Z (over the road).
 */
import type { Generator } from '../../core/generator.ts';
import { DEG, Kit } from './kit.ts';

type Build = (k: Kit) => void;

const glass = (k: Kit) => k.paint('glass', '#f1ecd9', { roughness: 0.2 });

const lantern: Build = (k) => {
  const h = k.num('heightM', 3.8);
  const iron = k.metal('pole', '#2f3a37');
  k.cylinder(iron, 0.13, 0.17, 0.55, 10, { y: 0.275 });
  k.cylinder(iron, 0.05, 0.08, h - 1.0, 8, { y: 0.55 + (h - 1.0) / 2 });
  k.torus(iron, 0.075, 0.025, { y: 1.1, role: 'fine' }, 10);
  k.torus(iron, 0.06, 0.02, { y: h - 0.45, role: 'fine' }, 10);
  // Lantern: wider at the top, four-sided, with corner bars and a pyramid roof.
  const top = h - 0.42;
  k.cylinder(glass(k), 0.21, 0.14, 0.5, 4, { y: top + 0.25, ry: 45 * DEG });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    k.beam(iron, [Math.cos(a) * 0.14, top, Math.sin(a) * 0.14], [Math.cos(a) * 0.21, top + 0.5, Math.sin(a) * 0.21], 0.02, 0.02, 'fine');
  }
  k.cylinder(iron, 0.0, 0.27, 0.2, 4, { y: top + 0.6, ry: 45 * DEG });
  k.sphere(iron, 0.035, { y: top + 0.72, role: 'fine' }, 6);
  if (k.bool('arms', false)) {
    // A cross-arm with two lanterns: squares and bridges.
    for (const s of [-1, 1]) k.beam(iron, [0, h - 0.7, 0], [s * 0.55, h - 0.45, 0], 0.03, 0.03, 'detail');
  }
};

const standard: Build = (k) => {
  const h = k.num('heightM', 7.5);
  const arm = k.num('armM', 1.4);
  const pole = k.metal('pole', '#8f989a');
  const head = k.metal('head', '#6d7577');
  k.cylinder(pole, 0.055, 0.09, h, 8, { y: h / 2 });
  // Curved arm in three straight pieces, rising then levelling out.
  const pts: Array<[number, number, number]> = [
    [0, h - 0.05, 0],
    [0, h + 0.25, -arm * 0.25],
    [0, h + 0.38, -arm * 0.65],
    [0, h + 0.4, -arm],
  ];
  for (let i = 1; i < pts.length; i++) k.rod(pole, pts[i - 1]!, pts[i]!, 0.04, i === 1 ? 'main' : 'detail', 6);
  k.sphere(head, 0.3, { y: h + 0.38, z: -arm - 0.2, sy: 0.25, sx: 0.65 }, 10);
  k.box(glass(k), 0.28, 0.02, 0.45, { y: h + 0.31, z: -arm - 0.2, role: 'fine' });
  k.block(pole, 0.22, 0.5, 0.22, { role: 'detail' });
};

const modern: Build = (k) => {
  const h = k.num('heightM', 5.5);
  const pole = k.metal('pole', '#4a4f52');
  k.cylinder(pole, 0.045, 0.065, h, 8, { y: h / 2 });
  if (k.str('mount', 'side') === 'top') {
    k.cylinder(pole, 0.22, 0.22, 0.08, 14, { y: h + 0.04 });
    k.cylinder(glass(k), 0.19, 0.19, 0.02, 14, { y: h, role: 'fine' });
  } else {
    const arm = k.num('armM', 0.6);
    k.box(pole, 0.05, 0.05, arm, { y: h - 0.05, z: -arm / 2, role: 'detail' });
    k.box(pole, 0.26, 0.06, 0.62, { y: h - 0.05, z: -arm - 0.25, rx: -5 * DEG });
    k.box(glass(k), 0.2, 0.02, 0.5, { y: h - 0.08, z: -arm - 0.25, rx: -5 * DEG, role: 'fine' });
  }
};

const mountain: Build = (k) => {
  const h = k.num('heightM', 6.0);
  const arm = k.num('armM', 0.9);
  const timber = k.str('pole', 'timber') === 'timber';
  const pole = timber ? k.timber('timber', 'palettes/architecture/aged') : k.metal('pole', '#8d9496');
  const iron = k.metal('bracket', '#3a3f3e');
  const shade = k.paint('shade', '#4b6255', { roughness: 0.4, double: true });
  k.cylinder(pole, timber ? 0.1 : 0.05, timber ? 0.13 : 0.06, h, 8, { y: h / 2 });
  k.box(iron, 0.04, 0.04, arm, { y: h - 0.35, z: -arm / 2, role: 'detail' });
  k.beam(iron, [0, h - 0.9, -0.08], [0, h - 0.37, -arm * 0.7], 0.03, 0.03, 'fine');
  k.cylinder(shade, 0.04, 0.26, 0.16, 10, { y: h - 0.47, z: -arm }, true);
  k.sphere(glass(k), 0.07, { y: h - 0.55, z: -arm, role: 'detail' }, 6);
};

const FORMS: Record<string, Build> = { lantern, standard, modern, mountain };

export const lamp: Generator = {
  kind: 'prop-lamp',
  build(entry, ctx) {
    const k = new Kit(entry, ctx);
    const form = FORMS[k.str('form', 'standard')];
    if (!form) throw new Error(`${entry.id}: unknown lamp form "${String(k.p.form)}"`);
    form(k);
    return k.finish();
  },
};
