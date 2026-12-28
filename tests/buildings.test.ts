/**
 * Buildings domain checks (docs/domains/buildings.md):
 * - the shared IDs exist and every GPT chapter 08 entry has a type;
 * - the generator fits rectangular and L-shaped shells: nothing beyond the eaves and the kit
 *   allowance, openings inside their wall segment and below the roof;
 * - the rules reach every type and end in the fallback;
 * - colours (palette slots) depend on the object seed only, not on the shell, LOD or inputs;
 * - triangle budgets per level of detail.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { LODS, type Anchor, type Lod } from '../core/generator.ts';
import { disposeGeometries } from '../core/geometry.ts';
import { measure } from '../core/registry.ts';
import { decide, type Condition, type RuleTable } from '../core/rules.ts';
import { nodeBuilder, readRules } from '../scripts/node-catalogue.ts';
import { distanceToRing, pointInPolygon } from '../generators/buildings/polygon.ts';
import { readSpec } from '../generators/buildings/spec.ts';

const builder = await nodeBuilder();
const catalogue = builder.catalogue;
const table = readRules().find((t) => t.domain === 'buildings') as RuleTable;
const types = catalogue.list('assets/buildings').filter((e) => !e.abstract && e.kind === 'building');

const SHARED = [
  'assets/buildings/engadin/engadin-house',
  'assets/buildings/agriculture/timber-barn',
  'assets/buildings/agriculture/field-hay-barn',
  'assets/buildings/public/village-church',
  'assets/buildings/public/wayside-chapel',
  'assets/buildings/public/railway-station',
  'assets/buildings/public/village-inn',
  'assets/buildings/generic/fallback',
];

/** GPT chapter 08 catalogue entries (v3.11); each must be the origin of at least one type. */
const GPT_ENTRIES = 84;

type V2 = [number, number];
/** Map coordinates (x east, y north) to anchor coordinates (x east, z south), centred. */
const ring = (pts: V2[], cx: number, cn: number): V2[] => pts.map(([x, n]) => [x - cx, -(n - cn)]);
const RECT = ring([[0, 0], [12, 0], [12, 9], [0, 9]], 6, 4.5);
const L_SHAPE = ring([[0, 0], [14, 0], [14, 6], [6, 6], [6, 12], [0, 12]], 7, 6);

const anchorOf = (footprint: V2[], eaveM: number, ridgeM: number, roof: 'gable' | 'hip' | 'flat', ridgeAngle = 0): Anchor => ({
  type: 'building',
  footprint,
  eaveM,
  ridgeM,
  roof,
  ridgeAngle,
});

function vertices(object: THREE.Object3D): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  object.updateMatrixWorld(true);
  object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute('position');
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) out.push(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).clone());
  });
  return out;
}

/** Largest overhang a type can pick. */
const maxOverhang = (id: string) => {
  const o = readSpec(catalogue.get(id)!).roof.overhangM;
  return Array.isArray(o) ? Math.max(...o) : o;
};

/** Projecting kit (balconies, galleries, stairs, canopies, bay windows) may stand this far out. */
const KIT_ALLOWANCE = 2.0;
/** Chimneys, crosses and turrets may rise this far above the ridge. */
const HEIGHT_ALLOWANCE = 2.5;

const FIT_TYPES = [
  'assets/buildings/engadin/engadin-house',
  'assets/buildings/oberland/oberland-chalet',
  'assets/buildings/plateau/emmental-farmhouse',
  'assets/buildings/agriculture/farmhouse-with-barn',
  'assets/buildings/oldtown/arcade-house',
  'assets/buildings/city/grunderzeit-block',
  'assets/buildings/city/modern-apartments',
  'assets/buildings/public/village-church',
  'assets/buildings/public/village-inn',
  'assets/buildings/industry/industrial-hall',
  'assets/buildings/generic/fallback',
];

const SHELLS: { name: string; anchor: Anchor }[] = [
  { name: 'rectangle gable', anchor: anchorOf(RECT, 6.2, 10.5, 'gable') },
  { name: 'rectangle hip, turned', anchor: anchorOf(RECT, 6.2, 10, 'hip', Math.PI / 2) },
  { name: 'L-shape gable', anchor: anchorOf(L_SHAPE, 6.2, 10.5, 'gable') },
  { name: 'L-shape flat', anchor: anchorOf(L_SHAPE, 9, 9, 'flat') },
];

test('buildings: shared IDs exist and every GPT entry has a type', () => {
  for (const id of SHARED) assert.ok(catalogue.has(id), `${id} is missing`);
  const entries = new Set(types.map((e) => (e.origin as { entry?: string } | undefined)?.entry).filter(Boolean));
  assert.equal(entries.size, GPT_ENTRIES, `only ${entries.size} GPT entries ported`);
  for (const e of types) assert.ok(e.priority, `${e.id}: priority`);
});

for (const id of FIT_TYPES) {
  for (const { name, anchor } of SHELLS) {
    test(`buildings: ${id.split('/').pop()} fits a ${name} shell`, () => {
      const shell = anchor as Extract<Anchor, { type: 'building' }>;
      const reach = maxOverhang(id) + KIT_ALLOWANCE;
      for (const seed of [1, 7, 99]) {
        const built = builder.build(id, { seed, lod: 0, anchor });
        // GPT's model fitted to the footprint (userData.fit) or the shell generator (userData.layout).
        const layout = built.object.userData.layout as
          | { measured: boolean; walls: { index: number; len: number }[]; openings: { wall: number; u: number; w: number; top: number; kind: string }[] }
          | undefined;
        const fit = built.object.userData.fit as { measured: boolean } | undefined;
        assert.ok(layout?.measured || fit?.measured, 'built on the measured shell');
        for (const v of vertices(built.object)) {
          const p: V2 = [v.x, v.z];
          if (!pointInPolygon(p, shell.footprint)) {
            const d = distanceToRing(p, shell.footprint);
            assert.ok(d <= reach + 1e-6, `seed ${seed}: vertex ${d.toFixed(2)} m outside the footprint (allowed ${reach.toFixed(2)})`);
          }
          assert.ok(v.y <= shell.ridgeM + HEIGHT_ALLOWANCE, `seed ${seed}: vertex at ${v.y.toFixed(2)} m above the ridge (${shell.ridgeM})`);
          assert.ok(v.y >= -0.6, `seed ${seed}: vertex ${v.y.toFixed(2)} m below ground`);
        }
        for (const o of layout?.openings ?? []) {
          const wall = layout!.walls.find((w) => w.index === o.wall)!;
          assert.ok(o.u - o.w / 2 >= -1e-6 && o.u + o.w / 2 <= wall.len + 1e-6, `seed ${seed}: ${o.kind} leaves wall ${o.wall}`);
          assert.ok(o.top <= shell.ridgeM, `seed ${seed}: ${o.kind} above the ridge`);
        }
        disposeGeometries(built.object);
      }
    });
  }
}

test('buildings: a narrow irregular shell (shell generator) gets fewer bays, not overlapping windows', () => {
  // Too irregular for GPT's model (gpt/fit.ts), so the shell generator builds it.
  const narrow = anchorOf(ring([[0, 0], [5, 0], [11, 9], [6, 9]], 5.5, 4.5), 6, 8.5, 'gable');
  const built = builder.build('assets/buildings/city/villa', { seed: 3, lod: 0, anchor: narrow });
  const openings = (built.object.userData.layout as { openings: { wall: number; u: number; w: number; row: number; y: number; h: number }[] }).openings;
  for (const a of openings)
    for (const b of openings) {
      if (a === b || a.wall !== b.wall) continue;
      const overlapU = Math.min(a.u + a.w / 2, b.u + b.w / 2) - Math.max(a.u - a.w / 2, b.u - b.w / 2);
      const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      assert.ok(overlapU <= 1e-6 || overlapY <= 1e-6, 'openings overlap');
    }
  disposeGeometries(built.object);
});

test('buildings: fit quality keeps the measured shell for mid-row houses and open shared walls', () => {
  type Fit = { method: string; reason?: string };
  const fitOf = (anchor: Anchor, inputs: Record<string, unknown> = {}) => {
    const built = builder.build('assets/buildings/city/villa', { seed: 3, lod: 2, anchor, inputs });
    const fit = built.object.userData.fit as Fit;
    disposeGeometries(built.object);
    return fit;
  };
  const house = anchorOf(RECT, 6, 9, 'gable');
  assert.equal(fitOf(house).method, 'gpt', 'a free-standing rectangle gets the designed model');
  // Both 9 m gable sides shared (43 % of the perimeter): a mid-row house keeps its shell.
  const row = fitOf({ ...house, partyWalls: [1, 3] } as Anchor);
  assert.equal(row.method, 'shell');
  assert.equal(row.reason, 'shared');
  // A slanted shared wall the inscribed rectangle leaves up to 1 m away from: the gap stays closed.
  const slant = anchorOf(ring([[0, 0], [12, 0], [12, 9], [0, 10]], 6, 5), 6, 9, 'gable');
  assert.equal(fitOf(slant).method, 'gpt');
  assert.equal(fitOf({ ...slant, partyWalls: [2] } as Anchor).reason, 'party-gap');
  // Attached without listed shared walls: 95 % coverage needed.
  assert.equal(fitOf(slant, { attached: true }).method, 'shell');
});

test('buildings: palette slots depend on the seed only', () => {
  for (const id of ['assets/buildings/engadin/engadin-house', 'assets/buildings/city/villa', 'assets/buildings/agriculture/timber-barn']) {
    const reference = JSON.stringify(builder.build(id, { seed: 42, lod: 0 }).object.userData.finish);
    const variants: { anchor?: Anchor; lod: Lod; inputs?: Record<string, unknown> }[] = [
      { lod: 3 },
      { lod: 0, anchor: SHELLS[0].anchor },
      { lod: 1, anchor: SHELLS[2].anchor },
      { lod: 0, anchor: SHELLS[3].anchor, inputs: { floors: 5, year: 1990 } },
    ];
    for (const v of variants) {
      const built = builder.build(id, { seed: 42, lod: v.lod, anchor: v.anchor, inputs: v.inputs });
      assert.equal(JSON.stringify(built.object.userData.finish), reference, `${id}: colours changed with shell, LOD or inputs`);
      disposeGeometries(built.object);
    }
    const facades = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) facades.add((builder.build(id, { seed, lod: 3 }).object.userData.finish as Record<string, string>).facade);
    assert.ok(facades.size > 1, `${id}: facade colour never varies`);
  }
});

/** One input that satisfies a condition (lists: first value; ranges: the middle or the bound). */
function sample(cond: Condition): unknown {
  if (Array.isArray(cond)) return cond[0];
  if (cond && typeof cond === 'object') {
    const c = cond as { min?: number; max?: number; exists?: boolean };
    if (c.exists !== undefined) return 'yes';
    if (c.min !== undefined && c.max !== undefined) return (c.min + c.max) / 2;
    if (c.min !== undefined) return c.min;
    if (c.max !== undefined) return c.max;
  }
  return cond;
}

function exampleFor(when: Record<string, Condition>): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  for (const [path, cond] of Object.entries(when)) {
    const keys = path.split('.');
    let node = input;
    for (const k of keys.slice(0, -1)) node = (node[k] ??= {}) as Record<string, unknown>;
    node[keys[keys.length - 1]] = sample(cond);
  }
  return input;
}

test('buildings: the rules reach every type and end in the fallback', () => {
  assert.ok(table, 'rules/buildings.yaml is missing');
  const last = table.rules[table.rules.length - 1];
  assert.equal(last.when, undefined);
  assert.equal(last.then, 'assets/buildings/generic/fallback');
  const reached = new Set<string>();
  for (const rule of table.rules) {
    if (!rule.when) continue;
    const hit = decide(table, exampleFor(rule.when as Record<string, Condition>));
    if (hit) reached.add(String(hit.rule.then));
  }
  reached.add(String(last.then));
  const missing = types.map((e) => e.id).filter((id) => !reached.has(id));
  assert.deepEqual(missing, [], 'types no rule example reaches');
});

test('buildings: typical decisions', () => {
  const pick = (input: Record<string, unknown>) => String(decide(table, input)!.rule.then);
  assert.equal(pick({ use: 'house', region: 'engadin', year: 1780 }), 'assets/buildings/engadin/engadin-house');
  assert.equal(pick({ use: 'farmhouse', region: 'emmental', roof: 'hip' }), 'assets/buildings/plateau/emmental-farmhouse');
  assert.equal(pick({ use: 'church', region: 'plateau-east', year: 1700 }), 'assets/buildings/public/village-church');
  assert.equal(pick({ use: 'house', region: 'plateau-east', year: 1985 }), 'assets/buildings/city/detached-house-1970-2000');
  assert.equal(pick({ use: 'apartment', year: 1972, floors: 12 }), 'assets/buildings/city/estate-high-rise');
  assert.equal(pick({ use: 'barn' }), 'assets/buildings/agriculture/timber-barn');
  assert.equal(pick({}), 'assets/buildings/generic/fallback');
});

/** Triangle budgets (max over seeds) per LOD: showroom envelopes of ordinary houses. */
// LOD 0–2 of GPT types are GPT's own near, mid and far meshes (gpt/model.ts).
const HOUSE_BUDGET = [30000, 10000, 3000, 80];
const HOUSES = types.filter((e) => ['house', 'farmhouse', 'barn', 'hut'].some((u) => (e.use as string[] | undefined)?.includes(u)));

test('buildings: houses stay within the triangle budget', () => {
  assert.ok(HOUSES.length > 20);
  for (const entry of HOUSES) {
    for (const seed of [1, 2, 3]) {
      for (const lod of LODS) {
        const built = builder.build(entry.id, { seed, lod });
        const { triangles } = measure(built.object);
        assert.ok(triangles <= HOUSE_BUDGET[lod], `${entry.id} seed ${seed} LOD ${lod}: ${triangles} triangles`);
        disposeGeometries(built.object);
      }
    }
  }
});

test('buildings: building parts stay within the part budget', () => {
  for (const entry of catalogue.list('parts/building')) {
    const built = builder.build(entry.id, { seed: 5, lod: 0 });
    const { triangles } = measure(built.object);
    // The part showroom includes a sample wall patch (a few dozen triangles).
    assert.ok(triangles <= 560, `${entry.id}: ${triangles} triangles`);
    disposeGeometries(built.object);
  }
});
