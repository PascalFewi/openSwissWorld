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
import { Kit, lineOf, Materials, num, Path, pointOf, rect, sizeOf, STEP } from './common.ts';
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

export const tunnelPortal: Generator = {
  kind: 'tunnel-portal',
  anchor: 'point',
  build(entry, ctx) {
    const mats = new Materials(ctx);
    const kit = new Kit();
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
