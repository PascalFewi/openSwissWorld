/**
 * Small helpers shared by the water generators: reading numbers from entries, levels of detail,
 * line anchors with a showroom fallback, and boxes laid along a polyline.
 *
 * Height convention for the whole water domain: y = 0 is the water level next to the object
 * (the upstream level for barriers). Shore structures rise above it, boats float on it.
 */
import * as THREE from 'three';
import type { BuildContext, Built, Lod, Vec2 } from '../../core/generator.ts';
import { lineLength, type MeshBatch } from '../../core/geometry.ts';

export function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function text(value: unknown, fallback: string): string {
  return typeof value === 'string' && value ? value : fallback;
}

/** One value per level of detail. */
export function byLod<T>(lod: Lod, values: readonly [T, T, T, T]): T {
  return values[lod];
}

/** A mapped width from the data (`widthM`), when present and positive. */
export function mappedWidth(ctx: BuildContext): number | undefined {
  const w = ctx.inputs.widthM;
  return typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : undefined;
}

/**
 * The line a line-shaped structure follows: the mapped line when the anchor is one, else the
 * showroom line from `fallback`. Real geometry wins.
 */
export function lineOr(ctx: BuildContext, fallback: () => Vec2[]): { points: Vec2[]; mapped: boolean } {
  const a = ctx.anchor;
  if ((a?.type === 'line' || a?.type === 'path') && a.points.length >= 2 && lineLength(a.points) > 0.01) return { points: a.points, mapped: true };
  return { points: fallback(), mapped: false };
}

/** A straight showroom line along +x, centred on the origin. */
export function straight(lengthM: number): Vec2[] {
  return [[-lengthM / 2, 0], [lengthM / 2, 0]];
}

export interface Segment {
  a: Vec2;
  b: Vec2;
  length: number;
  /** Unit direction a → b. */
  dir: Vec2;
  /** Unit left normal (x east, z south, seen from above). */
  left: Vec2;
  /** Rotation around Y that turns local +X into `dir` (for MeshBatch.box). */
  yaw: number;
}

export function segments(points: Vec2[]): Segment[] {
  const out: Segment[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1e-6) continue;
    const dir: Vec2 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    out.push({ a, b, length, dir, left: [dir[1], -dir[0]], yaw: Math.atan2(-dir[1], dir[0]) });
  }
  return out;
}

/**
 * Adds a box along every segment of a line: `offset` to the left, from `bottom` to `top`,
 * `width` across. Segments overlap by `overlap` metres so bends show no gaps.
 */
export function boxesAlong(
  batch: MeshBatch,
  material: THREE.Material,
  points: Vec2[],
  shape: { offset?: number; width: number; bottom: number; top: number; overlap?: number },
): void {
  const offset = shape.offset ?? 0;
  const overlap = shape.overlap ?? shape.width * 0.5;
  for (const s of segments(points)) {
    const cx = (s.a[0] + s.b[0]) / 2 + s.left[0] * offset;
    const cz = (s.a[1] + s.b[1]) / 2 + s.left[1] * offset;
    batch.box(material, s.length + overlap, shape.top - shape.bottom, shape.width, cx, (shape.top + shape.bottom) / 2, cz, s.yaw);
  }
}

/**
 * Calls `place(x, z, segment)` every `spacing` metres along a line, starting half a spacing in.
 * Never more than `max` times.
 */
export function everyAlong(points: Vec2[], spacing: number, place: (x: number, z: number, s: Segment, index: number) => void, max = 2000): void {
  let carry = spacing / 2, index = 0;
  for (const s of segments(points)) {
    let t = carry;
    while (t <= s.length && index < max) {
      place(s.a[0] + s.dir[0] * t, s.a[1] + s.dir[1] * t, s, index++);
      t += spacing;
    }
    carry = t - s.length;
  }
}

/** A straight frame through the first and last point of a line. */
export function frameOf(points: Vec2[]): { start: Vec2; mid: Vec2; length: number; dir: Vec2 } {
  const a = points[0]!, b = points[points.length - 1]!;
  const length = Math.max(0.01, Math.hypot(b[0] - a[0], b[1] - a[1]));
  return { start: a, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], length, dir: [(b[0] - a[0]) / length, (b[1] - a[1]) / length] };
}

/** Rotation around Y that turns local +X into `dir`. */
export function yawX(dir: Vec2): number {
  return Math.atan2(-dir[1], dir[0]);
}

/** Rotation around Y that turns local +Z into `dir`. */
export function yawZ(dir: Vec2): number {
  return Math.atan2(dir[0], dir[1]);
}

/**
 * White water blobs (GPT drew foam as small white blocks at the foot of falls and weirs), as one
 * instanced mesh. Each item: x, y, z, scale.
 */
export function foamBlobs(ctx: BuildContext, items: Array<[number, number, number, number]>): THREE.InstancedMesh {
  const blobs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), ctx.materials.plain('#dae8e5', { roughness: 0.6 }), Math.max(1, items.length));
  const o = new THREE.Object3D();
  items.forEach(([x, y, z, s], i) => {
    o.position.set(x, y, z);
    o.scale.set(0.31 * s, 0.116 * s, 0.26 * s);
    o.rotation.set(0, i * 2.39996, 0);
    o.updateMatrix();
    blobs.setMatrixAt(i, o.matrix);
  });
  blobs.count = items.length;
  blobs.name = 'foam';
  return blobs;
}

/** Size of an object from its bounding box, for camera framing. */
export function sizeOf(object: THREE.Object3D): Built['size'] {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return { width: 1, depth: 1, height: 1 };
  return { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y - box.min.y };
}
