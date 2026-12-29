import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPlacements, inputsHash, mainId, placeFeatures, summarise, type Feature, type FeaturesDoc, type PlacementsDoc } from '../world/format.ts';
import { readCatalogue, readRules } from '../scripts/node-catalogue.ts';
import { FlowField } from '../explorer/objects.ts';

const tables = readRules();
const catalogue = readCatalogue();
const has = (id: string) => catalogue.entries.has(id);
const table = (domain: string) => tables.find((t) => t.domain === domain)!;

function doc(features: FeaturesDoc['features']): FeaturesDoc {
  return { format: 'osw-features', version: 1, area: 'test', background: { region: 'grisons', elevationM: 1400 }, features, unplaced: [], stats: {} };
}

function full(placed: ReturnType<typeof placeFeatures>): PlacementsDoc {
  return { ...placed, built: '2026-01-01T00:00:00Z', timings: {} };
}

const building = (fid: string, inputs: Record<string, unknown>): Feature => ({
  fid,
  domain: 'buildings' as const,
  seed: 7,
  at: [10, 2, -5] as [number, number, number],
  yaw: 0,
  inputs,
  anchor: { type: 'building' as const, footprint: [[-5, -4], [5, -4], [5, 4], [-5, 4]] as [number, number][], eaveM: 6, ridgeM: 9, roof: 'gable' as const, ridgeAngle: 0 },
});

test('placements follow the real rules: first match, the rule is recorded', () => {
  const t = table('buildings');
  const inputs = { use: 'farmhouse', region: 'engadin', year: 1600, canton: 'GR', urban: 'village', elevationM: 1650, floors: 2, footprintM2: 220 };
  const out = placeFeatures(doc([building('b:1', inputs)]), tables, { has });
  const p = out.placements[0]!;
  // The decision is exactly the first rule of the table whose `when` holds.
  const index = t.rules.findIndex((r) => {
    const w = (r.when ?? {}) as Record<string, unknown>;
    return w.use === 'farmhouse' && Array.isArray(w.region) && (w.region as string[]).includes('engadin');
  });
  assert.ok(index >= 0, 'buildings.yaml has an Engadin farmhouse rule');
  assert.equal(p.rule.index <= index, true);
  assert.equal(p.id, mainId(t.rules[p.rule.index]!.then).id);
  assert.equal(p.rule.default, false);
  assert.equal(p.rule.domain, 'buildings');
  assert.equal(p.seed, 7);
  assert.deepEqual(p.at, [10, 2, -5]);
  assert.equal(p.anchor?.type, 'building');
  assert.deepEqual(checkPlacements(full(out)), []);
});

test('missing data falls to the default rule and is reported', () => {
  const out = full(placeFeatures(doc([building('b:2', {})]), tables, { has }));
  const p = out.placements[0]!;
  assert.equal(p.rule.default, true);
  assert.equal(p.rule.index, table('buildings').rules.length - 1);
  const s = summarise(out);
  assert.equal(Object.values(s.defaults).reduce((n, d) => n + d.count, 0), 1);
});

test('unknown catalogue ids are listed as unplaced, not built', () => {
  const out = placeFeatures(doc([building('b:3', {})]), tables, { has: () => false });
  assert.equal(out.placements.length, 0);
  assert.equal(out.unplaced.length, 1);
  assert.match(out.unplaced[0]!.reason, /catalogue has no/);
});

test('roads carry their surface decision and their line profile', () => {
  const line: [number, number, number][] = [[0, 0, 0], [20, 0.5, 0], [40, 1.2, 5]];
  const out = placeFeatures(doc([{ fid: 'r:1', domain: 'roads', seed: 3, at: [0, 0, 0], inputs: { highway: 'residential', osm: { highway: 'residential' }, region: 'grisons', urban: 'village' }, line }]), tables, { has });
  const p = out.placements[0]!;
  assert.equal(p.domain, 'roads');
  assert.ok(p.also?.surface, 'road-surface decided');
  assert.equal(p.extra?.[0]?.domain, 'road-surface');
  assert.deepEqual(p.anchor, { type: 'line', points: [[0, 0], [20, 0], [40, 5]] });
  assert.deepEqual(p.heights, [0, 0.5, 1.2]);
  assert.deepEqual(checkPlacements(full(out)), []);
});

test('pedestrian ways are not modelled but painted on the ground; footbridges and tunnels are not painted', () => {
  const line: [number, number, number][] = [[0, 0, 0], [20, 0.5, 0], [40, 1.2, 5]];
  const way = (fid: string, osm: Record<string, unknown>, extra: Record<string, unknown> = {}): Feature => ({ fid, domain: 'roads', seed: 3, at: [5, 0, 5], inputs: { osm, region: 'zurich-city', urban: 'town-centre', ...extra }, line });
  const out = placeFeatures(
    doc([
      way('w:lane', { highway: 'pedestrian', surface: 'sett' }, { widthM: 3.2 }),
      way('w:foot', { highway: 'footway' }),
      way('w:bridge', { highway: 'footway', bridge: 'yes' }),
      way('w:under', { highway: 'footway', tunnel: 'yes' }),
      way('w:bike', { highway: 'path', bicycle: 'designated' }),
    ]),
    tables,
    { has },
  );
  assert.deepEqual(out.placements.map((p) => p.fid).sort(), ['w:bike', 'w:bridge']);
  const ground = out.groundWays ?? [];
  assert.deepEqual(ground.map((g) => g.fid), ['w:lane', 'w:foot']);
  assert.equal(ground[0]!.surface, 'surfaces/road/stone-setts');
  assert.equal(ground[0]!.widthM, 3.2);
  assert.equal(ground[1]!.widthM, 1.6, 'class default width');
  assert.deepEqual(ground[0]!.points, [[0, 0], [20, 0], [40, 5]]);
  assert.match(out.unplaced.find((u) => u.fid === 'w:under')!.reason, /nothing to place/);
  assert.deepEqual(checkPlacements(full(out)), []);
});

test('points go through pois first, then props', () => {
  const out = placeFeatures(doc([{ fid: 'p:1', domain: 'points', seed: 1, at: [0, 0, 0], inputs: { region: 'zurich-city', urban: 'town-centre', osm: { amenity: 'bench' } } }]), tables, { has });
  const p = out.placements[0]!;
  assert.equal(p.rule.domain, 'props');
  assert.equal(p.extra?.[0]?.domain, 'pois');
  assert.ok(p.id.startsWith('assets/props/'));
  assert.notEqual(p.id, 'assets/props/none');
});

test('ground features also get a vegetation composition when they are forest', () => {
  const ring: [number, number][] = [[0, 0], [50, 0], [50, 50], [0, 50]];
  const out = placeFeatures(doc([{ fid: 'g:1', domain: 'ground', seed: 2, at: [0, 0, 0], inputs: { landcover: 'forest', osm: { landuse: 'forest' }, region: 'grisons', elevationM: 1500 }, ring }]), tables, { has });
  assert.equal(out.placements[0]!.domain, 'ground');
  assert.deepEqual(out.landcoverIndex, ['g:1']);
  assert.ok(out.background.id.startsWith('surfaces/'));
});

test('the format check catches broken placements', () => {
  const out = full(placeFeatures(doc([building('b:4', {})]), tables, { has }));
  const bad: PlacementsDoc = JSON.parse(JSON.stringify(out));
  bad.placements.push({ ...bad.placements[0]! });
  bad.placements[0]!.seed = -1;
  bad.placements[0]!.at = [0, Number.NaN, 0];
  bad.placements.push({ ...bad.placements[1]!, fid: 'r:x', domain: 'roads', anchor: { type: 'line', points: [[0, 0], [1, 1]] }, heights: [0] });
  const problems = checkPlacements(bad).join('\n');
  assert.match(problems, /duplicate/);
  assert.match(problems, /seed/);
  assert.match(problems, /bad position/);
  assert.match(problems, /one height per line point/);
});

test('inputs hash ignores key order and changes with values', () => {
  assert.equal(inputsHash({ a: 1, b: { c: 2, d: 3 } }), inputsHash({ b: { d: 3, c: 2 }, a: 1 }));
  assert.notEqual(inputsHash({ a: 1 }), inputsHash({ a: 2 }));
});

test('river areas: the surface lies at the level of the nearest centre-line point', () => {
  // A river area 100 m long; its centre line drops 2 m (heights relative to `at`).
  const river: Feature = {
    fid: 'a:1:r0',
    domain: 'water',
    seed: 3,
    at: [0, 10, 0],
    inputs: { osm: { natural: 'water', water: 'river' }, areaM2: 2000 },
    ring: [[0, -10], [100, -10], [100, 10], [0, 10]],
    holes: [[[40, -2], [60, -2], [60, 2], [40, 2]]],
    flow: [[[0, 1, 0], [50, 0, 0], [100, -1, 0]]],
  };
  const out = full(placeFeatures(doc([river]), tables, { has }));
  const p = out.placements[0]!;
  assert.equal(p.id, 'surfaces/water/river');
  assert.equal(p.anchor?.type === 'area' && p.anchor.holes?.length, 1);
  assert.deepEqual(p.flow, river.flow);
  assert.deepEqual(checkPlacements(out), []);

  const field = new FlowField(p.flow!);
  // On the line, at a bank and beyond the ends: the level of the nearest centre-line point.
  assert.ok(Math.abs(field.at(25, 0) - 0.5) < 1e-9);
  assert.ok(Math.abs(field.at(75, 9.5) + 0.5) < 1e-9, 'a bank point takes the level across from it');
  assert.ok(Math.abs(field.at(-5, 3) - 1) < 1e-9 && Math.abs(field.at(130, -8) + 1) < 1e-9);
  // Far from the lines (past the lookup grid) the nearest point is still found.
  assert.ok(Math.abs(field.at(50, 400) - 0) < 1e-9);
  // The flow frame: distance along the line, signed distance across (left of the flow positive).
  const n = field.nearest(30, -4);
  assert.ok(Math.abs(n.along - 30) < 1e-9 && Math.abs(Math.abs(n.across) - 4) < 1e-9);
  assert.equal(Math.sign(field.nearest(30, -4).across), -Math.sign(field.nearest(30, 4).across));
  // With two lines the nearer one decides.
  const two = new FlowField([[[0, 1, 0], [100, 1, 0]], [[0, 5, 50], [100, 5, 50]]]);
  assert.equal(two.at(50, 20), 1);
  assert.equal(two.at(50, 30), 5);

  // Broken flow lines are caught.
  const bad = { ...out, placements: [{ ...p, flow: [[[0, 0, 0]]] as typeof p.flow }] };
  assert.equal(checkPlacements(bad).length, 1);
});

test('a bridge gets one structure, decided from its main way', () => {
  const bridge = (fid: string, osm: Record<string, string>, lengthM: number, extra: Record<string, unknown> = {}): Feature => ({
    fid,
    domain: 'bridges',
    seed: 1,
    at: [0, 5, 0] as [number, number, number],
    line: [[0, 0, 0], [lengthM, 0, 0]],
    inputs: { region: 'grisons', canton: 'GR', urban: 'village', elevationM: 1380, lengthM, gradePct: 0, osm, heightM: 5, deckWidthM: 4.4, ...extra },
  });
  const way = (fid: string, osm: Record<string, string>): Feature => ({
    fid, domain: 'rail', seed: 1, at: [0, 5, 0], line: [[0, 0, 0], [30, 0, 0]], bridge: true,
    inputs: { region: 'grisons', canton: 'GR', urban: 'village', elevationM: 1380, lengthM: 30, gradePct: 0, osm },
  });
  const out = placeFeatures(doc([
    bridge('br:1', { railway: 'narrow_gauge', bridge: 'yes' }, 12),
    // A viaduct whose piers stand every 20 m (spanM, world/pipeline/bridges.py): stone arches.
    bridge('br:2', { railway: 'narrow_gauge', bridge: 'yes' }, 120, { spanM: 20 }),
    bridge('br:3', { highway: 'residential', bridge: 'yes' }, 30),
    // A town bridge with tram tracks: a street bridge, not a railway truss.
    bridge('br:4', { railway: 'tram', bridge: 'yes' }, 80, { carries: ['tram'] }),
    way('w:5', { railway: 'narrow_gauge', bridge: 'yes' }),
  ]), tables, { has });
  const bridges = new Map(out.placements.filter((p) => p.domain === 'bridges').map((p) => [p.fid, p]));
  assert.equal(bridges.get('br:1')?.id, 'assets/structures/concrete-beam-bridge');
  assert.equal(bridges.get('br:2')?.id, 'assets/structures/stone-arch-bridge');
  assert.ok(bridges.has('br:3'));
  assert.notEqual(bridges.get('br:4')?.id, 'assets/structures/steel-truss-bridge');
  // The ways on a bridge are drawn on its structure; they do not get one each.
  assert.equal(bridges.size, 4);
  assert.ok(out.placements.some((p) => p.fid === 'w:5' && p.domain === 'rail'));
  // The structure follows its axis: one height per line point.
  assert.equal(bridges.get('br:2')!.heights?.length, 2);
});

test('roofs over ways are canopies; roads draw their measured or fitted width', async () => {
  const t = table('buildings');
  const base = { region: 'zurich-city', canton: 'ZH', urban: 'town-centre', elevationM: 410, floors: 1, footprintM2: 900 };
  const out = placeFeatures(doc([building('b:1', { ...base, osm: { building: 'roof' } }), building('b:2', { ...base, coversRail: true })]), [t], { has });
  for (const p of out.placements) assert.equal(p.id, 'assets/buildings/generic/canopy');

  const { mappedProfile } = await import('../generators/roads/profile.ts');
  const road = { id: 'r', kind: 'road-profile', widthM: 6.4 } as unknown as Parameters<typeof mappedProfile>[0];
  assert.equal(Number(mappedProfile(road, {}).entry.widthM), 6.4);
  assert.equal(Number(mappedProfile(road, { widthM: 5 }).entry.widthM), 5); // tagged: the carriageway
  const fitted = mappedProfile(road, { widthM: 4.2, widthFrom: 'buildings' });
  assert.equal(Number(fitted.entry.widthM), 4.2);
  assert.equal(fitted.sideBudget, 0);
  const roomy = mappedProfile(road, { widthM: 8.4, widthFrom: 'buildings' });
  assert.equal(Number(roomy.entry.widthM), 6.4);
  assert.equal(roomy.sideBudget, 1);
});
