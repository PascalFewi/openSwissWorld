/**
 * Stable string IDs. An entry's ID is its path under `catalogue/` without the extension:
 * `catalogue/assets/vegetation/tree/norway-spruce.yaml` → `assets/vegetation/tree/norway-spruce`.
 * A folder entry (`material.yaml` or `index.yaml` inside a folder) takes the folder's path:
 * `catalogue/materials/wall/plaster-lime/material.yaml` → `materials/wall/plaster-lime`.
 *
 * Any string value in a catalogue or rules file that looks like an ID is a reference. The
 * catalogue indexes references both ways ("uses" and "used by") and validation checks that each
 * one exists. Never refer to entries by their position in a list.
 */

/** Top-level folders of the catalogue, in order from the smallest building block up. */
export const ROOTS = [
  'palettes',
  'materials',
  'surfaces',
  'profiles',
  'parts',
  'assets',
  'ensembles',
  'biomes',
  'sky',
] as const;
export type Root = (typeof ROOTS)[number];

/** File names that make an entry of their folder rather than of themselves. */
const FOLDER_ENTRY = new Set(['material.yaml', 'index.yaml']);

const SEGMENT = '[a-z0-9]+(?:-[a-z0-9]+)*';
const ID_PATTERN = new RegExp(`^(?:${ROOTS.join('|')})(?:/${SEGMENT})+$`);

export function isId(value: unknown): value is string {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

/** The ID for a file path relative to `catalogue/`, or null if the file is not an entry. */
export function idFromPath(relative: string): string | null {
  const path = relative.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!path.endsWith('.yaml')) return null;
  const parts = path.split('/');
  const file = parts.pop()!;
  const id = FOLDER_ENTRY.has(file) ? parts.join('/') : [...parts, file.slice(0, -5)].join('/');
  return isId(id) ? id : null;
}

export function rootOf(id: string): Root {
  return id.slice(0, id.indexOf('/')) as Root;
}

/** The folder an entry sits in, used for grouping in the viewer: `assets/vegetation/tree`. */
export function groupOf(id: string): string {
  return id.slice(0, id.lastIndexOf('/'));
}

/** Every ID referenced anywhere inside a value, depth first. */
export function referencesIn(value: unknown, out = new Set<string>()): Set<string> {
  if (isId(value)) out.add(value);
  else if (Array.isArray(value)) for (const v of value) referencesIn(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) referencesIn(v, out);
  return out;
}
