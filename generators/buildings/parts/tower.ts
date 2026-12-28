/**
 * Towers: church and station towers, campanili, keeps and lookouts.
 *
 * `towerTopPart` builds only the top (spire, onion dome, saddle roof, low campanile pyramid,
 * pyramid, crenellated platform) on a square of half-size `a` at height y. It is used as the roof
 * of tower-shaped buildings (with a measured shell it fills the space between the measured eave
 * and ridge) and by `towerPart`, which adds a shaft with a belfry for showroom compositions.
 */
import { at, standing, type Basis } from '../mesh.ts';
import { clockPart } from './extras.ts';
import { bool, num, str, type Params, type PartEnv } from './common.ts';

export type TowerTop = 'spire' | 'onion' | 'saddle' | 'campanile' | 'pyramid' | 'flat' | 'helm';

export function towerTopPart(env: PartEnv, p: Params, b: Basis, a: number, y: number, h: number): void {
  const { out, mats, lod } = env;
  const top = str(p, 'top', 'spire') as TowerTop;
  const roof = mats.roof;
  const eaveOut = lod <= 1 ? 0.25 : 0;
  const square = (r: number, yy: number) => [at(b, -r, yy, -r), at(b, r, yy, -r), at(b, r, yy, r), at(b, -r, yy, r)];
  let tip = y + h;
  switch (top) {
    case 'flat': {
      if (lod <= 2) for (const [u, w] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
        out.box(mats.wall, b, u * (a - 0.2), y + 0.5, w * (a - 0.2), u ? 0.4 : 2 * a, 1, w ? 0.4 : 2 * a, ['y-']);
      }
      const s = square(a - 0.2, y + 0.05);
      out.quad(mats.roof, s[0]!, s[1]!, s[2]!, s[3]!, [0, 1, 0]);
      tip = y + 1;
      break;
    }
    case 'saddle': {
      // Gable roof on the tower, ridge along x.
      const r = a + eaveOut;
      const ridgeA = at(b, -r, y + h, 0), ridgeB = at(b, r, y + h, 0);
      for (const k of [-1, 1]) out.quad(roof, at(b, -r, y, k * r), at(b, r, y, k * r), ridgeB, ridgeA, [0, 1, 0]);
      for (const k of [-1, 1]) out.tri(mats.wall, at(b, k * a, y, -a), at(b, k * a, y, a), at(b, k * a, y + h, 0), [k * b.x[0], 0, k * b.x[2]]);
      break;
    }
    case 'onion': {
      // Pyramid cap, then a bulb of stacked frustums and a lantern.
      const sides = lod === 0 ? 10 : lod === 1 ? 8 : 6;
      const capH = Math.min(h * 0.18, a * 0.5);
      out.pyramid(roof, square(a + eaveOut, y), at(b, 0, y + capH * 2, 0));
      if (lod >= 3) break;
      const levels: Array<[number, number]> = [[0.12, 0.62], [0.3, 0.88], [0.5, 0.7], [0.66, 0.28], [0.78, 0.16], [0.95, 0.05]];
      let prev: [number, number] = [0.1, 0.3];
      for (const lvl of lod === 0 ? levels : levels.filter((_, i) => i % 2 === 1)) {
        const y0 = y + prev[0] * h, y1 = y + lvl[0] * h;
        out.prism(roof, b, 0, y0, 0, prev[1] * a, lvl[1] * a, y1 - y0, sides, false);
        prev = lvl;
      }
      break;
    }
    case 'campanile': {
      const r = a + eaveOut;
      out.pyramid(roof, square(r, y), at(b, 0, y + Math.min(h, a * 0.8), 0));
      tip = y + Math.min(h, a * 0.8);
      break;
    }
    case 'helm':
    case 'pyramid':
    case 'spire':
    default: {
      const r = a + eaveOut;
      if (top === 'spire' && lod <= 1) {
        // Octagonal spire on a short square base.
        out.pyramid(roof, square(r, y), at(b, 0, y + h * 0.12, 0));
        const ring = Array.from({ length: 8 }, (_, i) => {
          const t = ((i + 0.5) / 8) * Math.PI * 2;
          return at(b, Math.cos(t) * a * 0.82, y + h * 0.08, Math.sin(t) * a * 0.82);
        });
        out.pyramid(roof, ring, at(b, 0, y + h, 0));
      } else out.pyramid(roof, square(r, y), at(b, 0, y + h, 0));
    }
  }
  if (lod <= 1 && bool(p, 'cross', false)) {
    out.box(mats.metal, b, 0, tip + 0.6, 0, 0.08, 1.2, 0.08);
    out.box(mats.metal, b, 0, tip + 0.85, 0, 0.6, 0.08, 0.08);
  } else if (lod === 0 && bool(p, 'finial', true)) out.prism(mats.metal, b, 0, tip - 0.05, 0, 0.06, 0.02, 0.6, 6, false);
}

/** A free-standing tower: shaft, belfry openings, clock and top (showroom compositions). */
export function towerPart(env: PartEnv, p: Params, x: number, z: number, y0: number, heading: number): { height: number } {
  const { out, mats, lod } = env;
  const a = num(p, 'widthM', 5.5) / 2;
  const shaft = num(p, 'heightM', 18);
  const topH = num(p, 'topM', 9);
  const b = standing(x, y0, z, heading);
  const body = str(p, 'material', 'plaster') === 'stone' ? mats.stone : mats.surface('materials/wall/plaster', 'facade');
  out.box(body, b, 0, shaft / 2, 0, 2 * a, shaft, 2 * a, ['y-']);
  if (lod <= 2) {
    // Belfry: an opening on each face, near the top.
    const shade = mats.kit.plain('#2a2725', { roughness: 0.95 });
    for (let i = 0; i < 4; i++) {
      const t = heading + (i * Math.PI) / 2;
      const face = standing(x + Math.cos(t) * a, y0, z + Math.sin(t) * a, t);
      const n = str(p, 'top', 'spire') === 'campanile' ? 2 : 1;
      for (let j = 0; j < n; j++) out.panel(shade, face, (j + 0.5 - n / 2) * ((a * 1.4) / n), shaft - 2.4, 0.01, (a * 0.9) / n, 2.2);
      // Clocks on the front and back faces only (budget).
      if (lod <= 1 && i % 2 === 0 && bool(p, 'clock', true)) clockPart(env, face, 0, shaft - 5, Math.min(1, a * 0.32));
      if (lod <= 1) out.box(mats.stone, face, 0, shaft - 0.15, 0.05, 2 * a + 0.2, 0.3, 0.1, ['z-']);
    }
  }
  towerTopPart(env, p, { ...b, o: at(b, 0, shaft, 0) }, a, 0, topH);
  return { height: shaft + topH };
}
