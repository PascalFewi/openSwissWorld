/**
 * Finds the generator for each entry kind and builds entries with a proper context.
 *
 * Generators are discovered, not listed by hand: every `generators/<domain>/index.ts` exports
 * `generators: Generator[]`. The viewer collects them with import.meta.glob, Node scripts with a
 * directory scan (see scripts/node-catalogue.ts). Adding a domain never edits a shared file.
 */
import type * as THREE from 'three';
import type { Catalogue, Entry } from './catalogue.ts';
import type { BuildContext, BuildOptions, Built, Generator, Lod } from './generator.ts';
import type { MaterialKit } from './materials.ts';
import { hashString } from './random.ts';

export interface GeneratorModule {
  generators: Generator[];
}

export interface Registry {
  generators: Map<string, Generator>;
  /** Kinds claimed by more than one generator. */
  conflicts: string[];
  for(kind: string): Generator | undefined;
}

export function createRegistry(modules: GeneratorModule[]): Registry {
  const generators = new Map<string, Generator>();
  const conflicts: string[] = [];
  for (const m of modules) {
    for (const g of m.generators ?? []) {
      for (const kind of Array.isArray(g.kind) ? g.kind : [g.kind]) {
        if (generators.has(kind)) conflicts.push(kind);
        generators.set(kind, g);
      }
    }
  }
  return { generators, conflicts, for: (kind) => generators.get(kind) };
}

export interface Builder {
  catalogue: Catalogue;
  materials: MaterialKit;
  registry: Registry;
  /** Builds an entry by ID. Default seed: a hash of the ID; default level of detail: 0. */
  build(id: string, options?: BuildOptions): Built;
}

/** Guards against an ensemble that contains itself. */
const MAX_DEPTH = 12;

export function createBuilder(catalogue: Catalogue, materials: MaterialKit, registry: Registry): Builder {
  const build = (id: string, options: BuildOptions = {}, depth = 0, inPreview?: boolean): Built => {
    if (depth > MAX_DEPTH) throw new Error(`Nesting deeper than ${MAX_DEPTH} while building ${id}`);
    const entry: Entry = catalogue.get(id);
    const generator = registry.for(entry.kind);
    if (!generator) throw new Error(`No generator for kind "${entry.kind}" (${id})`);
    const seed = options.seed ?? hashString(id);
    const lod: Lod = options.lod ?? 0;
    // A preview tree (the viewer's showroom, or a bare build without a placement) may use the
    // entries' sample inputs; a placed object (anchor from map data) never does, nor its children.
    const preview = inPreview ?? (options.showroom === true || !options.anchor);
    const ctx: BuildContext = {
      catalogue,
      materials,
      seed,
      lod,
      anchor: options.anchor,
      inputs: options.inputs ?? {},
      showroom: depth === 0 && options.showroom === true,
      preview,
      build: (child, childOptions = {}) =>
        build(child, { lod, inputs: options.inputs, ...childOptions, seed: childOptions.seed ?? seed, showroom: false }, depth + 1, preview),
    };
    const built = generator.build(entry, ctx);
    built.object.name ||= id;
    built.object.userData.id = id;
    return built;
  };
  return { catalogue, materials, registry, build: (id, options) => build(id, options) };
}

/** Triangles, draw calls (meshes), instances and a geometry hash, for tests and the viewer. */
export interface Stats {
  triangles: number;
  meshes: number;
  instances: number;
  vertices: number;
  materials: number;
  /** Hash of all positions, rounded to millimetres: equal for equal geometry. */
  hash: number;
  /** Any NaN or infinite position. */
  invalid: boolean;
  bounds: { min: [number, number, number]; max: [number, number, number] };
}

function boxCorners(g: THREE.BufferGeometry): Array<[number, number, number]> {
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox!;
  const out: Array<[number, number, number]> = [];
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) out.push([x, y, z]);
  return out;
}

export function measure(object: THREE.Object3D): Stats {
  let triangles = 0;
  let meshes = 0;
  let instances = 0;
  let vertices = 0;
  let hash = 0x811c9dc5;
  let invalid = false;
  const mats = new Set<unknown>();
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  object.updateMatrixWorld(true);
  object.traverse((o) => {
    const mesh = o as THREE.Mesh & { isInstancedMesh?: boolean; count?: number };
    if (!(mesh as { isMesh?: boolean }).isMesh || !mesh.geometry) return;
    const g = mesh.geometry;
    const pos = g.getAttribute('position');
    if (!pos) return;
    const copies = mesh.isInstancedMesh ? (mesh.count ?? 1) : 1;
    const tris = (g.index ? g.index.count : pos.count) / 3;
    triangles += tris * copies;
    instances += copies;
    meshes += 1;
    vertices += pos.count * copies;
    (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => mats.add(m));
    // One world matrix per copy: the mesh itself, or each instance of an instanced mesh.
    const worlds: THREE.Matrix4[] = [];
    if (mesh.isInstancedMesh) {
      const im = mesh as unknown as THREE.InstancedMesh;
      for (let k = 0; k < copies; k++) {
        const m = new (mesh.matrixWorld.constructor as typeof THREE.Matrix4)();
        im.getMatrixAt(k, m);
        worlds.push(m.premultiply(mesh.matrixWorld));
      }
    } else worlds.push(mesh.matrixWorld);
    const add = (v: number) => {
      hash ^= Math.round(v * 1000) | 0;
      hash = Math.imul(hash, 0x01000193) >>> 0;
    };
    for (let i = 0; i < pos.count; i++) {
      if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) invalid = true;
    }
    // Hash and bounds: every vertex of the first copy, the transform of every further copy.
    worlds.forEach((w, k) => {
      const e = w.elements;
      if (k > 0) {
        for (const v of [e[12]!, e[13]!, e[14]!, e[0]!, e[2]!, e[5]!]) add(v);
      }
      const n = k === 0 ? pos.count : 0;
      const corners = k === 0 ? [] : boxCorners(g);
      const point = (x: number, y: number, z: number) => {
        const wx = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
        const wy = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
        const wz = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
        if (!Number.isFinite(wx) || !Number.isFinite(wy) || !Number.isFinite(wz)) return null;
        if (wx < min[0]) min[0] = wx;
        if (wy < min[1]) min[1] = wy;
        if (wz < min[2]) min[2] = wz;
        if (wx > max[0]) max[0] = wx;
        if (wy > max[1]) max[1] = wy;
        if (wz > max[2]) max[2] = wz;
        return [wx, wy, wz];
      };
      for (let i = 0; i < n; i++) {
        const p = point(pos.getX(i), pos.getY(i), pos.getZ(i));
        if (p) for (const v of p) add(v);
      }
      for (const [x, y, z] of corners) point(x, y, z);
    });
  });
  return { triangles: Math.round(triangles), meshes, instances, vertices, materials: mats.size, hash: hash >>> 0, invalid, bounds: { min, max } };
}
