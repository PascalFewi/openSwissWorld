/**
 * Measured buildings (variant C): open edges of building envelopes, in the swisstopo input mesh
 * (world/out/<area>/meshes.*, world/pipeline/literal.py; links.json from world/place.ts) and in what
 * generators/buildings/literal.ts builds from it (walls, roof, soffit, fascia; parts left out).
 *
 * An edge is open when only one triangle uses it and nothing else lies along it: no other edge (a
 * T-junction) and no other triangle (a wall top tucked under the roof), sampled at a quarter, half
 * and three quarters of its length, within NEAR. Edges along the outline of
 * an opening cut into a wall count as openings (the window or door part closes them); points below
 * MIN_Y or under the terrain (the study's ground grid) are underground, points more than NEAR inside
 * the measured solid are hidden (walls grown into the building to close cracks), points within 5 cm
 * of a neighbouring building's measured surface are closed by it (row houses, party walls). Classes by the triangle the open edge belongs to: wall top,
 * wall bottom, wall side, roof edge, underside edge.
 *
 * Faces are counted once: swissBUILDINGS3D stores most faces twice, and a face's own copy would
 * close every one of its edges. The input mesh is not closed either (no floor; roofs that sit
 * inside parapets): `addedM` is what the output opens beyond the input's own open edges.
 *
 *   node scripts/building-gaps.ts <out.json> bergun appenzell zurich
 *   LITERAL_STAGE=exact node scripts/building-gaps.ts …   (stage: exact | texture | 3d; default 3d, the Explorer's)
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { clearLiteralMeshes, groundOf, groundSampler, setLiteralGround, setLiteralMesh, solidOf, trianglesOf } from '../generators/buildings/literal.ts';
import type { PlacementsDoc } from '../world/format.ts';
import { nodeBuilder } from './node-catalogue.ts';

const MIN_Y = 0.3;
const NEAR = 0.02;
const CELL = 2;

type Seg = [number, number, number, number, number, number];

function distToSeg(p: [number, number, number], s: Seg): number {
  const dx = s[3] - s[0], dy = s[4] - s[1], dz = s[5] - s[2];
  const l2 = dx * dx + dy * dy + dz * dz || 1e-12;
  const t = Math.max(0, Math.min(1, ((p[0] - s[0]) * dx + (p[1] - s[1]) * dy + (p[2] - s[2]) * dz) / l2));
  return Math.hypot(s[0] + dx * t - p[0], s[1] + dy * t - p[1], s[2] + dz * t - p[2]);
}

export class Grid {
  cells = new Map<string, number[]>();
  segs: Seg[];
  constructor(segs: Seg[]) {
    this.segs = segs;
    segs.forEach((s, i) => {
      for (let x = Math.floor(Math.min(s[0], s[3]) / CELL); x <= Math.floor(Math.max(s[0], s[3]) / CELL); x++)
        for (let z = Math.floor(Math.min(s[2], s[5]) / CELL); z <= Math.floor(Math.max(s[2], s[5]) / CELL); z++) {
          const k = `${x},${z}`;
          const c = this.cells.get(k);
          if (c) c.push(i);
          else this.cells.set(k, [i]);
        }
    });
  }
  near(p: [number, number, number], skip = -1): boolean {
    const c = this.cells.get(`${Math.floor(p[0] / CELL)},${Math.floor(p[2] / CELL)}`);
    return !!c?.some((i) => i !== skip && distToSeg(p, this.segs[i]!) < NEAR);
  }
}

/** Distance from p to triangle (a, b, c) (Ericson, closest point on triangle). */
function distToTri(p: [number, number, number], t: Float32Array, o: number): number {
  const ax = t[o]!, ay = t[o + 1]!, az = t[o + 2]!;
  const abx = t[o + 3]! - ax, aby = t[o + 4]! - ay, abz = t[o + 5]! - az;
  const acx = t[o + 6]! - ax, acy = t[o + 7]! - ay, acz = t[o + 8]! - az;
  const apx = p[0] - ax, apy = p[1] - ay, apz = p[2] - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  const at = (u: number, v: number) => Math.hypot(ax + abx * u + acx * v - p[0], ay + aby * u + acy * v - p[1], az + abz * u + acz * v - p[2]);
  if (d1 <= 0 && d2 <= 0) return at(0, 0);
  const bpx = p[0] - t[o + 3]!, bpy = p[1] - t[o + 4]!, bpz = p[2] - t[o + 5]!;
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return at(1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(d1 / (d1 - d3), 0);
  const cpx = p[0] - t[o + 6]!, cpy = p[1] - t[o + 7]!, cpz = p[2] - t[o + 8]!;
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return at(0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return at(1 - w, w);
  }
  const den = 1 / (va + vb + vc);
  return at(vb * den, vc * den);
}

/** Triangles by 2 m cell (x, z). */
class TriGrid {
  cells = new Map<string, number[]>();
  tris: Float32Array;
  constructor(tris: Float32Array) {
    this.tris = tris;
    for (let t = 0; t + 8 < tris.length; t += 9) {
      const xs = [tris[t]!, tris[t + 3]!, tris[t + 6]!], zs = [tris[t + 2]!, tris[t + 5]!, tris[t + 8]!];
      for (let x = Math.floor((Math.min(...xs) - NEAR) / CELL); x <= Math.floor((Math.max(...xs) + NEAR) / CELL); x++)
        for (let z = Math.floor((Math.min(...zs) - NEAR) / CELL); z <= Math.floor((Math.max(...zs) + NEAR) / CELL); z++) {
          const k = `${x},${z}`;
          const c = this.cells.get(k);
          if (c) c.push(t);
          else this.cells.set(k, [t]);
        }
    }
  }
  near(p: [number, number, number], skip: number): boolean {
    return this.dist(p, skip, NEAR) < NEAR;
  }
  /** Distance to the nearest other triangle in the cell, or `max`. */
  dist(p: [number, number, number], skip: number, max: number): number {
    let best = max;
    for (const t of this.cells.get(`${Math.floor(p[0] / CELL)},${Math.floor(p[2] / CELL)}`) ?? []) {
      if (t === skip) continue;
      best = Math.min(best, distToTri(p, this.tris, t));
      if (best < NEAR) break;
    }
    return best;
  }
}

/** Inside the measured mesh `tris` and more than NEAR from its surface. */
export function hiddenIn(tris: Float32Array): (p: [number, number, number]) => boolean {
  const inside = solidOf(trianglesOf(tris));
  const surface = new TriGrid(tris);
  return (p) => inside(p[0], p[1], p[2]) && surface.dist(p, -1, NEAR) >= NEAR;
}

/** All measured meshes of an area (area frame) by 2 m cell, with the building each triangle belongs to. */
function areaSurfaces(data: Float32Array, index: Record<string, [number, number]>): (fid: string, at: readonly number[]) => (p: [number, number, number]) => boolean {
  const cells = new Map<string, Array<[string, number]>>();
  for (const [fid, [first, count]] of Object.entries(index))
    for (let t = first * 9; t < (first + count) * 9; t += 9) {
      const xs = [data[t]!, data[t + 3]!, data[t + 6]!], zs = [data[t + 2]!, data[t + 5]!, data[t + 8]!];
      for (let x = Math.floor((Math.min(...xs) - 0.05) / CELL); x <= Math.floor((Math.max(...xs) + 0.05) / CELL); x++)
        for (let z = Math.floor((Math.min(...zs) - 0.05) / CELL); z <= Math.floor((Math.max(...zs) + 0.05) / CELL); z++) {
          const k = `${x},${z}`;
          const c = cells.get(k);
          if (c) c.push([fid, t]);
          else cells.set(k, [[fid, t]]);
        }
    }
  return (self, at) => (p) => {
    const q: [number, number, number] = [p[0] + at[0]!, p[1] + at[1]!, p[2] + at[2]!];
    return !!cells.get(`${Math.floor(q[0] / CELL)},${Math.floor(q[2] / CELL)}`)?.some(([fid, t]) => fid !== self && distToTri(q, data, t) < 0.05);
  };
}

export interface Gaps {
  openM: number;
  /** Open beyond the input's own open edges (`inputOpen`). */
  addedM: number;
  /** The open edges (for `inputOpen` of another mesh). */
  openSegs: Seg[];
  /** Every boundary edge (n = 1), hidden or not: what the input itself leaves open. */
  boundarySegs: Seg[];
  openEdges: number;
  cutM: number;
  byClass: Record<string, number>;
  /** With `list`: each open edge, its class and the gap (distance to the nearest other triangle at its middle, up to 1 m). */
  edges?: Array<{ cls: string; a: number[]; b: number[]; gap: number }>;
}

/** Open edges of a triangle soup (x y z per vertex), with the outlines of intended openings. */
export function openEdges(
  tris: Float32Array,
  cuts: Float32Array = new Float32Array(0),
  list = false,
  groundAt?: (x: number, z: number) => number,
  hidden?: (p: [number, number, number]) => boolean,
  neighbour?: (p: [number, number, number]) => boolean,
  inputOpen?: (p: [number, number, number]) => boolean,
): Gaps {
  tris = onceEach(tris);
  const ids = new Map<string, number>();
  const vid = (i: number) => {
    const k = `${Math.round(tris[i]! * 100)},${Math.round(tris[i + 1]! * 100)},${Math.round(tris[i + 2]! * 100)}`;
    let v = ids.get(k);
    if (v === undefined) ids.set(k, (v = ids.size));
    return v;
  };
  const edges = new Map<string, { n: number; a: number; b: number; tri: number; other: number }>();
  for (let t = 0; t + 8 < tris.length; t += 9) {
    const v = [vid(t), vid(t + 3), vid(t + 6)];
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
    for (let k = 0; k < 3; k++) {
      const a = v[k]!, b = v[(k + 1) % 3]!;
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      const e = edges.get(key);
      if (e) e.n++;
      else edges.set(key, { n: 1, a: t + k * 3, b: t + ((k + 1) % 3) * 3, tri: t, other: t + ((k + 2) % 3) * 3 });
    }
  }
  const boundary = [...edges.values()].filter((e) => e.n === 1);
  const segs: Seg[] = boundary.map((e) => [tris[e.a]!, tris[e.a + 1]!, tris[e.a + 2]!, tris[e.b]!, tris[e.b + 1]!, tris[e.b + 2]!]);
  const grid = new Grid(segs);
  const triGrid = new TriGrid(tris);
  const cutSegs: Seg[] = [];
  for (let i = 0; i + 5 < cuts.length; i += 6) cutSegs.push([cuts[i]!, cuts[i + 1]!, cuts[i + 2]!, cuts[i + 3]!, cuts[i + 4]!, cuts[i + 5]!]);
  const cutGrid = new Grid(cutSegs);
  const out: Gaps = { openM: 0, addedM: 0, openSegs: [], boundarySegs: segs, openEdges: 0, cutM: 0, byClass: {} };
  boundary.forEach((e, i) => {
    const s = segs[i]!;
    if (Math.max(s[1], s[4]) < MIN_Y) return;
    const len = Math.hypot(s[3] - s[0], s[4] - s[1], s[5] - s[2]);
    let open = 0, cut = 0, added = 0;
    for (const f of [0.25, 0.5, 0.75]) {
      const p: [number, number, number] = [s[0] + (s[3] - s[0]) * f, s[1] + (s[4] - s[1]) * f, s[2] + (s[5] - s[2]) * f];
      if (groundAt && p[1] < groundAt(p[0], p[2]) + NEAR) continue;
      if (cutGrid.near(p)) cut++;
      else if (!grid.near(p, i) && !triGrid.near(p, e.tri) && !hidden?.(p) && !neighbour?.(p)) {
        open++;
        if (!inputOpen?.(p)) added++;
      }
    }
    out.cutM += (len * cut) / 3;
    if (!open) return;
    out.openEdges++;
    out.openSegs.push(s);
    const m = (len * open) / 3;
    out.openM += m;
    out.addedM += inputOpen ? (len * added) / 3 : m;
    // Class: the triangle's normal and where the edge lies on it.
    const t = e.tri;
    const ux = tris[t + 3]! - tris[t]!, uy = tris[t + 4]! - tris[t + 1]!, uz = tris[t + 5]! - tris[t + 2]!;
    const vx = tris[t + 6]! - tris[t]!, vy = tris[t + 7]! - tris[t + 1]!, vz = tris[t + 8]! - tris[t + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nyn = ny / (Math.hypot(nx, ny, nz) || 1);
    const vertical = Math.abs(s[4] - s[1]) > 0.7 * len;
    const edgeY = (s[1] + s[4]) / 2, oy = tris[e.other + 1]!;
    const cls = nyn > 0.35 ? 'roof edge' : nyn < -0.35 ? 'underside edge' : vertical ? 'wall side' : edgeY > oy ? 'wall top' : 'wall bottom';
    out.byClass[cls] = (out.byClass[cls] ?? 0) + m;
    if (list) {
      const mid: [number, number, number] = [(s[0] + s[3]) / 2, (s[1] + s[4]) / 2, (s[2] + s[5]) / 2];
      (out.edges ??= []).push({ cls, a: [s[0], s[1], s[2]].map((v) => +v.toFixed(2)), b: [s[3], s[4], s[5]].map((v) => +v.toFixed(2)), gap: +triGrid.dist(mid, e.tri, 1).toFixed(3) });
    }
  });
  return out;
}

/** Each triangle once (same corners within 1 mm). */
function onceEach(t: Float32Array): Float32Array {
  const seen = new Set<string>();
  const out: number[] = [];
  const k = (i: number) => `${Math.round(t[i]! * 1000)},${Math.round(t[i + 1]! * 1000)},${Math.round(t[i + 2]! * 1000)}`;
  for (let i = 0; i + 8 < t.length; i += 9) {
    const id = [k(i), k(i + 3), k(i + 6)].sort().join(' ');
    if (seen.has(id)) continue;
    seen.add(id);
    for (let j = 0; j < 9; j++) out.push(t[i + j]!);
  }
  return new Float32Array(out);
}

if (import.meta.main) await main();

/** What world/place.ts linked to a building (links.json, as the explorer passes it): a lift's rope, a station's track. */
function linksOf(link: { rope?: unknown; rail?: { at?: unknown } } | undefined): Record<string, unknown> {
  return { ...(link?.rope ? { rope: link.rope } : {}), ...(link?.rail?.at ? { railAt: link.rail.at } : {}) };
}

async function main(): Promise<void> {
const [outFile, ...areas] = process.argv.slice(2);
const builder = await nodeBuilder();
const report: Record<string, unknown> = {};
for (const area of areas) {
  const doc = JSON.parse(readFileSync(`world/out/${area}/placements.json`, 'utf8')) as PlacementsDoc;
  const meta = JSON.parse(readFileSync(`world/out/${area}/meshes.json`, 'utf8')) as { index: Record<string, [number, number]>; ground?: Record<string, [number, number, number, number, number]> };
  const linked = (existsSync(`world/out/${area}/links.json`) ? JSON.parse(readFileSync(`world/out/${area}/links.json`, 'utf8')) : {}) as { links?: Record<string, { rope?: unknown; rail?: { at?: unknown } }> };
  const index = meta.index;
  const gbin = readFileSync(`world/out/${area}/ground.bin`);
  const terrain = new Float32Array(gbin.buffer, gbin.byteOffset, gbin.byteLength / 4);
  const bin = readFileSync(`world/out/${area}/meshes.bin`);
  const data = new Float32Array(bin.buffer, bin.byteOffset, bin.byteLength / 4);
  const total = { buildings: 0, input: { openM: 0, withGaps: 0, byClass: {} as Record<string, number> }, output: { openM: 0, addedM: 0, withGaps: 0, withAdded: 0, cutM: 0, byClass: {} as Record<string, number> }, failed: 0 };
  const worst: Array<{ fid: string; id: string; at: number[]; inputM: number; outputM: number; addedM: number; classes: Record<string, number> }> = [];
  const neighbours = areaSurfaces(data, index);
  clearLiteralMeshes();
  for (const p of doc.placements) {
    if (p.domain !== 'buildings' || p.anchor?.type !== 'building') continue;
    const e = index[p.fid];
    if (!e) continue;
    const tris = data.slice(e[0] * 9, (e[0] + e[1]) * 9);
    for (let i = 0; i + 2 < tris.length; i += 3) {
      tris[i] = tris[i]! - p.at[0];
      tris[i + 1] = tris[i + 1]! - p.at[1];
      tris[i + 2] = tris[i + 2]! - p.at[2];
    }
    total.buildings++;
    const g = meta.ground?.[p.fid];
    const ground = g ? groundOf(g, terrain, p.at) : undefined;
    const groundAt = ground ? groundSampler(ground) : undefined;
    const hidden = hiddenIn(tris);
    const gin = openEdges(tris, undefined, false, groundAt, hidden, neighbours(p.fid, p.at));
    // The input's own open edges: all its boundary edges, also those whose samples were hidden or
    // underground (the output splits them into pieces whose samples fall elsewhere).
    const inputGrid = new Grid(gin.boundarySegs);
    total.input.openM += gin.openM;
    if (gin.openM > 0.05) total.input.withGaps++;
    for (const [k, v] of Object.entries(gin.byClass)) total.input.byClass[k] = (total.input.byClass[k] ?? 0) + v;
    setLiteralMesh(p.fid, tris);
    if (ground) setLiteralGround(p.fid, ground);
    let built;
    try {
      built = builder.build(p.id, { seed: p.seed, lod: 0, anchor: p.anchor, inputs: { ...p.inputs, study: 'mesh', literal: p.fid, debugEnvelope: true, ...linksOf(linked.links?.[p.fid]), literalStage: process.env.LITERAL_STAGE ?? '3d' } });
    } catch (err) {
      total.failed++;
      continue;
    }
    const env = built.object.userData.envelope as Float32Array | undefined;
    built.object.traverse((o) => (o as { geometry?: { dispose(): void } }).geometry?.dispose());
    if (!env) continue;
    const gout = openEdges(env, built.object.userData.cuts as Float32Array, false, groundAt, hidden, neighbours(p.fid, p.at), (q) => inputGrid.near(q));
    total.output.openM += gout.openM;
    total.output.addedM += gout.addedM;
    if (gout.addedM > 0.05) total.output.withAdded++;
    total.output.cutM += gout.cutM;
    if (gout.openM > 0.05) total.output.withGaps++;
    for (const [k, v] of Object.entries(gout.byClass)) total.output.byClass[k] = (total.output.byClass[k] ?? 0) + v;
    worst.push({ fid: p.fid, id: p.id, at: p.at, inputM: +gin.openM.toFixed(1), outputM: +gout.openM.toFixed(1), addedM: +gout.addedM.toFixed(1), classes: Object.fromEntries(Object.entries(gout.byClass).map(([k, v]) => [k, +v.toFixed(1)])) });
  }
  worst.sort((a, b) => b.addedM - a.addedM || b.outputM - a.outputM);
  const r = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v)]));
  report[area] = {
    buildings: total.buildings,
    failed: total.failed,
    input: { openM: Math.round(total.input.openM), buildingsWithGaps: total.input.withGaps, byClass: r(total.input.byClass) },
    output: { openM: Math.round(total.output.openM), addedM: Math.round(total.output.addedM), buildingsWithGaps: total.output.withGaps, buildingsWithAdded: total.output.withAdded, openingOutlinesM: Math.round(total.output.cutM), byClass: r(total.output.byClass) },
    worst: worst.slice(0, 8),
  };
  console.log(area, JSON.stringify({ ...(report[area] as object), worst: undefined }));
}
writeFileSync(outFile!, JSON.stringify(report, null, 1));
}
