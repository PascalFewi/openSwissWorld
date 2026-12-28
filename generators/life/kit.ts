/**
 * Small helpers shared by the life generators: reading parameters from entries, colours, and
 * low-poly building blocks (rods between two points, lofted bodies with elliptic sections,
 * flat cards) that all go through a MeshBatch.
 */
import * as THREE from 'three';
import type { BuildContext } from '../../core/generator.ts';
import type { MeshBatch } from '../../core/geometry.ts';
import { rng, seedFor } from '../../core/random.ts';

// ---------------------------------------------------------------------------------------------
// Parameters

export type Params = Record<string, unknown>;

/** A number, or the fallback when the value is missing or not a number. */
export function num(value: unknown, fallback: number): number {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** A nested mapping, or an empty one. */
export function obj(value: unknown): Params {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Params) : {};
}

export function str(value: unknown, fallback: string): string {
  return typeof value === 'string' && value ? value : fallback;
}

export function list<T = unknown>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function bool(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** A value from a fixed number or a [min, max] pair, seeded. */
export function spanOf(value: unknown, fallback: number, seed: number): number {
  if (Array.isArray(value) && value.length === 2) return rng(seed).range(num(value[0], fallback), num(value[1], fallback));
  return num(value, fallback);
}

/** Picks a key from `{ key: weight }` by seed; the fallback when all weights are zero. */
export function weighted(weights: Params, seed: number, fallback: string): string {
  const items = Object.entries(weights).map(([k, w]) => [k, Math.max(0, num(w, 0))] as const);
  const total = items.reduce((s, [, w]) => s + w, 0);
  if (total <= 0) return fallback;
  let x = rng(seed).next() * total;
  for (const [k, w] of items) {
    if (x < w) return k;
    x -= w;
  }
  return items[items.length - 1]![0];
}

// ---------------------------------------------------------------------------------------------
// Colours and materials

/** A colour from a hex, a list of hex (picked by seed) or a palette ID. */
export function colourOf(ctx: BuildContext, value: unknown, salt: string, fallback: string): THREE.Color {
  if (typeof value !== 'string' && !Array.isArray(value)) return new THREE.Color(fallback);
  return ctx.materials.colour(value as string | string[], seedFor(ctx.seed, salt), fallback);
}

/** A plain painted material: shared and cached by the kit. */
export function paint(ctx: BuildContext, colour: THREE.Color | string, roughness = 0.8, metalness = 0, side?: THREE.Side): THREE.Material {
  return ctx.materials.plain(colour, { roughness, metalness, side });
}

/** Linear mix of two colours, for far levels of detail where patterns turn into one colour. */
export function blend(a: THREE.Color, b: THREE.Color, t: number): THREE.Color {
  return a.clone().lerp(b, Math.max(0, Math.min(1, t)));
}

// ---------------------------------------------------------------------------------------------
// Geometry

export const v3 = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);

/** A matrix that stretches a unit-height, Y-centred primitive between a and b. */
export function between(a: THREE.Vector3, b: THREE.Vector3): THREE.Matrix4 {
  const d = b.clone().sub(a);
  const len = Math.max(1e-4, d.length());
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.multiplyScalar(1 / len));
  return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, len, 1));
}

/** A tapered round rod from a (radius r0) to b (radius r1). */
export function rod(batch: MeshBatch, mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, r0: number, r1 = r0, sides = 6, caps = true): void {
  batch.add(new THREE.CylinderGeometry(r1, r0, 1, sides, 1, !caps), mat, between(a, b));
}

/** Rods through a list of points. */
export function rodPath(batch: MeshBatch, mat: THREE.Material, points: THREE.Vector3[], r0: number, r1 = r0, sides = 6, caps = false): void {
  const n = points.length - 1;
  for (let i = 0; i < n; i++) {
    const ra = r0 + ((r1 - r0) * i) / n, rb = r0 + ((r1 - r0) * (i + 1)) / n;
    rod(batch, mat, points[i]!, points[i + 1]!, ra, rb, sides, caps || i === 0 || i === n - 1);
  }
}

/** A box beam of width w and depth d between a and b. */
export function beam(batch: MeshBatch, mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, w: number, d = w): void {
  batch.add(new THREE.BoxGeometry(w, 1, d), mat, between(a, b));
}

/** An axis-aligned box with its centre at c, optionally rotated by a matrix around c. */
export function box(batch: MeshBatch, mat: THREE.Material, size: THREE.Vector3, c: THREE.Vector3, rotation?: THREE.Euler): void {
  const m = new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromEuler(rotation ?? new THREE.Euler()), new THREE.Vector3(1, 1, 1));
  batch.add(new THREE.BoxGeometry(size.x, size.y, size.z), mat, m);
}

/** A low sphere (or ellipsoid when scale is given). */
export function ball(batch: MeshBatch, mat: THREE.Material, c: THREE.Vector3, r: number, widthSegments = 8, heightSegments = 6, scale = new THREE.Vector3(1, 1, 1)): void {
  const m = new THREE.Matrix4().compose(c, new THREE.Quaternion(), scale);
  batch.add(new THREE.SphereGeometry(r, widthSegments, heightSegments), mat, m);
}

/** A flat polygon (triangle fan) through the given points; use a double-sided material. */
export function card(batch: MeshBatch, mat: THREE.Material, points: THREE.Vector3[]): void {
  const pos: number[] = [];
  for (let i = 1; i < points.length - 1; i++) for (const p of [points[0]!, points[i]!, points[i + 1]!]) pos.push(p.x, p.y, p.z);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  batch.add(g, mat);
}

/** A cross-section of a lofted body: centre, half-width (along the side axis) and half-height. */
export interface Ring {
  c: THREE.Vector3;
  w: number;
  h: number;
}

/**
 * A closed tube through elliptic rings, with caps, as plain triangles grouped by `classify`
 * (for coat patterns: group 0 is the base colour). The side axis stays +X, so the spine should
 * lie in a vertical plane (animals, torsos, saddles). Normals are smooth (ellipse normals).
 */
export function loft(rings: Ring[], sides: number, classify: (centre: THREE.Vector3) => number = () => 0, sideAxis = X_AXIS): THREE.BufferGeometry[] {
  const groups = new Map<number, { pos: number[]; nor: number[] }>();
  const out = (g: number) => {
    if (!groups.has(g)) groups.set(g, { pos: [], nor: [] });
    return groups.get(g)!;
  };
  const tri = (a: THREE.Vector3, na: THREE.Vector3, b: THREE.Vector3, nb: THREE.Vector3, c: THREE.Vector3, nc: THREE.Vector3, outward: THREE.Vector3) => {
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    if (n.dot(outward) < 0) [b, c, nb, nc] = [c, b, nc, nb];
    const centre = a.clone().add(b).add(c).multiplyScalar(1 / 3);
    const o = out(classify(centre));
    for (const p of [a, b, c]) o.pos.push(p.x, p.y, p.z);
    for (const q of [na, nb, nc]) o.nor.push(q.x, q.y, q.z);
  };
  // Vertices and normals per ring.
  const verts: THREE.Vector3[][] = [], norms: THREE.Vector3[][] = [], tangents: THREE.Vector3[] = [];
  rings.forEach((r, i) => {
    const prev = rings[Math.max(0, i - 1)]!.c, next = rings[Math.min(rings.length - 1, i + 1)]!.c;
    const t = next.clone().sub(prev);
    if (t.lengthSq() < 1e-12) t.set(0, 0, -1);
    t.normalize();
    const s = sideAxis.clone().addScaledVector(t, -sideAxis.dot(t));
    if (s.lengthSq() < 1e-8) s.set(0, 0, 1);
    s.normalize();
    const u = s.clone().cross(t).normalize();
    tangents.push(t);
    const vs: THREE.Vector3[] = [], ns: THREE.Vector3[] = [];
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const w = Math.max(1e-4, r.w), h = Math.max(1e-4, r.h);
      vs.push(r.c.clone().addScaledVector(s, Math.cos(a) * w).addScaledVector(u, Math.sin(a) * h));
      ns.push(s.clone().multiplyScalar(Math.cos(a) / w).addScaledVector(u, Math.sin(a) / h).normalize());
    }
    verts.push(vs);
    norms.push(ns);
  });
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < sides; k++) {
      const k2 = (k + 1) % sides;
      const a = verts[i]![k]!, b = verts[i]![k2]!, c = verts[i + 1]![k]!, d = verts[i + 1]![k2]!;
      const na = norms[i]![k]!, nb = norms[i]![k2]!, nc = norms[i + 1]![k]!, nd = norms[i + 1]![k2]!;
      const outward = na.clone().add(nb).add(nc).add(nd);
      tri(a, na, b, nb, c, nc, outward);
      tri(b, nb, d, nd, c, nc, outward);
    }
  }
  // Caps.
  for (const [i, sign] of [[0, -1], [rings.length - 1, 1]] as const) {
    const n = tangents[i]!.clone().multiplyScalar(sign);
    const c = rings[i]!.c;
    for (let k = 0; k < sides; k++) tri(c, n, verts[i]![k]!, n, verts[i]![(k + 1) % sides]!, n, n);
  }
  return [...groups.keys()].sort((a, b) => a - b).map((g) => {
    const { pos, nor } = groups.get(g)!;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.userData.group = g;
    return geo;
  });
}

/** Adds a loft to a batch, one material per group (missing groups use the first material). */
export function addLoft(batch: MeshBatch, materials: THREE.Material[], rings: Ring[], sides: number, classify?: (c: THREE.Vector3) => number, matrix?: THREE.Matrix4): void {
  for (const g of loft(rings, sides, classify)) batch.add(g, materials[g.userData.group as number] ?? materials[0]!, matrix);
}

/** Smooth seeded noise in about [-1, 1], for coat patches and similar patterns. */
export function patchNoise(seed: number, scale: number): (p: THREE.Vector3) => number {
  const r = rng(seedFor(seed, 'patches'));
  const waves = Array.from({ length: 4 }, () => ({
    k: new THREE.Vector3(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)).normalize().multiplyScalar((Math.PI * 2) / (scale * r.range(0.8, 1.6))),
    phase: r.range(0, Math.PI * 2),
  }));
  return (p) => waves.reduce((s, w) => s + Math.sin(p.dot(w.k) + w.phase), 0) / 2;
}

/** Moves every mesh's geometry under a group by an offset (to put a pivot at a joint). */
export function shiftGeometry(group: THREE.Object3D, offset: THREE.Vector3): void {
  group.traverse((o) => {
    const g = (o as THREE.Mesh).geometry;
    if (g) g.translate(offset.x, offset.y, offset.z);
  });
}

/** Stable phase per object, for animations: a function of the seed only. */
export function phaseOf(seed: number, salt: string): number {
  return rng(seedFor(seed, salt)).range(0, Math.PI * 2);
}
