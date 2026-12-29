/**
 * Checks the whole catalogue: YAML and IDs, schemas per kind, references, rules, generators.
 * Exit code 1 on any error. Run: npm run validate
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { danglingReferences } from '../core/catalogue.ts';
import { isId, referencesIn } from '../core/ids.ts';
import { checkTable } from '../core/rules.ts';
import { readCatalogue, readGenerators, readRules, readSchemas, ROOT } from './node-catalogue.ts';

export async function validate(): Promise<{ errors: string[]; warnings: string[]; count: number }> {
  const catalogue = readCatalogue();
  const errors = [...catalogue.errors];
  const warnings: string[] = [];

  const schemas = readSchemas();
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  // Each schema's $id is its kind ("material", "ensemble"…); kind schemas refer to "base".
  for (const schema of Object.values(schemas)) ajv.addSchema(schema);
  const registry = await readGenerators();
  for (const k of registry.conflicts) errors.push(`generators: kind "${k}" is claimed by more than one generator`);

  for (const [id, entry] of catalogue.entries) {
    const file = catalogue.files.get(id);
    const check = entry.abstract ? ajv.getSchema('base') : ajv.getSchema(entry.kind);
    if (!check) {
      errors.push(`${file}: no schema for kind "${entry.kind}" (schemas/${entry.kind}.schema.json)`);
      continue;
    }
    if (!check(entry)) for (const e of check.errors ?? []) errors.push(`${file}: ${e.instancePath || '/'} ${e.message}${e.params && 'additionalProperty' in e.params ? ` (${String(e.params.additionalProperty)})` : ''}${e.params && 'unevaluatedProperty' in e.params ? ` (${String(e.params.unevaluatedProperty)})` : ''}`);
    if (!entry.abstract && !registry.for(entry.kind)) errors.push(`${file}: no generator for kind "${entry.kind}"`);
    if (!entry.abstract && !entry.priority) warnings.push(`${file}: no priority`);
    // Maps next to materials and trims.
    const maps = entry.maps as Record<string, string> | undefined;
    if (maps) for (const m of Object.values(maps)) if (!existsSync(join(ROOT, 'catalogue', dirname(file!), m))) errors.push(`${file}: map ${m} not found`);
  }
  for (const [id, missing] of danglingReferences(catalogue)) errors.push(`${catalogue.files.get(id)}: refers to unknown ${missing}`);

  for (const table of readRules()) {
    errors.push(...checkTable(table));
    for (const r of referencesIn(table.rules.map((x) => x.then))) if (!catalogue.raw.has(r)) errors.push(`${table.file}: refers to unknown ${r}`);
    for (const rule of table.rules) {
      const targets = typeof rule.then === 'string' ? [rule.then] : Object.values(rule.then ?? {});
      // `none`: the rules give nothing to place (world/format.ts).
      for (const t of targets) if (t !== 'none' && !isId(t)) errors.push(`${table.file}: "${t}" is not a catalogue ID`);
    }
  }
  return { errors, warnings, count: catalogue.entries.size };
}

if (import.meta.main) {
  const { errors, warnings, count } = await validate();
  for (const w of warnings) console.warn('warning:', w);
  for (const e of errors) console.error('error:', e);
  console.log(`${count} entries, ${errors.length} errors, ${warnings.length} warnings`);
  process.exit(errors.length ? 1 : 0);
}
