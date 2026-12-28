/**
 * What every building part builder gets: where to write triangles, the building's materials, the
 * level of detail and a seeded random source. Parameters come from the part's YAML
 * (catalogue/parts/building/*.yaml) merged with the overrides the building gives.
 */
import type { Catalogue } from '../../../core/catalogue.ts';
import type { Lod } from '../../../core/generator.ts';
import type { Rng } from '../../../core/random.ts';
import type { Materials } from '../finish.ts';
import type { Collector } from '../mesh.ts';
import type { ColourRole, Span } from '../spec.ts';

export interface PartEnv {
  out: Collector;
  mats: Materials;
  lod: Lod;
  rng: Rng;
  /** Study measurement: an opening's lining (reveals, and the pane or leaf at their back) is also
   *  drawn here, so the gap check can test that the hole is closed without the attached parts. */
  seal?: Collector;
}

export type Params = Record<string, unknown>;

export function num(p: Params, key: string, d: number): number {
  const v = p[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number') return (v[0] + v[1]) / 2;
  return d;
}

/** A span [min, max] picked by the random source, or a fixed number. */
export function span(p: Params, key: string, d: number, rng: Rng): number {
  const v = p[key] as Span | undefined;
  if (typeof v === 'number') return v;
  if (Array.isArray(v)) return rng.range(v[0], v[1]);
  return d;
}

export function str(p: Params, key: string, d: string): string {
  return typeof p[key] === 'string' ? (p[key] as string) : d;
}

export function bool(p: Params, key: string, d: boolean): boolean {
  return typeof p[key] === 'boolean' ? (p[key] as boolean) : d;
}

export function role(p: Params, key: string, d: ColourRole): ColourRole {
  return str(p, key, d) as ColourRole;
}

/** Fields of a building's part reference that place the part rather than shape it. */
const PLACEMENT = new Set(['part', 'on', 'floors', 'chance', 'count', 'share', 'previewOnly']);

/** The part's YAML fields, overridden by the building's reference (`{ part: …, widthM: 1.1 }`). */
export function partParams(catalogue: Catalogue, ref: Params | undefined, fallback: string): Params {
  const id = typeof ref?.part === 'string' ? ref.part : fallback;
  const entry = catalogue.entries.get(id);
  const out: Params = { ...(entry ?? {}), id };
  for (const [k, v] of Object.entries(ref ?? {})) if (!PLACEMENT.has(k)) out[k] = v;
  return out;
}

export function element(p: Params): string {
  return typeof p.element === 'string' ? p.element : 'window';
}
