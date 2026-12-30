/**
 * Bug crawl, the parts without a browser: where the rider samples a way, image blobs, severity
 * and clustering. Used by scripts/crawl/page.ts (in the Explorer page) and scripts/crawl/report.ts.
 *
 * The rules are the same everywhere: nothing here knows a place.
 */
import limits from '../../world/alignment-limits.json' with { type: 'json' };

export type V2 = [number, number];
export type V3 = [number, number, number];

/** Bug classes, most severe first (the order of the report). */
export const CLASSES = [
  'terrain-through-road',
  'hole',
  'inside-building',
  'wall-in-road',
  'floating',
  'buried',
  'rope-through-mesh',
  'pole-through-mesh',
  'z-fighting',
  'lod-pop',
  'sharp-kink',
  'pier-in-way',
  'closed-under-bridge',
  'bridge-part-outside',
] as const;
export type BugClass = (typeof CLASSES)[number];

/** How much a class weighs against the others (1 = a rider notices it at once). */
export const CLASS_WEIGHT: Record<BugClass, number> = {
  'terrain-through-road': 1,
  hole: 1,
  'inside-building': 1,
  'wall-in-road': 0.9,
  floating: 0.7,
  buried: 0.6,
  'rope-through-mesh': 0.6,
  'pole-through-mesh': 0.5,
  'z-fighting': 0.6,
  'lod-pop': 0.4,
  'sharp-kink': 0.8,
  'pier-in-way': 1,
  'closed-under-bridge': 1,
  'bridge-part-outside': 0.8,
};

/** Highways a rider rides (OSM `highway`); tunnels are left out (not modelled inside). */
export const RIDEABLE = new Set(['primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'track', 'cycleway']);
/** Ways for walkers, ridden only where bicycles are allowed (`bicycle=yes|designated|permissive`). */
export const BICYCLE_IF_ALLOWED = new Set(['path', 'bridleway', 'pedestrian', 'footway']);

/** A way the rider rides, from its OSM tags. */
export function rideable(tags: Record<string, unknown>): boolean {
  const hw = String(tags.highway ?? '');
  if ((tags.tunnel && tags.tunnel !== 'no') || tags.area === 'yes') return false;
  if (RIDEABLE.has(hw)) return tags.bicycle !== 'no';
  return BICYCLE_IF_ALLOWED.has(hw) && ['yes', 'designated', 'permissive'].includes(String(tags.bicycle ?? ''));
}

/** The pipeline's alignment limits (world/pipeline/alignment.py): one source for both. */
const LIMITS = limits.classes as unknown as Record<string, [number, number, number]>;
const NARROW_REGIONS = new Set(limits.narrowRegions);

/** Alignment class of a way, as world/pipeline/alignment.py `class_of` (undefined: not aligned). */
export function alignClassOf(tags: Record<string, unknown>, region?: string): string | undefined {
  const rw = tags.railway === undefined ? '' : String(tags.railway), hw = tags.highway === undefined ? '' : String(tags.highway);
  if (rw) {
    if (rw === 'tram' || rw === 'funicular') return rw;
    if (!['rail', 'narrow_gauge', 'light_rail', 'subway', 'monorail'].includes(rw) || tags.service === 'yard') return undefined;
    if (tags.rack !== undefined && tags.rack !== 'no') return 'rack';
    if (['light_rail', 'subway', 'monorail'].includes(rw)) return 'light-rail';
    const g = Number.parseFloat(String(tags.gauge ?? '').split(';')[0]!);
    const gauge = Number.isFinite(g) ? g : undefined;
    if (rw === 'narrow_gauge' || (gauge !== undefined && gauge < 1435) || (gauge === undefined && region !== undefined && NARROW_REGIONS.has(region))) return 'metre';
    return tags.service ? 'rail-service' : 'rail';
  }
  if (!hw || tags.area === 'yes') return undefined;
  if (hw === 'motorway' || hw === 'trunk') return 'motorway';
  if (hw.endsWith('_link')) return ['motorway_link', 'trunk_link', 'primary_link'].includes(hw) ? 'link' : 'tertiary';
  if (hw === 'primary' || hw === 'secondary' || hw === 'tertiary') return hw;
  if (hw === 'unclassified' || hw === 'residential' || hw === 'road') return 'minor';
  if (hw === 'living_street' || hw === 'service' || hw === 'track') return 'lane';
  if (hw === 'cycleway' || (hw === 'path' && tags.bicycle === 'designated')) return 'cycleway';
  return undefined;
}

/**
 * Smallest radius (m) a line may turn at: its alignment class's floor (R_floor), the same limit
 * the pipeline fits to and its audit checks. Like the audit, the crawl fails a turn only below
 * R_floor / FLOOR_TOLERANCE (a drawn polyline read over a few metres), so it reports what the
 * audit would fail.
 */
export const FLOOR_TOLERANCE = 1.25;

export function minRadiusOf(tags: Record<string, unknown>, region?: string): { cls: string; r: number } | undefined {
  const cls = alignClassOf(tags, region);
  return cls === undefined ? undefined : { cls, r: LIMITS[cls]![1] };
}

/**
 * Where a plan polyline turns tighter than `minR`: the heading change over a window of `windowM`
 * (centred, every metre) gives the radius R = window / Δθ. Runs below minR are one kink each, at
 * their tightest point. Line ends (half a window) are left out.
 */
export function kinks(points: V2[], minR: number, windowM = 6): Array<{ at: V2; s: number; r: number; turnDeg: number }> {
  const segs: Array<{ s0: number; l: number; h: number; a: V2 }> = [];
  let acc = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) continue;
    segs.push({ s0: acc, l, h: Math.atan2(b[1] - a[1], b[0] - a[0]), a });
    acc += l;
  }
  const L = acc, out: Array<{ at: V2; s: number; r: number; turnDeg: number }> = [];
  if (!segs.length || L < windowM) return out;
  const seg = (s: number) => {
    let i = 0;
    while (i < segs.length - 1 && segs[i]!.s0 + segs[i]!.l < s) i++;
    return segs[i]!;
  };
  let run: { at: V2; s: number; r: number; turnDeg: number } | null = null;
  for (let s = windowM / 2; s <= L - windowM / 2; s += 1) {
    let d = seg(s + windowM / 2).h - seg(s - windowM / 2).h;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const r = Math.abs(d) > 1e-9 ? windowM / Math.abs(d) : Infinity;
    if (r < minR) {
      const g = seg(s), t = (s - g.s0) / g.l, b = points[points.indexOf(g.a) + 1] ?? g.a;
      const at: V2 = [g.a[0] + (b[0] - g.a[0]) * t, g.a[1] + (b[1] - g.a[1]) * t];
      if (!run) out.push((run = { at, s, r, turnDeg: (Math.abs(d) * 180) / Math.PI }));
      else if (r < run.r) Object.assign(run, { at, s, r, turnDeg: (Math.abs(d) * 180) / Math.PI });
    } else run = null;
  }
  return out;
}

/** Drawn width of a way without a width (world/pipeline/ways.py DEFAULT_WIDTH). */
export const DEFAULT_WIDTH: Record<string, number> = {
  primary: 7, secondary: 6.4, tertiary: 5.6, unclassified: 4.6, residential: 4.8, living_street: 4, service: 3.4,
  pedestrian: 4, track: 3, cycleway: 2.2, footway: 1.6, bridleway: 1.6, path: 1.2,
};

export interface Way {
  fid: string;
  highway: string;
  widthM: number;
  /** The drawn width at each point, where it follows the gap between facades (`inputs.widthsM`). */
  widthsM?: number[];
  /** The way's line, world x z, with its surface height y (the road profile). */
  points: V3[];
}

export interface Sample {
  /** Way fid and index of the sample along it. */
  fid: string;
  k: number;
  highway: string;
  widthM: number;
  /** Rider position on the surface (world). */
  at: V3;
  /** Unit plan direction of travel. */
  dir: V2;
  /** Grade along the way (rise / run) at the sample. */
  grade: number;
  /** Distance along the way (m). */
  s: number;
  /** The road ahead to the next sample, every `stepM` metres: surface points (world). */
  ahead: V3[];
}

/** Length of a polyline in plan. */
export function lengthOf(points: V3[]): number {
  let l = 0;
  for (let i = 1; i < points.length; i++) l += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![2] - points[i - 1]![2]);
  return l;
}

/** Point and plan direction at distance s along a polyline (clamped). */
export function along(points: V3[], s: number): { p: V3; dir: V2; grade: number } {
  let acc = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (l < 1e-9) continue;
    if (acc + l >= s || i === points.length - 1) {
      const t = Math.max(0, Math.min(1, (s - acc) / l));
      return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], dir: [(b[0] - a[0]) / l, (b[2] - a[2]) / l], grade: (b[1] - a[1]) / l };
    }
    acc += l;
  }
  const p = points[0] ?? [0, 0, 0];
  return { p: [...p] as V3, dir: [1, 0], grade: 0 };
}

/** Drawn width of a way at distance s along it: its width at the nearest point where it varies, else its one width. */
export function widthAt(way: Way, s: number): number {
  const ws = way.widthsM;
  if (!ws || ws.length !== way.points.length) return way.widthM;
  let acc = 0, best = 0, bestD = Infinity;
  for (let i = 0; i < way.points.length; i++) {
    if (i > 0) acc += Math.hypot(way.points[i]![0] - way.points[i - 1]![0], way.points[i]![2] - way.points[i - 1]![2]);
    if (Math.abs(acc - s) < bestD) { bestD = Math.abs(acc - s); best = i; }
  }
  return ws[best]!;
}

/** Samples every `spacingM` along a way (the first at half the spacing), each with the road ahead every `stepM`. */
export function samplesOf(way: Way, spacingM: number, stepM = 2): Sample[] {
  const L = lengthOf(way.points);
  const out: Sample[] = [];
  for (let s = Math.min(spacingM / 2, L / 2), k = 0; s < L; s += spacingM, k++) {
    const { p, dir, grade } = along(way.points, s);
    const ahead: V3[] = [];
    for (let t = 0; t <= Math.min(spacingM, L - s) + 1e-6; t += stepM) ahead.push(along(way.points, s + t).p);
    out.push({ fid: way.fid, k, highway: way.highway, widthM: widthAt(way, s), at: p, dir, grade, s, ahead });
  }
  return out;
}

/** Explorer camera string (explorer/app.ts scheduleHash): x,y,z,yawDeg,pitchDeg; yaw = atan2(−dx, −dz). */
export function camOf(eye: V3, dir: V2, pitchDeg: number): string {
  const yaw = (Math.atan2(-dir[0], -dir[1]) * 180) / Math.PI;
  return [eye[0], eye[1], eye[2], yaw, pitchDeg].map((v) => v.toFixed(1)).join(',');
}

/** The rider's eye (1.6 m above the surface, looking along the way with its grade) and the chase view (6 m behind, 3 m up, looking at the rider). */
export function viewsOf(s: Sample, eyeM = 1.6, behindM = 6, upM = 3): Array<{ view: 'rider' | 'chase'; eye: V3; cam: string }> {
  const [x, y, z] = s.at, [dx, dz] = s.dir;
  const rider: V3 = [x, y + eyeM, z];
  const chase: V3 = [x - dx * behindM, y + upM, z - dz * behindM];
  const riderPitch = (Math.atan(s.grade) * 180) / Math.PI - 3;
  const chasePitch = (-Math.atan2(upM - 1.2, behindM) * 180) / Math.PI;
  return [
    { view: 'rider', eye: rider, cam: camOf(rider, s.dir, riderPitch) },
    { view: 'chase', eye: chase, cam: camOf(chase, s.dir, chasePitch) },
  ];
}

export interface Blob {
  n: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  cx: number;
  cy: number;
}

/** 4-connected components of a mask (row-major, w × h), at least `minN` pixels each, largest first. */
export function blobs(mask: Uint8Array, w: number, h: number, minN = 1): Blob[] {
  const seen = new Uint8Array(mask.length);
  const out: Blob[] = [];
  const stack: number[] = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || seen[i]) continue;
    let n = 0, sx = 0, sy = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      const x = j % w, y = (j - x) / w;
      n++;
      sx += x;
      sy += y;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
      const nb = [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1];
      for (const k of nb) if (k >= 0 && mask[k] && !seen[k]) {
        seen[k] = 1;
        stack.push(k);
      }
    }
    if (n >= minN) out.push({ n, x0, y0, x1, y1, cx: sx / n, cy: sy / n });
  }
  return out.sort((a, b) => b.n - a.n);
}

/** Pixels whose colour differs by more than `threshold` (sum of |ΔR|+|ΔG|+|ΔB|, 0–765) between two RGBA images. */
export function diffMask(a: Uint8Array, b: Uint8Array, threshold: number): Uint8Array {
  const n = Math.min(a.length, b.length) >> 2;
  const m = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const k = i * 4;
    if (Math.abs(a[k]! - b[k]!) + Math.abs(a[k + 1]! - b[k + 1]!) + Math.abs(a[k + 2]! - b[k + 2]!) > threshold) m[i] = 1;
  }
  return m;
}

/** Opens a mask by one pixel (drops single-pixel edge shimmer): a pixel stays when at least `k` of its 8 neighbours are set. */
export function dense(mask: Uint8Array, w: number, h: number, k = 3): Uint8Array {
  const out = new Uint8Array(mask.length);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (!mask[i]) continue;
    let c = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && mask[i + dy * w + dx]) c++;
    if (c >= k) out[i] = 1;
  }
  return out;
}

export interface Hit {
  cls: BugClass;
  area: string;
  /** World position of the bug. */
  at: V3;
  /** Which camera saw it ('geometry': found by a scene query along the road). */
  view: 'rider' | 'chase' | 'geometry';
  /** Size of the bug in its class's unit (m for gaps and depths, share of the frame for image classes). */
  measure: number;
  /** Distance from the rider (m). */
  distM: number;
  detail: string;
  placement?: { fid: string; id: string; domain: string };
  /** Camera string of the view that shows it. */
  cam: string;
  /** Evidence image (file name, relative to the report). */
  evidence?: string;
  sample: { fid: string; k: number; highway: string };
}

/** Magnitude of a hit in 0–1: what its measure means to a rider. */
export function magnitude(h: Pick<Hit, 'cls' | 'measure'>): number {
  const m = h.measure;
  switch (h.cls) {
    case 'terrain-through-road': return clamp01(m / 0.3); // 30 cm of ground over the road
    case 'sharp-kink': return clamp01(m); // share of the class minimum radius missing
    case 'bridge-part-outside': return clamp01(m / 5);
    case 'floating': return clamp01(m / 1);
    case 'buried': return clamp01(m);
    case 'hole':
    case 'z-fighting':
    case 'lod-pop': return clamp01(m / 0.01); // 1 % of the frame
    default: return clamp01(0.5 + m / 4);
  }
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Severity: class weight × magnitude × nearness (full within 30 m, a third at 300 m). */
export function severity(h: Pick<Hit, 'cls' | 'measure' | 'distM'>): number {
  const near = h.distM <= 30 ? 1 : Math.max(1 / 3, 30 / h.distM);
  return CLASS_WEIGHT[h.cls] * (0.25 + 0.75 * magnitude(h)) * near;
}

export interface Cluster {
  cls: BugClass;
  key: string;
  severity: number;
  hits: Hit[];
  top: Hit;
}

/**
 * Duplicates: the same class on the same object (placement fid), else the same class within
 * `radiusM` of a cluster's first hit. Clusters ranked by their worst hit, then by count.
 */
export function cluster(hits: Hit[], radiusM = 15): Cluster[] {
  const out: Cluster[] = [];
  const byKey = new Map<string, Cluster>();
  const sorted = [...hits].sort((a, b) => severity(b) - severity(a));
  for (const h of sorted) {
    const c0 = h.placement ? byKey.get(`${h.cls}|${h.placement.fid}`) : out.find((q) => q.cls === h.cls && !q.top.placement && Math.hypot(q.top.at[0] - h.at[0], q.top.at[2] - h.at[2]) <= radiusM);
    let c = c0;
    if (!c) {
      const key = h.placement ? `${h.cls}|${h.placement.fid}` : `${h.cls}|${h.at[0].toFixed(0)},${h.at[2].toFixed(0)}`;
      c = { cls: h.cls, key, severity: severity(h), hits: [], top: h };
      out.push(c);
      if (h.placement) byKey.set(key, c);
    }
    c.hits.push(h);
  }
  return out.sort((a, b) => b.severity - a.severity || b.hits.length - a.hits.length);
}
