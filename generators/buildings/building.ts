/**
 * The `building` generator: one generator for every building type (84 from GPT chapter 08 plus
 * our own), driven by the type's YAML.
 *
 * Order of work:
 * 1. Shell: the measured one from `ctx.anchor` (footprint, eave, ridge, roof type, ridge angle),
 *    or the showroom envelope from `preview:`. The shell is never moved or resized.
 * 2. Colours: one palette slot per colour role from the object seed (finish.ts), independent of
 *    every geometry decision.
 * 3. Walls and roof line from the roof model; facade layout per wall (layout.ts).
 * 4. Enrichment (DESIGN-SPEC §3.2): openings with recesses, sills and shutters, roof overhang
 *    with fascia, plinth, balconies, chimneys, snow guards, ornament.
 * 5. Everything is written per material into one MeshBatch: a building is a few draw calls.
 *
 * Levels of detail: 0 recessed openings and full kit; 1 flat trims, simplified kit; 2 flat
 * windows, overhang without thickness, no small kit; 3 walls and roof only.
 */
import * as THREE from 'three';
import type { Built, Generator } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { rng, seedFor, type Rng } from '../../core/random.ts';
import { finishFor, materialsFor } from './finish.ts';
import { FIT_LIMITS, fitGpt, type FitRefusal } from './gpt/fit.ts';
import { applyGptFinish, applyGptShellLook, buildGpt, gptRefOf, type GptRef } from './gpt/index.ts';
import { buildOrnament, buildShopSigns, buildWallKit } from './kit.ts';
import { layoutFacades } from './layout.ts';
import { at, Collector } from './mesh.ts';
import type { PartEnv } from './parts/common.ts';
import { doorPart, windowPart } from './parts/openings.ts';
import { buildLiteral, literalMesh } from './literal.ts';

/** GPT redesigns whose function lives in the model itself (gpt/industry.ts), kept in the study's C. */
const STUDY_KEEPS_MODEL = new Set(['petrol', 'parking', 'brickmill', 'bunker']);
import { buildRoof, buildRoofKit, overhangOf } from './roof.ts';
import { assignRoles, shellFromAnchor, shellFromPreview, wallsOf, type Shell, type Wall } from './shell.ts';
import { readSpec, type BuildingSpec, type KitItem } from './spec.ts';
import { buildDecks, buildPlinth, buildPosts, buildWalls } from './walls.ts';

/** Above this many windows, LOD 0 windows use fewer boxes (grand hotels, blocks). */
export const LEAN_WINDOWS = 60;

/**
 * The measured roof colour on a kept shell of a GPT type. Aerial roof colours are reliable in
 * lightness but washed out in hue (shade, haze, compression: median saturation 0.05 in Zürich,
 * Bergün and Appenzell; the few saturated ones are as often moss or sunlit dust as copper), so
 * the cover keeps GPT's hue and saturation and moves half-way to the measured lightness, by at
 * most ±0.12: dark and light roofs read as such, none turns olive or purple.
 */
const MEASURED_ROOF = { lightness: 0.5, step: 0.12 };
export function measuredRoofColour(roof: THREE.Color, measured: THREE.Color): void {
  const g = roof.getHSL({ h: 0, s: 0, l: 0 }), m = measured.getHSL({ h: 0, s: 0, l: 0 });
  const shift = Math.max(-MEASURED_ROOF.step, Math.min(MEASURED_ROOF.step, (m.l - g.l) * MEASURED_ROOF.lightness));
  roof.setHSL(g.h, g.s, g.l + shift);
}

/**
 * Party walls (anchor.partyWalls: edges of the published footprint) as indices of the shell's
 * walls, whose ring is cleaned and may be reversed: a wall is shared when its midpoint lies on a
 * listed edge.
 */
function partyIndices(footprint: [number, number][], listed: number[], walls: Wall[]): number[] {
  const out: number[] = [];
  for (const w of walls) {
    const mx = (w.a[0] + w.b[0]) / 2, mz = (w.a[1] + w.b[1]) / 2;
    for (const i of listed) {
      const a = footprint[i], b = footprint[(i + 1) % footprint.length];
      if (!a || !b) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((mx - a[0]) * dx + (mz - a[1]) * dz) / l2));
      if (Math.hypot(a[0] + dx * t - mx, a[1] + dz * t - mz) < 0.15) {
        out.push(w.index);
        break;
      }
    }
  }
  return out;
}

/** Kit decisions made once per object, the same at every level of detail. */
export function resolveItems(items: KitItem[], r: Rng): KitItem[] {
  const out: KitItem[] = [];
  for (const item of items) {
    if (item.chance !== undefined && !r.chance(item.chance)) continue;
    const count = Array.isArray(item.count) ? Math.floor(r.range(item.count[0], item.count[1] + 1)) : item.count;
    out.push({ ...item, chance: undefined, count });
  }
  return out;
}

/** The facade layout as plain data, for tests and the viewer's inspector. */
function describe(shell: Shell, walls: Wall[], layout: ReturnType<typeof layoutFacades>) {
  return {
    footprint: shell.ring,
    eaveM: shell.eave,
    ridgeM: shell.ridge,
    roof: shell.shape,
    floors: shell.floors,
    measured: shell.measured,
    front: layout.front?.index,
    walls: walls.map((w) => ({ index: w.index, len: w.len, role: w.role, gable: w.gable, party: w.party })),
    openings: layout.openings.map((o) => ({
      wall: o.wall.index,
      kind: o.kind,
      row: o.row,
      u: o.spot.u,
      y: o.spot.y,
      w: o.spot.w,
      h: o.spot.h,
      centre: at(o.wall.basis, o.spot.u, o.spot.y + o.spot.h / 2, 0),
      top: o.spot.y + o.spot.h,
    })),
  };
}

export function buildBuilding(spec: BuildingSpec, ctx: Parameters<Generator['build']>[1], ref?: GptRef): Built {
  const anchor = ctx.anchor?.type === 'building' ? ctx.anchor : undefined;
  const shell = anchor ? shellFromAnchor(spec, anchor, ctx.inputs) : shellFromPreview(spec);
  const finish = finishFor(spec, ctx.seed, ctx.materials, ctx.inputs);
  // GPT types on irregular plans: GPT's colours, roof cover, casings and glass on the shell.
  const gptRoof = ref ? applyGptShellLook(finish, ref, ctx.seed) : undefined;
  // A kept measured shell shows the roof colour measured on the aerial photo (SWISSIMAGE).
  const measuredRoof = typeof ctx.inputs.roofColour === 'string' && /^#[0-9a-f]{6}$/i.test(ctx.inputs.roofColour) ? ctx.inputs.roofColour : undefined;
  if (gptRoof && anchor && measuredRoof) measuredRoofColour(finish.roof, new THREE.Color(measuredRoof));
  const mats = materialsFor(spec, finish, ctx.materials, ctx.inputs);
  if (gptRoof && typeof ctx.inputs.roofMaterial !== 'string') mats.roof = mats.surface(gptRoof, 'roof');
  const walls = wallsOf(shell);
  const party = anchor?.partyWalls ? partyIndices(anchor.footprint, anchor.partyWalls, walls) : undefined;
  const front = assignRoles(walls, shell, spec.front, party ? { ...ctx.inputs, partyWalls: party } : ctx.inputs);
  const layout = layoutFacades(ctx.catalogue, shell, walls, front, spec, rng(seedFor(ctx.seed, 'layout')));
  if (spec.walls.glazed) layout.openings = layout.openings.filter((o) => o.kind !== 'window' && o.kind !== 'ribbon');

  const choose = rng(seedFor(ctx.seed, 'kit'));
  const kit = resolveItems(spec.kit, choose);
  const ornament = resolveItems(spec.ornament, choose);
  const overhang = overhangOf(spec, shell, rng(seedFor(ctx.seed, 'overhang')), ctx.lod);

  const out = new Collector();
  const env: PartEnv = { out, mats, lod: ctx.lod, rng: rng(seedFor(ctx.seed, 'shape')) };
  const holes = ctx.lod === 0 && !spec.openings.fake && !spec.walls.glazed;

  buildWalls(out, shell, walls, layout, spec, mats, ctx.lod, holes);
  buildPlinth(out, shell, walls, layout, spec, mats, ctx.lod);
  buildPosts(out, shell, walls, spec, mats, ctx.lod);
  buildDecks(out, shell, walls, spec, mats, ctx.lod);

  if (ctx.lod <= 2) {
    const lean = layout.windowCount > LEAN_WINDOWS;
    for (const o of layout.openings) {
      if (o.kind === 'door' || o.kind === 'gate' || o.kind === 'garage') doorPart(env, o.params, o.spot, { hole: holes });
      else windowPart(env, o.params, o.spot, { hole: holes, shutters: o.shutters ? layout.shutterParams : null, flowerBox: o.flowerBox, lean });
    }
  }
  buildRoof(out, env, shell, walls, spec, mats, overhang);
  buildRoofKit(env, ctx.catalogue, shell, walls, spec, overhang, kit);
  buildWallKit(env, ctx.catalogue, shell, walls, layout, spec, kit);
  buildOrnament(env, ctx.catalogue, shell, walls, layout, { ...spec, ornament });
  buildShopSigns(env, layout);

  const batch = new MeshBatch();
  out.flush(batch);
  const object = batch.build(spec.id);
  object.userData.layout = describe(shell, walls, layout);
  object.userData.finish = Object.fromEntries(Object.entries(finish).map(([k, c]) => [k, `#${c.getHexString()}`]));
  const box = new THREE.Box3().setFromObject(object);
  const size = box.isEmpty() ? { width: 10, depth: 10, height: 8 } : { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y - box.min.y };
  return { object, size };
}

export const building: Generator = {
  kind: 'building',
  anchor: 'building',
  build(entry, ctx) {
    // GPT types: GPT's own hand-designed model (gpt/), in the showroom and fitted to measured
    // footprints. Our own types and irregular plans: the shell-fitting generator below.
    const ref = gptRefOf(entry);
    const spec = readSpec(entry);
    // Measured buildings in the Explorer: the literal swissBUILDINGS3D mesh dressed by the same
    // rules and parts (`study: 'mesh'`, C, literal.ts; the Explorer's default), or the measured
    // shell (`study: 'shell'`, B). A building without a mesh is built as without a study (A).
    const study = ctx.inputs.study;
    // In C, the bespoke function models (petrol station, car park, brickworks, bunker: pumps,
    // canopies, ramps that the measured mesh does not have) keep GPT's fitted model when it fits
    // (stage 3 of the study only: stages 1 and 2 show every measured building as measured).
    const bespoke = study === 'mesh' && ctx.inputs.literalStage === 'legacy' && !!ref && STUDY_KEEPS_MODEL.has(ref.spec.id) && ctx.anchor?.type === 'building' && !!fitGpt(ref.spec, ctx.anchor, ctx.inputs, {});
    const mesh = study === 'mesh' && ctx.anchor?.type === 'building' && !bespoke ? literalMesh(ctx.inputs.literal) : undefined;
    if (mesh) {
      try {
        return buildLiteral(spec, ctx, ref, mesh);
      } catch (e) {
        // A mesh the literal builder cannot use: the generated building instead.
        const kept = building.build(entry, { ...ctx, inputs: { ...ctx.inputs, study: undefined, literal: undefined } });
        kept.object.userData.literalError = (e as Error).message;
        return kept;
      }
    }
    if (study === 'shell' && ctx.anchor?.type === 'building') {
      const kept = buildBuilding(spec, ctx, ref);
      kept.object.userData.fit = { method: 'shell', reason: 'study', measured: true };
      return kept;
    }
    if (!ref) return buildBuilding(spec, ctx);
    const finish = () => applyGptFinish(finishFor(spec, ctx.seed, ctx.materials, ctx.inputs), ref, ctx.seed);
    if (ctx.anchor?.type !== 'building') return buildGpt(entry, ref, ctx, finish());
    // Measured footprint: GPT's model fitted to it (one rectangle or a main block with a wing)
    // when the fit passes FIT_LIMITS; otherwise the measured shell is kept (shell generator in
    // GPT's colours, with the measured roof colour).
    const why: { refusal?: FitRefusal } = {};
    const fit = fitGpt(ref.spec, ctx.anchor, ctx.inputs, why);
    const shell = (refusal: FitRefusal) => {
      const kept = buildBuilding(spec, ctx, ref);
      kept.object.userData.fit = { method: 'shell', ...refusal, measured: true };
      return kept;
    };
    if (!fit) return shell(why.refusal ?? { reason: 'shape' });
    const built = buildGpt(entry, ref, ctx, finish(), fit.pieces);
    const squeeze = Number(built.object.userData.squeeze ?? 1);
    if (squeeze < FIT_LIMITS.squeeze && !fit.info.landmark) {
      // A bespoke layout (industry redesigns, castles) that only fits squeezed: keep the shell.
      built.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      return shell({ reason: 'squeeze', coverage: fit.info.coverage });
    }
    built.object.userData.fit = { ...fit.info, squeeze, measured: true };
    return built;
  },
};
