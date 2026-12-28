/**
 * Ensembles: compositions of other types on mapped geometry. See docs/ENSEMBLES.md.
 *
 *   kind: ensemble
 *   anchor: line            # point | line | area | path (buildings use their own kind)
 *   side: left              # line only: left | right | both (default left)
 *   sample: { shore: gravel }   # data inputs the showroom uses for `when:`
 *   ground: surfaces/ground/meadow   # showroom ground under everything (optional)
 *   bands:                  # surfaces at a distance from the anchor
 *     - { from: 0, to: 5, surface: surfaces/ground/pebbles }
 *   scatter:                # many copies, by density
 *     - { asset: assets/nature/boulder, band: [0, 6], per100m: 6, scale: [0.4, 1.4] }
 *   slots:                  # one thing at a defined place
 *     - { ensemble: ensembles/water/jetty, at: { along: 0.5, offset: 2 }, when: { "osm.man_made": pier } }
 *
 * Distances: for a line, the offset from the line (positive towards `side`); for an area, the
 * distance inwards from the edge; for a point, the radius. Densities: `per100m` along a line,
 * `per100m2` over an area, or a fixed `count`.
 */
import * as THREE from 'three';
import type { Anchor, BuildContext, Built, Generator, Lod, Vec2 } from '../../core/generator.ts';
import {
  along,
  defaultAnchor,
  distanceToLine,
  lineLength,
  MeshBatch,
  offsetLine,
  pointInRing,
  polygon,
  ribbon,
  ringArea,
  ringBounds,
} from '../../core/geometry.ts';
import { rng, seedFor } from '../../core/random.ts';
import { matches, type Condition } from '../../core/rules.ts';

interface Band {
  from: number;
  to: number;
  surface: string;
  lift?: number;
  when?: Record<string, Condition>;
}

interface ScatterRow {
  asset?: string;
  ensemble?: string;
  band?: [number, number];
  per100m?: number;
  per100m2?: number;
  count?: number;
  scale?: number | [number, number];
  spacing?: number;
  variants?: number;
  yaw?: 'random' | 'along' | 'across' | number;
  when?: Record<string, Condition>;
  /** Highest level of detail at which the row still appears (default 3: always). */
  maxLod?: number;
  /** Point anchors: a sector kept free, [fromDeg, toDeg] counter-clockwise from +x seen from above with z south (e.g. the showroom camera's side). */
  keepClear?: [number, number];
  /** Lift above the ground in metres (floating reeds, boats). */
  lift?: number;
  /** Use a coarser level of detail than the ensemble (small things far away). */
  lodOffset?: number;
}

interface Slot {
  asset?: string;
  ensemble?: string;
  at?: { along?: number; alongM?: number; offset?: number; x?: number; z?: number };
  yaw?: number | 'along' | 'across';
  scale?: number;
  when?: Record<string, Condition>;
  lift?: number;
  /** Pass the ensemble's own line or area to the child as its anchor. */
  follow?: boolean;
  /** Data inputs for the child (e.g. `widthM` of a showroom river); default: the ensemble's. */
  inputs?: Record<string, unknown>;
}

const DEG = Math.PI / 180;

function shown(when: Record<string, Condition> | undefined, inputs: Record<string, unknown>): boolean {
  return !when || matches({ when, then: '' }, inputs);
}

/** Candidate positions for a scatter row: [x, z, yaw of the local direction]. */
function positions(anchor: Anchor, row: ScatterRow, side: number, seed: number): Array<[number, number, number]> {
  const r = rng(seed);
  const [b0, b1] = row.band ?? [0, 0];
  const out: Array<[number, number, number]> = [];
  const spacing = row.spacing ?? 0;
  const free = (x: number, z: number) => !spacing || out.every(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 >= spacing * spacing);
  const tries = (n: number, place: () => [number, number, number] | null) => {
    for (let i = 0, made = 0; i < n * 4 && made < n; i++) {
      const p = place();
      if (p && free(p[0], p[1])) {
        out.push(p);
        made++;
      }
    }
  };

  if (anchor.type === 'line' || anchor.type === 'path') {
    const len = lineLength(anchor.points);
    const n = row.count ?? Math.round(((row.per100m ?? 0) * len) / 100);
    tries(n, () => {
      const s = r.next() * len;
      const { p, left, dir } = along(anchor.points, s);
      const sideSign = side === 0 ? (r.chance(0.5) ? 1 : -1) : side;
      const o = r.range(b0, b1) * sideSign;
      return [p[0] + left[0] * o, p[1] + left[1] * o, Math.atan2(-dir[1], dir[0])];
    });
  } else if (anchor.type === 'area') {
    const ring = anchor.ring;
    const area = Math.abs(ringArea(ring));
    const n = row.count ?? Math.round(((row.per100m2 ?? 0) * area) / 100);
    const b = ringBounds(ring);
    const closed = [...ring, ring[0]!];
    tries(n, () => {
      const p: Vec2 = [r.range(b.minX, b.maxX), r.range(b.minZ, b.maxZ)];
      if (!pointInRing(p, ring)) return null;
      const d = distanceToLine(p, closed);
      if (row.band && (d < b0 || d > b1)) return null;
      return [p[0], p[1], 0];
    });
  } else if (anchor.type === 'point') {
    const n = row.count ?? Math.round(((row.per100m2 ?? 0) * Math.PI * (b1 * b1 - b0 * b0)) / 100);
    tries(n, () => {
      const a = r.next() * Math.PI * 2;
      const rad = Math.sqrt(r.range(b0 * b0, b1 * b1));
      if (row.keepClear) {
        const deg = (((a * 180) / Math.PI) % 360 + 360) % 360;
        const [c0, c1] = row.keepClear;
        if (c0 <= c1 ? deg >= c0 && deg <= c1 : deg >= c0 || deg <= c1) return null;
      }
      return [anchor.at[0] + Math.cos(a) * rad, anchor.at[1] + Math.sin(a) * rad, a];
    });
  }
  return out;
}

function bandGeometry(anchor: Anchor, band: Band, side: number): THREE.BufferGeometry[] {
  const lift = band.lift ?? 0.02;
  if (anchor.type === 'line' || anchor.type === 'path') {
    const sides = side === 0 ? [1, -1] : [side];
    return sides.map((s) => ribbon(anchor.points, band.from * s, band.to * s, () => lift));
  }
  if (anchor.type === 'point') {
    const g = new THREE.RingGeometry(Math.max(0.001, band.from), band.to, 48, 1).rotateX(-Math.PI / 2);
    g.translate(anchor.at[0], lift, anchor.at[1]);
    return [g];
  }
  if (anchor.type === 'area') {
    // Inward bands on an area are drawn as the whole polygon for the innermost band, and as
    // rings along the edge for the others.
    if (band.from <= 0 && band.to >= 1e3) return [polygon(anchor.ring, lift)];
    const closed = [...anchor.ring, anchor.ring[0]!];
    const ccw = ringArea(anchor.ring) > 0;
    // Left of a counter-clockwise ring (seen from above) is the inside.
    const s = ccw ? 1 : -1;
    return [ribbon(closed, band.from * s, band.to * s, () => lift)];
  }
  return [];
}

export const ensemble: Generator = {
  kind: 'ensemble',
  build(entry, ctx: BuildContext): Built {
    const anchorType = (entry.anchor as Anchor['type']) ?? 'point';
    const anchor = ctx.anchor ?? defaultAnchor(anchorType, Number(entry.previewScale) || 1);
    // Sample inputs fill what the data leaves out, but `showroom: true` stand-ins (the railway
    // station behind a cable-car forecourt, the church of a church precinct) only in a preview:
    // a placed ensemble stands next to the real mapped building.
    const inputs: Record<string, unknown> = { ...((entry.sample as Record<string, unknown>) ?? {}), ...ctx.inputs };
    if (ctx.preview === false) delete inputs.showroom;
    const side = entry.side === 'right' ? -1 : entry.side === 'both' ? 0 : 1;
    const group = new THREE.Group();
    group.name = entry.id;

    // Showroom ground: only when no real anchor was given.
    if (!ctx.anchor && typeof entry.ground === 'string') {
      const ground = ctx.build(entry.ground, { seed: ctx.seed });
      ground.object.scale.setScalar(Number(entry.groundScale) || 3);
      ground.object.position.y = -0.02;
      group.add(ground.object);
    }

    const updates: Array<(t: number) => void> = [];
    const disposers: Array<() => void> = [];
    const keep = (b: Built) => {
      if (b.update) updates.push(b.update);
      if (b.dispose) disposers.push(b.dispose);
      return b.object;
    };

    // Showroom only: `preview.landM` cuts bands and scatter rows off that far from the line (a
    // showroom road runs there, as in GPT's water scenes).
    const landM = ctx.showroom ? (entry.preview as { landM?: number } | undefined)?.landM : undefined;
    const clipBand = <T extends { from: number; to: number }>(band: T): T | null =>
      landM === undefined ? band : band.from >= landM ? null : { ...band, to: Math.min(band.to, landM) };
    const clipRow = (row: ScatterRow): ScatterRow | null =>
      landM === undefined || !row.band ? row : row.band[0] >= landM ? null : { ...row, band: [row.band[0], Math.min(row.band[1], landM)] };

    // Showroom only: `preview.hide` leaves out slots and scatter rows of these assets, and
    // `preview.childInputs` is merged into the inputs of the ensemble's own slots (to show the
    // ensemble as GPT's scene did, e.g. without lamps or railings).
    const showPreview = ctx.showroom ? ((entry.preview as { hide?: string[]; childInputs?: Record<string, unknown> } | undefined) ?? {}) : {};
    const hidden = new Set(showPreview.hide ?? []);
    const childInputs = showPreview.childInputs;

    // Bands: one merged mesh per surface.
    const batch = new MeshBatch();
    for (const raw of (entry.bands as Band[]) ?? []) {
      const band = clipBand(raw);
      if (!band) continue;
      if (!band.surface || band.surface === 'inherit' || !shown(band.when, inputs)) continue;
      const s = ctx.catalogue.entries.get(band.surface);
      const material = ctx.materials.surface((s?.material as string) ?? null, {
        tint: (s?.colour as string) ?? undefined,
        seed: ctx.seed,
        projection: 'top',
        scale: Number(s?.scale) || 1,
      });
      for (const g of bandGeometry(anchor, band, side)) batch.add(g, material);
    }
    if (!batch.empty) group.add(batch.build('bands', false));

    // Scatter: build a few seeded variants of each child once, then place copies. Static
    // children are drawn instanced (one draw call per variant mesh); animated ones are built
    // per placement so each keeps its own animation.
    ((entry.scatter as ScatterRow[]) ?? []).forEach((raw, i) => {
      const row = clipRow(raw);
      if (!row) return;
      const child = row.asset ?? row.ensemble;
      if (!child || !shown(row.when, inputs) || hidden.has(child)) return;
      if (ctx.lod > (row.maxLod ?? 3)) return;
      const lod = Math.min(3, ctx.lod + (row.lodOffset ?? 0)) as Lod;
      const rowSeed = seedFor(ctx.seed, `${entry.id}#scatter${i}`);
      const variantSeeds = Array.from({ length: Math.max(1, row.variants ?? 4) }, (_, v) => seedFor(rowSeed, `v${v}`));
      const variants = variantSeeds.map((seed) => ctx.build(child, { seed, lod }));
      const animated = variants.some((v) => v.update);
      const r = rng(seedFor(rowSeed, 'place'));
      const placements: Array<{ v: number; matrix: THREE.Matrix4 }> = [];
      for (const [x, z, dir] of positions(anchor, row, side, rowSeed)) {
        const v = r.int(variants.length);
        const s = r.span(row.scale ?? 1);
        const yaw = row.yaw === 'along' ? dir : row.yaw === 'across' ? dir + Math.PI / 2 : typeof row.yaw === 'number' ? row.yaw * DEG : r.next() * Math.PI * 2;
        const matrix = new THREE.Matrix4().compose(new THREE.Vector3(x, row.lift ?? 0, z), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(s, s, s));
        placements.push({ v, matrix });
      }
      if (animated) {
        for (const p of placements) {
          const b = ctx.build(child, { seed: variantSeeds[p.v]!, lod });
          b.object.applyMatrix4(p.matrix);
          group.add(keep(b));
        }
        for (const v of variants) v.dispose?.();
      } else {
        variants.forEach((variant, v) => {
          keep(variant);
          const matrices = placements.filter((p) => p.v === v).map((p) => p.matrix);
          if (matrices.length) group.add(instanced(variant.object, matrices, `${child}#${v}`));
        });
      }
    });

    // Slots: one thing each, at a fixed place. `preview.slots` are added in the viewer's
    // showroom only (the water in front of a shore, a road beside a hedge).
    const previewSlots = ctx.showroom ? ((entry.preview as { slots?: Slot[] } | undefined)?.slots ?? []) : [];
    const ownSlots = ((entry.slots as Slot[]) ?? []).map((slot) => (childInputs ? { ...slot, inputs: { ...slot.inputs, ...childInputs } } : slot));
    [...ownSlots, ...previewSlots].forEach((slot, i) => {
      const child = slot.asset ?? slot.ensemble;
      if (!child || !shown(slot.when, inputs) || hidden.has(child)) return;
      const seed = seedFor(ctx.seed, `${entry.id}#slot${i}`);
      const at = slot.at ?? {};
      // follow: the child gets the parent's geometry as its own anchor (a fence or quay along the
      // shore, a bridge along the road), offset sideways for lines.
      if (slot.follow) {
        let childAnchor: Anchor | undefined;
        if (anchor.type === 'line' || anchor.type === 'path') {
          const o = (at.offset ?? 0) * (side === 0 ? 1 : side);
          childAnchor = { type: 'line', points: offsetLine(anchor.points, o) };
        } else if (anchor.type === 'area') childAnchor = { type: 'area', ring: anchor.ring };
        else childAnchor = anchor;
        const built = ctx.build(child, { seed, anchor: childAnchor, ...(slot.inputs ? { inputs: slot.inputs } : {}) });
        built.object.position.y = slot.lift ?? 0;
        group.add(keep(built));
        return;
      }
      const built = ctx.build(child, { seed, ...(slot.inputs ? { inputs: slot.inputs } : {}) });
      let x = at.x ?? 0, z = at.z ?? 0, dir = 0;
      if (anchor.type === 'line' || anchor.type === 'path') {
        const len = lineLength(anchor.points);
        const a = along(anchor.points, at.alongM ?? (at.along ?? 0.5) * len);
        const o = (at.offset ?? 0) * (side === 0 ? 1 : side);
        x = a.p[0] + a.left[0] * o;
        z = a.p[1] + a.left[1] * o;
        dir = Math.atan2(-a.dir[1], a.dir[0]);
      } else if (anchor.type === 'point') {
        // Slot offsets are written in the point's own frame: turn them with the heading,
        // the same rotation three.js applies around Y.
        dir = (anchor.heading ?? 0) * DEG;
        const c = Math.cos(dir), s = Math.sin(dir);
        [x, z] = [anchor.at[0] + x * c + z * s, anchor.at[1] - x * s + z * c];
      }
      built.object.position.set(x, slot.lift ?? 0, z);
      built.object.rotation.y = slot.yaw === 'along' ? dir : slot.yaw === 'across' ? dir + Math.PI / 2 : dir + (Number(slot.yaw) || 0) * DEG;
      if (slot.scale) built.object.scale.setScalar(slot.scale);
      group.add(keep(built));
    });

    // Showroom framing hints for the viewer (local coordinates): `preview.focus` [x, y, z] and
    // `preview.rider` / `preview.orbit` { eye, target }, e.g. a rider beside an irregular stand, as GPT's study view.
    if (ctx.showroom) {
      type View = { eye: number[]; target: number[] };
      const hints = (entry.preview as { focus?: number[]; rider?: View; orbit?: View } | undefined) ?? {};
      if (hints.focus) group.userData.focus = hints.focus;
      if (hints.orbit) group.userData.orbit = hints.orbit;
      if (hints.rider) group.userData.rider = hints.rider;
      else {
        // A showroom child may bring GPT's rider and raised views (water-study, dressing): pass them up.
        const child = group.children.find((c) => c.userData.rider);
        if (child) {
          const shift = (v: number[]) => [v[0]! + child.position.x, v[1]! + child.position.y, v[2]! + child.position.z];
          group.userData.rider = { ...child.userData.rider, eye: shift(child.userData.rider.eye), target: shift(child.userData.rider.target) };
          if (child.userData.orbit) group.userData.orbit = { ...child.userData.orbit, eye: shift(child.userData.orbit.eye), target: shift(child.userData.orbit.target) };
        }
      }
    }

    const box = new THREE.Box3().setFromObject(group);
    const size = box.isEmpty() ? { width: 20, depth: 20, height: 5 } : { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y - box.min.y };
    // Showroom only: `preview.liftM` raises the whole ensemble (a reservoir whose water lies below
    // the sky's showroom floor), `preview.ownGround` hides the viewer's ground plane.
    const show = ctx.showroom ? ((entry.preview as { liftM?: number; ownGround?: boolean } | undefined) ?? {}) : {};
    if (show.liftM) group.position.y += show.liftM;
    return {
      object: group,
      size,
      ...(show.ownGround ? { ownGround: true } : {}),
      update: updates.length ? (t) => { for (const u of updates) u(t); } : undefined,
      dispose: disposers.length ? () => { for (const d of disposers) d(); } : undefined,
    };
  },
};

const UP = new THREE.Vector3(0, 1, 0);

/**
 * The meshes of one built child as instanced meshes, one per mesh, with a copy per placement.
 * Children that already contain instanced meshes are cloned instead.
 */
function instanced(object: THREE.Object3D, placements: THREE.Matrix4[], name: string): THREE.Object3D {
  const group = new THREE.Group();
  group.name = name;
  let nested = false;
  object.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) nested = true; });
  if (nested) {
    for (const m of placements) {
      const copy = object.clone();
      copy.applyMatrix4(m);
      group.add(copy);
    }
    return group;
  }
  object.updateMatrixWorld(true);
  const tmp = new THREE.Matrix4();
  object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, placements.length);
    placements.forEach((p, k) => im.setMatrixAt(k, tmp.multiplyMatrices(p, mesh.matrixWorld)));
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = mesh.castShadow;
    im.receiveShadow = mesh.receiveShadow;
    im.computeBoundingSphere();
    im.computeBoundingBox();
    im.name = mesh.name;
    group.add(im);
  });
  return group;
}
