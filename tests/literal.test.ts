/**
 * Building study, variant C (generators/buildings/literal.ts): a measured mesh dressed by the
 * rules. A gable house as swissBUILDINGS3D has it (walls reaching below the ground, two roof
 * planes) gets its walls back as walls, openings cut into them below the roof line, and a roof
 * that stays on the measured planes apart from the eave overhang.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import type { Anchor } from '../core/generator.ts';
import { nodeBuilder } from '../scripts/node-catalogue.ts';
import { setLiteralGround, setLiteralMesh, SILL_M, type LiteralGround } from '../generators/buildings/literal.ts';
import { planeBasis } from '../generators/buildings/literal-faces.ts';
import { at } from '../generators/buildings/mesh.ts';
import type { Wall } from '../generators/buildings/shell.ts';
import { Grid, openEdges } from '../scripts/building-gaps.ts';

const builder = await nodeBuilder();
type P = [number, number, number];

/** Triangles of a polygon (fan) turned to face `out`. */
function face(tris: number[], pts: P[], out: P): void {
  for (let i = 1; i + 1 < pts.length; i++) {
    let a = pts[0]!, b = pts[i]!, c = pts[i + 1]!;
    const n = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)).cross(new THREE.Vector3(...c).sub(new THREE.Vector3(...a)));
    if (n.dot(new THREE.Vector3(...out)) < 0) [b, c] = [c, b];
    tris.push(...a, ...b, ...c);
  }
}

/** A 12 m × 9 m gable house, eaves at 6 m, ridge (along x) at 9 m, walls from 2 m underground. */
function gableHouse(): Float32Array {
  const t: number[] = [];
  const B = -2, E = 6, R = 9, X = 6, Z = 4.5;
  face(t, [[-X, B, Z], [X, B, Z], [X, E, Z], [-X, E, Z]], [0, 0, 1]);
  face(t, [[-X, B, -Z], [X, B, -Z], [X, E, -Z], [-X, E, -Z]], [0, 0, -1]);
  for (const s of [-1, 1]) face(t, [[s * X, B, -Z], [s * X, B, Z], [s * X, E, Z], [s * X, R, 0], [s * X, E, -Z]], [s, 0, 0]);
  face(t, [[-X, E, Z], [X, E, Z], [X, R, 0], [-X, R, 0]], [0, 1, 1]);
  face(t, [[-X, E, -Z], [X, E, -Z], [X, R, 0], [-X, R, 0]], [0, 1, -1]);
  return new Float32Array(t);
}

const anchor: Anchor = { type: 'building', footprint: [[-6, 4.5], [6, 4.5], [6, -4.5], [-6, -4.5]], eaveM: 6, ridgeM: 9, roof: 'gable', ridgeAngle: 0 };

test('literal mesh: walls come back as walls with openings, the roof stays on its planes', () => {
  setLiteralMesh('test:gable', gableHouse());
  const built = builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literal: 'test:gable', frontBearingDeg: 180 } });
  const fit = built.object.userData.fit as { method: string; walls: number; openings: number };
  assert.equal(fit.method, 'literal');
  assert.equal(fit.walls, 4);
  assert.ok(fit.openings >= 8, `openings ${fit.openings}`);
  const walls = built.object.userData.literalWalls as Array<{ len: number; raised: boolean; role: string }>;
  assert.ok(walls.every((w) => !w.raised));
  assert.equal(walls.filter((w) => w.role === 'front').length, 1);
  // Nothing beyond the footprint grown by the overhang and the kit allowance; nothing above the
  // ridge but chimneys.
  const box = new THREE.Box3().setFromObject(built.object);
  assert.ok(box.max.x < 6 + 2 && box.min.x > -6 - 2 && box.max.z < 4.5 + 2.2 && box.min.z > -4.5 - 2.2, JSON.stringify(box));
  assert.ok(box.max.y < 9 + 2.5);
});

test('literal mesh: the study switch keeps the game path unchanged without it', () => {
  const plain = builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: {} });
  assert.notEqual((plain.object.userData.fit as { method?: string } | undefined)?.method, 'literal');
  const shell = builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: { study: 'shell' } });
  assert.equal((shell.object.userData.fit as { method: string }).method, 'shell');
});

test('literal mesh: a building without a measured mesh is the generated building (A), not the shell', () => {
  const plain = builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: {} });
  const none = builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literal: 'test:no-such-mesh', literalStage: '3d' } });
  assert.deepEqual(none.object.userData.fit, plain.object.userData.fit);
  assert.equal(trianglesOfObject(none.object).keys.length, trianglesOfObject(plain.object).keys.length);
});

/** All triangles of a built object, world positions, each as a sorted key of its corners (mm). */
function trianglesOfObject(o: THREE.Object3D): { keys: string[]; area: number } {
  const keys: string[] = [];
  let area = 0;
  o.updateMatrixWorld(true);
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const pos = g.getAttribute('position');
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i + 2 < pos.count; i += 3) {
      for (let k = 0; k < 3; k++) v[k]!.fromBufferAttribute(pos, i + k).applyMatrix4(m.matrixWorld);
      area += new THREE.Vector3().subVectors(v[1]!, v[0]!).cross(new THREE.Vector3().subVectors(v[2]!, v[0]!)).length() / 2;
      keys.push(v.map((p) => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)},${Math.round(p.z * 1000)}`).sort().join(' '));
    }
  });
  return { keys, area };
}

function trianglesOfMesh(t: Float32Array): { keys: string[]; area: number } {
  const keys: string[] = [];
  let area = 0;
  for (let i = 0; i + 8 < t.length; i += 9) {
    const v = [0, 1, 2].map((k) => new THREE.Vector3(t[i + 3 * k]!, t[i + 3 * k + 1]!, t[i + 3 * k + 2]!));
    area += new THREE.Vector3().subVectors(v[1]!, v[0]!).cross(new THREE.Vector3().subVectors(v[2]!, v[0]!)).length() / 2;
    keys.push(v.map((p) => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)},${Math.round(p.z * 1000)}`).sort().join(' '));
  }
  return { keys, area };
}

test('literal mesh, stage 1: the measured triangles exactly, nothing dropped, moved or added', () => {
  const mesh = gableHouse();
  setLiteralMesh('test:exact', mesh);
  const built = builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literalStage: 'exact', literal: 'test:exact', frontBearingDeg: 180 } });
  assert.equal((built.object.userData.fit as { stage: string }).stage, 'exact');
  const a = trianglesOfMesh(mesh), b = trianglesOfObject(built.object);
  assert.deepEqual([...b.keys].sort(), [...a.keys].sort());
});

test('literal mesh, stages 1 and 2: a mesh storing every face twice is drawn with each face once', () => {
  const one = gableHouse();
  const twice = new Float32Array(one.length * 2);
  twice.set(one);
  twice.set(one, one.length);
  for (const stage of ['exact', 'texture']) {
    setLiteralMesh(`test:twice-${stage}`, twice);
    const built = builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literalStage: stage, literal: `test:twice-${stage}`, frontBearingDeg: 180 } });
    const a = trianglesOfMesh(one), b = trianglesOfObject(built.object);
    assert.ok(Math.abs(a.area - b.area) < 0.01, `${stage}: area ${a.area} vs ${b.area}`);
  }
});

test('literal mesh, stage 2: the exact faces with the openings as flat regions, the same surface', () => {
  const mesh = gableHouse();
  setLiteralMesh('test:texture', mesh);
  const built = builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literal: 'test:texture', frontBearingDeg: 180 } });
  const fit = built.object.userData.fit as { stage: string; openings: number; plainWalls: number };
  assert.equal(fit.stage, 'texture');
  assert.equal(fit.plainWalls, 0);
  assert.ok(fit.openings >= 8, `openings ${fit.openings}`);
  // Windows and doors are regions of the wall, not holes and not parts: the surface is the
  // measured one, to the square centimetre, and nothing lies off it.
  const a = trianglesOfMesh(mesh), b = trianglesOfObject(built.object);
  assert.ok(Math.abs(a.area - b.area) < 0.01, `area ${a.area} vs ${b.area}`);
  const box = new THREE.Box3().setFromObject(built.object);
  assert.ok(box.max.x <= 6 + 1e-3 && box.min.x >= -6 - 1e-3 && box.max.z <= 4.5 + 1e-3 && box.min.z >= -4.5 - 1e-3 && box.max.y <= 9 + 1e-3 && box.min.y >= -2 - 1e-3, JSON.stringify(box));
});

test('literal mesh, stage 2: a facade split into pieces gets its windows across the seams', () => {
  // The gable house with its south wall in three separate pieces, 4 cm apart (as the mesh splits facades).
  const t: number[] = [];
  const B = -2, E = 6, R = 9, X = 6, Z = 4.5;
  for (const [x0, x1] of [[-X, -2.02], [-1.98, 1.98], [2.02, X]] as Array<[number, number]>) face(t, [[x0, B, Z], [x1, B, Z], [x1, E, Z], [x0, E, Z]], [0, 0, 1]);
  face(t, [[-X, B, -Z], [X, B, -Z], [X, E, -Z], [-X, E, -Z]], [0, 0, -1]);
  for (const s of [-1, 1]) face(t, [[s * X, B, -Z], [s * X, B, Z], [s * X, E, Z], [s * X, R, 0], [s * X, E, -Z]], [s, 0, 0]);
  face(t, [[-X, E, Z], [X, E, Z], [X, R, 0], [-X, R, 0]], [0, 1, 1]);
  face(t, [[-X, E, -Z], [X, E, -Z], [X, R, 0], [-X, R, 0]], [0, 1, -1]);
  const mesh = new Float32Array(t);
  setLiteralMesh('test:split', mesh);
  const built = builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literal: 'test:split', frontBearingDeg: 180 } });
  const fit = built.object.userData.fit as { walls: number };
  assert.equal(fit.walls, 4, 'the three pieces are one facade');
  const south = (built.object.userData.literalOpenings as Array<{ kind: string; x: number; z: number; w: number }>).filter((o) => Math.abs(o.z - Z) < 0.1);
  const north = (built.object.userData.literalOpenings as Array<{ kind: string; x: number; z: number; w: number }>).filter((o) => Math.abs(o.z + Z) < 0.1);
  assert.ok(south.length >= north.length - 1 && south.length >= 4, `south ${south.length}, north ${north.length}`);
  // Openings may lie over the seams; the surface stays the measured one (nothing on the seams).
  const a = trianglesOfMesh(mesh), b = trianglesOfObject(built.object);
  assert.ok(Math.abs(a.area - b.area) < 0.01, `area ${a.area} vs ${b.area}`);
  const box = new THREE.Box3().setFromObject(built.object);
  assert.ok(box.max.z <= Z + 1e-3, JSON.stringify(box.max));
});

/** A flat-roofed box: walls from B to the top E, x in ±X, z in ±Z. */
function flatBox(t: number[], X: number, Z: number, B: number, E: number): void {
  face(t, [[-X, B, Z], [X, B, Z], [X, E, Z], [-X, E, Z]], [0, 0, 1]);
  face(t, [[-X, B, -Z], [X, B, -Z], [X, E, -Z], [-X, E, -Z]], [0, 0, -1]);
  for (const s of [-1, 1]) face(t, [[s * X, B, -Z], [s * X, B, Z], [s * X, E, Z], [s * X, E, -Z]], [s, 0, 0]);
  face(t, [[-X, E, -Z], [X, E, -Z], [X, E, Z], [-X, E, Z]], [0, 1, 0]);
}

type Opening = { kind: string; x: number; y: number; z: number; u: number; w: number; h: number; wall: number; cut?: boolean };

test('literal mesh, stage 2: storeys come from the measured main eave, not the lowest eave', () => {
  // A 12 m flat-roofed block; the footprint data says eave 4.5 m (a low annex) and 6 floors.
  const t: number[] = [];
  flatBox(t, 6, 4.5, -1, 12);
  setLiteralMesh('test:storeys', new Float32Array(t));
  const low: Anchor = { ...anchor, eaveM: 4.5, ridgeM: 12, roof: 'flat' };
  const built = builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor: low, inputs: { study: 'mesh', literal: 'test:storeys', floors: 6, frontBearingDeg: 180 } });
  const fit = built.object.userData.fit as { storeys: { eave: number; floors: number; storey: number } };
  assert.ok(Math.abs(fit.storeys.eave - 12) < 0.05, JSON.stringify(fit.storeys));
  // Full-height storeys (the 6 are not squeezed into the low eave); windows reach the upper floors.
  assert.ok(fit.storeys.storey >= 2.5 && fit.storeys.floors <= 5, JSON.stringify(fit.storeys));
  const wins = (built.object.userData.literalOpenings as Opening[]).filter((o) => o.kind === 'window');
  const rows = [...new Set(wins.map((o) => o.y))].sort((a, b) => a - b);
  assert.ok(rows.length >= 3 && rows[rows.length - 1]! > 7, `rows ${rows}`);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i]! - rows[i - 1]! >= 2.4, `rows ${rows}`);
});

test('literal mesh, stage 2: a window under a lower roof line is shortened to fit, not dropped', () => {
  // A 9 m block whose front right half stops at a lower roof (the upper part set back 2 m): the
  // front facade is one wall with a stepped top line.
  const X = 6, Z = 4.5, E = 9;
  let clipped = 0;
  for (let k = 0; k <= 30; k++) {
    const E2 = 3 + k * 0.1;
    const t: number[] = [];
    face(t, [[-X, -1, Z], [0, -1, Z], [0, E, Z], [-X, E, Z]], [0, 0, 1]);
    face(t, [[0, -1, Z], [X, -1, Z], [X, E2, Z], [0, E2, Z]], [0, 0, 1]);
    face(t, [[0, E2, Z - 2], [X, E2, Z - 2], [X, E, Z - 2], [0, E, Z - 2]], [0, 0, 1]);
    face(t, [[0, E2, Z], [X, E2, Z], [X, E2, Z - 2], [0, E2, Z - 2]], [0, 1, 0]);
    face(t, [[-X, -1, -Z], [X, -1, -Z], [X, E, -Z], [-X, E, -Z]], [0, 0, -1]);
    for (const s of [-1, 1]) face(t, [[s * X, -1, -Z], [s * X, -1, Z], [s * X, s < 0 ? E : E2, Z], [s * X, E, -Z]], [s, 0, 0]);
    face(t, [[-X, E, -Z], [X, E, -Z], [X, E, Z - 2], [0, E, Z - 2], [0, E, Z], [-X, E, Z]], [0, 1, 0]);
    setLiteralMesh(`test:clip${k}`, new Float32Array(t));
    const built = builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor: { ...anchor, roof: 'flat', eaveM: E2, ridgeM: E }, inputs: { study: 'mesh', literal: `test:clip${k}`, frontBearingDeg: 180 } });
    const wins = (built.object.userData.literalOpenings as Opening[]).filter((o) => o.kind === 'window' && Math.abs(o.z - Z) < 0.05);
    const full = Math.max(...wins.map((o) => o.h));
    for (const o of wins) {
      const top = o.x > 0 ? E2 : E;
      // Under the measured top line, at least CLIP_MIN_M tall.
      assert.ok(o.y + o.h <= top - 0.15 + 1e-6 && o.h >= 0.6 - 1e-6, `E2 ${E2.toFixed(1)}: ${JSON.stringify(o)}`);
      if (o.x > 0 && o.h < full - 0.05) clipped++;
    }
  }
  assert.ok(clipped > 0, 'some windows under the lower roof line are shortened');
});

test('literal mesh, stage 2: a glass type gets a curtain wall grid on the exact faces', () => {
  const t: number[] = [];
  flatBox(t, 9, 6, -1, 14);
  const mesh = new Float32Array(t);
  setLiteralMesh('test:curtain', mesh);
  const box: Anchor = { type: 'building', footprint: [[-9, 6], [9, 6], [9, -6], [-9, -6]], eaveM: 14, ridgeM: 14, roof: 'flat', ridgeAngle: 0 };
  const built = builder.build('assets/buildings/city/glass-office', { seed: 1, lod: 0, anchor: box, inputs: { study: 'mesh', literal: 'test:curtain', frontBearingDeg: 180 } });
  const fit = built.object.userData.fit as { curtainWalls: number; plainWalls: number; storeys: { floors: number } };
  assert.equal(fit.curtainWalls, 4);
  assert.equal(fit.plainWalls, 0);
  // Panes, mullions/transoms and spandrels: at least three wall materials besides the roof.
  const mats = new Set<string>();
  built.object.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.isMesh) for (const x of [m.material].flat()) mats.add(x.uuid);
  });
  assert.ok(mats.size >= 4, `materials ${mats.size}`);
  // Flat texture only: the same surface, nothing off it.
  const a = trianglesOfMesh(mesh), b = trianglesOfObject(built.object);
  assert.ok(Math.abs(a.area - b.area) < 0.01, `area ${a.area} vs ${b.area}`);
  const bb = new THREE.Box3().setFromObject(built.object);
  assert.ok(bb.max.x <= 9 + 1e-3 && bb.min.x >= -9 - 1e-3 && bb.max.z <= 6 + 1e-3 && bb.min.z >= -6 - 1e-3 && bb.max.y <= 14 + 1e-3, JSON.stringify(bb));
  // The same grid at LOD 2 is plain glass.
  const far = builder.build('assets/buildings/city/glass-office', { seed: 1, lod: 2, anchor: box, inputs: { study: 'mesh', literal: 'test:curtain', frontBearingDeg: 180 } });
  assert.equal((far.object.userData.fit as { curtainWalls: number }).curtainWalls, 0);
});

/** Depth behind the south face (z = 4.5) of the first thing a ray from outside meets at (x, y). */
function depthAt(o: THREE.Object3D, x: number, y: number): number | undefined {
  o.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 4.5 + 1), new THREE.Vector3(0, 0, -1), 0, 20);
  const hit = ray.intersectObject(o, true)[0];
  return hit ? hit.distance - 1 : undefined;
}

type Fit3 = { stage: string; openings3d: number; flatOpenings: number; flowerBoxes: number; balconies: number };

test('literal mesh, stage 3: windows are holes with reveals and recessed glass; no open edge added', () => {
  const mesh = gableHouse();
  setLiteralMesh('test:detail', mesh);
  const build = (stage: string, lod: 0 | 1 = 0): THREE.Object3D => builder.build('assets/buildings/public/village-inn', { seed: 1, lod, anchor, inputs: { study: 'mesh', literalStage: stage, literal: 'test:detail', frontBearingDeg: 180, debugEnvelope: true } }).object;
  const o = build('3d');
  const fit = o.userData.fit as Fit3;
  assert.equal(fit.stage, 'detail');
  assert.ok(fit.openings3d >= 8 && fit.flatOpenings === 0, JSON.stringify(fit));
  // Through every window on the south face: the glass stands back in the wall (no hole through it).
  const south = (o.userData.literalOpenings as Opening[]).filter((q) => q.kind === 'window' && Math.abs(q.z - 4.5) < 0.05);
  assert.ok(south.length >= 3);
  for (const q of south) {
    const d = depthAt(o, q.x + 0.1, q.y + q.h / 2);
    assert.ok(d !== undefined && d > 0.08 && d < 0.3, `window at ${q.x}: depth ${d}`);
    // Step 2 has the window on the face itself.
    assert.ok(Math.abs(depthAt(build('texture'), q.x + 0.1, q.y + q.h / 2)!) < 0.01);
  }
  // Holes, reveals, panes and parts open nothing beyond the measured mesh's own open edges.
  const input = openEdges(mesh);
  const grid = new Grid(input.boundarySegs);
  const added = openEdges(o.userData.envelope as Float32Array, new Float32Array(0), false, undefined, undefined, undefined, (p) => grid.near(p));
  assert.ok(added.addedM < 0.05, `added ${added.addedM.toFixed(2)} m`);
  // Near only: at LOD 1 the same building is step 2.
  assert.equal((build('3d', 1).userData.fit as Partial<Fit3>).openings3d, undefined);
});

test('literal mesh, stage 3: seen from behind its wall (inside, or through an open party side), no part floats', () => {
  // The gable house with its north wall missing, as a mesh leaves a party wall open.
  const all = gableHouse(), open: number[] = [];
  for (let i = 0; i < all.length; i += 9) if (![2, 5, 8].every((k) => Math.abs(all[i + k]! + 4.5) < 1e-6)) open.push(...all.slice(i, i + 9));
  setLiteralMesh('test:open-side', new Float32Array(open));
  const o = builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literalStage: '3d', literal: 'test:open-side', frontBearingDeg: 180 } }).object;
  o.updateMatrixWorld(true);
  const south = (o.userData.literalOpenings as Opening[]).filter((q) => q.cut && Math.abs(q.z - 4.5) < 0.05);
  assert.ok(south.length >= 3, `${south.length} cut openings on the south face`);
  // From outside the open north side, through the house, at what is attached to the south wall's
  // outside around each opening (sill, hood, surrounds): the wall must stop every ray first. The
  // raycaster sees what the renderer draws: one-sided faces only from their front.
  const ray = new THREE.Raycaster();
  for (const q of south) {
    for (const [dx, y] of [[0, q.y - 0.06], [0, q.y + q.h + 0.08], [-(q.w / 2 + 0.12), q.y + q.h / 2], [q.w / 2 + 0.12, q.y + q.h / 2]] as const) {
      const from = new THREE.Vector3(q.x + dx, y, -10), to = new THREE.Vector3(q.x + dx, y, 4.5 + 0.1);
      ray.set(from, to.clone().sub(from).normalize());
      ray.far = from.distanceTo(to);
      const hit = ray.intersectObject(o, true)[0];
      assert.ok(hit && hit.point.z <= 4.5 + 1e-3, `opening at x ${q.x}, aiming ${dx.toFixed(2)}, ${y.toFixed(2)}: first seen ${hit ? `at z ${hit.point.z.toFixed(3)} (${hit.object.parent?.name})` : 'nothing'}`);
    }
  }
  // The lining casts no shadow of its own.
  const lining = o.getObjectByName('osw-lining');
  assert.ok(lining);
  lining.traverse((m) => assert.ok(!(m as THREE.Mesh).isMesh || (m.userData.castShadow === false && !(m as THREE.Mesh).castShadow)));
});

test('literal mesh, stage 3: no hole where another face meets the facade; the window stays flat', () => {
  const build = (key: string, mesh: Float32Array) => {
    setLiteralMesh(key, mesh);
    return builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literalStage: '3d', literal: key, frontBearingDeg: 180, debugEnvelope: true } }).object;
  };
  const plain = build('test:fin0', gableHouse());
  const q = (plain.userData.literalOpenings as Opening[]).find((w) => w.kind === 'window' && Math.abs(w.z - 4.5) < 0.05)!;
  // A fin wall (as an abutting wing has) meeting the south face through the middle of that window.
  const t = Array.from(gableHouse());
  for (const s of [-1, 1]) face(t, [[q.x, -2, 4.5], [q.x, -2, 5.5], [q.x, 6, 5.5], [q.x, 6, 4.5]], [s, 0, 0]);
  const finned = build('test:fin1', new Float32Array(t));
  const fit = finned.userData.fit as Fit3, fit0 = plain.userData.fit as Fit3;
  assert.ok(fit.flatOpenings > fit0.flatOpenings, `${JSON.stringify(fit0)} → ${JSON.stringify(fit)}`);
  // The window at the fin is flat on the face (no recess), and nothing opens.
  assert.ok(Math.abs(depthAt(finned, q.x - 0.15, q.y + q.h / 2)!) < 0.02);
  const grid = new Grid(openEdges(new Float32Array(t)).boundarySegs);
  const added = openEdges(finned.userData.envelope as Float32Array, new Float32Array(0), false, undefined, undefined, undefined, (p) => grid.near(p));
  assert.ok(added.addedM < 0.05, `added ${added.addedM.toFixed(2)} m`);
});

test('literal mesh, stage 3: sills, surrounds, shutters and flower boxes come from the type', () => {
  setLiteralMesh('test:kit3', gableHouse());
  const o = builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literalStage: '3d', literal: 'test:kit3', frontBearingDeg: 180 } }).object;
  const fit = o.userData.fit as Fit3;
  assert.ok(fit.flowerBoxes > 0, JSON.stringify(fit));
  // Shutter leaves stand beside a south window, in front of the face; a sill under it.
  const q = (o.userData.literalOpenings as Opening[]).find((w) => w.kind === 'window' && Math.abs(w.z - 4.5) < 0.05)!;
  const side = depthAt(o, q.x + q.w / 2 + 0.3, q.y + q.h / 2);
  assert.ok(side !== undefined && side < -0.02, `shutter depth ${side}`);
  const sill = depthAt(o, q.x, q.y - 0.05);
  assert.ok(sill !== undefined && sill < -0.03, `sill depth ${sill}`);
});

test('literal mesh, stage 3: a balcony by the type\'s rule, only where the face carries it', () => {
  let found: Fit3 | undefined;
  for (let seed = 1; seed < 12 && !found; seed++) {
    setLiteralMesh('test:balcony', gableHouse());
    const fit = builder.build('assets/buildings/city/detached-house-1970-2000', { seed, lod: 0, anchor, inputs: { study: 'mesh', literalStage: '3d', literal: 'test:balcony', frontBearingDeg: 180 } }).object.userData.fit as Fit3;
    if (fit.balconies > 0) found = fit;
  }
  assert.ok(found, 'some seed draws the balcony (chance 0.6)');
  // Facades with a 1.5 m gap in the middle of every wall: no balcony bridges it.
  const t: number[] = [];
  const B = -2, E = 6, X = 6, Z = 4.5;
  for (const [x0, x1] of [[-X, -0.75], [0.75, X]] as Array<[number, number]>) face(t, [[x0, B, Z], [x1, B, Z], [x1, E, Z], [x0, E, Z]], [0, 0, 1]);
  face(t, [[-X, B, -Z], [X, B, -Z], [X, E, -Z], [-X, E, -Z]], [0, 0, -1]);
  for (const s of [-1, 1]) face(t, [[s * X, B, -Z], [s * X, B, Z], [s * X, E, Z], [s * X, 9, 0], [s * X, E, -Z]], [s, 0, 0]);
  face(t, [[-X, E, Z], [X, E, Z], [X, 9, 0], [-X, 9, 0]], [0, 1, 1]);
  face(t, [[-X, E, -Z], [X, E, -Z], [X, 9, 0], [-X, 9, 0]], [0, 1, -1]);
  for (let seed = 1; seed < 12; seed++) {
    setLiteralMesh('test:balcony-gap', new Float32Array(t));
    const o: THREE.Object3D = builder.build('assets/buildings/city/detached-house-1970-2000', { seed, lod: 0, anchor, inputs: { study: 'mesh', literalStage: '3d', literal: 'test:balcony-gap', frontBearingDeg: 180 } }).object;
    // Nothing in front of the gap: a ray through it reaches the back wall (9 m behind).
    const d = depthAt(o, 0, 4);
    assert.ok(d === undefined || d > 8, `seed ${seed}: something spans the gap at depth ${d}`);
  }
});

test('literal mesh, stage 3: a shop POI is a glazed shop front cut into the ground storey', () => {
  setLiteralMesh('test:shop3', gableHouse());
  const o = builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literalStage: '3d', literal: 'test:shop3', frontBearingDeg: 180, shopFronts: [[2, 4.6]] } }).object;
  const shop = (o.userData.literalOpenings as Opening[]).find((q) => q.kind === 'shop');
  assert.ok(shop && Math.abs(shop.x - 2) < 0.3 && shop.y < 1.5, JSON.stringify(shop));
  const d = depthAt(o, shop.x + 0.3, shop.y + shop.h / 2);
  assert.ok(d !== undefined && d > 0.05 && d < 0.3, `shop glass depth ${d}`);
});

test('literal mesh, stage 3: the frame of a measured face is exact on one plane, none on a bend', () => {
  const wall = { a: [0, 0], dir: [1, 0], out: [0, 1], basis: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } } as unknown as Wall;
  // A face leaning out 2 cm per metre of height and set 3 cm in front of the wall frame.
  const z = (y: number) => 0.03 + 0.02 * y;
  const tri = (pts: Array<[number, number]>) => pts.map(([u, y]) => [u, y, z(y)] as [number, number, number]) as [[number, number, number], [number, number, number], [number, number, number]];
  const tris = [tri([[0, 0], [4, 0], [4, 4]]), tri([[0, 0], [4, 4], [0, 4]])];
  const b = planeBasis(wall, tris, [[1, 1], [2, 1], [2, 2], [1, 2]], [0.3, 0.3], 0.005)!;
  for (const [u, y] of [[1, 1], [2, 1.5], [1.5, 2]] as Array<[number, number]>) {
    const p = at(b, u, y, 0);
    assert.ok(Math.abs(p[0] - u) < 1e-9 && Math.abs(p[1] - y) < 1e-9 && Math.abs(p[2] - z(y)) < 1e-9, JSON.stringify(p));
  }
  // A bend of 3 cm under the region: no frame (the opening stays flat).
  const bent = [tri([[0, 0], [4, 0], [4, 4]]), [[0, 0, 0.03], [4, 4, 0.11], [0, 4, 0.14]] as [[number, number, number], [number, number, number], [number, number, number]]];
  assert.equal(planeBasis(wall, bent, [[1, 1], [2, 1], [2, 2], [1, 2]], [0.3, 0.3], 0.005), undefined);
});

/** First hit of a ray from `from` along `dir` (distance), or undefined. */
function hitAlong(o: THREE.Object3D, from: P, dir: P, far = 60): number | undefined {
  o.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(...from), new THREE.Vector3(...dir).normalize(), 0, far);
  return ray.intersectObject(o, true)[0]?.distance;
}

type Fit7 = Fit3 & { portal?: { w: number; y0: number; top: number; slot: boolean; rope: number } | 'not cut'; canopy?: number; belfries?: number; belfries3d?: number; gates3d?: number; capped?: number };

test('literal mesh, stage 3: the rope enters the station through a portal cut into the measured wall', () => {
  const mesh = gableHouse();
  setLiteralMesh('test:station', mesh);
  // A gondola line leaving south from 3.5 m in front of the south face, ropes 4 m up.
  const rope = { at: [0, 8], dir: [0, 1], y: 4, gauge: 4.9, hang: 3, width: 2, kind: 'gondola' };
  const build = (stage: string, lod: 0 | 1 = 0): THREE.Object3D => builder.build('assets/buildings/industry/cable-car-valley-station', { seed: 1, lod, anchor, inputs: { study: 'mesh', literalStage: stage, literal: 'test:station', frontBearingDeg: 180, rope, debugEnvelope: true } }).object;
  const o = build('3d');
  const fit = o.userData.fit as Fit7;
  assert.ok(fit.portal && fit.portal !== 'not cut' && fit.portal.w > 8, JSON.stringify(fit.portal));
  // Between the ropes, under the bull wheel: through the wall into the hall (step 2 hits the face 3.5 m in).
  for (const x of [0, 1.5]) {
    const d = hitAlong(o, [x, 3.3, 8], [0, 0, -1]);
    assert.ok(d === undefined || d > 3.5 + 2, `at x ${x}: hit at ${d}`);
    assert.ok(Math.abs(hitAlong(build('texture'), [x, 3.3, 8], [0, 0, -1])! - 3.5) < 0.05);
  }
  // At LOD 1 too (the rope enters at any distance).
  const f1 = build('3d', 1).userData.fit as Fit7;
  assert.ok(f1.portal && f1.portal !== 'not cut');
  // The hall closes the hole: no open edge beyond the mesh's own.
  const grid = new Grid(openEdges(mesh).boundarySegs);
  const added = openEdges(o.userData.envelope as Float32Array, new Float32Array(0), false, undefined, undefined, undefined, (p) => grid.near(p));
  assert.ok(added.addedM < 0.05, `added ${added.addedM.toFixed(2)} m`);
});

type Station8 = { variant: 'mouth' | 'frame'; kind: string; deck: number; cross: number; rope: number; wheel?: number; hood?: boolean; carrier?: string };
const station8 = (mesh: Float32Array, key: string, rope: Record<string, unknown>, a: Anchor = anchor): THREE.Object3D => {
  setLiteralMesh(key, mesh);
  return builder.build('assets/buildings/industry/cable-car-valley-station', { seed: 1, lod: 0, anchor: a, inputs: { study: 'mesh', literalStage: '3d', literal: key, frontBearingDeg: 180, rope, debugEnvelope: true } }).object;
};

test('literal mesh, stage 3 station: an open, dark hall mouth with the bull wheel, deck and a cabin inside, no glass or frame', () => {
  const rope = { at: [0, 8], dir: [0, 1], y: 4, gauge: 4.9, hang: 3, width: 2, kind: 'gondola' };
  const o = station8(gableHouse(), 'test:mouth8', rope);
  const st = (o.userData.fit as { station: Station8 }).station;
  assert.equal(st.variant, 'mouth');
  // Through the mouth, under the ropes: deep into the hall, onto dark surfaces (the hall in shadow).
  for (const x of [-1, 0.8]) {
    o.updateMatrixWorld(true);
    const h = new THREE.Raycaster(new THREE.Vector3(x, 3.3, 8), new THREE.Vector3(0, 0, -1), 0, 60).intersectObject(o, true).find((q) => q.object.name !== 'osw-carrier' && !q.object.parent?.name.includes('osw-carrier'));
    if (!h) continue;
    assert.ok(h.distance > 5.5, `hit at ${h.distance}`);
    const c = ((h.object as THREE.Mesh).material as THREE.MeshStandardMaterial).color;
    assert.ok(c.r * 0.3 + c.g * 0.59 + c.b * 0.11 < 0.3, `hall surface ${c.getHexString()}`);
  }
  // No glass, glazing bars or frame in the mouth's plane (ropes and rails pass above 3.9 m).
  const drawn = (o.userData.surfaces as { drawn: Float32Array }).drawn;
  let inMouth = 0;
  for (let i = 0; i + 8 < drawn.length; i += 9) {
    const cx = (drawn[i]! + drawn[i + 3]! + drawn[i + 6]!) / 3, cy = (drawn[i + 1]! + drawn[i + 4]! + drawn[i + 7]!) / 3, cz = (drawn[i + 2]! + drawn[i + 5]! + drawn[i + 8]!) / 3;
    if (Math.abs(cz - 4.5) < 0.12 && Math.abs(cx) < 3.5 && cy > 1.2 && cy < 3.9) inMouth++;
  }
  assert.equal(inMouth, 0);
  // The bull wheel: its rim at rope height in the hall, seen from just under the ceiling.
  const z = 8 + st.wheel!;
  const down = hitAlong(o, [2.45, 4.6, z], [0, -1, 0], 2);
  assert.ok(down !== undefined && down < 0.7, `wheel rim at ${down}`);
  // The eave 1.2 m over the mouth's head: the hood reaches out over it.
  assert.equal(st.hood, true);
  assert.ok(hitAlong(o, [0, 9, 5.6], [0, -1, 0])! < 9 - 5.4);
  // The cabin waiting on its lane is the lift's own catalogue part.
  assert.equal(st.carrier, 'parts/rail/lift-cabin-gondola');
  assert.ok(o.getObjectByName('osw-carrier'));
});

test('literal mesh, stage 3 station: no hood where the eave is far above the mouth', () => {
  const t: number[] = [];
  flatBox(t, 10, 4.5, -2, 14);
  const a: Anchor = { type: 'building', footprint: [[-10, 4.5], [10, 4.5], [10, -4.5], [-10, -4.5]], eaveM: 14, ridgeM: 14, roof: 'flat', ridgeAngle: 0 };
  const o = station8(new Float32Array(t), 'test:tall8', { at: [0, 8], dir: [0, 1], y: 4, gauge: 4.9, hang: 3, width: 2, kind: 'gondola' }, a);
  const st = (o.userData.fit as { station: Station8 }).station;
  assert.equal(st.variant, 'mouth');
  assert.equal(st.hood, false);
  assert.equal(hitAlong(o, [0, 13.5, 5.6], [0, -1, 0], 8), undefined);
});

test('literal mesh, stage 3 station: a T-bar, or a wall too short for both lanes, gets the outdoor wheel frame and no hole', () => {
  // A T-bar ending 3.5 m in front of the south face; a gondola whose mouth would be cut short by the corner.
  for (const [key, rope] of [['test:tbar8', { at: [0, 8], dir: [0, 1], y: 4, gauge: 2.9, hang: 4.1, width: 2.6, kind: 't-bar' }], ['test:corner8', { at: [4.5, 8], dir: [0, 1], y: 4, gauge: 4.9, hang: 3, width: 2, kind: 'gondola' }]] as const) {
    const o = station8(gableHouse(), key, rope);
    const st = (o.userData.fit as { station: Station8 }).station;
    assert.equal(st.variant, 'frame', key);
    // The wall stays whole behind the frame (the outline is the measured one).
    assert.ok(Math.abs(hitAlong(o, [rope.at[0], 2.5, 8], [0, 0, -1])! - 3.5) < 0.05, key);
    // The bull wheel where the lift's ropes end, its rim at rope height.
    const down = hitAlong(o, [rope.at[0] + rope.gauge / 2, 5.4, 8 + st.deck], [0, -1, 0], 3);
    assert.ok(down !== undefined && Math.abs(5.4 - down - 4.11) < 0.15, `${key}: wheel at ${down === undefined ? '-' : 5.4 - down}`);
  }
});

test('lift at a study station: the ropes end on the station deck, a cable system gets its station tower, carriers stay on the rope', () => {
  const line = (id: string, inputs: Record<string, unknown>) => builder.build(id, { seed: 1, lod: 1, anchor: { type: 'line', points: [[0, 0], [300, 0]] }, inputs: { ends: ['building', 'cut'], groundM: [0, 10, 20, 30], endRopeM: [6, null], ...inputs } }).object;
  type Sup = { s: number; y: number };
  const sups = (o: THREE.Object3D) => (o.userData.rope as { supports: Sup[] }).supports;
  // A (no wall known): the rope starts at the line's end, no extra tower.
  const a = sups(line('assets/transit/lift/aerial-tramway', {}));
  assert.equal(a[0]!.s, 0);
  assert.ok(!a.some((q) => Math.abs(q.s - 23) < 0.5));
  // Station wall 5 m out: the rope ends on the deck, half the gauge (3.55) and 1 m beyond it, at the station's height; the tower 18 m out from the wall.
  const s = sups(line('assets/transit/lift/aerial-tramway', { endWallM: [5, null] }));
  assert.ok(Math.abs(s[0]!.s - 9.55) < 1e-6 && s[0]!.y === 6, JSON.stringify(s[0]));
  assert.ok(s.some((q) => Math.abs(q.s - 23) < 1e-6), JSON.stringify(s.map((q) => q.s)));
  // A mapped pylon close enough already is that tower; a surface lift gets none.
  assert.ok(!sups(line('assets/transit/lift/aerial-tramway', { endWallM: [5, null], pylonsM: [20, 150] })).some((q) => Math.abs(q.s - 23) < 0.5));
  const tbar = sups(line('assets/transit/lift/t-bar-lift', { endWallM: [5, null] }));
  assert.ok(Math.abs(tbar[0]!.s - (5 + 1.45 + 1)) < 1e-6 && !tbar.some((q) => Math.abs(q.s - 23) < 0.5));
  // Circulating carriers turn at the rope's ends (never inside the station).
  const chair = builder.build('assets/transit/lift/chairlift', { seed: 1, lod: 1, anchor: { type: 'line', points: [[0, 0], [300, 0]] }, inputs: { ends: ['building', 'cut'], groundM: [0, 10, 20, 30], endRopeM: [4, null], endWallM: [5, null] } });
  const s0 = sups(chair.object)[0]!.s;
  for (const t of [0, 7, 33, 61]) {
    chair.update?.(t);
    for (const g of (chair.object.children[0] as THREE.Group).children.slice(1)) assert.ok(g.position.x >= s0 - 1e-6, `carrier at ${g.position.x}`);
  }
});

test('literal mesh, stage 3: a station canopy on the platform side, on the measured wall at the ground storey', () => {
  setLiteralMesh('test:rail', gableHouse());
  const o = builder.build('assets/buildings/public/railway-station', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literalStage: '3d', literal: 'test:rail', frontBearingDeg: 180, railAt: [0, 14] } }).object;
  const fit = o.userData.fit as Fit7;
  assert.ok((fit.canopy ?? 0) >= 6, JSON.stringify(fit));
  // Seen from above 1.5 m in front of the south face: the canopy, 2.5–4 m up; nothing on the north side.
  const down = hitAlong(o, [0, 20, 6], [0, -1, 0]);
  assert.ok(down !== undefined && 20 - down > 2.5 && 20 - down < 4.2, `canopy at ${down === undefined ? '-' : 20 - down}`);
  assert.equal(hitAlong(o, [0, 20, -6], [0, -1, 0]), undefined);
  // It meets the wall: right in front of the face at canopy height there is canopy.
  const y = 20 - down!;
  assert.ok(hitAlong(o, [0, y - 0.05, 4.62], [0, 1, 0], 1) !== undefined || hitAlong(o, [0, y + 0.3, 4.62], [0, -1, 0], 1) !== undefined);
});

test('literal mesh, stage 3: on a slope the canopy is at the platform storey, above the track-side ground', () => {
  // A 20 x 9 m station, 14 m high, its track side (south) 6 m above its downhill side (north).
  const t: number[] = [];
  flatBox(t, 10, 4.5, -2, 14);
  setLiteralMesh('test:railslope', new Float32Array(t));
  const nx = 31, nz = 25, h = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = -12 + j >= 5 ? 6 : 0;
  setLiteralGround('test:railslope', { x0: -15, z0: -12, step: 1, nx, nz, h });
  const a: Anchor = { type: 'building', footprint: [[-10, 4.5], [10, 4.5], [10, -4.5], [-10, -4.5]], eaveM: 14, ridgeM: 14, roof: 'flat', ridgeAngle: 0 };
  const o = builder.build('assets/buildings/public/railway-station', { seed: 1, lod: 0, anchor: a, inputs: { study: 'mesh', literalStage: '3d', literal: 'test:railslope', frontBearingDeg: 180, railAt: [0, 14] } }).object;
  assert.ok(((o.userData.fit as Fit7).canopy ?? 0) >= 6, JSON.stringify(o.userData.fit));
  // From above, 1.5 m in front of the south face: the canopy 2.4–4.2 m over the platform (6 m), not buried below it.
  const down = hitAlong(o, [0, 30, 6], [0, -1, 0]);
  assert.ok(down !== undefined && 30 - down > 6 + 2.4 && 30 - down < 6 + 4.2, `canopy at ${down === undefined ? '-' : 30 - down}`);
});

test('literal mesh, stage 3: the canopy keeps clear of a track close to the wall', () => {
  setLiteralMesh('test:railnear', gableHouse());
  const build = (railAt: [number, number]) => builder.build('assets/buildings/public/railway-station', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literalStage: '3d', literal: 'test:railnear', frontBearingDeg: 180, railAt } }).object;
  // Track 14 m out (9.5 m from the wall): the full 3.5 m; at 3 m out from the wall the canopy is overhead.
  assert.ok(hitAlong(build([0, 14]), [0, 20, 7.5], [0, -1, 0]) !== undefined);
  // Track centre 3.5 m from the wall: the canopy stops 2 m short of it (1.5 m deep), nothing over the track.
  const o = build([0, 8]);
  assert.ok(((o.userData.fit as Fit7).canopy ?? 0) >= 6);
  assert.ok(hitAlong(o, [0, 20, 5.5], [0, -1, 0]) !== undefined);
  for (const z of [6.3, 7, 8]) assert.equal(hitAlong(o, [0, 20, z], [0, -1, 0]), undefined, `over z ${z}`);
});

/** A 5 m square tower, 24 m to its eaves, with a pyramid roof to 29 m, walls from 2 m underground. */
function towerMesh(): Float32Array {
  const t: number[] = [];
  const B = -2, E = 24, R = 29, X = 2.5;
  const c: Array<[number, number]> = [[-X, X], [X, X], [X, -X], [-X, -X]];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = c[i]!, [bx, bz] = c[(i + 1) % 4]!;
    const n: P = [(ax + bx) / 2, 0, (az + bz) / 2];
    face(t, [[ax, B, az], [bx, B, bz], [bx, E, bz], [ax, E, az]], n);
    face(t, [[ax, E, az], [bx, E, bz], [0, R, 0]], [n[0], 1, n[2]]);
  }
  return new Float32Array(t);
}

test('literal mesh, stage 3: a church tower gets louvred bell openings under its roof', () => {
  setLiteralMesh('test:tower', towerMesh());
  const towerAnchor: Anchor = { type: 'building', footprint: [[-2.5, 2.5], [2.5, 2.5], [2.5, -2.5], [-2.5, -2.5]], eaveM: 24, ridgeM: 29, roof: 'hip', ridgeAngle: 0 };
  const build = (stage: string): THREE.Object3D => builder.build('assets/buildings/public/church-tower', { seed: 1, lod: 0, anchor: towerAnchor, inputs: { study: 'mesh', literalStage: stage, literal: 'test:tower', frontBearingDeg: 180 } }).object;
  const o = build('3d');
  const fit = o.userData.fit as Fit7;
  assert.ok((fit.belfries ?? 0) >= 4 && (fit.belfries3d ?? 0) >= 4, JSON.stringify(fit));
  const bell = (o.userData.literalOpenings as Array<Opening & { cut?: boolean }>).filter((q) => q.kind === 'belfry');
  assert.equal(bell.length, 4);
  for (const q of bell) {
    // Top storey: under the eaves, well above the ground; cut.
    assert.ok(q.cut && q.y > 15 && q.y + q.h < 24, JSON.stringify(q));
  }
  // Through the south opening: louvres in the depth of the wall, not the face.
  const q = bell.find((b) => Math.abs(b.z - 2.5) < 0.05)!;
  const d = hitAlong(o, [q.x, q.y + 0.5, 4], [0, 0, -1]);
  assert.ok(d !== undefined && d - 1.5 > 0.02 && d - 1.5 < 0.4, `louvre depth ${d === undefined ? '-' : d - 1.5}`);
  // Step 2 keeps A's flat bell openings on the face; a type that is no church gets none.
  const flat = hitAlong(build('texture'), [q.x, q.y + 0.5, 4], [0, 0, -1]);
  assert.ok(flat !== undefined && Math.abs(flat - 1.5) < 0.02, `step 2 at ${flat}`);
  const office = builder.build('assets/buildings/city/office-old', { seed: 1, lod: 0, anchor: towerAnchor, inputs: { study: 'mesh', literalStage: '3d', literal: 'test:tower', frontBearingDeg: 180 } }).object;
  assert.equal((office.userData.literalOpenings as Opening[]).filter((b) => b.kind === 'belfry').length, 0);
});

test('literal mesh, stage 3: a barn gate is cut toward the access road, else on the longest gable-free face', () => {
  setLiteralMesh('test:barn', gableHouse());
  const build = (inputs: Record<string, unknown>): THREE.Object3D => builder.build('assets/buildings/agriculture/timber-barn', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literalStage: '3d', literal: 'test:barn', ...inputs } }).object;
  const gateWalls = (o: THREE.Object3D) => {
    const walls = o.userData.literalWalls as Array<{ gable: boolean; gates: number; len: number }>;
    const gates = (o.userData.literalOpenings as Array<Opening & { cut?: boolean }>).filter((q) => q.kind === 'gate' || q.kind === 'garage');
    return { gates, walls: [...new Set(gates.map((q) => q.wall))].map((i) => walls[i]!) };
  };
  // No way known: the type prefers a gable front, the rule takes the long eave side.
  const free = gateWalls(build({}));
  assert.ok(free.gates.length >= 1 && free.gates.every((q) => q.cut), JSON.stringify(free.gates));
  assert.ok(free.walls.every((w) => !w.gable && w.len > 11), JSON.stringify(free.walls));
  // Gate at ground level (a door, not a window).
  assert.ok(free.gates.every((q) => q.y < 0.6 && q.h >= 2), JSON.stringify(free.gates));
  // Toward the way (east, a gable end): there.
  const east = build({ frontBearingDeg: 90 });
  const toWay = gateWalls(east);
  assert.ok(toWay.gates.length >= 1 && toWay.gates.every((q) => Math.abs(q.x - 6) < 0.05), JSON.stringify(toWay.gates));
  // The gate is a hole with a recessed planked leaf.
  const g = toWay.gates[0]!;
  const d = hitAlong(east, [8, g.y + g.h / 2, g.z], [-1, 0, 0]);
  // (Recessed by the gate part's own recessM.)
  assert.ok(d !== undefined && d - 2 > 0.03, `gate leaf depth ${d === undefined ? '-' : d - 2}`);
});

test('literal mesh, stage 3: every gated type gets a large ground-storey gate, cut into the wall', () => {
  setLiteralMesh('test:gated', gableHouse());
  for (const id of ['agriculture/timber-barn', 'agriculture/farmhouse-with-barn', 'agriculture/alp-hut', 'industry/garage', 'industry/vehicle-workshop']) {
    const o = builder.build(`assets/buildings/${id}`, { seed: 3, lod: 0, anchor, inputs: { study: 'mesh', literalStage: '3d', literal: 'test:gated', frontBearingDeg: 180 } }).object;
    const gates = (o.userData.literalOpenings as Array<Opening & { cut?: boolean }>).filter((q) => q.kind === 'gate' || q.kind === 'garage');
    assert.ok(gates.length >= 1 && gates.some((q) => q.cut), `${id}: ${JSON.stringify(gates)}`);
    for (const q of gates) assert.ok(q.w >= 2 && q.h >= 2 && q.y < 0.6, `${id}: ${JSON.stringify(q)}`);
  }
  // Step 2 is unchanged by the rule (it adds nothing there).
  const step2 = builder.build('assets/buildings/agriculture/timber-barn', { seed: 3, lod: 0, anchor, inputs: { study: 'mesh', literal: 'test:gated', frontBearingDeg: 180 } }).object;
  assert.equal((step2.userData.fit as { gateAdded?: boolean }).gateAdded, undefined);
});

test('literal mesh, stage 3 LOD rule: 3D shutters and boxes near, flat beyond 30 m; at most 60 cut openings', () => {
  setLiteralMesh('test:lod', gableHouse());
  const o = builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literalStage: '3d', literal: 'test:lod', frontBearingDeg: 180 } }).object;
  const near = o.getObjectByName('osw-near'), mid = o.getObjectByName('osw-mid');
  assert.ok(near && mid, 'near and middle parts');
  assert.equal(near.userData.nearM, 30);
  assert.ok(near.visible && !mid.visible);
  const tris = (x: THREE.Object3D) => {
    let n = 0;
    x.traverse((m) => {
      const g = (m as THREE.Mesh).geometry;
      if (g) n += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    });
    return n;
  };
  assert.ok(tris(mid) < tris(near) / 2, `${tris(mid)} vs ${tris(near)}`);
  // Flat stand-ins lie on the face (within 3 cm).
  const box = new THREE.Box3().setFromObject(mid);
  assert.ok(box.max.z < 4.5 + 0.03 || box.min.z > -4.5 - 0.03 || box.max.x < 6.03, 'flat');
  // A long block: no more than 60 openings cut, the rest flat.
  const t: number[] = [];
  const B = -2, E = 15, R = 19, X = 30, Z = 6;
  face(t, [[-X, B, Z], [X, B, Z], [X, E, Z], [-X, E, Z]], [0, 0, 1]);
  face(t, [[-X, B, -Z], [X, B, -Z], [X, E, -Z], [-X, E, -Z]], [0, 0, -1]);
  for (const s of [-1, 1]) face(t, [[s * X, B, -Z], [s * X, B, Z], [s * X, E, Z], [s * X, R, 0], [s * X, E, -Z]], [s, 0, 0]);
  face(t, [[-X, E, Z], [X, E, Z], [X, R, 0], [-X, R, 0]], [0, 1, 1]);
  face(t, [[-X, E, -Z], [X, E, -Z], [X, R, 0], [-X, R, 0]], [0, 1, -1]);
  setLiteralMesh('test:long', new Float32Array(t));
  const longAnchor: Anchor = { type: 'building', footprint: [[-30, 6], [30, 6], [30, -6], [-30, -6]], eaveM: 15, ridgeM: 19, roof: 'gable', ridgeAngle: 0 };
  const fit = builder.build('assets/buildings/city/apartment-block-1950-1980', { seed: 1, lod: 0, anchor: longAnchor, inputs: { study: 'mesh', literalStage: '3d', literal: 'test:long', frontBearingDeg: 180 } }).object.userData.fit as Fit7;
  assert.ok(fit.openings3d === 60 && (fit.capped ?? 0) > 0 && fit.flatOpenings >= (fit.capped ?? 0), JSON.stringify(fit));
});

/** Terrain rising 3 m from west (x = −8) to east (x = 8), on the study's 1 m grid. */
function slope(): LiteralGround {
  const nx = 17, nz = 15, h = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = (3 * i) / (nx - 1);
  return { x0: -8, z0: -7, step: 1, nx, nz, h };
}
const groundAt = (x: number) => (3 * (x + 8)) / 16;

test('literal mesh on a slope: no window sill within SILL_M of the terrain, no buried door', () => {
  type O = { kind: string; x: number; y: number; z: number; w: number };
  const build = (key: string) => {
    setLiteralMesh(key, gableHouse());
    return builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literal: key, frontBearingDeg: 180 } }).object.userData;
  };
  // Without terrain the walls are taken as standing on flat ground: windows sit low at the east end.
  const flat = build('test:flat').literalOpenings as O[];
  const low = (o: O) => o.kind !== 'door' && o.kind !== 'gate' && o.kind !== 'garage' && o.kind !== 'shop' && o.y < groundAt(o.x + Math.abs(o.w) / 2) + SILL_M;
  assert.ok(flat.some(low), 'the flat case has windows the slope would bury');

  setLiteralGround('test:slope', slope());
  const data = build('test:slope');
  const kept = data.literalOpenings as O[];
  assert.equal((data.fit as { terrain: boolean }).terrain, true);
  assert.ok((data.fit as { droppedBySill: number }).droppedBySill > 0);
  assert.ok(kept.length > 0);
  for (const o of kept) {
    // Highest terrain under the opening (x varies along the north and south walls).
    const hi = groundAt(Math.min(6, o.x + Math.abs(o.w) / 2 + 0.1));
    if (o.kind === 'door' || o.kind === 'gate' || o.kind === 'garage' || o.kind === 'shop') assert.ok(o.y >= hi - 0.3 - 1e-3, `buried ${JSON.stringify(o)}`);
    else assert.ok(o.y >= groundAt(Math.max(-6, Math.min(6, o.x))) + SILL_M - 1e-3, `low window ${JSON.stringify(o)}`);
  }
});

test('literal mesh, stage 2: on a steep lane a shop front becomes a raised shop window, not a plain wall', () => {
  // Terrain rising 6 m across the house (0.375): too steep for a shop's 0.6 m step.
  const nx = 17, nz = 15, h = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = (6 * i) / (nx - 1);
  const ground = (x: number) => (6 * (x + 8)) / 16;
  setLiteralMesh('test:lane', gableHouse());
  setLiteralGround('test:lane', { x0: -8, z0: -7, step: 1, nx, nz, h });
  const data = builder.build('assets/buildings/oldtown/old-town-row-house', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literal: 'test:lane', frontBearingDeg: 180 } }).object.userData;
  const fit = data.fit as { raisedShops: number };
  assert.ok(fit.raisedShops > 0, JSON.stringify(fit));
  const kept = data.literalOpenings as Opening[];
  // The highest ground in front of an opening (sampled 0.3 m out from the wall, as the rule does).
  const front = (o: Opening) => (Math.abs(Math.abs(o.x) - 6) < 0.05 ? ground(o.x + Math.sign(o.x) * 0.3) : ground(Math.min(6, o.x + o.w / 2 + 0.1)));
  for (const o of kept) {
    if (o.kind === 'shop') assert.ok(o.y >= front(o) - 0.3 - 0.01, `buried ${JSON.stringify(o)}`);
    // Every window (the raised shop windows too) SILL_M over the highest ground in front of it.
    if (o.kind === 'window') assert.ok(o.y >= front(o) + SILL_M - 0.01, `low window ${JSON.stringify(o)}`);
  }
  // The legacy dressing keeps the step rule as it was (no raised shop windows).
  setLiteralMesh('test:lane3d', gableHouse());
  setLiteralGround('test:lane3d', { x0: -8, z0: -7, step: 1, nx, nz, h });
  const d3 = builder.build('assets/buildings/oldtown/old-town-row-house', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literalStage: 'legacy', literal: 'test:lane3d', frontBearingDeg: 180 } }).object.userData;
  assert.equal((d3.fit as { raisedShops?: number }).raisedShops, undefined);
});

type PortalFit = { wall: number; w: number; y0: number; y1: number; slot: boolean; rope: number; depth: number; wheel: number };
type Opened = { kind: string; x: number; y: number; z: number; w: number; wall: number };

test('literal mesh, functions: an aerialway station gets a portal in the wall facing the line', () => {
  setLiteralMesh('test:lift', gableHouse());
  // Valley station, line leaving towards the south (bearing 180°): the portal is in the south wall (z = +4.5).
  const built = builder.build('assets/buildings/industry/cable-car-valley-station', { seed: 3, lod: 0, anchor, inputs: { study: 'mesh', literalStage: 'legacy', literal: 'test:lift', lift: 'cable_car', liftEnd: 'bottom', liftBearingDeg: 180 } });
  const fit = built.object.userData.fit as { method: string; portal?: PortalFit };
  assert.equal(fit.method, 'literal');
  assert.ok(fit.portal, 'portal');
  assert.ok(fit.portal.w >= 5 && fit.portal.y1 - fit.portal.y0 >= 3.2, JSON.stringify(fit.portal));
  const openings = built.object.userData.literalOpenings as Opened[];
  const inPortal = openings.filter((o) => o.wall === fit.portal!.wall && Math.abs(o.x) < fit.portal!.w / 2 && o.y < fit.portal!.y1);
  assert.equal(inPortal.length, 0, 'no window or door left inside the portal');
  assert.ok(openings.filter((o) => o.wall === fit.portal!.wall).every((o) => o.z > 4), 'the portal wall is the south wall');
  // A building no lift ends at keeps its facade.
  const plain = builder.build('assets/buildings/industry/cable-car-valley-station', { seed: 3, lod: 0, anchor, inputs: { study: 'mesh', literalStage: 'legacy', literal: 'test:lift' } });
  assert.equal((plain.object.userData.fit as { portal?: unknown }).portal, undefined);
});

test('literal mesh, functions: the portal is sized and placed from the ropes that arrive', () => {
  setLiteralMesh('test:rope', gableHouse());
  const build = (rope: Record<string, unknown>) =>
    builder.build('assets/buildings/industry/cable-car-valley-station', { seed: 3, lod: 0, anchor, inputs: { study: 'mesh', literalStage: 'legacy', literal: 'test:rope', lift: 'chair_lift', liftEnd: 'bottom', liftBearingDeg: 120, rope } }).object.userData;
  // A chair lift whose line ends 2 m inside, 2 m east of the middle, leaving south; ropes at 4.5 m.
  const chair = { at: [2, 2], dir: [0, 1], y: 4.5, gauge: 4.9, hang: 3.7, width: 2.6, kind: 'chairlift' };
  const data = build(chair);
  const p = (data.fit as { portal?: PortalFit }).portal;
  assert.ok(p, 'portal');
  // The south wall (the line leaves through it, whatever the bearing says), round the line.
  const openings = data.literalOpenings as Opened[];
  assert.ok(openings.filter((o) => o.wall === p.wall).every((o) => o.z > 4), 'south wall');
  assert.ok(p.w >= 4.9 + 2.6 - 0.1 || p.w >= 12 - 0.6 - 0.1, `wide enough for both ropes and the chairs: ${p.w}`);
  assert.ok(p.y0 <= 4.5 - 3.7 + 0.01 && p.y1 >= 4.5 + 0.5, `ropes and chairs pass: ${JSON.stringify(p)}`);
  assert.equal(p.slot, false);
  assert.ok(p.wheel <= 2.5 - 1.5 && p.wheel >= -p.depth, `bull wheel in the hall: ${JSON.stringify(p)}`);
  // Ropes higher than the wall: the portal is cut up to the eave.
  const high = (build({ ...chair, y: 5.6 }).fit as { portal?: PortalFit }).portal;
  assert.ok(high?.slot, JSON.stringify(high));
  assert.ok(high.y1 <= 6 + 1e-3);
});

test('literal mesh, functions: a measured tower gets belfry openings and no second kit tower', () => {
  // A 5 m square tower, 24 m to its eaves, walls from 2 m underground, a flat cap.
  const t: number[] = [];
  const B = -2, E = 24, X = 2.5;
  face(t, [[-X, B, X], [X, B, X], [X, E, X], [-X, E, X]], [0, 0, 1]);
  face(t, [[-X, B, -X], [X, B, -X], [X, E, -X], [-X, E, -X]], [0, 0, -1]);
  face(t, [[X, B, -X], [X, B, X], [X, E, X], [X, E, -X]], [1, 0, 0]);
  face(t, [[-X, B, -X], [-X, B, X], [-X, E, X], [-X, E, -X]], [-1, 0, 0]);
  face(t, [[-X, E, -X], [X, E, -X], [X, E, X], [-X, E, X]], [0, 1, 0]);
  setLiteralMesh('test:tower', new Float32Array(t));
  const towerAnchor: Anchor = { type: 'building', footprint: [[-X, X], [X, X], [X, -X], [-X, -X]], eaveM: 24, ridgeM: 24, roof: 'flat', ridgeAngle: 0 };
  const built = builder.build('assets/buildings/public/village-church', { seed: 2, lod: 0, anchor: towerAnchor, inputs: { study: 'mesh', literalStage: 'legacy', literal: 'test:tower' } });
  const fit = built.object.userData.fit as { towerWalls: number };
  assert.equal(fit.towerWalls, 4);
  const belfries = (built.object.userData.literalOpenings as Array<{ kind: string; y: number }>).filter((o) => o.kind === 'belfry');
  assert.equal(belfries.length, 4);
  assert.ok(belfries.every((o) => o.y > 18 && o.y < 24));
  // Nothing grows beyond the measured tower but the cap overhang: no kit tower beside it.
  const box = new THREE.Box3().setFromObject(built.object);
  assert.ok(box.max.x < X + 1.5 && box.min.x > -X - 1.5 && box.max.y < 24 + 3, JSON.stringify(box));
});

test('literal mesh, functions: a shop POI on the facade turns the bay behind it into a shop window', () => {
  setLiteralMesh('test:shop', gableHouse());
  const build = (inputs: Record<string, unknown>) => builder.build('assets/buildings/public/village-inn', { seed: 1, lod: 0, anchor, inputs: { study: 'mesh', literalStage: 'legacy', literal: 'test:shop', frontBearingDeg: 180, ...inputs } }).object.userData;
  // The POI stands on the south wall (z = +4.5), 2 m east of its middle.
  const data = build({ shopFronts: [[2, 4.6]] });
  assert.equal((data.fit as { shopFronts: number }).shopFronts, 1);
  const openings = data.literalOpenings as Array<{ kind: string; x: number; y: number; z: number; w: number }>;
  const shop = openings.find((o) => o.kind === 'shop');
  assert.ok(shop && Math.abs(shop.x - 2) < 0.2 && Math.abs(shop.z - 4.5) < 0.1, JSON.stringify(shop));
  // Nothing else reaching into what the shopfront ensemble covers (its sign and awning, 2.1 m either
  // side, up to 3.6 m): no window fragments peeking out behind them.
  const behind = (o: { x: number; y: number; z: number; w: number }) => Math.abs(o.z - 4.5) < 0.1 && o.y < 3.6 && Math.abs(o.x - 2) < 2.1 + Math.abs(o.w) / 2;
  assert.ok(!openings.some((o) => o !== shop && behind(o)), JSON.stringify(openings.filter((o) => o !== shop && behind(o))));
  // The same wall without the POI does have openings there.
  assert.ok((build({}).literalOpenings as Array<{ x: number; y: number; z: number; w: number }>).some(behind));
  // Without the POI the same wall has no shop.
  assert.ok(!(build({}).literalOpenings as Array<{ kind: string }>).some((o) => o.kind === 'shop'));
});

test('literal mesh, functions: a railway station gets a platform canopy on the side of the track', () => {
  setLiteralMesh('test:station', gableHouse());
  const build = (inputs: Record<string, unknown>) => builder.build('assets/buildings/public/railway-station', { seed: 4, lod: 0, anchor, inputs: { study: 'mesh', literalStage: 'legacy', literal: 'test:station', ...inputs } }).object;
  // Track 12 m south of the building: the canopy reaches out over the platform there.
  const withTrack = build({ railAt: [0, 16.5] });
  assert.notEqual((withTrack.userData.fit as { platform?: number }).platform, undefined);
  const box = new THREE.Box3().setFromObject(withTrack);
  assert.ok(box.max.z > 4.5 + 3, JSON.stringify(box.max));
  // A track too far away (over 30 m): no canopy.
  assert.equal((build({ railAt: [0, 60] }).userData.fit as { platform?: number }).platform, undefined);
});
