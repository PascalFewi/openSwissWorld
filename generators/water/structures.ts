/**
 * Water structures, ported from the geometry in GPT chapter 03 `src/main.js` (scenes 13, 16–22):
 *
 *   kind: water-barrier   dam (arch), weir, check dam (Geschiebesperre)
 *   kind: water-pier      jetty, finger pier: timber deck on piles
 *   kind: water-quay      quay edge (masonry wall, coping, railing, bollards), breakwater
 *   kind: water-slipway   boat slip: a sloped launch ramp with a submerged end
 *
 * Heights: y = 0 is the water level beside the structure (upstream level for barriers).
 * Lines (mapped geometry wins over the showroom sizes):
 *   barriers  the crest line, upstream on the left (seen in the direction of the line)
 *   quays     the water edge, land on the left, water on the right
 *   piers     from the shore end out into the water
 *   slipways  from the top of the ramp down into the water
 * Without a line, the showroom shape is used: crest or quay along +x (water / downstream
 * towards +z), pier and slipway running from the origin towards +z.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Built, Generator, Vec2 } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import type { SurfaceOptions } from '../../core/materials.ts';
import { rng, seedFor } from '../../core/random.ts';
import { boxesAlong, byLod, everyAlong, foamBlobs, frameOf, lineOr, num, segments, sizeOf, straight, text, yawX, yawZ } from './common.ts';
import { decimateRing, fallingSheet } from './meshes.ts';
import { inGptScene } from './shore-study.ts';
import { createWaterMaterial, DEFAULT_LOOK, lookFrom, type WaterMaterial } from './shader.ts';
import { rect, waterStudy, withStudy, type StudyOptions } from './study.ts';

/**
 * The showroom water around a structure (viewer only, unmapped showroom shape): GPT showed
 * every structure in its scene's water. `preview.water` names the surface type.
 */
function inScene(entry: Entry, ctx: BuildContext, built: Built, ...studies: StudyOptions[]): Built {
  if (!ctx.showroom || ctx.anchor) return built;
  const water = String((entry.preview as { water?: string } | undefined)?.water ?? 'surfaces/water/small-lake');
  return withStudy(built, ...studies.map((s) => waterStudy(ctx, { water, ...s })));
}

const DEG = Math.PI / 180;

/** GPT's scene inputs for a structure: `preview.gptScene` { widthM, waves, flowMps, colour }. */
function gptInputs(entry: Entry, water: string): Record<string, unknown> {
  const g = (entry.preview as { water?: string; gptScene?: Record<string, number | string> } | undefined) ?? {};
  const s = g.gptScene ?? {};
  return { water: g.water ?? water, widthM: s.widthM ?? 40, look: { waves: s.waves, flowMps: s.flowMps, colour: s.colour } };
}

interface Finish {
  material?: string;
  colour?: string;
}

/**
 * The material of a named part (`wall:`, `deck:` …) of an entry: a library material tinted with
 * the part's colour; plain colour from level 2 on, where texture detail is faded out anyway.
 */
function finish(ctx: BuildContext, entry: Entry, key: string, fallback: Required<Finish>, options: SurfaceOptions = {}): THREE.Material {
  const spec = (entry[key] as Finish | undefined) ?? {};
  const tint = spec.colour ?? fallback.colour;
  if (ctx.lod >= 2) return ctx.materials.plain(ctx.materials.colour(tint, ctx.seed), { roughness: options.roughness, metalness: options.metalness });
  return ctx.materials.surface(spec.material ?? fallback.material, { tint, seed: ctx.seed, ...options });
}

function paint(ctx: BuildContext, entry: Entry, key: string, fallback: string, options: { roughness?: number; metalness?: number } = {}): THREE.Material {
  const spec = (entry[key] as Finish | undefined) ?? {};
  return ctx.materials.plain(ctx.materials.colour(spec.colour ?? fallback, ctx.seed), options);
}

/** The animated water running over a weir or check dam. */
function spillWater(ctx: BuildContext, entry: Entry, time: { value: number }): WaterMaterial {
  const base = { ...DEFAULT_LOOK, colour: '#378083', flowMps: 1.2, waves: 0.38, foam: 0.8, depthM: 0.4, vertical: true };
  return createWaterMaterial(ctx.materials, lookFrom((entry.spill as Record<string, unknown>) ?? {}, base), time);
}

/** Moves a whole structure onto a point anchor (position and heading), if there is one. */
function placeOnPoint(object: THREE.Object3D, ctx: BuildContext): void {
  if (ctx.anchor?.type !== 'point') return;
  object.position.set(ctx.anchor.at[0], 0, ctx.anchor.at[1]);
  object.rotation.y = (ctx.anchor.heading ?? 0) * DEG;
}

/** Assembles the result: merged batch, extra objects, animation and disposal. */
function finishBuild(entry: Entry, batch: MeshBatch, extras: THREE.Object3D[], waters: WaterMaterial[], frame?: { position: Vec2; yaw: number }): Built {
  const inner = new THREE.Group();
  if (!batch.empty) inner.add(batch.build('structure'));
  for (const e of extras) inner.add(e);
  if (frame) {
    inner.position.set(frame.position[0], 0, frame.position[1]);
    inner.rotation.y = frame.yaw;
  }
  const group = new THREE.Group();
  group.name = entry.id;
  group.add(inner);
  const update = (seconds: number) => {
    for (const w of waters) w.time.value = seconds;
  };
  if (waters.length) group.userData.update = update;
  return {
    object: group,
    size: sizeOf(group),
    update: waters.length ? update : undefined,
    dispose() {
      for (const w of waters) w.material.dispose();
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Barriers: dam, weir, check dam
// ---------------------------------------------------------------------------------------------

/** The showroom arch: bulging upstream (towards −z), like GPT's 24 curved blocks. */
function archLine(lengthM: number, riseM: number, points: number): Vec2[] {
  const half = lengthM / 2;
  return Array.from({ length: points }, (_, i) => {
    const x = -half + (lengthM * i) / (points - 1);
    return [x, -riseM * (1 - (x / half) ** 2)] as Vec2;
  });
}

function buildDam(entry: Entry, ctx: BuildContext): Built {
  const length = num(entry.lengthM, 44);
  // The showroom arch bows downstream as GPT's did (z = −11 − 0.008 (x − 23)²); a real arch dam,
  // and the default elsewhere, bows upstream (−z).
  const bow = ctx.showroom && !ctx.anchor ? -1 : 1;
  const { points: line } = lineOr(ctx, () => archLine(length, bow * num(entry.archRiseM, 3.9), 13));
  // Far levels follow the line with fewer, longer blocks.
  const points = ctx.lod >= 2 ? [...decimateRing(line, ctx.lod === 2 ? 6 : 2), line[line.length - 1]!] : line;
  const height = num(entry.heightM, 25);
  const crest = num(entry.crestM, 2.5);
  const t = num(entry.thicknessM, 2.3);
  const batch = new MeshBatch();
  const wall = finish(ctx, entry, 'wall', { material: 'materials/wall/plaster', colour: '#a7a69c' }, { scale: 2 });
  const deck = finish(ctx, entry, 'deck', { material: 'materials/road/asphalt', colour: '#d4ccbb' });
  const rail = paint(ctx, entry, 'rail', '#344450', { metalness: 0.4, roughness: 0.5 });

  if (ctx.lod === 3) {
    boxesAlong(batch, wall, points, { width: t * 1.6, bottom: -height, top: crest + 0.26 });
    return finishBuild(entry, batch, [], []);
  }
  // GPT's dam (scene 17): unrotated-looking concrete blocks every 1.9 m along the curve, each
  // 2.14 m long, 2.31 m thick and 7.21 m high, so the face shows GPT's vertical joints; a crest
  // slab on each (2.18 × 0.26 × 2.61), a railing on the downstream side and the machine house on
  // the crest. Below the blocks a wider foot reaches down to the valley floor (heightM).
  const blockH = 7.21, pitch = 1.9;
  const blocks = ctx.lod <= 1;
  if (blocks) {
    // GPT stretched the texture over each block, so every block read as one vertical board:
    // here neighbouring blocks alternate between three shades of the wall finish.
    const spec = (entry.wall as Finish | undefined) ?? {};
    const shades = [0.9, 0.72, 0.82].map((k) => {
      const tint = ctx.materials.colour(spec.colour ?? '#a7a69c', ctx.seed).clone().multiplyScalar(k);
      return ctx.materials.surface(spec.material ?? 'materials/wall/plaster', { tint, seed: ctx.seed, scale: 2 });
    });
    let n = 0;
    // GPT's blocks overlapped by 0.24 m with stretched texture, so each read as a board with a
    // dark seam: a dark joint rib between neighbours, standing 2 cm proud on both faces.
    const joint = ctx.lod === 0 ? ctx.materials.plain(ctx.materials.colour('#5f5e57', ctx.seed), { roughness: 0.9 }) : null;
    everyAlong(points, pitch, (x, z, sg) => {
      batch.box(shades[(n++ * 7) % 3]!, 2.14, blockH, t, x, crest - blockH / 2, z, sg.yaw);
      if (joint) batch.box(joint, 0.07, blockH - 0.03, t + 0.04, x + sg.dir[0] * pitch / 2, crest - 0.02 - (blockH - 0.03) / 2, z + sg.dir[1] * pitch / 2, sg.yaw);
      batch.box(deck, 2.18, 0.26, t + 0.3, x, crest + 0.13, z, sg.yaw);
    });
  } else {
    boxesAlong(batch, wall, points, { width: t, bottom: crest - blockH, top: crest });
    boxesAlong(batch, deck, points, { width: t + 0.3, bottom: crest, top: crest + 0.26 });
  }
  boxesAlong(batch, wall, points, { width: t, bottom: -height * 0.4, top: crest - blockH + 0.05 });
  boxesAlong(batch, wall, points, { offset: -t * 0.55, width: t * 2.1, bottom: -height, top: -height * 0.4 });
  const o = -(t / 2 + 0.05);
  if (ctx.lod === 0) {
    everyAlong(points, pitch, (x, z, sg) => {
      batch.box(rail, 0.101, 1.13, 0.083, x + sg.left[0] * o, crest + 0.26 + 0.565, z + sg.left[1] * o, sg.yaw);
    });
  }
  if (ctx.lod <= 1) boxesAlong(batch, rail, points, { offset: o, width: 0.09, bottom: crest + 1.13, top: crest + 1.216, overlap: 0.2 });
  else boxesAlong(batch, rail, points, { offset: o, width: 0.12, bottom: crest + 0.26, top: crest + 1.22 });
  // Machine house on the crest, a fifth of the way along (GPT: x = 9 of 1–45 m), window band
  // facing downstream.
  const total = segments(points).reduce((sum, sg) => sum + sg.length, 0);
  let at = total * 0.18;
  for (const sg of segments(points)) {
    if (at > sg.length) { at -= sg.length; continue; }
    const house = finish(ctx, entry, 'house', { material: 'materials/wall/plaster', colour: '#b7b3a3' });
    const hx = sg.a[0] + sg.dir[0] * at, hz = sg.a[1] + sg.dir[1] * at;
    batch.box(house, 4.31, 3.22, 4, hx, crest + 0.26 + 1.61, hz, sg.yaw);
    if (ctx.lod === 0) {
      const glass = ctx.materials.plain('#40535c', { roughness: 0.2 });
      batch.box(glass, 3.61, 0.81, 0.136, hx - sg.left[0] * 2.04, crest + 0.26 + 2.08, hz - sg.left[1] * 2.04, sg.yaw);
    }
    break;
  }
  return finishBuild(entry, batch, [], []);
}

function buildWeir(entry: Entry, ctx: BuildContext): Built {
  const { points } = lineOr(ctx, () => straight(num(entry.lengthM, 19)));
  const drop = num(entry.dropM, 0.7);
  const t = num(entry.thicknessM, 0.9);
  const apron = num(entry.apronM, 2.4);
  const batch = new MeshBatch();
  const wall = finish(ctx, entry, 'wall', { material: 'materials/stone/masonry', colour: '#948e80' });
  const extras: THREE.Object3D[] = [];
  const waters: WaterMaterial[] = [];

  // The crest sits just below the upstream water so it is overflowed along its whole length.
  boxesAlong(batch, wall, points, { width: t, bottom: -drop - 0.8, top: -0.04 });
  if (ctx.lod <= 2) {
    // Abutments at both ends.
    const list = segments(points);
    for (const [s, end] of [[list[0], 'a'], [list[list.length - 1], 'b']] as const) {
      if (!s) continue;
      const p = end === 'a' ? s.a : s.b;
      batch.box(wall, 1.2, drop + 1.6, t + 2, p[0], -drop / 2, p[1], s.yaw);
    }
  }
  if (ctx.lod <= 2) {
    const time = { value: 0 };
    const water = spillWater(ctx, entry, time);
    waters.push(water);
    for (const s of segments(points)) {
      const sheet = new THREE.Mesh(
        fallingSheet({ widthM: s.length, heightM: drop - 0.04, leanM: 0, runM: apron, across: byLod(ctx.lod, [Math.ceil(s.length / 2), 3, 1, 1]), down: byLod(ctx.lod, [6, 3, 1, 1]) }),
        water.material,
      );
      sheet.position.set((s.a[0] + s.b[0]) / 2 - s.left[0] * t * 0.5, -drop, (s.a[1] + s.b[1]) / 2 - s.left[1] * t * 0.5);
      sheet.rotation.y = s.yaw;
      sheet.name = 'spill';
      extras.push(sheet);
    }
  }
  if (ctx.lod <= 1) {
    // White water on the apron below the crest.
    const r = rng(seedFor(ctx.seed, 'weir-foam'));
    const items: Array<[number, number, number, number]> = [];
    everyAlong(points, ctx.lod === 0 ? 0.35 : 1, (x, z, s) => {
      const o = -(t / 2 + r.range(0.3, apron + 0.8));
      items.push([x + s.left[0] * o, -drop + 0.03, z + s.left[1] * o, r.range(0.7, 1.5)]);
    });
    extras.push(foamBlobs(ctx, items));
  }
  const built = finishBuild(entry, batch, extras, waters);
  placeOnPoint(built.object.children[0]!, ctx);
  return built;
}

function buildCheckDam(entry: Entry, ctx: BuildContext): Built {
  const { points, mapped } = lineOr(ctx, () => straight(num(entry.lengthM, 11.2)));
  const f = frameOf(points);
  const length = f.length;
  const notch = Math.min(length * 0.8, num(entry.notchWidthM, length * 0.4));
  const wing = num(entry.wingM, 1.2);
  const drop = num(entry.dropM, 2.2);
  const t = num(entry.thicknessM, 0.9);
  const foot = -drop - 1;
  const batch = new MeshBatch();
  const wall = finish(ctx, entry, 'wall', { material: 'materials/stone/masonry', colour: '#948e80' });
  const extras: THREE.Object3D[] = [];
  const waters: WaterMaterial[] = [];

  // In a local frame: crest along x, centred, downstream towards +z.
  const side = (length - notch) / 2;
  if (ctx.lod === 3) {
    batch.box(wall, length, wing - foot, t, 0, (wing + foot) / 2, 0);
  } else {
    for (const sign of [-1, 1]) batch.box(wall, side, wing - foot, t, sign * (notch / 2 + side / 2), (wing + foot) / 2, 0);
    batch.box(wall, notch, -0.04 - foot, t, 0, (-0.04 + foot) / 2, 0);
    if (ctx.lod === 0) {
      // Steps of the wings into the banks, and a cap on the wing tops.
      for (const sign of [-1, 1]) {
        batch.box(wall, 1, wing + 0.6 - foot, t + 0.4, sign * (length / 2 + 0.5), (wing + 0.6 + foot) / 2, 0);
        batch.box(wall, side, 0.12, t + 0.1, sign * (notch / 2 + side / 2), wing + 0.06, 0);
      }
    }
  }
  if (ctx.lod <= 2) {
    const time = { value: 0 };
    const water = spillWater(ctx, entry, time);
    waters.push(water);
    const sheet = new THREE.Mesh(
      fallingSheet({ widthM: notch, heightM: drop - 0.04, leanM: -0.3, runM: 0.9, across: byLod(ctx.lod, [6, 3, 1, 1]), down: byLod(ctx.lod, [10, 4, 2, 1]) }),
      water.material,
    );
    sheet.position.set(0, -drop, t / 2);
    sheet.name = 'spill';
    extras.push(sheet);
  }
  if (ctx.lod <= 1) {
    const r = rng(seedFor(ctx.seed, 'check-dam-foam'));
    const n = ctx.lod === 0 ? 34 : 10;
    extras.push(foamBlobs(ctx, Array.from({ length: n }, (): [number, number, number, number] => [r.range(-notch / 2, notch / 2), -drop + 0.03, t / 2 + r.range(0.6, 2.4), r.range(0.8, 1.6)])));
  }
  const frame = mapped ? { position: f.mid, yaw: yawX(f.dir) } : undefined;
  const built = finishBuild(entry, batch, extras, waters, frame);
  placeOnPoint(built.object.children[0]!, ctx);
  return built;
}

export const waterBarrier: Generator = {
  kind: 'water-barrier',
  build(entry, ctx) {
    const form = text(entry.form, 'weir');
    if (form === 'arch-dam') {
      const built = buildDam(entry, ctx);
      placeOnPoint(built.object.children[0]!, ctx);
      // GPT's scene: the wall across the lake from x = 1 to 45, its crown 11 m ahead of the rider.
      return inGptScene(ctx, built, [23, -11 - num(entry.archRiseM, 3.9)], 0, gptInputs(entry, 'surfaces/water/lake'));
    }
    // Weir and check dam: the river runs along +z through the crest, the lower reach dropM down.
    const built = form === 'check-dam' ? buildCheckDam(entry, ctx) : buildWeir(entry, ctx);
    // GPT's scene: the weir across the river (GPT x 3–21) beside the rider, spill towards +z.
    return inGptScene(ctx, built, [12, 0], 0, gptInputs(entry, 'surfaces/water/river'), num(entry.dropM, 0.7));
  },
};

// ---------------------------------------------------------------------------------------------
// Piers
// ---------------------------------------------------------------------------------------------

export const waterPier: Generator = {
  kind: 'water-pier',
  build(entry, ctx) {
    const length = num(entry.lengthM, 16);
    const width = num(entry.widthM, 2.12);
    const deckTop = num(entry.deckM, 0.95);
    const { points } = lineOr(ctx, () => [[0, 0], [0, length]]);
    const batch = new MeshBatch();
    const beams = finish(ctx, entry, 'frame', { material: 'materials/timber/planks', colour: '#755238' });
    const planks = finish(ctx, entry, 'deck', { material: 'materials/timber/planks', colour: '#ae835e' });
    const piles = finish(ctx, entry, 'piles', { material: 'materials/timber/planks', colour: '#624c37' });
    const iron = ctx.materials.plain('#40494b', { roughness: 0.5, metalness: 0.5 });

    // Frame under the deck (GPT: a 0.21 m slab), then the planks across it.
    boxesAlong(batch, beams, points, { width, bottom: deckTop - 0.33, top: deckTop - 0.12, overlap: 0 });
    if (ctx.lod === 0) {
      const pitch = num(entry.plankM, 0.28);
      everyAlong(points, pitch, (x, z, s) => batch.box(planks, pitch - 0.015, 0.086, width + 0.06, x, deckTop - 0.043, z, s.yaw));
    } else {
      boxesAlong(batch, planks, points, { width: width + 0.06, bottom: deckTop - 0.12, top: deckTop, overlap: 0 });
    }
    if (ctx.lod <= 2) {
      const segmentsPerPile = byLod(ctx.lod, [8, 6, 4, 4]);
      const spacing = num(entry.pileSpacingM, 2.7) * (ctx.lod === 2 ? 2 : 1);
      everyAlong(points, spacing, (x, z, s) => {
        for (const side of [-1, 1]) {
          const o = side * width * 0.46;
          batch.cylinder(piles, 0.107, 0.107, deckTop + 1.4, x + s.left[0] * o, -1.6, z + s.left[1] * o, segmentsPerPile);
        }
      });
    }
    if (ctx.lod === 0) {
      // Two bollards at the outer end.
      const list = segments(points);
      const last = list[list.length - 1];
      if (last) {
        for (const side of [-1, 1]) {
          const o = side * width * 0.35;
          batch.cylinder(iron, 0.09, 0.11, 0.32, last.b[0] - last.dir[0] * 0.5 + last.left[0] * o, deckTop, last.b[1] - last.dir[1] * 0.5 + last.left[1] * o, 8);
        }
      }
    }
    const built = finishBuild(entry, batch, [], []);
    placeOnPoint(built.object.children[0]!, ctx);
    // GPT's scene: the pier from the walled edge (GPT x = 0) out into the lake at z = −2.
    return inGptScene(ctx, built, [0, -2], -90, { ...gptInputs(entry, 'surfaces/water/lake'), start: 1, hard: true });
  },
};

// ---------------------------------------------------------------------------------------------
// Quays and breakwaters
// ---------------------------------------------------------------------------------------------

function buildQuay(entry: Entry, ctx: BuildContext, batch: MeshBatch): void {
  const { points } = lineOr(ctx, () => straight(num(entry.lengthM, 10)));
  const top = num(entry.topM, 0.65);
  const foot = num(entry.footM, -1.6);
  const t = num(entry.thicknessM, 1.16);
  const wall = finish(ctx, entry, 'wall', { material: 'materials/stone/masonry', colour: '#948e80' });
  const coping = finish(ctx, entry, 'coping', { material: 'materials/stone/masonry', colour: '#c1b7a3' }, { scale: 0.6 });
  const iron = paint(ctx, entry, 'rail', '#344450', { metalness: 0.4, roughness: 0.5 });

  if (ctx.lod === 3) {
    boxesAlong(batch, wall, points, { offset: t / 2, width: t, bottom: foot, top });
    return;
  }
  // The wall's water face is the line; it extends to the land side (left).
  boxesAlong(batch, wall, points, { offset: t / 2, width: t, bottom: foot, top: top - 0.126 });
  boxesAlong(batch, coping, points, { offset: 1.25 / 2 - 0.08, width: 1.25, bottom: top - 0.126, top });
  if (ctx.lod === 2) return;
  // `railing` from the slot's inputs first (a canal row without railings, as GPT's canal).
  if ((ctx.inputs.railing ?? entry.railing) !== false) {
    const o = 0.62;
    for (const h of [0.52, 1.02]) boxesAlong(batch, iron, points, { offset: o, width: 0.052, bottom: top + h - 0.03, top: top + h + 0.03, overlap: 0.05 });
    everyAlong(points, ctx.lod === 0 ? 3 : 6, (x, z, s) => batch.box(iron, 0.053, 1.06, 0.053, x + s.left[0] * o, top + 0.53, z + s.left[1] * o, s.yaw));
  }
  everyAlong(points, num(entry.bollardSpacingM, 6), (x, z, s) => {
    batch.cylinder(iron, 0.09, 0.109, 0.26, x + s.left[0] * 0.35, top, z + s.left[1] * 0.35, ctx.lod === 0 ? 8 : 5);
  });
}

function buildBreakwater(entry: Entry, ctx: BuildContext, batch: MeshBatch): void {
  const { points } = lineOr(ctx, () => straight(num(entry.lengthM, 47)));
  const width = num(entry.widthM, 5);
  const top = num(entry.topM, 0.6);
  const stone = finish(ctx, entry, 'wall', { material: 'materials/stone/masonry', colour: '#948e80' });
  const paving = finish(ctx, entry, 'coping', { material: 'materials/road/cobbles', colour: '#c1b7a3' });
  // Core with a crown wall on the lake side (right) and a walkway on the harbour side.
  boxesAlong(batch, stone, points, { width, bottom: -2.5, top });
  if (ctx.lod === 3) return;
  boxesAlong(batch, stone, points, { offset: -(width / 2 - 0.86), width: 1.71, bottom: top, top: top + 1.13 });
  boxesAlong(batch, paving, points, { offset: 0.86, width: width - 1.75, bottom: top, top: top + 0.08 });
  if (ctx.lod === 2) return;
  // Armour stones along both flanks.
  const r = rng(seedFor(ctx.seed, 'armour'));
  const rock = new THREE.IcosahedronGeometry(1, 0);
  const tints = ['#948e80', '#8a857a', '#a39d90'].map((c) => finish(ctx, entry, 'armour', { material: 'materials/ground/rock', colour: c }));
  everyAlong(points, ctx.lod === 0 ? 0.6 : 1.8, (x, z, s) => {
    for (const side of [-1, 1]) {
      const o = side * (width / 2 + r.range(-0.2, 0.9));
      const size = r.range(0.45, 1.05);
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(x + s.left[0] * o, r.range(-0.5, top - 0.1), z + s.left[1] * o),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(r.next() * 3, r.next() * 6, r.next())),
        new THREE.Vector3(size, size * r.range(0.55, 0.85), size * 0.85),
      );
      batch.add(rock, tints[r.int(tints.length)]!, m);
    }
  });
  rock.dispose();
  // A harbour light at the outer end.
  const list = segments(points);
  const last = list[list.length - 1];
  if (last) {
    const white = ctx.materials.plain('#eef0ea');
    const lamp = ctx.materials.plain('#3d8a4a', { emissive: '#1d4a25' });
    batch.cylinder(white, 0.22, 0.28, 3, last.b[0], top + 1.13, last.b[1], 10);
    batch.cylinder(lamp, 0.2, 0.2, 0.45, last.b[0], top + 4.13, last.b[1], 10);
  }
}

export const waterQuay: Generator = {
  kind: 'water-quay',
  build(entry, ctx) {
    const batch = new MeshBatch();
    if (text(entry.form, 'quay') === 'breakwater') buildBreakwater(entry, ctx, batch);
    else buildQuay(entry, ctx, batch);
    const built = finishBuild(entry, batch, [], []);
    placeOnPoint(built.object.children[0]!, ctx);
    if (text(entry.form, 'quay') === 'breakwater') {
      const half = num(entry.lengthM, 47) / 2 + 15;
      return inScene(entry, ctx, built, { ring: rect(-half, -30, half, 30) });
    }
    const half = num(entry.lengthM, 10) / 2;
    return inScene(entry, ctx, built, { ring: rect(-half - 15, 0.3, half + 15, 35) });
  },
};

// ---------------------------------------------------------------------------------------------
// Slipway
// ---------------------------------------------------------------------------------------------

export const waterSlipway: Generator = {
  kind: 'water-slipway',
  build(entry, ctx) {
    const { points, mapped } = lineOr(ctx, () => [[0, 0], [0, num(entry.lengthM, 11)]]);
    const f = frameOf(points);
    const length = mapped ? f.length : num(entry.lengthM, 11);
    const width = num(entry.widthM, 5);
    const slope = num(entry.slopeDeg, 7.5) * DEG;
    const top = num(entry.topM, 0.3);
    const batch = new MeshBatch();
    const ramp = finish(ctx, entry, 'ramp', { material: 'materials/wall/plaster', colour: '#9b9d96' }, { scale: 1.5 });
    const kerb = finish(ctx, entry, 'kerb', { material: 'materials/stone/masonry', colour: '#948e80' });

    // In a local frame: the ramp runs down along +z from the origin.
    // A box lying on the ramp: `along` metres down the slope, `lift` above the ramp surface.
    const sloped = (material: THREE.Material, w: number, h: number, d: number, x: number, along: number, lift: number) => {
      const m = new THREE.Matrix4().makeRotationX(slope);
      m.setPosition(x, top - along * Math.sin(slope) + lift * Math.cos(slope), along * Math.cos(slope) + lift * Math.sin(slope));
      batch.add(new THREE.BoxGeometry(w, h, d), material, m);
    };
    sloped(ramp, width, 0.235, length, 0, length / 2, -0.1175);
    // Kerbs sunk 2 cm into the ramp and 1 cm in from its edges and ends: no faces flush with it.
    if (ctx.lod <= 1) for (const side of [-1, 1]) sloped(kerb, 0.18, 0.18, length - 0.02, side * (width / 2 - 0.1), length / 2, 0.07);
    // Grip ribs across the ramp.
    if (ctx.lod === 0) for (let a = 0.4; a < length - 0.2; a += 0.5) sloped(ramp, width - 0.5, 0.03, 0.08, 0, a, 0.015);
    if (ctx.lod <= 1) {
      // A winch post at the top.
      const iron = ctx.materials.plain('#40494b', { roughness: 0.5, metalness: 0.5 });
      batch.box(iron, 0.14, 0.9, 0.14, 0, top + 0.45, -1.2);
      batch.box(iron, 0.4, 0.3, 0.3, 0, top + 0.8, -1.2);
    }
    const frame = mapped ? { position: f.start, yaw: yawZ(f.dir) } : undefined;
    const built = finishBuild(entry, batch, [], [], frame);
    placeOnPoint(built.object.children[0]!, ctx);
    // GPT's scene: the ramp from the verge (GPT x = −0.5) down into the lake at z = −3.
    return inGptScene(ctx, built, [-0.5, -3], -90, { ...gptInputs(entry, 'surfaces/water/lake'), wiggle: 0 });
  },
};
