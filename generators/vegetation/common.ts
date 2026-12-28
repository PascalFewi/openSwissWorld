/**
 * Shared helpers for the vegetation generators: reading numbers from entries, the level of
 * detail actually built, colours (including the measured crown colour) and the few shared
 * materials a plant uses.
 *
 * Materials come from the kit and are cached by colour, so colours are rounded to a coarse grid
 * before they are used: a forest of seeded variants shares a handful of materials.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Lod } from '../../core/generator.ts';
import { rng, seedFor } from '../../core/random.ts';

export function num(value: unknown, fallback: number): number {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** The level to build: the context's, but never nearer than the entry's `minLod`. */
export function levelOf(entry: Entry, ctx: BuildContext): Lod {
  return Math.max(ctx.lod, clamp(Math.round(num(entry.minLod, 0)), 0, 3)) as Lod;
}

/** A colour rounded to steps of 6 per channel (sRGB), as `#rrggbb`: keeps the material cache small. */
export function rounded(colour: THREE.Color): string {
  const hex = colour.getHex();
  const step = (v: number) => Math.min(255, Math.round(v / 6) * 6);
  const r = step((hex >> 16) & 255), g = step((hex >> 8) & 255), b = step(hex & 255);
  return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
}

export function scaled(colour: THREE.Color, factor: number): THREE.Color {
  const c = colour.clone().multiplyScalar(factor);
  return c.setRGB(Math.min(1, c.r), Math.min(1, c.g), Math.min(1, c.b));
}

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * The crown colour of one plant: the type's own colour, blended with the colour measured from
 * the air (`crownColour` input) by `measuredWeight`, with a small seeded brightness step.
 * Aerial colour is seen from above in full sun and is brighter than a crown's side, so it is
 * darkened a little first (as in the Bergün v3.5 renderer).
 */
export function crownColour(entry: Entry, ctx: BuildContext, fallback: string): THREE.Color {
  const own = ctx.materials.colour(entry.colour as string | undefined, ctx.seed, fallback);
  const measured = ctx.inputs.crownColour;
  const weight = clamp(num(entry.measuredWeight, 0), 0, 1);
  if (typeof measured === 'string' && HEX.test(measured) && weight > 0) own.lerp(new THREE.Color(measured).multiplyScalar(0.85), weight);
  const step = rng(seedFor(ctx.seed, 'tone')).int(3);
  return scaled(own, [0.92, 1, 1.08][step]!);
}

export interface Look {
  bark: THREE.Material;
  /** Shaded, lower and inner foliage. */
  dark: THREE.Material;
  /** Sunlit, upper and outer foliage. */
  light: THREE.Material;
  /** Fruit, blossom or berries, when the type has them. */
  accent?: THREE.Material;
}

/**
 * Materials of a plant at a level of detail. Near levels use the library textures (grass for
 * leaf masses, timber for bark) in metres; far levels plain colours. Foliage is double-sided:
 * leaf masses and tiers are open shells.
 */
export function plantLook(ctx: BuildContext, foliage: THREE.Color, bark: THREE.Color, lod: Lod, accent?: THREE.Color): Look {
  const side = THREE.DoubleSide;
  const leaves = (c: THREE.Color) =>
    lod <= 1
      ? ctx.materials.surface('materials/ground/grass', { tint: rounded(c), projection: 'box', scale: 0.6, side, roughness: 0.95 })
      : ctx.materials.plain(rounded(c), { side, roughness: 0.95 });
  return {
    bark:
      lod === 0
        ? ctx.materials.surface('materials/timber/planks', { tint: rounded(bark), projection: 'box', scale: 0.35, roughness: 0.95 })
        : ctx.materials.plain(rounded(bark), { side: lod === 3 ? side : THREE.FrontSide, roughness: 0.95 }),
    dark: leaves(lod === 3 ? foliage : scaled(foliage, 0.74)),
    light: leaves(lod === 3 ? foliage : scaled(foliage, 1.1)),
    accent: accent ? ctx.materials.plain(rounded(accent), { roughness: 0.7 }) : undefined,
  };
}

/** A plain double-sided material for small plants (blades, fronds, blooms). */
export function flat(ctx: BuildContext, colour: THREE.Color): THREE.Material {
  return ctx.materials.plain(rounded(colour), { side: THREE.DoubleSide, roughness: 0.95 });
}
