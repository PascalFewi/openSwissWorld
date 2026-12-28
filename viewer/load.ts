/**
 * Everything the viewer needs from the repository, collected at build time by Vite:
 * catalogue YAML, rules, generator modules and material maps. Nothing is listed by hand.
 */
import type { GeneratorModule } from '../core/registry.ts';

const yamlFiles = import.meta.glob('/catalogue/**/*.yaml', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const ruleFiles = import.meta.glob('/rules/*.yaml', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const generatorModules = import.meta.glob('/generators/*/index.ts', { eager: true }) as Record<string, GeneratorModule>;
const mapUrls = import.meta.glob('/catalogue/materials/**/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

/** Catalogue files keyed by path relative to `catalogue/`. */
export function catalogueFiles(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [path, text] of Object.entries(yamlFiles)) out[path.replace(/^\/catalogue\//, '')] = text;
  return out;
}

/** Rules files keyed by path relative to the repository (`rules/buildings.yaml`). */
export function ruleTexts(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [path, text] of Object.entries(ruleFiles)) out[path.replace(/^\//, '')] = text;
  return out;
}

export function generators(): GeneratorModule[] {
  return Object.keys(generatorModules)
    .sort()
    .map((k) => generatorModules[k]!);
}

/** URL of a map file next to a material: (`materials/wall/plaster`, `base.png`) → URL. */
export function mapUrl(materialId: string, file: string): string | undefined {
  return mapUrls[`/catalogue/${materialId}/${file}`];
}
