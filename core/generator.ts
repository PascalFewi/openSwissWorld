/**
 * Generators turn a catalogue entry plus a seed into three.js objects. There is one generator per
 * *kind* of thing (tree, building, fence, ensemble…), never one per type: the type's YAML holds
 * the parameters, the generator holds the code.
 *
 * Rules for generators:
 * - Deterministic: only `ctx.seed` (through core/random.ts) and the entry decide the result.
 * - Levels of detail: `ctx.lod` 0 near (< 30 m), 1 middle (30–300 m), 2 far (> 300 m),
 *   3 impostor-like (a few triangles). Triangle counts must not grow with the level.
 * - Real geometry wins: when `ctx.anchor` holds mapped geometry (a building shell, a shoreline,
 *   a polygon), fit to it. Without an anchor, use the showroom default anchor of that type.
 * - Materials through `ctx.materials`, so the shared library and palettes are used everywhere.
 * - Children through `ctx.build(id)`, so compositions stay references to other types.
 * - Units: metres; +Y up; the object's origin on the ground at its anchor point; facing −Z
 *   ("forward" for vehicles and signs) unless the type says otherwise.
 */
import type * as THREE from 'three';
import type { Catalogue, Entry } from './catalogue.ts';
import type { MaterialKit } from './materials.ts';

export type Lod = 0 | 1 | 2 | 3;
export const LODS: readonly Lod[] = [0, 1, 2, 3];

export type Vec2 = [number, number];

/** Mapped geometry a thing attaches to. Coordinates are local metres: x east, z south. */
export type Anchor =
  | { type: 'point'; at: Vec2; heading?: number }
  | { type: 'line'; points: Vec2[] }
  /** `holes`: islands cut out of the area (water surfaces honour them). */
  | { type: 'area'; ring: Vec2[]; holes?: Vec2[][] }
  | {
      type: 'building';
      /** Footprint ring, counter-clockwise seen from above. */
      footprint: Vec2[];
      /** Height of the eaves above the lowest ground point. */
      eaveM: number;
      /** Height of the ridge (equal to eaveM for flat roofs). */
      ridgeM: number;
      roof?: 'flat' | 'gable' | 'hip' | 'half-hip' | 'mansard' | 'shed' | 'complex';
      /** Direction of the ridge in radians, measured from +x towards +z. */
      ridgeAngle?: number;
      /** Measured roof faces, when known: each a polygon of [x, y, z] points. Wins over `roof`. */
      roofParts?: Array<Array<[number, number, number]>>;
      /** Indices of footprint edges shared with a neighbouring building (no windows there). */
      partyWalls?: number[];
      /** Bearing of the street front in degrees from north, clockwise. */
      frontBearingDeg?: number;
      /** Lift stations: bearing the rope leaves in, degrees from north, clockwise. The model's
       *  rope side faces it and the street is ignored. */
      lineBearingDeg?: number;
    }
  | { type: 'path'; points: Vec2[]; loop?: boolean };

export type AnchorType = Anchor['type'];

/** Light and atmosphere a sky entry provides. */
export interface Environment {
  sun: { elevationDeg: number; azimuthDeg: number; color: string; intensity: number };
  ambient: { sky: string; ground: string; intensity: number };
  fog?: { color: string; near: number; far: number };
  exposure?: number;
  /** Optional sky dome or backdrop, added to the scene as is. */
  backdrop?: THREE.Object3D;
  /** Per-frame update (moving clouds, water), with time in seconds. */
  update?(seconds: number): void;
}

export interface Built {
  object: THREE.Object3D;
  /** Set by sky entries: replaces the viewer's light and fog. */
  environment?: Environment;
  /** Approximate size for framing the camera, in metres. */
  size?: { width: number; depth: number; height: number };
  /** Showroom only: the object brings its own ground (a valley, a plot), so the viewer hides its plane. */
  ownGround?: boolean;
  /** Per-frame update (animated water, moving vehicles), with time in seconds. */
  update?(seconds: number): void;
  /** Free resources that are not shared through the material kit. */
  dispose?(): void;
}

export interface BuildOptions {
  seed?: number;
  lod?: Lod;
  anchor?: Anchor;
  /** Data inputs for conditional parts (`when:` in ensembles); same fields as the rules. */
  inputs?: Record<string, unknown>;
  /**
   * Set by the viewer for the entry it shows: the generator may add its showroom study around
   * the object (water to float on, a bank). Never passed on to children; the game leaves it out.
   */
  showroom?: boolean;
}

export interface BuildContext {
  catalogue: Catalogue;
  materials: MaterialKit;
  seed: number;
  lod: Lod;
  anchor?: Anchor;
  inputs: Record<string, unknown>;
  /** True only for the entry the viewer shows (see BuildOptions.showroom). */
  showroom?: boolean;
  /**
   * True for the whole build tree of a preview: the viewer's showroom or a bare build without an
   * anchor. The `showroom: true` sample input (stand-in buildings and vehicles of ensembles)
   * applies only then; objects placed from map data, and everything inside them, never get it.
   */
  preview?: boolean;
  /** Builds another catalogue entry (a part, an asset, a nested ensemble). */
  build(id: string, options?: BuildOptions): Built;
}

export interface Generator {
  /** The entry kind(s) this generator handles, as in the YAML `kind:` field. */
  kind: string | string[];
  /** The anchor type it expects, if any. Without one, it builds a free-standing object. */
  anchor?: AnchorType;
  build(entry: Entry, ctx: BuildContext): Built;
}
