/**
 * Builds the runtime pack the game loads: pack/out/
 *
 *   catalogue.json   resolved entries (inheritance applied, abstract bases left out), each with
 *                    its compact numeric index
 *   rules.json       all rule tables
 *   materials.json   the material library as two packed texture arrays (deflate + base64),
 *                    the same layout as the outside delivery's maps.json, plus the layer order
 *
 * Numeric indices come from pack/ids.lock.json (committed): existing IDs keep their number,
 * new IDs get the next free one, removed IDs are kept as retired so numbers are never reused.
 * The game stores only these numbers per object (≤ 8 bytes of style data).
 *
 * Run: npm run pack
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { PNG } from 'pngjs';
import { libraryIds } from '../core/materials.ts';
import { readCatalogue, readRules, ROOT } from './node-catalogue.ts';
import { validate } from './validate.ts';

interface Lock {
  /** Next free number per root (assets, ensembles…). */
  next: Record<string, number>;
  ids: Record<string, number>;
  retired: Record<string, number>;
}

const { errors } = await validate();
if (errors.length) {
  for (const e of errors) console.error('error:', e);
  console.error(`Not packing: ${errors.length} validation errors.`);
  process.exit(1);
}

const catalogue = readCatalogue();
const lockPath = join(ROOT, 'pack', 'ids.lock.json');
const lock: Lock = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, 'utf8')) : { next: {}, ids: {}, retired: {} };

const live = catalogue.list();
for (const e of live) {
  if (lock.ids[e.id] !== undefined) continue;
  if (lock.retired[e.id] !== undefined) {
    lock.ids[e.id] = lock.retired[e.id]!;
    delete lock.retired[e.id];
    continue;
  }
  const root = catalogue.root(e.id);
  lock.next[root] = (lock.next[root] ?? 0) + 1;
  lock.ids[e.id] = lock.next[root]! - 1;
}
for (const id of Object.keys(lock.ids)) {
  if (!catalogue.has(id) || catalogue.get(id).abstract) {
    lock.retired[id] = lock.ids[id]!;
    delete lock.ids[id];
  }
}
const sorted = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
lock.ids = sorted(lock.ids);
lock.retired = sorted(lock.retired);
mkdirSync(dirname(lockPath), { recursive: true });
writeFileSync(lockPath, JSON.stringify(lock, null, 1) + '\n');

const out = join(ROOT, 'pack', 'out');
mkdirSync(out, { recursive: true });
writeFileSync(
  join(out, 'catalogue.json'),
  JSON.stringify({ version: 1, entries: live.map((e) => ({ index: lock.ids[e.id], ...e })) }),
);
writeFileSync(join(out, 'rules.json'), JSON.stringify(readRules()));

// Material library: 256 × 256 RGBA per layer; colour RGB + roughness A, and normal RGB.
const SIZE = 256;
const ids = libraryIds(catalogue);
const colour = Buffer.alloc(SIZE * SIZE * 4 * ids.length);
const normal = Buffer.alloc(SIZE * SIZE * 4 * ids.length);
const read = (id: string, file: string) => PNG.sync.read(readFileSync(join(ROOT, 'catalogue', id, file)));
ids.forEach((id, i) => {
  const maps = catalogue.get(id).maps as { base: string; normal: string; roughness: string };
  const [b, n, r] = [read(id, maps.base), read(id, maps.normal), read(id, maps.roughness)];
  for (const png of [b, n, r]) if (png.width !== SIZE || png.height !== SIZE) throw new Error(`${id}: maps must be ${SIZE} × ${SIZE}`);
  const o = SIZE * SIZE * 4 * i;
  for (let p = 0; p < SIZE * SIZE; p++) {
    const x = p % SIZE, y = Math.floor(p / SIZE);
    const src = ((SIZE - 1 - y) * SIZE + x) * 4; // PNG rows top to bottom, arrays bottom to top
    colour[o + p * 4] = b.data[src]!;
    colour[o + p * 4 + 1] = b.data[src + 1]!;
    colour[o + p * 4 + 2] = b.data[src + 2]!;
    colour[o + p * 4 + 3] = r.data[src]!;
    normal[o + p * 4] = n.data[src]!;
    normal[o + p * 4 + 1] = n.data[src + 1]!;
    normal[o + p * 4 + 2] = n.data[src + 2]!;
    normal[o + p * 4 + 3] = 255;
  }
});
writeFileSync(
  join(out, 'materials.json'),
  JSON.stringify({
    size: SIZE,
    layers: ids.map((id) => ({ id, index: lock.ids[id], repeatMetres: catalogue.get(id).repeatMetres ?? null, roughnessMean: catalogue.get(id).roughnessMean ?? null })),
    base: deflateSync(colour, { level: 9 }).toString('base64'),
    normal: deflateSync(normal, { level: 9 }).toString('base64'),
  }),
);
console.log(`Packed ${live.length} entries and ${ids.length} material layers into pack/out/.`);
