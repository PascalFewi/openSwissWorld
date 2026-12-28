/**
 * Roadside and signs: rules pick the expected types, the shared IDs exist, barriers follow the
 * mapped line, and every sign face can be drawn (with a recording stand-in for the canvas, since
 * tests run in Node without a DOM).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vec2 } from '../core/generator.ts';
import { measure } from '../core/registry.ts';
import { decide, type RuleTable } from '../core/rules.ts';
import { DESIGNS, drawFace, Painter, resolveFace, WARNING_SYMBOLS, type Face } from '../generators/roadside/faces.ts';
import { offsetLine, simplifyLine, splitLine, stations, sweep } from '../generators/roadside/lines.ts';
import { nodeBuilder, readRules } from '../scripts/node-catalogue.ts';

const builder = await nodeBuilder();
const tables = readRules();
const roadside = tables.find((t) => t.domain === 'roadside') as RuleTable;
const signs = tables.find((t) => t.domain === 'signs') as RuleTable;
const pick = (table: RuleTable, input: Record<string, unknown>) => decide(table, input)?.rule.then;

const SHARED = [
  'assets/roadside/steel-guard-rail', 'assets/roadside/reflector-post', 'assets/roadside/snow-pole',
  'assets/roadside/timber-rail-fence', 'assets/roadside/electric-pasture-fence', 'assets/roadside/field-gate',
  'assets/signs/village-entry', 'assets/signs/speed-50', 'assets/signs/hiking-fingerpost', 'assets/signs/traffic-lights',
];

test('roadside: every shared ID exists', () => {
  for (const id of SHARED) assert.ok(builder.catalogue.has(id), id);
});

test('roadside: every GPT entry of chapters 06 and 07 is ported', () => {
  const entries = builder.catalogue.list().filter((e) => /^(gpt-chapter-06|gpt-chapter-07)$/.test(e.origin?.source ?? '') && /^(assets)\//.test(e.id));
  const names = new Set(entries.map((e) => String(e.origin?.entry)));
  assert.equal(names.size, 58, `ported GPT entries: ${[...names].sort().join(', ')}`);
});

test('roadside: rules for mapped barriers', () => {
  assert.equal(pick(roadside, { osm: { barrier: 'guard_rail' } }), 'assets/roadside/steel-guard-rail');
  assert.equal(pick(roadside, { osm: { barrier: 'fence', fence_type: 'electric' } }), 'assets/roadside/electric-pasture-fence');
  assert.equal(pick(roadside, { osm: { barrier: 'fence' }, landcover: 'pasture' }), 'assets/roadside/electric-pasture-fence');
  assert.equal(pick(roadside, { osm: { barrier: 'fence' } }), 'assets/roadside/timber-rail-fence');
  assert.equal(pick(roadside, { osm: { barrier: 'wall', wall: 'dry_stone' } }), 'assets/roadside/dry-stone-wall');
  assert.equal(pick(roadside, { osm: { barrier: 'wall' }, urban: 'village' }), 'assets/roadside/garden-wall');
  assert.equal(pick(roadside, { osm: { barrier: 'wall', historic: 'citywalls' } }), 'assets/roadside/old-town-wall');
  assert.equal(pick(roadside, { osm: { barrier: 'gate' }, urban: 'rural' }), 'assets/roadside/field-gate');
  assert.equal(pick(roadside, { osm: { barrier: 'lift_gate' } }), 'assets/roadside/barrier-arm');
  assert.equal(pick(roadside, { osm: { highway: 'milestone' } }), 'assets/roadside/kilometre-stone');
});

test('roadside: rules for road edges', () => {
  const pass = { osm: { highway: 'secondary' }, elevationM: 2100, slopeDeg: 28, urban: 'alpine' };
  assert.equal(pick(roadside, pass), 'ensembles/roadside/pass-road-edge');
  assert.equal(pick(roadside, { ...pass, elevationM: 1200, slopeDeg: 18 }), 'ensembles/roadside/mountain-road-edge');
  assert.equal(pick(roadside, { osm: { highway: 'tertiary' }, urban: 'rural' }), 'ensembles/roadside/rural-road-edge');
  assert.equal(pick(roadside, { osm: { highway: 'tertiary', bridge: 'yes' } }), 'ensembles/roadside/bridge-edge');
  assert.equal(pick(roadside, { osm: { highway: 'secondary' }, urban: 'village' }), 'ensembles/roadside/bare-edge');
  assert.equal(pick(roadside, { osm: { highway: 'motorway' } }), 'ensembles/roadside/motorway-edge');
  assert.equal(pick(roadside, {}), 'ensembles/roadside/bare-edge');
});

test('signs: a speed value alone places no speed sign, a change does', () => {
  assert.notEqual(pick(signs, { osm: { maxspeed: 50 } }), 'assets/signs/speed-50');
  assert.equal(pick(signs, { osm: { maxspeed: 50 } }), 'assets/signs/generic-plate');
  for (const v of [30, 50, 60, 80, 100, 120]) assert.equal(pick(signs, { maxspeedChange: v }), `assets/signs/speed-${v}`);
  assert.equal(pick(signs, { maxspeedChange: 70 }), 'assets/signs/generic-plate');
});

test('signs: rules for mapped and derived sign points', () => {
  assert.equal(pick(signs, { placeBoundary: 'entry' }), 'ensembles/roadside/village-entry');
  assert.equal(pick(signs, { placeBoundary: 'exit' }), 'ensembles/roadside/village-exit');
  assert.equal(pick(signs, { osm: { highway: 'traffic_signals' } }), 'assets/signs/traffic-lights');
  assert.equal(pick(signs, { osm: { highway: 'crossing', crossing: 'zebra' } }), 'ensembles/roadside/zebra-crossing');
  assert.equal(pick(signs, { osm: { highway: 'give_way' } }), 'assets/signs/give-way');
  assert.equal(pick(signs, { osm: { traffic_sign: 'CH:3.01' } }), 'assets/signs/stop');
  assert.equal(pick(signs, { osm: { mountain_pass: 'yes' } }), 'ensembles/roadside/pass-summit-signs');
  assert.equal(pick(signs, { osm: { information: 'guidepost' } }), 'assets/signs/hiking-fingerpost');
  assert.equal(pick(signs, { osm: { information: 'guidepost', bicycle: 'yes' } }), 'assets/signs/cycle-route');
  assert.equal(pick(signs, { osm: { hazard: 'falling_rocks' } }), 'assets/signs/warning-falling-rocks');
  assert.equal(pick(signs, { trailMark: true, osm: { sac_scale: 'mountain_hiking' } }), 'assets/signs/trail-marker-mountain');
  assert.equal(pick(signs, { destinationSign: true, osm: { highway: 'primary' } }), 'assets/signs/direction-main-road');
});

test('roadside: line helpers', () => {
  const line: Vec2[] = [[0, 0], [10, 0], [10, 10]];
  assert.deepEqual(offsetLine(line, 1)[0], [0, -1]);
  assert.equal(simplifyLine([[0, 0], [5, 0.01], [10, 0]], 0.1).length, 2);
  assert.deepEqual(stations(10, 2), [0, 2, 4, 6, 8, 10]);
  assert.deepEqual(stations(10, 4), [1, 5, 9]);
  const pieces = splitLine([[0, 0], [20, 0]], [[8, 12]]);
  assert.equal(pieces.length, 2);
  assert.deepEqual(pieces[1]![0], [12, 0]);
  // A unit box swept 10 m: outward normals, so the volume (divergence) is positive.
  const g = sweep([[0, 0], [10, 0]], [[0.5, 0], [0.5, 1], [-0.5, 1], [-0.5, 0]], 0, 0);
  const p = g.getAttribute('position');
  let volume = 0;
  for (let i = 0; i < p.count; i += 3) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [p.getX(i), p.getY(i), p.getZ(i), p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1), p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)];
    volume += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  assert.ok(Math.abs(volume - 10) < 1e-3, `volume ${volume}`);
});

test('roadside: a barrier follows the mapped line', () => {
  const anchor = { type: 'line' as const, points: [[0, 0], [100, 0]] as Vec2[] };
  const built = builder.build('assets/roadside/steel-guard-rail', { anchor, lod: 0 });
  const { min, max } = measure(built.object).bounds;
  assert.ok(min[0] > -0.5 && max[0] < 100.5, `x ${min[0]} … ${max[0]}`);
  assert.ok(Math.abs(min[2]) < 0.5 && Math.abs(max[2]) < 0.5, `z ${min[2]} … ${max[2]}`);
});

test('roadside: a road edge puts things on both sides of the road', () => {
  const anchor = { type: 'line' as const, points: [[0, 0], [200, 0]] as Vec2[] };
  const built = builder.build('ensembles/roadside/rural-road-edge', { anchor, inputs: { widthM: 6 } });
  const sides = new Set<number>();
  built.object.traverse((o) => {
    if (o.userData.id === 'assets/roadside/reflector-post') sides.add(Math.sign(o.position.z));
  });
  assert.deepEqual([...sides].sort(), [-1, 1]);
});

/** A 2D context that accepts every call: enough to run the drawing code in Node. */
function recordingContext(calls: string[]): CanvasRenderingContext2D {
  return new Proxy({} as CanvasRenderingContext2D, {
    get: (_, name) => (typeof name === 'string' ? (...args: unknown[]) => calls.push(`${name}(${args.length})`) : undefined),
    set: () => true,
  });
}

test('signs: every face is a known design and can be drawn', () => {
  const faces: Face[] = [];
  for (const e of [...builder.catalogue.list('assets/signs'), ...builder.catalogue.list('assets/roadside')]) {
    for (const panel of (e.panels as Array<{ face?: Face }> | undefined) ?? []) if (panel.face) faces.push(panel.face);
  }
  assert.ok(faces.length >= 35);
  for (const face of faces) {
    assert.ok((DESIGNS as readonly string[]).includes(face.design), face.design);
    if (face.design === 'warning') assert.ok((WARNING_SYMBOLS as readonly string[]).includes(String(face.symbol)));
    const calls: string[] = [];
    drawFace(new Painter(recordingContext(calls), 512, 171), resolveFace(face, {}));
    assert.ok(calls.length > 1, `${face.design} draws nothing`);
  }
});

test('signs: names are runtime text with fictional placeholders picked by the seed', () => {
  const entry = builder.catalogue.get('assets/signs/village-entry');
  const face = (entry.panels as Array<{ face: Face }>)[0]!.face;
  assert.equal(resolveFace(face, {}).text, 'Tannwil');
  assert.equal(resolveFace(face, {}, 2).text, 'Seedorf');
  assert.equal(resolveFace(face, { osm: { name: 'Somewhere' } }).text, 'Somewhere');
  const pass = (builder.catalogue.get('assets/signs/pass-summit').panels as Array<{ face: Face }>)[0]!.face;
  assert.equal(resolveFace(pass, { elevationM: 2315 }).altitude, '2 315 m');
});
