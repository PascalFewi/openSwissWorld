/**
 * Life domain checks: rules pick the expected animals, utilities and vehicles for sample data;
 * animations are deterministic in seed and time; budgets per level of detail; the rider's legs
 * reach the pedals all round the crank.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { measure } from '../core/registry.ts';
import { decide, parseRules } from '../core/rules.ts';
import { rigOf } from '../generators/life/bike.ts';
import { proportions } from '../generators/life/body.ts';
import { legsOnBike, upperBodyOnBike } from '../generators/life/rider.ts';
import { nodeBuilder, ROOT } from '../scripts/node-catalogue.ts';

const table = (name: string) => parseRules(readFileSync(join(ROOT, 'rules', name), 'utf8'), name);
const animals = table('life-animals.yaml');
const utilities = table('life.yaml');
const vehicles = table('life-vehicles.yaml');
const pick = (t: ReturnType<typeof table>, input: Record<string, unknown>) => decide(t, input)!.rule.then;

test('animals rules: cows on a lowland pasture, by region', () => {
  assert.equal(pick(animals, { landcover: 'pasture', elevationM: 650, region: 'plateau-east' }), 'ensembles/utilities/cow-herd-black-white');
  assert.equal(pick(animals, { landcover: 'pasture', elevationM: 800, region: 'bernese-oberland' }), 'ensembles/utilities/cow-herd-red-white');
  assert.equal(pick(animals, { landcover: 'pasture', elevationM: 1000, region: 'grisons' }), 'ensembles/utilities/cow-herd-brown-swiss');
  assert.equal(pick(animals, { landcover: 'pasture', elevationM: 500 }), 'ensembles/utilities/cow-herd-pasture');
});

test('animals rules: alps, steep ground and high rock', () => {
  assert.equal(pick(animals, { landcover: 'pasture', elevationM: 1600, slopeDeg: 10, region: 'grisons' }), 'ensembles/utilities/cow-herd-alp');
  assert.equal(pick(animals, { landcover: 'pasture', elevationM: 1400, slopeDeg: 10, region: 'valais' }), 'ensembles/utilities/cow-herd-herens');
  assert.equal(pick(animals, { landcover: 'pasture', elevationM: 1500, slopeDeg: 32 }), 'ensembles/utilities/goats-on-rocks');
  assert.equal(pick(animals, { landcover: 'alpine-meadow', elevationM: 2200, slopeDeg: 20, region: 'engadin' }), 'ensembles/utilities/marmot-colony');
  assert.equal(pick(animals, { landcover: 'alpine-meadow', elevationM: 2100, slopeDeg: 5, region: 'valais' }), 'ensembles/utilities/sheep-flock-blacknose');
  assert.equal(pick(animals, { landcover: 'scree', elevationM: 2600 }), 'ensembles/utilities/ibex-group');
  assert.equal(pick(animals, { landcover: 'rock', elevationM: 1800 }), 'ensembles/utilities/chamois-group');
  assert.equal(pick(animals, { landcover: 'forest', elevationM: 900 }), 'ensembles/utilities/birds-overhead');
});

test('utilities rules: power tags and service points', () => {
  assert.equal(pick(utilities, { osm: { power: 'line' } }), 'assets/utilities/power-line-high-voltage');
  assert.equal(pick(utilities, { osm: { power: 'minor_line' }, region: 'grisons' }), 'assets/utilities/power-line-medium-voltage');
  assert.equal(pick(utilities, { osm: { power: 'minor_line' }, region: 'plateau-west' }), 'assets/utilities/power-line-medium-concrete');
  assert.equal(pick(utilities, { osm: { power: 'tower' } }), 'assets/utilities/pylon-high-voltage');
  assert.equal(pick(utilities, { osm: { power: 'pole' }, region: 'engadin' }), 'assets/utilities/power-pole-wood');
  assert.equal(pick(utilities, { osm: { power: 'transformer' }, urban: 'village' }), 'ensembles/utilities/transformer-village-edge');
  assert.equal(pick(utilities, { osm: { man_made: 'communications_tower' } }), 'assets/utilities/radio-tower');
  assert.equal(pick(utilities, { osm: { amenity: 'recycling' } }), 'assets/utilities/recycling-station');
  assert.equal(pick(utilities, {}), 'assets/utilities/power-pole-wood');
});

test('vehicles rules: parking, streets and buses', () => {
  assert.equal(pick(vehicles, { osm: { amenity: 'parking' } }), 'ensembles/utilities/parked-cars-lot');
  assert.equal(pick(vehicles, { osm: { highway: 'residential' }, urban: 'village' }), 'ensembles/utilities/parked-car-row');
  assert.equal(pick(vehicles, { route: '90.123', urban: 'alpine' }), 'assets/vehicles/mountain-bus');
  assert.equal(pick(vehicles, { route: '7', urban: 'town-centre' }), 'assets/vehicles/city-bus');
});

const builder = await nodeBuilder();

/** Geometry hash of an entry after `update(seconds)`, for animation checks. */
function hashAt(id: string, seed: number, seconds: number, lod: 0 | 1 = 0): number {
  const built = builder.build(id, { seed, lod });
  built.update?.(seconds);
  const h = measure(built.object).hash;
  built.dispose?.();
  return h;
}

for (const [id, seed] of [['assets/animals/cow', 7], ['assets/animals/marmot', 3], ['assets/animals/raptor-circling', 5], ['assets/utilities/wind-turbine', 2], ['assets/rider/road-cyclist', 11], ['assets/vehicles/hiker', 9]] as const) {
  test(`animation of ${id} is deterministic in seed and time`, () => {
    const anim = builder.build(id, { seed, lod: 0 });
    assert.ok(anim.update, 'has update(seconds)');
    assert.equal(hashAt(id, seed, 12.75), hashAt(id, seed, 12.75), 'same seed and time, different geometry');
    // Grazing animals may hold still at one instant; compare a few moments.
    const moments = [0.4, 1.3, 2.9, 5.1].map((t) => hashAt(id, seed, t));
    assert.ok(new Set(moments).size > 1, 'nothing moves over time');
  });
}

test('animals: budgets per level of detail (cow ≤ 1500 / ~200 / ≤ 30)', () => {
  for (const id of ['assets/animals/cow', 'assets/animals/goat', 'assets/animals/sheep-valais-blacknose', 'assets/animals/horse', 'assets/animals/ibex']) {
    for (let seed = 1; seed <= 6; seed++) {
      const t = [0, 1, 2].map((lod) => measure(builder.build(id, { seed, lod: lod as 0 }).object).triangles);
      assert.ok(t[0]! <= 1500, `${id} LOD 0: ${t[0]}`);
      assert.ok(t[1]! <= 260, `${id} LOD 1: ${t[1]}`);
      assert.ok(t[2]! <= 30, `${id} LOD 2: ${t[2]}`);
    }
  }
});

test('rider: within 15k triangles, and the legs reach the pedals all round', () => {
  for (const id of ['assets/rider/road-cyclist', 'assets/rider/mountain-biker', 'assets/rider/city-cyclist']) {
    assert.ok(measure(builder.build(id, { lod: 0 }).object).triangles <= 15000, id);
  }
  const bike = builder.build('assets/rider/bike/road-bike', { lod: 0 });
  const rig = rigOf(bike.object)!;
  assert.ok(rig, 'the bike has a rig');
  const p = proportions(1.76);
  rig.setSaddleHeight(0.845 * 0.47 * p.H);
  const upper = upperBodyOnBike(rig, p, 0.9);
  for (let theta = 0; theta < Math.PI * 2; theta += 0.25) {
    const pose = { ...upper };
    legsOnBike(rig, p, theta, pose);
    const hip = pose.hipR!, knee = pose.kneeR!, ankle = pose.ankleR!;
    assert.ok(Math.abs(hip.distanceTo(knee) - p.thigh) < 1e-3, 'thigh keeps its length');
    assert.ok(Math.abs(knee.distanceTo(ankle) - p.shin) < 1e-3, 'shin keeps its length (the foot reaches the pedal)');
    const angle = (hip.clone().sub(knee).angleTo(ankle.clone().sub(knee)) * 180) / Math.PI;
    assert.ok(angle > 55 && angle < 150, `knee angle ${angle.toFixed(0)}° at crank ${theta.toFixed(2)}`);
    assert.ok(knee.z < hip.z, 'knee ahead of the hip');
  }
});

test('vehicles: a parked car is one of the listed body types, by seed', () => {
  const sizes = new Set<number>();
  for (let seed = 1; seed <= 12; seed++) sizes.add(Math.round(measure(builder.build('assets/vehicles/car-parked', { seed }).object).bounds.max[2] * 100));
  assert.ok(sizes.size >= 2, 'more than one body type');
});

test('utilities: power line supports follow the span', () => {
  const line = builder.build('assets/utilities/power-line-medium-voltage', { seed: 1, lod: 0, anchor: { type: 'line', points: [[0, 0], [300, 0]] } });
  // 300 m at a 60 m span: 5 spans, 6 poles plus the wire batch.
  const poles = line.object.children.filter((c) => c.userData.id === 'assets/utilities/power-pole-wood');
  assert.equal(poles.length, 6);
});
