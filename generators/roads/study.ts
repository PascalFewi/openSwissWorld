/**
 * Showroom studies of GPT chapters 05A and 05B, ported faithfully from their `main.js` and
 * `study.js`: the primitives (`put`, `box`, `tree`, `rock`, `house`, `quad`), GPT's texture layers
 * and repeats, and its colours. Only the showroom uses this (no anchor): the grass plot, trees,
 * houses, rocks and grass tufts around a road type are scenery for review, never game content.
 *
 * GPT drew everything with five shared shapes (box, rough icosahedron, cone, cylinder, smooth
 * icosahedron) as instanced meshes with per-instance colours, and flat quads batched by colour and
 * texture layer. `Study` collects the same calls and builds one instanced mesh per shape and layer
 * and one merged mesh per colour and layer, through the shared material kit.
 *
 * GPT texture layers → library materials (repeat in metres as GPT's shader used them):
 *   0 plaster 2 · 1 timber 2 · 2 stone 2 · 3 tiles 2 · 6 asphalt 2.8 · 7 gravel 2.4 · 8 cobbles 2
 *   9 grass 2.8 · 10 rock 4.6 · 70 gravel 0.54 · 71 gravel 0.26 · −1 plain colour.
 */
import * as THREE from 'three';
import type { BuildContext, Lod } from '../../core/generator.ts';
import { rng, seedFor, type Rng } from '../../core/random.ts';
import type { Vec3 } from './common.ts';

export type Layer = -1 | 0 | 1 | 2 | 3 | 6 | 7 | 8 | 9 | 10 | 70 | 71;

const LAYERS: Record<number, { id: string; repeat: number }> = {
  0: { id: 'materials/wall/plaster', repeat: 2 },
  1: { id: 'materials/timber/planks', repeat: 2 },
  2: { id: 'materials/stone/masonry', repeat: 2 },
  3: { id: 'materials/roof/clay-tiles', repeat: 2 },
  6: { id: 'materials/road/asphalt', repeat: 2.8 },
  7: { id: 'materials/road/gravel', repeat: 2.4 },
  8: { id: 'materials/road/cobbles', repeat: 2 },
  9: { id: 'materials/ground/grass', repeat: 2.8 },
  10: { id: 'materials/ground/rock', repeat: 4.6 },
  70: { id: 'materials/road/gravel', repeat: 0.54 },
  71: { id: 'materials/road/gravel', repeat: 0.26 },
};

/** GPT's five shapes: box, rough icosahedron, 8-sided cone, 9-sided cylinder, smooth icosahedron. */
export const Shape = { Box: 0, Rock: 1, Cone: 2, Cylinder: 3, Blob: 4 } as const;
export type Shape = (typeof Shape)[keyof typeof Shape];

function shapeGeometry(g: Shape, lod: Lod): THREE.BufferGeometry {
  switch (g) {
    case Shape.Box: return new THREE.BoxGeometry();
    case Shape.Rock: return new THREE.IcosahedronGeometry(1, 0);
    case Shape.Cone: return new THREE.ConeGeometry(1, 1, lod === 0 ? 8 : 5);
    case Shape.Cylinder: return new THREE.CylinderGeometry(1, 1, 1, lod === 0 ? 9 : 5);
    default: return new THREE.IcosahedronGeometry(1, lod === 0 ? 1 : 0);
  }
}

interface Instance { x: number; y: number; z: number; w: number; h: number; d: number; c: string | THREE.Color; ry: number; rz: number; rx: number }

/** GPT's palette (05A `build()` and 05B `study()`). */
export const GPT = {
  green: '#4c7437', stone: '#948e80', wood: '#755238', white: '#f6f2dc', soil: '#70513d',
  dark: '#344247', grey: '#bbb7ac', yellow: '#f3bd36', pale: '#dad9cc', grass: '#889f50',
  steel: '#92999a', leaf: '#537e36',
  // 05B study palette
  A: '#595e64', G: '#879c51', S: '#ada899', D: '#313d42', Y: '#ffc429', W: '#f5f1dc', B: '#805537', M: '#38706b',
} as const;

export class Study {
  readonly ctx: BuildContext;
  readonly lod: Lod;
  readonly r: Rng;
  private groups = new Map<string, Instance[]>();
  private quads = new Map<string, { colour: string; layer: number; side: boolean; v: number[] }>();

  constructor(ctx: BuildContext, salt = 'study') {
    this.ctx = ctx;
    this.lod = ctx.lod;
    this.r = rng(seedFor(ctx.seed, salt));
  }

  /** Horizontal sight lines of the showroom cameras ([x0, z0, x1, z1, clearance]): no trees there. */
  sightLines: Array<[number, number, number, number, number]> = [];

  /** True when (x, z) is away from every sight line. */
  clear(x: number, z: number): boolean {
    for (const [x0, z0, x1, z1, r] of this.sightLines) {
      const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / l2));
      if (Math.hypot(x - x0 - t * dx, z - z0 - t * dz) < r) return false;
    }
    return true;
  }

  /** Keeps the viewer's orbit camera (front-left, 1.25 × frame away) free of trees and houses. */
  keepOrbitClear(frame: number, clearance = 9, focus: [number, number] = [0, 0]): void {
    const d = 1.25 * frame;
    const [fx, fz] = focus;
    this.sightLines.push([fx, fz, fx - 0.75 * d * 1.4, fz - 0.85 * d * 1.4, clearance]);
  }

  rand(): number {
    return this.r.next();
  }

  /** A material for a GPT colour and texture layer, from the shared kit. */
  material(colour: string | THREE.Color, layer: number, side = false): THREE.Material {
    const l = LAYERS[layer];
    const opts = { side: side ? THREE.DoubleSide : THREE.FrontSide };
    if (!l || !this.ctx.catalogue.has(l.id)) return this.ctx.materials.plain(colour, { ...opts, roughness: 0.88 });
    const repeat = Number(this.ctx.catalogue.get(l.id).repeatMetres) || 1;
    return this.ctx.materials.surface(l.id, { ...opts, tint: colour, projection: 'box', scale: l.repeat / repeat, relief: 0.55 });
  }

  /** GPT `put(g, x, y, z, w, h, d, c, layer, ry, rz)`: an instance of a shared shape, centred at (x, y, z). */
  put(g: Shape, x: number, y: number, z: number, w: number, h: number, d: number, c: string | THREE.Color, layer: number = -1, ry = 0, rz = 0, rx = 0): void {
    const key = `${g}:${layer}`;
    let list = this.groups.get(key);
    if (!list) this.groups.set(key, (list = []));
    list.push({ x, y, z, w, h, d, c, ry, rz, rx });
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, c: string | THREE.Color, layer: number = -1, ry = 0, rz = 0, rx = 0): void {
    this.put(Shape.Box, x, y, z, w, h, d, c, layer, ry, rz, rx);
  }

  /** GPT `rock(x, y, z, r)`. */
  rock(x: number, y: number, z: number, r: number): void {
    if (r <= 0) return;
    this.put(Shape.Rock, x, y, z, r, r * (0.47 + this.rand()), r * 0.81, new THREE.Color(GPT.stone).multiplyScalar(0.65 + this.rand() * 0.57), -1, this.rand() * 5, this.rand());
  }

  /** GPT `tree(x, z, h, pine, y)`: a spruce of stacked cones and tufts, or a round broadleaf. */
  tree(x: number, z: number, h: number, pine = true, y = 0, leaf: string = GPT.leaf): void {
    const R = () => this.rand();
    this.put(Shape.Cylinder, x, y + h * 0.38, z, h * 0.019, h * 0.76, h * 0.019, GPT.wood);
    if (pine) {
      const tint = new THREE.Color('#244f3e').multiplyScalar(0.68 + R() * 0.74);
      for (let j = 0; j < 8; j++) {
        const r = h * (0.162 - j * 0.016) * (0.87 + R() * 0.32);
        this.put(Shape.Cone, x, y + h * (0.31 + j * 0.089), z, r, h * 0.254, r, tint.clone().multiplyScalar(0.78 + j * 0.054), -1, R() * 3);
        if (j < 6 && this.lod === 0)
          for (let a = 0; a < 4; a++) {
            const t = a * 1.57 + j * 2.5;
            this.put(Shape.Rock, x + Math.cos(t) * r * 0.57, y + h * (0.259 + j * 0.089), z + Math.sin(t) * r * 0.57, r * 0.73, r * 0.49, r * 0.39, tint.clone().multiplyScalar(0.83 + R() * 0.41), -1, -t, -0.36);
          }
        else if (j < 6) for (let a = 0; a < 4; a++) R();
      }
    } else {
      for (let j = 0; j < 7; j++) this.put(Shape.Blob, x + h * 0.18 * Math.sin(j * 2.4), y + h * (0.63 + R() * 0.25), z + h * 0.18 * Math.cos(j * 2.4), h * 0.234, h * 0.28, h * 0.223, new THREE.Color(leaf).multiplyScalar(0.73 + R() * 0.53));
    }
  }

  /** A flat or upright quad, batched by colour and layer (GPT `quad`, drawn double-sided). */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, colour: string, layer: number = -1): void {
    const key = `${colour}:${layer}`;
    let q = this.quads.get(key);
    if (!q) this.quads.set(key, (q = { colour, layer, side: true, v: [] }));
    q.v.push(...a, ...b, ...c, ...a, ...c, ...d);
  }

  get triangles(): number {
    let n = 0;
    for (const q of this.quads.values()) n += q.v.length / 9;
    for (const [key, list] of this.groups) n += list.length * shapeTriangles(Number(key.split(':')[0]) as Shape, this.lod);
    return n;
  }

  /** Builds the collected shapes and quads into one group. */
  build(name = 'study', shadows = true): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    for (const q of this.quads.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(q.v, 3));
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, this.material(q.colour, q.layer, q.side));
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    const o = new THREE.Object3D();
    for (const [key, list] of this.groups) {
      const [g, layer] = key.split(':').map(Number) as [Shape, number];
      const mesh = new THREE.InstancedMesh(shapeGeometry(g, this.lod), this.material('#ffffff', layer), list.length);
      list.forEach((it, j) => {
        o.position.set(it.x, it.y, it.z);
        o.scale.set(it.w, it.h, it.d);
        o.rotation.set(it.rx, it.ry, it.rz);
        o.updateMatrix();
        mesh.setMatrixAt(j, o.matrix);
        mesh.setColorAt(j, it.c instanceof THREE.Color ? it.c : new THREE.Color(it.c));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = shadows && layer === -1 && list.length < 3000;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
    this.groups.clear();
    this.quads.clear();
    return group;
  }
}

function shapeTriangles(g: Shape, lod: Lod): number {
  const geo = shapeGeometry(g, lod);
  const n = (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
  geo.dispose();
  return n;
}

/**
 * GPT's village house (05A `house()`): a plastered block with a gable roof of two tilted slabs,
 * a gable infill, a chimney, a stone plinth, a door and windows with frames and shutters on the
 * street front. `k` is the side of the street (1 left, −1 right), `at` the point on the house's
 * centre line and `angle` the street heading (GPT convention: atan2(dx, −dz)).
 */
export function house(st: Study, at: Vec3, angle: number, k: number, w: number, h: number, depth = 7): void {
  const R = () => st.rand();
  const [x, y, z] = at;
  const roof = R() > 0.58 ? '#915945' : '#595c5a';
  const c = ['#eadbbd', '#d3b58c', '#eae4d5', '#c6b798'][Math.floor(R() * 4)]!;
  const part = (dx: number, dy: number, dz: number, ww: number, hh: number, ll: number, col: string, m = -1, r = 0) =>
    st.box(x + Math.cos(angle) * dx + Math.sin(angle) * dz, y + dy, z + Math.sin(angle) * dx - Math.cos(angle) * dz, ww, hh, ll, col, m, -angle, r);
  part(0, h / 2 - 0.23, 0, depth, h + 0.46, w, c, 0);
  for (const b of [-1, 1]) part(b * depth * 0.25, h + 0.69, 0, depth * 0.61, 0.29, w + 0.98, roof, 3, -b * 0.411);
  part(0, h + 0.128, 0, depth * 0.685, 1.19, w - 0.07, c, 0);
  part(0, h + 1.03, 0, depth * 0.245, 0.84, w - 0.09, c, 0);
  part(-k * depth * 0.24, h + 1.85, 1, 0.6, 2.22, 0.6, GPT.stone, 10);
  const edge = (-k * depth) / 2;
  part(edge, 0.27, 0, 0.095, 0.66, w, GPT.stone, 8);
  const shade = R() > 0.6 ? '#763c2c' : '#37564b';
  if (st.lod > 1) return;
  for (let a = -1; a <= 1; a++)
    for (let b = 0; b < Math.floor(h / 2.8); b++) {
      const u = a * w * 0.301, v = 1.63 + b * 2.76;
      if (!a && !b) {
        part(edge - k * 0.075, 1.15, 0, 0.18, 2.45, 1.39, GPT.wood, 1);
        continue;
      }
      part(edge - k * 0.028, v, u, 0.119, 1.46, 1.21, GPT.white);
      part(edge - k * 0.103, v, u, 0.071, 1.27, 1.036, '#334958');
      if (st.lod > 0) continue;
      part(edge - k * 0.16, v, u, 0.061, 1.27, 0.045, GPT.pale);
      part(edge - k * 0.16, v, u, 0.061, 0.05, 1.07, GPT.pale);
      for (const l of [-1, 1]) part(edge - k * 0.085, v, u + l * 0.838, 0.15, 1.39, 0.48, shade);
      part(edge - k * 0.16, v - 0.756, u, 0.29, 0.093, 1.36, GPT.pale);
    }
}

/**
 * GPT 05B `study()` surroundings: a 200 m grass plot (or a river with two banks for bridges),
 * river stones and 95 trees beyond 11 m from the road. The road runs along z through the origin.
 * The plot is 16 m deep (GPT: 1 m) so that the viewer frames the road, not the tree tops.
 */
export function plot05b(st: Study, opts: { river?: boolean; depthM?: number; clearZM?: number; trees?: number } = {}): void {
  const R = () => st.rand();
  const depth = opts.depthM ?? (opts.river ? 8 : 0.37);
  if (opts.river) {
    st.box(0, -depth - 0.09, 0, 200, 0.15, 40, '#438689', 70);
    for (const k of [-1, 1]) st.box(0, -depth / 2 - 0.06 - 8, k * 60, 200, depth + 16, 80, GPT.G, 9);
    for (let j = 0; j < (st.lod === 0 ? 140 : 40); j++) st.rock((R() - 0.5) * 110, -depth, R() * 37 - 18, R() * 0.65);
  } else st.box(0, -8.09, 0, 200, 16, 200, GPT.G, 9);
  if (st.lod > 1) return;
  const count = opts.trees ?? 95;
  for (let j = 0; j < count; j++) {
    const x = (R() < 0.5 ? -1 : 1) * (11 + R() * 62), z = R() * 150 - 75, h = 5 + R() * 10;
    if (opts.river && Math.abs(z) < 21) continue;
    if (opts.clearZM && Math.abs(z) < opts.clearZM) continue;
    if (st.lod === 1 && j % 3) continue;
    if (st.clear(x, z)) st.tree(x, z, h, j % 4 === 0, -0.09);
  }
}
