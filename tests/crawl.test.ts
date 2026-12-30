/**
 * Bug crawl (scripts/crawl/core.ts): the pure rules behind the crawl. Which ways a rider uses,
 * the minimum turn radius per class and the kink finder, sampling and cameras along a way, the
 * image blobs, and how hits are ranked and merged.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blobs, camOf, cluster, dense, diffMask, FLOOR_TOLERANCE, kinks, minRadiusOf, rideable, samplesOf, severity, viewsOf, type Hit, type V2, type Way } from '../scripts/crawl/core.ts';

test('crawl: rideable ways are roads, tracks, cycleways and paths that allow bicycles; no tunnels', () => {
  assert.ok(rideable({ highway: 'residential' }));
  assert.ok(rideable({ highway: 'track' }));
  assert.ok(rideable({ highway: 'cycleway' }));
  assert.ok(!rideable({ highway: 'footway' }));
  assert.ok(!rideable({ highway: 'path' }));
  assert.ok(rideable({ highway: 'path', bicycle: 'designated' }));
  assert.ok(rideable({ highway: 'footway', bicycle: 'yes' }));
  assert.ok(!rideable({ highway: 'residential', bicycle: 'no' }));
  assert.ok(!rideable({ highway: 'secondary', tunnel: 'yes' }));
  assert.ok(!rideable({ highway: 'pedestrian', area: 'yes', bicycle: 'yes' }));
  assert.ok(!rideable({ highway: 'motorway' }));
});

test('crawl: minimum turn radius by class; metre gauge rail is narrow gauge', () => {
  // The class floors of the pipeline's alignment (world/alignment-limits.json).
  assert.deepEqual(minRadiusOf({ railway: 'tram' }), { cls: 'tram', r: 14 });
  assert.equal(minRadiusOf({ railway: 'rail' })?.r, 150);
  assert.deepEqual(minRadiusOf({ railway: 'rail', service: 'siding' }), { cls: 'rail-service', r: 100 });
  assert.equal(minRadiusOf({ railway: 'rail', gauge: '1000' })?.r, 40);
  assert.equal(minRadiusOf({ railway: 'rail' }, 'grisons')?.cls, 'metre');
  assert.equal(minRadiusOf({ railway: 'narrow_gauge' })?.r, 40);
  assert.equal(minRadiusOf({ railway: 'rail', service: 'yard' }), undefined);
  assert.equal(minRadiusOf({ highway: 'motorway' })?.r, 120);
  assert.equal(minRadiusOf({ highway: 'residential' })?.r, 6);
  assert.equal(minRadiusOf({ highway: 'service' })?.r, 5);
  assert.equal(minRadiusOf({ highway: 'footway' }), undefined);
});

/** A straight run, an arc of radius r over `deg` degrees, and a straight run on. */
function bend(r: number, deg: number): V2[] {
  const pts: V2[] = [];
  for (let x = -40; x < 0; x += 1) pts.push([x, 0]);
  const n = Math.max(2, Math.ceil((r * deg * Math.PI) / 180));
  for (let i = 0; i <= n; i++) {
    const a = ((deg * Math.PI) / 180) * (i / n);
    pts.push([r * Math.sin(a), r - r * Math.cos(a)]);
  }
  const a = (deg * Math.PI) / 180, end = pts[pts.length - 1]!;
  for (let t = 1; t <= 40; t++) pts.push([end[0] + Math.cos(a) * t, end[1] + Math.sin(a) * t]);
  return pts;
}

test('crawl: a curve at or above the class radius is no kink; a corner is one kink at its tightest point', () => {
  assert.equal(kinks(bend(30, 90), 18).length, 0, 'a 30 m curve for a tram');
  assert.equal(kinks(bend(200, 30), 150).length, 0, 'a 200 m curve for rail');
  // A sharp corner (as two OSM nodes make it): one kink, near the corner, far below the minimum.
  const corner: V2[] = [];
  for (let x = -30; x <= 0; x += 2) corner.push([x, 0]);
  for (let z = 2; z <= 30; z += 2) corner.push([0, z]);
  const k = kinks(corner, 18);
  assert.equal(k.length, 1);
  assert.ok(Math.hypot(k[0]!.at[0], k[0]!.at[1]) < 3, `at ${k[0]!.at}`);
  assert.ok(k[0]!.r < 6 && k[0]!.turnDeg > 60, JSON.stringify(k[0]));
  // Two corners far apart: two kinks.
  const two: V2[] = [...corner, ...Array.from({ length: 15 }, (_, i): V2 => [2 + 2 * i, 30])];
  assert.equal(kinks(two, 18).length, 2);
});

test('crawl: like the audit, a turn fails only below the floor over its measuring tolerance', () => {
  // A tram curve at 12.5 m: under the 14 m floor, within the audit's tolerance (14 / 1.25 = 11.2 m).
  assert.equal(FLOOR_TOLERANCE, 1.25);
  const r = minRadiusOf({ railway: 'tram' })!.r;
  assert.ok(kinks(bend(12.5, 90), r).length > 0);
  assert.equal(kinks(bend(12.5, 90), r / FLOOR_TOLERANCE).length, 0);
  assert.ok(kinks(bend(9, 90), r / FLOOR_TOLERANCE).length > 0);
});

const way: Way = { fid: 'w:1', highway: 'residential', widthM: 4, points: [[0, 10, 0], [0, 10, 100], [0, 20, 200]] };

test('crawl: samples every spacing along the way, the road ahead every step, direction and grade', () => {
  const s = samplesOf(way, 50, 2);
  assert.deepEqual(s.map((q) => q.s), [25, 75, 125, 175]);
  assert.deepEqual(s[0]!.dir.map((v) => +v.toFixed(6)), [0, 1]);
  assert.equal(s[0]!.grade, 0);
  assert.ok(Math.abs(s[3]!.grade - 0.1) < 1e-9);
  assert.equal(s[0]!.ahead.length, 26);
  assert.ok(Math.abs(s[0]!.ahead[25]![2] - 75) < 1e-9);
  // A way shorter than the spacing still gets one sample, in its middle.
  assert.deepEqual(samplesOf({ ...way, points: [[0, 0, 0], [10, 0, 0]] }, 50).map((q) => q.s), [5]);
});

test('crawl: a sample takes the drawn width at its place where the width varies', () => {
  const narrow = samplesOf({ ...way, widthsM: [4, 4, 2.5] }, 50, 2);
  assert.deepEqual(narrow.map((q) => q.widthM), [4, 4, 4, 2.5]);
  assert.deepEqual(samplesOf(way, 50, 2).map((q) => q.widthM), [4, 4, 4, 4]);
});

test('crawl: the rider at eye height along the way, the chase view behind and above', () => {
  const [rider, chase] = viewsOf(samplesOf(way, 50)[0]!);
  assert.deepEqual(rider!.eye, [0, 11.6, 25]);
  assert.deepEqual(chase!.eye, [0, 13, 19]);
  // Travelling +z: yaw = atan2(−dx, −dz) = ±180°.
  assert.equal(Math.abs(Number(rider!.cam.split(',')[3])), 180);
  assert.ok(Number(chase!.cam.split(',')[4]) < -10);
  assert.equal(camOf([1, 2, 3], [0, -1], 0), '1.0,2.0,3.0,0.0,0.0');
});

test('crawl: image blobs are 4-connected; diff and density masks', () => {
  const w = 8, h = 4, m = new Uint8Array(w * h);
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [5, 2], [6, 2], [7, 3]]) m[y * w + x] = 1;
  const b = blobs(m, w, h);
  assert.deepEqual(b.map((q) => q.n).sort(), [1, 2, 3]);
  assert.equal(blobs(m, w, h, 2).length, 2);
  const a = new Uint8Array(w * h * 4), c = a.slice();
  c[(1 * w + 2) * 4] = 200;
  const d = diffMask(a, c, 48);
  assert.equal(d.reduce((s, v) => s + v, 0), 1);
  assert.equal(d[1 * w + 2], 1);
  // A lone pixel is not dense; a filled block is.
  assert.equal(dense(d, w, h, 3).reduce((s, v) => s + v, 0), 0);
  const full = new Uint8Array(w * h).fill(1);
  assert.ok(dense(full, w, h, 3).reduce((s, v) => s + v, 0) > 0);
});

const hit = (over: Partial<Hit>): Hit => ({ cls: 'floating', area: 'a', at: [0, 0, 0], view: 'geometry', measure: 1, distM: 10, detail: '', cam: '', sample: { fid: 'w', k: 0, highway: 'residential' }, ...over });

test('crawl: severity grows with size and nearness; hits on one object or close together are one cluster', () => {
  assert.ok(severity(hit({ measure: 2 })) > severity(hit({ measure: 0.3 })));
  assert.ok(severity(hit({ distM: 10 })) > severity(hit({ distM: 200 })));
  const p = { fid: 'b:1', id: 'x', domain: 'buildings' };
  const cs = cluster([
    hit({ placement: p, at: [0, 0, 0] }),
    hit({ placement: p, at: [40, 0, 0] }),
    hit({ cls: 'hole', at: [100, 0, 0] }),
    hit({ cls: 'hole', at: [110, 0, 0] }),
    hit({ cls: 'hole', at: [200, 0, 0] }),
  ]);
  assert.deepEqual(cs.map((c) => c.hits.length).sort(), [1, 2, 2]);
});
