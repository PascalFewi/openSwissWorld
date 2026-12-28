/**
 * Junction layout (world/junctions.ts): pure geometry on made-up road graphs with the real road
 * profiles. Each case checks that the trimmed carriageways and the junction patch cover the union
 * of the original carriageways without gaps or overlaps beyond a few centimetres.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vec2 } from '../core/generator.ts';
import { readCatalogue } from '../scripts/node-catalogue.ts';
import type { Placement } from '../world/format.ts';
import { gridHeight, patchTriangles } from '../generators/roads/patch.ts';
import { cornerRadius, isSimple, layoutJunctions, ringArea, type Layout } from '../world/junctions.ts';

const catalogue = readCatalogue();
const lookup = (id: string) => (catalogue.has(id) ? catalogue.get(id) : undefined);
const PROFILE: Record<string, string> = {
  primary: 'profiles/road/main-road',
  tertiary: 'profiles/road/tertiary-road',
  residential: 'profiles/road/residential-street',
  service: 'profiles/road/service-road',
};
const halfOf = (hw: string) => Number(lookup(PROFILE[hw]!)!.widthM) / 2;

const rule = { table: 'test', domain: 'test', index: 0, default: false };

function road(fid: string, pts: Vec2[], highway: string, extra: Record<string, unknown> = {}): Placement {
  return {
    fid, domain: 'roads', id: PROFILE[highway]!, rule, seed: 1, at: [0, 0, 0], yaw: 0,
    inputs: { osm: { highway, ...extra } },
    anchor: { type: 'line', points: pts },
    heights: pts.map(() => 0),
  };
}

function junction(fid: string, at: Vec2, arms: Array<[string, 'start' | 'end']>): Placement {
  return {
    fid, domain: 'junctions', id: 'assets/structures/t-junction', rule, seed: 1, at: [at[0], 0, at[1]], yaw: 0,
    inputs: { armCount: arms.length, arms: arms.map(([f, end]) => ({ fid: f, end })) },
  };
}

/** A straight arm from `from`, heading `deg` (0 east, 90 north), `length` m long. */
function ray(from: Vec2, deg: number, length: number): Vec2[] {
  const a = (deg * Math.PI) / 180;
  const n = Math.max(2, Math.ceil(length / 2));
  return Array.from({ length: n + 1 }, (_, i) => [from[0] + Math.cos(a) * (length * i) / n, from[1] - Math.sin(a) * (length * i) / n] as Vec2);
}

interface Strip { pts: Vec2[]; half: number }

function inStrip(s: Strip, p: Vec2): boolean {
  for (let i = 1; i < s.pts.length; i++) {
    const a = s.pts[i - 1]!, b = s.pts[i]!;
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const l2 = dx * dx + dz * dz;
    const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2;
    if (t < 0 || t > 1) continue;
    if (Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz) < s.half) return true;
  }
  return false;
}

function inRing(ring: Vec2[], p: Vec2): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

/**
 * Lays out and measures within `radius` of `centre`: area of the original carriageways that
 * nothing covers now (gap) and area covered twice (overlap), in m².
 */
function layoutAndMeasure(roads: Placement[], junctions: Placement[], centre: Vec2, radius: number) {
  const before: Strip[] = roads.map((r) => ({ pts: (r.anchor as { points: Vec2[] }).points.map((p) => [...p] as Vec2), half: halfOf(String((r.inputs.osm as Record<string, string>).highway)) }));
  const placements = [...roads, ...junctions];
  const result = layoutJunctions(placements, lookup);
  const after: Strip[] = placements.filter((p) => p.domain === 'roads').map((r) => ({
    pts: (r.anchor as { points: Vec2[] }).points.map(([x, z]) => [x + r.at[0], z + r.at[2]] as Vec2),
    half: halfOf(String((r.inputs.osm as Record<string, string>).highway)),
  }));
  // A patch is its outline, or the union of its pieces.
  const patches = placements.filter((p) => p.domain === 'junctions').map((j) => {
    const l = j.inputs.junction as Layout;
    const shift = (r: Vec2[]) => r.map(([x, z]) => [x + j.at[0], z + j.at[2]] as Vec2);
    return l.pieces ? l.pieces.map(shift) : [shift(l.ring.map(([x, , z]) => [x, z] as Vec2))];
  });
  const step = 0.1;
  let gap = 0, overlap = 0;
  for (let x = centre[0] - radius; x <= centre[0] + radius; x += step)
    for (let z = centre[1] - radius; z <= centre[1] + radius; z += step) {
      const p: Vec2 = [x, z];
      const count = (q: Vec2) => after.filter((s) => inStrip(s, q)).length + patches.filter((rs) => rs.some((r) => inRing(r, q))).length;
      const n = count(p);
      // Points on a seam (a mouth, a polyline joint) count as covered when a neighbour 3 cm away is.
      const covered = n > 0 || [[0.03, 0], [-0.03, 0], [0, 0.03], [0, -0.03]].some(([dx, dz]) => count([x + dx!, z + dz!]) > 0);
      if (!covered && before.some((s) => inStrip(s, p))) gap += step * step;
      if (n >= 2) overlap += step * step;
    }
  return { placements, result, gap, overlap, layouts: placements.filter((p) => p.domain === 'junctions').map((j) => j.inputs.junction as Layout) };
}

function checkRing(l: Layout): void {
  const ring = l.ring.map(([x, , z]) => [x, z] as Vec2);
  assert.ok(isSimple(ring), 'the patch outline does not cross itself');
  assert.ok(ringArea(ring) > 0, 'the patch outline runs counter-clockwise');
}

test('junctions: corner radius by road class', () => {
  assert.equal(cornerRadius('residential'), 4);
  assert.equal(cornerRadius('service'), 4);
  assert.equal(cornerRadius('tertiary'), 6);
  assert.equal(cornerRadius('secondary'), 6);
  assert.equal(cornerRadius('primary'), 9);
});

test('junctions: T-junction, a residential street meeting a main road', () => {
  const roads = [road('e', ray([0, 0], 0, 60), 'primary'), road('w', ray([0, 0], 180, 60), 'primary'), road('n', ray([0, 0], 90, 60), 'residential')];
  const { gap, overlap, layouts, placements } = layoutAndMeasure(roads, [junction('j', [0, 0], [['e', 'start'], ['w', 'start'], ['n', 'start']])], [0, 0], 25);
  const l = layouts[0]!;
  checkRing(l);
  assert.equal(l.arms.length, 3);
  assert.deepEqual(l.corners.map((c) => c.kind).sort(), ['fillet', 'fillet', 'straight']);
  // The side street gives way; the main road does not.
  assert.equal(l.arms.find((a) => a.fid === 'n')!.giveWay, 'half');
  assert.ok(!l.arms.find((a) => a.fid === 'e')!.giveWay);
  // Main-road arms are trimmed past the side street's half-width plus the fillet.
  const e = l.arms.find((a) => a.fid === 'e')!;
  assert.ok(e.trim > halfOf('residential') + 3, `main arm trim ${e.trim}`);
  // The trimmed road starts at the mouth.
  const eRoad = placements.find((p) => p.fid === 'e')!;
  assert.ok(Math.abs((eRoad.anchor as { points: Vec2[] }).points[0]![0] - e.trim) < 0.01);
  assert.ok(gap < 0.3, `gap ${gap.toFixed(2)} m²`);
  assert.ok(overlap < 0.3, `overlap ${overlap.toFixed(2)} m²`);
});

test('junctions: X-crossing of two tertiary roads', () => {
  const roads = [0, 90, 180, 270].map((d) => road(`r${d}`, ray([0, 0], d, 50), 'tertiary'));
  const { gap, overlap, layouts } = layoutAndMeasure(roads, [junction('j', [0, 0], roads.map((r) => [r.fid, 'start']))], [0, 0], 22);
  const l = layouts[0]!;
  checkRing(l);
  assert.deepEqual(l.corners.map((c) => c.kind), ['fillet', 'fillet', 'fillet', 'fillet']);
  // Tertiary corners: 6 m kerb radius, or larger to fit the shoulder and verge.
  for (const c of l.corners) assert.ok(c.radius! >= 6 - 1e-6);
  // Shoulders and verges go round the corners (both arms have them).
  for (const c of l.corners) assert.ok(c.spec.vergeM > 0 && c.spec.shoulderM > 0);
  // All arms equal: right before left, no give-way lines.
  assert.ok(l.arms.every((a) => !a.giveWay));
  assert.ok(gap < 0.3 && overlap < 0.3, `gap ${gap.toFixed(2)}, overlap ${overlap.toFixed(2)}`);
});

test('junctions: Y with an acute angle trims the acute pair further', () => {
  const roads = [road('s', ray([0, 0], 270, 60), 'tertiary'), road('a', ray([0, 0], 75, 60), 'tertiary'), road('b', ray([0, 0], 105, 60), 'tertiary')];
  const { gap, overlap, layouts } = layoutAndMeasure(roads, [junction('j', [0, 0], roads.map((r) => [r.fid, 'start']))], [0, 0], 30);
  const l = layouts[0]!;
  checkRing(l);
  const t = Object.fromEntries(l.arms.map((a) => [a.fid, a.trim]));
  assert.ok(t.a! > t.s! && t.b! > t.s!, JSON.stringify(t));
  // The two arms 30° apart overlap until their edges part: about (half / sin 15°) out.
  assert.ok(t.a! > halfOf('tertiary') / Math.tan((15 * Math.PI) / 180), JSON.stringify(t));
  assert.ok(gap < 0.4 && overlap < 0.4, `gap ${gap.toFixed(2)}, overlap ${overlap.toFixed(2)}`);
});

test('junctions: five arms', () => {
  const roads = [0, 70, 140, 210, 290].map((d, i) => road(`r${d}`, ray([0, 0], d, 50), i % 2 ? 'residential' : 'tertiary'));
  const { gap, overlap, layouts } = layoutAndMeasure(roads, [junction('j', [0, 0], roads.map((r) => [r.fid, 'start']))], [0, 0], 25);
  const l = layouts[0]!;
  checkRing(l);
  assert.equal(l.arms.length, 5);
  assert.ok(l.fan, 'a five-arm patch is star-shaped around the node');
  assert.ok(gap < 0.4 && overlap < 0.4, `gap ${gap.toFixed(2)}, overlap ${overlap.toFixed(2)}`);
});

test('junctions: two junctions 6 m apart merge, the edge between them is absorbed', () => {
  const roads = [
    road('w', ray([0, 0], 180, 60), 'tertiary'),
    road('mid', [[0, 0], [3, 0], [6, 0]], 'tertiary'),
    road('e', ray([6, 0], 0, 60), 'tertiary'),
    road('n', ray([0, 0], 90, 60), 'residential'),
    road('s', ray([6, 0], 270, 60), 'residential'),
  ];
  const js = [junction('j1', [0, 0], [['w', 'start'], ['mid', 'start'], ['n', 'start']]), junction('j2', [6, 0], [['mid', 'end'], ['e', 'start'], ['s', 'start']])];
  const { gap, overlap, layouts, placements, result } = layoutAndMeasure(roads, js, [3, 0], 25);
  assert.equal(layouts.length, 1, 'one cluster');
  assert.ok(!placements.some((p) => p.fid === 'mid'), 'the short edge is absorbed');
  assert.ok(result.unplaced.some((u) => u.fid === 'mid'));
  assert.equal(layouts[0]!.arms.length, 4);
  checkRing(layouts[0]!);
  assert.ok(gap < 0.5 && overlap < 0.5, `gap ${gap.toFixed(2)}, overlap ${overlap.toFixed(2)}`);
});

test('junctions: junctions far apart stay apart and share the edge', () => {
  const roads = [
    road('w', ray([0, 0], 180, 60), 'tertiary'),
    road('mid', ray([0, 0], 0, 40), 'tertiary'),
    road('e', ray([40, 0], 0, 60), 'tertiary'),
    road('n', ray([0, 0], 90, 60), 'residential'),
    road('s', ray([40, 0], 270, 60), 'residential'),
  ];
  const js = [junction('j1', [0, 0], [['w', 'start'], ['mid', 'start'], ['n', 'start']]), junction('j2', [40, 0], [['mid', 'end'], ['e', 'start'], ['s', 'start']])];
  const { layouts, placements } = layoutAndMeasure(roads, js, [20, 0], 10);
  assert.equal(layouts.length, 2);
  const mid = placements.find((p) => p.fid === 'mid')!;
  assert.deepEqual(mid.inputs.trimM, [layouts[0]!.arms.find((a) => a.fid === 'mid')!.trim, layouts[1]!.arms.find((a) => a.fid === 'mid')!.trim]);
});

test('junctions: verges of parallel dual carriageways are clipped where they meet the other carriageway', () => {
  // Two tertiary carriageways 7 m apart: shoulder 0.49 + verge 1.5 m would reach 2 m into the gap of 1.4 m.
  const a = road('a', ray([-40, 3.5], 0, 80), 'tertiary', { oneway: 'yes' });
  const b = road('b', ray([40, -3.5], 180, 80), 'tertiary', { oneway: 'yes' });
  const placements = [a, b];
  layoutJunctions(placements, lookup);
  for (const r of placements) {
    const reach = r.inputs.sideReach as { left?: Array<[number, number, number]>; right?: Array<[number, number, number]> };
    assert.ok(reach, `${r.fid} is clipped`);
    // Running east at z = 3.5 (south of b), the left side faces b; running west at z = −3.5, the left faces a too.
    assert.ok(reach.left && reach.left.every(([, , w]) => w <= 7 - 2 * halfOf('tertiary') - 0.1), JSON.stringify(reach));
    assert.ok(!reach.right, 'the outer side keeps its verge');
  }
});

test('junctions: side elements stay off a junction patch and off other carriageways', () => {
  // A service road ending 1 m from a main road without a shared node.
  const main = road('m', ray([-40, 0], 0, 80), 'primary');
  const spur = road('s', ray([0, -(halfOf('primary') + 1)], 90, 40), 'service');
  const placements = [main, spur];
  layoutJunctions(placements, lookup);
  const reach = spur.inputs.sideReach as { left?: Array<[number, number, number]>; right?: Array<[number, number, number]> } | undefined;
  // The spur runs north away from the main road: its sides near the start stay clear of the main carriageway.
  assert.ok(!reach || [...(reach.left ?? []), ...(reach.right ?? [])].every(([s0, , w]) => s0 > 0 || w >= 0));
  // The main road's left (north) side is cut where the spur's carriageway lies.
  const m = main.inputs.sideReach as { left?: Array<[number, number, number]> };
  assert.ok(m?.left?.some(([s0, s1, w]) => s0 < 40 && s1 > 40 && w < 1), JSON.stringify(m));
});

test('junctions: the patch surface follows the arms on a slope', () => {
  // A T on a hillside: the through road level along the contour, the stem dropping 12 % downhill.
  const through = road('t', [...ray([0, 0], 180, 40)].reverse().concat(ray([0, 0], 0, 40).slice(1)), 'tertiary');
  const stem = road('s', ray([0, 0], 270, 40), 'residential');
  stem.heights = (stem.anchor as { points: Vec2[] }).points.map(([, z]) => -0.12 * z);
  const mid = (through.anchor as { points: Vec2[] }).points.findIndex(([x]) => Math.abs(x) < 1e-6);
  const roads = [road('w', (through.anchor as { points: Vec2[] }).points.slice(0, mid + 1).reverse(), 'tertiary'), road('e', (through.anchor as { points: Vec2[] }).points.slice(mid), 'tertiary'), stem];
  const { gap, overlap, layouts } = layoutAndMeasure(roads, [junction('j', [0, 0], [['w', 'start'], ['e', 'start'], ['s', 'start']])], [0, 0], 25);
  const l = layouts[0]!;
  assert.ok(gap < 0.4 && overlap < 0.4, `gap ${gap.toFixed(2)}, overlap ${overlap.toFixed(2)}`);
  // At each mouth the grid gives the arm's own height; along the through road the patch stays level.
  for (const a of l.arms) assert.ok(Math.abs(gridHeight(l.grid, a.mouth[0], a.mouth[2]) - a.mouth[1]) < 0.03, JSON.stringify(a));
  const half = halfOf('tertiary');
  for (const x of [-6, -3, 0, 3, 6]) assert.ok(Math.abs(gridHeight(l.grid, x, -half + 0.3)) < 0.05, `level at x ${x}`);
  // Down the stem the patch drops with it.
  const s = l.arms.find((a) => a.fid === 's')!;
  assert.ok(s.mouth[1] < -0.3, JSON.stringify(s));
});

test('junctions: a cluster that would spread into a square becomes the union of its carriageways', () => {
  // Three T junctions 9 m apart round a small block: their outline would cover the block.
  const roads = [
    road('ab', [[0, 0], [9, 0]], 'residential'),
    road('bc', [[9, 0], [4.5, -8]], 'residential'),
    road('ca', [[4.5, -8], [0, 0]], 'residential'),
    road('a', ray([0, 0], 210, 40), 'residential'),
    road('b', ray([9, 0], 330, 40), 'residential'),
    road('c', ray([4.5, -8], 90, 40), 'residential'),
  ];
  const js = [
    junction('ja', [0, 0], [['ab', 'start'], ['ca', 'end'], ['a', 'start']]),
    junction('jb', [9, 0], [['ab', 'end'], ['bc', 'start'], ['b', 'start']]),
    junction('jc', [4.5, -8], [['bc', 'end'], ['ca', 'start'], ['c', 'start']]),
  ];
  const { gap, layouts } = layoutAndMeasure(roads, js, [4.5, -3], 20);
  assert.equal(layouts.length, 1, 'one merged patch');
  const l = layouts[0]!;
  assert.ok(l.union && l.pieces?.length, 'a merged cluster is the union of its pieces');
  assert.ok(gap < 0.6, `gap ${gap.toFixed(2)}`);
  // Nothing of the patch beyond the carriageways and their corners: 12 m south of the block (pieces are relative to the mean of the nodes), open ground.
  assert.ok(!l.pieces!.some((r) => inRing(r, [0, 12 + 8 / 3])), 'south of the block stays open');
});

test('junctions: the patch mesh covers the outline, or the union of the pieces, cut into cells', () => {
  const triArea = (ts: Array<[Vec2, Vec2, Vec2]>) => ts.reduce((s, [a, b, c]) => s + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2, 0);
  // An L-shaped outline (concave), 3 × 1 + 1 × 2 = 5 m² … scaled by 3.3 m.
  const k = 3.3;
  const L: Vec2[] = [[0, 0], [3, 0], [3, 1], [1, 1], [1, 3], [0, 3]].map(([x, z]) => [x! * k, z! * k] as Vec2);
  const exact = triArea(patchTriangles(L, null, 1));
  assert.ok(Math.abs(exact - 5 * k * k) < 1e-6, `ring ${exact}`);
  // Two overlapping squares 4 × 4, offset by 2: union 28 m².
  const sq = (x: number, z: number): Vec2[] => [[x, z], [x + 4, z], [x + 4, z + 4], [x, z + 4]];
  const u = triArea(patchTriangles(null, [sq(0.3, 0.3), sq(2.3, 2.3)], 1));
  assert.ok(Math.abs(u - 28) < 0.3, `union ${u}`);
});
