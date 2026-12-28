/**
 * The catalogue: every designed type, one YAML file each, loaded into resolved entries.
 *
 * Works the same in the browser (files from import.meta.glob) and in Node (files from disk):
 * the caller passes a map of path (relative to `catalogue/`) → YAML text.
 *
 * Inheritance: `extends: <id>` copies the parent's fields, then the child's fields override
 * them. Objects merge key by key, everything else (numbers, strings, lists) is replaced.
 * `abstract: true` marks a base that exists only to be extended (not shown as a type, not packed).
 */
import { parse } from 'yaml';
import { groupOf, idFromPath, referencesIn, rootOf, type Root } from './ids.ts';

export type Priority = 'P1' | 'P2' | 'P3';

/** Where a design came from, so it can be traced back (a GPT chapter, our own work…). */
export interface Origin {
  source: string;
  version?: string;
  entry?: string | number;
  note?: string;
}

export interface Entry {
  id: string;
  kind: string;
  name: string;
  priority?: Priority;
  abstract?: boolean;
  extends?: string;
  tags?: string[];
  note?: string;
  origin?: Origin;
  [field: string]: unknown;
}

export interface Catalogue {
  /** Resolved entries (inheritance applied), by ID. */
  entries: Map<string, Entry>;
  /** Entries as written in their files, by ID. */
  raw: Map<string, Entry>;
  /** File path (relative to catalogue/) of each entry. */
  files: Map<string, string>;
  /** IDs each entry refers to. */
  uses: Map<string, Set<string>>;
  /** IDs that refer to each entry. */
  usedBy: Map<string, Set<string>>;
  /** Problems found while loading: bad IDs, unknown parents, cycles, YAML errors. */
  errors: string[];
  get(id: string): Entry;
  has(id: string): boolean;
  /** Non-abstract entries, optionally only those under a prefix such as `assets/vegetation`. */
  list(prefix?: string): Entry[];
  root(id: string): Root;
  group(id: string): string;
}

const NOT_INHERITED = new Set(['id', 'extends', 'abstract']);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** Deep merge for inheritance: objects merge, everything else is replaced by the child. */
export function merge(parent: Record<string, unknown>, child: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(parent)) if (!NOT_INHERITED.has(k)) out[k] = v;
  for (const [k, v] of Object.entries(child)) {
    const base = out[k];
    out[k] = isPlainObject(base) && isPlainObject(v) ? merge(base, v) : v;
  }
  return out;
}

export function loadCatalogue(files: Record<string, string>): Catalogue {
  const raw = new Map<string, Entry>();
  const paths = new Map<string, string>();
  const errors: string[] = [];

  for (const [path, text] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    const id = idFromPath(path);
    if (!id) {
      if (path.endsWith('.yaml')) errors.push(`${path}: not a valid entry path (lowercase-kebab folders and names under a known root)`);
      continue;
    }
    let data: unknown;
    try {
      data = parse(text);
    } catch (e) {
      errors.push(`${path}: YAML error: ${(e as Error).message}`);
      continue;
    }
    if (!isPlainObject(data)) {
      errors.push(`${path}: must contain a mapping`);
      continue;
    }
    if (data.id !== undefined && data.id !== id) errors.push(`${path}: id "${String(data.id)}" does not match its path (${id})`);
    if (raw.has(id)) errors.push(`${path}: duplicate id ${id} (also ${paths.get(id)})`);
    raw.set(id, { ...data, id } as Entry);
    paths.set(id, path);
  }

  const entries = new Map<string, Entry>();
  const resolving = new Set<string>();
  const resolve = (id: string): Entry | undefined => {
    const done = entries.get(id);
    if (done) return done;
    const own = raw.get(id);
    if (!own) return undefined;
    if (resolving.has(id)) {
      errors.push(`${paths.get(id)}: inheritance cycle through ${id}`);
      return own;
    }
    resolving.add(id);
    let result: Entry = own;
    if (own.extends) {
      const parent = resolve(own.extends);
      if (!parent) errors.push(`${paths.get(id)}: extends unknown entry ${own.extends}`);
      else result = { ...(merge(parent, own) as Entry), id, abstract: own.abstract, extends: own.extends };
    }
    resolving.delete(id);
    entries.set(id, result);
    return result;
  };
  for (const id of raw.keys()) resolve(id);

  // References are read from the files as written, plus the parent: what an author typed.
  const uses = new Map<string, Set<string>>();
  const usedBy = new Map<string, Set<string>>();
  for (const [id, entry] of raw) {
    const refs = referencesIn(Object.fromEntries(Object.entries(entry).filter(([k]) => k !== 'id')));
    refs.delete(id);
    uses.set(id, refs);
    for (const r of refs) {
      if (!usedBy.has(r)) usedBy.set(r, new Set());
      usedBy.get(r)!.add(id);
    }
  }

  const catalogue: Catalogue = {
    entries,
    raw,
    files: paths,
    uses,
    usedBy,
    errors,
    get(id) {
      const e = entries.get(id);
      if (!e) throw new Error(`Unknown catalogue entry: ${id}`);
      return e;
    },
    has: (id) => entries.has(id),
    list(prefix) {
      const out: Entry[] = [];
      for (const e of entries.values()) {
        if (e.abstract) continue;
        if (prefix && !(e.id === prefix || e.id.startsWith(prefix + '/'))) continue;
        out.push(e);
      }
      return out;
    },
    root: rootOf,
    group: groupOf,
  };
  return catalogue;
}

/** References that point at nothing. Each item: [entry id, missing id]. */
export function danglingReferences(catalogue: Catalogue): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const [id, refs] of catalogue.uses) for (const r of refs) if (!catalogue.raw.has(r)) out.push([id, r]);
  return out;
}
