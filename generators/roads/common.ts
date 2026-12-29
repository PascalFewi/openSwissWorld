/**
 * Geometry kit shared by the road generators: a path with a running height, sweeps of
 * cross-sections along it, flat bands, boxes, and per-material sheets merged into few meshes.
 *
 * Conventions (as everywhere): metres, +Y up, x east, z south. Along a path, offsets are measured
 * to the left of the direction of travel (positive left, negative right), as in core `along()`.
 *
 * Every piece of geometry is pushed into a `Sheet` (one per material). A sheet is a plain list of
 * triangles; `Kit.build()` turns each sheet into one mesh through `MeshBatch`, so a whole road
 * stretch with markings, kerbs and walls is a handful of draw calls.
 */
import * as THREE from 'three';
import type { Anchor, BuildContext, Vec2 } from '../../core/generator.ts';
import { along, defaultAnchor, lineLength, MeshBatch } from '../../core/geometry.ts';
import type { Entry } from '../../core/catalogue.ts';
import { LAT_HI, LAT_LO, type RoadLook } from '../../core/materials.ts';

export type Vec3 = [number, number, number];

/** Section outline in (offset to the left, height). See `Sheet.sweep` for the winding. */
export type Section = Vec2[];

/** Paint and dark colours used for markings and small details. */
export const PAINT = {
  white: '#eeebdf',
  yellow: '#f2bd2c',
  blue: '#3a7fd0',
  red: '#c33326',
  dark: '#313d42',
} as const;

/** Station spacing along a path by level of detail, in metres. */
export const STEP: readonly number[] = [1, 2, 5, 16];

/** A polyline with a height profile: what every road generator draws along. */
export class Path {
  readonly points: Vec2[];
  readonly length: number;
  private rise: (s: number) => number;
  /** Optional ground plane: heights by world (x, z), so cross-sections lie on a graded slope. */
  private ground?: (x: number, z: number) => number;

  constructor(points: Vec2[], rise: (s: number) => number = () => 0, ground?: (x: number, z: number) => number) {
    this.points = points.length >= 2 ? points : [[0, 0], [1, 0]];
    this.length = Math.max(0.01, lineLength(this.points));
    this.ground = ground;
    this.rise = ground ? (s) => { const f = along(this.points, s); return ground(f.p[0], f.p[1]); } : rise;
  }

  /** A straight path of length `l` centred on (x, z), heading `yaw` (0 = +x, towards −z positive). */
  static straight(x: number, z: number, yaw: number, l: number, y0 = 0, y1 = y0): Path {
    const dx = Math.cos(yaw) * (l / 2), dz = -Math.sin(yaw) * (l / 2);
    return new Path([[x - dx, z - dz], [x + dx, z + dz]], (s) => y0 + ((y1 - y0) * s) / Math.max(l, 1e-6));
  }

  height(s: number): number {
    return this.rise(Math.min(this.length, Math.max(0, s)));
  }

  /** World point at distance s, offset o to the left, y above the path height. */
  at(s: number, o = 0, y = 0): Vec3 {
    const f = along(this.points, s);
    const x = f.p[0] + f.left[0] * o, z = f.p[1] + f.left[1] * o;
    return [x, (this.ground ? this.ground(x, z) : this.height(s)) + y, z];
  }

  /** Heading at s as a rotation about Y (three.js convention: 0 looks along +x). */
  yaw(s: number): number {
    const f = along(this.points, s);
    return Math.atan2(-f.dir[1], f.dir[0]);
  }

  /** The part between s0 and s1, shifted o to the left, as a new path with the same heights. */
  slice(s0: number, s1: number, o = 0, step = 2): Path {
    const a = Math.max(0, Math.min(s0, s1)), b = Math.min(this.length, Math.max(s0, s1));
    const n = Math.max(1, Math.ceil((b - a) / step));
    const pts: Vec2[] = [];
    for (let i = 0; i <= n; i++) {
      const p = this.at(a + ((b - a) * i) / n, o);
      pts.push([p[0], p[2]]);
    }
    return new Path(pts, (s) => this.height(a + s), this.ground);
  }

  /** Stations from s0 to s1, about `step` apart, always including both ends. */
  stations(s0: number, s1: number, step: number): number[] {
    const n = Math.max(1, Math.ceil(Math.abs(s1 - s0) / Math.max(step, 1e-3)));
    return Array.from({ length: n + 1 }, (_, i) => s0 + ((s1 - s0) * i) / n);
  }
}

/** Triangles for one material. */
export class Sheet {
  readonly positions: number[] = [];
  /** uv per vertex (0, 0 unless a band was drawn with a lateral coordinate). */
  readonly uvs: number[] = [];
  private hasUv = false;

  get triangles(): number {
    return this.positions.length / 9;
  }

  tri(a: Vec3, b: Vec3, c: Vec3, uv?: [number, number, number, number, number, number]): void {
    this.positions.push(...a, ...b, ...c);
    if (uv) {
      this.uvs.push(...uv);
      this.hasUv = true;
    } else this.uvs.push(0, 0, 0, 0, 0, 0);
  }

  /** Quad a-b-c-d; faces up when a→b runs along the path and d is to the left of a. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3): void {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  /** Quad a-b-c-d wound so that it faces up, whatever order the corners come in. */
  quadUp(a: Vec3, b: Vec3, c: Vec3, d: Vec3): void {
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    if (ny >= 0) this.quad(a, b, c, d);
    else this.quad(a, d, c, b);
  }

  /**
   * Sweeps a section along the path from s0 to s1. Each section edge p→q becomes a strip whose
   * face normal is (−Δheight, Δoffset) in the section plane: a flat edge with growing offset faces
   * up. For a closed solid list the outline as (right, low) → (right, high) → (left, high) →
   * (left, low), which `rect()` does. `caps` closes both ends of a closed section (convex only).
   */
  sweep(path: Path, section: Section, s0: number, s1: number, step: number, options: { closed?: boolean; caps?: boolean; uv?: boolean } = {}): void {
    const closed = options.closed ?? true;
    const stations = path.stations(s0, s1, step);
    const rows = stations.map((s) => section.map(([o, y]) => path.at(s, o, y)));
    const edges = closed ? section.length : section.length - 1;
    // `uv`: texture metres, u along the path and v around the section, so a kerb's stone runs
    // along the kerb on every face (a material with the `uv` projection, `Materials.swept`).
    const around: number[] = [0];
    for (let e = 0; e < edges; e++) {
      const a = section[e]!, b = section[(e + 1) % section.length]!;
      around.push(around[e]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    for (let e = 0; e < edges; e++) {
      const p = e, q = (e + 1) % section.length;
      for (let i = 1; i < rows.length; i++) {
        const r0 = rows[i - 1]!, r1 = rows[i]!;
        if (options.uv) {
          const u0 = stations[i - 1]!, u1 = stations[i]!, v0 = around[e]!, v1 = around[e + 1]!;
          this.tri(r0[p]!, r1[p]!, r1[q]!, [u0, v0, u1, v0, u1, v1]);
          this.tri(r0[p]!, r1[q]!, r0[q]!, [u0, v0, u1, v1, u0, v1]);
        } else this.quad(r0[p]!, r1[p]!, r1[q]!, r0[q]!);
      }
    }
    if (closed && (options.caps ?? true) && section.length >= 3) {
      const first = rows[0]!, last = rows[rows.length - 1]!;
      // End caps: the section's own (offset, height) as uv.
      const c = (k: number): [number, number] => [section[k]![0], section[k]![1]];
      for (let k = 1; k < section.length - 1; k++) {
        this.tri(first[0]!, first[k]!, first[k + 1]!, options.uv ? [...c(0), ...c(k), ...c(k + 1)] : undefined);
        this.tri(last[0]!, last[k + 1]!, last[k]!, options.uv ? [...c(0), ...c(k + 1), ...c(k)] : undefined);
      }
    }
  }

  /** A flat band between offsets `from` and `to` (any order), lifted y above the path. */
  band(path: Path, from: number, to: number, y: number, s0: number, s1: number, step: number, lateral: 'road' | 'spill' | false = false): void {
    const a = Math.min(from, to), b = Math.max(from, to);
    if (!lateral) {
      this.sweep(path, [[a, y], [b, y]], s0, s1, step, { closed: false });
      return;
    }
    // uv for the road shader (core/materials.ts): `road` = across the carriageway (half width in
    // 5 cm steps + fraction across) and the distance along; `spill` = −(1 + metres from the edge
    // nearer the path's centre line), for verges that blend into the road's dust and gravel.
    let ua: number, ub: number;
    if (lateral === 'road') {
      const k = Math.max(1, Math.round(((b - a) / 2) * 20));
      ua = k + LAT_LO;
      ub = k + LAT_HI;
    } else {
      const inner = Math.abs(a) < Math.abs(b) ? a : b;
      ua = -(1 + Math.abs(a - inner));
      ub = -(1 + Math.abs(b - inner));
    }
    const st = path.stations(s0, s1, step);
    for (let i = 1; i < st.length; i++) {
      const t0 = st[i - 1]!, t1 = st[i]!;
      const A0 = path.at(t0, a, y), A1 = path.at(t1, a, y), B0 = path.at(t0, b, y), B1 = path.at(t1, b, y);
      this.tri(A0, A1, B1, [ua, t0, ua, t1, ub, t1]);
      this.tri(A0, B1, B0, [ua, t0, ub, t1, ub, t0]);
    }
  }

  /** A box of size along × across × high, its base centred at offset o, s on the path. */
  block(path: Path, s: number, o: number, y: number, alongM: number, acrossM: number, highM: number): void {
    const p = path.at(s, o, 0);
    this.box(p[0], p[1] + y, p[2], alongM, highM, acrossM, path.yaw(s));
  }

  /** A box with its base centred at (x, y, z), `w` along the heading `yaw`, `d` across. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0): void {
    const p = Path.straight(x, z, yaw, w, y, y);
    this.sweep(p, rect(-d / 2, d / 2, 0, h), 0, p.length, p.length);
  }

  /** A beam from a to b (world points) with a square section of size t. Vertical section planes. */
  beam(a: Vec3, b: Vec3, t: number): void {
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (l < 1e-4) {
      // Vertical member: a box standing on the lower end.
      const lo = a[1] < b[1] ? a : b;
      this.box(lo[0], lo[1], lo[2], t, Math.abs(b[1] - a[1]), t);
      return;
    }
    const path = new Path([[a[0], a[2]], [b[0], b[2]]], (s) => a[1] + ((b[1] - a[1]) * s) / l);
    this.sweep(path, rect(-t / 2, t / 2, -t / 2, t / 2), 0, l, l);
  }

  /** An upright quad facing the direction of travel's left side, between two world points. */
  panel(a: Vec3, b: Vec3, bottom: number, top: number): void {
    this.quad([a[0], a[1] + bottom, a[2]], [b[0], b[1] + bottom, b[2]], [b[0], b[1] + top, b[2]], [a[0], a[1] + top, a[2]]);
    this.quad([a[0], a[1] + bottom, a[2]], [a[0], a[1] + top, a[2]], [b[0], b[1] + top, b[2]], [b[0], b[1] + bottom, b[2]]);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    if (this.hasUv) {
      // Triangles pushed straight into `positions` have no uv: pad them.
      const uv = new Float32Array((this.positions.length / 3) * 2);
      uv.set(this.uvs.slice(0, uv.length));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    g.computeVertexNormals();
    return g;
  }
}

/** Closed rectangle section between offsets o0..o1 and heights y0..y1, wound outwards. */
export function rect(o0: number, o1: number, y0: number, y1: number): Section {
  const a = Math.min(o0, o1), b = Math.max(o0, o1);
  return [[a, y0], [a, y1], [b, y1], [b, y0]];
}

/** Closed trapezoid section: bottom from a0..a1, top from b0..b1. */
export function trapezoid(a0: number, a1: number, b0: number, b1: number, y0: number, y1: number): Section {
  return [[a0, y0], [b0, y1], [b1, y1], [a1, y0]];
}

/** Sheets keyed by material, built into one group with one mesh per material. */
export class Kit {
  private sheets = new Map<THREE.Material, Sheet>();

  sheet(material: THREE.Material): Sheet {
    let s = this.sheets.get(material);
    if (!s) this.sheets.set(material, (s = new Sheet()));
    return s;
  }

  get triangles(): number {
    let n = 0;
    for (const s of this.sheets.values()) n += s.triangles;
    return n;
  }

  build(name: string, shadows = true): THREE.Group {
    const batch = new MeshBatch();
    for (const [material, sheet] of this.sheets) if (sheet.triangles) batch.add(sheet.geometry(), material);
    this.sheets.clear();
    return batch.build(name, shadows);
  }
}

/** Material helpers bound to one build context. */
export class Materials {
  private ctx: BuildContext;

  constructor(ctx: BuildContext) {
    this.ctx = ctx;
  }

  /** A library material, tinted; `top` projection for horizontal surfaces. */
  lib(materialId: string | null, colour?: string, top = false, scale?: number): THREE.Material {
    return this.ctx.materials.surface(materialId, { tint: colour, seed: this.ctx.seed, projection: top ? 'top' : 'box', ...(scale ? { scale } : {}) });
  }

  /** A library material mapped by the geometry's uv in metres (`Sheet.sweep(…, { uv: true })`). */
  swept(materialId: string | null, colour?: string): THREE.Material {
    return this.ctx.materials.surface(materialId, { tint: colour, seed: this.ctx.seed, projection: 'uv' });
  }

  /** Paint and plain colours (markings, steel, dark openings). */
  plain(colour: string, roughness = 0.7, metalness = 0): THREE.Material {
    return this.ctx.materials.plain(colour, { roughness, metalness });
  }

  /** True when the texture library (and with it the road shader) is there. */
  get textured(): boolean {
    return this.ctx.materials.textured;
  }

  /** Road markings: the paint, worn (core/materials.ts `worn`). */
  paint(colour: string, roughness = 0.6): THREE.Material {
    return this.ctx.materials.plain(colour, { roughness, worn: PAINT_WEAR });
  }

  /**
   * The material of a surface entry (road, ground, water), or the fallback when missing. Road
   * surfaces get the road shader (`roadLook`); `ragged` lets the verge show through a crumbling
   * edge (roads without a kerb).
   */
  surface(surfaceId: string | undefined, fallbackMaterial = 'materials/road/asphalt', fallbackColour?: string, tint?: string, scale?: number, ragged = false): THREE.Material {
    const s = surfaceId ? this.ctx.catalogue.entries.get(surfaceId) : undefined;
    const material = (s?.material as string | undefined) ?? fallbackMaterial;
    const colour = tint ?? (s?.colour as string | undefined) ?? fallbackColour;
    const road = roadLook(s, ragged);
    return this.ctx.materials.surface(material, {
      tint: colour,
      seed: this.ctx.seed,
      projection: 'top',
      scale: scale ?? (Number(s?.scale) || 1),
      roughness: s?.roughness as number | undefined,
      // GPT's road shader used the detail normals at 0.55 strength; scanned materials carry
      // their own relief and keep more of it.
      relief: SCANNED.test(material) ? 0.9 : 0.55,
      ...(road ? { road } : {}),
    });
  }

  /** A part described as { material, colour } in a YAML entry. */
  part(spec: { material?: string; colour?: string } | undefined, fallbackMaterial: string | null, fallbackColour: string, top = false): THREE.Material {
    return this.lib(spec?.material ?? fallbackMaterial, spec?.colour ?? fallbackColour, top);
  }
}

/** Scanned library materials (tools/materials/cc0.json): their relief is kept stronger. */
const SCANNED = /materials\/road\/(asphalt-aggregate|granite-setts|gravel-road|dirt-path)$/;

/** Share of the paint of markings that is worn off (0–1). */
export const PAINT_WEAR = 0.3;

/**
 * The road shader's parameters from a `road-surface` entry (null for other surfaces): its group
 * gives the kind, its `shading` the amounts (wear, age, dust; cracks and patches per 100 m²; a
 * paving pattern gives dirty joints). Old asphalt without mapped cracks or patches still gets a
 * few, by its age.
 */
export function roadLook(s: Entry | undefined, ragged = false): RoadLook | null {
  if (!s || s.kind !== 'road-surface') return null;
  const group = String(s.group ?? '');
  const kind = group === 'asphalt' ? 0 : group === 'paving' ? 1 : group === 'unbound' || group === 'grass' ? 2 : group === 'concrete' ? 3 : -1;
  if (kind < 0) return null;
  const sh = (s.shading as Record<string, unknown> | undefined) ?? {};
  const n = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const age = n(sh.age, kind === 0 ? 0.3 : 0.2);
  const per = (v: unknown) => n((v as { per100m2?: number } | undefined)?.per100m2, 0);
  const r2 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
  return {
    kind,
    wear: r2(n(sh.wear, kind === 2 ? 0.5 : 0.25)),
    age: r2(age),
    dust: r2(n(sh.dust, 0.3)),
    cracks: r2(kind === 0 ? Math.max(per(sh.cracks) / 20, age > 0.3 ? (age - 0.3) * 0.7 : 0) : 0),
    patches: r2(kind === 0 ? Math.max(per(sh.patches) / 40, age * 0.35) : 0),
    joints: r2(kind === 1 ? 0.7 : 0),
    ragged: ragged && kind !== 1,
  };
}

/** The line a road generator draws along: the mapped one, or the showroom S-curve. */
export function lineOf(ctx: BuildContext, entry: Entry, gradePct = 0): { path: Path; mapped: boolean } {
  const anchor: Anchor | undefined = ctx.anchor;
  if (anchor && (anchor.type === 'line' || anchor.type === 'path')) return { path: new Path(anchor.points), mapped: true };
  const scale = Number(entry.previewScale) || 1;
  const line = defaultAnchor('line', scale) as Extract<Anchor, { type: 'line' }>;
  const total = lineLength(line.points);
  // Showroom only: an illustrated grade, centred so the stretch stays near y = 0.
  return { path: new Path(line.points, (s) => ((s - total / 2) * gradePct) / 100), mapped: false };
}

/** Point and heading of a point anchor, or the origin facing −Z. */
export function pointOf(ctx: BuildContext): { at: Vec2; yaw: number } {
  const a = ctx.anchor;
  if (a && a.type === 'point') return { at: a.at, yaw: ((a.heading ?? 0) * Math.PI) / 180 };
  return { at: [0, 0], yaw: 0 };
}

/** Builds a referenced entry if it exists; other domains may not have created it yet. */
export function tryBuild(ctx: BuildContext, id: string | undefined, options: Parameters<BuildContext['build']>[1] = {}): THREE.Object3D | null {
  if (!id || !ctx.catalogue.has(id)) return null;
  return ctx.build(id, options).object;
}

/** Size of a group for framing the camera. */
export function sizeOf(object: THREE.Object3D): { width: number; depth: number; height: number } {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return { width: 10, depth: 10, height: 2 };
  return { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: Math.max(0.5, box.max.y - box.min.y) };
}

/** Reads a number field with a default. */
export function num(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
