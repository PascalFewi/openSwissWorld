/**
 * The bridge mesh of real built areas leaves every opening free (docs/domains/infrastructure.md
 * 2.3): the audit checks the layout the pipeline wrote; this builds each mapped bridge with its
 * generator and checks the triangles themselves. Over an opening (its interval along the bridge,
 * within the deck's width) nothing comes deeper below the deck than the opening allows. Openings
 * the audit already fails or records (no room even for the thinnest slab, data-limited) and
 * openings the structure runs along are left out. Runs on the areas built in world/out; skips
 * when none is there.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import * as THREE from 'three';
import { disposeGeometries } from '../core/geometry.ts';
import { nodeBuilder, ROOT } from '../scripts/node-catalogue.ts';

const AREAS = ['bern-wankdorf', 'lausanne', 'zurich'];
/** The thinnest slab the generator draws (generators/roads/bridge.ts). */
const SLAB_MIN_M = 0.25;
const TOLERANCE_M = 0.02;
/** Piers may stand at an opening's edge; the generator squares them to the local tangent, the
 * pipeline stations by cross-sections, so the two differ a little at the deck's edges on a curve. */
const EDGE_M = 0.5;

interface Placement {
  fid: string;
  domain: string;
  id: string;
  seed: number;
  anchor?: { type: string; points: [number, number][] };
  inputs: Record<string, unknown>;
}

/** Station along a polyline and lateral offset of (x, z), in cross-sections square to the tangent
 * blended between the vertices (as the pipeline cuts them), so a pier squared to the local tangent
 * keeps its station at the deck's edges where the line bends; null behind either end plane
 * (abutments and ramps stand beyond it). */
function station(points: [number, number][], x: number, z: number): { s: number; off: number } | null {
  const n = points.length;
  const tangent = points.map((_, i) => {
    const p = points[Math.max(0, i - 1)]!, q = points[Math.min(n - 1, i + 1)]!;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1e-9;
    return [(q[0] - p[0]) / l, (q[1] - p[1]) / l] as const;
  });
  let best: { s: number; off: number } | null = null;
  let s0 = 0;
  for (let i = 0; i + 1 < n; i++) {
    const [x0, z0] = points[i]!, [x1, z1] = points[i + 1]!;
    const l = Math.hypot(x1 - x0, z1 - z0) || 1e-9;
    // Ahead of the cross-section at t: (p - P(t)) . T(t), falling from >= 0 to <= 0 over the segment.
    const ahead = (t: number) => {
      const tx = tangent[i]![0] * (1 - t) + tangent[i + 1]![0] * t, tz = tangent[i]![1] * (1 - t) + tangent[i + 1]![1] * t;
      return (x - x0 - t * (x1 - x0)) * tx + (z - z0 - t * (z1 - z0)) * tz;
    };
    if (ahead(0) >= 0 && ahead(1) <= 0) {
      let lo = 0, hi = 1;
      for (let k = 0; k < 30; k++) {
        const m = (lo + hi) / 2;
        if (ahead(m) >= 0) lo = m;
        else hi = m;
      }
      const off = Math.hypot(x - x0 - lo * (x1 - x0), z - z0 - lo * (z1 - z0));
      if (!best || off < best.off) best = { s: s0 + lo * l, off };
    }
    s0 += l;
  }
  return best;
}

const areas = AREAS.filter((a) => existsSync(join(ROOT, 'world', 'out', a, 'placements.json')));

test('bridges: the generated mesh leaves every opening free', { skip: areas.length ? false : 'no built area in world/out' }, async () => {
  const builder = await nodeBuilder();
  let checked = 0;
  const failures: string[] = [];
  for (const area of areas) {
    const doc = JSON.parse(readFileSync(join(ROOT, 'world', 'out', area, 'placements.json'), 'utf8')) as { placements: Placement[] };
    for (const p of doc.placements) {
      if (p.domain !== 'bridges' || p.anchor?.type !== 'line' || !Array.isArray(p.inputs.openings)) continue;
      const points = p.anchor.points;
      const L = points.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - points[i]![0], q[1] - points[i]![1]), 0);
      const k = L / (Number(p.inputs.lengthM) || L);
      const half = (Number(p.inputs.deckLeftM) + Number(p.inputs.deckRightM)) / 2 || 2;
      const supports = (p.inputs.supportsM as number[] | undefined) ?? [];
      const end = supports[supports.length - 1] ?? L / k;
      const openings = (p.inputs.openings as [number, number, number, string, ...string[]][])
        .filter(([a, b, d, , ...flags]) => d >= SLAB_MIN_M && !flags.includes('data-limited') && !(a <= 0.5 && b >= end - 0.5))
        .map(([a, b, d, kind]) => ({ a: a * k, b: b * k, d, kind }));
      if (!openings.length) continue;
      const built = builder.build(p.id, { seed: p.seed, lod: 0, anchor: p.anchor as never, inputs: p.inputs });
      built.object.updateMatrixWorld(true);
      let worst = 0, where = '';
      const probe = (v: THREE.Vector3) => {
        if (v.y >= -SLAB_MIN_M) return;
        const st = station(points, v.x, v.z);
        if (!st || st.off > half + 0.3) return;
        for (const o of openings) {
          // Strictly inside the opening (its edges are where the piers may stand).
          if (st.s <= o.a + EDGE_M || st.s >= o.b - EDGE_M) continue;
          const over = -v.y - o.d;
          if (over > TOLERANCE_M && over > worst) {
            worst = over;
            where = `${o.kind} ${o.a.toFixed(1)}–${o.b.toFixed(1)} m at ${st.s.toFixed(1)} m`;
          }
        }
      };
      built.object.traverse((o) => {
        const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
        const pos = g?.getAttribute('position');
        if (!pos) return;
        const idx = g!.getIndex();
        const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) probe(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
        const tris = idx ? idx.count / 3 : pos.count / 3;
        for (let t = 0; t < tris; t++) {
          const [i0, i1, i2] = idx ? [idx.getX(3 * t), idx.getX(3 * t + 1), idx.getX(3 * t + 2)] : [3 * t, 3 * t + 1, 3 * t + 2];
          a.fromBufferAttribute(pos, i0).applyMatrix4(o.matrixWorld);
          b.fromBufferAttribute(pos, i1).applyMatrix4(o.matrixWorld);
          c.fromBufferAttribute(pos, i2).applyMatrix4(o.matrixWorld);
          probe(v.copy(a).add(b).add(c).multiplyScalar(1 / 3));
        }
      });
      disposeGeometries(built.object);
      checked++;
      if (worst > 0) failures.push(`${area} ${p.fid} (${p.id.split('/').pop()}): ${worst.toFixed(2)} m too deep over ${where}`);
    }
  }
  assert.ok(checked > 0, 'no bridge with an opening was built');
  assert.deepEqual(failures, [], `${failures.length} of ${checked} bridges reach into an opening`);
});
