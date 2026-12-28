/**
 * Road features placed at a point of a road (kind `road-feature`): speed hump, refuge island,
 * manhole and gully, bus bay, level crossing, cattle grid. Ported from GPT chapter 05B `study.js`
 * (entries 24, 27, 28, 29, 56, 57).
 *
 * Anchor: a point with a heading (the road direction, degrees, 0 = +x). Without an anchor the
 * showroom draws the feature on a 30 m stretch of 7 m road along x.
 *
 *   feature: speed-hump | refuge-island | manhole | bus-bay | level-crossing | cattle-grid
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { Generator, Lod } from '../../core/generator.ts';
import { Kit, Materials, num, PAINT, Path, pointOf, rect, sizeOf, STEP } from './common.ts';
import { drawComponent } from './component.ts';
import { paintMarking, PAINT_LIFT } from './marking.ts';
import { showroom05b } from './showroom05b.ts';
import { GPT } from './study.ts';

type Spec = Record<string, unknown>;

/** Speed hump: a cosine bump with white chevron bands (GPT 27). */
function speedHump(kit: Kit, mats: Materials, e: Entry, path: Path, mid: number, half: number, lod: Lod): void {
  const l = num(e.lengthM, 3.7), h = num(e.heightM, 0.12);
  const n = [36, 18, 6, 2][lod]!;
  const asphalt = kit.sheet(mats.surface(e.surface as string | undefined, 'materials/road/asphalt', '#595e64'));
  const paint = kit.sheet(mats.plain(PAINT.white, 0.6));
  const y = (u: number) => h * 0.5 * (1 + Math.cos(Math.PI * u));
  for (let j = 0; j < n; j++) {
    const u0 = -1 + (2 * j) / n, u1 = -1 + (2 * (j + 1)) / n;
    const s0 = mid + (u0 * l) / 2, s1 = mid + (u1 * l) / 2;
    const sheet = lod <= 1 && j % 6 < 2 ? paint : asphalt;
    sheet.quad(path.at(s0, -half, y(u0)), path.at(s1, -half, y(u1)), path.at(s1, half, y(u1)), path.at(s0, half, y(u0)));
  }
}

/** Refuge island: a raised kerbed island with two bollards (GPT 28). */
function refugeIsland(kit: Kit, mats: Materials, e: Entry, path: Path, mid: number, lod: Lod): void {
  const l = num(e.lengthM, 7), w = num(e.widthM, 1.25), h = num(e.heightM, 0.18);
  kit.sheet(mats.part(e.kerb as Spec, 'materials/road/cobbles', '#ada899')).sweep(path, rect(-w / 2, w / 2, -0.02, h), mid - l / 2, mid + l / 2, STEP[lod]!);
  if (lod > 1) return;
  const post = kit.sheet(mats.plain(String(e.postColour ?? PAINT.yellow), 0.5));
  const cap = kit.sheet(mats.plain(PAINT.dark, 0.5));
  for (const k of [-1, 1]) {
    post.block(path, mid + k * (l / 2 - 0.5), 0, h, 0.17, 0.17, 1);
    cap.block(path, mid + k * (l / 2 - 0.5), 0, h + 1, 0.21, 0.21, 0.18);
  }
}

/** Manhole cover in the lane and a gully grate at the kerb (GPT 29). */
function manhole(kit: Kit, mats: Materials, e: Entry, path: Path, mid: number, half: number, lod: Lod): void {
  const iron = kit.sheet(mats.plain(String(e.colour ?? '#313d42'), 0.55, 0.5));
  const r = num(e.radiusM, 0.39), o = num(e.laneOffsetM, -1);
  const segs = [16, 10, 6, 4][lod]!;
  const c = path.at(mid, o, PAINT_LIFT);
  for (let j = 0; j < segs; j++) {
    const a0 = (j / segs) * Math.PI * 2, a1 = ((j + 1) / segs) * Math.PI * 2;
    iron.tri(c, [c[0] + r * Math.cos(a1), c[1], c[2] + r * Math.sin(a1)], [c[0] + r * Math.cos(a0), c[1], c[2] + r * Math.sin(a0)]);
  }
  if (lod > 1) return;
  if (lod === 0) {
    // Cover bars (GPT: eleven strokes along the road, shorter towards the rim).
    const bars = kit.sheet(mats.plain('#687071', 0.6, 0.4));
    for (let j = -5; j <= 5; j++) {
      const l = (0.66 - Math.abs(j) * 0.06) * (r / 0.39) / 2;
      bars.band(path, o + j * 0.06 * (r / 0.39) - 0.01, o + j * 0.06 * (r / 0.39) + 0.01, PAINT_LIFT * 2, mid - l, mid + l, 2 * l);
    }
  }
  // Gully grate: dark plate with lighter bars, against the kerb.
  const g = -half + 0.31;
  iron.band(path, g - 0.23, g + 0.23, PAINT_LIFT, mid - 0.3, mid + 0.3, 0.6);
  if (lod === 0) {
    const bars = kit.sheet(mats.plain('#687071', 0.6, 0.4));
    for (let j = -5; j <= 5; j++) bars.band(path, g - 0.2, g + 0.2, PAINT_LIFT * 2, mid + j * 0.05 - 0.01, mid + j * 0.05 + 0.01, 0.02);
  }
}

/** Bus bay: a lay-by beside the lane with the Swiss yellow zigzag (GPT 24). */
function busBay(kit: Kit, mats: Materials, e: Entry, path: Path, mid: number, half: number, lod: Lod): void {
  const l = num(e.lengthM, 17), w = num(e.widthM, 2.5), taper = num(e.taperM, 6);
  const sheet = kit.sheet(mats.surface(e.surface as string | undefined, 'materials/road/asphalt', '#595e64', GPT.A));
  const st = path.stations(mid - l / 2 - taper, mid + l / 2 + taper, STEP[lod]!);
  const width = (s: number) => w * Math.max(0, Math.min(1, (l / 2 + taper - Math.abs(s - mid)) / taper));
  for (let i = 1; i < st.length; i++) {
    const a = st[i - 1]!, b = st[i]!;
    sheet.quad(path.at(a, -half - width(a), 0.001), path.at(b, -half - width(b), 0.001), path.at(b, -half, 0.001), path.at(a, -half, 0.001));
  }
  if (lod > 2) return;
  const paint = kit.sheet(mats.plain(String(e.colour ?? PAINT.yellow), 0.6));
  const zig = num(e.zigzagM, 2), o = -half - w / 2;
  for (let s = mid - l / 2, k = 1; s < mid + l / 2 - 0.1; s += zig, k = -k) {
    const a = path.at(s, o + (k * w) / 2 * 0.8, PAINT_LIFT), b = path.at(s + zig, o - (k * w) / 2 * 0.8, PAINT_LIFT);
    const d: [number, number] = [b[0] - a[0], b[2] - a[2]];
    const n = Math.hypot(d[0], d[1]) || 1, t = 0.06;
    const px = (-d[1] / n) * t, pz = (d[0] / n) * t;
    paint.quad([a[0] - px, a[1], a[2] - pz], [b[0] - px, b[1], b[2] - pz], [b[0] + px, b[1], b[2] + pz], [a[0] + px, a[1], a[2] + pz]);
    paint.quad([a[0] + px, a[1], a[2] + pz], [b[0] + px, b[1], b[2] + pz], [b[0] - px, b[1], b[2] - pz], [a[0] - px, a[1], a[2] - pz]);
  }
}

/** Level crossing: track panels across the road, rails, and raised red and white booms (GPT 56). */
function levelCrossing(kit: Kit, mats: Materials, e: Entry, path: Path, mid: number, half: number, lod: Lod): void {
  const gauge = num(e.gaugeM, 1.435), band = num(e.bandM, 3);
  // The railway crosses at right angles: a path across the road through `mid`.
  const c = path.at(mid);
  const track = Path.straight(c[0], c[2], path.yaw(mid) + Math.PI / 2, num(e.trackLengthM, 40));
  const tl = track.length;
  kit.sheet(mats.lib('materials/road/gravel', '#ada899', true)).band(track, -band / 2, band / 2, -0.01, 0, tl, STEP[lod]! * 2);
  kit.sheet(mats.part(e.panels as Spec, 'materials/wall/plaster', '#7c7d7a', true)).band(track, -band / 2, band / 2, 0.012, tl / 2 - half, tl / 2 + half, 2 * half);
  const steel = kit.sheet(mats.plain('#5a6064', 0.4, 0.6));
  for (const k of [-1, 1]) steel.sweep(track, rect(k * (gauge / 2) - 0.035, k * (gauge / 2) + 0.035, -0.01, 0.06), 0, tl, STEP[lod]! * 2);
  if (lod > 1) return;
  const dark = kit.sheet(mats.plain(PAINT.dark, 0.5));
  const white = kit.sheet(mats.plain(PAINT.white, 0.5));
  const red = kit.sheet(mats.plain(PAINT.red, 0.5));
  const segments = lod === 0 ? 10 : 4;
  for (const k of [-1, 1]) {
    // Post beside the road on each side, boom raised almost upright (open).
    const sPost = mid + k * (band / 2 + 1.1), oPost = -k * (half + 0.32);
    dark.block(path, sPost, oPost, 0, 0.37, 0.37, 1.3);
    const base = path.at(sPost, oPost, 1.3);
    const lean = path.at(sPost, oPost + k * 0.25, 1.3);
    const dir: [number, number] = [lean[0] - base[0], lean[2] - base[2]];
    const len = Math.hypot(dir[0], dir[1]) || 1;
    for (let j = 0; j < segments; j++) {
      const a = (j * 3.6) / segments, b = ((j + 1) * 3.6) / segments;
      const p = (t: number): [number, number, number] => [base[0] + (dir[0] / len) * t * 0.27, base[1] + t * 0.96, base[2] + (dir[1] / len) * t * 0.27];
      (j % 2 ? white : red).beam(p(a), p(b), 0.11);
    }
  }
}

/** Cattle grid: a dark pit with steel bars across the road and short side rails (GPT 57). */
function cattleGrid(kit: Kit, mats: Materials, e: Entry, path: Path, mid: number, half: number, lod: Lod): void {
  const l = num(e.lengthM, 2.4), pitch = num(e.barPitchM, 0.126);
  kit.sheet(mats.plain('#191e22', 0.9)).band(path, -half, half, -0.07, mid - l / 2, mid + l / 2, l);
  const bars = kit.sheet(mats.plain(String(e.colour ?? '#9c9b92'), 0.45, 0.6));
  const n = Math.floor(l / pitch / 2);
  const every = lod === 0 ? 1 : lod === 1 ? 2 : 4;
  if (lod <= 2) for (let j = -n; j <= n; j += every) bars.sweep(path, rect(-half, half, -0.07, 0.012), mid + j * pitch - 0.034, mid + j * pitch + 0.034, 1);
  if (lod > 1) return;
  const rail = kit.sheet(mats.plain(PAINT.dark, 0.5, 0.4));
  for (const k of [-1, 1]) {
    for (let s = mid - l / 2 - 0.4; s <= mid + l / 2 + 0.41; s += (l + 0.8) / 2) rail.block(path, s, k * (half + 0.05), 0, 0.1, 0.1, 1.1);
    for (const y of [0.47, 1.05]) rail.sweep(path, rect(k * (half + 0.05) - 0.04, k * (half + 0.05) + 0.04, y - 0.045, y + 0.045), mid - l / 2 - 0.4, mid + l / 2 + 0.4, 1);
  }
}

export const roadFeature: Generator = {
  kind: 'road-feature',
  anchor: 'point',
  build(entry, ctx) {
    const mats = new Materials(ctx);
    const kit = new Kit();
    const { at, yaw } = pointOf(ctx);
    const mapped = !!ctx.anchor;
    const preview = (entry.preview as Spec | undefined) ?? {};
    const roadWidth = num(entry.roadWidthM, num(preview.roadWidthM, 7));
    const half = roadWidth / 2;
    const lod = ctx.lod;
    // Showroom: GPT 05B study, a 180 m road along z through the plot, the feature at its middle.
    const room = mapped ? null : showroom05b(ctx, { frameM: num(preview.frameM, 8), riderM: num(preview.riderM, 0), name: entry.id });
    const L = room ? room.path.length : Math.max(12, num(entry.lengthM, 4) + 8);
    const path = room ? room.path : Path.straight(at[0], at[1], yaw, L);
    const mid = L / 2;
    if (room) {
      const road = kit.sheet(mats.surface('surfaces/road/worn-asphalt', 'materials/road/asphalt', GPT.A, GPT.A));
      const gap = entry.feature === 'cattle-grid' ? num(entry.lengthM, 2.4) / 2 : 0;
      road.band(path, -half, half, 0, 0, mid - gap, (mid - gap) / 4);
      road.band(path, -half, half, 0, mid + gap, L, (mid - gap) / 4);
      const edge = typeof preview.edge === 'string' && ctx.catalogue.has(preview.edge) ? ctx.catalogue.get(preview.edge) : undefined;
      if (edge && lod <= 2) for (const k of [-1, 1]) paintMarking(kit, mats, edge, path, { offset: k * (half - 0.22), s0: 0, s1: L, lod });
      const kerb = typeof preview.kerb === 'string' && ctx.catalogue.has(preview.kerb) ? ctx.catalogue.get(preview.kerb) : undefined;
      if (kerb) drawComponent(kit, mats, ctx, kerb, path, half, -1, lod, mid - 85, mid + 85, { sidewalk: 0 });
    }
    // The showroom repeats some features along the road (GPT: manholes every 10 m).
    const repeat = room ? num(preview.repeatM, 0) : 0;
    const stations = repeat ? Array.from({ length: Math.floor(88 / repeat) * 2 + 1 }, (_, i) => mid + (i - Math.floor(88 / repeat)) * repeat) : [mid];
    for (const m of stations) {
      switch (String(entry.feature)) {
        case 'speed-hump': speedHump(kit, mats, entry, path, m, half, lod); break;
        case 'refuge-island': refugeIsland(kit, mats, entry, path, m, lod); break;
        case 'manhole': manhole(kit, mats, entry, path, m, half, lod); break;
        case 'bus-bay': busBay(kit, mats, entry, path, m, half, lod); break;
        case 'level-crossing': levelCrossing(kit, mats, entry, path, m, half, lod); break;
        case 'cattle-grid': cattleGrid(kit, mats, entry, path, m, half, lod); break;
      }
    }
    if (room) return room.finish(kit.build(entry.id));
    const group = new THREE.Group();
    group.add(kit.build(entry.id));
    return { object: group, size: sizeOf(group) };
  },
};
