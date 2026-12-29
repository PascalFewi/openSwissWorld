/**
 * Rules: decision tables that turn real data into catalogue IDs. One YAML file per domain in
 * `rules/`. The first rule whose `when` matches wins; the last rule of every table has no `when`
 * and is the default, so every object gets a type even when data is missing.
 *
 * File format:
 *
 *   domain: buildings
 *   input:                       # the fields the rules read, documented for the pipeline
 *     region: Region slug from the municipality (engadin, valais, …)
 *     use: Building use from the register, simplified (house, farmhouse, barn, …)
 *     year: Construction year (GWR GBAUJ, or the middle of the period GBAUP)
 *   rules:
 *     - when: { region: [engadin], use: [house, farmhouse], year: { max: 1918 } }
 *       then: assets/buildings/engadin/engadin-house
 *       note: Historic stone houses of the Engadin
 *     - then: assets/buildings/generic/fallback
 *
 * Conditions in `when` (all must hold; a missing input never matches):
 *   field: value            equal
 *   field: [a, b]           one of
 *   field: { min: 1, max: 5 }   numeric range, both ends inclusive, either optional
 *   field: { not: value or [values] }
 *   field: { exists: true|false }
 *   "osm.natural": water    dotted paths read nested inputs
 *
 * `then` is an ID, or a map of named IDs when one decision yields several things
 * (for example `{ asset: …, ensemble: … }`), or `none` (nothing to place).
 *
 * `off: true` switches a rule off: it stays in the file but never matches, so the rules after it
 * decide (a switch for a whole policy, such as not modelling pedestrian ways). The default (the
 * last rule) cannot be switched off.
 */
import { parse } from 'yaml';

export type Condition =
  | string
  | number
  | boolean
  | Array<string | number | boolean>
  | { min?: number; max?: number; not?: unknown; exists?: boolean };

export interface Rule {
  when?: Record<string, Condition>;
  then: string | Record<string, string>;
  note?: string;
  /** Switched off: never matches (see the file comment). */
  off?: boolean;
}

export interface RuleTable {
  domain: string;
  input?: Record<string, string>;
  rules: Rule[];
  /** Path of the file, for messages. */
  file?: string;
}

export function parseRules(text: string, file?: string): RuleTable {
  const data = parse(text) as RuleTable;
  if (!data || typeof data !== 'object' || !Array.isArray(data.rules)) throw new Error(`${file}: rules file needs "domain" and a "rules" list`);
  return { ...data, file };
}

function read(input: Record<string, unknown>, path: string): unknown {
  if (path in input) return input[path];
  let v: unknown = input;
  for (const part of path.split('.')) {
    if (!v || typeof v !== 'object') return undefined;
    v = (v as Record<string, unknown>)[part];
  }
  return v;
}

function test(value: unknown, cond: Condition): boolean {
  if (Array.isArray(cond)) return value !== undefined && cond.includes(value as never);
  if (cond && typeof cond === 'object') {
    if ('exists' in cond && cond.exists !== undefined) {
      if ((value !== undefined && value !== null) !== cond.exists) return false;
      if (!('min' in cond) && !('max' in cond) && !('not' in cond)) return true;
    }
    if ('not' in cond && cond.not !== undefined) {
      const not = cond.not;
      if (Array.isArray(not) ? not.includes(value as never) : value === not) return false;
      if (!('min' in cond) && !('max' in cond)) return true;
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) return false;
    if (cond.min !== undefined && value < cond.min) return false;
    if (cond.max !== undefined && value > cond.max) return false;
    return true;
  }
  return value === cond;
}

export function matches(rule: Rule, input: Record<string, unknown>): boolean {
  if (rule.off) return false;
  if (!rule.when) return true;
  return Object.entries(rule.when).every(([field, cond]) => test(read(input, field), cond));
}

/** The first matching rule, with its index, or null when the table has no default. */
export function decide(table: RuleTable, input: Record<string, unknown>): { rule: Rule; index: number } | null {
  for (let i = 0; i < table.rules.length; i++) if (matches(table.rules[i]!, input)) return { rule: table.rules[i]!, index: i };
  return null;
}

/** Problems with a table: no default at the end, or a default that is not last. */
export function checkTable(table: RuleTable): string[] {
  const out: string[] = [];
  const last = table.rules[table.rules.length - 1];
  if (!last || last.when) out.push(`${table.file}: the last rule must have no "when" (the default)`);
  if (last?.off) out.push(`${table.file}: the default (the last rule) cannot be switched off`);
  table.rules.forEach((r, i) => {
    if (!r.when && i < table.rules.length - 1) out.push(`${table.file}: rule ${i + 1} has no "when" but is not last; later rules never apply`);
    if (!r.then) out.push(`${table.file}: rule ${i + 1} has no "then"`);
  });
  return out;
}
