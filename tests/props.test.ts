/**
 * Props domain checks: shared IDs exist, every prop stays within its triangle budget, the rules
 * map common OSM point tags to the expected types, and the compositions build.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LODS } from '../core/generator.ts';
import { disposeGeometries } from '../core/geometry.ts';
import { measure } from '../core/registry.ts';
import { decide, type RuleTable } from '../core/rules.ts';
import { nodeBuilder, readRules } from '../scripts/node-catalogue.ts';

const builder = await nodeBuilder();
const catalogue = builder.catalogue;
const tables = new Map<string, RuleTable>(readRules().map((t) => [t.domain, t]));

/** IDs that docs/SHARED-IDS.md promises from this domain. */
const SHARED = [
  'assets/props/bench',
  'assets/props/picnic-table',
  'assets/props/fountain-trough',
  'assets/props/town-fountain',
  'assets/props/street-lamp',
  'assets/props/bus-stop-pole',
  'assets/props/bus-shelter',
  'assets/props/waste-bin',
  'assets/props/letter-box',
  'assets/props/bike-rack',
  'assets/props/flagpole',
  'assets/props/wayside-cross',
  'assets/props/woodpile',
  'assets/agriculture/hay-bale-round',
  'assets/agriculture/hay-bale-wrapped',
  'assets/agriculture/cattle-trough',
  'ensembles/farm/farmyard',
  'ensembles/pois/pass-summit',
  'ensembles/street/bus-stop',
];

/** Triangle budgets per level of detail (docs/domains/props.md). */
const BUDGET = [2000, 400, 200, 12];

test('props: every shared ID exists', () => {
  for (const id of SHARED) assert.ok(catalogue.has(id), `${id} is missing`);
});

const assets = [...catalogue.list('assets/props'), ...catalogue.list('assets/agriculture')];

test('props and agriculture: every type has origin, priority and stays within budget', () => {
  assert.ok(assets.length > 60, `only ${assets.length} props`);
  const over: string[] = [];
  for (const entry of assets) {
    assert.equal(entry.origin?.source, 'openswissworld', `${entry.id}: origin`);
    assert.ok(entry.priority, `${entry.id}: priority`);
    // Several seeds, so every variant is measured.
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const lod of LODS) {
        const built = builder.build(entry.id, { seed, lod });
        const { triangles } = measure(built.object);
        // Shopfronts carry their outdoor furniture: allow those children on top.
        const limit = BUDGET[lod]! * (entry.kind === 'prop-shopfront' && lod < 2 ? 2 : 1);
        if (triangles > limit) over.push(`${entry.id} seed ${seed} LOD ${lod}: ${triangles} > ${limit}`);
        disposeGeometries(built.object);
      }
    }
  }
  assert.deepEqual(over, []);
});

test('props: seeds pick different variants', () => {
  const hashes = new Set<number>();
  for (let seed = 0; seed < 12; seed++) {
    const built = builder.build('assets/agriculture/hay-bale-wrapped', { seed, lod: 1 });
    hashes.add(measure(built.object).hash ^ built.object.children.length);
    disposeGeometries(built.object);
  }
  assert.ok(hashes.size > 1);
});

function pick(domain: string, input: Record<string, unknown>): string {
  const table = tables.get(domain);
  assert.ok(table, `rules/${domain}.yaml is missing`);
  const result = decide(table, input);
  assert.ok(result, `${domain}: no rule and no default`);
  return result.rule.then as string;
}

test('props: rules map common OSM point tags', () => {
  const cases: Array<[Record<string, unknown>, string]> = [
    [{ osm: { amenity: 'bench' }, urban: 'village' }, 'assets/props/bench'],
    [{ osm: { amenity: 'bench' }, urban: 'town-centre' }, 'assets/props/bench-park'],
    [{ osm: { amenity: 'bench' }, urban: 'alpine' }, 'assets/props/bench-view'],
    [{ osm: { amenity: 'bench' } }, 'assets/props/bench'],
    [{ osm: { highway: 'street_lamp' }, urban: 'town-centre' }, 'assets/props/street-lamp-old-town'],
    [{ osm: { highway: 'street_lamp' }, urban: 'suburb' }, 'assets/props/street-lamp-modern'],
    [{ osm: { highway: 'street_lamp' }, urban: 'village', elevationM: 1380 }, 'assets/props/street-lamp-mountain'],
    [{ osm: { highway: 'street_lamp' }, urban: 'village', region: 'engadin' }, 'assets/props/street-lamp-mountain'],
    [{ osm: { highway: 'street_lamp' }, urban: 'village', elevationM: 450 }, 'assets/props/street-lamp'],
    [{ osm: { highway: 'street_lamp' } }, 'assets/props/street-lamp'],
    [{ osm: { amenity: 'fountain' }, urban: 'town-centre' }, 'assets/props/town-fountain'],
    [{ osm: { amenity: 'fountain' }, urban: 'village' }, 'assets/props/fountain-trough-stone'],
    [{ osm: { amenity: 'fountain' }, urban: 'alpine' }, 'assets/props/fountain-trough'],
    [{ osm: { amenity: 'drinking_water' }, urban: 'rural' }, 'assets/props/fountain-trough'],
    [{ osm: { amenity: 'drinking_water' }, urban: 'suburb' }, 'assets/props/drinking-tap'],
    [{ osm: { highway: 'bus_stop', shelter: 'yes' } }, 'ensembles/street/bus-stop'],
    [{ osm: { highway: 'bus_stop' } }, 'ensembles/street/bus-stop-pole'],
    [{ osm: { amenity: 'shelter', shelter_type: 'public_transport' } }, 'assets/props/bus-shelter'],
    [{ osm: { amenity: 'waste_basket' } }, 'assets/props/waste-bin'],
    [{ osm: { amenity: 'waste_basket', waste: 'dog_excrement' } }, 'assets/props/dog-waste-bin'],
    [{ osm: { amenity: 'post_box' } }, 'assets/props/letter-box'],
    [{ osm: { amenity: 'bicycle_parking' } }, 'assets/props/bike-rack'],
    [{ osm: { barrier: 'bollard' } }, 'assets/props/bollard'],
    [{ osm: { emergency: 'fire_hydrant' } }, 'assets/props/hydrant'],
    [{ osm: { man_made: 'flagpole' } }, 'assets/props/flagpole'],
    [{ osm: { historic: 'wayside_cross' } }, 'assets/props/wayside-cross'],
    [{ osm: { historic: 'wayside_shrine' } }, 'assets/props/wayside-shrine'],
    [{ osm: { leisure: 'picnic_table' } }, 'assets/props/picnic-table'],
    [{ osm: { leisure: 'firepit' } }, 'assets/props/fire-pit'],
    [{ osm: { amenity: 'watering_place' } }, 'assets/agriculture/cattle-trough'],
    [{ osm: { man_made: 'beehive' } }, 'assets/agriculture/beehive'],
    [{ osm: { amenity: 'something_new' } }, 'assets/props/none'],
    [{}, 'assets/props/none'],
  ];
  for (const [input, expected] of cases) assert.equal(pick('props', input), expected, JSON.stringify(input));
});

test('pois: rules map shops, amenities and tourism points', () => {
  const cases: Array<[Record<string, unknown>, string]> = [
    [{ osm: { shop: 'bakery' } }, 'ensembles/pois/shop-bakery'],
    [{ osm: { shop: 'butcher' } }, 'ensembles/pois/shop-butcher'],
    [{ osm: { shop: 'cheese' } }, 'ensembles/pois/shop-cheese'],
    [{ osm: { shop: 'chocolate' } }, 'ensembles/pois/shop-chocolate'],
    [{ osm: { shop: 'supermarket' } }, 'ensembles/pois/shop-grocery'],
    [{ osm: { shop: 'kiosk' } }, 'ensembles/pois/shop-kiosk'],
    [{ osm: { amenity: 'cafe' } }, 'ensembles/pois/shop-cafe'],
    [{ osm: { amenity: 'restaurant', cuisine: 'pizza' } }, 'ensembles/pois/shop-pizzeria'],
    [{ osm: { amenity: 'restaurant' } }, 'ensembles/pois/shop-restaurant'],
    [{ osm: { amenity: 'pub' } }, 'ensembles/pois/shop-bar'],
    [{ osm: { shop: 'bicycle' } }, 'ensembles/pois/shop-bike'],
    [{ osm: { amenity: 'pharmacy' } }, 'ensembles/pois/shop-pharmacy'],
    [{ osm: { amenity: 'bank' } }, 'ensembles/pois/shop-bank'],
    [{ osm: { amenity: 'post_office' } }, 'ensembles/pois/shop-post-office'],
    [{ osm: { shop: 'hairdresser' } }, 'ensembles/pois/shop-hairdresser'],
    [{ osm: { shop: 'clothes' } }, 'ensembles/pois/shop-clothing'],
    [{ osm: { shop: 'gift' } }, 'ensembles/pois/shop-souvenir'],
    [{ osm: { shop: 'farm', self_service: 'yes' } }, 'ensembles/pois/honesty-stall'],
    [{ osm: { shop: 'farm' } }, 'ensembles/pois/shop-farm'],
    [{ osm: { shop: 'tyres' } }, 'ensembles/pois/shop-generic'],
    [{ osm: { tourism: 'viewpoint' } }, 'ensembles/pois/viewpoint'],
    [{ osm: { tourism: 'picnic_site' } }, 'ensembles/pois/picnic-spot'],
    [{ osm: { mountain_pass: 'yes' } }, 'ensembles/pois/pass-summit'],
    [{ osm: { aerialway: 'station' }, lift: 'gondola' }, 'ensembles/pois/cable-car-forecourt'],
    [{ osm: { aerialway: 'station' }, lift: 't-bar' }, 'assets/props/none'],
    [{ osm: { craft: 'cheese_maker' } }, 'ensembles/pois/cheese-dairy-front'],
    [{ osm: { amenity: 'place_of_worship', building: 'chapel' } }, 'ensembles/pois/chapel-bench-lime'],
    [{ osm: { amenity: 'fountain', name: 'Dorfbrunnen' }, urban: 'village' }, 'ensembles/pois/village-fountain-square'],
    [{ osm: { amenity: 'school' } }, 'ensembles/street/school-forecourt'],
    [{ osm: { leisure: 'playground' } }, 'ensembles/street/playground'],
    [{ osm: { amenity: 'parking', fee: 'yes' } }, 'ensembles/street/parking-meter'],
    [{ osm: { amenity: 'bench' } }, 'assets/props/none'],
  ];
  for (const [input, expected] of cases) assert.equal(pick('pois', input), expected, JSON.stringify(input));
});

test('pois: every shop type of TYPES §15 has a shopfront and an ensemble', () => {
  const shops = ['bakery', 'butcher', 'cheese', 'chocolate', 'grocery', 'kiosk', 'cafe', 'restaurant', 'bar', 'pizzeria', 'bike', 'pharmacy', 'bank', 'post-office', 'hairdresser', 'clothing', 'souvenir', 'farm-shop', 'generic'];
  for (const shop of shops) {
    const ensemble = shop === 'farm-shop' ? 'ensembles/pois/shop-farm' : `ensembles/pois/shop-${shop}`;
    assert.ok(catalogue.has(`assets/props/shopfront/${shop}`), `shopfront ${shop}`);
    assert.ok(catalogue.has(ensemble), ensemble);
  }
});

/** IDs an entry needs, directly or through the entries it uses, that do not exist yet. */
function missingIds(id: string, seen = new Set<string>()): string[] {
  if (seen.has(id)) return [];
  seen.add(id);
  if (!catalogue.has(id)) return [id];
  return [...(catalogue.uses.get(id) ?? [])].flatMap((child) => missingIds(child, seen));
}

/** Ensembles of this domain build at every LOD once every ID they use exists. */
for (const prefix of ['ensembles/farm', 'ensembles/pois', 'ensembles/street']) {
  const domain = prefix.split('/')[1]!;
  for (const entry of catalogue.list(prefix)) {
    const missing = missingIds(entry.id);
    test(`${domain}: ${entry.id} builds`, { skip: missing.length ? `waits for ${missing.join(', ')}` : false }, () => {
      let previous = Infinity;
      for (const lod of LODS) {
        const built = builder.build(entry.id, { seed: 7, lod });
        const stats = measure(built.object);
        assert.ok(!stats.invalid, `invalid positions at LOD ${lod}`);
        assert.ok(stats.triangles <= previous, `LOD ${lod}: ${stats.triangles} > ${previous}`);
        previous = stats.triangles;
        disposeGeometries(built.object);
      }
    });
  }
}

test('showroom stand-ins (station, bus) appear only in a preview, never at a placed forecourt', () => {
  const id = 'ensembles/pois/cable-car-forecourt';
  const names = (o: import('three').Object3D) => {
    const out = new Set<string>();
    o.traverse((c) => {
      if (typeof c.userData.id === 'string') out.add(c.userData.id);
    });
    return out;
  };
  const preview = names(builder.build(id, { showroom: true }).object);
  assert.ok(preview.has('assets/buildings/public/railway-station'), 'the showroom keeps its stand-in station');
  assert.ok(preview.has('assets/vehicles/mountain-bus'));
  const placed = names(builder.build(id, { anchor: { type: 'point', at: [0, 0] }, inputs: { 'osm.aerialway': 'station' } }).object);
  assert.ok(!placed.has('assets/buildings/public/railway-station'), 'no railway station next to a real cable-car station');
  assert.ok(!placed.has('assets/vehicles/mountain-bus'));
  assert.ok(placed.has('assets/props/information-board'), 'the forecourt itself is still built');
});
