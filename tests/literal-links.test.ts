/**
 * What a measured building serves (world/literal-links.ts, links.json from world/place.ts): the
 * rope of a lift ending at a station, a railway station's track.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Placement } from '../world/format.ts';
import { linksOf, ropeOf, ROPE_REACH_M, ROPE_UNDER_EAVE_M, topAt, type EntryOf } from '../world/literal-links.ts';

const CAT: Record<string, Record<string, unknown>> = {
  'assets/transit/lift/gondola': { system: 'gondola', carrier: 'parts/rail/cabin', ropeGaugeM: 4.9, terminalRopeM: 4.5 },
  'assets/transit/lift/t-bar-lift': { system: 't-bar', carrier: 'parts/rail/hanger', ropeGaugeM: 2.9, terminalRopeM: 4 },
  'parts/rail/cabin': { widthM: 2, hangerM: 2.3, heightM: 2.4 },
};
const entryOf: EntryOf = (id) => CAT[id];

const place = (p: Partial<Placement> & Pick<Placement, 'fid' | 'domain' | 'id'>): Placement => ({ rule: { table: 't', row: 0 } as never, seed: 1, at: [0, 0, 0], yaw: 0, inputs: {}, ...p });

/** A 10 m × 10 m station (footprint centred on `at`) with a flat roof at `eave`, as triangles relative to it. */
function station(at: [number, number, number], eave: number): { b: Placement; mesh: Float32Array } {
  const b = place({ fid: 'b:st', domain: 'buildings', id: 'assets/buildings/transit/lift-station', at, inputs: { lift: true }, anchor: { type: 'building', footprint: [[-5, -5], [5, -5], [5, 5], [-5, 5]] } as never });
  const t = [-5, eave, -5, 5, eave, -5, 5, eave, 5, -5, eave, -5, 5, eave, 5, -5, eave, 5];
  return { b, mesh: new Float32Array(t) };
}

/** A lift whose last point is at (x, z) world, coming from +x. */
const lift = (id: string, x: number, z: number, groundM = 0): Placement =>
  place({ fid: 'l:1', domain: 'lifts', id, at: [0, 0, 0], inputs: { ends: ['ground', 'building'], groundM: [0, groundM] }, anchor: { type: 'line', points: [[x + 400, z], [x + 200, z], [x, z]] } as never });

test('links: the highest mesh point over a plan point', () => {
  const { mesh } = station([0, 0, 0], 7);
  assert.equal(topAt(mesh, 1, 1), 7);
  assert.equal(topAt(mesh, 9, 9), undefined);
});

test('links: a gondola rope gets the line end, direction, wall distance and its carrier, kept under the eave', () => {
  const { b, mesh } = station([100, 10, 50], 6);
  const l = lift('assets/transit/lift/gondola', 101, 50, 10);
  const r = ropeOf(l, 1, b, mesh, entryOf)!;
  assert.deepEqual(r.at, [1, 0]);
  assert.deepEqual(r.dir, [1, 0]);
  // From the end at x 1 out to the wall at x 5.
  assert.equal(r.wallM, 4);
  assert.equal(r.gauge, 4.9);
  assert.equal(r.hang, 4.7);
  assert.equal(r.kind, 'gondola');
  // The lift's own height (10 + 4.5 above the station base 10) is under the eave (6) less the clearance.
  assert.equal(r.y, 4.5);
  const low = ropeOf(l, 1, b, station([100, 10, 50], 5).mesh, entryOf)!;
  assert.equal(low.y, 5 - ROPE_UNDER_EAVE_M);
});

test('links: a T-bar keeps its own rope height (outdoor wheel) and still gets its wall distance', () => {
  const { b, mesh } = station([0, 0, 0], 3);
  const r = ropeOf(lift('assets/transit/lift/t-bar-lift', -2, 0), 1, b, mesh, entryOf)!;
  assert.equal(r.y, 4);
  // From the end at x -2 out along the line (+x) to the wall it leaves through at x 5.
  assert.equal(r.wallM, 7);
});

test('links: only a station within reach of the line end is linked; the lift gets its end height and wall back', () => {
  const { b, mesh } = station([0, 0, 0], 6);
  const near = linksOf([b, lift('assets/transit/lift/gondola', 1, 0, 2)], entryOf, () => mesh);
  assert.ok(near.links['b:st']?.rope);
  assert.deepEqual(near.liftEnds['l:1'], [null, 4.9]);
  assert.deepEqual(near.liftWalls['l:1'], [null, 4]);
  const far = linksOf([b, lift('assets/transit/lift/gondola', 5 + ROPE_REACH_M + 1, 0)], entryOf, () => mesh);
  assert.deepEqual(far.links, {});
  // An unknown lift system is not linked.
  assert.deepEqual(linksOf([b, lift('assets/transit/lift/unknown', 1, 0)], entryOf, () => mesh).links, {});
});

test('links: a railway station gets the nearest track point within reach and the footprint edge facing it', () => {
  const b = place({ fid: 'b:rs', domain: 'buildings', id: 'assets/buildings/transit/railway-station', at: [0, 0, 0], anchor: { type: 'building', footprint: [[-10, -4], [10, -4], [10, 4], [-10, 4]] } as never });
  const rail = (z: number, fid: string) => place({ fid, domain: 'rail', id: 'r', at: [0, 0, z], anchor: { type: 'line', points: [[-50, 0], [50, 0]] } as never });
  const out = linksOf([b, rail(12, 'r:near'), rail(30, 'r:far'), rail(-60, 'r:out')], entryOf, () => undefined);
  const r = out.links['b:rs']!.rail!;
  assert.deepEqual(r.at, [0, 12]);
  assert.equal(r.distM, 8);
  // Edge 2 runs from (10, 4) to (-10, 4): the side facing +z.
  assert.equal(r.side, 2);
  assert.deepEqual(linksOf([b, rail(-60, 'r:out')], entryOf, () => undefined).links, {});
});
