/**
 * The area package format (docs/EXPLORER.md) and the rule application that turns features into
 * placements. Pure functions: used by world/place.ts (Node), the Explorer (browser) and the tests.
 *
 * Local frame of a package (the same as the generators' anchors): x = east − E0, z = −(north − N0),
 * y = height above sea − baseM, in metres.
 */
import type { Anchor, Vec2 } from '../core/generator.ts';
import { decide, type Rule, type RuleTable } from '../core/rules.ts';

export type Vec3 = [number, number, number];

/** What the Python pipeline writes per real object (features.json). */
export type FeatureDomain = 'buildings' | 'roads' | 'rail' | 'waterways' | 'water' | 'ground' | 'trees' | 'hedges' | 'points' | 'junctions' | 'lifts' | 'bridges' | 'portals';

export interface Feature {
  fid: string;
  domain: FeatureDomain;
  source?: Record<string, string>;
  seed: number;
  /** Anchor point in the local frame. */
  at: Vec3;
  yaw?: number;
  inputs: Record<string, unknown>;
  /** Buildings: the measured shell, footprint relative to `at`. */
  anchor?: Extract<Anchor, { type: 'building' }>;
  /** Lines (roads, rail, waterways, hedges, lifts): [x, y, z] relative to `at`, with heights. */
  line?: Vec3[];
  /** Areas (water, ground): [x, z] relative to `at`. */
  ring?: Vec2[];
  /** Islands in a water area: rings like `ring`. */
  holes?: Vec2[][];
  /**
   * River areas: the waterway centre lines inside, [x, y, z] relative to `at` in the direction of
   * flow. The surface lies at the level of the nearest point of these lines (sloped water).
   */
  flow?: Vec3[][];
  bridge?: boolean;
  partM2?: number;
  /** Junctions: the road edges that meet at the node and which of their ends lies there. */
  arms?: Array<{ fid: string; end: 'start' | 'end' }>;
}

export interface Unplaced {
  fid: string;
  domain: string;
  reason: string;
  id?: string;
  at?: number[];
  [key: string]: unknown;
}

export interface FeaturesDoc {
  format: 'osw-features';
  version: number;
  area: string;
  background: Record<string, unknown>;
  features: Feature[];
  unplaced: Unplaced[];
  stats: Record<string, unknown>;
}

/** Which rule decided, for the inspector and the report. */
export interface RuleRef {
  /** Rules file, e.g. rules/buildings.yaml. */
  table: string;
  domain: string;
  /** Index of the rule in the table (0-based). */
  index: number;
  /** The table's last rule (no `when`) decided: data was missing or unusual. */
  default: boolean;
  note?: string;
}

export type PlacementDomain = FeatureDomain | 'vegetation-area' | 'bridges';

export interface Placement {
  /** Feature this placement comes from (features.json). */
  fid: string;
  domain: PlacementDomain;
  /** Catalogue ID to build. */
  id: string;
  /** Other named results of the decision (water ensemble, forest edge, road surface …). */
  also?: Record<string, string>;
  rule: RuleRef;
  /** Further tables consulted for the same feature (road surface; props after pois). */
  extra?: Array<RuleRef & { id: string }>;
  seed: number;
  at: Vec3;
  /** Rotation about +y in radians (three.js convention: the object's −z turns to (−sin, −cos)). */
  yaw: number;
  /** The rule inputs, passed to the generator as `inputs` (measured footprint, height, width …). */
  inputs: Record<string, unknown>;
  /** Mapped geometry relative to `at` (building shell, line, area ring). */
  anchor?: Anchor;
  /** Line anchors: height of each point relative to at[1] (road profile and water level). */
  heights?: number[];
  /** River areas: flow reference lines with their water level (Feature.flow). */
  flow?: Vec3[][];
  bridge?: boolean;
}

export interface PlacementsDoc {
  format: 'osw-placements';
  version: 1;
  area: string;
  built: string;
  /** Decision for ground without a mapped polygon. */
  background: { id: string; rule: RuleRef; inputs: Record<string, unknown> };
  placements: Placement[];
  unplaced: Unplaced[];
  /** Feature id of each value in landcover.png (value − 1), in the raster's order. */
  landcoverIndex: string[];
  /**
   * Ways the roads rules do not model (pedestrian ways, rules/roads.yaml `none`) that lie on the
   * ground: the Explorer paints them into the terrain in their decided surface.
   */
  groundWays?: GroundWay[];
  timings: Record<string, number>;
}

/** A way painted on the ground (the terrain's colour and grain), not modelled. */
export interface GroundWay {
  fid: string;
  /** Decided road surface (rules/road-surface.yaml). */
  surface: string;
  widthM: number;
  at: Vec3;
  /** [x, z] relative to `at`. */
  points: Vec2[];
}

/** Whether a way lies on the ground: not on a bridge, in a tunnel, indoors, covered or below ground level. */
export function onGround(osm: Record<string, unknown>): boolean {
  const yes = (k: string) => osm[k] !== undefined && osm[k] !== null && osm[k] !== 'no';
  if (yes('bridge') || yes('tunnel') || yes('indoor') || yes('covered') || osm.highway === 'corridor') return false;
  return !(Number(osm.layer) < 0 || Number(osm.level) < 0);
}

/** Width of a way without a mapped or fitted width, by class (as world/pipeline/ways.py DEFAULT_WIDTH). */
const GROUND_WAY_WIDTH: Record<string, number> = { pedestrian: 4, footway: 1.6, steps: 1.6, path: 1.2, bridleway: 1.6 };

export const PLACEMENTS_VERSION = 1;

/** Rule tables by their `domain:` field. */
export function tablesByDomain(tables: RuleTable[]): Map<string, RuleTable> {
  return new Map(tables.map((t) => [t.domain, t]));
}

/** Which table decides each feature domain (first), and which further tables add to it. */
export const DOMAIN_TABLES: Record<FeatureDomain, string> = {
  buildings: 'buildings',
  roads: 'roads',
  rail: 'transit',
  waterways: 'water-body',
  water: 'water-body',
  ground: 'ground',
  trees: 'vegetation',
  hedges: 'vegetation',
  points: 'pois',
  junctions: 'junctions',
  lifts: 'transit-lifts',
  // One structure per bridge (deck, piers, abutments, railing), which may carry several ways
  // (world/pipeline/bridges.py); the ways are drawn on top of it.
  bridges: 'road-structures',
  // A portal at every tunnel mouth (world/pipeline/portals.py): face, opening, wing walls.
  portals: 'road-structures',
};

/** The ID to build from a rule's `then` (a string, or the main entry of a map). */
export function mainId(then: Rule['then']): { id: string; also?: Record<string, string> } {
  if (typeof then === 'string') return { id: then };
  const order = ['asset', 'surface', 'area', 'ensemble', 'profile'];
  const key = order.find((k) => typeof then[k] === 'string') ?? Object.keys(then)[0]!;
  const also: Record<string, string> = {};
  for (const [k, v] of Object.entries(then)) if (k !== key) also[k] = v;
  return { id: then[key]!, also: Object.keys(also).length ? also : undefined };
}

function ref(table: RuleTable, index: number): RuleRef {
  const rule = table.rules[index]!;
  return {
    table: table.file ?? table.domain,
    domain: table.domain,
    index,
    default: index === table.rules.length - 1 && !rule.when,
    ...(rule.note ? { note: rule.note } : {}),
  };
}

/** One decision: the rule and the ID, or null when the table has no default. */
export function decideId(table: RuleTable, inputs: Record<string, unknown>): { id: string; also?: Record<string, string>; rule: RuleRef } | null {
  const d = decide(table, inputs);
  if (!d) return null;
  return { ...mainId(d.rule.then), rule: ref(table, d.index) };
}

/** Ground polygons that also get a vegetation composition (forest, orchard, heath). */
export function isVegetationArea(inputs: Record<string, unknown>): boolean {
  const osm = (inputs.osm ?? {}) as Record<string, unknown>;
  return (
    inputs.landcover === 'forest' ||
    inputs.landcover === 'orchard' ||
    osm.landuse === 'forest' ||
    osm.landuse === 'orchard' ||
    osm.natural === 'wood' ||
    osm.natural === 'heath' ||
    osm.natural === 'scrub'
  );
}

/** "Nothing to place" results of a table (POIs that are props; props that are not drawn). */
const NONE = new Set(['assets/props/none', 'none']);

export interface PlaceOptions {
  /** Whether a catalogue ID exists; unknown IDs become unplaced. */
  has?: (id: string) => boolean;
}

/**
 * Applies the rules to every feature. Never throws on data: anything that cannot be placed is
 * listed in `unplaced` with the reason.
 */
export function placeFeatures(doc: FeaturesDoc, tables: RuleTable[], options: PlaceOptions = {}): Omit<PlacementsDoc, 'built' | 'timings'> {
  const byDomain = tablesByDomain(tables);
  const placements: Placement[] = [];
  const unplaced: Unplaced[] = [...doc.unplaced];
  const groundWays: GroundWay[] = [];
  const has = options.has ?? (() => true);

  const add = (f: Feature, domain: PlacementDomain, d: NonNullable<ReturnType<typeof decideId>>, extra?: Placement['extra']): void => {
    if (NONE.has(d.id)) {
      unplaced.push({ fid: f.fid, domain, reason: `the rules give nothing to place (${d.id})`, id: d.id, rule: `${d.rule.table}#${d.rule.index + 1}` });
      return;
    }
    if (!has(d.id)) {
      unplaced.push({ fid: f.fid, domain, reason: `catalogue has no ${d.id}`, id: d.id, rule: `${d.rule.table}#${d.rule.index + 1}` });
      return;
    }
    const p: Placement = { fid: f.fid, domain, id: d.id, rule: d.rule, seed: f.seed >>> 0, at: f.at, yaw: f.yaw ?? 0, inputs: f.arms ? { ...f.inputs, arms: f.arms } : f.inputs };
    if (d.also) p.also = d.also;
    if (extra?.length) p.extra = extra;
    if (f.anchor) p.anchor = f.anchor;
    else if (f.line) {
      p.anchor = { type: 'line', points: f.line.map(([x, , z]) => [x, z] as Vec2) };
      p.heights = f.line.map(([, y]) => y);
    } else if (f.ring) p.anchor = f.holes?.length ? { type: 'area', ring: f.ring, holes: f.holes } : { type: 'area', ring: f.ring };
    if (f.flow?.length) p.flow = f.flow;
    if (f.bridge) p.bridge = true;
    placements.push(p);
  };

  for (const f of doc.features) {
    const tableName = DOMAIN_TABLES[f.domain];
    const table = tableName ? byDomain.get(tableName) : undefined;
    if (!table) {
      unplaced.push({ fid: f.fid, domain: f.domain, reason: `no rule table "${tableName}"` });
      continue;
    }
    const d = decideId(table, f.inputs);
    if (!d) {
      unplaced.push({ fid: f.fid, domain: f.domain, reason: `no rule of ${table.file} matched and it has no default` });
      continue;
    }
    if (f.domain === 'roads') {
      const surfaceTable = byDomain.get('road-surface');
      const s = surfaceTable ? decideId(surfaceTable, f.inputs) : null;
      if (s) d.also = { ...(d.also ?? {}), surface: s.id };
      const osm = (f.inputs.osm ?? {}) as Record<string, unknown>;
      if (NONE.has(d.id) && s && f.line && f.line.length > 1 && onGround(osm)) {
        // Not modelled, but still a way on the ground (a lane, a square, a trail): painted.
        const w = Number(f.inputs.widthM) || GROUND_WAY_WIDTH[String(osm.highway)] || 1.5;
        groundWays.push({ fid: f.fid, surface: s.id, widthM: Math.round(w * 10) / 10, at: f.at, points: f.line.map(([x, , z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10] as Vec2) });
      }
      // The generator draws the decided surface (generators/roads/profile.ts `withSurface`).
      add(s ? { ...f, inputs: { ...f.inputs, surface: s.id } } : f, 'roads', d, s ? [{ ...s.rule, id: s.id }] : undefined);
    } else if (f.domain === 'points') {
      // POIs first; when that gives "none", the props table decides.
      if (NONE.has(d.id)) {
        const props = byDomain.get('props');
        const p = props ? decideId(props, f.inputs) : null;
        if (p) add(f, 'points', p, [{ ...d.rule, id: d.id }]);
        else unplaced.push({ fid: f.fid, domain: 'points', reason: 'no props table' });
      } else add(f, 'points', d);
    } else add(f, f.domain, d);


    if (f.domain === 'ground' && isVegetationArea(f.inputs)) {
      const veg = byDomain.get('vegetation');
      const v = veg ? decideId(veg, f.inputs) : null;
      if (v && v.id.startsWith('ensembles/')) add(f, 'vegetation-area', v);
    }
  }

  const groundTable = byDomain.get('ground');
  const bg = groundTable ? decideId(groundTable, doc.background) : null;
  return {
    format: 'osw-placements',
    version: PLACEMENTS_VERSION,
    area: doc.area,
    background: { id: bg?.id ?? 'surfaces/ground/meadow', rule: bg?.rule ?? { table: 'none', domain: 'ground', index: -1, default: true }, inputs: doc.background },
    placements,
    unplaced,
    landcoverIndex: doc.features.filter((f) => f.domain === 'ground').map((f) => f.fid),
    ...(groundWays.length ? { groundWays } : {}),
  };
}

/** Problems with a placements document (format checks for tests and the Explorer). */
export function checkPlacements(doc: PlacementsDoc): string[] {
  const out: string[] = [];
  if (doc.format !== 'osw-placements') out.push('format must be "osw-placements"');
  if (doc.version !== PLACEMENTS_VERSION) out.push(`version must be ${PLACEMENTS_VERSION}`);
  const fids = new Set<string>();
  doc.placements.forEach((p, i) => {
    const where = `placement ${i} (${p.fid})`;
    const key = `${p.domain}|${p.fid}`;
    if (fids.has(key)) out.push(`${where}: duplicate`);
    fids.add(key);
    if (typeof p.id !== 'string' || !/^[a-z0-9-]+(\/[a-z0-9-]+)+$/.test(p.id)) out.push(`${where}: bad catalogue id ${p.id}`);
    if (!Array.isArray(p.at) || p.at.length !== 3 || p.at.some((v) => !Number.isFinite(v))) out.push(`${where}: bad position`);
    if (!Number.isFinite(p.yaw)) out.push(`${where}: bad yaw`);
    if (!Number.isInteger(p.seed) || p.seed < 0 || p.seed > 0xffffffff) out.push(`${where}: seed must be a 32-bit unsigned integer`);
    if (!p.rule || typeof p.rule.table !== 'string' || !Number.isInteger(p.rule.index)) out.push(`${where}: missing rule reference`);
    if (p.anchor?.type === 'line') {
      if (p.anchor.points.length < 2) out.push(`${where}: a line needs two points`);
      if (!p.heights || p.heights.length !== p.anchor.points.length) out.push(`${where}: one height per line point`);
    }
    if (p.anchor?.type === 'building') {
      if (p.anchor.footprint.length < 3) out.push(`${where}: footprint needs three points`);
      if (!(p.anchor.ridgeM >= p.anchor.eaveM)) out.push(`${where}: ridge below eave`);
    }
    if (p.anchor?.type === 'area' && p.anchor.ring.length < 3) out.push(`${where}: ring needs three points`);
    if (p.anchor?.type === 'area' && p.anchor.holes?.some((h) => h.length < 3)) out.push(`${where}: a hole needs three points`);
    if (p.flow && (p.anchor?.type !== 'area' || p.flow.some((l) => l.length < 2 || l.some((v) => v.length !== 3 || v.some((x) => !Number.isFinite(x)))))) {
      out.push(`${where}: flow lines need an area and two [x, y, z] points each`);
    }
  });
  return out;
}

/** Stable hash of a placement's build inputs: equal hashes build equal objects (instancing). */
export function inputsHash(value: unknown): string {
  let h = 0x811c9dc5;
  const s = JSON.stringify(value, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** Counts for the report: per catalogue id, defaults per table, unplaced by reason. */
export function summarise(doc: PlacementsDoc): {
  byId: Record<string, number>;
  byDomain: Record<string, number>;
  defaults: Record<string, { count: number; id: string; examples: string[] }>;
  unplaced: Record<string, number>;
} {
  const byId: Record<string, number> = {};
  const byDomain: Record<string, number> = {};
  const defaults: Record<string, { count: number; id: string; examples: string[] }> = {};
  const unplaced: Record<string, number> = {};
  for (const p of doc.placements) {
    byId[p.id] = (byId[p.id] ?? 0) + 1;
    byDomain[p.domain] = (byDomain[p.domain] ?? 0) + 1;
    for (const r of [{ ...p.rule, id: p.id }, ...(p.extra ?? [])]) {
      if (!r.default) continue;
      const d = (defaults[r.table] ??= { count: 0, id: r.id, examples: [] });
      d.count++;
      if (d.examples.length < 3) d.examples.push(p.fid);
    }
  }
  for (const u of doc.unplaced) {
    const reason = u.reason.replace(/\b(way|node|relation)\/\d+/g, '').trim();
    const key = `${u.domain}: ${reason}`;
    unplaced[key] = (unplaced[key] ?? 0) + 1;
  }
  return { byId, byDomain, defaults, unplaced };
}
