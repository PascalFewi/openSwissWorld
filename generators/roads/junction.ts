/**
 * Junctions (kind `road-junction`): arms of a road profile meeting at a point, with markings that
 * stop short of the junction mouth (the "junction clearance" of GPT's Bergün `continuity.ts`:
 * markings end 1.48 × the widest half-width + 0.9 m from the node) and optional give-way lines and
 * yellow crossings on chosen arms. Ported from GPT chapter 05B `study.js` (entry 41, four-way
 * junction) and 05A `main.js` (village side junction).
 *
 * Anchor: a point (the junction node) with a heading for arm 0. Mapped junctions in the game come
 * as the meeting ways; the game clips each way at `clearanceM()` and fills the node with this
 * centre patch.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Generator, Lod } from '../../core/generator.ts';
import { Kit, Materials, num, Path, pointOf, sizeOf } from './common.ts';
import { drawComponent } from './component.ts';
import { paintMarking } from './marking.ts';
import { showroom05b } from './showroom05b.ts';
import { gridHeight, type PatchGrid, patchTriangles } from './patch.ts';
import { drawProfile, type Profile, withSurface } from './profile.ts';

interface Arm {
  angleDeg: number;
  road?: string;
  giveWay?: boolean;
  crossing?: boolean;
}

/** Distance from the node at which markings start, for the widest arm's half-width. */
export function clearanceM(halfWidth: number): number {
  return 1.48 * halfWidth + 0.9;
}

function profileOf(ctx: BuildContext, id: string | undefined): Entry | undefined {
  return id && ctx.catalogue.has(id) ? ctx.catalogue.get(id) : undefined;
}

/** A mapped junction as world/junctions.ts lays it out (heights relative to the placement). */
interface Mapped {
  ring: Array<[number, number, number]>;
  fan: boolean;
  centre: [number, number, number];
  arms: Array<{ mouth: [number, number, number]; dir: [number, number]; half: number; giveWay?: 'half' | 'full' }>;
  corners: Array<{ path: Array<[number, number, number]>; spec: CornerSpec; reach?: Array<[number, number, number]> }>;
  grid?: PatchGrid;
  pieces?: Array<Array<[number, number]>>;
}

interface CornerSpec {
  shoulderM: number;
  shoulderSurface?: string;
  kerb?: string;
  kerbM: number;
  sidewalkM: number;
  vergeM: number;
  vergeSurface?: string;
}

/** The patch sits this much above the arms' carriageway, so where it overlaps a road it wins. */
const PATCH_LIFT = 0.004;
/** Station spacing along corner arcs by level of detail (finer than straight roads). */
const ARC_STEP = [0.5, 1, 2, 4];
/** Grid cell of the patch surface by level of detail (it follows the height grid and the ground). */
const PATCH_CELL = [1, 2, 4, 8];

/** A path along points with heights (y), interpolated by length. */
function heightPath(points: Array<[number, number, number]>): Path {
  const s = [0];
  for (let i = 1; i < points.length; i++) s.push(s[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![2] - points[i - 1]![2]));
  const rise = (d: number) => {
    let i = 1;
    while (i < s.length - 1 && s[i]! < d) i++;
    const seg = s[i]! - s[i - 1]! || 1e-9;
    const t = Math.max(0, Math.min(1, (d - s[i - 1]!) / seg));
    return points[i - 1]![1] + (points[i]![1] - points[i - 1]![1]) * t;
  };
  return new Path(points.map(([x, , z]) => [x, z] as [number, number]), rise);
}

/**
 * Mapped junction: the carriageway patch between the trimmed arms, kerbs, sidewalks and verges
 * round the corners, give-way lines at the mouths of the lower arms. The arms themselves are the
 * mapped roads, drawn by their profiles up to the mouth.
 */
function buildMapped(entry: Entry, ctx: BuildContext, j: Mapped) {
  const mats = new Materials(ctx);
  const kit = new Kit();
  const lod = ctx.lod;
  // The main arm's profile with its decided surface (inputs.surface, world/junctions.ts).
  const main = profileOf(ctx, ctx.inputs.road as string | undefined);
  const road = (main ? withSurface(main, ctx.inputs) : undefined) as unknown as Profile | undefined;
  const surface = road?.surface ?? String(entry.surface ?? 'surfaces/road/worn-asphalt');
  const sheet = kit.sheet(mats.surface(surface, undefined, undefined, road?.surfaceTint, road?.surfaceScale));
  const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    const lift = (v: [number, number, number]): [number, number, number] => [v[0], v[1] + PATCH_LIFT, v[2]];
    // Face up whatever the order (seen from above the corners must run counter-clockwise in x, −z).
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    if (ny >= 0) sheet.tri(lift(a), lift(b), lift(c));
    else sheet.tri(lift(a), lift(c), lift(b));
  };
  const ring = j.ring;
  const grid = j.grid;
  if (grid) {
    // Cut at a grid so the surface follows the heights between the arms, not one plane per triangle.
    const outline = j.pieces ? null : ring.map(([x, , z]) => [x, z] as [number, number]);
    for (const t of patchTriangles(outline, j.pieces ?? null, PATCH_CELL[lod]!)) {
      const [a, b, c] = t.map(([x, z]) => [x, gridHeight(grid, x, z), z] as [number, number, number]);
      tri(a!, b!, c!);
    }
  } else if (j.fan) {
    for (let i = 0; i < ring.length; i++) tri(j.centre, ring[i]!, ring[(i + 1) % ring.length]!);
  } else {
    const faces = THREE.ShapeUtils.triangulateShape(ring.map(([x, , z]) => new THREE.Vector2(x, z)), []);
    for (const [a, b, c] of faces) tri(ring[a!]!, ring[b!]!, ring[c!]!);
  }
  if (lod <= 2) {
    for (const c of j.corners) {
      const path = heightPath(c.path);
      if (path.length < 0.2) continue;
      for (const [s0, s1, budget] of c.reach ?? [[0, path.length, Infinity] as [number, number, number]]) {
        if (s1 - s0 > 0.05) drawCornerSides(kit, mats, ctx, c.spec, path, Math.max(0, s0), Math.min(path.length, s1), budget, lod);
      }
    }
    // Give-way lines just inside the mouths of the arms that yield (traffic on the left of the outward direction).
    const giveWay = typeof entry.giveWay === 'string' && ctx.catalogue.has(entry.giveWay) ? ctx.catalogue.get(entry.giveWay) : undefined;
    if (giveWay) for (const arm of j.arms) {
      if (!arm.giveWay) continue;
      const [mx, my, mz] = arm.mouth, [dx, dz] = arm.dir;
      const path = new Path([[mx - dx * 1.4, mz - dz * 1.4], [mx + dx * 0.2, mz + dz * 0.2]], () => my + PATCH_LIFT);
      const full = arm.giveWay === 'full';
      paintMarking(kit, mats, giveWay, path, { offset: full ? 0 : arm.half / 2, spanM: full ? arm.half - 0.25 : arm.half / 2 - 0.1, s0: 0.2, s1: 1.0, lod, facing: -1 });
    }
  }
  const group = new THREE.Group();
  group.name = entry.id;
  group.add(kit.build(entry.id, false));
  return { object: group, size: sizeOf(group) };
}

/** Shoulder, kerb with sidewalk and verge on the right of a corner path, within `budget` metres. */
function drawCornerSides(kit: Kit, mats: Materials, ctx: BuildContext, spec: CornerSpec, path: Path, s0: number, s1: number, budget: number, lod: Lod): void {
  const step = ARC_STEP[lod]!;
  let o = 0;
  if (spec.shoulderM > 0) {
    const w = Math.min(spec.shoulderM, budget - o);
    if (w < 0.15) return;
    kit.sheet(mats.surface(spec.shoulderSurface, 'materials/road/gravel')).band(path, -o, -(o + w), -0.018, s0, s1, step);
    o += w;
  }
  if (spec.kerb && ctx.catalogue.has(spec.kerb)) {
    if (budget - o < spec.kerbM) return;
    const sw = Math.min(spec.sidewalkM, budget - o - spec.kerbM);
    o = drawComponent(kit, mats, ctx, ctx.catalogue.get(spec.kerb), path, o, -1, lod, s0, s1, { sidewalk: sw >= 0.3 ? sw : 0 }, step);
  }
  if (spec.vergeM > 0) {
    const w = Math.min(spec.vergeM, budget - o);
    if (w >= 0.2) kit.sheet(mats.surface(spec.vergeSurface, 'materials/ground/grass', '#879c51')).band(path, -o, -(o + w), -0.03, s0, s1, step);
  }
}

export const roadJunction: Generator = {
  kind: 'road-junction',
  anchor: 'point',
  build(entry, ctx) {
    const mapped = ctx.inputs.junction as Mapped | undefined;
    if (ctx.anchor?.type === 'area' && mapped?.ring?.length) return buildMapped(entry, ctx, mapped);
    const mats = new Materials(ctx);
    const kit = new Kit();
    const point = pointOf(ctx);
    const { yaw } = point;
    // Showroom: GPT 05B study plot around the junction; the node is shifted so that the viewer's
    // rider camera stands in the right lane of the arm towards it.
    const frame = num((entry.preview as Record<string, unknown> | undefined)?.frameM, 16);
    const room = ctx.anchor ? null : showroom05b(ctx, { frameM: frame, clearZM: 7, name: entry.id });
    const at: [number, number] = room ? [0.15 * 1.25 * frame + 1.2, 0] : point.at;
    const arms = (entry.arms as Arm[] | undefined) ?? [{ angleDeg: 0 }, { angleDeg: 90 }, { angleDeg: 180 }, { angleDeg: 270 }];
    const armLength = num(entry.armLengthM, 40);
    const main = profileOf(ctx, entry.road as string | undefined);
    const widest = Math.max(...arms.map((a) => num((profileOf(ctx, a.road) ?? main)?.widthM, 6) / 2));
    const clear = num(entry.clearanceM, clearanceM(widest));
    const lod = ctx.lod;

    // Centre patch: a polygon through the arm corners, so the arms meet without overlaps.
    const surface = String(entry.surface ?? (main as Profile | undefined)?.surface ?? 'surfaces/road/worn-asphalt');
    // The centre takes the colour of the first arm's carriageway (GPT: one asphalt across the node).
    const firstArm = profileOf(ctx, arms[0]?.road) ?? main;
    const centre = kit.sheet(mats.surface(surface, undefined, undefined, (firstArm as Profile | undefined)?.surfaceTint));
    const corners: Array<[number, number, number]> = [];
    const sorted = [...arms].sort((a, b) => a.angleDeg - b.angleDeg);
    for (const arm of sorted) {
      const a = yaw + (arm.angleDeg * Math.PI) / 180;
      const half = num((profileOf(ctx, arm.road) ?? main)?.widthM, 6) / 2;
      const dir: [number, number] = [Math.cos(a), -Math.sin(a)], left: [number, number] = [dir[1], -dir[0]];
      // Right corner first, then left: counter-clockwise seen from above.
      for (const k of [-1, 1]) corners.push([at[0] + dir[0] * widest + left[0] * k * half, 0, at[1] + dir[1] * widest + left[1] * k * half]);
    }
    const c: [number, number, number] = [at[0], 0, at[1]];
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i]!, b = corners[(i + 1) % corners.length]!;
      centre.tri(c, a, b);
    }

    const group = new THREE.Group();
    group.name = entry.id;
    sorted.forEach((arm) => {
      const profile = profileOf(ctx, arm.road) ?? main;
      if (!profile) return;
      const a = yaw + (arm.angleDeg * Math.PI) / 180;
      const start = widest;
      const x0 = at[0] + Math.cos(a) * start, z0 = at[1] - Math.sin(a) * start;
      const x1 = at[0] + Math.cos(a) * armLength, z1 = at[1] - Math.sin(a) * armLength;
      const path = new Path([[x0, z0], [x1, z1]]);
      drawProfile(kit, mats, ctx, profile, path, { lod, markFrom: Math.max(0, clear - start), ground: false });
      if (lod > 2) return;
      const half = num(profile.widthM, 6) / 2;
      const mark = (id: unknown, s: number, offset: number, span: number) => {
        if (typeof id === 'string' && ctx.catalogue.has(id)) paintMarking(kit, mats, ctx.catalogue.get(id), path, { offset, spanM: span, s0: s - 0.4, s1: s + 0.4, lod, facing: -1 });
      };
      // Traffic arriving on this arm drives towards the node, on the left of the outward path.
      if (arm.giveWay) mark(entry.giveWay, 0.6, half / 2, half / 2 - 0.1);
      if (arm.crossing) {
        const cross = typeof entry.crossing === 'string' && ctx.catalogue.has(entry.crossing) ? ctx.catalogue.get(entry.crossing) : undefined;
        if (cross) paintMarking(kit, mats, cross, path, { offset: 0, spanM: half - 0.3, s0: 2, s1: 2 + num(cross.lengthM, 4), lod });
      }
    });
    group.add(kit.build(entry.id, false));
    if (room) return room.finish(group);
    return { object: group, size: sizeOf(group) };
  },
};
