/**
 * Colours and materials of one building.
 *
 * Palette slots are picked per colour role from the object seed alone (`finish/<role>` salts),
 * never from geometry decisions, so a building's colours do not change with its geometry
 * variant, its anchor or its level of detail (GPT's `paletteSlot(typeId, objectSeed)`). Facade
 * and shutter colours are seeded independently. The measured roof colour (`inputs.roofColour`)
 * is blended into the roof colour by the type's `roof.measuredWeight`.
 */
import * as THREE from 'three';
import type { MaterialKit } from '../../core/materials.ts';
import { seedFor } from '../../core/random.ts';
import type { BuildingSpec, ColourRole } from './spec.ts';

/** Fixed colours for roles without a palette. */
const FIXED: Record<ColourRole, string> = {
  facade: '#e4dbca',
  accent: '#3d6b4c',
  timber: '#785338',
  stone: '#afa492',
  frame: '#efe8da',
  metal: '#4d4b45',
  dark: '#3b2f28',
  light: '#f2eadb',
  roof: '#9e5133',
  glass: '#7d8f96',
};

/** Roof material from the measured cover (`inputs.roofMaterial`), when the data knows it. */
const MEASURED_COVER: Record<string, string | null> = {
  tiles: 'materials/roof/clay-tiles',
  stone: 'materials/roof/stone-slabs',
  metal: 'materials/metal/standing-seam',
  copper: 'materials/metal/standing-seam',
  shingles: 'materials/timber/shingles-scalloped',
  flat: 'materials/road/gravel',
};

export type Finish = Record<ColourRole, THREE.Color>;

/** Colour per role for an object seed. Pure: depends on the type and the seed only. */
export function finishFor(spec: BuildingSpec, seed: number, kit: MaterialKit, inputs: Record<string, unknown> = {}): Finish {
  const out = {} as Finish;
  for (const role of Object.keys(FIXED) as ColourRole[]) {
    const palette = spec.palette[role];
    const fallback = spec.referenceColours[role] ?? FIXED[role];
    out[role] = palette ? kit.colour(palette, seedFor(seed, `finish/${role}`), fallback) : new THREE.Color(fallback);
  }
  const kind = kit.colour(spec.roof.colours, seedFor(seed, 'finish/roof'), FIXED.roof);
  const measured = typeof inputs.roofColour === 'string' && /^#[0-9a-f]{6}$/i.test(inputs.roofColour) ? new THREE.Color(inputs.roofColour) : null;
  out.roof = measured ? kind.lerp(measured, spec.roof.measuredWeight) : kind;
  return out;
}

export interface Materials {
  kit: MaterialKit;
  finish: Finish;
  /** A library material tinted with a role colour (box projection, metre scale). */
  surface(id: string | null | undefined, role: ColourRole, options?: { scale?: number; projection?: 'box' | 'top' }): THREE.Material;
  /** A trim-sheet cell tinted with a role colour (mesh UVs). */
  trim(id: string, role?: ColourRole): THREE.Material;
  /** A plain colour (glass, paint, iron). */
  plain(role: ColourRole, roughness?: number, metalness?: number): THREE.Material;
  roofCover: string | null;
  wall: THREE.Material;
  roof: THREE.Material;
  timber: THREE.Material;
  stone: THREE.Material;
  glass: THREE.Material;
  dark: THREE.Material;
  metal: THREE.Material;
}

export function materialsFor(spec: BuildingSpec, finish: Finish, kit: MaterialKit, inputs: Record<string, unknown> = {}): Materials {
  const measuredCover = typeof inputs.roofMaterial === 'string' ? MEASURED_COVER[inputs.roofMaterial] : undefined;
  const roofCover = measuredCover !== undefined ? measuredCover : spec.roof.cover;
  const surface: Materials['surface'] = (id, role, options = {}) =>
    kit.surface(id ?? null, { tint: finish[role], projection: options.projection ?? 'box', scale: options.scale });
  const trim: Materials['trim'] = (id, role) => kit.surface(id, role ? { tint: finish[role] } : {});
  const plain: Materials['plain'] = (role, roughness, metalness) => kit.plain(finish[role], { roughness, metalness });
  const glass = kit.plain(finish.glass, { roughness: 0.22, metalness: 0.1 });
  return {
    kit,
    finish,
    surface,
    trim,
    plain,
    roofCover,
    wall: spec.walls.glazed ? glass : surface(spec.walls.material, spec.walls.colour),
    roof: roofCover === null ? kit.plain(finish.roof, { roughness: 0.3 }) : surface(roofCover, 'roof', { scale: roofCover === 'materials/timber/planks' ? 0.4 : 1 }),
    timber: surface('materials/timber/planks', 'timber'),
    stone: surface('materials/stone/masonry', 'stone'),
    glass,
    dark: plain('dark', 0.8),
    metal: plain('metal', 0.5, 0.45),
  };
}
