/**
 * Facade decoration fitted to a wall: bands (painted, sgraffito, carved frieze, string course,
 * cornice, rustication), corner stones, timber framing, log-corner ends and crenellations.
 * LOD 0 uses thin boxes, LOD 1 flat quads, LOD 2 and 3 nothing (the plain wall colour reads
 * better from afar than sub-pixel stripes, DESIGN-SPEC §3.3).
 */
import { at, type Basis } from '../mesh.ts';
import { num, role, str, type Params, type PartEnv } from './common.ts';

const BAND_TRIM = 'materials/trims/generic/ornament-band';

/** A horizontal band from u0 to u1 with its bottom at y. */
export function bandPart(env: PartEnv, p: Params, b: Basis, u0: number, u1: number, y: number): void {
  const { out, mats, lod } = env;
  if (lod >= 2 || u1 - u0 < 0.3) return;
  const style = str(p, 'style', 'painted');
  const h = num(p, 'heightM', style === 'cornice' ? 0.3 : 0.22);
  const proj = num(p, 'projectionM', style === 'cornice' ? 0.28 : style === 'string' ? 0.06 : 0);
  const colour = role(p, 'colour', style === 'carved' ? 'timber' : 'light');
  const len = u1 - u0, cu = (u0 + u1) / 2;
  if (style === 'sgraffito' || style === 'carved') {
    // The ornament trim is a single cell: one quad per metre so the pattern keeps its scale.
    const m = mats.trim(str(p, 'trim', BAND_TRIM), colour);
    const n = Math.max(1, Math.round(len / num(p, 'cellM', 1)));
    for (let i = 0; i < n; i++) out.panel(m, b, u0 + ((i + 0.5) * len) / n, y + h / 2, 0.012 + (style === 'carved' ? 0.04 : 0), len / n, h);
    if (style === 'carved' && lod === 0) out.box(mats.timber, b, cu, y + h + 0.03, 0.05, len, 0.06, 0.1, ['z-']);
    return;
  }
  const m = colour === 'stone' ? mats.stone : colour === 'timber' ? mats.timber : mats.plain(colour, 0.85);
  if (style === 'rustication') {
    // Horizontal grooves over the ground floor of city blocks: dark thin lines.
    const lines = Math.max(2, Math.round(num(p, 'rowsM', 3) / 0.45));
    for (let i = 1; i <= lines; i++) out.panel(mats.plain('dark', 0.9), b, cu, y + i * 0.45, 0.008, len, 0.035);
    return;
  }
  if (proj > 0.001 && lod === 0) {
    out.box(m, b, cu, y + h / 2, proj / 2, len + (style === 'cornice' ? proj * 2 : 0), h, proj, ['z-']);
  } else out.panel(m, b, cu, y + h / 2, 0.01 + proj, len, h);
}

/** Corner stones up one end of a wall: alternating long and short blocks (sign: +1 at u = len end). */
export function quoinsPart(env: PartEnv, p: Params, b: Basis, uCorner: number, sign: 1 | -1, y0: number, y1: number): void {
  const { out, mats, lod } = env;
  if (lod >= 2 || y1 - y0 < 0.5) return;
  const block = num(p, 'blockM', 0.42);
  const colour = role(p, 'colour', 'stone');
  const m = colour === 'stone' ? mats.stone : mats.plain(colour, 0.85);
  const n = Math.max(2, Math.round((y1 - y0) / block));
  const h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const w = i % 2 ? num(p, 'shortM', 0.28) : num(p, 'longM', 0.45);
    const u = uCorner - sign * (w / 2);
    if (lod === 0) out.box(m, b, u, y0 + (i + 0.5) * h, 0.02, w, h - 0.03, 0.04, ['z-']);
    else out.panel(m, b, u, y0 + (i + 0.5) * h, 0.01, w, h - 0.03);
  }
}

/** Timber framing (Riegelhaus, Basel): posts, rails at floor lines and braces. */
export function timberFramePart(env: PartEnv, p: Params, b: Basis, u0: number, u1: number, y0: number, y1: number, avoid: Array<[number, number]>): void {
  const { out, mats, lod } = env;
  if (lod >= 2 || u1 - u0 < 1 || y1 - y0 < 1) return;
  const t = num(p, 'beamM', 0.16);
  const colour = role(p, 'colour', 'timber');
  const m = colour === 'timber' ? mats.timber : mats.plain(colour, 0.8);
  const z = lod === 0 ? 0.025 : 0.01;
  const strip = (u: number, y: number, su: number, sv: number) =>
    lod === 0 ? out.box(m, b, u, y, z, su, sv, 0.05, ['z-']) : out.panel(m, b, u, y, z, su, sv);
  strip((u0 + u1) / 2, y0 + t / 2, u1 - u0, t);
  strip((u0 + u1) / 2, y1 - t / 2, u1 - u0, t);
  const spacing = num(p, 'spacingM', 1.2);
  const n = Math.max(1, Math.round((u1 - u0) / spacing));
  const blocked = (u: number) => avoid.some(([a, c]) => u > a - t && u < c + t);
  for (let i = 0; i <= n; i++) {
    const u = u0 + ((u1 - u0) * i) / n;
    if (i > 0 && i < n && blocked(u)) continue;
    strip(Math.min(u1 - t / 2, Math.max(u0 + t / 2, u)), (y0 + y1) / 2, t, y1 - y0);
  }
  if (lod === 0) {
    // Braces in the end fields, leaning towards the corners.
    for (const [i, k] of [[0, 1], [n - 1, -1]] as const) {
      const ua = u0 + ((u1 - u0) * i) / n, ub = u0 + ((u1 - u0) * (i + 1)) / n;
      if (blocked((ua + ub) / 2)) continue;
      const a = at(b, k > 0 ? ua + t : ub - t, y0 + t, z), c = at(b, k > 0 ? ub - t : ua + t, y1 - t, z);
      out.beam(m, a, c, t * 0.8, b.z, ['z-']);
    }
  }
}

/** Projecting log ends at a corner of a log wall (Strickbau), every `courseM` up the wall. */
export function logCornersPart(env: PartEnv, p: Params, b: Basis, uCorner: number, sign: 1 | -1, y0: number, y1: number): void {
  const { out, mats, lod } = env;
  if (lod >= 1 || y1 - y0 < 0.5) return;
  const course = num(p, 'courseM', 0.5);
  const proj = num(p, 'projectionM', 0.22);
  const n = Math.min(16, Math.floor((y1 - y0) / course));
  for (let i = 0; i < n; i++) out.box(mats.timber, b, uCorner + sign * (proj / 2), y0 + (i + 0.5) * course, 0.06, proj, course * 0.42, 0.18);
}

/** Merlons along the top of a wall (castle, ruin, fortified tower). */
export function crenellationPart(env: PartEnv, p: Params, b: Basis, u0: number, u1: number, top: number): void {
  const { out, mats, lod } = env;
  if (lod >= 3) return;
  const w = num(p, 'merlonM', 0.8), h = num(p, 'heightM', 0.9), t = num(p, 'thicknessM', 0.5);
  const len = u1 - u0;
  const n = Math.max(1, Math.floor(len / (w * 2)));
  const m = mats.wall;
  if (lod === 2) {
    out.box(m, b, (u0 + u1) / 2, top + h * 0.25, -t / 2, len, h * 0.5, t, ['y-']);
    return;
  }
  for (let i = 0; i < n; i++) out.box(m, b, u0 + ((i + 0.5) * len) / n, top + h / 2, -t / 2, w, h, t, ['y-']);
}
