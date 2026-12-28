/**
 * What a measured building serves, for its literal mesh (generators/buildings/literal.ts): the rope
 * of a lift that ends at it, a railway station's track. Written by world/place.ts next to the
 * area's meshes (world/pipeline/literal.py) as world/out/<area>/links.json, because the links
 * depend on what the rules chose (the lift's catalogue entry: gauge, terminal rope height, carrier).
 *
 * - `links[building fid].rope`: an aerialway ending at the building (a `building` end of a lift
 *   line): where the line's end is (`at`, x z), the plan direction the ropes leave in (`dir`), the
 *   height they arrive at (`y`), the rope gauge, the carrier's size (`hang`: rope to carrier floor,
 *   `width` across the line, `kind`: the lift system) and `wallM`, the distance along the line from
 *   its end out to where it crosses the footprint. The height is the lift's own (terrain at the
 *   end plus the lift's terminal rope height), but for the cable systems never above the station's
 *   measured eave at the wall the line crosses less ROPE_UNDER_EAVE_M: the ropes come down to the
 *   station instead of running into its roof. Surface lifts keep their own height (their rope ends
 *   at an outdoor wheel).
 * - `liftEnds[lift fid]`: that height back to the lift ([first end, last end], relative to the
 *   lift's placement; null for an end without a station); `liftWalls[lift fid]`: the wall distances.
 * - `links[building fid].rail`: a railway station's nearest track (`at`: the nearest point of a
 *   railway line within RAIL_REACH_M, `distM`: its distance from the footprint, `side`: the
 *   footprint edge facing it).
 *
 * All positions are relative to the building's placement.
 */
import type { Placement } from './format.ts';

/** The ropes arrive at least this far below the eave of the wall they enter (portal lintel, clearance). */
export const ROPE_UNDER_EAVE_M = 1.1;
/** A railway station's track within this distance (m) of its footprint. */
export const RAIL_REACH_M = 40;
/** A lift's building end belongs to the station building within this distance (m) of it. */
export const ROPE_REACH_M = 8;
/** Lift systems whose ropes run into their station building (surface lifts end at an outdoor wheel). */
export const ROPE_SYSTEMS = new Set(['aerial-tramway', 'gondola', 'chairlift']);
/** Lift systems linked to the building they end at. */
export const LINKED_SYSTEMS = new Set([...ROPE_SYSTEMS, 't-bar', 'material-ropeway']);
const STATION_IDS = ['railway-station', 'station-town', 'station-city', 'mountain-railway-station'];

type P2 = [number, number];

export interface Rope {
  at: P2;
  dir: P2;
  y: number;
  gauge: number;
  hang: number;
  width: number;
  kind: string;
  wallM: number | null;
}

export interface Links {
  format: 'osw-literal-links';
  links: Record<string, { rope?: Rope; rail?: { at: P2; distM: number; side: number } }>;
  liftEnds: Record<string, Array<number | null>>;
  liftWalls: Record<string, Array<number | null>>;
}

/** A catalogue entry's fields, by id (undefined for an unknown id). */
export type EntryOf = (id: string) => Record<string, unknown> | undefined;

const r2 = (v: number) => Math.round(v * 100) / 100;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Highest point of a mesh (x y z triangles, relative to the placement) over the plan point (x, z). */
export function topAt(tri: Float32Array, x: number, z: number): number | undefined {
  let best: number | undefined;
  for (let i = 0; i + 8 < tri.length; i += 9) {
    const ax = tri[i]!, ay = tri[i + 1]!, az = tri[i + 2]!;
    const bx = tri[i + 3]!, by = tri[i + 4]!, bz = tri[i + 5]!;
    const cx = tri[i + 6]!, cy = tri[i + 7]!, cz = tri[i + 8]!;
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) <= 1e-9) continue;
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
    const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    const l3 = 1 - l1 - l2;
    if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
    const y = l1 * ay + l2 * by + l3 * cy;
    if (best === undefined || y > best) best = y;
  }
  return best;
}

function segPoint(p: P2, a: P2, b: P2): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]);
}

function inside(p: P2, ring: P2[]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

/** Intersection point of segments ab and cd (undefined when parallel or apart). */
function cross(a: P2, b: P2, c: P2, d: P2): P2 | undefined {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-12) return undefined;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return undefined;
  return [a[0] + rx * t, a[1] + rz * t];
}

const edges = (ring: P2[]) => ring.map((a, i) => [a, ring[(i + 1) % ring.length]!] as [P2, P2]);

/** Distance from a point to a polygon (0 inside). */
function polyPoint(ring: P2[], p: P2): number {
  if (inside(p, ring)) return 0;
  return Math.min(...edges(ring).map(([a, b]) => segPoint(p, a, b)));
}

/** Distance from a polygon to a polyline (0 where they touch or the line is inside). */
function polyLine(ring: P2[], line: P2[]): number {
  if (line.some((p) => inside(p, ring))) return 0;
  let d = Infinity;
  for (const [a, b] of edges(ring)) {
    for (let i = 0; i + 1 < line.length; i++) {
      const c = line[i]!, e = line[i + 1]!;
      if (cross(a, b, c, e)) return 0;
      d = Math.min(d, segPoint(a, c, e), segPoint(b, c, e), segPoint(c, a, b), segPoint(e, a, b));
    }
  }
  return d;
}

/** Area centroid of a ring. */
function centroid(ring: P2[]): P2 {
  let a = 0, x = 0, z = 0;
  for (const [p, q] of edges(ring)) {
    const k = p[0] * q[1] - q[0] * p[1];
    a += k;
    x += (p[0] + q[0]) * k;
    z += (p[1] + q[1]) * k;
  }
  if (Math.abs(a) < 1e-9) return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  return [x / (3 * a), z / (3 * a)];
}

/** The point of a polyline nearest to p. */
function nearestOn(line: P2[], p: P2): P2 {
  let best: P2 = line[0]!, bd = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
    const q: P2 = [a[0] + dx * t, a[1] + dz * t];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bd) [best, bd] = [q, d];
  }
  return best;
}

const pointsOf = (p: Placement) => ((p.anchor as { points?: P2[] } | undefined)?.points ?? []) as P2[];
const footprintOf = (p: Placement) => ((p.anchor as { footprint?: P2[] } | undefined)?.footprint ?? []) as P2[];
const anchorType = (p: Placement) => (p.anchor as { type?: string } | undefined)?.type;

/** The rope link of station `b` at end k (0 first, 1 last) of `lift`; `tri`: the station's mesh relative to b. */
export function ropeOf(lift: Placement, k: number, b: Placement, tri: Float32Array | undefined, entryOf: EntryOf): Rope | undefined {
  const pts = pointsOf(lift);
  const end = pts[k === 0 ? 0 : pts.length - 1]!, next = pts[k === 0 ? 1 : pts.length - 2]!;
  const e: P2 = [end[0] + lift.at[0], end[1] + lift.at[2]];
  const o: P2 = [next[0] + lift.at[0], next[1] + lift.at[2]];
  let f: P2 = [o[0] - e[0], o[1] - e[1]];
  const fl = Math.hypot(...f);
  if (fl < 1) return undefined;
  f = [f[0] / fl, f[1] / fl];
  const entry = entryOf(lift.id) ?? {};
  const carrier = (typeof entry.carrier === 'string' ? entryOf(entry.carrier) : undefined) ?? {};
  const ground = (lift.inputs.groundM as number[] | undefined) ?? [0, 0];
  let y = lift.at[1] + num(k === 0 ? ground[0] : ground[ground.length - 1], 0) + num(entry.terminalRopeM, 4.5) - b.at[1];
  const gauge = num(entry.ropeGaugeM, 4.9);
  const width = num(carrier.widthM, 2.6);
  const hang = num(carrier.hangerM, 2.3) + num(carrier.heightM, 1.4);
  const at: P2 = [e[0] - b.at[0], e[1] - b.at[2]];
  // Where the line meets the station: the footprint edge it crosses, on the side it leaves to.
  const a0: P2 = [at[0] - f[0] * 300, at[1] - f[1] * 300], a1: P2 = [at[0] + f[0] * 300, at[1] + f[1] * 300];
  let c: P2 | undefined, cs = -Infinity;
  for (const [p, q] of edges(footprintOf(b))) {
    const x = cross(a0, a1, p, q);
    if (!x) continue;
    const s = (x[0] - at[0]) * f[0] + (x[1] - at[1]) * f[1];
    if (s > cs) [c, cs] = [x, s];
  }
  const wallM = c ? r2(cs) : null;
  const osm = (lift.inputs.osm as Record<string, unknown> | undefined) ?? {};
  const kind = String(entry.system ?? osm.aerialway ?? '');
  if (c && tri && ROPE_SYSTEMS.has(kind)) {
    const n: P2 = [-f[1], f[0]];
    const half = (gauge + width) / 2;
    const tops: number[] = [];
    for (let i = 0; i < 7; i++) {
      const s = -half + (2 * half * i) / 6;
      const t = topAt(tri, c[0] - f[0] * 0.6 + n[0] * s, c[1] - f[1] * 0.6 + n[1] * s);
      if (t !== undefined) tops.push(t);
    }
    if (tops.length) y = Math.min(y, Math.min(...tops) - ROPE_UNDER_EAVE_M);
  }
  return { at: [r2(at[0]), r2(at[1])], dir: [r4(f[0]), r4(f[1])], y: r2(y), gauge, hang: r2(hang), width, kind, wallM };
}

/** The nearest railway line point within RAIL_REACH_M of a station's footprint. */
export function railOf(b: Placement, rails: Placement[]): { at: P2; distM: number; side: number } | undefined {
  const fp = footprintOf(b).map(([x, z]) => [x + b.at[0], z + b.at[2]] as P2);
  let best: { d: number; line: P2[] } | undefined;
  for (const r of rails) {
    const line = pointsOf(r).map(([x, z]) => [x + r.at[0], z + r.at[2]] as P2);
    const d = polyLine(fp, line);
    if (d <= RAIL_REACH_M && (!best || d < best.d)) best = { d, line };
  }
  if (!best) return undefined;
  const q = nearestOn(best.line, centroid(fp));
  // The footprint edge facing the track: the one nearest to that point.
  let side = 0, sd = Infinity;
  edges(fp).forEach(([a, c], i) => {
    const d = segPoint(q, a, c);
    if (d < sd) [side, sd] = [i, d];
  });
  return { at: [r2(q[0] - b.at[0]), r2(q[1] - b.at[2])], distM: Math.round(best.d * 10) / 10, side };
}

/**
 * Links of an area's buildings from its placements; `meshOf(fid)`: a building's measured mesh
 * relative to its placement (undefined without one).
 */
export function linksOf(placements: Placement[], entryOf: EntryOf, meshOf: (fid: string) => Float32Array | undefined): Links {
  const buildings = placements.filter((p) => p.domain === 'buildings' && anchorType(p) === 'building');
  const stations = buildings.filter((b) => b.inputs.lift).map((b) => ({ b, ring: footprintOf(b).map(([x, z]) => [x + b.at[0], z + b.at[2]] as P2) }));
  const out: Links = { format: 'osw-literal-links', links: {}, liftEnds: {}, liftWalls: {} };
  for (const lift of placements) {
    if (lift.domain !== 'lifts' || anchorType(lift) !== 'line' || pointsOf(lift).length < 2) continue;
    if (!LINKED_SYSTEMS.has(String(entryOf(lift.id)?.system))) continue;
    const ends = (lift.inputs.ends as string[] | undefined) ?? [];
    ends.slice(0, 2).forEach((kind, k) => {
      if (kind !== 'building') return;
      const pts = pointsOf(lift);
      const end = pts[k === 0 ? 0 : pts.length - 1]!;
      const e: P2 = [end[0] + lift.at[0], end[1] + lift.at[2]];
      let near: Placement | undefined, nd = Infinity;
      for (const s of stations) {
        const d = polyPoint(s.ring, e);
        if (d <= ROPE_REACH_M && d < nd) [near, nd] = [s.b, d];
      }
      if (!near) return;
      const rope = ropeOf(lift, k, near, meshOf(near.fid), entryOf);
      if (!rope) return;
      (out.links[near.fid] ??= {}).rope = rope;
      (out.liftEnds[lift.fid] ??= [null, null])[k] = r2(rope.y + near.at[1] - lift.at[1]);
      (out.liftWalls[lift.fid] ??= [null, null])[k] = rope.wallM;
    });
  }
  const rails = placements.filter((p) => p.domain === 'rail' && anchorType(p) === 'line' && pointsOf(p).length > 1);
  for (const b of buildings) {
    if (STATION_IDS.some((s) => b.id.includes(s)) || b.inputs.use === 'station') {
      const r = railOf(b, rails);
      if (r) (out.links[b.fid] ??= {}).rail = r;
    }
  }
  return out;
}
