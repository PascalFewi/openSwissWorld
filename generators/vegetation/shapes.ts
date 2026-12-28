/**
 * Geometry building blocks for plants and natural objects: lumpy blobs (leaf masses, stones),
 * tapered limbs (trunks, branches), conifer tiers, loose triangle soups (blades, fronds) and
 * crossed flat silhouettes for the farthest level of detail.
 *
 * Every function is pure: the same arguments (and seed) give the same geometry.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../../core/random.ts';

export const UP = new THREE.Vector3(0, 1, 0);
export const TAU = Math.PI * 2;
/** The golden angle: spreads leaves, branches and fronds evenly around an axis. */
export const GOLDEN = 2.39996;

/** Collects loose triangles into one geometry (blades, fronds, silhouettes, caps). */
export class Soup {
  private positions: number[] = [];

  get empty(): boolean {
    return this.positions.length === 0;
  }

  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): this {
    this.positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    return this;
  }

  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): this {
    return this.tri(a, b, c).tri(a, c, d);
  }

  /** A convex polygon as a triangle fan. */
  fan(points: THREE.Vector3[]): this {
    for (let i = 1; i < points.length - 1; i++) this.tri(points[0]!, points[i]!, points[i + 1]!);
    return this;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.computeVertexNormals();
    return g;
  }
}

/** A transform: position, scale per axis and a turn around Y. */
export function placed(x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
}

const spheres = new Map<number, THREE.BufferGeometry>();

/** Unit icosphere with shared vertices, so displacing a vertex never opens a crack. */
function unitSphere(detail: number): THREE.BufferGeometry {
  let sphere = spheres.get(detail);
  if (!sphere) {
    const ico = new THREE.IcosahedronGeometry(1, detail);
    ico.deleteAttribute('normal');
    ico.deleteAttribute('uv');
    sphere = mergeVertices(ico, 1e-4);
    ico.dispose();
    spheres.set(detail, sphere);
  }
  return sphere;
}

/** A smooth field on the unit sphere, in −1…1: a few seeded waves. */
function lumps(seed: number): (v: THREE.Vector3) => number {
  const r = rng(seed);
  const waves = Array.from({ length: 4 }, () => ({
    dir: new THREE.Vector3(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1) + 0.01).normalize(),
    freq: r.range(1.6, 3.4),
    phase: r.range(0, TAU),
  }));
  return (v) => waves.reduce((sum, w) => sum + Math.sin(v.dot(w.dir) * w.freq + w.phase), 0) / waves.length;
}

export interface BlobOptions {
  /** Icosphere detail: 20 × (detail + 1)² triangles (0 = 20, 1 = 80, 2 = 180). */
  detail: number;
  seed: number;
  /** How far the surface bulges in and out, relative to the radius. */
  lumpiness?: number;
  /** Flat shading (stones) instead of smooth (leaf masses). */
  faceted?: boolean;
  /** Cuts the underside flat at this height (stones resting on the ground). */
  floor?: number;
}

/** A lumpy ball of radius about 1 around the origin. Scale it with a matrix. */
export function blob(o: BlobOptions): THREE.BufferGeometry {
  const g = unitSphere(o.detail).clone();
  const field = lumps(o.seed);
  const amount = o.lumpiness ?? 0.2;
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.multiplyScalar(1 + amount * field(v));
    if (o.floor !== undefined && v.y < o.floor) v.y = o.floor;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  if (o.faceted) {
    const flat = g.toNonIndexed();
    g.dispose();
    flat.computeVertexNormals();
    return flat;
  }
  g.computeVertexNormals();
  return g;
}

/** A flat-shaded octahedron of radius 1: the cheapest stone. */
export function pebble(): THREE.BufferGeometry {
  const g = new THREE.OctahedronGeometry(1, 0);
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

/** A tapered, open cylinder from a to b (trunks, branches, stems). */
export function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, segments: number): THREE.BufferGeometry {
  const dir = b.clone().sub(a);
  const length = Math.max(1e-3, dir.length());
  const g = new THREE.CylinderGeometry(r1, r0, length, segments, 1, true);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.lengthSq() > 0 ? dir.normalize() : UP);
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), q, new THREE.Vector3(1, 1, 1)));
  return g;
}

export interface TierOptions {
  /** Points around the tier: branch tips and the notches between them alternate. */
  radial: number;
  /** Rings from the apex to the rim. */
  rings: number;
  radius: number;
  height: number;
  /** How far the branch tips hang below the rim, relative to the radius (negative: upturned). */
  droop: number;
  /** Depth of the notches between branch tips, 0–1. */
  notch: number;
  seed: number;
}

/**
 * One whorl of a conifer: a ragged skirt from an apex down to a star-shaped rim, open below.
 * Triangles: radial × (2 × rings − 1).
 */
export function tier(o: TierOptions): THREE.BufferGeometry {
  const r = rng(o.seed);
  const tips = Array.from({ length: o.radial }, (_, i) => (i % 2 === 0 ? 1 : 1 - o.notch) * r.range(0.86, 1.1));
  const pos: number[] = [0, o.height, 0];
  for (let k = 1; k <= o.rings; k++) {
    const t = k / o.rings;
    for (let i = 0; i < o.radial; i++) {
      const a = (i / o.radial) * TAU;
      const radius = o.radius * t * (1 + (tips[i]! - 1) * t);
      const y = o.height * (1 - t) - o.droop * o.radius * t * t;
      pos.push(Math.cos(a) * radius, y, Math.sin(a) * radius);
    }
  }
  const at = (k: number, i: number) => 1 + (k - 1) * o.radial + (i % o.radial);
  const index: number[] = [];
  for (let i = 0; i < o.radial; i++) index.push(0, at(1, i + 1), at(1, i));
  for (let k = 1; k < o.rings; k++) {
    for (let i = 0; i < o.radial; i++) {
      const a = at(k, i), b = at(k, i + 1), c = at(k + 1, i + 1), d = at(k + 1, i);
      index.push(a, b, c, a, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * Two upright copies of a flat convex outline (x across, y up), crossed at right angles: the
 * impostor-like farthest level. Use a double-sided material.
 */
export function crossed(outline: Array<[number, number]>): THREE.BufferGeometry {
  const soup = new Soup();
  soup.fan(outline.map(([x, y]) => new THREE.Vector3(x, y, 0)));
  soup.fan(outline.map(([x, y]) => new THREE.Vector3(0, y, x)));
  return soup.geometry();
}

/** Splits a non-indexed geometry into faces that look down/sideways and faces that look up. */
export function splitByFacing(g: THREE.BufferGeometry, minUp: number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const pos = g.getAttribute('position');
  const low = new Soup(), high = new Soup();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
    (n.y >= minUp ? high : low).tri(a, b, c);
  }
  return [low.geometry(), high.geometry()];
}
