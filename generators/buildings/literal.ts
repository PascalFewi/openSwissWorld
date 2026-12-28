/**
 * Measured buildings (variant C): the literal swissBUILDINGS3D mesh, dressed by the same rules and
 * parts as every other building. The Explorer's default (stage 3d; `#buildings=generated` shows
 * the generated buildings instead).
 *
 * 1. The measured triangles are split by their normals: walls (nearly vertical), roofs (facing
 *    up), undersides (dropped).
 * 2. Wall triangles in one plane (normal within WALL_DEG, plane within WALL_GAP_M) form a facet;
 *    a facet splits into walls where it has gaps along the plane. Each wall gets its top and
 *    bottom line from the triangles (gables, steps, dormer cheeks are kept as measured) and
 *    becomes a `Wall` like those of the shell generator, so the facade layout, the openings
 *    (holes cut into the wall at LOD 0, sills, shutters, flower boxes), doors and shop fronts,
 *    balconies, plinth and ornament are the ones every building uses.
 * 3. A wall standing on a roof of the same building (an upper setback, a dormer) or starting
 *    more than RAISED_M above the building's base (the measured walls of a building reach below
 *    the ground) keeps its measured bottom; the others reach into the ground. A wall is a party
 *    wall when at least half of it runs along the footprint edges the pipeline lists as shared.
 *    Openings above the measured top line are dropped, and so are openings too close to the
 *    terrain along the wall (the real ground, sampled just outside it; the measured wall reaches
 *    below the ground): a window whose sill is less than SILL_M above the highest ground under
 *    it (if enough of it stays above, its sill is raised instead), a door, gate, garage or shop front whose bottom would be buried. Those stand at ground
 *    level: lifted onto the terrain by up to DOOR_LIFT_M, dropped if more is needed or if the
 *    ground falls away too far below them (doors get steps down to it). The ground floor stands
 *    on the highest terrain along the walls, up to FLOOR_LIFT_M above the lowest (a raised ground
 *    floor over a plinth); on steeper ground the storeys count from the lowest point.
 * 4. Roofs: the measured triangles in the type's roof cover. Where the mesh has its own overhang
 *    (undersides above the ground), the undersides are the soffit and the edge strips (wall
 *    triangles too low to be a wall, MIN_WALL_HEIGHT_M) the fascia. Otherwise the lowest edge of
 *    each pitched plane (the eave) is pushed out by the type's overhang along the slope, with
 *    soffit and fascia. Chimneys from the type's kit stand on the measured roof.
 *
 * The rules are the same for every building; nothing depends on a place.
 */
import * as THREE from 'three';
import type { Built, Generator } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { rng, seedFor } from '../../core/random.ts';
import { LEAN_WINDOWS, measuredRoofColour, resolveItems } from './building.ts';
import { finishFor, materialsFor } from './finish.ts';
import { applyGptShellLook, type GptRef } from './gpt/index.ts';
import { buildOrnament, buildShopSigns, buildWallKit, matches as kitMatches, usable as kitUsable } from './kit.ts';
import { isOpenWall, layoutFacades } from './layout.ts';
import { aerialwayPortal, buildMouth, buildPlatform, buildPortal, buildWheelFrame, clearPortal, clearStation, mouthHood, platformDepth, platformFloor, platformWall, platformY, portalOutline, shopFronts, stationEnd, towerDetails, towerWalls, type StationEnd } from './literal-functions.ts';
import { at, Collector, type Basis, type P2, type P3 } from './mesh.ts';
import { andConvex, clipBox, coverage, coveredShare, emit, faceOf, minusConvex, planeBasis, type FaceVertex } from './literal-faces.ts';
import { floorY, storeyHeight } from './shell.ts';
import type { Layout } from './layout.ts';
import type { Materials } from './finish.ts';
import { num, str } from './parts/common.ts';
import { partParams, type PartEnv } from './parts/common.ts';
import { balconyPart } from './parts/balcony.ts';
import { doorPart, flowerBox, isArched, outline, shutterPart, splayOf, windowPart, type Spot } from './parts/openings.ts';
import { chimneyPart } from './parts/roof-parts.ts';
import { clipRect } from './polygon.ts';
import { overhangOf } from './roof.ts';
import { fromST } from './roof-model.ts';
import { assignRoles, measuredStoreys, shellFromAnchor, topMinOver, type Wall } from './shell.ts';
import type { BuildingSpec } from './spec.ts';
import { buildPlinth, cellsOf } from './walls.ts';

/**
 * Facet grouping: normals within WALL_DEG, planes within WALL_GAP_M; spans split at gaps over
 * SPAN_GAP_M (stage 3 only: in stages 1 and 2 all of a plane's pieces are one facade).
 */
const WALL_DEG = 4;
const WALL_GAP_M = 0.05;
const SPAN_GAP_M = 0.3;
/** Walls shorter than this are drawn but get no openings or kit. */
const MIN_WALL_M = 1.0;
/** Normal y component: above ROOF_NY a roof, below −ROOF_NY an underside, else a wall. */
const ROOF_NY = 0.35;
/** A wall is at least this tall where it is measured; lower strips are roof edges (fascia). */
const MIN_WALL_HEIGHT_M = 0.5;
/** A wall whose measured bottom is everywhere this far above the base stands on the building. */
const RAISED_M = 1.0;
/** A window's sill is at least this far above the terrain under it. */
export const SILL_M = 1.0;
/**
 * A window too low keeps its head and gets its sill raised to SILL_M above the terrain if at least
 * KEEP_FRACTION of its height (and KEEP_M) remains; otherwise it is not placed. (The types' ground
 * floor sills are 0.7 to 0.9 m: without the raise no ground floor would keep a window.)
 */
const KEEP_FRACTION = 0.6;
const KEEP_M = 0.6;
/** Doors, shop fronts: lifted onto the terrain by up to DOOR_LIFT_M; at most DOOR_STEP_M (doors, with steps) or SHOP_STEP_M above it. */
const DOOR_LIFT_M = 0.5;
const DOOR_STEP_M = 1.0;
const SHOP_STEP_M = 0.6;
/** Gates and garage doors: at most this above the terrain (no steps). */
const GATE_STEP_M = 0.3;
/** Stage 3: the narrowest gate added to a gated type that has none (m). */
const GATE_MIN_W_M = 2;
const STEP_RISE_M = 0.17;
/** The ground floor stands on the highest terrain along the walls, up to this above the lowest. */
const FLOOR_LIFT_M = 1.0;
/** Stages 1 and 2: the main eave is the highest level that carries this share of the level wall tops. */
const MAIN_EAVE_SHARE = 0.3;
/** Stage 2: a window under a roof line or gable edge is shortened to fit, down to this height. */
export const CLIP_MIN_M = 0.6;
/** Stage 2: mullions and transoms of a glass curtain wall (flat strips). */
const MULLION_M = 0.08;
const SPANDREL_M = 0.9;
/** Stage 3: the measured triangles under an opening (and its surround) must share one plane. */
const PLANE_TOL_M = 0.005;
/** Stage 3: what is cut as a 3D hole. */
const CUT_KINDS = new Set(['window', 'ribbon', 'shop', 'door', 'gate', 'garage', 'belfry']);
/** Stage 3 portal: the wall's own faces cover the hole (share), on one plane within PORTAL_TOL_M. */
const PORTAL_COVER = 0.98;
const PORTAL_TOL_M = 0.05;
/** Stage 3 canopy: the run of the platform wall it needs, flat within CANOPY_TOL_M. */
const CANOPY_MIN_M = 6;
const CANOPY_TOL_M = 0.05;
/** How far the canopy may come down where the measured face ends below its storey height. */
const CANOPY_DROP_M = 0.8;
/** Bell openings: louvres this far back in the wall. */
const BELFRY_RECESS_M = 0.3;
/** Stage 3 LOD rule: shutters and flower boxes in 3D up to this distance, flat quads beyond (to 60 m). */
export const NEAR_M = 30;
export const NEAR_PARTS = 'osw-near';
export const MID_PARTS = 'osw-mid';
/**
 * The shell's inside: every drawn face of the measured shell once more, facing in, wherever parts
 * are attached to its outside (stage 3). The measured walls are one-sided and a mesh leaves party
 * walls open, so from inside a building, or through such an open side, the walls were culled and
 * the sills, hoods, reveals and rods on their outside floated in the air. No shadows of its own
 * (it lies on the shell, which casts them).
 */
export const LINING = 'osw-lining';
/** Stage 3: a hole is cut only where the facade's own triangles cover all of it and a jamb of
 *  JAMB_M all round (coverage() forgives seams up to 0.1 m; a hole over such a seam, or one
 *  ending on the facade's edge, would open the face next to it). */
const HOLE_COVER = 0.999;
const JAMB_M = 0.1;
/** Stage 3: around an opening, the face its surround, sill and hood stand on. */
const SURROUND_M = 0.3;
/** Stage 3: a balcony's back may follow a face bending by this much. */
const BALCONY_TOL_M = 0.03;

const meshes = new Map<string, Float32Array>();
/** Triangles (x y z per vertex, relative to the placement) of a building, by key. */
export function setLiteralMesh(key: string, tris: Float32Array): void {
  meshes.set(key, tris);
}
export function literalMesh(key: unknown): Float32Array | undefined {
  return typeof key === 'string' ? meshes.get(key) : undefined;
}
export function clearLiteralMeshes(): void {
  meshes.clear();
  grounds.clear();
}

/** Terrain around a building: heights (relative to the placement) at x0 + i·step, z0 + j·step, row j of nx. */
export interface LiteralGround {
  x0: number;
  z0: number;
  step: number;
  nx: number;
  nz: number;
  h: Float32Array;
}
const grounds = new Map<string, LiteralGround>();
export function setLiteralGround(key: string, ground: LiteralGround): void {
  grounds.set(key, ground);
}
/** A grid from world/out/<area>/ground.bin ([first, x0, z0, nx, nz] in meshes.json), relative to a placement at `at`. */
export function groundOf(entry: [number, number, number, number, number], data: Float32Array, at: readonly number[]): LiteralGround {
  const [first, x0, z0, nx, nz] = entry;
  const h = data.slice(first, first + nx * nz);
  for (let i = 0; i < h.length; i++) h[i] = h[i]! - at[1]!;
  return { x0: x0 - at[0]!, z0: z0 - at[2]!, step: 1, nx, nz, h };
}
export function literalGround(key: unknown): LiteralGround | undefined {
  return typeof key === 'string' ? grounds.get(key) : undefined;
}

/** Bilinear terrain height at (x, z); clamped to the grid. */
export function groundSampler(g: LiteralGround): (x: number, z: number) => number {
  return (x, z) => {
    const fx = Math.max(0, Math.min(g.nx - 1.001, (x - g.x0) / g.step));
    const fz = Math.max(0, Math.min(g.nz - 1.001, (z - g.z0) / g.step));
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const h = (a: number, b: number) => g.h[b * g.nx + a]!;
    return (h(i, j) * (1 - tx) + h(i + 1, j) * tx) * (1 - tz) + (h(i, j + 1) * (1 - tx) + h(i + 1, j + 1) * tx) * tz;
  };
}

/** Lowest and highest terrain along a wall from u0 to u1, sampled 0.3 m outside it. */
function terrainAlong(w: Wall, u0: number, u1: number, groundAt: (x: number, z: number) => number): [number, number] {
  let lo = Infinity, hi = -Infinity;
  const n = Math.max(2, Math.ceil((u1 - u0) / 0.25));
  for (let k = 0; k <= n; k++) {
    const u = Math.max(0, Math.min(w.len, u0 + ((u1 - u0) * k) / n));
    const y = groundAt(w.a[0] + w.dir[0] * u + w.out[0] * 0.3, w.a[1] + w.dir[1] * u + w.out[1] * 0.3);
    lo = Math.min(lo, y);
    hi = Math.max(hi, y);
  }
  return [lo, hi];
}

interface Tri {
  v: [P3, P3, P3];
  n: P3;
}

export function trianglesOf(t: Float32Array): Tri[] {
  const out: Tri[] = [];
  for (let i = 0; i + 8 < t.length; i += 9) {
    const a: P3 = [t[i]!, t[i + 1]!, t[i + 2]!], b: P3 = [t[i + 3]!, t[i + 4]!, t[i + 5]!], c: P3 = [t[i + 6]!, t[i + 7]!, t[i + 8]!];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const n: P3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(n[0], n[1], n[2]);
    if (!(l > 1e-6)) continue;
    out.push({ v: [a, b, c], n: [n[0] / l, n[1] / l, n[2] / l] });
  }
  return out;
}

/** Lowest and highest point of a triangle (projected to u, y) on the vertical line at u. */
function rangeAt(pts: Array<[number, number]>, u: number): [number, number] | null {
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < 3; k++) {
    const [u0, y0] = pts[k]!, [u1, y1] = pts[(k + 1) % 3]!;
    if (u < Math.min(u0, u1) - 1e-6 || u > Math.max(u0, u1) + 1e-6) continue;
    const ys = Math.abs(u1 - u0) < 1e-6 ? [y0, y1] : [y0 + ((y1 - y0) * (u - u0)) / (u1 - u0)];
    for (const y of ys) {
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
  }
  return lo === Infinity ? null : [lo, hi];
}

/** Drops points that lie on the line through their neighbours. */
function simplify(line: Array<[number, number]>, tol = 0.03): Array<[number, number]> {
  if (line.length <= 2) return line;
  const out: Array<[number, number]> = [line[0]!];
  for (let i = 1; i + 1 < line.length; i++) {
    const a = out[out.length - 1]!, b = line[i]!, c = line[i + 1]!;
    const t = (b[0] - a[0]) / Math.max(1e-9, c[0] - a[0]);
    if (Math.abs(a[1] + (c[1] - a[1]) * t - b[1]) > tol) out.push(b);
  }
  out.push(line[line.length - 1]!);
  return out;
}

interface LiteralWall {
  wall: Wall;
  /** Measured bottom line (u, y), u from 0 to len. */
  bottom: Array<[number, number]>;
  /** Stands on a roof of the building (setback storey, dormer): keeps its measured bottom. */
  raised: boolean;
  /** Its measured triangles. */
  tris: Tri[];
}

function wallsFrom(tris: Tri[], roofAt: (x: number, z: number) => number | undefined, strips: Tri[], spanGap = SPAN_GAP_M): LiteralWall[] {
  const cos = Math.cos((WALL_DEG * Math.PI) / 180);
  const facets: Array<{ out: P2; c: number; tris: Tri[] }> = [];
  for (const t of tris) {
    const h = Math.hypot(t.n[0], t.n[2]);
    if (Math.abs(t.n[1]) >= ROOF_NY || h < 0.5) continue;
    const out: P2 = [t.n[0] / h, t.n[2] / h];
    const cx = (t.v[0][0] + t.v[1][0] + t.v[2][0]) / 3, cz = (t.v[0][2] + t.v[1][2] + t.v[2][2]) / 3;
    const f = facets.find((f) => f.out[0] * out[0] + f.out[1] * out[1] > cos && Math.abs(f.out[0] * cx + f.out[1] * cz - f.c) < WALL_GAP_M);
    if (f) f.tris.push(t);
    else facets.push({ out, c: out[0] * cx + out[1] * cz, tris: [t] });
  }
  const walls: LiteralWall[] = [];
  for (const f of facets) {
    const dir: P2 = [f.out[1], -f.out[0]];
    const proj = f.tris.map((t) => t.v.map((p) => [dir[0] * p[0] + dir[1] * p[2], p[1]] as [number, number]));
    const order = proj.map((p, i) => ({ i, u0: Math.min(p[0]![0], p[1]![0], p[2]![0]), u1: Math.max(p[0]![0], p[1]![0], p[2]![0]) })).sort((a, b) => a.u0 - b.u0);
    const spans: Array<{ u0: number; u1: number; idx: number[] }> = [];
    for (const o of order) {
      const last = spans[spans.length - 1];
      if (last && o.u0 <= last.u1 + spanGap) {
        last.u1 = Math.max(last.u1, o.u1);
        last.idx.push(o.i);
      } else spans.push({ u0: o.u0, u1: o.u1, idx: [o.i] });
    }
    for (const s of spans) {
      const len = s.u1 - s.u0;
      const reject = () => {
        for (const i of s.idx) strips.push(f.tris[i]!);
      };
      if (len < 0.3) {
        reject();
        continue;
      }
      // Stations: every triangle corner (just either side of it, so steps stay steps) and every
      // 0.5 m between, so the top and bottom lines follow the measured outline exactly.
      const at = new Set<number>();
      const n = Math.max(2, Math.ceil(len / 0.5));
      for (let k = 0; k <= n; k++) at.add(+((len * k) / n).toFixed(3));
      for (const i of s.idx) for (const q of proj[i]!) for (const d of [-0.005, 0.005]) at.add(+(q[0] - s.u0 + d).toFixed(3));
      const stations = [...at].map((u) => Math.min(len - 0.001, Math.max(0.001, u))).sort((x, y) => x - y);
      const top: Array<[number, number]> = [], bottom: Array<[number, number]> = [];
      for (const st of stations) {
        const u = s.u0 + st;
        let lo = Infinity, hi = -Infinity;
        for (const i of s.idx) {
          const r = rangeAt(proj[i]!, u);
          if (r) {
            lo = Math.min(lo, r[0]);
            hi = Math.max(hi, r[1]);
          }
        }
        // Too low to be a wall, or underground (below the building's lowest ground point).
        if (hi - lo < MIN_WALL_HEIGHT_M || hi < RAISED_M) continue;
        top.push([u - s.u0, hi]);
        bottom.push([u - s.u0, lo]);
      }
      if (top.length < 2) {
        reject();
        continue;
      }
      top[0]![0] = 0;
      bottom[0]![0] = 0;
      top[top.length - 1]![0] = len;
      bottom[bottom.length - 1]![0] = len;
      const a: P2 = [dir[0] * s.u0 + f.out[0] * f.c, dir[1] * s.u0 + f.out[1] * f.c];
      const b: P2 = [a[0] + dir[0] * len, a[1] + dir[1] * len];
      const t = simplify(top), bt = simplify(bottom);
      const hs = t.map((p) => p[1]);
      // Raised: a roof of the building lies just below the middle of its bottom, in front or behind.
      const mid = bt[Math.floor(bt.length / 2)]!;
      const mx = a[0] + dir[0] * mid[0], mz = a[1] + dir[1] * mid[0];
      const raised = Math.min(...bt.map((p) => p[1])) > RAISED_M || [0.4, -0.4].some((d) => {
        const y = roofAt(mx + f.out[0] * d, mz + f.out[1] * d);
        return y !== undefined && Math.abs(y - mid[1]) < 0.6 && mid[1] > RAISED_M;
      });
      walls.push({
        wall: {
          index: walls.length,
          a,
          b,
          len,
          dir,
          out: f.out,
          basis: { o: [a[0], 0, a[1]], x: [dir[0], 0, dir[1]], y: [0, 1, 0], z: [f.out[0], 0, f.out[1]] },
          top: t,
          topMin: Math.min(...hs),
          topMax: Math.max(...hs),
          gable: Math.max(...hs) - Math.min(...hs) > 0.6,
          reflexStart: false,
          reflexEnd: false,
          role: 'side',
          party: false,
        },
        bottom: bt,
        raised,
        tris: s.idx.map((i) => f.tris[i]!),
      });
    }
  }
  return walls;
}

/**
 * Inside the measured solid: a vertical ray from (x, y, z) crosses the surface an odd number of
 * times above it. (swissBUILDINGS3D shells are closed above the ground but some faces come twice:
 * crossings at the same height count once.)
 */
export function solidOf(tris: Tri[]): (x: number, y: number, z: number) => boolean {
  const CELL = 2;
  const cells = new Map<number, Tri[]>();
  const key = (i: number, j: number) => i * 100003 + j;
  for (const t of tris) {
    if (Math.abs(t.n[1]) < 1e-6) continue; // vertical faces never cross a vertical ray
    const xs = t.v.map((p) => p[0]), zs = t.v.map((p) => p[2]);
    for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++)
      for (let j = Math.floor(Math.min(...zs) / CELL); j <= Math.floor(Math.max(...zs) / CELL); j++) {
        const c = cells.get(key(i, j));
        if (c) c.push(t);
        else cells.set(key(i, j), [t]);
      }
  }
  return (x, y, z) => {
    // Off any shared edge or vertex.
    x += 1.37e-4;
    z += 2.11e-4;
    const ys: number[] = [];
    for (const t of cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const [a, b, c] = t.v;
      const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
      if (Math.abs(d) < 1e-12) continue;
      const l1 = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
      const l2 = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
      const l3 = 1 - l1 - l2;
      if (l1 < 0 || l2 < 0 || l3 < 0) continue;
      const h = l1 * a[1] + l2 * b[1] + l3 * c[1];
      if (h > y) ys.push(h);
    }
    ys.sort((p, q) => p - q);
    let n = 0;
    for (let i = 0; i < ys.length; i++) if (i === 0 || ys[i]! - ys[i - 1]! > 1e-3) n++;
    return n % 2 === 1;
  };
}

/** Highest value of a (u, y) line between u0 and u1. */
function maxOver(line: Array<[number, number]>, u0: number, u1: number): number {
  let best = -Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, ya] = line[i]!, [b, yb] = line[i + 1]!;
    if (b < u0 || a > u1) continue;
    const y = (u: number) => (b - a < 1e-9 ? Math.max(ya, yb) : ya + ((yb - ya) * (u - a)) / (b - a));
    best = Math.max(best, y(Math.max(a, u0)), y(Math.min(b, u1)));
  }
  return best === -Infinity ? 0 : best;
}

/** Height of the measured roof over (x, z): the highest roof triangle there. */
function roofSampler(roofs: Tri[]): (x: number, z: number) => number | undefined {
  return (x, z) => {
    let best: number | undefined;
    for (const t of roofs) {
      const [a, b, c] = t.v;
      const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
      if (Math.abs(d) < 1e-9) continue;
      const l1 = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
      const l2 = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
      const l3 = 1 - l1 - l2;
      if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
      const y = l1 * a[1] + l2 * b[1] + l3 * c[1];
      if (best === undefined || y > best) best = y;
    }
    return best;
  };
}

export function buildLiteral(spec: BuildingSpec, ctx: Parameters<Generator['build']>[1], ref: GptRef | undefined, mesh: Float32Array): Built {
  const anchor = ctx.anchor?.type === 'building' ? ctx.anchor : undefined;
  if (!anchor) throw new Error('literal building needs a building anchor');
  const shell = shellFromAnchor(spec, anchor, ctx.inputs);
  shell.baseY = 0;
  const finish = finishFor(spec, ctx.seed, ctx.materials, ctx.inputs);
  const gptRoof = ref ? applyGptShellLook(finish, ref, ctx.seed) : undefined;
  const measuredRoof = typeof ctx.inputs.roofColour === 'string' && /^#[0-9a-f]{6}$/i.test(ctx.inputs.roofColour) ? ctx.inputs.roofColour : undefined;
  if (gptRoof && measuredRoof) measuredRoofColour(finish.roof, new THREE.Color(measuredRoof));
  const mats = materialsFor(spec, finish, ctx.materials, ctx.inputs);
  if (gptRoof && typeof ctx.inputs.roofMaterial !== 'string') mats.roof = mats.surface(gptRoof, 'roof');

  const tris = trianglesOf(mesh);
  const roofs = tris.filter((t) => t.n[1] >= ROOF_NY);
  const roofAt = roofSampler(roofs);
  const strips: Tri[] = [];
  // Stages: the exact mesh (1), its texture rules (2, without a stage), the 3D details on the
  // exact faces (3, `literalStage: '3d'`, what the Explorer shows by default). `legacy` is the earlier dressing on wall frames (round
  // 3: portal, belfry, platform), kept but not shown.
  const asked = ctx.inputs.literalStage;
  const stage = asked === 'legacy' ? 'legacy' : asked === '3d' ? 'detail' : asked === 'exact' ? 'exact' : 'texture';
  const lits = wallsFrom(tris, roofAt, strips, stage === 'legacy' ? SPAN_GAP_M : Infinity);
  const inside = solidOf(tris);
  // The mesh's own overhang: undersides above the ground.
  const undersides = tris.filter((t) => t.n[1] <= -ROOF_NY && Math.min(t.v[0][1], t.v[1][1], t.v[2][1]) > 1);
  const walls = lits.map((l) => l.wall);
  const byWall = new Map(lits.map((l) => [l.wall, l]));
  const usable = lits.filter((l) => !l.raised && l.wall.len >= MIN_WALL_M).map((l) => l.wall);

  // Street front and party walls on the walls that stand on the ground.
  const listed = Array.isArray(anchor.partyWalls) ? anchor.partyWalls : undefined;
  let front = assignRoles(usable.length ? usable : walls, shell, spec.front, listed ? { ...ctx.inputs, partyWalls: undefined } : ctx.inputs);
  if (listed) {
    const fp = anchor.footprint;
    const shared = listed.map((i) => [fp[i], fp[(i + 1) % fp.length]]).filter((e): e is [P2, P2] => !!e[0] && !!e[1]);
    const onShared = (x: number, z: number) => shared.some(([a, b]) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
      return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < 0.4;
    });
    for (const w of usable) {
      const n = Math.max(2, Math.ceil(w.len / 0.5));
      let hits = 0;
      for (let k = 0; k <= n; k++) if (onShared(w.a[0] + w.dir[0] * (w.len * k) / n, w.a[1] + w.dir[1] * (w.len * k) / n)) hits++;
      w.party = hits / (n + 1) >= 0.5;
    }
  }
  for (const l of lits) if (l.raised || l.wall.len < MIN_WALL_M) l.wall.role = 'side';
  // Stage 3: a type with a barn gate or garage doors has them on the face toward the access road
  // (`frontBearingDeg`, from the nearest way); without one, on the longest ground face that is no
  // gable, party wall or raised wall.
  if (stage === 'detail' && gated(spec) && typeof ctx.inputs.frontBearingDeg !== 'number') {
    const face = usable.filter((w) => !w.gable && !w.party).sort((a, b) => b.len - a.len)[0];
    if (face) {
      front = face;
      for (const l of lits) {
        const w = l.wall;
        if (!l.raised && w.len >= MIN_WALL_M) w.role = w === face ? 'front' : w.out[0] * face.out[0] + w.out[1] * face.out[1] < -0.7 ? 'back' : 'side';
      }
    }
  }

  // Terrain along the walls (world/pipeline/literal.py). The ground floor stands on
  // its highest point (a raised ground floor over a plinth), up to FLOOR_LIFT_M; on steeper ground
  // the storeys count from the lowest point and the uphill windows are buried (dropped below).
  const ground = literalGround(ctx.inputs.literal);
  const groundAt = ground ? groundSampler(ground) : undefined;
  let lift = 0;
  if (groundAt) {
    let top = 0;
    for (const w of usable) if (!w.party) top = Math.max(top, terrainAlong(w, 0, w.len, groundAt)[1]);
    lift = Math.min(top, FLOOR_LIFT_M);
  }
  // Stages 1 and 2: storeys from the measured walls (ground floor to the main eave), not from the
  // footprint's lowest eave; the register's storey count only while its storeys stay full height.
  if (stage !== 'legacy') {
    const eave = mainEave(lits);
    if (eave !== undefined && eave - lift > 1.8) {
      const st = measuredStoreys(spec, eave - lift, typeof ctx.inputs.floors === 'number' ? ctx.inputs.floors : undefined);
      Object.assign(shell, { eave, floors: st.floors, storey: st.storey, groundStorey: st.ground });
    }
  }

  const decorated = walls.filter((w) => w.len >= MIN_WALL_M);
  const layout = layoutFacades(ctx.catalogue, shell, decorated, front, spec, rng(seedFor(ctx.seed, 'layout')), stage === 'legacy' ? {} : { clipTop: CLIP_MIN_M });
  // The layout counts from the lowest point (with the type's own sills); the whole facade then
  // moves up onto the raised ground floor.
  if (lift > 0) {
    for (const o of layout.openings) o.spot = { ...o.spot, y: o.spot.y + lift };
    layout.cuts = layout.cuts.map((c) => c + lift);
    shell.baseY = lift;
  }
  if (spec.walls.glazed) layout.openings = layout.openings.filter((o) => o.kind !== 'window' && o.kind !== 'ribbon');
  // Only openings inside the measured wall (not above its top line) and clear of the terrain.
  // Without a terrain grid the ground is taken as flat at the base (or the bottom of a raised wall).
  let droppedBySill = 0, buriedBySill = 0, raisedShops = 0;
  const windowW = layout.openings.find((q) => q.kind === 'window')?.spot.w ?? 1.0;
  const dropped: unknown[] = [];
  layout.openings = layout.openings.filter((o) => {
    const l = byWall.get(o.wall)!;
    const u0 = o.spot.u - o.spot.w / 2 - 0.1, u1 = o.spot.u + o.spot.w / 2 + 0.1;
    if (u0 < 0 || u1 > o.wall.len) return false;
    // Under the measured top line; in stages 1 and 2 a window crossing it is shortened to fit
    // (down to CLIP_MIN_M) instead of dropped.
    const underTop = () => {
      const room = topMinOver(o.wall, u0, u1) - 0.15 - o.spot.y;
      if (o.spot.h <= room) return true;
      if (stage === 'legacy' || (o.kind !== 'window' && o.kind !== 'ribbon') || room < CLIP_MIN_M) return false;
      o.spot = { ...o.spot, h: room };
      return true;
    };
    if (!underTop()) return false;
    const bottom = maxOver(l.bottom, u0, u1);
    const flat = Math.max(bottom, 0);
    const [lo, hi] = groundAt ? terrainAlong(o.wall, u0, u1, groundAt) : [flat, flat];
    const door = o.kind === 'door' || o.kind === 'gate' || o.kind === 'garage' || o.kind === 'shop';
    // On the measured wall (a raised wall ends at its measured bottom line).
    if (!door && o.spot.y < bottom + 0.3) return false;
    if (door) {
      if (l.raised) return false;
      const y = Math.max(o.spot.y, hi);
      if (y - o.spot.y > DOOR_LIFT_M || y - lo > (o.kind === 'door' ? DOOR_STEP_M : o.kind === 'shop' ? SHOP_STEP_M : GATE_STEP_M)) {
        // Stages 1 and 2: a shop front the step rule rejects (a sloping lane) becomes a ground-floor
        // window of the type's width instead: its sill SILL_M above the highest ground under it, its
        // head at the top of the ground storey; dropped if less than CLIP_MIN_M is left.
        if (stage === 'legacy' || o.kind !== 'shop') return false;
        const w = Math.min(o.spot.w, windowW);
        const [, top] = groundAt ? terrainAlong(o.wall, o.spot.u - w / 2 - 0.1, o.spot.u + w / 2 + 0.1, groundAt) : [flat, flat];
        const sill = Math.max(o.spot.y, top + SILL_M), head = floorY(shell, 1) - 0.35;
        if (head - sill < CLIP_MIN_M) return false;
        o.kind = 'window';
        o.spot = { ...o.spot, w, y: sill, h: head - sill };
        raisedShops++;
        return underTop();
      }
      if (y !== o.spot.y) o.spot = { ...o.spot, y };
      // Steps down to the terrain in front of the door.
      const steps = Math.round((y - lo) / STEP_RISE_M);
      if (o.kind === 'door' && steps > (Number(o.params.steps) || 0)) o.params = { ...o.params, steps };
    } else if (o.spot.y < hi + SILL_M) {
      const keep = o.spot.y + o.spot.h - (hi + SILL_M);
      if (keep < KEEP_M || keep < KEEP_FRACTION * o.spot.h) {
        droppedBySill++;
        if (o.spot.y + o.spot.h <= hi) buriedBySill++;
        if (ctx.inputs.debugEnvelope === true) dropped.push({ wall: o.wall.index, u: +o.spot.u.toFixed(1), y: +o.spot.y.toFixed(2), lo: +lo.toFixed(2), hi: +hi.toFixed(2), raised: l.raised, bottom: +Math.min(...l.bottom.map((b) => b[1])).toFixed(1), row: o.row });
        return false;
      }
      const y = hi + SILL_M;
      o.spot = { ...o.spot, y, h: o.spot.h - (y - o.spot.y) };
    }
    return underTop();
  });

  // Stage 3: a type with a barn gate or garage doors that has none left gets one large gate on the
  // ground storey, on the gate face first (front), then the other ground faces in the same order.
  let gateAdded = false;
  if (stage === 'detail' && gated(spec) && !layout.openings.some((o) => o.kind === 'gate' || o.kind === 'garage')) {
    const garage = spec.openings.ground === 'garage' && !spec.openings.gate && !spec.barn;
    const gp = garage ? partParams(ctx.catalogue, undefined, 'parts/building/door-garage') : partParams(ctx.catalogue, spec.openings.gate ?? (spec.barn?.gate ? { part: spec.barn.gate } : undefined), 'parts/building/door-barn-sliding');
    const toward = (w: Wall) => (front ? w.out[0] * front.out[0] + w.out[1] * front.out[1] : 0);
    const faces = usable.filter((w) => !w.party).sort((a, b) => (a === front ? -1 : b === front ? 1 : toward(b) - toward(a) || Number(a.gable) - Number(b.gable) || b.len - a.len));
    for (const w of faces) {
      const gw = Math.min(num(gp, 'widthM', 2.6), w.len - 1.2), gh = Math.min(num(gp, 'heightM', 2.6), storeyHeight(shell, 0) - 0.3);
      if (gw < GATE_MIN_W_M) continue;
      for (const u of [w.len / 2, gw / 2 + 0.6, w.len - gw / 2 - 0.6]) {
        const [lo, hi] = groundAt ? terrainAlong(w, u - gw / 2, u + gw / 2, groundAt) : [0, 0];
        const y = Math.max(shell.baseY, hi);
        if (y - lo > GATE_STEP_M || y - shell.baseY > DOOR_LIFT_M + FLOOR_LIFT_M) continue;
        if (y + gh > topMinOver(w, u - gw / 2, u + gw / 2) - 0.3) continue;
        const clear = (o: Layout['openings'][number]) => o.wall !== w || o.spot.u + o.spot.w / 2 < u - gw / 2 - 0.3 || o.spot.u - o.spot.w / 2 > u + gw / 2 + 0.3 || o.spot.y > y + gh + 0.3;
        if (layout.openings.some((o) => !clear(o) && o.kind === 'door')) continue;
        layout.openings = layout.openings.filter(clear);
        layout.openings.push({ wall: w, kind: garage ? 'garage' : 'gate', spot: { basis: w.basis, u, y, w: gw, h: gh }, params: gp, row: 0, shutters: false, flowerBox: false });
        gateAdded = true;
        break;
      }
      if (gateAdded) break;
    }
  }

  if (stage !== 'legacy') {
    if (stage !== 'exact') shopFronts(layout, usable, shell, ctx.inputs.shopFronts, partParams(ctx.catalogue, undefined, 'parts/building/shop-window'));
    // Stage 3: what the building does, on its measured faces: an aerialway station's end of the
    // line (a hall mouth the ropes enter, else an outdoor wheel frame), a church or chapel tower's
    // bell openings, a station's canopy.
    let fn: Functions = {};
    if (stage === 'detail') {
      const station = stationEnd(usable, shell, ctx.inputs, roofAt, groundAt);
      if (station) clearStation(layout, station, topMinOver(station.mouth?.wall ?? station.wall, station.mouth?.u0 ?? station.u - 1, station.mouth?.u1 ?? station.u + 1));
      let belfries = 0;
      if (spec.use.some((u) => u === 'church' || u === 'chapel')) {
        const tower = towerWalls(walls, shell);
        const quiet: PartEnv = { out: new Collector(), mats, lod: 3, rng: rng(seedFor(ctx.seed, 'tower')) };
        if (tower.length) belfries = towerDetails(quiet, layout, tower, layout.openings.find((o) => o.kind === 'window')?.params ?? {}, (w) => maxOver(byWall.get(w)!.bottom, 0, w.len), inside);
      }
      fn = { station, belfries, platform: platformWall(usable, ctx.inputs.railAt), groundAt, roofAt, gateAdded };
    }
    return buildFaces({ spec, ctx, stage, shell, mats, lits, strips, undersides: tris.filter((t) => t.n[1] <= -ROOF_NY), roofs, layout, droppedBySill, buriedBySill, raisedShops, terrain: !!ground, measured: tris.length, fn });
  }

  // Functions (literal-functions.ts): an aerialway station's portal, a measured tower's belfry.
  const portal = aerialwayPortal(usable, shell, ctx.inputs, roofAt, groundAt);
  if (portal) clearPortal(layout, portal);
  const shops = shopFronts(layout, usable, shell, ctx.inputs.shopFronts, partParams(ctx.catalogue, undefined, 'parts/building/shop-window'));
  const tower = towerWalls(walls, shell);

  const choose = rng(seedFor(ctx.seed, 'kit'));
  const resolved = resolveItems(spec.kit, choose);
  // A measured tower stands already: the type's kit tower is not added a second time.
  const kit = tower.length ? resolved.filter((i) => String(partParams(ctx.catalogue, i, i.part).element ?? '') !== 'tower') : resolved;
  const ornament = resolveItems(spec.ornament, choose);
  const overhang = undersides.length ? 0 : overhangOf(spec, shell, rng(seedFor(ctx.seed, 'overhang')), ctx.lod);

  const out = new Collector();
  // Study measurement (scripts/building-gaps.ts): the envelope (walls, roof, soffit, fascia) and
  // the outlines of the openings cut into it, collected separately.
  const shellOut = ctx.inputs.debugEnvelope === true ? new Collector() : null;
  const cuts: number[] = [];
  const env: PartEnv = { out, mats, lod: ctx.lod, rng: rng(seedFor(ctx.seed, 'shape')) };
  const holes = ctx.lod === 0 && !spec.openings.fake && !spec.walls.glazed;
  const belfries = tower.length ? towerDetails(env, layout, tower, layout.openings.find((o) => o.kind === 'window')?.params ?? {}, (w) => maxOver(byWall.get(w)!.bottom, 0, w.len), inside) : 0;

  // Walls: the measured outline (ground walls reach 0.5 m into the ground), material cells, holes.
  for (const l of lits) {
    const w = l.wall;
    const bottom: Array<[number, number]> = l.raised ? l.bottom : [[0, -0.5], [w.len, -0.5]];
    const contour: P2[] = [...bottom.map(([u, y]) => [u, y] as P2), ...[...w.top].reverse().map(([u, y]) => [u, y] as P2)];
    const holeList = holes
      ? layout.openings.filter((o) => o.wall === w && o.params.style !== 'sliding').map((o) => ({ poly: outline(o.spot, o.params, 10), u: o.spot.u, y: o.spot.y + o.spot.h / 2 }))
      : [];
    // The portal (every level of detail): each cell is drawn around it, left, right, below, above.
    const [pu0, py0] = portal?.wall === w ? portalOutline(portal)[0]! : [0, 0];
    const [pu1, py1] = portal?.wall === w ? portalOutline(portal)[2]! : [0, 0];
    for (const cell of cellsOf(w, shell, spec, layout, mats, ctx.lod)) {
      const pieces: Array<[number, number, number, number]> = portal?.wall === w
        ? [[cell.u0, Math.min(cell.u1, pu0), cell.y0, cell.y1], [Math.max(cell.u0, pu1), cell.u1, cell.y0, cell.y1], [Math.max(cell.u0, pu0), Math.min(cell.u1, pu1), cell.y0, Math.min(cell.y1, py0)], [Math.max(cell.u0, pu0), Math.min(cell.u1, pu1), Math.max(cell.y0, py1), cell.y1]]
        : [[cell.u0, cell.u1, cell.y0, cell.y1]];
      for (const [u0, u1, y0, y1] of pieces) {
        if (u1 - u0 < 1e-3 || y1 - y0 < 1e-3) continue;
        const poly = clipRect(contour, u0, u1, y0, y1);
        if (poly.length < 3) continue;
        const inside = holeList.filter((h) => h.u > u0 && h.u < u1 && h.y > y0 && h.y < y1).map((h) => h.poly);
        out.polygon(cell.material, w.basis, poly, inside);
        shellOut?.polygon(cell.material, w.basis, poly, inside);
      }
    }
    if (shellOut && portal?.wall === w) {
      const o = portalOutline(portal);
      for (let k = 0; k < 4; k++) cuts.push(...at(w.basis, o[k]![0], o[k]![1], 0), ...at(w.basis, o[(k + 1) % 4]![0], o[(k + 1) % 4]![1], 0));
    }
    if (shellOut)
      for (const h of holeList)
        for (let k = 0; k < h.poly.length; k++) {
          const a = h.poly[k]!, b = h.poly[(k + 1) % h.poly.length]!;
          cuts.push(...at(w.basis, a[0], a[1], 0), ...at(w.basis, b[0], b[1], 0));
        }
  }
  const grounded = usable;
  // The plinth reaches from the lowest ground to the (raised) ground floor.
  const plinth = spec.walls.plinth;
  buildPlinth(out, { ...shell, baseY: 0 }, grounded, layout, plinth ? { ...spec, walls: { ...spec.walls, plinth: { ...plinth, heightM: (plinth.heightM ?? 0.5) + shell.baseY } } } : spec, mats, ctx.lod);
  if (ctx.lod <= 2) {
    const lean = layout.windowCount > 60;
    for (const o of layout.openings) {
      if (o.kind === 'door' || o.kind === 'gate' || o.kind === 'garage') doorPart(env, o.params, o.spot, { hole: holes });
      else windowPart(env, o.params, o.spot, { hole: holes, shutters: o.shutters ? layout.shutterParams : null, flowerBox: o.flowerBox, lean });
    }
  }
  if (portal) buildPortal(env, portal, topMinOver(portal.wall, portal.u0, portal.u1));
  const platform = platformWall(usable, ctx.inputs.railAt);
  if (platform && ctx.lod <= 2) buildPlatform(env, platform, shell);

  // Roofs: measured planes; eaves pushed out by the overhang, with soffit and fascia.
  const thick = ctx.lod <= 1 && overhang > 0.05 ? spec.roof.thicknessM : 0;
  const soffit = spec.roof.soffit === 'timber' ? mats.timber : mats.plain(spec.roof.soffit, 0.85);
  const fascia = mats.plain(spec.roof.fascia, 0.8);
  // Measured overhang: undersides as soffit, edge strips as fascia.
  for (const t of undersides) {
    out.tri(soffit, t.v[0], t.v[1], t.v[2], [0, -1, 0]);
    shellOut?.tri(soffit, t.v[0], t.v[1], t.v[2], [0, -1, 0]);
  }
  for (const t of strips) {
    out.tri(fascia, t.v[0], t.v[1], t.v[2], t.n);
    shellOut?.tri(fascia, t.v[0], t.v[1], t.v[2], t.n);
  }
  const planes: Array<{ n: P3; d: number; tris: Tri[] }> = [];
  const pcos = Math.cos((3 * Math.PI) / 180);
  for (const t of roofs) {
    const d = t.n[0] * t.v[0][0] + t.n[1] * t.v[0][1] + t.n[2] * t.v[0][2];
    const p = planes.find((p) => p.n[0] * t.n[0] + p.n[1] * t.n[1] + p.n[2] * t.n[2] > pcos && Math.abs(p.d - d) < 0.2);
    if (p) p.tris.push(t);
    else planes.push({ n: t.n, d, tris: [t] });
  }
  for (const p of planes) {
    const h = Math.hypot(p.n[0], p.n[2]);
    const pitched = h > 0.1 && overhang > 0.05;
    const down: P2 = pitched ? [p.n[0] / h, p.n[2] / h] : [0, 0];
    const tan = pitched ? h / p.n[1] : 0;
    const ymin = Math.min(...p.tris.flatMap((t) => t.v.map((v) => v[1])));
    const eave = (v: P3) => pitched && v[1] < ymin + 0.08;
    const move = (v: P3): P3 => (eave(v) ? [v[0] + down[0] * overhang, v[1] - overhang * tan, v[2] + down[1] * overhang] : v);
    for (const t of p.tris) {
      const m = t.v.map(move) as [P3, P3, P3];
      out.tri(mats.roof, m[0], m[1], m[2], [0, 1, 0]);
      shellOut?.tri(mats.roof, m[0], m[1], m[2], [0, 1, 0]);
      if (!pitched || thick <= 0 || !t.v.some(eave)) continue;
      out.tri(soffit, [m[0][0], m[0][1] - thick, m[0][2]], [m[1][0], m[1][1] - thick, m[1][2]], [m[2][0], m[2][1] - thick, m[2][2]], [0, -1, 0]);
      shellOut?.tri(soffit, [m[0][0], m[0][1] - thick, m[0][2]], [m[1][0], m[1][1] - thick, m[1][2]], [m[2][0], m[2][1] - thick, m[2][2]], [0, -1, 0]);
      for (let k = 0; k < 3; k++) {
        const a = t.v[k]!, b = t.v[(k + 1) % 3]!;
        if (!eave(a) || !eave(b)) continue;
        const ma = m[k]!, mb = m[(k + 1) % 3]!;
        out.quad(fascia, [ma[0], ma[1] - thick - 0.04, ma[2]], [mb[0], mb[1] - thick - 0.04, mb[2]], [mb[0], mb[1] + 0.02, mb[2]], [ma[0], ma[1] + 0.02, ma[2]], [down[0], 0, down[1]]);
        shellOut?.quad(fascia, [ma[0], ma[1] - thick - 0.04, ma[2]], [mb[0], mb[1] - thick - 0.04, mb[2]], [mb[0], mb[1] + 0.02, mb[2]], [ma[0], ma[1] + 0.02, ma[2]], [down[0], 0, down[1]]);
      }
    }
  }

  // Kit: chimneys on the measured roof; balconies, stairs, canopies and ornament on the walls.
  if (ctx.lod <= 2 && shell.shape !== 'none' && shell.shape !== 'tower') {
    const m = shell.roof;
    const hs = (m.t1 - m.t0) / 2, hl = (m.s1 - m.s0) / 2, sc = (m.s0 + m.s1) / 2, tc = (m.t0 + m.t1) / 2;
    for (const item of kit) {
      const p = partParams(ctx.catalogue, item, item.part);
      if (String(p.element ?? '') !== 'chimney') continue;
      const count = typeof item.count === 'number' ? item.count : 1;
      let made = 0;
      for (const [f, g] of [[0.3, 0.22], [-0.35, -0.2], [0.05, 0.3], [-0.1, 0.12], [0.4, -0.25]] as P2[]) {
        if (made >= count) break;
        const pt = fromST(m, [sc + f * hl, tc + g * hs]);
        const y = roofAt(pt[0], pt[1]);
        if (y === undefined) continue;
        chimneyPart(env, p, pt[0], pt[1], y, Math.atan2(m.across[1], m.across[0]));
        made++;
      }
    }
  }
  const wallsForKit = grounded.filter((w) => w.len >= MIN_WALL_M);
  buildWallKit(env, ctx.catalogue, shell, wallsForKit, layout, spec, kit);
  buildOrnament(env, ctx.catalogue, shell, wallsForKit, layout, { ...spec, ornament });
  // Shops behind a POI carry the POI's own sign.
  buildShopSigns(env, { ...layout, openings: layout.openings.filter((o) => !o.params.poi) });

  const batch = new MeshBatch();
  out.flush(batch);
  const object = batch.build(spec.id);
  object.userData.fit = { method: 'literal', walls: walls.length, raised: lits.filter((l) => l.raised).length, measuredTriangles: tris.length, openings: layout.openings.length, terrain: !!ground, droppedBySill, buriedBySill, portal: portal ? { wall: portal.wall.index, w: +(portal.u1 - portal.u0).toFixed(1), y0: +portal.y0.toFixed(1), y1: +Math.min(portal.y1, topMinOver(portal.wall, portal.u0, portal.u1)).toFixed(1), slot: portal.slot, rope: +portal.rope.y.toFixed(1), depth: +portal.depth.toFixed(1), wheel: +portal.wheel.toFixed(1) } : undefined, towerWalls: tower.length, belfries, shopFronts: shops, platform: platform?.index };
  if (dropped.length) object.userData.droppedOpenings = dropped;
  // Each opening: kind, centre of its bottom edge (x, y = sill or threshold, z) and width.
  object.userData.literalOpenings = layout.openings.map((o) => {
    const p = at(o.wall.basis, o.spot.u, o.spot.y, 0);
    return { kind: o.kind, x: +p[0].toFixed(2), y: +p[1].toFixed(2), z: +p[2].toFixed(2), w: +o.spot.w.toFixed(2), wall: o.wall.index };
  });
  if (shellOut) {
    object.userData.envelope = shellOut.positions();
    object.userData.cuts = new Float32Array(cuts);
  }
  object.userData.literalWalls = lits.map((l) => ({
    len: +l.wall.len.toFixed(1), role: l.wall.role, party: l.wall.party, raised: l.raised,
    top: [+l.wall.topMin.toFixed(1), +l.wall.topMax.toFixed(1)], bottom: [+Math.min(...l.bottom.map((b) => b[1])).toFixed(1), +Math.max(...l.bottom.map((b) => b[1])).toFixed(1)],
    openings: layout.openings.filter((o) => o.wall === l.wall).length,
  }));
  const box = new THREE.Box3().setFromObject(object);
  const size = box.isEmpty() ? { width: 10, depth: 10, height: 8 } : { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y - box.min.y };
  return { object, size };
}

/**
 * Stages 1 and 2 of the study: the measured mesh exactly as it is, every triangle once (the data
 * stores most faces twice), nothing dropped, moved or added; walls, roofs and undersides each in
 * their material (stage 1). Stage 2 lays the type's texture rules onto those exact faces: the wall
 * materials (by storey band and barn section), the plinth band, the type's painted storey and eave
 * bands, and the windows, doors and shop fronts of the facade layout (with the terrain and sill
 * rules) as flat regions: frame and glass, door leaf, shutters beside the window. A facade is all
 * of the building's wall faces in one plane, however the mesh splits them, and the layout's storeys
 * and bays run over its whole width; a region goes in where the facade's pieces cover it (seams up
 * to SEAM_M do not count), so it is dropped only off the facade, over the roof line, a lower roof
 * or a hole. Each measured triangle is kept and the regions are cut out of it and onto it
 * (literal-faces.ts), so every measured edge and corner stays.
 */
interface FacesInput {
  spec: BuildingSpec;
  ctx: Parameters<Generator['build']>[1];
  stage: 'exact' | 'texture' | 'detail';
  shell: ReturnType<typeof shellFromAnchor>;
  mats: Materials;
  lits: LiteralWall[];
  strips: Tri[];
  undersides: Tri[];
  roofs: Tri[];
  layout: Layout;
  droppedBySill: number;
  buriedBySill: number;
  raisedShops: number;
  terrain: boolean;
  measured: number;
  fn: Functions;
}

/** Stage 3 functions found on the building (literal-functions.ts). */
interface Functions {
  station?: StationEnd;
  roofAt?: (x: number, z: number) => number | undefined;
  belfries?: number;
  platform?: Wall;
  groundAt?: (x: number, z: number) => number;
  gateAdded?: boolean;
}

/** Types with a barn gate or garage doors on the ground storey. */
function gated(spec: BuildingSpec): boolean {
  return !!spec.openings.gate || !!spec.barn || spec.openings.ground === 'garage';
}

/** Frame width of a flat window or shop front region (m). */
const FRAME_M = 0.08;

function buildFaces(f: FacesInput): Built {
  const { spec, ctx, stage, shell, mats, lits, layout } = f;
  const out = new Collector();
  const soffit = spec.roof.soffit === 'timber' ? mats.timber : mats.plain(spec.roof.soffit, 0.85);
  const tri = (m: THREE.Material, t: Tri) => out.tri(m, t.v[0], t.v[1], t.v[2], t.n);
  // Each measured face once, whichever list its copies fell into (the mesh stores most faces twice).
  const drawn = new Set<string>();
  const fresh = (tris: Tri[]) => tris.filter((t) => {
    const k = keyOf(t);
    if (drawn.has(k)) return false;
    drawn.add(k);
    return true;
  });
  for (const t of fresh(f.roofs)) tri(mats.roof, t);
  for (const t of fresh(f.undersides)) tri(soffit, t);
  const wallTris = new Map(lits.map((l) => [l, fresh(l.tris)]));
  // Every other face that is not a wall: soffits under 1 m (the measured parts below the ground
  // floor), edge strips, wall pieces too small to be a wall.
  for (const t of fresh(f.strips)) tri(mats.wall, t);
  let plain = 0, regions = 0, fallback = 0, capped = 0;
  const placed: Layout['openings'] = [];
  const curtains = new Set<LiteralWall>();
  // Stage 3 (near, LOD 0): openings whose face is one plane become holes with the type's parts.
  // The station's portal and canopy from LOD 0 to 2 (the rope enters the building at any distance).
  const detail = stage === 'detail' && ctx.lod === 0;
  const fnOn = stage === 'detail' && ctx.lod <= 2;
  const solid: Solid[] = [];
  const fitsOf = new Map<LiteralWall, (r: P2[]) => boolean>();
  const perWall = new Map<LiteralWall, Group[]>();
  for (const l of lits) {
    const w = l.wall;
    if (stage === 'exact' || ctx.lod >= 3) continue;
    // Flat regions of the openings on this facade (whole groups that its pieces cover).
    const fits = coverage(w, wallTris.get(l)!.map((t) => t.v));
    fitsOf.set(l, fits);
    const groups = flatRegions(w, layout, mats, fits, placed, ctx.lod);
    regions += groups.length;
    // Glass types: a curtain wall (glass panes in a mullion grid, transoms and spandrels per storey).
    const curtain = !!spec.walls.glazed && !w.party && ctx.lod <= 1;
    if (curtain) curtains.add(l);
    else if (!groups.length) plain++;
    perWall.set(l, groups);
    if (!detail) continue;
    const own = wallTris.get(l)!.map((t) => t.v);
    const along = edgesAlong(w, wallTris.get(l)!, [...wallTris.values(), f.strips, f.roofs, f.undersides]);
    for (const g of groups) {
      const o = g.o, door = o.kind === 'door' || o.kind === 'gate' || o.kind === 'garage';
      const hole = outline(o.spot, o.params, door ? 12 : 10);
      const sideways = g.shutters === 2 ? o.spot.w / 2 + 0.15 : SURROUND_M;
      const b = CUT_KINDS.has(o.kind) && fits(hole) && coveredShare(w, own, grown(hole, JAMB_M)) >= HOLE_COVER && !along.some((e) => crosses(e, grown(hole, ALONG_IN_M))) ? planeBasis(w, own, hole, [sideways, SURROUND_M], PLANE_TOL_M) : undefined;
      if (b) solid.push({ o, b, shutters: g.shutters === 2, fits, hole, l, g });
      else fallback++;
    }
  }
  // At most A's lean limit of 3D openings per building (the rest stay flat): doors, gates, shops and
  // bell openings first, then the windows from the ground up.
  if (solid.length > LEAN_WINDOWS) {
    const rank = (q: Solid) => (q.o.kind === 'window' || q.o.kind === 'ribbon' ? 1 : 0);
    solid.sort((a, b) => rank(a) - rank(b) || a.o.spot.y - b.o.spot.y);
    capped = solid.length - LEAN_WINDOWS;
    solid.splice(LEAN_WINDOWS);
  }
  const cut = new Set(solid.map((q) => q.g));
  // The station's hall mouth: a hole in the measured wall where the rope leaves the building, on one plane.
  const st = f.fn.station, pt = st?.mouth;
  let portal: { l: LiteralWall; b: Basis; hole: P2[]; top: number } | undefined;
  if (fnOn && pt) {
    const l = lits.find((q) => q.wall === pt.wall);
    if (l) {
      const own = wallTris.get(l)!.map((t) => t.v);
      const top = Math.min(pt.y1, topMinOver(l.wall, pt.u0, pt.u1));
      const hole: P2[] = [[pt.u0, pt.y0], [pt.u1, pt.y0], [pt.u1, top], [pt.u0, top]];
      const b = coveredShare(l.wall, own, hole) >= PORTAL_COVER ? planeBasis(l.wall, own, hole, [0, 0], PORTAL_TOL_M) : undefined;
      if (b) portal = { l, b, hole, top };
    }
  }
  // The canopy: along the longest run (6 m or more) of the platform wall that the measured face
  // covers at canopy height, on that run's own plane. Its height: the ground storey's above the
  // terrain on the platform side (on a slope the platform can be at an upper storey), lowered by
  // up to CANOPY_DROP_M where the measured face ends below it.
  const pw = f.fn.platform;
  let canopy: { w: Wall; b: Basis; span: [number, number]; y: number } | undefined;
  if (fnOn && pw) {
    const l = lits.find((q) => q.wall === pw);
    const fits = l && fitsOf.get(l);
    if (l && fits) {
      const y0 = platformY(shell, f.fn.groundAt ? platformFloor(pw, f.fn.groundAt) : shell.baseY);
      for (let drop = 0; drop <= CANOPY_DROP_M + 1e-6 && !canopy; drop += 0.2) {
        const y = y0 - drop, band = (u0: number, u1: number): P2[] => [[u0, y - 0.3], [u1, y - 0.3], [u1, y + 0.3], [u0, y + 0.3]];
        let best: [number, number] | undefined, run: number | undefined;
        for (let k = 0; k <= Math.floor(pw.len); k++) {
          const ok = k + 1 <= pw.len && fits(band(k, k + 1));
          if (ok && run === undefined) run = k;
          if ((!ok || k + 1 > pw.len - 1) && run !== undefined) {
            const e = ok ? k + 1 : k;
            if (e - run >= CANOPY_MIN_M && (!best || e - run > best[1] - best[0])) best = [run, e];
            run = undefined;
          }
        }
        const b = best && planeBasis(pw, wallTris.get(l)!.map((t) => t.v), band(best[0], best[1]), [0, 0], CANOPY_TOL_M);
        if (best && b) canopy = { w: pw, b, span: best, y };
      }
    }
  }
  for (const l of lits) {
    const w = l.wall;
    if (stage === 'exact' || ctx.lod >= 3) {
      for (const t of wallTris.get(l)!) tri(mats.wall, t);
      continue;
    }
    const groups = perWall.get(l)!.filter((g) => !cut.has(g));
    const holes = [...groups.flatMap((g) => g.holes), ...solid.filter((q) => q.l === l).map((q) => q.hole), ...(portal?.l === l ? [portal.hole] : [])];
    const bands = bandsOf(f, l);
    const cells = curtains.has(l) ? curtainCells(w, f) : extendCells(cellsOf(w, shell, spec, layout, mats, ctx.lod));
    // Each measured triangle: less the regions on it, in the wall's bands and cells; inside a
    // region, in the region's material (a frame less its glass, the glass, a door leaf, a shutter).
    for (const t of wallTris.get(l)!) {
      const face = faceOf(w, t.v);
      let pieces = [face];
      for (const h of holes) pieces = pieces.flatMap((q) => minusConvex(q, h));
      for (const q of pieces) paint(out, w, q, bands, cells, mats.wall);
      for (const g of groups)
        for (const r of g.parts) {
          const inside = andConvex(face, r.outer);
          if (!inside.length) continue;
          for (const q of r.inner ? minusConvex(inside, r.inner) : [inside]) emit(out, r.material, w, q);
        }
    }
  }
  // Stage 3: the type's window, door, gate and shop parts in the holes (reveals, recessed glass or
  // leaf, sill, surround, hood), louvres in the bell openings, the portal's hall and the canopy.
  // Shutters and flower boxes: 3D under NEAR_M, flat quads from there to the end of LOD 0.
  let boxes = 0, porches = 0, gates = 0, louvred = 0;
  // Study measurement: in stage 3 the envelope is the shell with the cut holes plus each hole's
  // lining (reveals, glass or leaf, the portal's hall); the attached parts (sills, shutters, boxes,
  // balconies, canopy) are separate objects whose own edges are not holes in the building.
  const debug = ctx.inputs.debugEnvelope === true;
  const shellTris = debug && (detail || portal) ? out.positions() : null;
  const lining = detail || portal || canopy || (fnOn && st) ? out.inside(mats.wall) : null;
  const seal = new Collector();
  const nearOut = new Collector(), midOut = new Collector();
  const env: PartEnv = { out, mats, lod: ctx.lod, rng: rng(seedFor(ctx.seed, 'shape')), seal: debug ? seal : undefined };
  // The lift's end: the hall mouth where it is cut, else the outdoor wheel frame (no rope ends at a solid wall).
  let carrier: { id: string; at: P3; dir: P2 } | undefined;
  if (fnOn && st) {
    if (portal && pt) carrier = buildMouth(env, st, portal.b, topMinOver(pt.wall, pt.u0, pt.u1));
    else buildWheelFrame(env, st, shell, f.fn.roofAt ?? (() => undefined), f.fn.groundAt);
  }
  if (detail) {
    const lean = layout.windowCount > LEAN_WINDOWS;
    const near: PartEnv = { ...env, out: nearOut, seal: undefined }, mid: PartEnv = { ...env, out: midOut, lod: 1, seal: undefined };
    for (const q of solid) {
      const spot = { ...q.o.spot, basis: q.b }, k = q.o.kind;
      if (k === 'door' || k === 'gate' || k === 'garage') {
        // A sliding barn door is a planked leaf in the opening (the hole is cut).
        doorPart(env, k !== 'door' && str(q.o.params, 'style', '') === 'sliding' ? { ...q.o.params, style: 'barn' } : q.o.params, spot, { hole: true });
        if (k !== 'door') gates++;
      } else if (k === 'belfry') {
        windowPart(env, { ...q.o.params, style: 'vent', bars: false, sill: 'none', hood: false, recessM: BELFRY_RECESS_M }, spot, { hole: true, shutters: null, flowerBox: false, lean });
        louvres(env, spot, isArched(q.o.params), BELFRY_RECESS_M);
        louvred++;
      } else {
        windowPart(env, q.o.params, spot, { hole: true, shutters: null, flowerBox: false, lean });
        if (q.shutters && layout.shutterParams) {
          shutterPart(near, layout.shutterParams, spot, lean);
          shutterPart(mid, layout.shutterParams, spot, true);
        }
        if (q.o.flowerBox && !lean) {
          const ou = spot.w / 2 + splayOf(q.o.params), y = spot.y - splayOf(q.o.params) * 0.6 - 0.06;
          flowerBox(near, q.b, spot.u, y, 2 * ou);
          flatFlowerBox(mid, q.b, spot.u, y, 2 * ou);
          boxes++;
        }
      }
      const sign: P2[] = [[spot.u - spot.w / 2 - 0.1, spot.y + spot.h + 0.12], [spot.u + spot.w / 2 + 0.1, spot.y + spot.h + 0.12], [spot.u + spot.w / 2 + 0.1, spot.y + spot.h + 0.52], [spot.u - spot.w / 2 - 0.1, spot.y + spot.h + 0.52]];
      if (k === 'shop' && q.fits(sign)) out.panel(mats.plain('accent', 0.6), q.b, spot.u, spot.y + spot.h + 0.32, 0.03, spot.w + 0.2, 0.4);
    }
    porches = balconies({ ...env, seal: undefined }, f, wallTris, fitsOf);
  }
  if (canopy) buildPlatform({ ...env, seal: undefined }, canopy.w, shell, canopy.b, canopy.span, f.fn.groundAt, canopy.y, platformDepth(canopy.w, ctx.inputs.railAt));
  const batch = new MeshBatch();
  const envelope = !debug ? null : shellTris ? concat(shellTris, seal.positions()) : out.positions();
  const near = nearOut.triangles + midOut.triangles > 0 ? { near: nearOut.positions(), mid: midOut.positions() } : null;
  const surfaces = shellTris ? { shell: shellTris, lining: seal.positions(), drawn: out.positions(), ...near } : null;
  out.flush(batch);
  const object = batch.build(spec.id);
  // Near and middle parts as their own children: the explorer shows one or the other by distance.
  for (const [name, c, shown] of [[NEAR_PARTS, nearOut, true], [MID_PARTS, midOut, false]] as const) {
    if (!c.triangles) continue;
    const b = new MeshBatch();
    c.flush(b);
    const child = b.build(`${spec.id}${name}`);
    child.name = name;
    child.visible = shown;
    child.userData.nearM = NEAR_M;
    object.add(child);
  }
  if (lining?.triangles) {
    const b = new MeshBatch();
    lining.flush(b);
    const child = b.build(`${spec.id}${LINING}`, false);
    child.name = LINING;
    child.traverse((m) => (m.userData.castShadow = false));
    object.add(child);
  }
  // The carrier waiting in the hall: the lift system's own catalogue part (near levels of detail).
  let waiting: string | undefined;
  if (carrier && ctx.lod <= 1 && ctx.catalogue.has(carrier.id)) {
    const c = ctx.build(carrier.id, { lod: ctx.lod, seed: ctx.seed, inputs: { body: '#bc392c', trim: '#f6f0e3' } }).object;
    c.position.set(...carrier.at);
    c.rotation.y = Math.atan2(-carrier.dir[1], carrier.dir[0]);
    c.name = 'osw-carrier';
    object.add(c);
    waiting = carrier.id;
  }
  object.userData.fit = {
    method: 'literal', stage, walls: lits.length,
    ...(detail ? { openings3d: solid.length, flatOpenings: fallback + capped, capped, flowerBoxes: boxes, balconies: porches, gates3d: gates, gateAdded: f.fn.gateAdded, belfries3d: louvred } : {}),
    ...(fnOn ? { station: st ? { variant: portal && pt ? 'mouth' : 'frame', kind: st.rope.kind, deck: +st.deck.toFixed(2), cross: +st.cross.toFixed(2), rope: +st.rope.y.toFixed(2), ...(portal && pt ? { wheel: +pt.wheel.toFixed(2), hood: mouthHood(pt, topMinOver(pt.wall, pt.u0, pt.u1)), carrier: waiting } : {}) } : undefined, portal: pt ? (portal ? { w: +(pt.u1 - pt.u0).toFixed(1), y0: +pt.y0.toFixed(1), top: +portal.top.toFixed(1), slot: pt.slot, rope: +pt.rope.y.toFixed(1), depth: +pt.depth.toFixed(1) } : 'not cut') : undefined, belfries: f.fn.belfries || undefined, canopy: pw ? (canopy ? +(canopy.span[1] - canopy.span[0]).toFixed(1) : 0) : undefined } : {}),
    plainWalls: plain, curtainWalls: curtains.size, storeys: { eave: +shell.eave.toFixed(2), floors: shell.floors, storey: +shell.storey.toFixed(2), ground: +shell.groundStorey.toFixed(2) }, regions, measuredTriangles: f.measured, openings: placed.length, terrain: f.terrain, droppedBySill: f.droppedBySill, buriedBySill: f.buriedBySill, raisedShops: f.raisedShops,
  };
  object.userData.literalOpenings = placed.map((o) => {
    const p = at(o.wall.basis, o.spot.u, o.spot.y, 0);
    return { kind: o.kind, x: +p[0].toFixed(2), y: +p[1].toFixed(2), z: +p[2].toFixed(2), u: +o.spot.u.toFixed(2), w: +o.spot.w.toFixed(2), h: +o.spot.h.toFixed(2), wall: o.wall.index, ...(detail ? { cut: solid.some((q) => q.o === o) } : {}) };
  });
  object.userData.literalWalls = lits.map((l) => ({ len: +l.wall.len.toFixed(1), role: l.wall.role, party: l.wall.party, gable: l.wall.gable, raised: l.raised, top: [+l.wall.topMin.toFixed(1), +l.wall.topMax.toFixed(1)], openings: placed.filter((o) => o.wall === l.wall).length, gates: placed.filter((o) => o.wall === l.wall && (o.kind === 'gate' || o.kind === 'garage')).length, curtain: curtains.has(l), area: +areaOf3(wallTris.get(l)!).toFixed(1), height: +(l.wall.topMax - Math.min(...l.bottom.map((b) => b[1]))).toFixed(1) }));
  if (envelope) {
    object.userData.envelope = envelope;
    object.userData.cuts = new Float32Array(0);
    if (surfaces) object.userData.surfaces = surfaces;
  }
  const box = new THREE.Box3().setFromObject(object);
  const size = box.isEmpty() ? { width: 10, depth: 10, height: 8 } : { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y - box.min.y };
  return { object, size };
}

/** Edges of the other measured faces that run along a facade (both ends within ALONG_M of its
 *  plane), in its (u, y): an abutting wall or a roof ending on the facade. A hole into one
 *  (ALONG_IN_M) would leave that face's edge hanging. Faces parallel to the facade (a second
 *  layer, a coplanar neighbour) keep their own edges and do not count. */
const ALONG_M = 0.1;
const ALONG_IN_M = 0.02;
const PARALLEL_DOT = 0.99;
function edgesAlong(w: Wall, own: Tri[], all: Tri[][]): Array<[P2, P2]> {
  const mine = new Set(own);
  const wOf = (p: P3) => (p[0] - w.a[0]) * w.out[0] + (p[2] - w.a[1]) * w.out[1];
  const uOf = (p: P3) => (p[0] - w.a[0]) * w.dir[0] + (p[2] - w.a[1]) * w.dir[1];
  const r: Array<[P2, P2]> = [];
  for (const list of all)
    for (const t of list) {
      if (mine.has(t) || Math.abs(t.n[0] * w.out[0] + t.n[2] * w.out[1]) > PARALLEL_DOT) continue;
      for (let k = 0; k < 3; k++) {
        const p = t.v[k]!, q = t.v[(k + 1) % 3]!;
        if (Math.abs(wOf(p)) > ALONG_M || Math.abs(wOf(q)) > ALONG_M) continue;
        const a: P2 = [uOf(p), p[1]], b: P2 = [uOf(q), q[1]];
        if (Math.max(a[0], b[0]) < -ALONG_M || Math.min(a[0], b[0]) > w.len + ALONG_M) continue;
        r.push([a, b]);
      }
    }
  return r;
}

/** Whether a segment enters the inside of an axis-aligned rectangle (corners 0 and 2). */
function crosses([a, b]: [P2, P2], r: P2[]): boolean {
  const [u0, y0] = r[0]!, [u1, y1] = r[2]!;
  let t0 = 0, t1 = 1;
  const du = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-du, a[0] - u0], [du, u1 - a[0]], [-dy, a[1] - y0], [dy, y1 - a[1]]] as Array<[number, number]>) {
    if (Math.abs(p) < 1e-12) {
      if (q <= 1e-6) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 >= t1) return false;
  }
  return t1 - t0 > 1e-6;
}

/** The bounding rectangle of a region (u, y), grown by m on every side. */
function grown(r: P2[], m: number): P2[] {
  const us = r.map((p) => p[0]), ys = r.map((p) => p[1]);
  const u0 = Math.min(...us) - m, u1 = Math.max(...us) + m, y0 = Math.min(...ys) - m, y1 = Math.max(...ys) + m;
  return [[u0, y0], [u1, y0], [u1, y1], [u0, y1]];
}

/** An opening cut in stage 3: its face's plane, its hole, its facade and flat group. */
interface Solid {
  o: Layout['openings'][number];
  b: Basis;
  shutters: boolean;
  fits: (r: P2[]) => boolean;
  hole: P2[];
  l: LiteralWall;
  g: Group;
}

/** Louvres in a bell opening: slats tilted 35° down outward, every 0.22 m up to the springing. */
function louvres(env: PartEnv, spot: Spot, arched: boolean, recess: number): void {
  const b = spot.basis, c = Math.cos(0.6), s = Math.sin(0.6);
  const y: P3 = [b.y[0] * c + b.z[0] * s, b.y[1] * c + b.z[1] * s, b.y[2] * c + b.z[2] * s];
  const z: P3 = [b.z[0] * c - b.y[0] * s, b.z[1] * c - b.y[1] * s, b.z[2] * c - b.y[2] * s];
  const top = spot.y + spot.h - (arched ? spot.w / 2 : 0.05);
  for (let v = spot.y + 0.12; v < top - 0.05; v += 0.22) env.out.box(env.mats.timber, { o: at(b, 0, v, -recess / 2), x: b.x, y, z }, spot.u, 0, 0, spot.w - 0.02, 0.02, 0.2);
}

/** A flower box as flat quads on the wall (the middle distance): box front and a strip of bloom. */
function flatFlowerBox(env: PartEnv, b: Basis, u: number, y: number, w: number): void {
  env.out.panel(env.mats.timber, b, u, y - 0.08, 0.02, w + 0.1, 0.18);
  env.out.panel(env.mats.kit.plain('#b8342a', { roughness: 0.8 }), b, u, y + 0.06, 0.022, w, 0.12);
}

/** Two position arrays one after the other. */
function concat(a: Float32Array, b: Float32Array): Float32Array {
  const r = new Float32Array(a.length + b.length);
  r.set(a);
  r.set(b, a.length);
  return r;
}

/** Triangles once each (swissBUILDINGS3D stores most faces twice). */
/** A face's corners to the millimetre, in any order: copies of one face share it. */
function keyOf(t: Tri): string {
  return t.v.map((p) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)},${Math.round(p[2] * 1000)}`).sort().join(' ');
}

interface Region {
  outer: P2[];
  inner?: P2[];
  material: THREE.Material;
}

/** Overlap of two (u, y) boxes. */
function overlaps(a: P2[], b: P2[]): boolean {
  const bx = (p: P2[]) => [Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1]))];
  const [a0, a1, a2, a3] = bx(a), [b0, b1, b2, b3] = bx(b);
  return a0! < b1! && b0! < a1! && a2! < b3! && b2! < a3!;
}

const ROLES = new Set(['facade', 'accent', 'timber', 'stone', 'frame', 'metal', 'dark', 'light', 'roof', 'glass']);
function roleOf(p: Record<string, unknown> | null | undefined, fallback: string): Parameters<Materials['plain']>[0] {
  const r = String(p?.colour ?? p?.color ?? fallback);
  return (ROLES.has(r) ? r : fallback) as Parameters<Materials['plain']>[0];
}

/**
 * The flat regions of the layout's openings on a wall: a window or shop front is its frame (a
 * FRAME_M ring) and its glass, a door, gate or garage its leaf; shutters stand beside a window as
 * two leaves. A group goes in whole where the facade covers it (`fits`), clear of the other groups.
 */
/**
 * Stage 3: the type's balconies (kit items with element `balcony`), by A's rules (which walls,
 * which floors, share of the wall, clear of the roof line and of inner corners), on the measured
 * face: only where the facade covers the balcony's back and that face is one plane (within
 * BALCONY_TOL_M).
 */
function balconies(env: PartEnv, f: FacesInput, wallTris: Map<LiteralWall, Tri[]>, fitsOf: Map<LiteralWall, (r: P2[]) => boolean>): number {
  const { spec, shell, ctx } = f;
  let n = 0;
  for (const item of resolveItems(spec.kit, rng(seedFor(ctx.seed, 'kit')))) {
    const p = partParams(ctx.catalogue, item, item.part);
    if (str(p, 'element', '') !== 'balcony') continue;
    if (item.chance !== undefined && !env.rng.chance(item.chance)) continue;
    const depth = num(p, 'depthM', 1.2), share = item.share ?? 0.7;
    const gallery = str(p, 'style', '') === 'gallery' || share >= 0.95;
    for (const l of f.lits) {
      const wall = l.wall, fits = fitsOf.get(l);
      if (!fits || l.raised || !kitMatches(wall, item.on, 'front') || isOpenWall(spec, wall) || wall.len < 3) continue;
      for (const r of item.floors ?? [1]) {
        const row = r < 0 ? shell.floors + r : r;
        if (row < 1) continue;
        const y = floorY(shell, row);
        let [u0, u1] = kitUsable(wall, depth);
        if (!gallery) {
          const len = (u1 - u0) * share, c = (u0 + u1) / 2;
          [u0, u1] = [c - len / 2, c + len / 2];
        }
        for (let k = 0; k < 6 && topMinOver(wall, u0, u1) < y + 1.4; k++) {
          const c = (u0 + u1) / 2, len = (u1 - u0) * 0.75;
          [u0, u1] = [c - len / 2, c + len / 2];
        }
        if (topMinOver(wall, u0, u1) < y + 1.4 || u1 - u0 < 1.2) continue;
        const back: P2[] = [[u0, y - 0.3], [u1, y - 0.3], [u1, y + 1.2], [u0, y + 1.2]];
        if (!fits(back)) continue;
        const b = planeBasis(wall, wallTris.get(l)!.map((t) => t.v), back, [0, 0], BALCONY_TOL_M);
        if (!b) continue;
        balconyPart(env, gallery ? { ...p, flowers: false } : p, b, u0, u1, y);
        n++;
      }
    }
  }
  return n;
}

/** Surface of measured triangles (m²). */
function areaOf3(tris: Tri[]): number {
  let a = 0;
  for (const { v: [p, q, r] } of tris) {
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    a += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return a;
}

/**
 * The main eave of a measured building: the highest level that carries MAIN_EAVE_SHARE of the
 * level top-line length of its walls standing on the ground (a lower annex or a small tall part
 * does not set it).
 */
function mainEave(lits: LiteralWall[]): number | undefined {
  const level: Array<[number, number]> = [];
  for (const l of lits) {
    if (l.raised) continue;
    const t = l.wall.top;
    for (let i = 1; i < t.length; i++) {
      const du = t[i]![0] - t[i - 1]![0], dh = t[i]![1] - t[i - 1]![1];
      if (du > 0.05 && Math.abs(dh) <= 0.1 * du) level.push([(t[i]![1] + t[i - 1]![1]) / 2, du]);
    }
  }
  const total = level.reduce((s, [, d]) => s + d, 0);
  if (total <= 0) return undefined;
  level.sort((a, b) => b[0] - a[0]);
  let acc = 0;
  for (const [h, d] of level) if ((acc += d) >= MAIN_EAVE_SHARE * total) return h;
  return level[level.length - 1]![0];
}

interface Group {
  o: Layout['openings'][number];
  parts: Region[];
  holes: P2[][];
  /** Shutter leaves that fit beside it. */
  shutters: number;
}
function flatRegions(w: Wall, layout: Layout, mats: Materials, fits: (region: P2[]) => boolean, placed: Layout['openings'], lod: number): Group[] {
  const groups: Group[] = [];
  const taken: P2[][] = [];
  const frame = mats.plain('frame', 0.6), glass = mats.glass;
  for (const o of layout.openings) {
    if (o.wall !== w) continue;
    const outer = outline_(o);
    const parts: Region[] = [];
    if (o.kind === 'door' || o.kind === 'gate' || o.kind === 'garage') {
      parts.push({ outer, material: roleOf(o.params, 'timber') === 'timber' ? mats.timber : mats.plain(roleOf(o.params, 'timber'), 0.7) });
    } else {
      const s = o.spot;
      const inner = outline_({ ...o, spot: { ...s, u: s.u, y: s.y + FRAME_M, w: s.w - 2 * FRAME_M, h: s.h - 2 * FRAME_M } });
      parts.push({ outer, inner, material: frame }, { outer: inner, material: glass });
      if (o.shutters && layout.shutterParams && lod <= 1) {
        const sw = s.w / 2, m = mats.plain(roleOf(layout.shutterParams, 'accent'), 0.7);
        const u0 = Math.min(...outer.map((p) => p[0])), u1 = Math.max(...outer.map((p) => p[0]));
        for (const [a, b] of [[u0 - sw - 0.02, u0 - 0.02], [u1 + 0.02, u1 + sw + 0.02]] as P2[]) {
          const r: P2[] = [[a, s.y], [b, s.y], [b, s.y + s.h], [a, s.y + s.h]];
          if (fits(r) && !taken.some((t) => overlaps(t, r)) && !layout.openings.some((q) => q !== o && q.wall === w && overlaps(outline_(q), r))) parts.push({ outer: r, material: m });
        }
      }
    }
    // The group's outlines in the wall (the glass fills its frame's inner ring).
    const outers = parts.filter((p) => !parts.some((q) => q.inner === p.outer)).map((p) => p.outer);
    if (!outers.every((p) => fits(p)) || outers.some((p) => taken.some((t) => overlaps(t, p)))) continue;
    taken.push(...outers);
    groups.push({ o, parts, holes: outers, shutters: o.kind === 'door' || o.kind === 'gate' || o.kind === 'garage' ? 0 : parts.length - 2 });
    placed.push(o);
  }
  return groups;
}

function outline_(o: Layout['openings'][number]): P2[] {
  return outline(o.spot, o.params, 10);
}

/** Horizontal bands on a wall: the plinth and the type's painted floor and eave bands. */
function bandsOf(f: FacesInput, l: LiteralWall): Array<[number, number, THREE.Material]> {
  const { spec, shell, mats, ctx } = f;
  const w = l.wall;
  const out: Array<[number, number, THREE.Material]> = [];
  if (ctx.lod >= 2 || l.raised || w.party) return out;
  const p = spec.walls.plinth;
  if (p && !spec.walls.glazed && (p.heightM ?? 0.5) > 0) out.push([-Infinity, shell.baseY + (p.heightM ?? 0.5), mats.surface(p.material === undefined ? 'materials/stone/masonry' : p.material, p.colour ?? 'stone')]);
  const choose = rng(seedFor(ctx.seed, 'kit'));
  for (const item of resolveItems(spec.ornament, choose)) {
    const q = partParams(ctx.catalogue, item, item.part);
    if (str(q, 'element', '') !== 'band') continue;
    const h = num(q, 'heightM', 0.22), where = str(q, 'at', 'floors');
    const style = str(q, 'style', 'painted');
    const m = style === 'sgraffito' || style === 'carved' ? mats.trim(str(q, 'trim', 'materials/ornament/band'), roleOf(q, 'light')) : mats.plain(roleOf(q, style === 'carved' ? 'timber' : 'light'), 0.8);
    const ys: number[] = [];
    if (where === 'floors') for (let r = 1; r < shell.floors; r++) ys.push(floorY(shell, r) - h / 2);
    else if (where === 'eave' || where === 'top') ys.push((w.gable ? Math.min(shell.eave, w.topMin) : w.topMin) - h - (where === 'eave' ? 0.15 : 0));
    else if (where === 'plinth-top') ys.push(shell.baseY + (p ? (p.heightM ?? 0.5) : 0.5));
    for (const y of ys) if (y > shell.baseY + 0.3 && y + h < w.topMin - 0.1) out.push([y, y + h, m]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** Cells reaching beyond the wall on its outer sides (the measured face may reach past the frame). */
/**
 * The cells of a glass curtain wall: panes between mullions (every `mullionM`, the type's) and
 * transoms at every floor line of the measured storeys, with a spandrel band under each upper floor
 * line where the type has them. The grid reaches past the wall on every side.
 */
function curtainCells(w: Wall, f: FacesInput): ReturnType<typeof cellsOf> {
  const { spec, shell, mats } = f;
  const g = spec.walls.glazed || {};
  const frame = mats.plain(g.frame ?? 'metal', 0.5, 0.3);
  const pane = mats.plain('glass', 0.12, 0.35);
  const spandrel = g.spandrel ? mats.surface(spec.walls.material === null ? null : 'materials/wall/plaster', 'facade') : null;
  const n = Math.max(1, Math.round(w.len / (g.mullionM ?? 1.5)));
  const cols: Array<[number, number, boolean]> = [];
  let u = -Infinity;
  for (let i = 0; i <= n; i++) {
    const c = (i * w.len) / n;
    cols.push([u, c - MULLION_M / 2, false], [c - MULLION_M / 2, c + MULLION_M / 2, true]);
    u = c + MULLION_M / 2;
  }
  cols.push([u, Infinity, false]);
  // Horizontal strips, bottom up: a transom at each floor line, a spandrel under the upper ones.
  const strips: Array<[number, number, THREE.Material]> = [];
  for (let row = 0; row <= shell.floors; row++) {
    const y = floorY(shell, row);
    if (y > w.topMax) break;
    if (spandrel && row > 0 && row < shell.floors) strips.push([y - SPANDREL_M + MULLION_M, y + MULLION_M, spandrel]);
    else strips.push([y - MULLION_M / 2, y + MULLION_M / 2, frame]);
  }
  const rows: Array<[number, number, THREE.Material]> = [];
  let y = -Infinity;
  for (const [a, b, m] of strips) {
    if (a > y) rows.push([y, a, pane]);
    rows.push([Math.max(a, y), b, m]);
    y = Math.max(y, b);
  }
  rows.push([y, Infinity, pane]);
  const cells: ReturnType<typeof cellsOf> = [];
  for (const [u0, u1, bar] of cols) for (const [y0, y1, m] of rows) if (u1 > u0 && y1 > y0) cells.push({ u0, u1, y0, y1, material: bar ? frame : m });
  return cells;
}

function extendCells(cells: ReturnType<typeof cellsOf>): ReturnType<typeof cellsOf> {
  if (!cells.length) return cells;
  const u0 = Math.min(...cells.map((c) => c.u0)), u1 = Math.max(...cells.map((c) => c.u1)), y0 = Math.min(...cells.map((c) => c.y0)), y1 = Math.max(...cells.map((c) => c.y1));
  return cells.map((c) => ({ ...c, u0: c.u0 <= u0 ? -Infinity : c.u0, u1: c.u1 >= u1 ? Infinity : c.u1, y0: c.y0 <= y0 ? -Infinity : c.y0, y1: c.y1 >= y1 ? Infinity : c.y1 }));
}

/** A wall triangle in its materials: the bands where they run, the cells elsewhere. */
function paint(out: Collector, w: Wall, t: FaceVertex[], bands: Array<[number, number, THREE.Material]>, cells: ReturnType<typeof cellsOf>, base: THREE.Material): void {
  let y = -Infinity;
  const spans: Array<[number, number, THREE.Material | null]> = [];
  for (const [a, b, m] of bands) {
    if (a > y) spans.push([y, a, null]);
    spans.push([Math.max(a, y), b, m]);
    y = Math.max(y, b);
  }
  spans.push([y, Infinity, null]);
  for (const [a, b, m] of spans) {
    if (b <= a) continue;
    const piece = clipBox(t, -Infinity, Infinity, a, b);
    if (!piece.length) continue;
    if (m) {
      emit(out, m, w, piece);
      continue;
    }
    if (!cells.length) emit(out, base, w, piece);
    for (const c of cells) {
      const q = clipBox(piece, c.u0, c.u1, c.y0, c.y1);
      if (!q.length) continue;
      emit(out, c.material, w, q);
    }
  }
}
