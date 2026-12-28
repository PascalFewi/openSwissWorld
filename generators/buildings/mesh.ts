/**
 * Triangle collector for buildings: geometry is written straight into one buffer per material and
 * handed to `MeshBatch` at the end, so a building is a handful of draw calls however many windows
 * it has. Every face is turned to point where the caller says (`facing`), so winding mistakes
 * cannot make faces invisible.
 *
 * Local frames (`Basis`): origin plus three unit axes. Walls use x = along the wall (to the right
 * seen from outside), y = up, z = out of the wall.
 */
import * as THREE from 'three';
import type { MeshBatch } from '../../core/geometry.ts';

export type P2 = [number, number];
export type P3 = [number, number, number];

export interface Basis {
  o: P3;
  x: P3;
  y: P3;
  z: P3;
}

export const UP: P3 = [0, 1, 0];
export const DOWN: P3 = [0, -1, 0];

export function add3(a: P3, b: P3): P3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
export function sub3(a: P3, b: P3): P3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
export function scale3(a: P3, s: number): P3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}
export function dot3(a: P3, b: P3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
export function cross3(a: P3, b: P3): P3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export function norm3(a: P3): P3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

/** World point of local coordinates (u, v, w) in a basis. */
export function at(b: Basis, u: number, v: number, w: number): P3 {
  return [
    b.o[0] + b.x[0] * u + b.y[0] * v + b.z[0] * w,
    b.o[1] + b.x[1] * u + b.y[1] * v + b.z[1] * w,
    b.o[2] + b.x[2] * u + b.y[2] * v + b.z[2] * w,
  ];
}

/** World direction of a local direction. */
export function dirOf(b: Basis, u: number, v: number, w: number): P3 {
  return [b.x[0] * u + b.y[0] * v + b.z[0] * w, b.x[1] * u + b.y[1] * v + b.z[1] * w, b.x[2] * u + b.y[2] * v + b.z[2] * w];
}

/** A basis standing at (x, y, z), its z axis pointing horizontally along `heading` (radians from +x towards +z). */
export function standing(x: number, y: number, z: number, heading = Math.PI / 2): Basis {
  const out: P3 = [Math.cos(heading), 0, Math.sin(heading)];
  // x = up × out keeps the frame right-handed: x × y = z.
  const right: P3 = [out[2], 0, -out[0]];
  return { o: [x, y, z], x: right, y: UP, z: out };
}

/** A basis moved to local point (u, v, w) of another one. */
export function shifted(b: Basis, u: number, v: number, w: number): Basis {
  return { ...b, o: at(b, u, v, w) };
}

interface Buffers {
  pos: number[];
  nor: number[];
  uv: number[];
}

const QUAD_UV: [P2, P2, P2, P2] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

export class Collector {
  private buffers = new Map<THREE.Material, Buffers>();
  triangles = 0;

  private target(m: THREE.Material): Buffers {
    let b = this.buffers.get(m);
    if (!b) {
      b = { pos: [], nor: [], uv: [] };
      this.buffers.set(m, b);
    }
    return b;
  }

  /** One triangle. With `facing`, it is turned so its normal points that way. */
  tri(m: THREE.Material, a: P3, b: P3, c: P3, facing?: P3, uv: [P2, P2, P2] = [[0, 0], [1, 0], [0, 1]]): void {
    let n = cross3(sub3(b, a), sub3(c, a));
    const area = Math.hypot(n[0], n[1], n[2]);
    if (!(area > 1e-9)) return;
    n = scale3(n, 1 / area);
    let p: P3[] = [a, b, c];
    let t: P2[] = [...uv];
    if (facing && dot3(n, facing) < 0) {
      p = [a, c, b];
      t = [uv[0], uv[2], uv[1]];
      n = scale3(n, -1);
    }
    const buf = this.target(m);
    for (let i = 0; i < 3; i++) {
      buf.pos.push(p[i]![0], p[i]![1], p[i]![2]);
      buf.nor.push(n[0], n[1], n[2]);
      buf.uv.push(t[i]![0], t[i]![1]);
    }
    this.triangles++;
  }

  /** A quad a-b-c-d (in order around its edge). UVs default to the unit square (trim cells). */
  quad(m: THREE.Material, a: P3, b: P3, c: P3, d: P3, facing?: P3, uv: [P2, P2, P2, P2] = QUAD_UV): void {
    const f = facing ?? cross3(sub3(b, a), sub3(c, a));
    this.tri(m, a, b, c, f, [uv[0], uv[1], uv[2]]);
    this.tri(m, a, c, d, f, [uv[0], uv[2], uv[3]]);
  }

  /** A flat rectangle in a basis plane at depth w, facing +z of the basis. */
  panel(m: THREE.Material, b: Basis, u: number, v: number, w: number, width: number, height: number, uv: [P2, P2, P2, P2] = QUAD_UV): void {
    const u0 = u - width / 2, u1 = u + width / 2, v0 = v - height / 2, v1 = v + height / 2;
    this.quad(m, at(b, u0, v0, w), at(b, u1, v0, w), at(b, u1, v1, w), at(b, u0, v1, w), b.z, uv);
  }

  /**
   * A box with centre (u, v, w) and size (su, sv, sw) in a basis. `skip` leaves out faces that are
   * never seen (for example the back of a strip lying on a wall): any of 'x-', 'x+', 'y-', 'y+', 'z-', 'z+'.
   */
  box(m: THREE.Material, b: Basis, u: number, v: number, w: number, su: number, sv: number, sw: number, skip: string[] = []): void {
    if (!(su > 0 && sv > 0 && sw > 0)) return;
    const hu = su / 2, hv = sv / 2, hw = sw / 2;
    const p = (i: number, j: number, k: number) => at(b, u + i * hu, v + j * hv, w + k * hw);
    const faces: Array<[string, P3, P3[]]> = [
      ['z+', b.z, [p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)]],
      ['z-', scale3(b.z, -1), [p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1)]],
      ['x+', b.x, [p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1)]],
      ['x-', scale3(b.x, -1), [p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1)]],
      ['y+', b.y, [p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)]],
      ['y-', scale3(b.y, -1), [p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1)]],
    ];
    for (const [name, facing, q] of faces) if (!skip.includes(name)) this.quad(m, q[0]!, q[1]!, q[2]!, q[3]!, facing);
  }

  /** A beam between two world points, square section of size `t`, rolled so one side faces `side`. */
  beam(m: THREE.Material, a: P3, c: P3, t: number, side: P3 = UP, skip: string[] = []): void {
    const axis = sub3(c, a);
    const len = Math.hypot(axis[0], axis[1], axis[2]);
    if (len < 1e-6) return;
    const x = scale3(axis, 1 / len);
    let z = sub3(side, scale3(x, dot3(side, x)));
    if (Math.hypot(z[0], z[1], z[2]) < 1e-6) z = Math.abs(x[1]) < 0.9 ? cross3(x, UP) : cross3(x, [1, 0, 0]);
    z = norm3(z);
    const y = cross3(z, x);
    const mid = scale3(add3(a, c), 0.5);
    this.box(m, { o: mid, x, y, z }, 0, 0, 0, len, t, t, skip);
  }

  /** A vertical prism (post, cylinder, cone frustum) standing on local point (u, v, w). */
  prism(m: THREE.Material, b: Basis, u: number, v: number, w: number, rBottom: number, rTop: number, height: number, sides: number, caps = true): void {
    const ring = (r: number, y: number) =>
      Array.from({ length: sides }, (_, i) => {
        const a = (i / sides) * Math.PI * 2;
        return at(b, u + Math.cos(a) * r, v + y, w + Math.sin(a) * r);
      });
    const lo = ring(rBottom, 0), hi = ring(rTop, height);
    const centre = at(b, u, v + height / 2, w);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const mid = scale3(add3(lo[i]!, lo[j]!), 0.5);
      const facing = sub3(mid, centre);
      if (rTop > 1e-4) this.quad(m, lo[i]!, lo[j]!, hi[j]!, hi[i]!, facing);
      else this.tri(m, lo[i]!, lo[j]!, hi[0]!, facing);
    }
    if (caps) {
      for (let i = 1; i < sides - 1; i++) {
        this.tri(m, lo[0]!, lo[i]!, lo[i + 1]!, scale3(b.y, -1));
        if (rTop > 1e-4) this.tri(m, hi[0]!, hi[i]!, hi[i + 1]!, b.y);
      }
    }
  }

  /** A pyramid (or cone with many sides) from a square or polygon base ring to an apex. */
  pyramid(m: THREE.Material, base: P3[], apex: P3): void {
    const c = scale3(base.reduce((s, p) => add3(s, p), [0, 0, 0] as P3), 1 / base.length);
    for (let i = 0; i < base.length; i++) {
      const a = base[i]!, b = base[(i + 1) % base.length]!;
      const mid = scale3(add3(a, b), 0.5);
      this.tri(m, a, b, apex, sub3(mid, c));
    }
  }

  /**
   * A flat polygon (with holes) lying in the u-v plane of a basis at depth w, facing `facing`
   * (default: the basis z). Points are (u, v). With `uvBox` [u0, v0, u1, v1] the texture spans that
   * rectangle (a trim on an arched opening); without, each triangle gets the unit triangle.
   */
  polygon(m: THREE.Material, b: Basis, contour: P2[], holes: P2[][] = [], w = 0, facing: P3 = b.z, uvBox?: [number, number, number, number]): void {
    if (contour.length < 3) return;
    const shape = contour.map(([x, y]) => new THREE.Vector2(x, y));
    const hs = holes.map((h) => h.map(([x, y]) => new THREE.Vector2(x, y)));
    const faces = THREE.ShapeUtils.triangulateShape(shape, hs);
    const all = [...contour, ...holes.flat()];
    for (const [i, j, k] of faces) {
      const a = all[i!]!, c = all[j!]!, d = all[k!]!;
      const uv = (q: P2): P2 => (uvBox ? [(q[0] - uvBox[0]) / (uvBox[2] - uvBox[0]), (q[1] - uvBox[1]) / (uvBox[3] - uvBox[1])] : [0, 0]);
      if (uvBox) this.tri(m, at(b, a[0], a[1], w), at(b, c[0], c[1], w), at(b, d[0], d[1], w), facing, [uv(a), uv(c), uv(d)]);
      else this.tri(m, at(b, a[0], a[1], w), at(b, c[0], c[1], w), at(b, d[0], d[1], w), facing);
    }
  }

  /** Adds an existing geometry (transformed). Used rarely: most parts are written directly. */
  geometry(m: THREE.Material, g: THREE.BufferGeometry, matrix: THREE.Matrix4): void {
    const src = g.index ? g.toNonIndexed() : g;
    const pos = src.getAttribute('position');
    const v = new THREE.Vector3();
    const pts: P3[] = [];
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(matrix);
      pts.push([v.x, v.y, v.z]);
    }
    for (let i = 0; i + 2 < pts.length; i += 3) this.tri(m, pts[i]!, pts[i + 1]!, pts[i + 2]!);
    if (src !== g) src.dispose();
  }

  /** All collected triangle positions (x y z per vertex), without consuming them. */
  positions(): Float32Array {
    const all: number[] = [];
    for (const b of this.buffers.values()) for (const v of b.pos) all.push(v);
    return new Float32Array(all);
  }

  /**
   * Every triangle collected so far, turned to face the other way, in one material: the inside of
   * a shell. Seen from inside, or through a side the shell leaves open, its walls then still stand
   * between the eye and whatever is attached to their outside.
   */
  inside(m: THREE.Material): Collector {
    const c = new Collector();
    const t = c.target(m);
    for (const b of this.buffers.values()) {
      for (let i = 0; i + 8 < b.pos.length; i += 9) {
        for (const k of [0, 2, 1]) {
          t.pos.push(b.pos[i + 3 * k]!, b.pos[i + 3 * k + 1]!, b.pos[i + 3 * k + 2]!);
          t.nor.push(-b.nor[i + 3 * k]!, -b.nor[i + 3 * k + 1]!, -b.nor[i + 3 * k + 2]!);
          const j = (i / 9) * 6 + 2 * k;
          t.uv.push(b.uv[j]!, b.uv[j + 1]!);
        }
        c.triangles++;
      }
    }
    return c;
  }

  /** Moves everything collected into the batch, one geometry per material. */
  flush(batch: MeshBatch): void {
    for (const [m, b] of this.buffers) {
      if (!b.pos.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      batch.add(g, m);
      g.dispose();
    }
    this.buffers.clear();
  }
}
