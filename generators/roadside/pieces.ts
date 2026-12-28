/**
 * Pieces: the small solids every roadside generator is made of (boxes, cylinders, beams between
 * two points), described in YAML and added to a MeshBatch. Shared by roadside parts, barriers,
 * point objects and sign mounts, so a post looks the same wherever it is used.
 *
 *   pieces:
 *     - { shape: box, size: [0.13, 0.72, 0.13], colour: "#859599", metalness: 0.5 }
 *     - { shape: cylinder, size: [0.04, 1.6], stripes: { colours: ["#ff7113", "#26313a"], count: 6 } }
 *     - { shape: beam, from: [0, 0.2, -1], to: [0, 1.1, 1], size: [0.1, 0.1], colour: "#885a36" }
 *
 * Boxes and cylinders stand on `at` (the centre of their bottom face); beams run from `from` to
 * `to` (centres of the end faces). Sizes in metres: box [width x, height y, depth z]; cylinder
 * [diameter, height] or [top diameter, height, bottom diameter]; beam [width, depth].
 */
import * as THREE from 'three';
import type { BuildContext, Lod } from '../../core/generator.ts';
import type { MeshBatch } from '../../core/geometry.ts';
import { rng, seedFor } from '../../core/random.ts';

export type Vec3 = [number, number, number];

/** How a surface looks: a library material tinted by a colour, or a plain colour. */
export interface Finish {
  material?: string;
  colour?: string;
  metalness?: number;
  roughness?: number;
  emissive?: string;
  /** Below 1: see-through (chain mesh, glass panels). */
  opacity?: number;
  /** Brightness variation between copies (0.15 = ±15 %), in a few shared shades. */
  variation?: number;
}

export interface Piece extends Finish {
  shape: 'box' | 'cylinder' | 'beam';
  size?: number[];
  at?: Vec3;
  from?: Vec3;
  to?: Vec3;
  /** Rotation in degrees around x, y, z (applied around `at`). */
  rotDeg?: Vec3;
  /** Round pieces: sides at level of detail 0 (fewer further away). */
  segments?: number;
  /** Alternating colour bands along the height (snow poles, barrier arms). */
  stripes?: { colours: string[]; count: number };
  minLod?: number;
  maxLod?: number;
}

const DEG = Math.PI / 180;
/** Number of shared shades a varied finish uses. */
const SHADES = 3;

/** True when a row or piece is shown at this level of detail. */
export function visible(item: { minLod?: number; maxLod?: number }, lod: Lod): boolean {
  return lod >= (item.minLod ?? 0) && lod <= (item.maxLod ?? 3);
}

/** Sides of a round piece at a level of detail; never fewer than 4. */
export function sides(lod: Lod, atZero = 8): number {
  return Math.max(4, Math.round(atZero * [1, 0.75, 0.5, 0.5][lod]!));
}

/**
 * The material of a finish. With `variation`, `shade` (0 … SHADES-1) picks one of a few shared
 * lighter or darker versions, so walls of single stones stay a handful of draw calls.
 */
export function finishMaterial(ctx: BuildContext, finish: Finish, shade = 0): THREE.Material {
  const colour = ctx.materials.colour(finish.colour, ctx.seed, '#9a9a9a');
  if (finish.variation && shade > 0) colour.multiplyScalar(1 + finish.variation * (shade === 1 ? -1 : 1));
  if (finish.material) {
    return ctx.materials.surface(finish.material, {
      tint: colour,
      roughness: finish.roughness,
      metalness: finish.metalness,
      emissive: finish.emissive,
      opacity: finish.opacity,
    });
  }
  return ctx.materials.plain(colour, { roughness: finish.roughness, metalness: finish.metalness, emissive: finish.emissive, opacity: finish.opacity });
}

/** A seeded picker of shades for a varied finish (0 when the finish does not vary). */
export function shadePicker(finish: Finish, seed: number): () => number {
  if (!finish.variation) return () => 0;
  const r = rng(seed);
  return () => r.int(SHADES);
}

function pieceMatrix(at: Vec3, rotDeg?: Vec3): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  if (rotDeg) m.makeRotationFromEuler(new THREE.Euler(rotDeg[0] * DEG, rotDeg[1] * DEG, rotDeg[2] * DEG));
  return m.setPosition(at[0], at[1], at[2]);
}

/** A beam: a box stretched from one point to another. */
function beamGeometry(from: Vec3, to: Vec3, w: number, d: number): { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 } {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const length = Math.max(1e-3, a.distanceTo(b));
  const geometry = new THREE.BoxGeometry(w, length, d);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  const matrix = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
  return { geometry, matrix };
}

/**
 * Adds pieces to a batch, transformed by `place` (the position and orientation of the object
 * they belong to). `scaleY` stretches heights (pickets of uneven length).
 */
export function addPieces(batch: MeshBatch, ctx: BuildContext, pieces: Piece[], place: THREE.Matrix4, options: { scaleY?: number; shade?: number } = {}): void {
  const lod = ctx.lod;
  const stretch = new THREE.Matrix4().makeScale(1, options.scaleY ?? 1, 1);
  const base = place.clone().multiply(stretch);
  for (const piece of pieces) {
    if (!visible(piece, lod)) continue;
    const size = piece.size ?? [0.1, 1, 0.1];
    const shade = options.shade ?? 0;
    if (piece.shape === 'beam') {
      const { geometry, matrix } = beamGeometry(piece.from ?? [0, 0, 0], piece.to ?? [0, 1, 0], size[0] ?? 0.1, size[1] ?? size[0] ?? 0.1);
      batch.add(geometry, finishMaterial(ctx, piece, shade), base.clone().multiply(matrix));
      continue;
    }
    const at = piece.at ?? [0, 0, 0];
    const round = piece.shape === 'cylinder';
    const height = round ? (size[1] ?? 1) : (size[1] ?? 1);
    // Stripes collapse to one band far away.
    const bands = piece.stripes && lod < 2 ? Math.max(1, piece.stripes.count) : 1;
    const colours = piece.stripes?.colours ?? [];
    for (let i = 0; i < bands; i++) {
      const h = height / bands;
      const finish: Finish = bands > 1 || colours.length ? { ...piece, colour: colours[i % Math.max(1, colours.length)] ?? piece.colour } : piece;
      const material = finishMaterial(ctx, finish, shade);
      const local = pieceMatrix(at, piece.rotDeg).multiply(new THREE.Matrix4().makeTranslation(0, h * i + h / 2, 0));
      let geometry: THREE.BufferGeometry;
      if (round) {
        const top = (size[0] ?? 0.1) / 2;
        const bottom = (size[2] ?? size[0] ?? 0.1) / 2;
        geometry = lod >= 2 ? new THREE.BoxGeometry(top + bottom, h, top + bottom) : new THREE.CylinderGeometry(top, bottom, h, sides(lod, piece.segments ?? 8), 1, bands > 1 && i > 0 && i < bands - 1);
      } else {
        geometry = new THREE.BoxGeometry(size[0] ?? 0.1, h, size[2] ?? 0.1);
      }
      batch.add(geometry, material, base.clone().multiply(local));
    }
  }
}

/** Height of the tallest piece, for sizes and far levels of detail. */
export function piecesHeight(pieces: Piece[]): number {
  let top = 0;
  for (const p of pieces) {
    if (p.shape === 'beam') top = Math.max(top, p.from?.[1] ?? 0, p.to?.[1] ?? 0);
    else top = Math.max(top, (p.at?.[1] ?? 0) + (p.size?.[1] ?? 1));
  }
  return top;
}

/** A seed for one row of an entry. */
export function rowSeed(ctx: BuildContext, salt: string): number {
  return seedFor(ctx.seed, salt);
}
