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
import { bridgeLayout, intrados } from '../generators/roads/bridge-layout.ts';
import * as THREE from 'three';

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

test('roads: a mapped bridge keeps its openings free (docs/domains/infrastructure.md 2.3)', () => {
  const depth = Array.from({ length: 31 }, () => 6);
  const inputs = { lengthM: 60, supportsM: [0, 30, 60], openings: [[10, 20, 1.0, 'road']], depthM: depth, depthStepM: 2, abutments: [true, true], deckLeftM: 4, deckRightM: 4 };
  // A beam span over the opening: girders only as deep as the free height allows.
  const beam = bridgeLayout(inputs, 60, 'beam')!;
  assert.deepEqual(beam.supports, [0, 30, 60]);
  assert.equal(beam.spans[0]!.limit, 1.0);
  // An arch that cannot clear the opening is a beam span; one that can stays an arch.
  assert.equal(bridgeLayout(inputs, 60, 'arch')!.spans[0]!.arch, false);
  assert.equal(bridgeLayout(inputs, 60, 'arch')!.spans[1]!.arch, true);
  const deep = bridgeLayout({ ...inputs, openings: [[13, 17, 4.0, 'path']] }, 60, 'arch')!;
  assert.equal(deep.spans[0]!.arch, true);
  assert.ok(intrados(deep.spans[0]!, 13) <= 4.0);
  for (const id of ['assets/structures/concrete-beam-bridge', 'assets/structures/stone-arch-bridge', 'assets/structures/steel-truss-bridge']) {
    const built = builder.build(id, { seed: 1, lod: 0, anchor: { type: 'line', points: [[0, 0], [60, 0]] }, inputs });
    let lowOver = Infinity, pier = 0, before = 0;
    built.object.updateMatrixWorld(true);
    built.object.traverse((o) => {
      const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      const pos = g?.getAttribute('position');
      if (!pos) return;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (v.x > 10.05 && v.x < 19.95) lowOver = Math.min(lowOver, v.y);
        if (Math.abs(v.x - 30) < 2.5 && v.y < -6) pier++;
        if (v.x > 0.05 && v.x < 9.95 && v.y < -2.5) before++;
      }
    });
    assert.ok(lowOver >= -1.0 - 1e-3, `${id}: structure reaches ${lowOver} over the opening (limit -1.0)`);
    assert.ok(pier > 0, `${id}: no pier on the support at 30 m`);
    // The abutment stands behind the deck end, not in the span (an arch springs there, a beam does not).
    if (!id.includes('arch')) assert.equal(before, 0, `${id}: something solid under the first span`);
    disposeGeometries(built.object);
  }
});

test('roads: a pier keeps off the ways below a deck: shifted, or a portal frame (infrastructure.md 2.2)', () => {
  const depth = Array.from({ length: 31 }, () => 8);
  const base = { lengthM: 60, supportsM: [0, 30, 60], openings: [[0, 60, 2.0, 'road']], depthM: depth, depthStepM: 2, abutments: [true, true], deckLeftM: 6, deckRightM: 2 };
  // Leg offsets are from the axis; the layout gives them from the deck's centre line (2 m left).
  assert.deepEqual(bridgeLayout({ ...base, pierLegsM: [[[-6.8, -6], [6, 6.8]]] }, 60, 'beam')!.legs, [[[-8.8, -8], [4, 4.8]]]);
  assert.deepEqual(bridgeLayout(base, 60, 'beam')!.legs, [null]);
  const inputs = { ...base, deckLeftM: 4, deckRightM: 4, pierLegsM: [[[-5.3, -4.5], [4.5, 5.3]]] };
  const built = builder.build('assets/structures/concrete-beam-bridge', { seed: 1, lod: 0, anchor: { type: 'line', points: [[0, 0], [60, 0]] }, inputs });
  built.object.updateMatrixWorld(true);
  let legs = 0;
  built.object.traverse((o) => {
    const pos = ((o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined)?.getAttribute('position');
    if (!pos) return;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (Math.abs(v.x - 30) < 2.5 && v.y < -4) {
        legs++;
        assert.ok(Math.abs(v.z) >= 4.5 - 1e-3 && Math.abs(v.z) <= 5.3 + 1e-3, `pier vertex at z ${v.z.toFixed(2)}: on the ways below`);
      }
    }
  });
  assert.ok(legs > 0, 'no legs drawn');
  disposeGeometries(built.object);
});

test('roads: an abutment moved out past a way below the deck end stands beyond it (infrastructure.md 2.2)', () => {
  const depth = Array.from({ length: 31 }, () => 5);
  const base = { lengthM: 60, supportsM: [0, 60], openings: [], depthM: depth, depthStepM: 2, abutments: [true, true] };
  assert.deepEqual(bridgeLayout({ ...base, seatM: [null, [3, 4.5]] }, 60, 'beam')!.seats, [null, [3, 4.5]]);
  assert.deepEqual(bridgeLayout(base, 60, 'beam')!.seats, [null, null]);
  const solid = (inputs: Record<string, unknown>): number => {
    // Vertices of the structure more than 1 m below the deck between 1 and 2.8 m past the east end.
    const built = builder.build('assets/structures/concrete-beam-bridge', { seed: 1, lod: 0, anchor: { type: 'line', points: [[0, 0], [60, 0]] }, inputs });
    built.object.updateMatrixWorld(true);
    let n = 0;
    const v = new THREE.Vector3();
    built.object.traverse((o) => {
      const pos = ((o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined)?.getAttribute('position');
      if (!pos) return;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (v.x > 61 && v.x < 62.8 && v.y < -1) n++;
      }
    });
    disposeGeometries(built.object);
    return n;
  };
  assert.ok(solid(base) > 0, 'the abutment stands just past the end');
  assert.equal(solid({ ...base, seatM: [null, [3, 4.5]] }), 0, 'moved out: nothing stands where the way passes');
});

test('roads: a street whose width follows the facades is drawn stretch by stretch, never wider', async () => {
  const { widthStretches } = await import('../generators/roads/profile.ts');
  const pts: Vec2[] = Array.from({ length: 11 }, (_, i) => [i * 2, 0]);
  const ws = [4, 4, 4.1, 4, 3.4, 3.2, 3.2, 3.3, 4, 4, 4];
  const st = widthStretches({ widthFrom: 'buildings', widthsM: ws }, pts, 20)!;
  assert.ok(st.length >= 3);
  assert.equal(st[0]![0], 0);
  assert.equal(st.at(-1)![1], 20);
  for (let i = 0; i < pts.length; i++) {
    const s = i * 2;
    const at = st.find(([a, b]) => s >= a - 1e-9 && s <= b + 1e-9)!;
    assert.ok(at[2] <= ws[i]! + 1e-9, `${at[2]} m drawn at ${s} m where the gap allows ${ws[i]}`);
  }
  assert.equal(widthStretches({ widthFrom: 'buildings', widthsM: ws.map(() => 4) }, pts, 20), null);
  assert.equal(widthStretches({ widthsM: ws }, pts, 20), null);
});

test('roads: bridge types follow their spans', () => {
  const t = table('road-structures.yaml');
  assert.equal(pick(t, { osm: { railway: 'rail', bridge: 'yes' }, region: 'grisons', lengthM: 120, spanM: 24 }), 'assets/structures/stone-arch-bridge');
  assert.equal(pick(t, { osm: { railway: 'rail', bridge: 'yes' }, region: 'grisons', lengthM: 120, spanM: 60 }), 'assets/structures/steel-truss-bridge');
  assert.equal(pick(t, { osm: { highway: 'tertiary', bridge: 'yes' }, urban: 'town-centre', spanM: 45 }), 'assets/structures/concrete-beam-bridge');
  assert.equal(pick(t, { osm: { highway: 'tertiary', bridge: 'yes' }, urban: 'town-centre', spanM: 20 }), 'assets/structures/stone-arch-bridge');
  assert.equal(pick(t, { osm: { highway: 'footway', bridge: 'yes' }, footbridge: true, clearSpanM: 80, elevationM: 400 }), 'assets/structures/suspension-footbridge');
});

test('roads: a mapped tunnel portal keeps its opening clear and retains the cut with wing walls', async () => {
  const { archAt } = await import('../generators/roads/tunnel.ts');
  const width = 4.2, clear = 5;
  assert.ok(Math.abs(archAt(0, width, clear) - clear) < 1e-9, 'the crown is at the clear height');
  assert.ok(archAt(width / 2, width, clear) < clear && archAt(width / 2, width, clear) > clear / 2, 'springing line below the crown');
  const tops = Array.from({ length: 15 }, () => 8);
  const inputs = {
    portal: true, openingM: width, clearM: clear, faceStepM: 1, faceTopM: tops, capM: 2.5,
    wingOffsetM: 4.2, wingThickM: 0.8, wingFootM: 4, wingFlareDeg: 30, wingStepM: 1, wingTopM: [[8, 6.2, 4.4, 2.6, 0.6], [8, 0.6]],
  };
  const built = builder.build('assets/structures/rail-portal', { seed: 1, lod: 1, anchor: { type: 'point', at: [0, 0], heading: 0 }, inputs });
  built.object.updateMatrixWorld(true);
  let inOpening = 0, wing = 0, minX = Infinity, maxY = -Infinity;
  const v = new THREE.Vector3();
  built.object.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const pos = m.geometry.getAttribute('position');
    for (let i = 0; i + 2 < pos.count; i += 3) {
      // Triangle centroids in the portal's frame: +x into the tunnel, the face just in front of x = 0.
      const c = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(pos, i + k).applyMatrix4(m.matrixWorld);
        c[0] += v.x / 3; c[1] += v.y / 3; c[2] += v.z / 3;
      }
      minX = Math.min(minX, c[0]!);
      maxY = Math.max(maxY, c[1]!);
      if (c[0]! > -0.7 && c[0]! < -0.1 && Math.abs(c[2]!) < width / 2 - 0.3 && c[1]! > 0.3 && c[1]! < archAt(c[2]!, width, clear) - 0.3) inOpening++;
      if (c[0]! < -2 && Math.abs(c[2]!) > 4) wing++;
    }
  });
  assert.equal(inOpening, 0, 'nothing closes the opening');
  assert.ok(wing > 0, 'wing walls along the approach');
  assert.ok(minX < -3 && minX > -6, `the longer wing reaches 4 m along the approach (${minX})`);
  assert.ok(maxY < 8.5, `nothing above the coping (${maxY})`);
  disposeGeometries(built.object);
});
