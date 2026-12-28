/**
 * Attached parts along a wall: arcade (Bern) and loggia (Ticino), bay window (Erker), external
 * stair, canopy, woodpile and clock face.
 */
import { at, type Basis } from '../mesh.ts';
import { bool, num, str, type Params, type PartEnv } from './common.ts';

/**
 * Arcade or loggia in front of a wall between u0 and u1, from y0 for height h: a shadowed back
 * plane, piers and round arches. Arcades in old towns sit under the upper floors; here they
 * project slightly (depthM) from the measured wall, which keeps the shell intact.
 */
export function arcadePart(env: PartEnv, p: Params, b: Basis, u0: number, u1: number, y0: number, h: number): void {
  const { out, mats, lod } = env;
  if (lod >= 3 || u1 - u0 < 1.5) return;
  const depth = num(p, 'depthM', 0.35);
  const bay = num(p, 'bayM', 3);
  const n = Math.max(1, Math.round((u1 - u0) / bay));
  const pier = num(p, 'pierM', 0.55);
  const shade = mats.kit.plain('#2f2b28', { roughness: 0.95 });
  const pierMat = str(p, 'material', 'stone') === 'stone' ? mats.stone : mats.wall;
  out.panel(shade, b, (u0 + u1) / 2, y0 + h / 2, 0.01, u1 - u0, h);
  if (lod === 2) return;
  const width = (u1 - u0) / n;
  for (let i = 0; i <= n; i++) {
    const u = u0 + i * width;
    out.box(pierMat, b, Math.min(u1 - pier / 2, Math.max(u0 + pier / 2, u)), y0 + h / 2, depth / 2, pier, h, depth, ['z-']);
  }
  // Arches: spandrel blocks over each opening, stepped at LOD 0.
  const r = (width - pier) / 2;
  const spring = y0 + h - r - 0.15;
  const steps = lod === 0 ? 5 : 2;
  for (let i = 0; i < n; i++) {
    const cu = u0 + (i + 0.5) * width;
    for (let k = 0; k < steps; k++) {
      const a = ((k + 0.5) / steps) * (Math.PI / 2);
      const x = Math.cos(a) * r;
      const yTop = spring + Math.sin(a) * r;
      const w = r / steps;
      for (const sgn of [-1, 1]) {
        const uc = cu + sgn * (x + w / 2);
        out.box(pierMat, b, uc, (yTop + y0 + h) / 2, depth / 2, w + 0.02, y0 + h - yTop, depth, ['z-']);
      }
    }
  }
  out.box(pierMat, b, (u0 + u1) / 2, y0 + h + 0.08, depth / 2 + 0.02, u1 - u0, 0.16, depth + 0.04, ['z-']);
  if (bool(p, 'balustrade', false)) out.box(pierMat, b, (u0 + u1) / 2, y0 + 0.45, depth - 0.05, u1 - u0, 0.9, 0.1);
}

/** Bay window (Erker): a box on brackets over one or more upper floors, windows on three sides. */
export function bayWindowPart(env: PartEnv, p: Params, b: Basis, u: number, y0: number, y1: number): void {
  const { out, mats, lod } = env;
  if (lod >= 3 || y1 - y0 < 1) return;
  const w = num(p, 'widthM', 2.2), d = num(p, 'depthM', 0.8);
  const body = str(p, 'material', 'timber') === 'timber' ? mats.timber : mats.wall;
  out.box(body, b, u, (y0 + y1) / 2, d / 2, w, y1 - y0, d, ['z-']);
  const roofY = y1;
  out.pyramid(mats.roof, [at(b, u - w / 2 - 0.1, roofY, -0.01), at(b, u + w / 2 + 0.1, roofY, -0.01), at(b, u + w / 2 + 0.1, roofY, d + 0.1), at(b, u - w / 2 - 0.1, roofY, d + 0.1)], at(b, u, roofY + 0.6, d * 0.4));
  // A tapering corbel under it.
  out.pyramid(body, [at(b, u - w / 2, y0, d), at(b, u + w / 2, y0, d), at(b, u + w / 2, y0, 0), at(b, u - w / 2, y0, 0)], at(b, u, y0 - 0.9, 0.05));
  if (lod >= 2) return;
  const win = mats.trim(str(p, 'trim', 'materials/trims/generic/window-6'));
  const floors = Math.max(1, Math.round((y1 - y0) / 2.9));
  const fh = (y1 - y0) / floors;
  for (let f = 0; f < floors; f++) {
    const cy = y0 + (f + 0.55) * fh;
    out.panel(win, { ...b, o: at(b, 0, 0, d) }, u, cy, 0.012, w * 0.7, fh * 0.55);
    if (lod === 0)
      for (const k of [-1, 1]) {
        const side: Basis = { o: at(b, u + (k * w) / 2, 0, d / 2), x: k > 0 ? [-b.z[0], 0, -b.z[2]] : b.z, y: b.y, z: k > 0 ? b.x : [-b.x[0], 0, -b.x[2]] };
        out.panel(win, side, 0, cy, 0.012, d * 0.6, fh * 0.55);
      }
  }
}

/** External stair along a wall, rising from u0 in direction `sign` up to height `top`. */
export function stairPart(env: PartEnv, p: Params, b: Basis, u0: number, sign: 1 | -1, top: number): void {
  const { out, mats, lod } = env;
  if (lod >= 3 || top < 0.5) return;
  const w = num(p, 'widthM', 1.1);
  const riser = 0.18, tread = 0.28;
  const n = Math.max(2, Math.round(top / riser));
  const len = n * tread;
  const m = str(p, 'material', 'stone') === 'stone' ? mats.stone : mats.timber;
  // Landing at the top.
  out.box(m, b, u0 + sign * (len + 0.6), top - 0.1, w / 2, 1.2, 0.2, w);
  if (lod >= 1) {
    // A solid wedge seen from the side: one box per quarter.
    for (let q = 0; q < 4; q++) {
      const h = (top * (q + 1)) / 4;
      out.box(m, b, u0 + sign * ((q + 0.5) * len) / 4, h / 2, w / 2, len / 4, h, w);
    }
  } else {
    for (let i = 0; i < Math.min(n, 24); i++) {
      const h = (i + 1) * riser;
      out.box(m, b, u0 + sign * (i + 0.5) * tread, h / 2, w / 2, tread, h, w, ['z-']);
    }
  }
  if (lod <= 1 && bool(p, 'railing', true)) {
    const rail = str(p, 'railing', 'metal') === 'timber' ? mats.timber : mats.metal;
    out.beam(rail, at(b, u0, 1, w), at(b, u0 + sign * len, top + 1, w), 0.05, b.y);
    if (lod === 0) for (let i = 0; i <= 4; i++) {
      const u = u0 + (sign * len * i) / 4;
      const y = (top * i) / 4;
      out.box(rail, b, u, y + 0.5, w, 0.04, 1, 0.04, ['y-', 'y+']);
    }
  }
}

/** Canopy over an entrance or a shop front: slab with a fascia, optionally on posts. */
export function canopyPart(env: PartEnv, p: Params, b: Basis, u: number, y: number, w: number): void {
  const { out, mats, lod } = env;
  if (lod >= 3) return;
  const d = num(p, 'depthM', 1.2);
  const m = str(p, 'colour', 'accent') === 'accent' ? mats.plain('accent', 0.6) : mats.plain('light', 0.7);
  out.box(m, b, u, y, d / 2, w, 0.14, d);
  if (lod >= 2) return;
  if (bool(p, 'posts', false)) for (const k of [-1, 1]) out.prism(mats.metal, b, u + (k * w) / 2 - k * 0.15, 0, d - 0.15, 0.06, 0.06, y, lod === 0 ? 8 : 4, false);
}

/** Woodpile against a wall: stacked logs under a little roof. */
export function woodpilePart(env: PartEnv, p: Params, b: Basis, u: number, w: number): void {
  const { out, mats, lod } = env;
  if (lod >= 2) return;
  const h = num(p, 'heightM', 1.6), d = num(p, 'depthM', 0.5);
  const ends = mats.kit.plain('#b88d5f', { roughness: 0.9 });
  out.box(mats.timber, b, u, h / 2, d / 2, w, h, d, ['z+', 'z-']);
  out.box(ends, b, u, h / 2, d / 2, w, h, d, ['x+', 'x-', 'y+', 'y-', 'z-']);
  if (lod === 0) out.quad(mats.timber, at(b, u - w / 2 - 0.1, h + 0.05, d + 0.15), at(b, u + w / 2 + 0.1, h + 0.05, d + 0.15), at(b, u + w / 2 + 0.1, h + 0.3, 0), at(b, u - w / 2 - 0.1, h + 0.3, 0), [0, 1, 0]);
}

/** Clock face on a wall (towers, stations, town halls). */
export function clockPart(env: PartEnv, b: Basis, u: number, y: number, r: number): void {
  const { out, mats, lod } = env;
  if (lod >= 2) return;
  const sides = lod === 0 ? 16 : 8;
  const face = mats.kit.plain('#efe9dc', { roughness: 0.6 });
  const ring = mats.metal;
  const disc: Basis = { o: at(b, u, y, 0.02), x: b.x, y: b.z, z: [-b.y[0], -b.y[1], -b.y[2]] };
  out.prism(ring, disc, 0, 0, 0, r, r, 0.06, sides);
  out.prism(face, disc, 0, 0.061, 0, r * 0.88, r * 0.88, 0.01, sides, true);
  if (lod === 0) {
    out.beam(mats.dark, at(b, u, y, 0.1), at(b, u + r * 0.45, y + r * 0.35, 0.1), 0.04, b.z);
    out.beam(mats.dark, at(b, u, y, 0.11), at(b, u - r * 0.2, y + r * 0.7, 0.11), 0.03, b.z);
  }
}
