/**
 * Geometry helpers shared by generators: merging by material, simple solids, lines and rings,
 * and the default anchors the showroom uses when no mapped geometry is given.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Anchor, AnchorType, Vec2 } from './generator.ts';

/**
 * Collects geometry per material and turns it into one mesh per material: few draw calls.
 * Geometries are transformed by the given matrix before they are added.
 */
export class MeshBatch {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();

  add(geometry: THREE.BufferGeometry, material: THREE.Material, matrix?: THREE.Matrix4): this {
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    // Merging needs the same attributes everywhere: keep position, normal and uv.
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.getAttribute('position').count) * 2), 2));
    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material)!.push(g);
    return this;
  }

  /** Adds a box with its centre at (x, y, z), rotated by ry around Y. */
  box(material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0): this {
    const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
    return this.add(new THREE.BoxGeometry(w, h, d), material, m);
  }

  /** Adds a cylinder standing on (x, y, z). */
  cylinder(material: THREE.Material, rTop: number, rBottom: number, h: number, x: number, y: number, z: number, segments = 8): this {
    const m = new THREE.Matrix4().setPosition(x, y + h / 2, z);
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, segments), material, m);
  }

  get empty(): boolean {
    return this.parts.size === 0;
  }

  /** One mesh per material, in a group. Shadows on by default. */
  build(name = 'batch', shadows = true): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    for (const [material, list] of this.parts) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.parts.clear();
    return group;
  }
}

/** Length of a polyline. */
export function lineLength(points: Vec2[]): number {
  let l = 0;
  for (let i = 1; i < points.length; i++) l += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  return l;
}

/** Point, unit direction and left normal at distance s along a polyline. */
export function along(points: Vec2[], s: number): { p: Vec2; dir: Vec2; left: Vec2 } {
  let rest = Math.max(0, s);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (rest <= seg || i === points.length - 1) {
      const t = seg > 0 ? Math.min(1, rest / seg) : 0;
      const dir: Vec2 = seg > 0 ? [(b[0] - a[0]) / seg, (b[1] - a[1]) / seg] : [1, 0];
      // Left of the direction of travel, seen from above with x east and z south.
      return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], dir, left: [dir[1], -dir[0]] };
    }
    rest -= seg;
  }
  return { p: points[0] ?? [0, 0], dir: [1, 0], left: [0, -1] };
}

/**
 * A strip between two offsets from a polyline (positive = left), lying on y = height(x, z).
 * UVs: u along the line in metres, v across in metres.
 */
export function ribbon(points: Vec2[], from: number, to: number, height: (x: number, z: number) => number = () => 0, step = 2): THREE.BufferGeometry {
  const total = lineLength(points);
  const n = Math.max(2, Math.ceil(total / step) + 1);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const s = (total * i) / (n - 1);
    const { p, left } = along(points, s);
    for (const o of [from, to]) {
      const x = p[0] + left[0] * o, z = p[1] + left[1] * o;
      pos.push(x, height(x, z), z);
      uv.push(s, o);
    }
    if (i > 0) {
      const a = 2 * (i - 1);
      // Wind so the face points up whichever side the band is on.
      if (to > from) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A flat polygon (ring of x, z) at height y, facing up. */
export function polygon(ring: Vec2[], y = 0): THREE.BufferGeometry {
  const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

/** Signed area of a ring (positive: counter-clockwise seen from above). */
export function ringArea(ring: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i]!, [x2, z2] = ring[(i + 1) % ring.length]!;
    a += x1 * -z2 - x2 * -z1;
  }
  return a / 2;
}

export function pointInRing([x, z]: Vec2, ring: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function ringBounds(ring: Vec2[]): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of ring) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  return { minX, maxX, minZ, maxZ };
}

/** A polyline moved sideways by `offset` metres (positive = left), with mitred corners. */
export function offsetLine(points: Vec2[], offset: number): Vec2[] {
  if (!offset || points.length < 2) return points.map((p) => [p[0], p[1]] as Vec2);
  const left = (a: Vec2, b: Vec2): Vec2 => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  };
  return points.map((p, i) => {
    const n0 = i > 0 ? left(points[i - 1]!, p) : left(p, points[i + 1]!);
    const n1 = i < points.length - 1 ? left(p, points[i + 1]!) : n0;
    let nx = n0[0] + n1[0], nz = n0[1] + n1[1];
    const l = Math.hypot(nx, nz) || 1;
    nx /= l; nz /= l;
    // Mitre: keep the offset distance to both segments, limited at sharp corners.
    const cos = Math.max(0.35, nx * n1[0] + nz * n1[1]);
    return [p[0] + (nx * offset) / cos, p[1] + (nz * offset) / cos] as Vec2;
  });
}

/** Distance from a point to a polyline. */
export function distanceToLine([x, z]: Vec2, points: Vec2[]): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1]!, [bx, bz] = points[i]!;
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/**
 * Showroom anchors: what a type is shown on when no mapped geometry is given. Fixed shapes, so
 * screenshots stay comparable between versions.
 */
export function defaultAnchor(type: AnchorType, size = 1): Anchor {
  switch (type) {
    case 'point':
      return { type: 'point', at: [0, 0], heading: 0 };
    case 'line': {
      // A gentle S-curve, 80 m long, along x.
      const points: Vec2[] = [];
      for (let i = 0; i <= 20; i++) {
        const x = (-40 + i * 4) * size;
        points.push([x, Math.sin((x / size) * 0.06) * 4 * size]);
      }
      return { type: 'line', points };
    }
    case 'area': {
      // An irregular field of about 50 × 40 m.
      const ring: Vec2[] = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const r = (1 + 0.12 * Math.sin(i * 2.3)) * size;
        ring.push([Math.cos(a) * 25 * r, -Math.sin(a) * 20 * r]);
      }
      return { type: 'area', ring };
    }
    case 'building':
      return {
        type: 'building',
        footprint: [[-6 * size, 5 * size], [6 * size, 5 * size], [6 * size, -5 * size], [-6 * size, -5 * size]],
        eaveM: 7 * size,
        ridgeM: 10 * size,
        roof: 'gable',
        ridgeAngle: 0,
      };
    case 'path': {
      const points: Vec2[] = [];
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        points.push([Math.cos(a) * 60 * size, Math.sin(a) * 25 * size]);
      }
      return { type: 'path', points, loop: true };
    }
  }
}

/** Disposes all geometries under an object (materials are shared through the kit). */
export function disposeGeometries(object: THREE.Object3D): void {
  object.traverse((o) => {
    const g = (o as THREE.Mesh).geometry;
    if (g) g.dispose();
  });
}
