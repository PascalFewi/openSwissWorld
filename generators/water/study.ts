/**
 * The showroom study around water types (only when `ctx.showroom`): GPT chapter 03 showed every
 * scene in the same setting (`build()` in main.js): water below a sloping gravel or sand bank, a
 * grass plot and trees along the far side. Here: optional water from a catalogue surface, a bank
 * rising from just under the waterline to +0.15 m (low, so a low camera still sees the water), a grass plot, a skirt down to the sky's floor
 * and a few seeded trees. The game never builds it (real terrain and water come from the map).
 */
import * as THREE from 'three';
import type { BuildContext, Built, Vec2 } from '../../core/generator.ts';
import { along, lineLength, MeshBatch, ribbon, ringArea } from '../../core/geometry.ts';
import { rng, seedFor } from '../../core/random.ts';

export interface StudyOptions {
  /** Water outline (still water), any winding. */
  ring?: Vec2[];
  /** Or a channel: centre line and width. */
  line?: Vec2[];
  widthM?: number;
  /** Water surface to build on the outline or line (leave out when the caller draws it). */
  water?: string;
  /** Inputs for the water surface (e.g. widthM). */
  inputs?: Record<string, unknown>;
  /** Bank material: GPT's gravel edge (default) or sand (beaches). */
  bank?: 'gravel' | 'sand' | 'grass';
  bankM?: number;
  landM?: number;
  /** Trees per 100 m of bank (0: none). */
  treesPer100m?: number;
  /** Sides of a channel or line that get a bank: 1 left, -1 right, 0 both. */
  side?: number;
  /** Water level of the study (a weir's lower reach), metres. */
  y?: number;
  /** GPT's pond: cattails in the shallows (with gaps) and floating leaves. */
  reeds?: boolean;
}

/** A rectangular water outline, counter-clockwise seen from above. */
export function rect(x0: number, z0: number, x1: number, z1: number): Vec2[] {
  return [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
}

const BANK_TOP = 0.15;
const FLOOR = -0.42;
const BANK_COLOURS = { gravel: '#b5a999', sand: '#dfc591', grass: '#899b50' };

export interface Study {
  object: THREE.Group;
  update?: (t: number) => void;
  dispose: () => void;
}

/** Bank, plot and skirt on one side of a line (offsets grow away from the water). */
function banks(batch: MeshBatch, points: Vec2[], start: number, sign: number, o: Required<Pick<StudyOptions, 'bankM' | 'landM'>>, bank: THREE.Material, grass: THREE.Material): void {
  const a = start, b = start + o.bankM, c = b + o.landM, d = c + 8;
  const slope = (from: number, to: number, y0: number, y1: number, m: THREE.Material) => {
    const g = ribbon(points, from * sign, to * sign, () => 0, 2);
    // ribbon() writes two rows per station (from, to): set their heights.
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) pos.setY(i, i % 2 === 0 ? y0 : y1);
    g.computeVertexNormals();
    batch.add(g, m);
  };
  slope(a - 0.6, b, -0.12, BANK_TOP, bank);
  slope(b, c, BANK_TOP, BANK_TOP, grass);
  slope(c, d, BANK_TOP, FLOOR, grass);
}

/**
 * GPT's pond (scene 04): cattails along the bank, 0–1.85 m into the water, with gaps where
 * sin(s · 0.45) > 0.54, and small floating leaves (#638940) on the water.
 */
function reedsAndLeaves(ctx: BuildContext, group: THREE.Group, edges: Array<{ points: Vec2[]; start: number; sign: number }>, disposers: Array<() => void>): void {
  const id = 'assets/vegetation/ground-plant/reeds';
  const r = rng(seedFor(ctx.seed, 'study-reeds'));
  const variants = ctx.catalogue.entries.has(id) ? [0, 1, 2].map((v) => ctx.build(id, { seed: seedFor(ctx.seed, `reeds${v}`), lod: ctx.lod })) : [];
  for (const v of variants) if (v.dispose) disposers.push(v.dispose);
  const leaves: THREE.Matrix4[] = [];
  for (const e of edges) {
    const len = lineLength(e.points);
    const n = Math.round(len * (ctx.lod === 0 ? 1.2 : 0.5));
    for (let i = 0; i < n; i++) {
      const s = r.next() * len;
      if (Math.sin(s * 0.45) > 0.54) continue;
      const { p, left } = along(e.points, s);
      const off = -(e.start + r.next() * 1.85) * e.sign;
      if (variants.length) {
        const copy = variants[r.int(variants.length)]!.object.clone();
        copy.position.set(p[0] + left[0] * off, 0, p[1] + left[1] * off);
        copy.rotation.y = r.next() * Math.PI * 2;
        copy.scale.setScalar(0.8 + r.next() * 0.6);
        group.add(copy);
      }
      if (i % 3 === 0) {
        const lo = -(e.start + 1 + r.next() * 5) * e.sign;
        leaves.push(new THREE.Matrix4().compose(new THREE.Vector3(p[0] + left[0] * lo, 0.05, p[1] + left[1] * lo), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.next() * 6), new THREE.Vector3(1, 1, 1)));
      }
    }
  }
  if (leaves.length) {
    const pads = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 7), ctx.materials.plain('#638940', { roughness: 0.6 }), leaves.length);
    leaves.forEach((m, i) => pads.setMatrixAt(i, m));
    pads.computeBoundingSphere();
    pads.name = 'floating-leaves';
    group.add(pads);
  }
}

export function waterStudy(ctx: BuildContext, options: StudyOptions): Study {
  const group = new THREE.Group();
  group.name = 'showroom-study';
  const updates: Array<(t: number) => void> = [];
  const disposers: Array<() => void> = [];
  const keep = (b: Built) => {
    if (b.update) updates.push(b.update);
    if (b.dispose) disposers.push(b.dispose);
    group.add(b.object);
  };
  const o = { bankM: options.bankM ?? 3, landM: options.landM ?? 24 };
  const kind = options.bank ?? 'gravel';
  const bank = kind === 'grass'
    ? ctx.materials.surface('materials/ground/grass', { tint: BANK_COLOURS.grass, seed: ctx.seed, projection: 'top' })
    : ctx.materials.surface('materials/road/gravel', { tint: BANK_COLOURS[kind], seed: ctx.seed, projection: 'top', scale: 0.7 });
  const grass = ctx.materials.surface('materials/ground/grass', { tint: '#859b53', seed: ctx.seed, projection: 'top' });
  const batch = new MeshBatch();

  // The lines the banks follow, each with the side that faces away from the water.
  const edges: Array<{ points: Vec2[]; start: number; sign: number }> = [];
  if (options.ring) {
    const closed = [...options.ring, options.ring[0]!];
    // Left of a counter-clockwise ring is the inside: the land lies at negative offsets.
    edges.push({ points: closed, start: 0, sign: ringArea(options.ring) > 0 ? -1 : 1 });
    if (options.water) keep(ctx.build(options.water, { seed: ctx.seed, lod: ctx.lod, anchor: { type: 'area', ring: options.ring }, inputs: options.inputs }));
  } else if (options.line) {
    const half = (options.widthM ?? 10) / 2;
    const side = options.side ?? 0;
    for (const s of side === 0 ? [1, -1] : [side]) edges.push({ points: options.line, start: half, sign: s });
    if (options.water) keep(ctx.build(options.water, { seed: ctx.seed, lod: ctx.lod, anchor: { type: 'line', points: options.line }, inputs: { widthM: options.widthM, ...options.inputs } }));
  }
  for (const e of edges) banks(batch, e.points, e.start, e.sign, o, bank, grass);
  if (!batch.empty) {
    const land = batch.build('study-banks', false);
    land.traverse((m) => ((m as THREE.Mesh).receiveShadow = true));
    group.add(land);
  }

  // Trees on the plot (GPT: spruces and broadleaves behind the bank), seeded.
  const per100 = options.treesPer100m ?? 8;
  if (per100 > 0 && ctx.lod <= 1) {
    const r = rng(seedFor(ctx.seed, 'study-trees'));
    const kinds = ['assets/vegetation/tree/norway-spruce', 'assets/vegetation/tree/generic-broadleaf', 'assets/vegetation/tree/willow'];
    const variants = kinds.filter((id) => ctx.catalogue.entries.has(id)).map((id, i) => ctx.build(id, { seed: seedFor(ctx.seed, `tree${i}`), lod: Math.min(3, ctx.lod + 1) as 0 | 1 | 2 | 3 }));
    for (const v of variants) if (v.dispose) disposers.push(v.dispose);
    if (variants.length) {
      for (const e of edges) {
        const len = lineLength(e.points);
        const n = Math.round((per100 * len) / 100);
        for (let i = 0; i < n; i++) {
          const { p, left } = along(e.points, r.next() * len);
          const off = (e.start + o.bankM + 3 + r.next() * (o.landM - 5)) * e.sign;
          const x = p[0] + left[0] * off, z = p[1] + left[1] * off;
          // Keep the viewer's default camera side (front left, −x −z) open, as GPT's camera side was.
          if (-0.66 * x - 0.75 * z > 4) continue;
          const copy = variants[r.int(variants.length)]!.object.clone();
          copy.position.set(x, BANK_TOP, z);
          copy.rotation.y = r.next() * Math.PI * 2;
          copy.scale.setScalar(0.8 + r.next() * 0.5);
          group.add(copy);
        }
      }
    }
  }
  if (options.reeds && ctx.lod <= 1) reedsAndLeaves(ctx, group, edges, disposers);
  group.position.y = options.y ?? 0;
  return {
    object: group,
    update: updates.length ? (t) => { for (const u of updates) u(t); } : undefined,
    dispose: () => { for (const d of disposers) d(); },
  };
}

/** Adds a study to a built object, keeping its size (the camera frames the object, not the plot). */
export function withStudy(built: Built, ...studies: Study[]): Built {
  const group = new THREE.Group();
  group.name = built.object.name;
  // The viewer frames the bounding box of what it shows: leave the study out of it, so the
  // camera centres on the object, not on the plot (culling uses the bounding spheres).
  for (const s of studies) {
    s.object.traverse((o) => {
      const mesh = o as THREE.Mesh & { boundingBox?: THREE.Box3 | null };
      if (!mesh.isMesh) return;
      if ((mesh as unknown as THREE.InstancedMesh).isInstancedMesh) (mesh as unknown as THREE.InstancedMesh).computeBoundingSphere();
      // An empty object-level box (as instanced meshes have): Box3.setFromObject skips it.
      mesh.boundingBox = new THREE.Box3();
    });
  }
  group.add(built.object, ...studies.map((s) => s.object));
  const study = {
    update: studies.some((s) => s.update) ? (t: number) => { for (const s of studies) s.update?.(t); } : undefined,
    dispose: () => { for (const s of studies) s.dispose(); },
  };
  const update = built.update || study.update
    ? (t: number) => { built.update?.(t); study.update?.(t); }
    : undefined;
  if (update) group.userData.update = update;
  return {
    ...built,
    object: group,
    ownGround: true,
    update,
    dispose: () => { built.dispose?.(); study.dispose(); },
  };
}
