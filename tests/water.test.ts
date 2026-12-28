/**
 * Water domain checks: the rule tables pick the expected types for sample inputs, water
 * surfaces fit mapped geometry and animate, and line structures follow their mapped line.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type * as THREE from 'three';
import { measure } from '../core/registry.ts';
import { decide, type RuleTable } from '../core/rules.ts';
import { nodeBuilder, readRules } from '../scripts/node-catalogue.ts';

const tables = new Map<string, RuleTable>(readRules().map((t) => [t.domain, t]));
const pick = (domain: string, input: Record<string, unknown>) => decide(tables.get(domain)!, input)!.rule.then;
const builder = await nodeBuilder();

test('water rules: bodies by tags, size, height and gradient', () => {
  const surface = (input: Record<string, unknown>) => (pick('water-body', input) as Record<string, string>).surface;
  assert.equal(surface({ osm: { natural: 'water', water: 'lake' }, areaM2: 3_000_000, elevationM: 406 }), 'surfaces/water/lake');
  assert.equal(surface({ osm: { natural: 'water' }, areaM2: 80_000, elevationM: 600 }), 'surfaces/water/small-lake');
  assert.equal(surface({ osm: { natural: 'water' }, areaM2: 80_000, elevationM: 1800 }), 'surfaces/water/mountain-lake');
  assert.equal(surface({ osm: { natural: 'water' }, areaM2: 900 }), 'surfaces/water/pond');
  assert.equal(surface({ osm: { water: 'pond' }, areaM2: 9000 }), 'surfaces/water/pond');
  assert.equal(surface({ osm: { water: 'reservoir' }, areaM2: 2_000_000, elevationM: 1900 }), 'surfaces/water/reservoir');
  assert.equal(surface({ osm: { waterway: 'river' }, widthM: 40 }), 'surfaces/water/river');
  assert.equal(surface({ osm: { waterway: 'stream' }, gradePct: 3 }), 'surfaces/water/stream');
  assert.equal(surface({ osm: { waterway: 'stream' }, gradePct: 14 }), 'surfaces/water/mountain-torrent');
  assert.equal(surface({ osm: { waterway: 'drain' } }), 'surfaces/water/ditch');
  assert.equal(surface({ tlm: { objektart: 'Fliessgewaesser' }, widthM: 20 }), 'surfaces/water/river');
  assert.equal(surface({}), 'surfaces/water/small-lake');
  assert.deepEqual(pick('water-body', { osm: { waterway: 'river' }, braided: true }), {
    surface: 'surfaces/water/braided-river',
    ensemble: 'ensembles/water/braided-river',
  });
  assert.equal((pick('water-body', { osm: { natural: 'waterfall' } }) as Record<string, string>).ensemble, 'ensembles/water/waterfall');
});

test('water rules: shores and structures', () => {
  assert.equal(pick('water-shore', { shore: 'reedbed' }), 'ensembles/water/shore-reed');
  assert.equal(pick('water-shore', { osm: { natural: 'beach' } }), 'ensembles/water/shore-beach');
  assert.equal(pick('water-shore', { shore: 'gravel', osm: { water: 'reservoir' } }), 'ensembles/water/reservoir-banks');
  assert.equal(pick('water-shore', {}), 'ensembles/water/shore-grass');
  assert.equal(pick('water-structure', { osm: { waterway: 'check_dam' } }), 'assets/water/check-dam');
  assert.equal(pick('water-structure', { osm: { leisure: 'marina' } }), 'ensembles/water/harbour');
  assert.equal(pick('water-structure', { osm: { route: 'ferry', motor_vehicle: 'yes' } }), 'assets/water/ferry');
  assert.equal(pick('water-structure', { osm: { man_made: 'pier' } }), 'assets/water/jetty');
});

function waterMesh(object: THREE.Object3D): THREE.Mesh {
  let found: THREE.Mesh | undefined;
  object.traverse((o) => {
    if (!found && (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.getAttribute('waterBank')) found = o as THREE.Mesh;
  });
  assert.ok(found, 'no water mesh');
  return found;
}

test('water surface fits a mapped lake outline and animates', () => {
  const ring: Array<[number, number]> = [[0, 0], [300, 0], [300, 200], [150, 120], [0, 200]];
  const built = builder.build('surfaces/water/lake', { anchor: { type: 'area', ring } });
  const s = measure(built.object);
  assert.ok(Math.abs(s.bounds.min[0]) < 0.01 && Math.abs(s.bounds.max[0] - 300) < 0.01, 'x extent follows the outline');
  assert.ok(Math.abs(s.bounds.max[2] - 200) < 0.01, 'z extent follows the outline');
  const mesh = waterMesh(built.object);
  const bank = mesh.geometry.getAttribute('waterBank');
  let deepest = 0;
  for (let i = 0; i < bank.count; i++) deepest = Math.max(deepest, bank.getX(i));
  assert.ok(deepest > 20, 'vertices inside the lake know their distance to the shore');
  assert.equal(typeof built.update, 'function');
  built.update!(2.5);
  built.dispose?.();
});

test('flowing water uses the mapped width and follows the line', () => {
  const built = builder.build('surfaces/water/river', { anchor: { type: 'line', points: [[0, 0], [100, 0]] }, inputs: { widthM: 20 } });
  const s = measure(built.object);
  assert.ok(Math.abs(s.bounds.max[2] - s.bounds.min[2] - 20) < 0.01, 'width from the data');
  assert.ok(Math.abs(s.bounds.max[0] - 100) < 0.01);
  const flow = waterMesh(built.object).geometry.getAttribute('waterFlow');
  let maxAlong = 0;
  for (let i = 0; i < flow.count; i++) maxAlong = Math.max(maxAlong, flow.getY(i));
  assert.ok(Math.abs(maxAlong - 100) < 0.01, 'flow coordinate runs along the line');
  built.dispose?.();
});

test('a river area is a fine water surface with islands cut out', () => {
  // 200 m of river, 30 m wide, with a 40 × 10 m island in the middle.
  const ring: Array<[number, number]> = [[0, -15], [200, -15], [200, 15], [0, 15]];
  const island: Array<[number, number]> = [[80, -5], [80, 5], [120, 5], [120, -5]];
  for (const lod of [0, 1, 2, 3] as const) {
    const built = builder.build('surfaces/water/river', { lod, anchor: { type: 'area', ring, holes: [island] } });
    const g = waterMesh(built.object).geometry;
    const pos = g.getAttribute('position');
    const index = g.getIndex()!;
    let area = 0, inIsland = 0, longest = 0;
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)].map((k) => [pos.getX(k), pos.getZ(k)] as [number, number]);
      const t = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
      area += t;
      const cx = (a[0] + b[0] + c[0]) / 3, cz = (a[1] + b[1] + c[1]) / 3;
      if (cx > 80.01 && cx < 119.99 && cz > -4.99 && cz < 4.99) inIsland += t;
      if (lod < 3) for (const [p, q] of [[a, b], [b, c], [c, a]] as const) longest = Math.max(longest, Math.hypot(p[0] - q[0], p[1] - q[1]));
    }
    assert.ok(Math.abs(area - (200 * 30 - 40 * 10)) < 1, `LOD ${lod}: water area without the island (${area.toFixed(1)} m²)`);
    assert.ok(inIsland < 0.01, `LOD ${lod}: no water on the island`);
    // Near levels keep vertices close together so the surface can follow the river's slope.
    if (lod < 3) assert.ok(longest < [2, 4, 10][lod]! * 1.5, `LOD ${lod}: longest edge ${longest.toFixed(1)} m`);
    const bank = g.getAttribute('waterBank');
    for (let i = 0; i < bank.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      if (Math.abs(x - 100) < 0.01 && Math.abs(z - 10) < 0.01) assert.ok(Math.abs(bank.getX(i) - 5) < 0.01, 'island shores are banks');
    }
    built.dispose?.();
  }
});

test('water structures follow their mapped line', () => {
  const dam = measure(builder.build('assets/water/dam', { anchor: { type: 'line', points: [[0, 0], [60, -8], [120, 0]] } }).object);
  assert.ok(dam.bounds.max[0] > 119 && dam.bounds.min[0] < 1, 'dam spans the mapped crest');
  const pier = measure(builder.build('assets/water/jetty', { anchor: { type: 'line', points: [[0, 0], [30, 0]] } }).object);
  assert.ok(pier.bounds.max[0] > 29.5 && pier.bounds.max[2] < 2, 'jetty runs along its line');
  const slip = measure(builder.build('assets/water/boat-slip', { anchor: { type: 'line', points: [[0, 0], [14, 0]] } }).object);
  assert.ok(slip.bounds.max[0] > 13.5 && slip.bounds.min[1] < -1, 'slip runs down into the water');
});
