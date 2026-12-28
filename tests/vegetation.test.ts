/**
 * Vegetation and nature: shared IDs exist, plants keep their triangle and draw-call budgets,
 * data inputs (measured height and crown colour) are used, and the vegetation rules pick the
 * expected types for sample inputs.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { LODS } from '../core/generator.ts';
import { disposeGeometries } from '../core/geometry.ts';
import { measure } from '../core/registry.ts';
import { decide } from '../core/rules.ts';
import { nodeBuilder, readRules } from '../scripts/node-catalogue.ts';

const builder = await nodeBuilder();
const table = readRules().find((t) => t.domain === 'vegetation')!;

const SHARED = [
  ...['norway-spruce', 'silver-fir', 'european-larch', 'swiss-stone-pine', 'scots-pine', 'beech', 'oak', 'sycamore-maple', 'lime', 'birch', 'poplar', 'willow', 'alder', 'sweet-chestnut', 'walnut', 'apple', 'pear', 'cherry', 'plane', 'generic-conifer', 'generic-broadleaf'].map((n) => `assets/vegetation/tree/${n}`),
  ...['hazel', 'elder', 'generic-bush', 'alpine-rose', 'juniper'].map((n) => `assets/vegetation/shrub/${n}`),
  ...['mixed-field', 'thuja', 'beech'].map((n) => `assets/vegetation/hedge/${n}`),
  ...['grass-tufts', 'tall-verge-grass', 'meadow-flowers', 'alpine-flowers', 'ferns', 'reeds', 'geranium-box'].map((n) => `assets/vegetation/ground-plant/${n}`),
  ...['boulder', 'stones', 'log', 'stump'].map((n) => `assets/nature/${n}`),
  'ensembles/forest/edge',
  'ensembles/forest/interior',
  'ensembles/vegetation/verge',
];

test('vegetation: every shared ID exists and is not abstract', () => {
  for (const id of SHARED) {
    assert.ok(builder.catalogue.has(id), `missing ${id}`);
    assert.ok(!builder.catalogue.get(id).abstract, `${id} is abstract`);
  }
});

test('vegetation: every ported entry names its GPT origin', () => {
  for (const e of builder.catalogue.list('assets/vegetation').concat(builder.catalogue.list('assets/nature'))) {
    assert.ok(e.origin?.source, `${e.id} has no origin`);
    assert.ok(e.priority, `${e.id} has no priority`);
  }
});

function stats(id: string, lod: 0 | 1 | 2 | 3, inputs: Record<string, unknown> = {}) {
  const built = builder.build(id, { seed: 77, lod, inputs });
  const s = measure(built.object);
  disposeGeometries(built.object);
  return s;
}

for (const entry of builder.catalogue.list('assets/vegetation/tree')) {
  test(`vegetation: ${entry.id} keeps the tree budgets`, () => {
    const counts = LODS.map((lod) => stats(entry.id, lod));
    const minLod = Number(entry.minLod ?? 0);
    if (minLod === 0) {
      assert.ok(counts[0]!.triangles <= 2200, `LOD 0: ${counts[0]!.triangles} triangles`);
      assert.ok(counts[1]!.triangles <= 500, `LOD 1: ${counts[1]!.triangles} triangles`);
    }
    assert.ok(counts[2]!.triangles <= 50, `LOD 2: ${counts[2]!.triangles} triangles`);
    assert.ok(counts[3]!.triangles <= 12, `LOD 3: ${counts[3]!.triangles} triangles`);
    const calls = entry.accent ? 4 : 3;
    for (const [lod, s] of counts.entries()) assert.ok(s.meshes <= calls, `LOD ${lod}: ${s.meshes} draw calls`);
  });
}

for (const entry of builder.catalogue.list('assets/vegetation/shrub').concat(builder.catalogue.list('assets/nature'))) {
  test(`vegetation: ${entry.id} stays small and cheap far away`, () => {
    const near = stats(entry.id, 0);
    const far = stats(entry.id, 2);
    assert.ok(near.triangles <= 2200, `LOD 0: ${near.triangles} triangles`);
    assert.ok(far.triangles <= 50, `LOD 2: ${far.triangles} triangles`);
    assert.ok(near.meshes <= 4, `${near.meshes} draw calls`);
  });
}

test('vegetation: a measured height replaces the type height', () => {
  const tall = stats('assets/vegetation/tree/norway-spruce', 1, { heightM: 35 });
  assert.ok(Math.abs(tall.bounds.max[1] - 35) < 1.5, `top at ${tall.bounds.max[1]}`);
  const short = stats('assets/vegetation/tree/norway-spruce', 1, { heightM: 12 });
  assert.ok(Math.abs(short.bounds.max[1] - 12) < 1, `top at ${short.bounds.max[1]}`);
});

test('vegetation: a measured crown colour tints the foliage', () => {
  const colours = (inputs: Record<string, unknown>) => {
    const built = builder.build('assets/vegetation/tree/beech', { seed: 5, lod: 2, inputs });
    const out: string[] = [];
    built.object.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.color) out.push(m.color.getHexString());
    });
    disposeGeometries(built.object);
    return out.sort().join(',');
  };
  assert.notEqual(colours({}), colours({ crownColour: '#c08040' }));
});

test('vegetation: hedges follow a mapped line', () => {
  const points: Array<[number, number]> = [[0, 0], [30, 0], [30, 20]];
  const built = builder.build('assets/vegetation/hedge/thuja', { seed: 3, lod: 1, anchor: { type: 'line', points } });
  const s = measure(built.object);
  disposeGeometries(built.object);
  assert.ok(s.bounds.max[0] > 29 && s.bounds.max[2] > 19, 'hedge does not reach the line end');
});

test('vegetation rules: pick the expected types', () => {
  const pick = (input: Record<string, unknown>) => decide(table, input)!.rule.then;
  const tree = (n: string) => `assets/vegetation/tree/${n}`;
  assert.equal(pick({ leaf: 'conifer', region: 'engadin', elevationM: 1950, heightM: 11 }), tree('swiss-stone-pine'));
  assert.equal(pick({ leaf: 'conifer', region: 'engadin', elevationM: 1750, heightM: 22 }), tree('european-larch'));
  assert.equal(pick({ leaf: 'conifer', region: 'bernese-oberland', elevationM: 1200, inForest: true, forestMixPct: 10 }), tree('norway-spruce'));
  assert.equal(pick({ leaf: 'conifer', region: 'plateau-east', elevationM: 800, inForest: true, forestMixPct: 50 }), tree('silver-fir'));
  assert.equal(pick({ leaf: 'conifer', region: 'valais', elevationM: 650 }), tree('scots-pine'));
  assert.equal(pick({ leaf: 'broadleaf', region: 'ticino', elevationM: 450, inForest: true }), tree('sweet-chestnut'));
  assert.equal(pick({ leaf: 'broadleaf', region: 'plateau-west', elevationM: 600, inForest: true }), tree('beech'));
  assert.equal(pick({ leaf: 'broadleaf', region: 'central', elevationM: 520, urban: 'village', inForest: false }), tree('lime'));
  assert.equal(pick({ leaf: 'broadleaf', landcover: 'orchard', region: 'basel' }), tree('cherry'));
  assert.equal(pick({ leaf: 'broadleaf', region: 'engadin', elevationM: 1700, inForest: false }), tree('birch'));
  assert.equal(pick({ osm: { species: 'Fagus sylvatica' }, leaf: 'conifer' }), tree('beech'));
  assert.equal(pick({ osm: { genus: 'Pinus' }, elevationM: 2000 }), tree('mountain-pine-upright'));
  assert.equal(pick({ leaf: 'conifer' }), tree('generic-conifer'));
  assert.equal(pick({}), tree('generic-broadleaf'));
  assert.equal(pick({ osm: { barrier: 'hedge' }, urban: 'rural' }), 'assets/vegetation/hedge/mixed-field');
  assert.equal(pick({ osm: { barrier: 'hedge' }, urban: 'suburb', region: 'zurich-city' }), 'assets/vegetation/hedge/thuja');
  assert.equal(pick({ osm: { natural: 'tree_row' }, urban: 'rural' }), 'ensembles/vegetation/poplar-row');
  assert.deepEqual(pick({ areaM2: 50000, landcover: 'forest', forestMixPct: 80, elevationM: 600 }), {
    area: 'ensembles/forest/interior-broadleaf',
    edge: 'ensembles/forest/edge',
    far: 'ensembles/forest/distant-canopy',
  });
  assert.equal((pick({ areaM2: 50000, landcover: 'forest', region: 'engadin', elevationM: 1900 }) as Record<string, string>).area, 'ensembles/forest/interior-larch-arolla');
  assert.equal((pick({ areaM2: 8000, landcover: 'forest', heightM: 1 }) as Record<string, string>).area, 'ensembles/forest/clear-cut');
});
