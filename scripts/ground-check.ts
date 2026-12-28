/**
 * Lists catalogue entries whose geometry does not sit on the ground (y = 0) at LOD 0:
 * floating (lowest point above +tolerance) or sunk (lowest point far below 0).
 * Usage: node scripts/ground-check.ts [id-prefix] [--showroom] [--json]
 * Water surfaces, sky, palettes and surfaces are skipped (they define the ground or float by design).
 */
import { measure } from '../core/registry.ts';
import { disposeGeometries } from '../core/geometry.ts';
import { nodeBuilder } from './node-catalogue.ts';

const FLOAT_M = 0.03;
const SINK_M = -1.0;
const SKIP_ROOTS = new Set(['palettes', 'materials', 'surfaces', 'sky', 'biomes']);

const prefix = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '';
const showroom = process.argv.includes('--showroom');
const builder = await nodeBuilder();
const rows: { id: string; kind: string; minY: number; maxY: number; verdict: string }[] = [];
for (const entry of builder.catalogue.list()) {
  const root = entry.id.split('/')[0]!;
  if (!entry.id.startsWith(prefix) || SKIP_ROOTS.has(root) || !builder.registry.for(entry.kind)) continue;
  let built;
  try {
    built = builder.build(entry.id, { seed: 1, lod: 0, showroom });
  } catch (e) {
    rows.push({ id: entry.id, kind: entry.kind, minY: NaN, maxY: NaN, verdict: `error: ${(e as Error).message}` });
    continue;
  }
  const s = measure(built.object);
  const minY = s.bounds.min[1];
  const maxY = s.bounds.max[1];
  const verdict = !Number.isFinite(minY) ? 'empty' : minY > FLOAT_M ? 'floating' : minY < SINK_M ? 'sunk' : 'ok';
  if (verdict !== 'ok') rows.push({ id: entry.id, kind: entry.kind, minY, maxY, verdict });
  built.dispose?.();
  disposeGeometries(built.object);
}
if (process.argv.includes('--json')) console.log(JSON.stringify(rows, null, 1));
else for (const r of rows.sort((a, b) => a.verdict.localeCompare(b.verdict) || a.id.localeCompare(b.id)))
  console.log(`${r.verdict.padEnd(9)} ${r.minY.toFixed(2).padStart(7)} ${r.maxY.toFixed(2).padStart(7)}  ${r.id} (${r.kind})`);
console.error(`${rows.length} entries not on the ground`);
