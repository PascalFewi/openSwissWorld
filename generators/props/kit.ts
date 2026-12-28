/**
 * The props kit: shared helpers for every props generator (furniture, lamps, fountains, fixtures,
 * small structures, shopfronts, farm items).
 *
 * A props builder adds *pieces* (a box, a cylinder, a flat shape) with a role that says at which
 * levels of detail it is drawn:
 *
 *   main    always (LOD 0–2), and part of the LOD 3 box
 *   detail  LOD 0–1 (slats, arms, small boxes)
 *   fine    LOD 0 only (screws of the design: ropes, pictograms, laundry, single logs)
 *   coarse  LOD 1–2 only: a cheap stand-in for a group of fine pieces (a woodpile block)
 *
 * Round things get fewer segments with distance (`segments`). LOD 3 replaces everything by one
 * box around the main pieces, so a prop far away costs 12 triangles. Children (other catalogue
 * entries, built through `ctx.build`) are drawn up to LOD 1.
 *
 * Variants: an entry may list `variants:` (each a set of overrides with a `name` and an optional
 * `weight`); the seed picks one, so the same object always gets the same variant.
 *
 * Parameters are read with `num` (a number or a [min, max] range picked by seed), `bool`, `str`
 * and colours from `colours:` (hex, a list of hex, or a palette ID picked by seed).
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Built, Lod } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { rng, seedFor, type Rng } from '../../core/random.ts';

export type Role = 'main' | 'detail' | 'fine' | 'coarse';

/** Where a piece goes, in the current frame: position, rotation (radians), scale, role. */
export interface Place {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  role?: Role;
  /** False: left out of the LOD 3 box (flags, thin wires that would make the box too big). */
  far?: boolean;
}

interface Piece {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrix: THREE.Matrix4;
  role: Role;
  far: boolean;
}

export type Params = Record<string, unknown>;

function isObject(v: unknown): v is Params {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function deepMerge(base: Params, over: Params): Params {
  const out: Params = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = isObject(out[k]) && isObject(v) ? deepMerge(out[k] as Params, v) : v;
  return out;
}

/** The entry's parameters with the seeded variant applied. */
export function pickVariant(entry: Entry, seed: number): Params {
  const variants = entry.variants as Params[] | undefined;
  const base: Params = { ...entry };
  delete base.variants;
  if (!Array.isArray(variants) || variants.length === 0) return base;
  const total = variants.reduce((sum, v) => sum + (Number(v.weight) || 1), 0);
  let t = rng(seedFor(seed, 'variant')).next() * total;
  for (const v of variants) {
    t -= Number(v.weight) || 1;
    if (t < 0) return deepMerge(base, v);
  }
  return deepMerge(base, variants[variants.length - 1]!);
}

export function placeMatrix(place: Place = {}): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(place.rx ?? 0, place.ry ?? 0, place.rz ?? 0, 'YXZ'));
  return new THREE.Matrix4().compose(
    new THREE.Vector3(place.x ?? 0, place.y ?? 0, place.z ?? 0),
    q,
    new THREE.Vector3(place.sx ?? 1, place.sy ?? 1, place.sz ?? 1),
  );
}

function triangleCount(g: THREE.BufferGeometry): number {
  return (g.index ? g.index.count : g.getAttribute('position').count) / 3;
}

export const DEG = Math.PI / 180;

export class Kit {
  readonly lod: Lod;
  readonly p: Params;
  /** Randomness for small variations inside this object (not for choosing variants). */
  readonly r: Rng;
  private pieces: Piece[] = [];
  private children: THREE.Object3D[] = [];
  private frame = new THREE.Matrix4();
  private readonly entry: Entry;
  private readonly ctx: BuildContext;

  constructor(entry: Entry, ctx: BuildContext) {
    this.entry = entry;
    this.ctx = ctx;
    this.lod = ctx.lod;
    this.p = pickVariant(entry, ctx.seed);
    this.r = rng(seedFor(ctx.seed, `${entry.id}#shape`));
  }

  get seed(): number {
    return this.ctx.seed;
  }

  // ── Parameters ──────────────────────────────────────────────────────────

  /** A number, or a value picked from a [min, max] range by seed. */
  num(key: string, fallback: number): number {
    const v = this.p[key];
    if (typeof v === 'number') return v;
    if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'number' && typeof v[1] === 'number') {
      return rng(seedFor(this.ctx.seed, `num:${key}`)).range(v[0], v[1]);
    }
    return fallback;
  }

  int(key: string, fallback: number): number {
    return Math.round(this.num(key, fallback));
  }

  bool(key: string, fallback: boolean): boolean {
    const v = this.p[key];
    return typeof v === 'boolean' ? v : fallback;
  }

  str(key: string, fallback: string): string {
    const v = this.p[key];
    return typeof v === 'string' ? v : fallback;
  }

  /** A colour value from `colours:` (hex, list or palette ID), resolved by seed. */
  colourOf(role: string, fallback: string): THREE.Color {
    const colours = (this.p.colours as Record<string, string | string[]> | undefined) ?? {};
    return this.ctx.materials.colour(colours[role] ?? fallback, seedFor(this.ctx.seed, `colour:${role}`), fallback.startsWith('#') ? fallback : undefined);
  }

  // ── Materials (all shared through the kit; never mutated) ─────────────────

  /** Paint, plastic, enamel: a plain colour. */
  paint(role: string, fallback: string, options: { roughness?: number; double?: boolean; opacity?: number } = {}): THREE.Material {
    return this.ctx.materials.plain(this.colourOf(role, fallback), {
      roughness: options.roughness ?? 0.62,
      side: options.double ? THREE.DoubleSide : THREE.FrontSide,
      opacity: options.opacity,
    });
  }

  /** Painted or galvanised metal. */
  metal(role: string, fallback: string): THREE.Material {
    return this.ctx.materials.plain(this.colourOf(role, fallback), { roughness: 0.45, metalness: 0.35 });
  }

  /** Library material with a tint from `colours[role]`. */
  surface(materialId: string, role: string, fallback: string, side?: THREE.Side): THREE.Material {
    return this.ctx.materials.surface(materialId, { tint: this.colourOf(role, fallback), seed: seedFor(this.ctx.seed, role), side });
  }

  timber(role = 'timber', fallback = 'palettes/architecture/timber'): THREE.Material {
    return this.surface('materials/timber/planks', role, fallback);
  }

  stone(role = 'stone', fallback = 'palettes/architecture/stone'): THREE.Material {
    return this.surface('materials/stone/masonry', role, fallback);
  }

  plaster(role = 'plaster', fallback = 'palettes/architecture/lime'): THREE.Material {
    return this.surface('materials/wall/plaster', role, fallback);
  }

  sheet(role = 'roof', fallback = 'palettes/architecture/metal'): THREE.Material {
    return this.surface('materials/metal/standing-seam', role, fallback);
  }

  /** Still water in troughs and basins. */
  water(): THREE.Material {
    return this.ctx.materials.plain('#5f8f98', { roughness: 0.08, metalness: 0.1 });
  }

  // ── Levels of detail ─────────────────────────────────────────────────────

  wants(role: Role): boolean {
    if (this.lod === 0) return role !== 'coarse';
    if (this.lod === 1) return role !== 'fine';
    return role === 'main' || role === 'coarse';
  }

  /** Segments for round shapes: full near, half in the middle, the minimum far. */
  segments(n: number, minimum = 4): number {
    if (this.lod === 0) return Math.max(minimum, n);
    if (this.lod === 1) return Math.max(minimum, Math.ceil(n / 2));
    return minimum;
  }

  // ── Frames: build a group of pieces in a moved and rotated frame ─────────

  within(place: Place, build: () => void): void {
    const saved = this.frame.clone();
    this.frame = this.frame.clone().multiply(placeMatrix(place));
    try {
      build();
    } finally {
      this.frame = saved;
    }
  }

  // ── Pieces ───────────────────────────────────────────────────────────────

  add(geometry: THREE.BufferGeometry, material: THREE.Material, place: Place = {}): this {
    const role = place.role ?? 'main';
    if (!this.wants(role)) {
      geometry.dispose();
      return this;
    }
    this.pieces.push({ geometry, material, matrix: this.frame.clone().multiply(placeMatrix(place)), role, far: place.far ?? true });
    return this;
  }

  /** A box centred on the place. */
  box(material: THREE.Material, w: number, h: number, d: number, place: Place = {}): this {
    if (!this.wants(place.role ?? 'main')) return this;
    return this.add(new THREE.BoxGeometry(w, h, d), material, place);
  }

  /** A box standing on the place's y (its base at y). */
  block(material: THREE.Material, w: number, h: number, d: number, place: Place = {}): this {
    return this.box(material, w, h, d, { ...place, y: (place.y ?? 0) + h / 2 });
  }

  /** A cylinder centred on the place, axis along local Y. */
  cylinder(material: THREE.Material, rTop: number, rBottom: number, h: number, segments: number, place: Place = {}, open = false): this {
    if (!this.wants(place.role ?? 'main')) return this;
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, this.segments(segments, 3), 1, open), material, place);
  }

  /** An upright round post standing on y. */
  post(material: THREE.Material, r: number, h: number, place: Place = {}, segments = 8): this {
    return this.cylinder(material, r, r, h, segments, { ...place, y: (place.y ?? 0) + h / 2 });
  }

  /** A square post standing on y (cheaper than a round one). */
  squarePost(material: THREE.Material, s: number, h: number, place: Place = {}): this {
    return this.block(material, s, h, s, place);
  }

  /** A beam between two points (a box of the given section), e.g. a sloping leg or brace. */
  beam(material: THREE.Material, a: [number, number, number], b: [number, number, number], w: number, d = w, role: Role = 'main'): this {
    if (!this.wants(role)) return this;
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
    const length = from.distanceTo(to);
    if (length < 1e-4) return this;
    const g = new THREE.BoxGeometry(w, length, d);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    const m = new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    this.pieces.push({ geometry: g, material, matrix: this.frame.clone().multiply(m), role, far: true });
    return this;
  }

  /** A round rod between two points (ropes, pipes, rails). */
  rod(material: THREE.Material, a: [number, number, number], b: [number, number, number], r: number, role: Role = 'main', segments = 6): this {
    if (!this.wants(role)) return this;
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
    const length = from.distanceTo(to);
    if (length < 1e-4) return this;
    const g = new THREE.CylinderGeometry(r, r, length, this.segments(segments, 3), 1, true);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    const m = new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    this.pieces.push({ geometry: g, material, matrix: this.frame.clone().multiply(m), role, far: true });
    return this;
  }

  /** A low-poly ball (or ellipsoid with sx/sy/sz). */
  sphere(material: THREE.Material, r: number, place: Place = {}, segments = 8): this {
    if (!this.wants(place.role ?? 'main')) return this;
    const n = this.segments(segments, 4);
    return this.add(new THREE.SphereGeometry(r, n, Math.max(2, Math.round(n * 0.6))), material, place);
  }

  /** A rough stone or lump: an icosahedron, more facets only near. */
  lump(material: THREE.Material, r: number, place: Place = {}): this {
    if (!this.wants(place.role ?? 'main')) return this;
    return this.add(new THREE.IcosahedronGeometry(r, this.lod === 0 ? 1 : 0), material, place);
  }

  /** A ring around local Y (frames, hoops, tyres). */
  torus(material: THREE.Material, r: number, tube: number, place: Place = {}, segments = 16, arc = Math.PI * 2): this {
    if (!this.wants(place.role ?? 'main')) return this;
    return this.add(new THREE.TorusGeometry(r, tube, this.lod === 0 ? 4 : 3, this.segments(segments, 6), arc).rotateX(Math.PI / 2), material, place);
  }

  /** A flat rectangle in the local XY plane, facing +Z. */
  plane(material: THREE.Material, w: number, h: number, place: Place = {}): this {
    if (!this.wants(place.role ?? 'main')) return this;
    return this.add(new THREE.PlaneGeometry(w, h), material, place);
  }

  /** A flat polygon in the local XY plane, facing +Z. */
  shape(material: THREE.Material, points: Array<[number, number]>, place: Place = {}): this {
    if (!this.wants(place.role ?? 'main')) return this;
    const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    return this.add(new THREE.ShapeGeometry(s), material, place);
  }

  /** A prism: a polygon in the local XY plane extruded along Z by depth (centred). */
  prism(material: THREE.Material, points: Array<[number, number]>, depth: number, place: Place = {}): this {
    if (!this.wants(place.role ?? 'main')) return this;
    const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, steps: 1 });
    g.translate(0, 0, -depth / 2);
    return this.add(g, material, place);
  }

  /** A gable roof of two sloping boards over a footprint w × d, ridge along X, eaves at y. */
  gableRoof(material: THREE.Material, w: number, d: number, rise: number, place: Place = {}, thickness = 0.04): this {
    const half = d / 2;
    const slope = Math.hypot(half, rise);
    const angle = Math.atan2(rise, half);
    this.within(place, () => {
      for (const s of [-1, 1]) {
        this.box(material, w, thickness, slope, { y: rise / 2, z: (s * half) / 2, rx: s * angle, role: place.role });
      }
    });
    return this;
  }

  /** Another catalogue entry, built with a derived seed and placed in the current frame. */
  child(id: string, place: Place = {}, salt = id): this {
    const role = place.role ?? 'detail';
    if (!this.wants(role) || this.lod > 1) return this;
    if (!this.ctx.catalogue.has(id)) return this;
    const built = this.ctx.build(id, { seed: seedFor(this.ctx.seed, `child:${salt}`) });
    const m = this.frame.clone().multiply(placeMatrix(place));
    built.object.applyMatrix4(m);
    this.children.push(built.object);
    return this;
  }

  // ── Result ───────────────────────────────────────────────────────────────

  finish(): Built {
    let pieces = this.pieces;
    if (this.lod === 3) pieces = this.farBox(pieces);
    const batch = new MeshBatch();
    for (const p of pieces) batch.add(p.geometry, p.material, p.matrix);
    for (const p of new Set([...this.pieces, ...pieces])) p.geometry.dispose();
    const group = batch.empty ? new THREE.Group() : batch.build(this.entry.id);
    for (const c of this.children) group.add(c);
    group.name = this.entry.id;
    const box = new THREE.Box3().setFromObject(group);
    const size = box.isEmpty()
      ? { width: 1, depth: 1, height: 1 }
      : { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y - box.min.y };
    return { object: group, size };
  }

  /** One box around the main pieces, in the colour of the biggest one. */
  private farBox(pieces: Piece[]): Piece[] {
    const counted = pieces.filter((p) => p.far);
    const total = pieces.reduce((n, p) => n + triangleCount(p.geometry), 0);
    if (counted.length === 0 || total <= 12) return pieces;
    const bounds = new THREE.Box3();
    let biggest: Piece = counted[0]!;
    let biggestVolume = -1;
    for (const p of counted) {
      p.geometry.computeBoundingBox();
      const b = p.geometry.boundingBox!.clone().applyMatrix4(p.matrix);
      bounds.union(b);
      const s = b.getSize(new THREE.Vector3());
      const v = Math.max(s.x, 0.02) * Math.max(s.y, 0.02) * Math.max(s.z, 0.02);
      if (v > biggestVolume) {
        biggestVolume = v;
        biggest = p;
      }
    }
    const size = bounds.getSize(new THREE.Vector3());
    const centre = bounds.getCenter(new THREE.Vector3());
    const geometry = new THREE.BoxGeometry(Math.max(size.x, 0.03), Math.max(size.y, 0.03), Math.max(size.z, 0.03));
    return [{ geometry, material: biggest.material, matrix: new THREE.Matrix4().setPosition(centre), role: 'main', far: true }];
  }
}
