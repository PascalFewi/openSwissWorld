/**
 * Ground cover (kind `ground-cover`): a ground class as a textured patch plus the near detail
 * that makes it readable at cyclist height — mowing stripes, cattle trails, crop rows, vine
 * rows, stones, tufts, sports markings. Ported from GPT chapter 01 (`main.js`, `build()`), where
 * each study was drawn by index-based code; here the patterns are data in the YAML `detail:`
 * list and this file only knows the generic layer types:
 *
 *   lattice   plants on a regular grid of rows (crops, vines, beds, containers)
 *   scatter   plants or stones by density (tufts, rocks, bushes, ice blocks)
 *   stripes   long parallel bands (mowing stripes, furrows, rails, hail-net wires)
 *   trails    winding narrow paths (cattle trails)
 *   terraces  stepped benches (quarries, gravel pits)
 *   markings  painted layouts (football, tennis, running track, parking, schoolyard, golf)
 *
 * The plain `surface` kind of the core shows only the patch; the fields `material`, `colour`
 * and `scale` keep their meaning here, so ensembles can use these entries as band surfaces.
 *
 * Detail thins out with distance: density 100 % / 50 % / 20 % at LOD 0 / 1 / 2, none at LOD 3
 * (flat colour, so nothing flickers far away). Each candidate position has its own seeded
 * random stream, so the copies kept at a far level are a subset of the near ones.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Built, Generator, Lod, Vec2 } from '../../core/generator.ts';
import { MeshBatch, pointInRing, polygon, ringBounds } from '../../core/geometry.ts';
import { mix, rng, seedFor, type Rng } from '../../core/random.ts';
import { groundSurface, type Stripes } from './ground-material.ts';
import { Instances, type Shape } from './instances.ts';
import { buildPreview, dressing, type Preview } from './showroom.ts';

type Span = number | [number, number];

export interface Part {
  shape: Shape;
  size: [Span, Span, Span];
  x?: number;
  y?: number;
  z?: number;
  colour?: string;
  colours?: string[];
  shade?: Span;
  tiltDeg?: Span;
  yawDeg?: Span | 'random';
  material?: string;
  chance?: number;
  repeat?: { count: [number, number]; stepM: [number, number] };
}

interface Area {
  x?: [number, number];
  z?: [number, number];
}

interface LayerBase {
  type: 'lattice' | 'scatter' | 'stripes' | 'trails' | 'terraces' | 'markings';
  area?: Area;
  maxLod?: number;
  note?: string;
}

interface PlantLayer extends LayerBase {
  heightM?: Span;
  sizeM?: Span;
  sizePower?: number;
  yaw?: 'random' | number;
  cluster?: { count: number; spreadM: [number, number] };
  parts: Part[];
}

interface LatticeLayer extends PlantLayer {
  type: 'lattice';
  spacingM: [number, number];
  jitterM?: number;
  chance?: number;
  wobble?: { amplitudeM: number; wavelengthM: number };
}

interface ScatterLayer extends PlantLayer {
  type: 'scatter';
  per100m2: number;
  bias?: number;
}

interface StripesLayer extends LayerBase {
  type: 'stripes';
  spacingM: number;
  widthM: number;
  heightM?: number;
  y?: number;
  offsetsM?: number[];
  axis?: 'x' | 'z';
  colour: string;
  shade?: number;
  material?: string;
}

interface TrailsLayer extends LayerBase {
  type: 'trails';
  count: number;
  spacingM: number;
  widthM: number;
  heightM?: number;
  amplitudeM?: number;
  wavelengthM?: number;
  colour: string;
  material?: string;
}

interface TerracesLayer extends LayerBase {
  type: 'terraces';
  count: number;
  stepM: number;
  riseM: number;
  baseM?: number;
  colour: string;
  material?: string;
}

interface MarkingsLayer extends LayerBase {
  type: 'markings';
  layout: 'football' | 'tennis' | 'running-track' | 'parking' | 'schoolyard' | 'golf';
  colour?: string;
  accent?: string;
}

export type Layer = LatticeLayer | ScatterLayer | StripesLayer | TrailsLayer | TerracesLayer | MarkingsLayer;

const DENSITY: Record<Lod, number> = { 0: 1, 1: 0.5, 2: 0.2, 3: 0 };
const DEG = Math.PI / 180;
/** No layer may place more than this many candidates (a typo in a density stays cheap). */
const MAX_CANDIDATES = 12000;

function span(value: Span | undefined, r: Rng, fallback = 1): number {
  if (value === undefined) return fallback;
  return typeof value === 'number' ? value : r.range(value[0], value[1]);
}

function mean(value: Span | undefined, fallback = 1): number {
  if (value === undefined) return fallback;
  return typeof value === 'number' ? value : (value[0] + value[1]) / 2;
}

/** Everything a layer needs to place things on the patch. */
interface Plot {
  ctx: BuildContext;
  lod: Lod;
  instances: Instances;
  batch: MeshBatch;
  /** Ground height at a point. */
  height(x: number, z: number): number;
  /** Is the point on the patch (inside the anchor ring)? */
  inside(x: number, z: number): boolean;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  material(id: string | undefined): THREE.Material;
}

function areaBounds(plot: Plot, area: Area | undefined) {
  const b = plot.bounds;
  const w = b.maxX - b.minX, d = b.maxZ - b.minZ;
  const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  const ax = area?.x ?? [-0.5, 0.5], az = area?.z ?? [-0.5, 0.5];
  return { minX: cx + ax[0] * w, maxX: cx + ax[1] * w, minZ: cz + az[0] * d, maxZ: cz + az[1] * d };
}

/** Places one plant (all its parts, maybe a cluster of them) at x, z. */
function placePlant(layer: PlantLayer, x: number, z: number, r: Rng, plot: Plot): void {
  const k = layer.sizeM !== undefined
    ? (() => {
        const [a, b] = typeof layer.sizeM === 'number' ? [layer.sizeM, layer.sizeM] : layer.sizeM;
        return a + (b - a) * Math.pow(r.next(), layer.sizePower ?? 1);
      })()
    : span(layer.heightM, r, 1) / mean(layer.heightM, 1);
  const yaw = typeof layer.yaw === 'number' ? layer.yaw * DEG : r.next() * Math.PI * 2;
  const cluster = layer.cluster ?? { count: 1, spreadM: [0, 0] as [number, number] };
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  for (let c = 0; c < cluster.count; c++) {
    const cx = x + (cluster.count > 1 ? r.range(-0.5, 0.5) * cluster.spreadM[0] : 0);
    const cz = z + (cluster.count > 1 ? r.range(-0.5, 0.5) * cluster.spreadM[1] : 0);
    for (const part of layer.parts) {
      if (part.chance !== undefined && !r.chance(part.chance)) continue;
      const [nx, nz] = part.repeat?.count ?? [1, 1];
      const [sx, sz] = part.repeat?.stepM ?? [0, 0];
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          // Local offset of the part, scaled with the plant and turned with its yaw.
          const lx = ((part.x ?? 0) + (i - (nx - 1) / 2) * sx) * k;
          const lz = ((part.z ?? 0) + (j - (nz - 1) / 2) * sz) * k;
          const px = cx + lx * cos + lz * sin;
          const pz = cz - lx * sin + lz * cos;
          const size: [number, number, number] = [span(part.size[0], r) * k, span(part.size[1], r) * k, span(part.size[2], r) * k];
          const rounded = part.shape === 'rock' || part.shape === 'blob';
          const lift = (part.y ?? (rounded ? 0 : size[1] / k / 2)) * k;
          const hex = part.colours?.length ? r.pick(part.colours) : (part.colour ?? '#ffffff');
          const colour = new THREE.Color(hex).multiplyScalar(span(part.shade, r, 1));
          const partYaw = part.yawDeg === 'random' ? r.next() * Math.PI * 2 : span(part.yawDeg, r, 0) * DEG;
          const tilt = span(part.tiltDeg, r, 0) * DEG;
          plot.instances.add(part.shape, plot.material(part.material), px, plot.height(px, pz) + lift, pz, size, colour, yaw + partYaw, tilt);
        }
      }
    }
  }
}

function lattice(layer: LatticeLayer, seed: number, plot: Plot): void {
  const b = areaBounds(plot, layer.area);
  const [across, along] = layer.spacingM;
  const density = DENSITY[plot.lod];
  let index = 0;
  for (let x = b.minX + across / 2; x <= b.maxX; x += across) {
    for (let z = b.minZ + along / 2; z <= b.maxZ; z += along) {
      if (index > MAX_CANDIDATES) return;
      const r = rng(mix(seed, index++));
      if (r.next() >= density) continue;
      if (layer.chance !== undefined && !r.chance(layer.chance)) continue;
      const j = layer.jitterM ?? 0;
      const wobble = layer.wobble ? layer.wobble.amplitudeM * Math.sin((z / layer.wobble.wavelengthM) * Math.PI * 2) : 0;
      const px = x + wobble + r.range(-j, j), pz = z + r.range(-j, j);
      if (!plot.inside(px, pz)) continue;
      placePlant(layer, px, pz, r, plot);
    }
  }
}

function scatter(layer: ScatterLayer, seed: number, plot: Plot): void {
  const b = areaBounds(plot, layer.area);
  const area = (b.maxX - b.minX) * (b.maxZ - b.minZ);
  const n = Math.min(MAX_CANDIDATES, Math.round((layer.per100m2 * area) / 100));
  const density = DENSITY[plot.lod];
  for (let i = 0; i < n; i++) {
    const r = rng(mix(seed, i));
    if (r.next() >= density) continue;
    // `bias` > 1 crowds things towards the low-x edge, as GPT did along its test road.
    const u = Math.pow(r.next(), layer.bias ?? 1);
    const x = b.minX + u * (b.maxX - b.minX), z = r.range(b.minZ, b.maxZ);
    if (!plot.inside(x, z)) continue;
    placePlant(layer, x, z, r, plot);
  }
}

/**
 * A flat band from a to b, split into pieces that follow the ground. Long axis = local X.
 */
function band(plot: Plot, material: THREE.Material, colour: THREE.Color, a: Vec2, b: Vec2, width: number, thickness: number, lift: number, piece = 2): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 1e-3) return;
  const n = Math.max(1, Math.ceil(len / piece));
  const yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  for (let i = 0; i < n; i++) {
    const x0 = a[0] + ((b[0] - a[0]) * i) / n, z0 = a[1] + ((b[1] - a[1]) * i) / n;
    const x1 = a[0] + ((b[0] - a[0]) * (i + 1)) / n, z1 = a[1] + ((b[1] - a[1]) * (i + 1)) / n;
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    if (!plot.inside(mx, mz)) continue;
    const y0 = plot.height(x0, z0), y1 = plot.height(x1, z1);
    const pitch = Math.atan2(y1 - y0, len / n);
    // The ground bulges between the ends and across a wide band: sample it over the footprint
    // so the top stays above it and the bottom 3 cm below it (no shared planes, no z-fighting).
    const ux = (x1 - x0) / (len / n), uz = (z1 - z0) / (len / n);
    let above = 0, below = 0;
    for (const f of [0, 0.25, 0.5, 0.75, 1]) for (const g of [-0.5, 0, 0.5]) {
      const px = x0 + (x1 - x0) * f - uz * width * g, pz = z0 + (z1 - z0) * f + ux * width * g;
      const dy = plot.height(px, pz) - (y0 + (y1 - y0) * f);
      above = Math.max(above, dy);
      below = Math.min(below, dy);
    }
    const top = above + lift + thickness, bottom = below - 0.03;
    plot.instances.add('box', material, mx, (y0 + y1) / 2 + (top + bottom) / 2, mz, [Math.hypot(len / n, y1 - y0) + 0.02, top - bottom, width], colour, yaw, pitch);
  }
}

function stripes(layer: StripesLayer, plot: Plot): void {
  const b = areaBounds(plot, layer.area);
  const colour = new THREE.Color(layer.colour).multiplyScalar(layer.shade ?? 1);
  const material = plot.material(layer.material);
  const offsets = layer.offsetsM ?? [0];
  const alongZ = (layer.axis ?? 'z') === 'z';
  const [from, to] = alongZ ? [b.minX, b.maxX] : [b.minZ, b.maxZ];
  for (let c = from + layer.spacingM / 2; c <= to; c += layer.spacingM) {
    for (const o of offsets) {
      const p = c + o;
      const a: Vec2 = alongZ ? [p, b.minZ] : [b.minX, p];
      const e: Vec2 = alongZ ? [p, b.maxZ] : [b.maxX, p];
      band(plot, material, colour, a, e, layer.widthM, layer.heightM ?? 0.012, layer.y ?? 0);
    }
  }
}

function trails(layer: TrailsLayer, plot: Plot): void {
  const b = areaBounds(plot, layer.area);
  const colour = new THREE.Color(layer.colour);
  const material = plot.material(layer.material);
  const amp = layer.amplitudeM ?? 2, wave = layer.wavelengthM ?? 52;
  const cx = (b.minX + b.maxX) / 2;
  for (let k = 0; k < layer.count; k++) {
    const x0 = cx + (k - (layer.count - 1) / 2) * layer.spacingM;
    let prev: Vec2 | null = null;
    for (let z = b.minZ; z <= b.maxZ + 1e-6; z += 1) {
      const p: Vec2 = [x0 + amp * Math.sin((z / wave) * Math.PI * 2 + k), z];
      if (prev) band(plot, material, colour, prev, p, layer.widthM, layer.heightM ?? 0.04, 0, 1.3);
      prev = p;
    }
  }
}

function terraces(layer: TerracesLayer, plot: Plot): void {
  const b = areaBounds(plot, layer.area);
  const colour = new THREE.Color(layer.colour);
  const material = plot.material(layer.material);
  const depth = b.maxZ - b.minZ;
  for (let j = 0; j < layer.count; j++) {
    const x = b.minX + (j + 0.5) * layer.stepM;
    if (x > b.maxX) break;
    const h = (layer.baseM ?? 0) + (j + 1) * layer.riseM;
    const ground = plot.height(x, 0);
    plot.instances.add('box', material, x, ground + h / 2 - 0.1, (b.minZ + b.maxZ) / 2, [layer.stepM, h + 0.2, depth], colour);
  }
}

/** Splits triangles (in the xz plane) until no edge is longer than `edge` metres. */
function refine(geometry: THREE.BufferGeometry, edge: number): THREE.BufferGeometry {
  const src = geometry.index ? geometry.toNonIndexed() : geometry;
  const p = src.getAttribute('position');
  let tris: THREE.Vector3[][] = [];
  for (let i = 0; i < p.count; i += 3) tris.push([0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k)));
  const out: number[] = [];
  while (tris.length) {
    const next: THREE.Vector3[][] = [];
    for (const [a, b, c] of tris as [THREE.Vector3, THREE.Vector3, THREE.Vector3][]) {
      const e = [a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)];
      const k = e.indexOf(Math.max(...e));
      if (e[k]! <= edge) { out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); continue; }
      const [u, v, w] = k === 0 ? [a, b, c] : k === 1 ? [b, c, a] : [c, a, b];
      const m = u.clone().lerp(v, 0.5);
      next.push([u, m, w], [m, v, w]);
    }
    tris = next;
  }
  if (src !== geometry) src.dispose();
  geometry.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  return g;
}

/** Painted layouts, ported from GPT's sports and yard studies; centred on the patch. */
function markings(layer: MarkingsLayer, plot: Plot): void {
  const white = new THREE.Color(layer.colour ?? '#f6f2dc');
  const paint = plot.material(undefined);
  const segments = [96, 48, 24, 12][plot.lod]!;
  const line = (x0: number, z0: number, x1: number, z1: number, w = 0.12) => band(plot, paint, white, [x0, z0], [x1, z1], w, 0.02, 0.01, 6);
  const flat = (geometry: THREE.BufferGeometry, colour: THREE.Color, x: number, z: number, lift = 0.03) => {
    geometry.rotateX(-Math.PI / 2);
    // Drape every vertex on the relief, so the paint never dips into the ground; split long
    // edges first (a disc is a fan of long triangles) so the chords follow the relief too.
    geometry = refine(geometry, [0.5, 1, 2, 4][plot.lod]!);
    const p = geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + x, plot.height(p.getX(i) + x, p.getZ(i) + z) + lift, p.getZ(i) + z);
    geometry.computeVertexNormals();
    plot.batch.add(geometry, plot.ctx.materials.plain(colour));
  };
  switch (layer.layout) {
    case 'football': {
      // 60 × 90 m pitch: touch lines, goal lines, halfway line, centre circle, penalty areas, goals.
      const w = 30, d = 45;
      for (const x of [-w, w]) line(x, -d, x, d);
      for (const z of [-d, 0, d]) line(-w, z, w, z);
      flat(new THREE.RingGeometry(9.05, 9.17, segments), white, 0, 0);
      for (const k of [-1, 1]) {
        line(-20, 28.5 * k, 20, 28.5 * k);
        for (const j of [-1, 1]) line(20 * j, 28.5 * k, 20 * j, 45 * k);
        for (const x of [-3.6, 3.6]) plot.instances.add('box', paint, x, plot.height(x, d * k) + 1.2, d * k, [0.13, 2.4, 0.13], white);
        plot.instances.add('box', paint, 0, plot.height(0, d * k) + 2.4, d * k, [7.3, 0.13, 0.13], white);
      }
      break;
    }
    case 'tennis': {
      // 11 × 24 m doubles court with singles lines, service boxes and a net.
      for (const x of [-5.5, 5.5, -4.1, 4.1]) line(x, -12, x, 12, 0.083);
      for (const z of [-12, 12]) line(-5.5, z, 5.5, z, 0.083);
      for (const z of [-6.4, 6.4]) line(-4.1, z, 4.1, z, 0.083);
      line(0, -6.4, 0, 6.4, 0.083);
      const net = new THREE.Color('#41494c');
      for (let j = 0; j < 14; j++) plot.instances.add('box', paint, 0, plot.height(0, 0) + 0.086 + j * 0.069, 0, [0.035, 0.026, 11], net);
      break;
    }
    case 'running-track': {
      // A 400 m oval: green infield, eight lane lines, straights of 36 m.
      const stadium = (r: number) => {
        const s = new THREE.Shape();
        s.moveTo(r, 18);
        s.absarc(0, 18, r, 0, Math.PI, false);
        s.lineTo(-r, -18);
        s.absarc(0, -18, r, Math.PI, Math.PI * 2, false);
        s.closePath();
        return s;
      };
      const curve = Math.max(4, segments / 4);
      flat(new THREE.ShapeGeometry(stadium(16.98), curve), new THREE.Color(layer.accent ?? '#4c7437'), 0, 0, 0.02);
      for (let j = 0; j <= 6; j++) {
        const s = stadium(17 + j + 0.105);
        s.holes.push(stadium(17 + j));
        flat(new THREE.ShapeGeometry(s, curve), white, 0, 0, 0.03);
      }
      break;
    }
    case 'parking': {
      // Bays 5 m deep, 2.62 m wide, in rows 14 m apart.
      const b = areaBounds(plot, layer.area);
      for (let x = b.minX + 4; x < b.maxX - 2; x += 14) for (let z = b.minZ + 1; z < b.maxZ; z += 2.62) line(x - 2.5, z, x + 2.5, z, 0.09);
      break;
    }
    case 'schoolyard': {
      // Painted play circles and a row of yellow lines.
      const accent = new THREE.Color(layer.accent ?? '#e4c84a');
      for (let j = 0; j < 4; j++) flat(new THREE.RingGeometry(1.9, 2, Math.max(12, segments / 2)), white, -4, j * 6 - 9);
      for (let z = -12; z < 12; z += 2.62) band(plot, paint, accent, [5, z], [10, z], 0.09, 0.02, 0.01);
      break;
    }
    case 'golf': {
      // A green, a bunker and the flag.
      flat(new THREE.CircleGeometry(1, segments).scale(7, 10, 1), new THREE.Color(layer.accent ?? '#7bb64f'), 3, -5, 0.04);
      flat(new THREE.CircleGeometry(1, segments).scale(4, 3, 1), new THREE.Color('#dfcc9f'), -4, 6, 0.05);
      plot.instances.add('box', paint, 2, plot.height(2, -4) + 1.2, -4, [0.042, 2.4, 0.042], white);
      plot.instances.add('box', paint, 2, plot.height(2, -4) + 2.28, -3.65, [0.04, 0.32, 0.7], new THREE.Color('#cb4335'));
      break;
    }
  }
}

/** Size of the showroom patch (GPT's plots were 72 × 171 m; 48 m shows the pattern). */
export function previewSize(entry: Entry): [number, number] {
  const p = (entry.preview as Preview | undefined)?.sizeM;
  if (Array.isArray(p)) return p;
  const n = Number(p ?? entry.previewM) || 48;
  return [n, n];
}

/**
 * Height of the showroom patch: gentle relief plus an optional preview slope rising along +x
 * from the patch's near edge (GPT: `high(x) = slope · max(0, x)`), so it starts on the floor.
 */
export function patchHeight(entry: Entry): (x: number, z: number) => number {
  const relief = Number(entry.reliefM ?? 0.25);
  const slope = Number((entry.preview as Preview | undefined)?.slope ?? 0);
  const x0 = -previewSize(entry)[0] / 2;
  return (x, z) => relief * (Math.sin(x * 0.21) * Math.cos(z * 0.17) + 0.5 * Math.sin(x * 0.07 + z * 0.11)) + slope * Math.max(0, x - x0);
}

/**
 * The base material of a ground class, with GPT's field shading (broad variation, rock on
 * steep grass, mowing stripes from `mowing:`); shared with ensembles using it as a band.
 */
export function groundMaterial(entry: Entry, ctx: BuildContext): THREE.Material {
  const material = (entry.material as string) ?? null;
  return groundSurface(ctx, {
    materialId: material,
    tint: (entry.colour as string) ?? '#8f9d56',
    seed: ctx.seed,
    scale: Number(entry.scale) || 1,
    roughness: entry.roughness as number | undefined,
    rockOnSlope: material === 'materials/ground/grass' && (entry.response as { rock?: string } | undefined)?.rock !== 'always',
    stripes: entry.mowing as Stripes | undefined,
  });
}

/** Level of the showroom floor (the far terrain's `floorM`); skirts and dressing reach down to it. */
export const FLOOR_Y = -0.4;

/**
 * Closes the showroom patch: a wall along each edge from the patch surface down below the
 * floor, so a flat patch sits in the ground without a lip and a slope study reads as a solid
 * wedge of hillside instead of a floating slab.
 */
function skirt(height: (x: number, z: number) => number, sizeX: number, sizeZ: number, n: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], index: number[] = [];
  const hx = sizeX / 2, hz = sizeZ / 2, bottom = FLOOR_Y - 0.05;
  // Each edge: from corner a to corner b, outward normal o.
  const edges: Array<[Vec2, Vec2, Vec2]> = [
    [[-hx, hz], [hx, hz], [0, 1]],
    [[hx, -hz], [-hx, -hz], [0, -1]],
    [[hx, hz], [hx, -hz], [1, 0]],
    [[-hx, -hz], [-hx, hz], [-1, 0]],
  ];
  for (const [a, b, o] of edges) {
    const start = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[1] + ((b[1] - a[1]) * i) / n;
      pos.push(x, height(x, z), z, x, bottom, z);
      nor.push(o[0], 0, o[1], o[0], 0, o[1]);
    }
    for (let i = 0; i < n; i++) {
      const t0 = start + i * 2, b0 = t0 + 1, t1 = t0 + 2, b1 = t0 + 3;
      index.push(t0, b0, t1, t1, b0, b1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(index);
  return g;
}

export const groundCover: Generator = {
  kind: 'ground-cover',
  build(entry, ctx): Built {
    const ring = ctx.anchor?.type === 'area' ? ctx.anchor.ring : null;
    const [sizeX, sizeZ] = previewSize(entry);
    const height = ring ? () => 0 : patchHeight(entry);

    // The base patch: the mapped polygon when there is one, else a square with relief.
    let base: THREE.BufferGeometry;
    if (ring) base = polygon(ring, 0.01);
    else {
      const n = [72, 36, 12, 4][ctx.lod]!;
      base = new THREE.PlaneGeometry(sizeX, sizeZ, n, n).rotateX(-Math.PI / 2);
      const pos = base.getAttribute('position');
      for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
      base.computeVertexNormals();
    }
    const group = new THREE.Group();
    group.name = entry.id;
    const mesh = new THREE.Mesh(base, groundMaterial(entry, ctx));
    mesh.receiveShadow = true;
    group.add(mesh);
    if (!ring) {
      const sides = new THREE.Mesh(skirt(height, sizeX, sizeZ, [72, 36, 12, 4][ctx.lod]!), mesh.material);
      sides.name = 'skirt';
      sides.castShadow = true;
      sides.receiveShadow = true;
      group.add(sides);
      mesh.castShadow = true;
    }

    const white = ctx.materials.plain('#ffffff', { roughness: 0.88 });
    const plot: Plot = {
      ctx,
      lod: ctx.lod,
      instances: new Instances(),
      batch: new MeshBatch(),
      height,
      inside: ring ? (x, z) => pointInRing([x, z], ring) : (x, z) => Math.abs(x) <= sizeX / 2 && Math.abs(z) <= sizeZ / 2,
      bounds: ring ? ringBounds(ring) : { minX: -sizeX / 2, maxX: sizeX / 2, minZ: -sizeZ / 2, maxZ: sizeZ / 2 },
      material: (id) => (id ? ctx.materials.surface(id, { tint: '#ffffff', projection: 'box' }) : white),
    };

    ((entry.detail as Layer[] | undefined) ?? []).forEach((layer, i) => {
      if (ctx.lod > (layer.maxLod ?? 2)) return;
      const seed = seedFor(ctx.seed, `${entry.id}#detail${i}`);
      switch (layer.type) {
        case 'lattice': return lattice(layer, seed, plot);
        case 'scatter': return scatter(layer, seed, plot);
        case 'stripes': return stripes(layer, plot);
        case 'trails': return trails(layer, plot);
        case 'terraces': return terraces(layer, plot);
        case 'markings': return markings(layer, plot);
      }
    });
    // Showroom-only setting (trees, benches, quarry faces): not with a mapped polygon.
    if (!ring) {
      const site = { ctx, instances: plot.instances, lod: ctx.lod, bounds: plot.bounds, height };
      const preview = entry.preview as Preview | undefined;
      buildPreview(preview, site, seedFor(ctx.seed, `${entry.id}#preview`));
      // GPT's showroom around every study: test road, verges, posts, barns, trees, forest belt.
      if (preview?.dressing !== false) {
        const view = dressing(site, FLOOR_Y, seedFor(ctx.seed, 'showroom'));
        // Hints for the viewer: frame the patch, GPT's raised view, and a rider's eye on the test road.
        group.userData.focus = [0, 0, 0];
        group.userData.rider = { eye: view.eye, target: view.target };
        group.userData.orbit = view.orbit;
      }
    }
    if (plot.instances.count) group.add(plot.instances.build('detail'));
    if (!plot.batch.empty) group.add(plot.batch.build('markings', false));

    const slope = Number((entry.preview as Preview | undefined)?.slope ?? 0);
    const width = ring ? plot.bounds.maxX - plot.bounds.minX : sizeX;
    const depth = ring ? plot.bounds.maxZ - plot.bounds.minZ : sizeZ;
    return { object: group, size: { width, depth, height: Math.max(1, ring ? 1 : slope * sizeX) } };
  },
};

