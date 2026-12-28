/**
 * Linear barriers (kind `barrier`): guard rails, parapets, fences, walls, noise screens, snow
 * fences. They run along a `line` anchor: the mapped way of the barrier, or the edge of a road.
 *
 *   kind: barrier
 *   heightM: 0.75                 # nominal height: far level of detail, sizes
 *   offsetM: 0                    # the whole barrier, metres to the left of the line
 *   posts:                        # parts repeated at a spacing (posts, pickets, slats)
 *     - { part: parts/roadside/sigma-post, spacingM: 2, offsetM: 0, scaleY: [1, 1.1], maxLod: 2 }
 *     - { part: parts/roadside/coping-block, spacingM: 1, heightM: 0.95 }   # lifted: on a wall
 *   rails:                        # parts with a section, swept along the line
 *     - { part: parts/roadside/w-beam, heightM: 0.6, offsetM: -0.1 }
 *     - { part: parts/roadside/wire, heightsM: [0.36, 0.68, 1.02], beads: { part: …, everyM: 0.5 } }
 *   courses:                      # masonry: rows of single stones of random length
 *     { count: 5, heightM: 0.24, lengthM: [0.32, 0.86], depthM: 0.5, topDepthM: 0.4, material: …, colour: …, variation: 0.2, maxLod: 1 }
 *   lattice:                      # chain-link mesh: diagonal wires in both directions
 *     { spacingM: 0.18, heightM: 1.6, runM: 1.6, wireM: 0.009, colour: "#485c59", maxLod: 0 }
 *   far: { colour: "#9a9a9a", heightM: 0.75, mode: strip }   # level 3: one strip, or none
 *
 * Local frame: z along the line, x to its left, y up (see lines.ts). The traffic side of a road
 * barrier is −x. Levels of detail: rows carry `minLod`/`maxLod`; the line is simplified more
 * with distance; level 3 draws only the far strip.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Built, Generator, Vec2 } from '../../core/generator.ts';
import { defaultAnchor, lineLength, MeshBatch } from '../../core/geometry.ts';
import { rng } from '../../core/random.ts';
import { cleanLine, frameAt, offsetLine, simplifyLine, SIMPLIFY_M, stations, sweep } from './lines.ts';
import { partEntry, partPieces, partRail } from './part.ts';
import { addPieces, finishMaterial, rowSeed, shadePicker, visible, type Finish } from './pieces.ts';
import { addShowroom, showroomLine, wantsShowroom } from './showroom.ts';

type Span = number | [number, number];

interface PostRow {
  part: string;
  spacingM: number;
  offsetM?: number;
  /** Lift above the line: coping blocks on a wall. */
  heightM?: number;
  /** Distance kept free at both ends of the line. */
  marginM?: number;
  /** Random stretch of the height (pickets and slats of uneven length). */
  scaleY?: Span;
  /** Random sideways jitter in metres (dry stone, slats). */
  jitterM?: number;
  /** Turn of the part around its vertical axis, in degrees. */
  yawDeg?: number;
  minLod?: number;
  maxLod?: number;
}

interface RailRow {
  part: string;
  heightM?: number;
  heightsM?: number[];
  offsetM?: number;
  /** Extra offset per metre of height: boards of a leaning snow fence follow its posts. */
  offsetPerM?: number;
  /** Small parts repeated along the rail (barbs). */
  beads?: { part: string; everyM: number; maxLod?: number };
  minLod?: number;
  maxLod?: number;
}

interface Courses extends Finish {
  count: number;
  heightM: number;
  lengthM: Span;
  depthM: number;
  topDepthM?: number;
  baseM?: number;
  offsetM?: number;
  jitterM?: number;
  gapM?: number;
  minLod?: number;
  maxLod?: number;
}

interface Lattice extends Finish {
  /** Distance between wires along the line. */
  spacingM: number;
  heightM: number;
  /** Distance along the line one wire covers from bottom to top (sets the diamond shape). */
  runM: number;
  wireM?: number;
  baseM?: number;
  offsetM?: number;
  minLod?: number;
  maxLod?: number;
}

interface Far extends Finish {
  mode?: 'strip' | 'none';
  heightM?: number;
  offsetM?: number;
}

/** The line a barrier runs along: the mapped one, or the showroom S-curve. */
export function barrierLine(entry: Entry, ctx: BuildContext): Vec2[] {
  if (wantsShowroom(ctx)) return offsetLine(showroomLine(), Number(entry.offsetM) || 0);
  const anchor = ctx.anchor?.type === 'line' || ctx.anchor?.type === 'path' ? ctx.anchor : defaultAnchor('line');
  const points = cleanLine(anchor.type === 'line' || anchor.type === 'path' ? anchor.points : []);
  return offsetLine(points, Number(entry.offsetM) || 0);
}

function addPosts(batch: MeshBatch, ctx: BuildContext, entry: Entry, line: Vec2[], row: PostRow, index: number): void {
  const pieces = partPieces(partEntry(ctx, row.part, entry.id));
  const r = rng(rowSeed(ctx, `posts${index}`));
  const yaw = new THREE.Matrix4().makeRotationY(((row.yawDeg ?? 0) * Math.PI) / 180);
  const length = lineLength(line);
  for (const s of stations(length, row.spacingM, row.marginM ?? 0)) {
    const jitter = row.jitterM ? r.range(-row.jitterM, row.jitterM) : 0;
    const scaleY = row.scaleY !== undefined ? r.span(row.scaleY) : 1;
    const place = frameAt(line, s, (row.offsetM ?? 0) + jitter, row.heightM ?? 0).multiply(yaw);
    addPieces(batch, ctx, pieces, place, { scaleY, shade: r.int(3) });
  }
}

function addRails(batch: MeshBatch, ctx: BuildContext, entry: Entry, line: Vec2[], row: RailRow): void {
  const { section, finish } = partRail(partEntry(ctx, row.part, entry.id), ctx.lod);
  const material = finishMaterial(ctx, finish);
  const heights = row.heightsM ?? [row.heightM ?? 0.5];
  const beads = row.beads && ctx.lod <= (row.beads.maxLod ?? 0) ? partPieces(partEntry(ctx, row.beads.part, entry.id)) : [];
  const length = lineLength(line);
  for (const h of heights) {
    const offset = (row.offsetM ?? 0) + h * (row.offsetPerM ?? 0);
    batch.add(sweep(line, section, offset, h, true), material);
    if (!beads.length) continue;
    for (const s of stations(length, row.beads!.everyM, 0.2)) addPieces(batch, ctx, beads, frameAt(line, s, offset, h));
  }
}

function addCourses(batch: MeshBatch, ctx: BuildContext, line: Vec2[], c: Courses): void {
  const r = rng(rowSeed(ctx, 'courses'));
  const shade = shadePicker(c, rowSeed(ctx, 'course-shades'));
  const length = lineLength(line);
  const gap = c.gapM ?? 0.012;
  for (let j = 0; j < c.count; j++) {
    const y = (c.baseM ?? 0) + j * c.heightM;
    const t = c.count > 1 ? j / (c.count - 1) : 0;
    const depth = c.depthM + ((c.topDepthM ?? c.depthM) - c.depthM) * t;
    // Stagger the joints: every course starts at a different place.
    let s = -r.range(0, 0.5) * r.span(c.lengthM);
    while (s < length) {
      const l = r.span(c.lengthM);
      const a = Math.max(0, s), b = Math.min(length, s + l);
      s += l;
      if (b - a < 0.05) continue;
      const jitter = c.jitterM ? r.range(-c.jitterM, c.jitterM) : 0;
      const place = frameAt(line, (a + b) / 2, (c.offsetM ?? 0) + jitter, y + c.heightM / 2);
      batch.add(new THREE.BoxGeometry(depth, c.heightM - gap, b - a - gap), finishMaterial(ctx, c, shade()), place);
    }
  }
}

/**
 * Chain-link mesh as GPT's study draws it: thin wires rising diagonally in both directions, so
 * they cross in diamonds. Wires are cut at the ends of the line.
 */
function addLattice(batch: MeshBatch, ctx: BuildContext, line: Vec2[], l: Lattice): void {
  const length = lineLength(line);
  const material = finishMaterial(ctx, l);
  const wire = l.wireM ?? 0.009;
  const base = l.baseM ?? 0.01;
  const offset = l.offsetM ?? 0;
  const point = (s: number, y: number) => new THREE.Vector3().setFromMatrixPosition(frameAt(line, s, offset, y));
  const up = new THREE.Vector3(0, 1, 0);
  for (let s = -l.runM; s < length + l.runM; s += l.spacingM) {
    for (const k of [-1, 1]) {
      const a = s, b = s + k * l.runM;
      const a0 = Math.min(length, Math.max(0, a)), b0 = Math.min(length, Math.max(0, b));
      // Fractions of the height where the wire enters and leaves the line's extent.
      const t0 = (a0 - a) / (b - a), t1 = (b0 - a) / (b - a);
      if (t1 - t0 < 0.02) continue;
      const from = point(a0, base + l.heightM * t0), to = point(b0, base + l.heightM * t1);
      const span = from.distanceTo(to);
      const q = new THREE.Quaternion().setFromUnitVectors(up, to.clone().sub(from).normalize());
      const m = new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
      batch.add(new THREE.BoxGeometry(wire, span, wire), material, m);
    }
  }
}

/** Level 3: the barrier as one vertical strip along a much simplified line. */
function addFarStrip(batch: MeshBatch, ctx: BuildContext, line: Vec2[], far: Far, height: number): void {
  const points = simplifyLine(line, SIMPLIFY_M[3]);
  const h = far.heightM ?? height;
  const section: Vec2[] = [[0.005, 0], [0.005, h], [-0.005, h], [-0.005, 0]];
  // A two-sided strip: the thin section's long faces only, no caps.
  const g = sweep(points, section, far.offsetM ?? 0, 0, false);
  const material = finishMaterial(ctx, far);
  batch.add(g, material);
}

export const barrier: Generator = {
  kind: 'barrier',
  anchor: 'line',
  build(entry, ctx): Built {
    const full = barrierLine(entry, ctx);
    const line = simplifyLine(full, SIMPLIFY_M[ctx.lod]);
    const batch = new MeshBatch();
    const height = Number(entry.heightM) || 1;
    const far = (entry.far as Far | undefined) ?? {};

    if (ctx.lod === 3) {
      if (far.mode !== 'none') addFarStrip(batch, ctx, full, far, height);
    } else {
      ((entry.posts as PostRow[] | undefined) ?? []).forEach((row, i) => {
        if (visible({ minLod: row.minLod, maxLod: row.maxLod ?? 2 }, ctx.lod)) addPosts(batch, ctx, entry, full, row, i);
      });
      for (const row of (entry.rails as RailRow[] | undefined) ?? []) if (visible(row, ctx.lod)) addRails(batch, ctx, entry, line, row);
      const courses = entry.courses as Courses | undefined;
      if (courses && visible({ minLod: courses.minLod, maxLod: courses.maxLod ?? 1 }, ctx.lod)) addCourses(batch, ctx, full, courses);
      const lattice = entry.lattice as Lattice | undefined;
      if (lattice && visible({ minLod: lattice.minLod, maxLod: lattice.maxLod ?? 0 }, ctx.lod)) addLattice(batch, ctx, full, lattice);
    }

    const object = batch.build(entry.id);
    const box = new THREE.Box3().setFromObject(object);
    let size = box.isEmpty() ? { width: 80, depth: 10, height } : { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: Math.max(height, box.max.y) };
    if (wantsShowroom(ctx)) {
      const preview = (entry.preview as { slope?: boolean } | undefined) ?? {};
      addShowroom(object, ctx, 'barrier', height, Math.min(1.2, height * 0.6), { slope: preview.slope });
      // Frame a 12 m stretch of the barrier, not the whole 96 m run.
      size = { width: 3, depth: 12, height: size.height };
    }
    return { object, size };
  },
};
