/**
 * Loading the catalogue, rules, schemas and generators from disk, for Node scripts and tests.
 */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadCatalogue, type Catalogue } from '../core/catalogue.ts';
import { createMaterialKit } from '../core/materials.ts';
import { createBuilder, createRegistry, type Builder, type GeneratorModule, type Registry } from '../core/registry.ts';
import { parseRules, type RuleTable } from '../core/rules.ts';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

export function readCatalogue(): Catalogue {
  const base = join(ROOT, 'catalogue');
  const files: Record<string, string> = {};
  for (const p of walk(base)) if (p.endsWith('.yaml')) files[relative(base, p).split(sep).join('/')] = readFileSync(p, 'utf8');
  return loadCatalogue(files);
}

export function readRules(): RuleTable[] {
  const base = join(ROOT, 'rules');
  return walk(base)
    .filter((p) => p.endsWith('.yaml'))
    .map((p) => parseRules(readFileSync(p, 'utf8'), relative(ROOT, p).split(sep).join('/')));
}

export function readSchemas(): Record<string, object> {
  const out: Record<string, object> = {};
  for (const p of walk(join(ROOT, 'schemas'))) {
    if (!p.endsWith('.schema.json')) continue;
    const name = p.slice(p.lastIndexOf(sep) + 1, -'.schema.json'.length);
    out[name] = JSON.parse(readFileSync(p, 'utf8'));
  }
  return out;
}

export async function readGenerators(): Promise<Registry> {
  const modules: GeneratorModule[] = [];
  const base = join(ROOT, 'generators');
  for (const name of readdirSync(base).sort()) {
    const index = join(base, name, 'index.ts');
    if (existsSync(index)) modules.push((await import(pathToFileURL(index).href)) as GeneratorModule);
  }
  return createRegistry(modules);
}

export async function nodeBuilder(): Promise<Builder> {
  const catalogue = readCatalogue();
  const registry = await readGenerators();
  return createBuilder(catalogue, createMaterialKit(catalogue), registry);
}
