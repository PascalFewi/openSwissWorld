/**
 * Shared drawing helpers for the transit generators (track, vehicles, structures, lifts).
 *
 * `Painter` wraps a MeshBatch: every call names a colour and a finish, the painter picks the
 * shared material from the kit and merges geometry per material, so a whole train is a handful
 * of draw calls. Finishes map to library materials (stone, ballast, timber…) where a texture
 * helps, and to plain paint, metal or glass otherwise.
 *
 * Local frame used by every transit builder: x along the track (forward = +x), y up, z across.
 * Free-standing objects are turned at the end so that forward faces −Z, as AUTHORING.md asks.
 */
import * as THREE from 'three';
import type { BuildContext, Built, Lod } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';

export type P3 = [number, number, number];

/** How a surface is shaded. Library finishes use the shared texture library, tinted. */
export type Finish =
  | 'paint'
  | 'matte'
  | 'metal'
  | 'glass'
  | 'lamp'
  | 'concrete'
  | 'stone'
  | 'ballast'
  | 'timber'
  | 'asphalt'
  | 'setts'
  | 'grass'
  | 'rock';

const LIBRARY: Partial<Record<Finish, string>> = {
  concrete: 'materials/wall/plaster',
  stone: 'materials/stone/masonry',
  ballast: 'materials/road/gravel',
  timber: 'materials/timber/planks',
  asphalt: 'materials/road/asphalt',
  setts: 'materials/road/cobbles',
  grass: 'materials/ground/grass',
  rock: 'materials/ground/rock',
};

/** Neutral colours shared by the transit designs (from GPT chapter 09). */
export const COLOURS = {
  dark: '#293438',
  steel: '#777e7e',
  silver: '#b5bcbd',
  cream: '#f3eedc',
  red: '#b9412f',
  ochre: '#efad36',
  ink: '#202c34',
  glass: '#496879',
  wood: '#765037',
  moss: '#758856',
  stone: '#b8ad98',
  concrete: '#b9b8ad',
  black: '#151e27',
  white: '#f6f5ef',
  navy: '#172c49',
  skirt: '#3c4853',
  roof: '#878f95',
  ballast: '#928a80',
} as const;

const UP = new THREE.Vector3(0, 1, 0);
const AXES: Record<'x' | 'y' | 'z', THREE.Vector3> = {
  x: new THREE.Vector3(1, 0, 0),
  y: UP,
  z: new THREE.Vector3(0, 0, 1),
};

/** Pick a value per level of detail: [near, middle, far, impostor]. */
export function perLod<T>(lod: Lod, values: readonly [T, T, T, T]): T {
  return values[lod];
}

export interface BoxOptions {
  /** Rotations in radians, applied in Y, X, Z order (yaw, then pitch across, then roll along). */
  rx?: number;
  ry?: number;
  rz?: number;
  finish?: Finish;
}

export class Painter {
  readonly batch = new MeshBatch();
  private readonly materials = new Map<string, THREE.Material>();

  readonly ctx: BuildContext;

  constructor(ctx: BuildContext) {
    this.ctx = ctx;
  }

  /** The shared material for a colour and finish. */
  material(colour: string, finish: Finish = 'paint'): THREE.Material {
    const key = `${finish}|${colour}`;
    let m = this.materials.get(key);
    if (m) return m;
    const kit = this.ctx.materials;
    const side = THREE.DoubleSide;
    const library = LIBRARY[finish];
    if (library) {
      m = kit.surface(library, { tint: colour, seed: this.ctx.seed, side, projection: finish === 'ballast' || finish === 'asphalt' || finish === 'grass' || finish === 'setts' ? 'top' : 'box' });
    } else if (finish === 'glass') {
      // GPT chapter 09 glazing: a painted sky reflection, lighter towards the top of each pane.
      m = kit.plain(colour, { side, roughness: 0.221, metalness: 0 });
      glazing(m);
    } else if (finish === 'metal') {
      m = kit.plain(colour, { side, roughness: 0.45, metalness: 0.6 });
    } else if (finish === 'lamp') {
      m = kit.plain(colour, { side, roughness: 0.3, emissive: colour });
    } else if (finish === 'matte') {
      m = kit.plain(colour, { side, roughness: 0.9 });
    } else {
      m = kit.plain(colour, { side, roughness: 0.42, metalness: 0.12 });
    }
    this.materials.set(key, m);
    return m;
  }

  add(geometry: THREE.BufferGeometry, colour: string, finish: Finish = 'paint', matrix?: THREE.Matrix4): this {
    this.batch.add(geometry, this.material(colour, finish), matrix);
    geometry.dispose();
    return this;
  }

  /** A box centred at (x, y, z) with size (w along x, h up, d across). */
  box(colour: string, x: number, y: number, z: number, w: number, h: number, d: number, o: BoxOptions = {}): this {
    if (w <= 0 || h <= 0 || d <= 0) return this;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ'));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(w, h, d));
    return this.add(new THREE.BoxGeometry(1, 1, 1), colour, o.finish, m);
  }

  /** A square beam from a to b, of width w (and depth d, default w). */
  beam(colour: string, a: P3, b: P3, w: number, finish: Finish = 'paint', d = w): this {
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = dir.length();
    if (len < 1e-6) return this;
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
    const m = new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(w, len, d));
    return this.add(new THREE.BoxGeometry(1, 1, 1), colour, finish, m);
  }

  /** A cylinder centred at (x, y, z), of radius r and length len along an axis. */
  cylinder(colour: string, x: number, y: number, z: number, r: number, len: number, axis: 'x' | 'y' | 'z' = 'y', segments = 8, finish: Finish = 'paint'): this {
    const q = new THREE.Quaternion().setFromUnitVectors(UP, AXES[axis]);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(r, len, r));
    return this.add(new THREE.CylinderGeometry(1, 1, 1, Math.max(3, segments)), colour, finish, m);
  }

  /**
   * A flat polygon of 3 or 4 corners (double-sided material, so winding does not matter).
   * UVs are in half metres in the plane of the polygon, from its first corner (as in GPT).
   */
  quad(colour: string, points: P3[], finish: Finish = 'paint'): this {
    const order = points.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3];
    const v = points.map((q) => new THREE.Vector3(...q));
    const u = v[1]!.clone().sub(v[0]!).normalize();
    const n = u.clone().cross(v[2]!.clone().sub(v[0]!)).normalize();
    const w = n.clone().cross(u);
    const pos: number[] = [], uv: number[] = [];
    for (const i of order) {
      pos.push(...points[i]!);
      const d = v[i]!.clone().sub(v[0]!);
      uv.push(d.dot(u) / 2, d.dot(w) / 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return this.add(g, colour, finish);
  }

  /**
   * Merges a built child (a part) into this batch, transformed by a matrix. The child keeps its
   * materials (they come from the same kit), so this costs no extra draw calls.
   */
  absorb(built: Built, matrices: THREE.Matrix4[]): this {
    built.object.updateMatrixWorld(true);
    built.object.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const material = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
      for (const matrix of matrices) this.batch.add(mesh.geometry, material, new THREE.Matrix4().multiplyMatrices(matrix, mesh.matrixWorld));
    });
    built.dispose?.();
    built.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    return this;
  }

  /** Builds a part by ID and merges copies of it at the given placements. */
  part(id: string, matrices: THREE.Matrix4[], inputs?: Record<string, unknown>): this {
    if (!matrices.length || !this.ctx.catalogue.has(id)) return this;
    const built = this.ctx.build(id, { lod: this.ctx.lod, seed: this.ctx.seed, inputs: { ...this.ctx.inputs, ...inputs } });
    return this.absorb(built, matrices);
  }

  build(name: string, shadows = true): THREE.Group {
    return this.batch.build(name, shadows);
  }
}

/**
 * Turns a plain glass material into GPT's glazing (chapter 09 `skin.ts`, layer 17): the pane
 * colour is scaled by a fake sky reflection from the view direction, lighter towards the top of
 * the pane (its UV), with darker frames at the edges.
 */
function glazing(m: THREE.Material): void {
  if (m.userData.transitGlazing) return;
  m.userData.transitGlazing = true;
  (m as THREE.MeshStandardMaterial).defines = { ...((m as THREE.MeshStandardMaterial).defines ?? {}), USE_UV: '' };
  m.customProgramCacheKey = () => 'transit-glazing';
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
{
  vec3 wr = inverseTransformDirection(reflect(-normalize(vViewPosition), normalize(vNormal)), viewMatrix);
  float horizon = wr.y + .021 * sin(wr.x * 39.) + .035 * sin(wr.z * 22.);
  float sky = .18 + .41 * vUv.y + .30 * smoothstep(-.14, .19, horizon);
  sky += .042 * cos(9. * wr.x + 7. * wr.z);
  sky -= .11 * (1. - smoothstep(0., .06, min(vUv.x, 1. - vUv.x)));
  sky -= .15 * smoothstep(.92, .99, vUv.y);
  diffuseColor.rgb *= mix(vec3(.32, .39, .41), vec3(1.27, 1.31, 1.36), sky);
}`,
    );
  };
  m.needsUpdate = true;
}

/** A matrix placing local (x along, y up, z across) at a point with a heading and optional pitch. */
export function placement(x: number, y: number, z: number, yaw = 0, pitch = 0, scale = 1): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, pitch, 'YXZ'));
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(scale, scale, scale));
}

/** Yaw that turns local +x onto a horizontal direction (dx, dz) in world x/z. */
export function headingYaw(dx: number, dz: number): number {
  return Math.atan2(-dz, dx);
}

/** Size of an object from its bounding box, for camera framing. */
export function sizeOf(object: THREE.Object3D): { width: number; depth: number; height: number } {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return { width: 1, depth: 1, height: 1 };
  return { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y - box.min.y };
}

/** Number field of an entry, with a default. */
export function num(value: unknown, fallback: number): number {
  const n = Number(value);
  return value === undefined || value === null || !Number.isFinite(n) ? fallback : n;
}

/** Wraps a group built along +x so its front faces −Z (the catalogue convention). */
export function faceForward(group: THREE.Object3D): THREE.Group {
  const outer = new THREE.Group();
  group.rotation.y = Math.PI / 2;
  outer.add(group);
  return outer;
}
