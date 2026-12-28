/**
 * Transit domain checks: the rule tables pick the expected types for sample inputs, every rule
 * that names a gauge-specific type tests a gauge range that contains that type's gauge, the
 * shared transit IDs exist, trains stay within their triangle budget, vehicles move along a
 * mapped path and level crossings work their barriers.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { LODS } from '../core/generator.ts';
import type { Anchor } from '../core/generator.ts';
import { disposeGeometries } from '../core/geometry.ts';
import { measure } from '../core/registry.ts';
import { decide, type RuleTable } from '../core/rules.ts';
import { nodeBuilder, readRules } from '../scripts/node-catalogue.ts';

const tables = new Map<string, RuleTable>(readRules().map((t) => [t.domain, t]));
const pick = (domain: string, input: Record<string, unknown>) => decide(tables.get(domain)!, input)!.rule.then;
const builder = await nodeBuilder();
const { catalogue } = builder;

test('transit rules: track profiles by railway, gauge, rack and electrification', () => {
  const p = (input: Record<string, unknown>) => pick('transit', input);
  assert.equal(p({ osm: { railway: 'rail', usage: 'main' }, gaugeMm: 1435 }), 'profiles/rail/standard-gauge-electrified');
  assert.equal(p({ osm: { railway: 'rail', electrified: 'no' }, gaugeMm: 1435 }), 'profiles/rail/standard-gauge');
  assert.equal(p({ osm: { railway: 'rail', electrified: 'contact_line', service: 'siding' }, gaugeMm: 1435 }), 'profiles/rail/standard-gauge-siding');
  assert.equal(p({ osm: { railway: 'narrow_gauge', electrified: 'contact_line' }, gaugeMm: 1000 }), 'profiles/rail/narrow-gauge-electrified');
  assert.equal(p({ osm: { railway: 'narrow_gauge', electrified: 'no' }, gaugeMm: 1000 }), 'profiles/rail/narrow-gauge');
  assert.equal(p({ osm: { railway: 'narrow_gauge', rack: 'abt', electrified: 'contact_line' }, gaugeMm: 1000 }), 'profiles/rail/rack-railway-electrified');
  assert.equal(p({ osm: { railway: 'narrow_gauge', rack: 'locher' }, gaugeMm: 800 }), 'profiles/rail/rack-railway-locher');
  assert.equal(p({ osm: { railway: 'narrow_gauge', rack: 'abt' }, gaugeMm: 800 }), 'profiles/rail/rack-railway-800');
  assert.equal(p({ osm: { railway: 'rail', rack: 'riggenbach' }, gaugeMm: 1435 }), 'profiles/rail/rack-railway-standard-gauge');
  assert.equal(p({ osm: { railway: 'tram' }, gaugeMm: 1000 }), 'profiles/rail/street-tram');
  assert.equal(p({ osm: { railway: 'tram', surface: 'grass' }, gaugeMm: 1000 }), 'profiles/rail/tram-grass');
  assert.equal(p({ osm: { railway: 'funicular' }, gaugeMm: 1000 }), 'profiles/rail/funicular');
  assert.equal(p({}), 'profiles/rail/standard-gauge');
});

test('transit rules: vehicles by operator, route, gauge and region', () => {
  const v = (input: Record<string, unknown>) => pick('transit-fleet', input);
  assert.equal(v({ operator: 'SBB', route: 'S', gaugeMm: 1435 }), 'assets/transit/rail-vehicle/sbb-regional-emu');
  assert.equal(v({ operator: 'SBB', route: 'IC', gaugeMm: 1435, region: 'plateau-east' }), 'assets/transit/rail-vehicle/sbb-double-deck-intercity');
  assert.equal(v({ operator: 'SBB', route: 'EC', gaugeMm: 1435, region: 'ticino' }), 'assets/transit/rail-vehicle/sbb-high-speed-gotthard');
  assert.equal(v({ operator: 'SBB Cargo', route: 'freight', gaugeMm: 1435 }), 'assets/transit/rail-vehicle/sbb-freight-train');
  assert.equal(v({ operator: 'RhB', route: 'R', gaugeMm: 1000 }), 'assets/transit/rhb-allegra');
  assert.equal(v({ operator: 'RhB', route: 'BEX', gaugeMm: 1000 }), 'assets/transit/rail-vehicle/rhb-panorama-train');
  assert.equal(v({ operator: 'RIGI', gaugeMm: 1435, canton: 'SZ' }), 'assets/transit/rail-vehicle/rigi-arth-rack-train');
  assert.equal(v({ operator: 'RIGI', gaugeMm: 1435, canton: 'LU' }), 'assets/transit/rail-vehicle/rigi-vitznau-rack-train');
  assert.equal(v({ operator: 'PB', gaugeMm: 800 }), 'assets/transit/rail-vehicle/pilatus-rack-car');
  assert.equal(v({ operator: 'VBZ', osm: { railway: 'tram' }, gaugeMm: 1000 }), 'assets/transit/tram/vbz-tram');
  assert.equal(v({ operator: 'BLT', osm: { railway: 'tram' }, gaugeMm: 1000 }), 'assets/transit/tram/blt-tango-tram');
  assert.equal(v({ operator: 'BLT', osm: { railway: 'narrow_gauge' }, gaugeMm: 1000 }), 'assets/transit/rail-vehicle/blt-waldenburg-railcar');
  assert.equal(v({ operator: 'XYZ', osm: { railway: 'tram' }, gaugeMm: 1000 }), 'assets/transit/tram/generic-modern-tram');
  assert.equal(v({ osm: { railway: 'funicular' }, gaugeMm: 1200 }), 'assets/transit/rail-vehicle/generic-funicular');
  assert.equal(v({ operator: 'XYZ', osm: { rack: 'abt' }, gaugeMm: 1000 }), 'assets/transit/rail-vehicle/generic-rack-train');
  assert.equal(v({ operator: 'XYZ', gaugeMm: 1000 }), 'assets/transit/rail-vehicle/generic-narrow-gauge-railcar');
  assert.equal(v({ operator: 'XYZ', route: 'IC', gaugeMm: 1435 }), 'assets/transit/rail-vehicle/generic-intercity-train');
  // A standard-gauge operator never lands on metre-gauge track, and vice versa.
  assert.equal(v({ operator: 'SBB', route: 'R', gaugeMm: 1000 }), 'assets/transit/rail-vehicle/generic-narrow-gauge-railcar');
  assert.equal(v({ operator: 'MGB', gaugeMm: 1435 }), 'assets/transit/rail-vehicle/generic-regional-train');
  assert.equal(v({}), 'assets/transit/rail-vehicle/generic-regional-train');
});

test('transit rules: structures, lifts and stations', () => {
  assert.equal(pick('transit-structures', { osm: { tunnel: 'avalanche_protector' } }), 'assets/transit/structure/protective-gallery');
  assert.equal(pick('transit-structures', { osm: { tunnel: 'yes' }, turnDeg: 340 }), 'assets/transit/structure/spiral-tunnel');
  assert.equal(pick('transit-structures', { osm: { tunnel: 'yes' }, turnDeg: 20 }), 'assets/transit/structure/rail-tunnel-portal');
  assert.equal(pick('transit-structures', { osm: { bridge: 'viaduct', 'bridge:structure': 'arch', 'bridge:material': 'stone' } }), 'assets/transit/structure/stone-arch-viaduct');
  assert.equal(pick('transit-structures', { osm: { bridge: 'yes', 'bridge:structure': 'truss' } }), 'assets/transit/structure/steel-truss-bridge');
  assert.equal(pick('transit-structures', { osm: { bridge: 'yes' } }), 'assets/transit/structure/girder-bridge');
  assert.equal(pick('transit-lifts', { osm: { aerialway: 'cable_car' } }), 'assets/transit/lift/aerial-tramway');
  assert.equal(pick('transit-lifts', { osm: { aerialway: 'chair_lift' } }), 'assets/transit/lift/chairlift');
  assert.equal(pick('transit-lifts', { osm: { aerialway: 'platter' } }), 'assets/transit/lift/t-bar-lift');
  assert.equal(pick('transit-lifts', {}), 'assets/transit/lift/gondola');
  assert.equal(pick('transit-stations', { osm: { railway: 'level_crossing' } }), 'assets/transit/level-crossing');
  assert.equal(pick('transit-stations', { osm: { railway: 'level_crossing', 'crossing:barrier': 'no' } }), 'assets/transit/station/level-crossing-unguarded');
  assert.equal(pick('transit-stations', { osm: { railway: 'signal', 'railway:signal:minor': 'DE-ESO:sh' } }), 'assets/transit/station/dwarf-signal');
  assert.equal(pick('transit-stations', { osm: { public_transport: 'platform', tram: 'yes' } }), 'ensembles/rail/tram-stop');
  assert.equal(pick('transit-stations', { osm: { railway: 'platform' }, gaugeMm: 1000 }), 'ensembles/rail/rural-halt');
  assert.equal(pick('transit-stations', { osm: { railway: 'platform' }, gaugeMm: 1435 }), 'ensembles/rail/station-platform');
});

test('transit rules: every gauge rule fits the gauge of the type it picks', () => {
  for (const domain of ['transit', 'transit-fleet']) {
    for (const rule of tables.get(domain)!.rules) {
      const id = rule.then as string;
      const gauge = Number(catalogue.get(id).gaugeMm ?? 1435);
      const cond = rule.when?.gaugeMm as { min?: number; max?: number } | undefined;
      if (!cond) {
        assert.ok(!rule.when || domain === 'transit', `${domain}: rule for ${id} needs a gaugeMm range`);
        continue;
      }
      assert.ok(gauge >= (cond.min ?? 0) && gauge <= (cond.max ?? Infinity), `${domain}: ${id} has gauge ${gauge}, outside the rule's range`);
    }
  }
});

test('transit shared IDs exist', () => {
  for (const id of [
    'profiles/rail/standard-gauge',
    'profiles/rail/narrow-gauge',
    'profiles/rail/street-tram',
    'assets/transit/platform-shelter',
    'assets/transit/level-crossing',
    'assets/transit/rhb-allegra',
  ]) {
    assert.ok(catalogue.has(id), `${id} is missing`);
  }
});

test('transit trains stay within their triangle budget', () => {
  for (const entry of catalogue.list('assets/transit').filter((e) => e.kind === 'rail-vehicle')) {
    const near = builder.build(entry.id, { seed: 7, lod: 0 });
    const far = builder.build(entry.id, { seed: 7, lod: LODS[LODS.length - 1] });
    const a = measure(near.object).triangles;
    const b = measure(far.object).triangles;
    assert.ok(a <= 40_000, `${entry.id}: ${a} triangles at LOD 0`);
    assert.ok(b <= 1_000, `${entry.id}: ${b} triangles at the farthest LOD`);
    disposeGeometries(near.object);
    disposeGeometries(far.object);
  }
});

function centre(object: THREE.Object3D): THREE.Vector3 {
  object.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3());
}

test('transit vehicles move along a mapped path', () => {
  const anchor: Anchor = { type: 'line', points: [[0, 0], [400, 0], [600, 150]] };
  const built = builder.build('assets/transit/rail-vehicle/sbb-regional-emu', { seed: 1, lod: 2, anchor, inputs: { startM: 120, speedMs: 20 } });
  assert.ok(built.update, 'a vehicle on a path returns update()');
  const before = centre(built.object);
  built.update!(5);
  const after = centre(built.object);
  assert.ok(Math.abs(after.x - before.x - 100) < 1, `train moved ${after.x - before.x} m instead of 100 m`);
  disposeGeometries(built.object);
});

test('transit level crossing lowers its barriers', () => {
  const built = builder.build('assets/transit/level-crossing', { seed: 1, lod: 1 });
  const set = built.object.userData.setBarriers as ((closed: number) => void) | undefined;
  assert.ok(set, 'the level crossing exposes setBarriers');
  const box = () => new THREE.Box3().setFromObject(built.object).max.y;
  set!(0);
  const open = box();
  set!(1);
  const closed = box();
  assert.ok(closed < open, 'closed barriers are lower than open ones');
  disposeGeometries(built.object);
});

test('lift stations: the building at a ropeway end is its station; drag-lift huts stay plain', () => {
  const building = (inputs: Record<string, unknown>) => pick('buildings', { use: 'house', footprintM2: 200, elevationM: 1300, ...inputs });
  assert.equal(building({ lift: 'chair_lift', liftEnd: 'bottom' }), 'assets/buildings/industry/cable-car-valley-station');
  assert.equal(building({ lift: 'cable_car', liftEnd: 'top', elevationM: 1100 }), 'assets/buildings/industry/cable-car-mountain-station');
  assert.equal(building({ lift: 'gondola', liftEnd: 'bottom', elevationM: 1900 }), 'assets/buildings/industry/cable-car-valley-station');
  assert.ok(!String(building({ lift: 't-bar', liftEnd: 'bottom' })).includes('cable-car'), 'a T-bar hut is no cable-car station');
});

test('a mapped lift stands on its terrain, clears it, and draws terminals only at open ends', () => {
  const L = 300;
  // A hump 40 m high in the middle of a level line, 5 m profile steps.
  const groundM = Array.from({ length: L / 5 + 1 }, (_, i) => Math.round(40 * Math.sin((Math.PI * i * 5) / L) * 10) / 10);
  const anchor: Anchor = { type: 'line', points: [[0, 0], [L, 0]] };
  const build = (ends: string[]) => builder.build('assets/transit/lift/gondola', { seed: 3, lod: 2, anchor, inputs: { riseM: 0, groundM, ends } });
  const open = build(['open', 'open']);
  const station = build(['building', 'cut']);
  const top = new THREE.Box3().setFromObject(open.object).max.y;
  assert.ok(top >= 40 + 6, `the rope clears the hump (top ${top.toFixed(1)} m)`);
  const t = (b: typeof open) => measure(b.object).triangles;
  assert.ok(t(station) < t(open), 'no terminal where a station building or the area edge is');
  disposeGeometries(open.object);
  disposeGeometries(station.object);
});

test('lift station points: a forecourt only at cable car, gondola and chairlift stations', () => {
  const poi = (lift?: string) => pick('pois', { osm: { aerialway: 'station' }, ...(lift ? { lift } : {}) });
  for (const lift of ['cable_car', 'gondola', 'chair_lift']) assert.equal(poi(lift), 'ensembles/pois/cable-car-forecourt');
  for (const lift of ['t-bar', 'platter', 'rope_tow', 'goods', undefined]) assert.equal(poi(lift), 'assets/props/none');
});

test('a mapped magic carpet lies on its ground', () => {
  const L = 30;
  const groundM = Array.from({ length: L + 1 }, (_, i) => Math.round(i * 0.15 * 10) / 10 + (i > 15 ? 1 : 0));
  const anchor: Anchor = { type: 'line', points: [[0, 0], [L, 0]] };
  assert.equal(pick('transit-lifts', { osm: { aerialway: 'magic_carpet' } }), 'assets/transit/lift/magic-carpet');
  for (const lod of LODS) {
    const built = builder.build('assets/transit/lift/magic-carpet', { seed: 1, lod, anchor, inputs: { riseM: groundM[L], groundM, ends: ['open', 'open'] } });
    const box = new THREE.Box3().setFromObject(built.object);
    assert.ok(box.min.y > -0.3 && box.min.y < 0.2, `LOD ${lod}: bottom at ${box.min.y.toFixed(2)} m`);
    assert.ok(box.max.y < groundM[L]! + 3, `LOD ${lod}: no higher than its gallery (${box.max.y.toFixed(2)} m)`);
    disposeGeometries(built.object);
  }
});

test('lift stations: the rope portal faces the line, not the street', () => {
  const footprint: Array<[number, number]> = [[-10, -8], [10, -8], [10, 8], [-10, 8]];
  // The hall's roof rises towards the portal: its highest point is on the rope side.
  const top = (lineBearingDeg: number, frontBearingDeg: number) => {
    const anchor: Anchor = { type: 'building', footprint, eaveM: 8.5, ridgeM: 12, roof: 'gable', ridgeAngle: 0, frontBearingDeg, lineBearingDeg };
    const built = builder.build('assets/buildings/industry/cable-car-valley-station', { seed: 1, lod: 1, anchor });
    built.object.updateMatrixWorld(true);
    const best = new THREE.Vector3(0, -Infinity, 0), v = new THREE.Vector3();
    built.object.traverse((o) => {
      const pos = (o as THREE.Mesh).geometry?.getAttribute('position');
      if (!pos) return;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (v.y > best.y) best.copy(v);
      }
    });
    disposeGeometries(built.object);
    return best;
  };
  assert.ok(top(90, 0).x > 2, 'rope east: portal east');
  assert.ok(top(270, 0).x < -2, 'rope west: portal west');
  assert.ok(top(0, 90).z < -2, 'rope north: portal north (z points south)');
  assert.ok(top(180, 90).z > 2, 'rope south: portal south');
});
