/**
 * Parts that sit on the roof: chimney, dormer, roof window, snow guard and the gutter with its
 * downpipe along an eave. Positions and roof heights come from the roof model (roof.ts); these
 * builders only shape the part.
 */
import { add3, at, scale3, standing, sub3, type P3 } from '../mesh.ts';
import { num, str, type Params, type PartEnv } from './common.ts';

/** Chimney standing at (x, z) on a roof of height `roofY` there, rising `heightM` above it. */
export function chimneyPart(env: PartEnv, p: Params, x: number, z: number, roofY: number, heading: number): void {
  const { out, mats, lod } = env;
  if (lod >= 3) return;
  const w = num(p, 'widthM', 0.55), d = num(p, 'depthM', w);
  const h = num(p, 'heightM', 1.1);
  const style = str(p, 'style', 'plaster');
  const b = standing(x, roofY - 0.6, z, heading);
  const body = style === 'stone' ? mats.stone : style === 'metal' ? mats.metal : mats.surface('materials/wall/plaster', 'facade');
  out.box(body, b, 0, (h + 0.6) / 2, 0, w, h + 0.6, d, ['y-']);
  if (lod >= 2) return;
  out.box(mats.stone, b, 0, h + 0.65, 0, w + 0.12, 0.1, d + 0.12);
  if (lod === 0 && style !== 'metal') {
    // A small hood on four legs (Engadin and alpine chimneys) or a pot.
    if (str(p, 'cap', 'hood') === 'hood') {
      out.box(mats.metal, b, 0, h + 0.95, 0, w * 1.1, 0.08, d * 1.1);
      for (const i of [-1, 1]) for (const k of [-1, 1]) out.box(mats.metal, b, (i * w) / 3, h + 0.8, (k * d) / 3, 0.05, 0.22, 0.05, ['y-', 'y+']);
    } else out.prism(mats.dark, b, 0, h + 0.7, 0, w * 0.22, w * 0.2, 0.35, 6, false);
  }
}

/**
 * Dormer on a pitched roof: front face at (x, z), facing `heading` (towards the eave), standing
 * on the roof at `roofY`, `w` wide and `h` high above the roof surface there.
 */
export function dormerPart(env: PartEnv, p: Params, x: number, z: number, roofY: number, heading: number, slope: number): void {
  const { out, mats, lod } = env;
  if (lod >= 3) return;
  const w = num(p, 'widthM', 1.4), h = num(p, 'heightM', 1.5);
  const style = str(p, 'style', 'gable');
  // The body reaches back until it meets the roof: depth = height / slope.
  const depth = Math.min(3.5, Math.max(0.8, (h + 0.2) / Math.max(0.2, slope)));
  const b = standing(x, roofY, z, heading);
  const wall = mats.wall;
  // Cheeks (sides) and front, sunk 0.3 m into the roof.
  out.box(wall, b, 0, (h - 0.3) / 2, -depth / 2, w, h + 0.3, depth, ['y-', 'y+', 'z-']);
  const top = h;
  if (style === 'shed') {
    out.quad(mats.roof, at(b, -w / 2 - 0.15, top, 0.25), at(b, w / 2 + 0.15, top, 0.25), at(b, w / 2 + 0.15, top + 0.25, -depth), at(b, -w / 2 - 0.15, top + 0.25, -depth), [0, 1, 0]);
  } else {
    const rise = w * 0.45;
    const ridgeF = at(b, 0, top + rise, 0.2), ridgeB = at(b, 0, top + rise, -depth);
    for (const k of [-1, 1]) {
      const eF = at(b, k * (w / 2 + 0.15), top - 0.05, 0.2), eB = at(b, k * (w / 2 + 0.15), top - 0.05, -depth);
      out.quad(mats.roof, eF, eB, ridgeB, ridgeF, [k * b.x[0], 1, k * b.x[2]]);
    }
    out.tri(wall, at(b, -w / 2, top, 0), at(b, w / 2, top, 0), at(b, 0, top + rise - 0.05, 0), b.z);
  }
  if (lod >= 2) return;
  const win = mats.trim(str(p, 'trim', 'materials/trims/generic/window-4'));
  out.panel(win, b, 0, h * 0.5, 0.012, w * 0.62, h * 0.6);
  if (lod === 0) out.box(mats.plain('frame', 0.6), b, 0, h * 0.2 - 0.03, 0.04, w * 0.7, 0.05, 0.08);
}

/** A roof window: a glazed frame lying on the roof plane. */
export function roofWindowPart(env: PartEnv, p: Params, centre: P3, down: P3, side: P3, normal: P3): void {
  const { out, mats, lod } = env;
  if (lod >= 2) return;
  const w = num(p, 'widthM', 0.8), h = num(p, 'heightM', 1.1);
  const c = add3(centre, scale3(normal, 0.05));
  const corner = (i: number, j: number) => add3(c, add3(scale3(side, (i * w) / 2), scale3(down, (j * h) / 2)));
  out.quad(mats.glass, corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1), normal);
  if (lod === 0) out.beam(mats.metal, sub3(corner(-1, 1), scale3(down, 0.02)), sub3(corner(1, 1), scale3(down, 0.02)), 0.06, normal);
}

/** A snow-guard bar between two points on the roof, with brackets. */
export function snowGuardPart(env: PartEnv, a: P3, b: P3, normal: P3): void {
  const { out, mats, lod } = env;
  if (lod >= 2) return;
  const lift = scale3(normal, 0.14);
  out.beam(mats.metal, add3(a, lift), add3(b, lift), 0.045, normal);
  if (lod === 0) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = Math.max(2, Math.min(6, Math.round(len / 2)));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const p: P3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      out.beam(mats.metal, p, add3(p, lift), 0.03, [b[0] - a[0], 0, b[2] - a[2]]);
    }
  }
}

/** Gutter along an eave edge (a → b, at the outer edge of the overhang) and one downpipe. */
export function gutterPart(env: PartEnv, a: P3, b: P3, out3: P3, pipeAt: P3 | null): void {
  const { out, mats, lod } = env;
  if (lod >= 2) return;
  const o = scale3(out3, 0.08);
  out.beam(mats.metal, add3(add3(a, o), [0, -0.08, 0]), add3(add3(b, o), [0, -0.08, 0]), 0.12, [0, 1, 0]);
  if (pipeAt && lod === 0) {
    const top = pipeAt[1];
    out.prism(mats.metal, standing(pipeAt[0], 0, pipeAt[2]), 0, 0, 0, 0.045, 0.045, top - 0.1, 6, false);
  }
}
