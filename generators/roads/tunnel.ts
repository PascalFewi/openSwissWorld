/**
 * Tunnel portals (kind `tunnel-portal`) and avalanche galleries (kind `avalanche-gallery`).
 * Ported from GPT chapter 05B `study.js` (entries 48–50): a hood of wall, roof and inner arch
 * segments every 4 m, a dark end plane, a rock mass around the portal; galleries replace the
 * valley wall by pillars and carry an earth cover.
 *
 * Portal anchor: a point with heading (the direction into the tunnel). The portal face is at the
 * point; the hood runs `hood.lengthM` into the mountain. Gallery anchor: a line, the covered stretch.
 * Both keep the road level at y = 0. The mountain side of a gallery is on the left of the line
 * unless `mountainSide: right`.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Generator, Lod, Vec2 } from '../../core/generator.ts';
import { Kit, lineOf, Materials, num, Path, pointOf, rect, type Sheet, sizeOf, STEP, type Vec3 } from './common.ts';
import { showroomRoad } from './structure-study.ts';
import { GPT, plot05b, Study } from './study.ts';

type Spec = { material?: string; colour?: string; [k: string]: unknown };

interface Hood {
  clearWidthM?: number;
  clearHeightM?: number;
  wallM?: number;
  roofM?: number;
  segmentM?: number;
  arch?: boolean;
  material?: string;
  colour?: string;
  pillars?: Spec & { alongM?: number };
  lights?: { everyM?: number; colour?: string };
  cover?: { surface?: string; depthM?: number };
  floor?: { surface?: string };
  track?: { gaugeM?: number; sleeperM?: number };
}

/** The covered section along a path: walls (or pillars), roof, inner arch, lights, floor. */
function drawHood(kit: Kit, mats: Materials, ctx: BuildContext, hood: Hood, path: Path, lod: Lod, mountain: number, gallery: boolean): void {
  const half = (hood.clearWidthM ?? 7.96) / 2, H = hood.clearHeightM ?? 5.53;
  const wall = hood.wallM ?? 1, roof = hood.roofM ?? 0.74;
  const concrete = kit.sheet(mats.part(hood, 'materials/wall/plaster', '#ada899'));
  const L = path.length, step = STEP[lod]!;
  // Mountain-side wall, roof slab.
  concrete.sweep(path, rect(mountain * half, mountain * (half + wall), 0, H + roof), 0, L, step);
  concrete.sweep(path, rect(-half - wall, half + wall, H, H + roof), 0, L, step);
  // Valley side: a full wall for tunnels, pillars for galleries.
  const seg = hood.segmentM ?? 4;
  if (gallery) {
    const pl = hood.pillars?.alongM ?? 0.72;
    const pm = kit.sheet(mats.part(hood.pillars, 'materials/wall/plaster', '#ada899'));
    for (let s = pl / 2; s <= L - pl / 2 + 1e-6; s += seg) pm.block(path, s, -mountain * (half + wall / 2), 0, pl, wall, H);
    // Valley-side edge beam under the roof.
    concrete.sweep(path, rect(-mountain * half, -mountain * (half + wall), H - 0.5, H), 0, L, step);
  } else {
    concrete.sweep(path, rect(-mountain * half, -mountain * (half + wall), 0, H + roof), 0, L, step);
  }
  if (hood.arch && lod <= 1) {
    // Inner arch ring every segment: two quarter circles of radius 2 m on 3.5 m walls (GPT 48).
    const ring = kit.sheet(mats.lib('materials/stone/masonry', '#7d7b72'));
    const n = lod === 0 ? 8 : 4, r = Math.min(2, half / 2), spring = H - r;
    for (let s = seg / 2; s < L; s += seg)
      for (const k of [-1, 1])
        for (let j = 0; j < n; j++) {
          const a0 = (j * Math.PI) / 2 / n, a1 = ((j + 1) * Math.PI) / 2 / n;
          const cx = k * (half - r);
          const p = (a: number, d: number): [number, number] => [cx + k * (r - d) * Math.cos(a), spring + (r - d) * Math.sin(a)];
          // Convex quad between the outer arc (against wall and roof) and the inner arc, wound outwards.
          const q: Array<[number, number]> = [p(a0, 0), p(a1, 0), p(a1, 0.45), p(a0, 0.45)];
          const ordered = k > 0 ? [q[1]!, q[0]!, q[3]!, q[2]!] : q;
          ring.sweep(path, ordered, s - 2, s + 2, 4);
        }
  }
  if (hood.lights && lod <= 1) {
    const lamp = kit.sheet(ctx.materials.plain(hood.lights.colour ?? '#fff5ce', { emissive: hood.lights.colour ?? '#fff5ce', roughness: 0.4 }));
    for (let s = 2; s < L; s += hood.lights.everyM ?? 4) lamp.block(path, s, 0, H - 0.08, 2, 0.26, 0.07);
  }
  if (hood.cover && lod <= 2) {
    const d = hood.cover.depthM ?? 0.6;
    kit.sheet(mats.surface(hood.cover.surface, 'materials/ground/grass', '#879c51')).sweep(path, [[-half - wall - 0.2, H + roof], [-half - wall + 0.6, H + roof + d], [half + wall - 0.6, H + roof + d], [half + wall + 0.2, H + roof]], 0, L, step, { closed: false });
  }
  kit.sheet(mats.surface(hood.floor?.surface, 'materials/road/asphalt', '#595e64')).band(path, -half, half, 0, 0, L, step);
  if (hood.track && lod <= 1) {
    const sleeper = kit.sheet(mats.lib('materials/timber/planks', '#805537'));
    const steel = kit.sheet(mats.plain('#5a6064', 0.4, 0.6));
    const gauge = hood.track.gaugeM ?? 1.435;
    if (lod === 0) for (let s = 0.3; s < L; s += hood.track.sleeperM ?? 0.65) sleeper.block(path, s, 0, 0.01, 0.24, 2.6, 0.13);
    for (const k of [-1, 1]) steel.sweep(path, rect(k * gauge / 2 - 0.035, k * gauge / 2 + 0.035, 0.14, 0.2), 0, L, step);
  }
}

/** Numbers of an input list, or []. */
function list(v: unknown): number[] {
  return Array.isArray(v) ? v.map(Number).filter((x) => Number.isFinite(x)) : [];
}

/** Height of the opening's soffit at lateral offset o (segmental arch on straight walls). */
export function archAt(o: number, width: number, clear: number): number {
  const half = width / 2;
  const rise = Math.min(half, clear * 0.45);
  const spring = clear - rise;
  const u = Math.min(1, Math.abs(o) / half);
  return spring + rise * Math.sqrt(1 - u * u);
}

/**
 * A wall piece on a path between stations/offsets a and b (its front edge), `back` = the (along,
 * across) step to its back face, with bottoms and tops (above the path) at a and at b: a solid
 * whose top slopes from a to b, so a row of pieces gives a wall with a smooth top. With `backTop`,
 * the back face at the top is that step instead (a battered wall: thin at the top, thick at the
 * foot). Faces are wound outwards.
 */
export function slab(sheet: Sheet, path: Path, a: Vec2, b: Vec2, back: Vec2, bottom: [number, number], top: [number, number], backTop: Vec2 = back): void {
  const at = (p: Vec2, k: number, y: number, s: Vec2 = back): Vec3 => path.at(p[0] + s[0] * k, p[1] + s[1] * k, y);
  const v: Vec3[] = [at(a, 0, bottom[0]), at(b, 0, bottom[1]), at(b, 1, bottom[1]), at(a, 1, bottom[0])];
  v.push(at(a, 0, top[0]), at(b, 0, top[1]), at(b, 1, top[1], backTop), at(a, 1, top[0], backTop));
  const c = v.reduce((m, p) => [m[0] + p[0] / 8, m[1] + p[1] / 8, m[2] + p[2] / 8] as Vec3, [0, 0, 0] as Vec3);
  const face = (i: number, j: number, k: number, l: number): void => {
    const [p, q, r, w] = [v[i]!, v[j]!, v[k]!, v[l]!];
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], t = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const n = [u[1]! * t[2]! - u[2]! * t[1]!, u[2]! * t[0]! - u[0]! * t[2]!, u[0]! * t[1]! - u[1]! * t[0]!];
    const out = n[0]! * (p[0] - c[0]) + n[1]! * (p[1] - c[1]) + n[2]! * (p[2] - c[2]);
    if (out >= 0) sheet.quad(p, q, r, w);
    else sheet.quad(p, w, r, q);
  };
  face(0, 1, 5, 4); // front
  face(2, 3, 7, 6); // back
  face(4, 5, 6, 7); // top
  face(0, 3, 2, 1); // bottom
  face(3, 0, 4, 7); // end a
  face(1, 2, 6, 5); // end b
}

/**
 * A portal measured at a tunnel mouth (world/pipeline/portals.py; docs/domains/infrastructure.md
 * part 3). Local frame: the mouth on the formation at the origin, +x into the tunnel, offsets to
 * the left of that direction. A headwall square to the axis with the opening, its coping at
 * `faceTopM` (every `faceStepM` from right to left; negative where another way passes: no wall
 * there); a cap of ground over the strip behind it (`capM`); a lined bore a few metres in, closed
 * by a dark plane; wing walls angled back along the approach on both sides from `wingOffsetM`,
 * `wingThickM` thick at the top and battered to `wingFootM` at the foot (`wingTopM`: left, right;
 * their tops every `wingStepM`, sloping down to the ground).
 */
function mappedPortal(kit: Kit, mats: Materials, entry: Entry, ctx: BuildContext): void {
  const inputs = ctx.inputs;
  const hood = (entry.hood as Hood | undefined) ?? {};
  const lod = ctx.lod;
  const width = num(inputs.openingM, hood.clearWidthM ?? 7.96);
  const clear = num(inputs.clearM, hood.clearHeightM ?? 5.53);
  const step = num(inputs.faceStepM, 1);
  const tops = list(inputs.faceTopM);
  const halfFace = ((tops.length - 1) * step) / 2;
  const cap = num(inputs.capM, 2.5);
  const T = 0.8; // face wall thickness, standing in front of the mouth
  const axis = new Path([[-30, 0], [40, 0]]);
  const S = 30; // station of the mouth on the axis path
  const wall = kit.sheet(mats.part(hood, 'materials/wall/plaster', '#ada899'));
  const face = (entry.face as Spec | undefined) ?? {};
  const ground = kit.sheet(mats.part(face, 'materials/ground/rock', '#948e80'));
  const half = width / 2;
  const bore = num(inputs.boreM, 8);
  const topAt = (o: number): number => {
    if (!tops.length) return clear + 1;
    const x = (o + halfFace) / step;
    const i = Math.max(0, Math.min(tops.length - 1, Math.floor(x)));
    const j = Math.min(tops.length - 1, i + 1);
    const a = Math.max(0, tops[i]!), b = Math.max(0, tops[j]!);
    return a + (b - a) * Math.max(0, Math.min(1, x - i));
  };
  // A negative top: another way passes there, no wall.
  const open = (o: number): boolean => tops.length > 0 && tops[Math.max(0, Math.min(tops.length - 1, Math.round((o + halfFace) / step)))]! < 0;
  // Face wall, in vertical strips with sloping tops: finer over the opening, whose soffit is the arch.
  const strips: Array<[number, number]> = [];
  for (let o = -halfFace; o < halfFace - 1e-6; ) {
    const fine = Math.abs(o) < half + 0.5 && lod <= 1;
    const w = Math.min(fine ? 0.25 : 0.5, halfFace - o);
    strips.push([o, o + w]);
    o += w;
  }
  const soffit = (o: number): number => (Math.abs(o) < half - 1e-6 ? archAt(o, width, clear) : -1);
  for (const [a, b] of strips) {
    const o = (a + b) / 2;
    if (open(o)) continue;
    // A strip that straddles the opening's edge keeps the wall's foot.
    const bot: [number, number] = Math.abs(o) < half ? [Math.max(0, soffit(a)), Math.max(0, soffit(b))] : [-1, -1];
    const top: [number, number] = [topAt(a) + 0.3, topAt(b) + 0.3];
    if (Math.max(top[0] - bot[0], top[1] - bot[1]) > 0.05) slab(wall, axis, [S - T, a], [S - T, b], [T, 0], bot, top);
    // The cap: ground over the bore behind the face, up to the coping (the pipeline keeps the
    // terrain out of the bore and at the coping beside it).
    const capBot = (x: number): number => (Math.abs(x) < half + 0.6 ? archAt(Math.min(Math.abs(x), half), width, clear) + 0.6 : -1);
    const cb: [number, number] = [capBot(a), capBot(b)], ct: [number, number] = [topAt(a) + 0.05, topAt(b) + 0.05];
    if (lod <= 2 && Math.max(ct[0] - cb[0], ct[1] - cb[1]) > 0.05) slab(ground, axis, [S, a], [S, b], [Math.max(cap + 1, bore + 4), 0], cb, ct);
  }
  // A band round the opening (voussoirs or a concrete frame).
  if (lod <= 1) {
    const band = kit.sheet(mats.lib('materials/stone/masonry', '#8f8a7f'));
    const n = 16;
    for (let j = 0; j < n; j++) {
      const o0 = -half + (width * j) / n, o1 = -half + (width * (j + 1)) / n;
      const y0 = archAt(o0, width, clear), y1 = archAt(o1, width, clear);
      band.block(axis, S - T - 0.06, (o0 + o1) / 2, Math.min(y0, y1), 0.12, o1 - o0 + 0.01, Math.abs(y1 - y0) + 0.45);
    }
    for (const k of [-1, 1]) band.block(axis, S - T - 0.06, k * (half + 0.2), 0, 0.12, 0.4, archAt(half * 0.999, width, clear));
  }
  // The bore: lined walls and arch a few metres in, the floor, and a dark plane.
  const spring = archAt(half, width, clear);
  for (const k of [-1, 1]) wall.sweep(axis, rect(k * half, k * (half + 0.4), -0.2, spring), S, S + bore, bore);
  const n = lod <= 1 ? 10 : 4;
  for (let j = 0; j < n; j++) {
    const o0 = -half + (width * j) / n, o1 = -half + (width * (j + 1)) / n;
    const y0 = archAt(o0, width, clear), y1 = archAt(o1, width, clear);
    const q: Array<[number, number]> = [[o0, y0 + 0.4], [o0, y0], [o1, y1], [o1, y1 + 0.4]];
    wall.sweep(axis, q, S, S + bore, bore);
  }
  kit.sheet(mats.surface(hood.floor?.surface, 'materials/road/asphalt', '#595e64')).band(axis, -half, half, 0.005, S - T, S + bore, 2);
  const dark = axis.at(S + bore - 0.1);
  kit.sheet(mats.plain('#11161a', 1)).box(dark[0], -0.2, dark[2], 0.1, clear + 0.3, width + 0.1, 0);
  // Wing walls along the approach from inside the carve's edge (`wingOffsetM`), angled back, thin at
  // the top (`wingThickM`) and battered to `wingFootM` at the foot, inside the ground behind.
  const wings = Array.isArray(inputs.wingTopM) ? (inputs.wingTopM as unknown[]) : [];
  const flare = (num(inputs.wingFlareDeg, 10) * Math.PI) / 180;
  const wstep = num(inputs.wingStepM, 1);
  const off = num(inputs.wingOffsetM, half + 0.3);
  const thick = num(inputs.wingThickM, 0.8);
  const footT = Math.max(thick, num(inputs.wingFootM, thick));
  [1, -1].forEach((side, w) => {
    const wt = list(wings[w]);
    if (wt.length < 2) return;
    const L = (wt.length - 1) * wstep;
    // Offsets to the left are towards −z in the local frame; the wall runs from the face outwards.
    const z0 = -side * off;
    const start: Vec2 = [S - 30, z0];
    const end: Vec2 = [start[0] - L * Math.cos(flare), z0 - side * L * Math.sin(flare)];
    const path = new Path([start, end]);
    // Front face on the line, the wall away from the way; a sloping coping.
    for (let i = 0; i + 1 < wt.length; i++)
      slab(wall, path, [i * wstep, 0], [(i + 1) * wstep + 0.02, 0], [0, -side * footT], [-1, -1], [wt[i]!, wt[i + 1]!], [0, -side * thick]);
  });
}

export const tunnelPortal: Generator = {
  kind: 'tunnel-portal',
  anchor: 'point',
  build(entry, ctx) {
    const mats = new Materials(ctx);
    const kit = new Kit();
    if (ctx.inputs.portal === true && ctx.anchor?.type === 'point') {
      mappedPortal(kit, mats, entry, ctx);
      const group = new THREE.Group();
      group.add(kit.build(entry.id));
      return { object: group, size: sizeOf(group) };
    }
    const hood = (entry.hood as Hood | undefined) ?? {};
    // Showroom: GPT's portal at the origin with the tunnel running towards +z (study.js 48–49).
    const showroom = !ctx.anchor;
    const { at, yaw } = showroom ? { at: [0, 0] as Vec2, yaw: -Math.PI / 2 } : pointOf(ctx);
    const preview = (entry.preview as { hoodLengthM?: number } | undefined) ?? {};
    const length = showroom ? num(preview.hoodLengthM, 44) : num((entry.hood as Hood & { lengthM?: number } | undefined)?.lengthM, 12);
    // The anchor heading points into the tunnel; build the hood from the face inwards.
    const dx = Math.cos(yaw), dz = -Math.sin(yaw);
    const path = new Path([[at[0], at[1]], [at[0] + dx * length, at[1] + dz * length]]);
    drawHood(kit, mats, ctx, hood, path, ctx.lod, 1, false);
    const half = (hood.clearWidthM ?? 7.96) / 2, H = hood.clearHeightM ?? 5.53;
    // Dark end plane: the tunnel continues out of sight.
    const end = path.at(length - 0.2);
    kit.sheet(mats.plain('#151c21', 1)).box(end[0], 0, end[2], 0.15, H, half * 2, yaw);
    const face = (entry.face as Spec & { widthM?: number; heightM?: number } | undefined) ?? {};
    const rock = kit.sheet(mats.part(face, 'materials/ground/rock', '#948e80'));
    const fw = face.widthM ?? 63, fh = face.heightM ?? 12;
    // Rock mass over and beside the hood (GPT: a 63 m block and two side blocks), starting 2 m
    // behind the portal face so that the hood stands out of the slope.
    const massLength = Math.max(2, length - 1), back = path.at(2 + massLength / 2);
    if (ctx.lod <= 2) {
      rock.box(back[0], H + 0.74, back[2], massLength, fh - H, fw, yaw);
      for (const k of [-1, 1]) {
        const side = path.at(2 + massLength / 2, k * (half + 1 + (fw / 2 - half - 1) / 2));
        rock.box(side[0], 0, side[2], massLength, H + 0.74, fw / 2 - half - 1, yaw);
      }
    } else {
      rock.box(back[0], 0, back[2], massLength, fh, fw, yaw);
    }
    const group = new THREE.Group();
    group.add(kit.build(entry.id));
    if (!showroom || ctx.lod > 2 || !ctx.showroom) return { object: group, size: sizeOf(group) };

    // Showroom (GPT study.js): the grass plot, the approach road (or the track in its ballast
    // for a rail portal) and trees kept off the rock mass.
    const st = new Study(ctx, 'portal-study');
    const frame = 14;
    st.keepOrbitClear(frame);
    st.sightLines.push([0, -2, 0, length + 3, fw / 2 + 2]);
    plot05b(st);
    if (hood.track) {
      const gauge = hood.track.gaugeM ?? 1.435;
      showroomRoad(st, 3.5, -90, 0, GPT.S, 7);
      if (ctx.lod <= 1) for (let z = -60; z < 0; z += hood.track.sleeperM ?? 0.65) st.box(0, 0.075, z, 2.6, 0.13, 0.24, GPT.B, 1);
      for (const k of [-1, 1]) st.box((k * gauge) / 2, 0.17, -30, 0.07, 0.06, 60, '#5a6064');
    } else showroomRoad(st, 3.5, -90, 0);
    group.add(st.build('showroom'));
    return { object: group, size: { width: frame, depth: frame, height: 4 }, ownGround: true };
  },
};

export const avalancheGallery: Generator = {
  kind: 'avalanche-gallery',
  anchor: 'line',
  build(entry: Entry, ctx) {
    const mats = new Materials(ctx);
    const kit = new Kit();
    const hood = (entry.hood as Hood | undefined) ?? {};
    // Showroom: GPT's 44 m gallery from the origin towards +z (study.js 50).
    const mapped = ctx.anchor?.type === 'line' || ctx.anchor?.type === 'path';
    const length = num((entry.preview as { lengthM?: number } | undefined)?.lengthM, 44);
    const path = mapped ? lineOf(ctx, entry).path : Path.straight(0, length / 2, -Math.PI / 2, length);
    const mountain = entry.mountainSide === 'right' ? -1 : 1;
    drawHood(kit, mats, ctx, hood, path, ctx.lod, mountain, true);
    if (!mapped) {
      // Showroom slope above the mountain side and a strip of ground on the valley side.
      const half = (hood.clearWidthM ?? 7.96) / 2, wall = hood.wallM ?? 1, H = hood.clearHeightM ?? 5.53;
      const top = H + (hood.roofM ?? 0.74);
      kit.sheet(mats.surface('surfaces/ground/rock', 'materials/ground/rock', '#948e80')).sweep(path, [[mountain * (half + wall), top], [mountain * (half + wall + 14), top + 9]].map((p) => p as [number, number]).sort((a, b) => a[0] - b[0]), 0, path.length, STEP[ctx.lod]! * 2, { closed: false });
      kit.sheet(mats.surface('surfaces/ground/meadow', 'materials/ground/grass', '#879c51')).band(path, -mountain * (half + wall), -mountain * (half + wall + 8), -0.03, 0, path.length, STEP[ctx.lod]! * 2);
    }
    const group = new THREE.Group();
    group.add(kit.build(entry.id));
    if (mapped || ctx.lod > 2 || !ctx.showroom) return { object: group, size: sizeOf(group) };
    const st = new Study(ctx, 'gallery-study');
    const frame = 14;
    st.keepOrbitClear(frame);
    // No trees through the slope above the mountain side.
    st.sightLines.push([mountain * 13, -2, mountain * 13, length + 2, 9]);
    plot05b(st);
    showroomRoad(st, 3.5, -90, 0);
    group.add(st.build('showroom'));
    return { object: group, size: { width: frame, depth: frame, height: 4 }, ownGround: true };
  },
};
