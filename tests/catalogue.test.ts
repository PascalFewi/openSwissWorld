/**
 * Checks every entry of the catalogue, whatever its domain:
 * - the catalogue validates (schemas, references, rules, generators);
 * - each entry builds at every level of detail without invalid positions;
 * - the same seed gives the same geometry (deterministic);
 * - triangle counts do not grow with the level of detail.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LODS } from '../core/generator.ts';
import { measure } from '../core/registry.ts';
import { disposeGeometries } from '../core/geometry.ts';
import { nodeBuilder } from '../scripts/node-catalogue.ts';
import { validate } from '../scripts/validate.ts';

test('catalogue validates', async () => {
  const { errors } = await validate();
  assert.deepEqual(errors, []);
});

const builder = await nodeBuilder();
const SKIP_KINDS = new Set(['palette']);

for (const entry of builder.catalogue.list()) {
  if (SKIP_KINDS.has(entry.kind) || !builder.registry.for(entry.kind)) continue;
  test(`builds ${entry.id}`, () => {
    let previous = Infinity;
    for (const lod of LODS) {
      const a = builder.build(entry.id, { seed: 1234, lod });
      const sa = measure(a.object);
      assert.ok(!sa.invalid, `invalid positions at LOD ${lod}`);
      assert.ok(sa.triangles <= previous, `LOD ${lod} has ${sa.triangles} triangles, more than the level before (${previous})`);
      previous = sa.triangles;
      if (lod === 0) {
        const b = builder.build(entry.id, { seed: 1234, lod });
        assert.equal(measure(b.object).hash, sa.hash, 'same seed, different geometry');
        disposeGeometries(b.object);
      }
      a.dispose?.();
      disposeGeometries(a.object);
    }
  });
}
