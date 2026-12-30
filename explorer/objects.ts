/**
 * Turns placements into three.js objects through the registry (core/registry.ts), with levels of
 * detail by distance, a build cache per (id, inputs hash, LOD) and instancing.
 *
 * - Unique objects (buildings on their shells, roads, rail, rivers, lakes, hedges, orchards): one
 *   build per LOD, made when first needed (nearest first, a few milliseconds per frame) and kept.
 * - Repeated objects (single trees, props): one template per (id, inputs, variant, LOD), drawn
 *   as instanced meshes; members are re-sorted into LODs when the camera has moved. Trees use
 *   one of two seed variants built at the type's own height, each instance scaled to its
 *   measured height and tinted by its measured crown colour (see `treeTint`); props one of two
 *   seed variants.
 * - Draping: generators build lines flat (y = 0 along the anchor). Every vertex is lifted to the
 *   height of the nearest point of the line (the road's own profile, carved into the terrain by
 *   the pipeline), so the cross-section stays level; instances are moved as a whole.
 * - River areas (water polygons with a `flow` reference): every vertex is lifted to the level of
 *   the nearest point of the river's centre lines, the ripples drift along them, and like the
 *   waterways they have no planar mirror (a sloping surface has no single mirror level).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Vec2 } from '../core/generator.ts';
import type { Builder } from '../core/registry.ts';
import type { Lod } from '../core/generator.ts';
import { inputsHash, type Placement } from '../world/format.ts';
import type { Heightfield } from './terrain.ts';
import { gridHeight, type PatchGrid } from '../generators/roads/patch.ts';

/** Roads and junction patches stay at least this far above the terrain mesh (m). */
const GROUND_CLEAR_M = 0.03;
/** Where `GROUND_CLEAR_M` looks for the terrain around a road vertex (m): about half a 2 m terrain cell. */
const AROUND: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/** Kit materials (core/materials.ts `oswBase`) that are ground: any sheet of the grass library material. */
const GROUND_SHEET = /^s\|materials\/ground\/grass\|/;
/** Domains whose grass sheets are drawn as the terrain (verges, grass centres, junction verges). */
const GROUND_DRAPED = new Set(['roads', 'junctions', 'rail']);

/** `merge`: at LOD 2 and 3 the item may be merged with its neighbours (per 200 m cell and material). */
type Policy = { lod: [number, number, number]; hide: number; instanced: boolean; shadow: boolean; merge: boolean };

/** Distances (m) up to which LOD 0, 1, 2 are used; LOD 3 beyond, hidden past `hide`. */
const POLICY: Record<string, Policy> = {
  buildings: { lod: [60, 180, 400], hide: Infinity, instanced: false, shadow: true, merge: true },
  roads: { lod: [60, 220, 500], hide: Infinity, instanced: false, shadow: false, merge: true },
  junctions: { lod: [60, 220, 500], hide: Infinity, instanced: false, shadow: false, merge: true },
  rail: { lod: [60, 220, 500], hide: Infinity, instanced: false, shadow: true, merge: true },
  bridges: { lod: [80, 300, 900], hide: Infinity, instanced: false, shadow: true, merge: true },
  portals: { lod: [80, 300, 900], hide: Infinity, instanced: false, shadow: true, merge: true },
  waterways: { lod: [80, 300, 900], hide: Infinity, instanced: false, shadow: false, merge: false },
  water: { lod: [300, 900, 2000], hide: Infinity, instanced: false, shadow: false, merge: false },
  hedges: { lod: [50, 180, 400], hide: 1200, instanced: false, shadow: true, merge: true },
  'vegetation-area': { lod: [50, 180, 500], hide: 1200, instanced: false, shadow: true, merge: false },
  trees: { lod: [45, 170, 650], hide: Infinity, instanced: true, shadow: true, merge: false },
  points: { lod: [30, 90, 260], hide: 400, instanced: true, shadow: true, merge: false },
  // Ropeways: long and tall, seen from afar; animated (never merged).
  lifts: { lod: [120, 400, 1200], hide: Infinity, instanced: false, shadow: true, merge: false },
};

/** Cell size (m) for merging far unique objects into one mesh per material. */
const MERGE_CELL_M = 200;
/** Coarsest-but-one level from which unique objects are merged. */
const MERGE_LOD = 2;
/** Scale of a tree instance against its template: measured height / template height, within. */
const TREE_SCALE: [number, number] = [0.2, 4];

function hash01(n: number, k: number): number {
  let h = (Math.imul(n | 0, 1597334677) ^ Math.imul(k, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/**
 * Colour variation of the trees of one set (one species and seed variant), a general rule:
 * - the crown colour measured from the air (`crownColour`), relative to the set's mean, so a
 *   tree is as much lighter, darker, yellower or bluer than its neighbours of the same species as
 *   the photo says (square root: the photo's sunlit tops exaggerate it), within ±25 %;
 * - a seeded step of brightness, warmth and greenness per tree, so trees without a measured
 *   colour vary too.
 * Multiplies the template's colours (instance colour), bark included (a few per cent).
 */
function treeTints(placements: Placement[], members: number[]): THREE.Color[] {
  const measured = members.map((i) => {
    const c = placements[i]!.inputs.crownColour;
    return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? new THREE.Color(c) : null;
  });
  const mean = new THREE.Color(0, 0, 0);
  let n = 0;
  for (const c of measured) if (c) (mean.r += c.r, mean.g += c.g, mean.b += c.b, n++);
  if (n) mean.multiplyScalar(1 / n);
  const ratio = (v: number, m: number) => Math.min(1.25, Math.max(0.75, Math.sqrt(Math.max(1e-3, v) / Math.max(1e-3, m))));
  return members.map((i, k) => {
    const seed = placements[i]!.seed;
    const light = 0.82 + 0.34 * hash01(seed, 1);
    const warm = (hash01(seed, 2) - 0.5) * 0.16;
    const green = (hash01(seed, 3) - 0.5) * 0.1;
    const t = new THREE.Color(light * (1 + warm), light * (1 + warm * 0.4 + green), light * (1 - warm));
    const c = measured[k];
    if (c && n) t.multiply(new THREE.Color(ratio(c.r, mean.r), ratio(c.g, mean.g), ratio(c.b, mean.b)));
    return t;
  });
}

/** Areas bigger than this are not filled with their composition (forests: the measured trees stand in). */
const MAX_ENSEMBLE_AREA_M2 = 25000;

export interface ItemInfo {
  index: number;
  placement: Placement;
  lod: Lod | -1;
}

function ringArea(ring: Vec2[]): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i]!, [x1, z1] = ring[(i + 1) % ring.length]!;
    s += x0 * z1 - x1 * z0;
  }
  return Math.abs(s) / 2;
}

/** Height along a polyline: the height of its nearest point, relative to the anchor. */
export class LineHeights {
  private pts: Vec2[];
  private hs: number[];
  private grid = new Map<string, number[]>();
  private cell = 12;

  constructor(points: Vec2[], heights: number[]) {
    this.pts = points;
    this.hs = heights;
    for (let i = 0; i < points.length - 1; i++) {
      const [x0, z0] = points[i]!, [x1, z1] = points[i + 1]!;
      const ax = Math.floor(Math.min(x0, x1) / this.cell) - 1, bx = Math.floor(Math.max(x0, x1) / this.cell) + 1;
      const az = Math.floor(Math.min(z0, z1) / this.cell) - 1, bz = Math.floor(Math.max(z0, z1) / this.cell) + 1;
      for (let gx = ax; gx <= bx; gx++) for (let gz = az; gz <= bz; gz++) {
        const k = `${gx},${gz}`;
        const list = this.grid.get(k);
        if (list) list.push(i);
        else this.grid.set(k, [i]);
      }
    }
  }

  at(x: number, z: number): number {
    let best = Infinity, h = this.hs[0] ?? 0;
    const test = (i: number) => {
      const [x0, z0] = this.pts[i]!, [x1, z1] = this.pts[i + 1]!;
      const dx = x1 - x0, dz = z1 - z0;
      const l2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / l2));
      const px = x0 + t * dx - x, pz = z0 + t * dz - z;
      const d = px * px + pz * pz;
      if (d < best) {
        best = d;
        h = this.hs[i]! + t * (this.hs[i + 1]! - this.hs[i]!);
      }
    };
    const list = this.grid.get(`${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`);
    if (list) for (const i of list) test(i);
    if (best === Infinity) for (let i = 0; i < this.pts.length - 1; i++) test(i);
    return h;
  }
}

/**
 * The nearest point of several lines (a river area's flow reference): its height, how far along
 * its line it lies and the signed distance across (left positive). Exact up to `reach` metres
 * from the lines through a grid; further away every segment is tested.
 */
export class FlowField {
  private segs: Array<{ x0: number; z0: number; x1: number; z1: number; h0: number; h1: number; s0: number }> = [];
  private grid = new Map<string, number[]>();
  private cell = 16;
  private reach = 64;

  constructor(lines: Array<Array<[number, number, number]>>) {
    let offset = 0;
    for (const line of lines) {
      let s = offset;
      for (let i = 0; i < line.length - 1; i++) {
        const [x0, h0, z0] = line[i]!, [x1, h1, z1] = line[i + 1]!;
        const k = this.segs.length;
        this.segs.push({ x0, z0, x1, z1, h0, h1, s0: s });
        s += Math.hypot(x1 - x0, z1 - z0);
        const ax = Math.floor((Math.min(x0, x1) - this.reach) / this.cell), bx = Math.floor((Math.max(x0, x1) + this.reach) / this.cell);
        const az = Math.floor((Math.min(z0, z1) - this.reach) / this.cell), bz = Math.floor((Math.max(z0, z1) + this.reach) / this.cell);
        for (let gx = ax; gx <= bx; gx++) for (let gz = az; gz <= bz; gz++) {
          const key = `${gx},${gz}`;
          const list = this.grid.get(key);
          if (list) list.push(k);
          else this.grid.set(key, [k]);
        }
      }
      // Lines apart in the flow coordinate, so ripples do not repeat from one to the next.
      offset = s + 1000;
    }
  }

  nearest(x: number, z: number): { h: number; along: number; across: number } {
    let best = Infinity, out = { h: 0, along: 0, across: 0 };
    const test = (k: number) => {
      const g = this.segs[k]!;
      const dx = g.x1 - g.x0, dz = g.z1 - g.z0;
      const l2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - g.x0) * dx + (z - g.z0) * dz) / l2));
      const px = x - (g.x0 + t * dx), pz = z - (g.z0 + t * dz);
      const d = px * px + pz * pz;
      if (d < best) {
        best = d;
        const l = Math.sqrt(l2);
        // Left of the direction of flow (x east, z south): (dz, −dx) / l.
        out = { h: g.h0 + t * (g.h1 - g.h0), along: g.s0 + t * l, across: (px * dz - pz * dx) / l };
      }
    };
    const list = this.grid.get(`${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`);
    if (list) for (const k of list) test(k);
    if (best > this.reach * this.reach) for (let k = 0; k < this.segs.length; k++) test(k);
    return out;
  }

  at(x: number, z: number): number {
    return this.nearest(x, z).h;
  }
}

/** Sets the water flow frame (waterFlow, uv) of every mesh to follow the flow reference. */
function alongFlow(root: THREE.Object3D, field: FlowField): void {
  root.updateMatrixWorld(true);
  const rootInv = root.matrixWorld.clone().invert();
  const v = new THREE.Vector3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry?.getAttribute('waterFlow')) return;
    const toRoot = rootInv.clone().multiply(mesh.matrixWorld);
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const flow = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toRoot);
      const n = field.nearest(v.x, v.z);
      flow[i * 2] = n.across;
      flow[i * 2 + 1] = n.along;
    }
    mesh.geometry.setAttribute('waterFlow', new THREE.BufferAttribute(flow, 2));
    mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(flow.slice(), 2));
  });
}

/** Lifts every vertex (and every instance) of an object by dh(x, z), in the object's own frame. */
export function drape(root: THREE.Object3D, dh: (x: number, z: number) => number): void {
  root.updateMatrixWorld(true);
  const rootInv = root.matrixWorld.clone().invert();
  const v = new THREE.Vector3();
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  for (const mesh of meshes) {
    const toRoot = rootInv.clone().multiply(mesh.matrixWorld);
    const fromRoot = toRoot.clone().invert();
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
      const im = mesh as THREE.InstancedMesh;
      const m = new THREE.Matrix4();
      for (let k = 0; k < im.count; k++) {
        im.getMatrixAt(k, m);
        const inRoot = toRoot.clone().multiply(m);
        v.setFromMatrixPosition(inRoot);
        const lift = new THREE.Matrix4().makeTranslation(0, dh(v.x, v.z), 0);
        im.setMatrixAt(k, fromRoot.clone().multiply(lift).multiply(inRoot));
      }
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere?.();
      im.computeBoundingBox?.();
      continue;
    }
    const g = mesh.geometry.clone();
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toRoot);
      v.y += dh(v.x, v.z);
      v.applyMatrix4(fromRoot);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    g.computeBoundingBox();
    g.computeBoundingSphere();
    mesh.geometry = g;
  }
}

interface Built {
  object: THREE.Object3D;
  update?: (t: number) => void;
  triangles: number;
}

function triangles(o: THREE.Object3D): number {
  let n = 0;
  o.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const g = mesh.geometry;
    const t = (g.index ? g.index.count : g.getAttribute('position')?.count ?? 0) / 3;
    n += t * ((mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).count : 1);
  });
  return n;
}

class UniqueItem {
  readonly index: number;
  readonly p: Placement;
  readonly policy: Policy;
  readonly group = new THREE.Group();
  readonly center: THREE.Vector3;
  readonly radius: number;
  readonly key: string;
  built = new Map<Lod, Built | null>();
  shown: Lod | -1 = -1;
  want: Lod | -1 = -1;
  failed = '';
  cell: MergeCell | null = null;
  /** Near parts of the shown LOD 0 object and their flat stand-ins (study step 3), found once per object. */
  nearOf: THREE.Object3D | null = null;
  nearParts: [THREE.Object3D | null, THREE.Object3D | null] = [null, null];

  constructor(index: number, p: Placement, policy: Policy) {
    this.index = index;
    this.p = p;
    this.policy = policy;
    this.group.position.set(p.at[0], p.at[1], p.at[2]);
    this.group.rotation.y = p.yaw;
    this.group.userData.placement = index;
    this.group.updateMatrixWorld();
    let r = 5;
    const c = new THREE.Vector3(...p.at);
    const pts: Vec2[] | undefined = p.anchor?.type === 'line' ? p.anchor.points : p.anchor?.type === 'area' ? p.anchor.ring : p.anchor?.type === 'building' ? p.anchor.footprint : undefined;
    if (pts?.length) {
      const box = new THREE.Box2();
      for (const [x, z] of pts) box.expandByPoint(new THREE.Vector2(x, z));
      const mid = box.getCenter(new THREE.Vector2());
      c.x += mid.x;
      c.z += mid.y;
      r = Math.max(5, box.getSize(new THREE.Vector2()).length() / 2);
    }
    this.center = c;
    this.radius = r;
    this.key = `${p.id}|${inputsHash({ i: p.inputs, a: p.anchor, h: p.heights, f: p.flow, s: p.seed })}`;
  }
}

interface TemplatePart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  local: THREE.Matrix4[];
  castShadow: boolean;
}

/**
 * All instances of one catalogue id and seed variant (props: and inputs). Trees keep their own
 * height: one template per level, built at the type's height; each instance is scaled to its
 * measured height (`scaleOf`) and tinted (`tints`).
 */
class InstancedSet {
  readonly id: string;
  readonly key: string;
  readonly seed: number;
  readonly inputs: Record<string, unknown>;
  readonly policy: Policy;
  readonly members: number[] = [];
  /** Position and yaw, no scale. */
  readonly matrices: THREE.Matrix4[] = [];
  readonly positions: THREE.Vector3[] = [];
  /** Tree height (m) per member, 0 when unknown. */
  readonly heights: number[] = [];
  /** Trees: colour variation per member (treeTints), set once all members are known. */
  tints: THREE.Color[] | null = null;
  /** Height (m) each template was built at, keyed as `templates`. */
  templateHeights = new Map<string, number>();
  readonly root = new THREE.Group();
  /** Keyed `${lod}|${templateKey}`. */
  templates = new Map<string, TemplatePart[] | null>();
  meshes = new Map<string, THREE.InstancedMesh[]>();
  failed = '';

  constructor(id: string, key: string, seed: number, inputs: Record<string, unknown>, policy: Policy) {
    this.id = id;
    this.key = key;
    this.seed = seed;
    this.inputs = inputs;
    this.policy = policy;
    this.root.name = key;
    this.root.matrixAutoUpdate = false;
  }

  /**
   * Instance scale of member k on a template built `built` metres high: trees are scaled to their
   * measured height (one template per level at the type's own height; an earlier version keyed
   * templates by an id prefix that never matched, so every tree stood at its type's height).
   */
  scaleOf(k: number, built: number): number {
    const h = this.heights[k]!;
    if (!(h > 0) || !(built > 0)) return 1;
    return Math.min(TREE_SCALE[1], Math.max(TREE_SCALE[0], h / built));
  }
}

/** The set an instanced placement belongs to: shared inputs and seed variant. */
function instancing(p: Placement): { inputs: Record<string, unknown>; seed: number; height: number; key: string } {
  const variant = (p.seed % 2) + 1;
  if (p.domain === 'trees') {
    const h = Number(p.inputs.heightM) || 0;
    return { inputs: {}, seed: variant, height: h, key: `${p.id}|v${variant}` };
  }
  // Props share a build when they differ only in small ways: elevation to 100 m, the name flag
  // (so the thousands of points of a town do not each get their own draw call).
  const inputs: Record<string, unknown> = { ...p.inputs };
  if (typeof inputs.elevationM === 'number') inputs.elevationM = Math.round(inputs.elevationM / 100) * 100;
  if (inputs.osm && typeof inputs.osm === 'object') {
    const osm = { ...(inputs.osm as Record<string, unknown>) };
    delete osm.name;
    inputs.osm = osm;
  }
  return { inputs, seed: variant, height: 0, key: `${p.id}|${inputsHash(inputs)}|v${variant}` };
}

/**
 * Where a tree stands: the lowest ground under its trunk (centre and eight points around it), so
 * on a slope the downhill side of the trunk reaches the ground instead of floating above it; the
 * uphill side sinks into the slope, hidden. Trunk radius grows with the tree's height.
 */
function treeFoot(field: Heightfield, x: number, z: number, heightM: number): number {
  const r = 0.35 + 0.015 * (heightM || 10);
  let y = field.at(x, z);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    y = Math.min(y, field.at(x + r * Math.cos(a), z + r * Math.sin(a)));
  }
  return y - 0.05;
}

/**
 * Fixes the matrices of a static subtree: three would otherwise recompose the matrix of every
 * object of the world (tens of thousands, with the hidden levels) on every frame, about 4 ms in
 * a town. Called where objects enter the scene (a level shown, a merged cell, instanced meshes);
 * animated objects are not frozen.
 */
function freeze(o: THREE.Object3D): void {
  o.traverse((x) => {
    x.updateMatrix();
    x.matrixAutoUpdate = false;
  });
  o.updateMatrixWorld(true);
}

/** A unique item a merged cell may take: shown at LOD 2 or 3 and settled there (or its wanted level failed). */
function mergeable(it: UniqueItem): boolean {
  if (it.shown < MERGE_LOD) return false;
  return it.want === it.shown || (it.want >= 0 && it.built.get(it.want as Lod) === null);
}

/** Far unique objects of one 200 m cell, merged into one mesh per material when all are at LOD 3. */
interface MergeCell {
  items: UniqueItem[];
  merged: THREE.Group | null;
  /** Signature of the merged state (shown levels), to notice changes. */
  count: number;
}

export interface ObjectStats {
  unique: number;
  instanced: number;
  sets: number;
  pending: number;
  built: number;
  failed: number;
  skipped: number;
  buildMs: number;
  merges: number;
}

export class Objects {
  readonly root = new THREE.Group();
  private builder: Builder;
  private field: Heightfield;
  readonly placements: Placement[];
  private unique: UniqueItem[] = [];
  private sets: InstancedSet[] = [];
  private byPlacement = new Map<number, UniqueItem | InstancedSet>();
  private lastAssign = new THREE.Vector3(1e9, 0, 0);
  private lastAssignTime = 0;
  private instancePending = 0;
  private cache = new Map<string, Built>();
  /** Animation callbacks of shown objects, with the object each moves (its matrices are updated after). */
  private updates = new Set<(t: number) => void>();
  private cells = new Map<string, MergeCell>();
  private shared = new Map<string, THREE.MeshStandardMaterial>();
  readonly failures: Array<{ id: string; fid: string; error: string }> = [];
  stats: ObjectStats = { unique: 0, instanced: 0, sets: 0, pending: 0, built: 0, failed: 0, skipped: 0, buildMs: 0, merges: 0 };
  /** Extra distance factor (1 = default; smaller keeps more detail near). */
  lodScale = 1;
  /**
   * The terrain's own shading (aerial photo by world position, ground detail). Ways draw their
   * verges, grass centres and grass banks with it instead of their grass material, so the ground
   * beside a road is the ground of the area, not a stripe of uniform green (see GROUND_SHEET).
   */
  groundDrape: THREE.Material | null = null;

  constructor(placements: Placement[], builder: Builder, field: Heightfield) {
    this.builder = builder;
    this.field = field;
    this.placements = placements;
    this.root.name = 'objects';
    const sets = new Map<string, InstancedSet>();
    placements.forEach((p, i) => {
      const policy = POLICY[p.domain];
      if (!policy) return; // ground polygons: drawn by the terrain shader
      if (p.domain === 'vegetation-area' && (p.id.startsWith('ensembles/forest/') || (p.anchor?.type === 'area' && ringArea(p.anchor.ring) > MAX_ENSEMBLE_AREA_M2))) {
        this.stats.skipped++;
        return;
      }
      if (policy.instanced) {
        const opt = instancing(p);
        let set = sets.get(opt.key);
        if (!set) {
          set = new InstancedSet(p.id, opt.key, opt.seed, opt.inputs, policy);
          sets.set(opt.key, set);
          this.sets.push(set);
          this.root.add(set.root);
        }
        set.members.push(i);
        const pos = new THREE.Vector3(p.at[0], p.domain === 'trees' ? treeFoot(field, p.at[0], p.at[2], opt.height) : field.at(p.at[0], p.at[2]), p.at[2]);
        set.positions.push(pos);
        set.heights.push(opt.height);
        set.matrices.push(new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw), new THREE.Vector3(1, 1, 1)));
        this.byPlacement.set(i, set);
      } else {
        const item = new UniqueItem(i, p, policy);
        this.unique.push(item);
        this.root.add(item.group);
        this.byPlacement.set(i, item);
        if (policy.merge) {
          const ck = `${Math.floor(item.center.x / MERGE_CELL_M)},${Math.floor(item.center.z / MERGE_CELL_M)}`;
          let cell = this.cells.get(ck);
          if (!cell) {
            cell = { items: [], merged: null, count: 0 };
            this.cells.set(ck, cell);
          }
          cell.items.push(item);
          item.cell = cell;
        }
      }
    });
    for (const set of this.sets) if (set.policy === POLICY.trees) set.tints = treeTints(placements, set.members);
    this.stats.unique = this.unique.length;
    this.stats.sets = this.sets.length;
    this.stats.instanced = this.sets.reduce((s, x) => s + x.members.length, 0);
    freeze(this.root);
  }

  private lodFor(policy: Policy, distance: number): Lod | -1 {
    const d = distance / this.lodScale;
    if (d > policy.hide) return -1;
    return d < policy.lod[0] ? 0 : d < policy.lod[1] ? 1 : d < policy.lod[2] ? 2 : 3;
  }

  private buildUnique(item: UniqueItem, lod: Lod): Built | null {
    const p = item.p;
    const key = `${item.key}|${lod}`;
    const cached = this.cache.get(key);
    if (cached) return { ...cached, object: cached.object.clone() };
    const opts = { seed: p.seed, lod, anchor: p.anchor, inputs: p.inputs };
    const built = this.builder.build(p.id, opts);
    const object = built.object;
    // Lifts carry their own terrain profile (generators/transit/lift.ts): not draped.
    if (p.anchor?.type === 'line' && p.heights && p.domain !== 'lifts') {
      const lh = new LineHeights(p.anchor.points, p.heights);
      if (p.domain === 'roads') {
        // Never under the ground: where the terrain mesh rises above the road's own height (a
        // narrow carving between two terrain nodes), the whole cross-section is lifted onto it.
        // The terrain is taken as its highest point within a metre around each vertex, so it does
        // not poke through the surface between two road vertices either (dark patches on tracks).
        const [ax, ay, az] = p.at;
        const top = (x: number, z: number) => {
          let y = this.field.at(x, z);
          for (const [dx, dz] of AROUND) y = Math.max(y, this.field.at(x + dx, z + dz));
          return y;
        };
        drape(object, (x, z) => Math.max(lh.at(x, z), top(ax + x, az + z) - ay + GROUND_CLEAR_M));
      } else drape(object, (x, z) => lh.at(x, z));
    } else if (p.anchor?.type === 'area' && p.domain === 'water' && p.flow?.length) {
      const field = new FlowField(p.flow);
      drape(object, (x, z) => field.at(x, z));
      alongFlow(object, field);
    } else if (p.anchor?.type === 'area' && p.domain === 'junctions') {
      // Junction patches carry their own heights (world/junctions.ts); lifted only where the
      // ground would come through them.
      const grid = (p.inputs.junction as { grid?: PatchGrid } | undefined)?.grid;
      if (grid) {
        const [ax, ay, az] = p.at;
        drape(object, (x, z) => Math.max(0, this.field.at(ax + x, az + z) - ay + GROUND_CLEAR_M - gridHeight(grid, x, z)));
      }
    } else if (p.anchor?.type === 'area' && p.domain !== 'water') {
      const [ax, ay, az] = p.at;
      drape(object, (x, z) => this.field.at(ax + x, az + z) - ay);
    }
    if (p.domain === 'waterways' || (p.domain === 'water' && p.flow?.length)) {
      // Sloping rivers have no single mirror level: no planar reflection, the sky colour instead.
      object.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.onBeforeRender = () => {};
      });
    }
    const drapeGround = this.groundDrape && GROUND_DRAPED.has(p.domain) ? this.groundDrape : null;
    object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.receiveShadow = true;
      // A part may opt out (a building's inside lining lies on the shell, which casts the shadow).
      m.castShadow = item.policy.shadow && lod <= 2 && m.userData.castShadow !== false;
      if (drapeGround && !(m as THREE.InstancedMesh).isInstancedMesh) {
        const swap = (mat: THREE.Material) => (GROUND_SHEET.test(String(mat.userData?.oswBase ?? '')) ? drapeGround : mat);
        m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material);
      }
    });
    const result: Built = { object, update: built.update ?? built.environment?.update, triangles: triangles(object) };
    this.cache.set(key, result);
    return result;
  }

  private template(set: InstancedSet, lod: Lod, tkey: string, height: number): TemplatePart[] | null {
    const key = `${lod}|${tkey}`;
    if (set.templates.has(key)) return set.templates.get(key)!;
    let parts: TemplatePart[] | null = null;
    try {
      const inputs = height > 0 ? { ...set.inputs, heightM: height } : set.inputs;
      // Points (props, POI ensembles) stand on a point: without an anchor some fill a default area.
      const anchor = set.policy === POLICY.points ? { type: 'point' as const, at: [0, 0] as Vec2 } : undefined;
      const built = this.builder.build(set.id, { seed: set.seed, lod, inputs, anchor });
      if (built.size?.height) set.templateHeights.set(key, built.size.height);
      const object = built.object;
      object.updateMatrixWorld(true);
      const map = new Map<string, TemplatePart>();
      object.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry) return;
        const mats: THREE.Matrix4[] = [];
        if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
          const im = mesh as THREE.InstancedMesh;
          for (let k = 0; k < im.count; k++) {
            const m = new THREE.Matrix4();
            im.getMatrixAt(k, m);
            mats.push(mesh.matrixWorld.clone().multiply(m));
          }
        } else mats.push(mesh.matrixWorld.clone());
        const mk = Array.isArray(mesh.material) ? mesh.material.map((m) => m.uuid).join(',') : mesh.material.uuid;
        const key = `${mesh.geometry.uuid}|${mk}`;
        const part = map.get(key);
        if (part) part.local.push(...mats);
        else map.set(key, { geometry: mesh.geometry, material: mesh.material, local: mats, castShadow: mesh.castShadow });
      });
      parts = [...map.values()];
    } catch (e) {
      set.failed = (e as Error).message;
      this.failures.push({ id: set.id, fid: this.placements[set.members[0]!]!.fid, error: set.failed });
      this.stats.failed++;
    }
    set.templates.set(key, parts);
    return parts;
  }

  /** Re-sorts instanced members into levels of detail (and templates) around the camera. */
  private assign(camera: THREE.Vector3, budget: { until: number }): void {
    const m = new THREE.Matrix4();
    const s = new THREE.Matrix4();
    for (const set of this.sets) {
      const groups = new Map<string, { lod: Lod; tkey: string; height: number; list: number[] }>();
      for (let k = 0; k < set.members.length; k++) {
        const l = this.lodFor(set.policy, set.positions[k]!.distanceTo(camera));
        if (l < 0) continue;
        const lod = l as Lod;
        const key = `${lod}|-`;
        let g = groups.get(key);
        if (!g) {
          g = { lod, tkey: '-', height: 0, list: [] };
          groups.set(key, g);
        }
        g.list.push(k);
      }
      for (const [key, meshes] of set.meshes) if (!groups.has(key)) for (const im of meshes) im.count = 0;
      for (const [key, g] of groups) {
        const { lod, list } = g;
        let meshes = set.meshes.get(key);
        if (!set.templates.has(key) && performance.now() > budget.until) {
          // Out of time: these members wait for the next pass.
          this.instancePending++;
          if (meshes) for (const im of meshes) im.count = 0;
          continue;
        }
        const parts = this.template(set, lod, g.tkey, g.height);
        if (!parts) continue;
        if (!meshes) {
          meshes = parts.map((part) => {
            const im = new THREE.InstancedMesh(part.geometry, part.material, set.members.length * part.local.length);
            im.castShadow = set.policy.shadow && lod <= 2 && part.castShadow !== false;
            im.receiveShadow = true;
            im.frustumCulled = false;
            im.userData.set = set;
            im.userData.sub = part.local.length;
            im.userData.members = new Int32Array(set.members.length * part.local.length);
            if (set.tints) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(set.members.length * part.local.length * 3), 3);
            im.count = 0;
            set.root.add(im);
            freeze(im);
            return im;
          });
          set.meshes.set(key, meshes);
        }
        meshes.forEach((im, j) => {
          const part = parts[j]!;
          const members = im.userData.members as Int32Array;
          const built = set.templateHeights.get(key) ?? 0;
          let n = 0;
          for (let i = 0; i < list.length; i++) {
            const k = list[i]!;
            const sc = set.scaleOf(k, built);
            const base = set.matrices[k]!;
            s.makeScale(sc, sc, sc);
            for (const local of part.local) {
              m.multiplyMatrices(base, s).multiply(local);
              im.setMatrixAt(n, m);
              if (set.tints) im.setColorAt(n, set.tints[k]!);
              members[n] = set.members[k]!;
              n++;
            }
          }
          im.count = n;
          im.instanceMatrix.needsUpdate = true;
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
        });
      }
    }
  }

  /** Per frame: LOD choice, builds within `budgetMs`, animation. Returns builds still waiting. */
  update(camera: THREE.Vector3, seconds: number, budgetMs: number): number {
    const t0 = performance.now();
    const budget = { until: t0 + budgetMs };
    // Unique items.
    const waiting: UniqueItem[] = [];
    for (const item of this.unique) {
      const d = Math.max(0, item.center.distanceTo(camera) - item.radius);
      let want = this.lodFor(item.policy, d);
      // Hysteresis: keep a finer level a little longer.
      if (item.shown >= 0 && want > item.shown && want !== -1 && this.lodFor(item.policy, d * 0.85) === item.shown) want = item.shown;
      item.want = want;
      if (want >= 0 && !item.built.has(want as Lod)) waiting.push(item);
      else this.show(item, want);
      if (item.shown === 0) this.nearSwitch(item, d);
    }
    waiting.sort((a, b) => a.center.distanceToSquared(camera) - b.center.distanceToSquared(camera));
    let pending = 0;
    for (const item of waiting) {
      // Something on screen first: coarse levels of far items before fine levels of near ones.
      if (performance.now() > budget.until) {
        pending++;
        continue;
      }
      const lod = item.want as Lod;
      const t = performance.now();
      try {
        item.built.set(lod, this.buildUnique(item, lod));
        this.stats.built++;
      } catch (e) {
        item.built.set(lod, null);
        item.failed = (e as Error).message;
        this.failures.push({ id: item.p.id, fid: item.p.fid, error: item.failed });
        this.stats.failed++;
      }
      this.stats.buildMs += performance.now() - t;
      this.show(item, lod);
    }
    this.mergeCells(budget);
    // Instanced sets: when the camera moved or new templates are due.
    const moved = camera.distanceTo(this.lastAssign);
    if (moved > 6 || (this.instancePending > 0 && seconds - this.lastAssignTime > 0.2)) {
      this.instancePending = 0;
      this.assign(camera, budget);
      this.lastAssign.copy(camera);
      this.lastAssignTime = seconds;
    }
    for (const u of this.updates) u(seconds);
    this.stats.pending = pending + this.instancePending;
    return this.stats.pending;
  }

  /**
   * Far items of a 200 m cell are merged into one mesh per material (a few draw calls instead of
   * hundreds): every item at LOD 2 or 3 that is settled there (not waiting for another level).
   * Finer items of the same cell stay on their own beside the merged mesh. When the set of merged
   * items or one of their levels changes, the cell is split and merged again (within the frame's
   * build budget). Merged items stay in the scene, invisible, so that picking still finds them.
   */
  private mergeCells(budget: { until: number }): void {
    for (const cell of this.cells.values()) {
      let sig = 0, count = 0;
      for (const it of cell.items) {
        if (!mergeable(it)) continue;
        count++;
        sig = (sig + Math.imul(it.index + 1, 2654435761) * (it.shown + 1)) >>> 0;
      }
      if (cell.merged && sig !== cell.count) this.unmerge(cell);
      if (!cell.merged && count > 1 && performance.now() < budget.until) this.merge(cell, sig);
    }
  }

  private merge(cell: MergeCell, sig: number): void {
    const byMaterial = new Map<string, { material: THREE.Material; cast: boolean; geos: THREE.BufferGeometry[] }>();
    const taken: UniqueItem[] = [];
    const m = new THREE.Matrix4();
    this.root.updateMatrixWorld();
    const rootInv = this.root.matrixWorld.clone().invert();
    for (const it of cell.items) {
      if (!mergeable(it)) continue;
      const built = it.built.get(it.shown as Lod);
      if (!built || built.update) continue; // animated objects keep their own meshes
      it.group.updateMatrixWorld(true);
      const geos: Array<[THREE.Material, boolean, THREE.BufferGeometry]> = [];
      let ok = true;
      built.object.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry || !mesh.visible) return;
        if ((mesh as THREE.InstancedMesh).isInstancedMesh || Array.isArray(mesh.material) || mesh.geometry.groups.length > 1) {
          ok = false;
          return;
        }
        m.multiplyMatrices(rootInv, mesh.matrixWorld);
        const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        g.applyMatrix4(m);
        for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
        geos.push([this.tintFree(mesh.material as THREE.Material, g), mesh.castShadow, g]);
      });
      if (!ok) {
        for (const [, , g] of geos) g.dispose();
        continue;
      }
      for (const [mat, cast, g] of geos) {
        const attrs = Object.entries(g.attributes).map(([n, a]) => `${n}:${a.itemSize}:${(a as THREE.BufferAttribute).array.constructor.name}:${a.normalized}`).sort().join(',');
        const key = `${mat.uuid}|${cast}|${attrs}`;
        const e = byMaterial.get(key);
        if (e) e.geos.push(g);
        else byMaterial.set(key, { material: mat, cast, geos: [g] });
      }
      taken.push(it);
    }
    const group = new THREE.Group();
    group.name = 'merged-cell';
    for (const { material, cast, geos } of byMaterial.values()) {
      const merged = geos.length === 1 ? geos[0]! : mergeGeometries(geos, false);
      if (geos.length > 1) for (const g of geos) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, material);
      mesh.receiveShadow = true;
      mesh.castShadow = cast;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
    for (const it of taken) it.group.visible = false;
    this.root.add(group);
    freeze(group);
    this.stats.merges++;
    cell.merged = group;
    cell.count = sig;
    // Items that could not be merged stay visible on their own.
    cell.items.forEach((it) => {
      if (!taken.includes(it)) it.group.visible = true;
    });
  }

  /**
   * Kit materials that differ only in their tint (core/materials.ts sets `userData.oswBase`) share
   * one white material with vertex colours: the tint is written into the geometry's colours.
   */
  private tintFree(material: THREE.Material, g: THREE.BufferGeometry): THREE.Material {
    const mat = material as THREE.MeshStandardMaterial;
    const base = mat.userData?.oswBase as string | undefined;
    if (!base || !mat.isMeshStandardMaterial || mat.vertexColors || mat.map) return material;
    const old = g.getAttribute('color') as THREE.BufferAttribute | undefined;
    if (old && old.itemSize !== 3) return material;
    let shared = this.shared.get(base);
    if (!shared) {
      shared = new THREE.MeshStandardMaterial().copy(mat);
      shared.color.set(0xffffff);
      shared.vertexColors = true;
      shared.defines = { ...(mat.defines ?? {}) };
      shared.onBeforeCompile = mat.onBeforeCompile;
      shared.customProgramCacheKey = mat.customProgramCacheKey;
      this.shared.set(base, shared);
    }
    const n = g.getAttribute('position').count;
    const colours = new Float32Array(n * 3);
    const { r, g: gr, b } = mat.color;
    for (let i = 0; i < n; i++) {
      colours[i * 3] = r * (old ? old.getX(i) : 1);
      colours[i * 3 + 1] = gr * (old ? old.getY(i) : 1);
      colours[i * 3 + 2] = b * (old ? old.getZ(i) : 1);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    return shared;
  }

  private unmerge(cell: MergeCell): void {
    if (!cell.merged) return;
    cell.merged.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.root.remove(cell.merged);
    cell.merged = null;
    cell.count = 0;
    for (const it of cell.items) it.group.visible = true;
  }

  /**
   * Inside LOD 0: a building's near parts (`osw-near`: 3D shutters and flower boxes) up to their
   * `nearM`, their flat stand-ins (`osw-mid`) beyond it (generators/buildings/literal.ts, step 3).
   */
  private nearSwitch(item: UniqueItem, d: number): void {
    const o = item.built.get(0)?.object;
    if (!o) return;
    if (item.nearOf !== o) {
      item.nearOf = o;
      item.nearParts = [o.getObjectByName('osw-near') ?? null, o.getObjectByName('osw-mid') ?? null];
    }
    const [near, mid] = item.nearParts;
    if (!near && !mid) return;
    const close = d / this.lodScale < Number((near ?? mid)!.userData.nearM ?? 30);
    if (near) near.visible = close;
    if (mid) mid.visible = !close;
  }

  private show(item: UniqueItem, lod: Lod | -1): void {
    if (item.shown === lod) return;
    // Not built yet, or failed: keep what is shown.
    if (lod >= 0 && !item.built.get(lod as Lod)) return;
    const old = item.shown >= 0 ? item.built.get(item.shown as Lod) : null;
    if (old) {
      item.group.remove(old.object);
      if (old.update) this.updates.delete(old.update);
    }
    const next = lod >= 0 ? item.built.get(lod as Lod) : null;
    if (next) {
      item.group.add(next.object);
      // Static objects keep their matrices; animated ones (an update) are left to three.
      if (next.update) this.updates.add(next.update);
      else freeze(next.object);
    }
    item.shown = lod;
  }

  /** The placement behind a raycast hit. */
  placementOf(hit: THREE.Intersection): number | null {
    const obj = hit.object as THREE.InstancedMesh;
    if (obj.isInstancedMesh && obj.userData.members && hit.instanceId !== undefined) {
      return (obj.userData.members as Int32Array)[hit.instanceId] ?? null;
    }
    let o: THREE.Object3D | null = hit.object;
    while (o) {
      if (typeof o.userData.placement === 'number') return o.userData.placement;
      o = o.parent;
    }
    return null;
  }

  info(index: number): ItemInfo | null {
    const p = this.placements[index];
    if (!p) return null;
    const holder = this.byPlacement.get(index);
    return { index, placement: p, lod: holder instanceof UniqueItem ? holder.shown : -1 };
  }

  /** World-space box of a placement's shown object (for the selection outline). */
  boxOf(index: number): THREE.Box3 | null {
    const holder = this.byPlacement.get(index);
    if (holder instanceof UniqueItem) {
      const b = new THREE.Box3().setFromObject(holder.group);
      return b.isEmpty() ? null : b;
    }
    if (holder instanceof InstancedSet) {
      const k = holder.members.indexOf(index);
      let parts: TemplatePart[] | null = null, scale = 1;
      for (const [key, ps] of holder.templates) {
        if (!ps) continue;
        parts = ps;
        scale = holder.scaleOf(k, holder.templateHeights.get(key) ?? 0);
        break;
      }
      const box = new THREE.Box3();
      if (parts) for (const part of parts) {
        part.geometry.computeBoundingBox();
        for (const l of part.local) box.union(part.geometry.boundingBox!.clone().applyMatrix4(l));
      }
      if (box.isEmpty()) box.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
      const sc = scale;
      return box.applyMatrix4(new THREE.Matrix4().makeScale(sc, sc, sc)).applyMatrix4(holder.matrices[k]!);
    }
    return null;
  }

  /** Objects for picking (shown unique objects and instanced meshes). */
  pickables(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const item of this.unique) if (item.shown >= 0 && item.group.children.length) out.push(item.group);
    for (const set of this.sets) for (const list of set.meshes.values()) for (const im of list) if (im.count) out.push(im);
    return out;
  }

  dispose(): void {
    const geos = new Set<THREE.BufferGeometry>();
    const collect = (o: THREE.Object3D) => o.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) geos.add(mesh.geometry);
    });
    for (const b of this.cache.values()) collect(b.object);
    for (const cell of this.cells.values()) this.unmerge(cell);
    for (const m of this.shared.values()) m.dispose();
    for (const set of this.sets) for (const parts of set.templates.values()) for (const p of parts ?? []) geos.add(p.geometry);
    for (const g of geos) g.dispose();
    for (const set of this.sets) for (const list of set.meshes.values()) for (const im of list) im.dispose();
    this.cache.clear();
    this.root.clear();
  }
}
