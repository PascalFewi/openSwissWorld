/**
 * kind: water-surface: lakes, ponds, rivers, streams, canals, waterfalls, reservoirs.
 *
 * Forms:
 *   still    an outline (area anchor: a lake or pond polygon); showroom: an oval `widthM` across
 *   flowing  a centre line in the direction of flow (line anchor), `widthM` wide unless the data
 *            gives `widthM`; showroom: an 80 m S-curve. On an outline (a river area, holes =
 *            islands) a finer grid at every level, so the surface can follow the river's slope
 *            (the Explorer lifts it onto the flow reference: explorer/objects.ts)
 *   falling  a sheet `fallWidthM` wide and `heightM` high facing −Z, over a plunge pool
 *            `widthM` across (point anchor at the foot of the fall)
 *
 * Animated through `Built.update(seconds)` (also stored as `object.userData.update`, because
 * ensembles keep only the object of their children).
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Built, Generator, Vec2 } from '../../core/generator.ts';
import { rng, seedFor } from '../../core/random.ts';
import { byLod, foamBlobs, mappedWidth, num } from './common.ts';
import { areaWater, channelWater, decimateRing, previewLine, previewRing } from './meshes.ts';
import { enableMirror } from './reflection.ts';
import { waterStudy, withStudy, type StudyOptions } from './study.ts';
import { createWaterMaterial, lookFrom, NOISE, type WaterMaterial } from './shader.ts';

type Form = 'still' | 'flowing' | 'falling';

/** Vertex spacing below which the vertex swell (wavelengths of 1.8–3.3 m) is drawn. */
const SWELL_SPACING_M = 2.6;

interface WaterGeometry {
  geometry: THREE.BufferGeometry;
  /** Typical vertex spacing in metres. */
  spacingM: number;
}

function stillGeometry(ring: Vec2[], depthM: number, ctx: BuildContext, holes?: Vec2[][]): WaterGeometry {
  if (ctx.lod === 3 && !holes?.length) return { geometry: areaWater(decimateRing(ring, 16), { cellM: 0, maxCells: 0, depthM }), spacingM: Infinity };
  if (ctx.lod === 3) return { geometry: areaWater(ring, { cellM: 0, maxCells: 0, depthM, holes }), spacingM: Infinity };
  const size = Math.max(...ring.map(([x]) => x)) - Math.min(...ring.map(([x]) => x));
  const cellM = Math.max(byLod(ctx.lod, [1.5, 3, 10, 0]), size / byLod(ctx.lod, [Infinity, 18, 6, 1]));
  const maxCells = byLod(ctx.lod, [9000, 3000, 600, 0]);
  const area = Math.abs(THREE.ShapeUtils.area(ring.map(([x, z]) => new THREE.Vector2(x, z))));
  return { geometry: areaWater(ring, { cellM, maxCells, depthM, holes }), spacingM: Math.max(cellM, Math.sqrt(area / maxCells)) };
}

/** A river area: long and narrow, sloped; the grid stays fine along it at every level. */
function riverAreaGeometry(ring: Vec2[], depthM: number, ctx: BuildContext, holes?: Vec2[][]): WaterGeometry {
  const cellM = byLod(ctx.lod, [2, 4, 10, 25]);
  const maxCells = byLod(ctx.lod, [24000, 8000, 2500, 800]);
  const area = Math.abs(THREE.ShapeUtils.area(ring.map(([x, z]) => new THREE.Vector2(x, z))));
  return { geometry: areaWater(ring, { cellM, maxCells, depthM, holes }), spacingM: Math.max(cellM, Math.sqrt(area / maxCells)) };
}

function flowingGeometry(points: Vec2[], widthM: number, ctx: BuildContext): WaterGeometry {
  const stepM = Math.max(byLod(ctx.lod, [1.5, 3, 8, 30]), widthM / byLod(ctx.lod, [Infinity, 4, 1.5, 0.5]));
  const across = byLod(ctx.lod, [Math.max(4, Math.min(24, Math.ceil(widthM / 2.2))), 3, 2, 1]);
  return {
    geometry: channelWater(points, { widthM, stepM, across, maxStations: byLod(ctx.lod, [4000, 2000, 600, 60]) }),
    spacingM: Math.max(stepM, widthM / across),
  };
}

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, name: string): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.name = name;
  m.receiveShadow = true;
  return m;
}

/** Near levels mirror the scene (GPT's reflection pass); far levels tint towards the sky colour. */
function reflecting(m: THREE.Mesh, water: WaterMaterial, ctx: BuildContext): THREE.Mesh {
  if (ctx.lod <= 1) enableMirror(m, water.mirror);
  return m;
}

/** A waterfall: the falling sheet, its plunge pool and a few foam blobs at the foot. */
/**
 * GPT's falling water (`foam()` in main.js): a pale sheet whose fBm streaks (26 across, 3 down)
 * run downwards at 2.7 units a second, brightness 0.7–1.36 and alpha from the same noise.
 */
function fallMaterial(ctx: BuildContext, time: { value: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: ctx.materials.colour('#d3f4fc'), side: THREE.DoubleSide, transparent: true, roughness: 1, metalness: 0 });
  m.name = 'falling-water';
  m.customProgramCacheKey = () => 'osw-fall-1';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFallTime = time;
    shader.vertexShader = 'varying vec2 vFallUv;\n' + shader.vertexShader.replace('#include <begin_vertex>', 'vFallUv = uv;\n#include <begin_vertex>');
    shader.fragmentShader =
      'varying vec2 vFallUv;\nuniform float uFallTime;\n' + NOISE +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        'float fallF = waterFbm(vec2(vFallUv.x * 26., vFallUv.y * 3. + uFallTime * 2.7));\noutgoingLight *= .7 + .66 * fallF;\ndiffuseColor.a = smoothstep(.12, .68, fallF);\n#include <opaque_fragment>',
      );
  };
  return m;
}

function buildFall(entry: Entry, ctx: BuildContext, group: THREE.Group, materials: WaterMaterial[]): void {
  const look = lookFrom(entry);
  const time = { value: 0 };
  const sheet = fallMaterial(ctx, time);
  // GPT's froth faded out within 6 m of the fall: the pool keeps a third of the fall's foam.
  const pool = createWaterMaterial(ctx.materials, { ...look, flowMps: num(entry.poolFlowMps, 0.15), foam: look.foam * 0.35 }, time);
  materials.push(pool);
  // Disposed and timed with the pool (same time uniform).
  materials.push({ ...pool, material: sheet });

  const height = num(entry.heightM, 10);
  const fallWidth = num(entry.fallWidthM, 4.2);
  const poolWidth = mappedWidth(ctx) ?? num(entry.widthM, 21) * 0.6;
  const at: Vec2 = ctx.anchor?.type === 'point' ? ctx.anchor.at : [0, 0];
  const heading = ctx.anchor?.type === 'point' ? ((ctx.anchor.heading ?? 0) * Math.PI) / 180 : 0;

  const fall = new THREE.Group();
  // GPT: one flat plane, fallWidthM × (height + 0.15), its foot at the pool.
  const plane = new THREE.PlaneGeometry(fallWidth, height + 0.15);
  plane.translate(0, height / 2, 0);
  fall.add(mesh(plane, sheet, 'fall'));
  // The pool lies in front of the fall (towards −Z), its back edge under the sheet.
  const ring = previewRing(poolWidth, byLod(ctx.lod, [28, 20, 14, 10]), [0, -poolWidth * 0.36]);
  const poolMesh = stillGeometry(ring, look.depthM, ctx);
  pool.swell.value = poolMesh.spacingM <= SWELL_SPACING_M ? 1 : 0;
  fall.add(reflecting(mesh(poolMesh.geometry, pool.material, 'pool'), pool, ctx));

  if (ctx.lod <= 1) {
    // White water where the sheet hits the pool: GPT's 104 foam blocks within 1.55 m in front
    // of the sheet and ±2 m across.
    const fr = rng(seedFor(ctx.seed, 'fall-foam'));
    const count = ctx.lod === 0 ? 104 : 40;
    const items = Array.from({ length: count }, (): [number, number, number, number] => [fr.next() * 4 - 2, 0.031, -fr.next() * 1.55, 1]);
    fall.add(foamBlobs(ctx, items));
  }
  const face = rockFace(entry, ctx);
  if (face) fall.add(face);
  fall.position.set(at[0], 0, at[1]);
  fall.rotation.y = heading;
  group.add(fall);
}

/**
 * The cliff behind a fall, ported from GPT's waterfall scene: 260 rocks (icosahedra, r 1.33–4.33,
 * squashed and turned at random, stone colour × 0.65–1.22) piled 5.5–12.5 m behind the sheet,
 * 22 m wide and up to 9 m high. `rockFace: { widthM, depthM, heightM, count }` in the entry.
 */
function rockFace(entry: Entry, ctx: BuildContext): THREE.InstancedMesh | null {
  const spec = entry.rockFace as { widthM?: number; depthM?: number; heightM?: number; count?: number; colour?: string } | undefined;
  if (!spec) return null;
  const count = Math.round(num(spec.count, 260) * byLod(ctx.lod, [1, 0.45, 0.15, 0.05]));
  if (count < 1) return null;
  const width = num(spec.widthM, 22), depth = num(spec.depthM, 7), height = num(spec.heightM, 9);
  const r = rng(seedFor(ctx.seed, 'rock-face'));
  const geometry = new THREE.IcosahedronGeometry(1, 0);
  const rocks = new THREE.InstancedMesh(geometry, ctx.materials.plain('#ffffff', { roughness: 0.88 }), count);
  const stone = ctx.materials.colour(spec.colour ?? '#948e80');
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  // Draw the largest rocks first when the count is cut for far levels.
  for (let i = 0; i < count; i++) {
    const z = 5.5 + r.next() * depth, y = r.next() * height, x = (r.next() - 0.5) * width;
    const radius = 1.33 + r.next() * 3;
    o.position.set(x, y, z);
    o.scale.set(radius, radius * (0.47 + r.next()), radius * 0.81);
    o.rotation.set(0, r.next() * 5, r.next());
    o.updateMatrix();
    rocks.setMatrixAt(i, o.matrix);
    rocks.setColorAt(i, c.copy(stone).multiplyScalar(0.65 + r.next() * 0.57));
  }
  rocks.name = 'rock-face';
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  rocks.computeBoundingSphere();
  return rocks;
}

export const waterSurface: Generator = {
  kind: 'water-surface',
  build(entry, ctx): Built {
    const form = (entry.form as Form) ?? 'still';
    // Showroom: GPT's road scene around the water (shore-study.ts), with `preview.scene` inputs.
    const scene = (entry.preview as { scene?: Record<string, unknown> } | undefined)?.scene;
    if (ctx.showroom && !ctx.anchor && scene && form !== 'falling') {
      return ctx.build('assets/water/showroom-shore', { seed: ctx.seed, lod: ctx.lod, inputs: { water: entry.id, widthM: num(entry.widthM, 40), ...scene } });
    }
    const group = new THREE.Group();
    group.name = entry.id;
    const materials: WaterMaterial[] = [];
    let studyAt: StudyOptions | null = null;

    if (form === 'falling') {
      buildFall(entry, ctx, group, materials);
      if (ctx.showroom && !ctx.anchor) {
        const poolWidth = num(entry.widthM, 21) * 0.6;
        studyAt = { ring: previewRing(poolWidth, 28, [0, -poolWidth * 0.36]), treesPer100m: 0 };
      }
    } else {
      // `inputs.look` (a showroom scene's GPT colours for an ensemble) overrides the type's look.
      const look = lookFrom({ ...entry, ...((ctx.inputs.look as Record<string, unknown> | undefined) ?? {}) });
      const water = createWaterMaterial(ctx.materials, look);
      materials.push(water);
      const anchor = ctx.anchor;
      const width = mappedWidth(ctx) ?? num(entry.widthM, 40);
      let water3d: WaterGeometry;
      if (anchor?.type === 'area') {
        water3d = form === 'flowing' ? riverAreaGeometry(anchor.ring, look.depthM, ctx, anchor.holes) : stillGeometry(anchor.ring, look.depthM, ctx, anchor.holes);
      }
      else if (anchor?.type === 'line' || anchor?.type === 'path') water3d = flowingGeometry(anchor.points, width, ctx);
      else if (form === 'flowing') {
        water3d = flowingGeometry(previewLine(), width, ctx);
        if (ctx.showroom) studyAt = { line: previewLine(), widthM: width };
      } else {
        const ring = previewRing(width, 28, anchor?.type === 'point' ? anchor.at : [0, 0]);
        water3d = stillGeometry(ring, look.depthM, ctx);
        if (ctx.showroom && !anchor) studyAt = { ring };
      }
      water.swell.value = water3d.spacingM <= SWELL_SPACING_M ? 1 : 0;
      group.add(reflecting(mesh(water3d.geometry, water.material, 'water'), water, ctx));
    }

    const update = (seconds: number) => {
      for (const m of materials) m.time.value = seconds;
    };
    group.userData.update = update;
    const box = new THREE.Box3().setFromObject(group);
    const built: Built = {
      object: group,
      size: { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: Math.max(1, box.max.y - box.min.y) },
      update,
      dispose() {
        for (const m of materials) m.material.dispose();
      },
    };
    if (!studyAt) return built;
    const preview = (entry.preview as { bank?: StudyOptions['bank']; reeds?: boolean } | undefined) ?? {};
    return withStudy(built, waterStudy(ctx, { bank: preview.bank, reeds: preview.reeds, ...studyAt }));
  },
};
