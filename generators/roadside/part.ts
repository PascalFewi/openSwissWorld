/**
 * Roadside parts (kind `roadside-part`): the reusable posts, pickets and rails that barriers,
 * gates and signs are assembled from.
 *
 *   kind: roadside-part
 *   role: post                 # post | picket | rail | detail (documentation and the viewer)
 *   pieces: [ … ]              # posts, pickets, details: solids, see pieces.ts
 *
 *   kind: roadside-part
 *   role: rail
 *   section: [[0.02, -0.15], …]   # rails: a closed cross-section in metres, swept along a line
 *   colour: "#bdc5c8"
 *   metalness: 0.6
 *
 * A barrier does not build its parts as separate objects: it reads their pieces or section and
 * merges them into its own batch, so a 100 m fence is a few draw calls.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Built, Generator, Lod, Vec2 } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { addPieces, finishMaterial, piecesHeight, type Finish, type Piece } from './pieces.ts';
import { sweep } from './lines.ts';

export interface RailSpec {
  section: Vec2[];
  finish: Finish;
}

/** The pieces of a post-like part. */
export function partPieces(entry: Entry): Piece[] {
  return (entry.pieces as Piece[] | undefined) ?? [];
}

/**
 * The cross-section of a rail part. Far away (`lod` ≥ 2) a section with many corners is
 * replaced by its bounding box, which reads the same at that distance.
 */
export function partRail(entry: Entry, lod: Lod = 0): RailSpec {
  let section = (entry.section as Vec2[] | undefined) ?? [[0.05, 0], [0.05, 0.1], [-0.05, 0.1], [-0.05, 0]];
  if (lod >= 2 && section.length > 4) {
    const xs = section.map((p) => p[0]), ys = section.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    section = [[x1, y0], [x1, y1], [x0, y1], [x0, y0]];
  }
  return { section, finish: entry as Finish };
}

/** The roadside part a reference points at, or an error naming the referring entry. */
export function partEntry(ctx: BuildContext, id: string, from: string): Entry {
  const entry = ctx.catalogue.entries.get(id);
  if (!entry) throw new Error(`${from}: unknown part ${id}`);
  return entry;
}

export const roadsidePart: Generator = {
  kind: 'roadside-part',
  build(entry, ctx): Built {
    const batch = new MeshBatch();
    let size = { width: 1, depth: 1, height: 1 };
    if (entry.section) {
      // Show a rail as a 4 m straight piece at its own height.
      const { section, finish } = partRail(entry, ctx.lod);
      const points: Vec2[] = [[-2, 0], [2, 0]];
      const lift = Math.max(0, -Math.min(...section.map((p) => p[1])));
      batch.add(sweep(points, section, 0, lift + 0.05, ctx.lod < 3), finishMaterial(ctx, finish));
      size = { width: 4, depth: 1, height: lift + 0.5 };
    } else {
      addPieces(batch, ctx, partPieces(entry), new THREE.Matrix4());
      size = { width: 1, depth: 1, height: Math.max(0.3, piecesHeight(partPieces(entry))) };
    }
    return { object: batch.build(entry.id), size };
  },
};
