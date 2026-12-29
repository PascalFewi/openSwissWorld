/**
 * Roads domain checks: shared IDs exist, rules pick the expected types for sample inputs (the
 * behaviour of GPT's assign.mjs), road types follow a mapped line, markings use Swiss colours.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { decide, parseRules, type RuleTable } from '../core/rules.ts';
import { measure } from '../core/registry.ts';
import { disposeGeometries } from '../core/geometry.ts';
import type { Vec2 } from '../core/generator.ts';
import { nodeBuilder, ROOT } from '../scripts/node-catalogue.ts';

const builder = await nodeBuilder();
const catalogue = builder.catalogue;

const table = (name: string): RuleTable => parseRules(readFileSync(join(ROOT, 'rules', name), 'utf8'), `rules/${name}`);
const pick = (t: RuleTable, input: Record<string, unknown>) => decide(t, input)?.rule.then;

const SHARED = [
  'profiles/road/main-road',
  'profiles/road/village-road',
  'profiles/road/farm-track-grade-2',
  'profiles/road/hiking-trail',
  'surfaces/road/new-asphalt',
  'surfaces/road/worn-asphalt',
  'surfaces/road/gravel',
  'surfaces/road/stone-setts',
  'surfaces/road/river-cobbles',
  'assets/structures/road-portal',
  'assets/structures/avalanche-gallery',
  'assets/structures/dry-stone-wall',
];

const ROAD_PREFIXES = ['profiles/road', 'surfaces/road', 'assets/road', 'assets/structures', 'ensembles/road'];
const roadEntries = ROAD_PREFIXES.flatMap((p) => catalogue.list(p));

test('roads: every shared road ID exists', () => {
  for (const id of SHARED) assert.ok(catalogue.has(id), `missing ${id}`);
});

test('roads: every entry has a priority and an origin', () => {
  for (const e of roadEntries) {
    assert.ok(e.priority, `${e.id} has no priority`);
    assert.ok(e.origin?.source, `${e.id} has no origin`);
  }
});

test('roads: GPT 05A catalogue fully ported (29 classes, 58 details)', () => {
  const a = roadEntries.filter((e) => e.origin?.source === 'gpt-chapter-05a' && e.id.startsWith('profiles/road/'));
  const b = new Set(roadEntries.filter((e) => e.origin?.source === 'gpt-chapter-05b').map((e) => e.origin!.entry));
  assert.equal(a.length, 29);
  // GPT 05B "Level crossing" is served by the transit domain's crossing (one type for both).
  assert.ok(catalogue.has('assets/transit/level-crossing'), 'level crossing (05B) missing');
  assert.ok(!b.has('Level crossing'));
  assert.equal(b.size + 1, 58);
});

test('roads: pedestrian-only ways are not modelled, footbridges and ways open to bicycles are', () => {
  const t = table('roads.yaml');
  const cases: Array<[Record<string, unknown>, string]> = [
    [{ osm: { highway: 'footway' } }, 'none'],
    [{ osm: { highway: 'footway', footway: 'sidewalk' } }, 'none'],
    [{ osm: { highway: 'pedestrian' }, urban: 'town-centre', widthM: 3.5 }, 'none'],
    [{ osm: { highway: 'steps' } }, 'none'],
    [{ osm: { highway: 'corridor' } }, 'none'],
    [{ osm: { highway: 'path' } }, 'none'],
    [{ osm: { highway: 'path', sac_scale: 'mountain_hiking' } }, 'none'],
    [{ osm: { highway: 'path', bicycle: 'no' } }, 'none'],
    [{ osm: { highway: 'bridleway' } }, 'none'],
    [{ osm: { highway: 'footway', bridge: 'boardwalk' } }, 'none'],
    [{ osm: { highway: 'footway', bridge: 'yes' } }, 'profiles/road/footway'],
    [{ osm: { highway: 'steps', bridge: 'yes' } }, 'profiles/road/steps-path'],
    [{ osm: { highway: 'path', bridge: 'yes' } }, 'profiles/road/hiking-trail'],
    [{ osm: { highway: 'path', bicycle: 'yes' } }, 'profiles/road/hiking-trail'],
    [{ osm: { highway: 'path', bicycle: 'yes', sac_scale: 'mountain_hiking' } }, 'profiles/road/mountain-trail'],
    [{ osm: { highway: 'path', bicycle: 'designated' } }, 'profiles/road/cycleway'],
    [{ osm: { highway: 'bridleway', bicycle: 'yes' } }, 'profiles/road/bridleway'],
    [{ osm: { highway: 'cycleway' } }, 'profiles/road/cycleway'],
    [{ osm: { highway: 'living_street' } }, 'profiles/road/meeting-zone'],
  ];
  for (const [input, expected] of cases) assert.equal(pick(t, input), expected, JSON.stringify(input));
});

test('roads: class rules follow GPT assign() (pedestrian ways modelled again with the switch off)', () => {
  const t = table('roads.yaml');
  // The switch: `off: true` on the rules that give `none` (rules/roads.yaml).
  const off = t.rules.filter((r) => r.then === 'none');
  assert.equal(off.length, 2);
  for (const r of off) r.off = true;
  const cases: Array<[Record<string, unknown>, string]> = [
    [{ osm: { highway: 'primary' } }, 'profiles/road/main-road'],
    [{ osm: { highway: 'trunk' } }, 'profiles/road/main-road'],
    [{ osm: { highway: 'motorway_link' } }, 'profiles/road/motorway-ramp'],
    [{ osm: { highway: 'service', service: 'driveway' } }, 'profiles/road/driveway'],
    [{ osm: { highway: 'track', tracktype: 'grade2' } }, 'profiles/road/farm-track-grade-2'],
    [{ osm: { highway: 'track', surface: 'gravel' } }, 'profiles/road/farm-track-grade-2'],
    [{ osm: { highway: 'track', surface: 'asphalt' } }, 'profiles/road/farm-track-grade-1'],
    [{ osm: { highway: 'track' } }, 'profiles/road/farm-track-grade-3'],
    [{ osm: { highway: 'footway', footway: 'sidewalk' } }, 'profiles/road/sidewalk'],
    [{ osm: { highway: 'path', sac_scale: 'demanding_alpine_hiking' } }, 'profiles/road/alpine-route'],
    [{ osm: { highway: 'path', sac_scale: 'mountain_hiking' } }, 'profiles/road/mountain-trail'],
    [{ osm: { highway: 'path', bicycle: 'designated' } }, 'profiles/road/cycleway'],
    [{ osm: { highway: 'path' } }, 'profiles/road/hiking-trail'],
    [{ osm: { highway: 'residential', cycleway: 'lane' } }, 'profiles/road/cycle-lane'],
    [{ osm: { highway: 'pedestrian' }, urban: 'town-centre', widthM: 3.5 }, 'profiles/road/old-town-lane'],
    [{ osm: { highway: 'pedestrian' } }, 'profiles/road/pedestrian-zone'],
    [{ osm: { highway: 'tertiary', junction: 'roundabout' } }, 'profiles/road/roundabout'],
    [{ osm: { highway: 'secondary' }, elevationM: 2100, gradePct: 8 }, 'profiles/road/pass-road'],
    [{ osm: { highway: 'secondary' }, elevationM: 600, gradePct: 8 }, 'profiles/road/secondary-road'],
    [{ tlm: { objektart: '8m Strasse' } }, 'profiles/road/main-road'],
    [{ tlm: { objektart: '3m Strasse', belagsart: 'Natur' } }, 'profiles/road/farm-track-grade-2'],
    [{ osm: { highway: 'busway' } }, 'profiles/road/village-road'],
    [{}, 'profiles/road/village-road'],
  ];
  for (const [input, expected] of cases) assert.equal(pick(t, input), expected, JSON.stringify(input));
});

test('roads: surface rules prefer mapped tags, then grade, TLM, aerial guess, class', () => {
  const t = table('road-surface.yaml');
  const cases: Array<[Record<string, unknown>, string]> = [
    [{ osm: { surface: 'asphalt', highway: 'primary' } }, 'surfaces/road/new-asphalt'],
    [{ osm: { surface: 'asphalt', smoothness: 'bad' } }, 'surfaces/road/cracked-asphalt'],
    [{ osm: { surface: 'asphalt', highway: 'residential' } }, 'surfaces/road/worn-asphalt'],
    [{ osm: { surface: 'sett' } }, 'surfaces/road/stone-setts'],
    [{ osm: { surface: 'pebblestone' } }, 'surfaces/road/river-cobbles'],
    [{ osm: { surface: 'gravel', tracktype: 'grade3' } }, 'surfaces/road/grass-centre-strip'],
    [{ osm: { highway: 'track', tracktype: 'grade5' } }, 'surfaces/road/grass-track'],
    [{ tlm: { belagsart: 'Natur' } }, 'surfaces/road/gravel'],
    [{ surfaceGuess: 'gravel' }, 'surfaces/road/gravel'],
    [{ osm: { highway: 'path' } }, 'surfaces/road/compacted-dirt'],
    [{}, 'surfaces/road/worn-asphalt'],
  ];
  for (const [input, expected] of cases) assert.equal(pick(t, input), expected, JSON.stringify(input));
});

test('roads: structure rules pick portals, galleries and bridge types', () => {
  const t = table('road-structures.yaml');
  assert.equal(pick(t, { osm: { tunnel: 'yes', highway: 'primary' } }), 'assets/structures/road-portal');
  assert.equal(pick(t, { osm: { tunnel: 'yes', railway: 'rail' } }), 'assets/structures/rail-portal');
  assert.equal(pick(t, { tlm: { kunstbaute: 'Galerie' } }), 'assets/structures/avalanche-gallery');
  assert.equal(pick(t, { osm: { bridge: 'covered' } }), 'assets/structures/covered-timber-bridge');
  assert.equal(pick(t, { osm: { bridge: 'viaduct' } }), 'assets/structures/viaduct');
  assert.equal(pick(t, { osm: { bridge: 'yes', highway: 'secondary' } }), 'assets/structures/concrete-beam-bridge');
});

test('roads: profiles, bridges and walls follow a mapped line', () => {
  // A straight line 120 m long, along +x from x = 200: far from the showroom geometry.
  const points: Vec2[] = [[200, 50], [260, 50], [320, 50]];
  const ids = [
    'profiles/road/main-road',
    'profiles/road/farm-track-grade-3',
    'profiles/road/steps',
    'assets/structures/concrete-beam-bridge',
    'assets/structures/stone-arch-bridge',
    'assets/structures/avalanche-gallery',
    'assets/structures/dry-stone-wall',
    'assets/structures/rockfall-net',
  ];
  for (const id of ids) {
    for (const lod of [0, 2] as const) {
      const built = builder.build(id, { seed: 7, lod, anchor: { type: 'line', points } });
      const s = measure(built.object);
      assert.ok(!s.invalid, `${id}: invalid positions`);
      assert.ok(s.bounds.min[0] > 190 && s.bounds.max[0] < 330, `${id} LOD ${lod}: x ${s.bounds.min[0]}..${s.bounds.max[0]} leaves the line`);
      assert.ok(s.bounds.max[0] - s.bounds.min[0] > 110, `${id}: does not span the line`);
      assert.ok(Math.abs((s.bounds.min[2] + s.bounds.max[2]) / 2 - 50) < 15, `${id}: not centred on the line`);
      disposeGeometries(built.object);
    }
  }
});

test('roads: point features sit at the anchor point', () => {
  for (const id of ['assets/road/feature/speed-hump', 'assets/structures/road-portal', 'assets/structures/four-way-junction']) {
    const built = builder.build(id, { seed: 3, lod: 1, anchor: { type: 'point', at: [500, -300], heading: 30 } });
    const s = measure(built.object);
    const cx = (s.bounds.min[0] + s.bounds.max[0]) / 2, cz = (s.bounds.min[2] + s.bounds.max[2]) / 2;
    assert.ok(Math.hypot(cx - 500, cz + 300) < 60, `${id}: centred at ${cx}, ${cz}`);
    disposeGeometries(built.object);
  }
});

test('roads: markings use Swiss paint colours', () => {
  const allowed = new Set(['#eeebdf', '#f2bd2c', '#3a7fd0']);
  for (const e of catalogue.list('assets/road/marking')) {
    for (const c of [e.colour, ...((e.colours as string[] | undefined) ?? [])]) assert.ok(allowed.has(String(c)), `${e.id}: colour ${String(c)}`);
    if (e.marking === 'crossing') assert.equal(e.colour, '#f2bd2c', 'pedestrian crossings are yellow');
  }
});

test('roads: profiles fit their shared widths and the junction clearance formula', () => {
  for (const e of catalogue.list('profiles/road')) {
    const w = Number(e.widthM);
    assert.ok(w > 0.5 && w < 25, `${e.id}: width ${w}`);
    const j = e.junction as { markingClearM?: number } | undefined;
    if (j?.markingClearM !== undefined) assert.ok(Math.abs(j.markingClearM - (1.48 * w / 2 + 0.9)) < 0.11, `${e.id}: clearance`);
  }
});

test('roads: the road shader reads the surface entry (kind, wear, joints), none for other surfaces', async () => {
  const { roadLook } = await import('../generators/roads/common.ts');
  const asphalt = roadLook(catalogue.get('surfaces/road/worn-asphalt'), true)!;
  assert.equal(asphalt.kind, 0);
  assert.equal(asphalt.ragged, true);
  assert.ok(asphalt.patches > 0, 'old asphalt gets some patches');
  const setts = roadLook(catalogue.get('surfaces/road/stone-setts'), true)!;
  assert.equal(setts.kind, 1);
  assert.ok(setts.joints > 0);
  assert.equal(setts.ragged, false, 'paving has a laid edge');
  assert.equal(roadLook(catalogue.get('surfaces/ground/meadow')), null);
});

test('roads: a mapped way draws the surface the rules decided', async () => {
  const { withSurface } = await import('../generators/roads/profile.ts');
  const village = catalogue.get('profiles/road/village-road');
  const own = (village as unknown as { surface: string }).surface;
  const setts = withSurface(village, { surface: 'surfaces/road/stone-setts' }) as unknown as Record<string, unknown>;
  assert.equal(setts.surface, 'surfaces/road/stone-setts');
  assert.equal(setts.surfaceTint, undefined, 'the class tint belongs to its own surface');
  assert.equal((withSurface(village, { surface: own }) as unknown as Record<string, unknown>).surface, own);
  assert.equal(withSurface(village, {}), village);
});