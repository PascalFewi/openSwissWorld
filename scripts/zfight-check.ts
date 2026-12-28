/**
 * Finds z-fighting: triangles of different meshes (or materials) that lie in the same plane and
 * overlap, so the GPU flickers between them. Builds every entry at LOD 0 (game geometry, no
 * showroom) and reports the overlapping area per pair of materials.
 * Usage: node scripts/zfight-check.ts [id-prefix] [--showroom]
 */
import * as THREE from 'three';
import { disposeGeometries } from '../core/geometry.ts';
import { nodeBuilder } from './node-catalogue.ts';

const PLANE_EPS = 0.004; // metres: closer than this counts as the same plane
const MIN_AREA = 0.02; // m² of overlap before it is reported
const SKIP_ROOTS = new Set(['palettes', 'materials', 'sky', 'biomes']);

interface Tri { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; n: THREE.Vector3; d: number; owner: string }

function triangles(root: THREE.Object3D): Tri[] {
  const out: Tri[] = [];
  root.updateMatrixWorld(true);
  const m = new THREE.Matrix4();
  const im = new THREE.Matrix4();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (mat && ((mat as THREE.Material).transparent || (mat as THREE.Material).depthWrite === false || (mat as any).alphaTest > 0)) return;
    const names: string[] = [];
    for (let q: THREE.Object3D | null = mesh; q && q !== root; q = q.parent) if (q.name) names.unshift(q.name);
    const col = (mat as any)?.color as THREE.Color | undefined;
    const owner = `${names.join('/') || 'mesh'}#${(mat as THREE.Material)?.name || (mat as THREE.Material)?.type}${col ? ':' + col.getHexString() : ''}:${(mat as THREE.Material)?.uuid.slice(0, 4)}`;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;
    const index = mesh.geometry.getIndex();
    const count = (mesh as THREE.InstancedMesh).isInstancedMesh ? Math.min((mesh as THREE.InstancedMesh).count, 64) : 1;
    for (let k = 0; k < count; k++) {
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
        (mesh as THREE.InstancedMesh).getMatrixAt(k, im);
        m.multiplyMatrices(mesh.matrixWorld, im);
      } else m.copy(mesh.matrixWorld);
      const n = index ? index.count : pos.count;
      if (n > 60000) continue; // very dense meshes (crops, grass): skip
      for (let i = 0; i < n; i += 3) {
        const ia = index ? index.getX(i) : i, ib = index ? index.getX(i + 1) : i + 1, ic = index ? index.getX(i + 2) : i + 2;
        const a = new THREE.Vector3().fromBufferAttribute(pos, ia).applyMatrix4(m);
        const b = new THREE.Vector3().fromBufferAttribute(pos, ib).applyMatrix4(m);
        const c = new THREE.Vector3().fromBufferAttribute(pos, ic).applyMatrix4(m);
        const nn = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
        const area2 = nn.length();
        if (area2 < 1e-4) continue;
        nn.divideScalar(area2);
        out.push({ a, b, c, n: nn, d: nn.dot(a), owner: `${owner}@${k}` });
      }
    }
  });
  return out;
}

/** 2D overlap area estimate of two coplanar triangles, by sampling points of the smaller one. */
function overlap(t: Tri, u: Tri): number {
  const ax = Math.abs(t.n.x) > 0.6 ? 'yz' : Math.abs(t.n.y) > 0.6 ? 'xz' : 'xy';
  const p = (v: THREE.Vector3) => (ax === 'yz' ? [v.y, v.z] : ax === 'xz' ? [v.x, v.z] : [v.x, v.y]) as [number, number];
  const inside = (q: [number, number], A: [number, number], B: [number, number], C: [number, number]) => {
    const s = (P: [number, number], Q: [number, number], R: [number, number]) => (P[0] - R[0]) * (Q[1] - R[1]) - (Q[0] - R[0]) * (P[1] - R[1]);
    const d1 = s(q, A, B), d2 = s(q, B, C), d3 = s(q, C, A);
    const neg = d1 < -1e-9 || d2 < -1e-9 || d3 < -1e-9, pos = d1 > 1e-9 || d2 > 1e-9 || d3 > 1e-9;
    return !(neg && pos);
  };
  const area = (x: Tri) => new THREE.Vector3().subVectors(x.b, x.a).cross(new THREE.Vector3().subVectors(x.c, x.a)).length() / 2;
  const [small, big] = area(t) < area(u) ? [t, u] : [u, t];
  const A = p(big.a), B = p(big.b), C = p(big.c);
  let hits = 0, total = 0;
  for (let i = 1; i < 6; i++) for (let j = 1; j < 6 - i; j++) {
    const w1 = i / 6, w2 = j / 6, w0 = 1 - w1 - w2;
    const q = new THREE.Vector3().addScaledVector(small.a, w0).addScaledVector(small.b, w1).addScaledVector(small.c, w2);
    total++;
    if (inside(p(q), A, B, C)) hits++;
  }
  return (hits / total) * area(small);
}

const prefix = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '';
const builder = await nodeBuilder();
const report: { id: string; area: number; pairs: string[] }[] = [];
for (const entry of builder.catalogue.list()) {
  if (!entry.id.startsWith(prefix) || SKIP_ROOTS.has(entry.id.split('/')[0]!) || !builder.registry.for(entry.kind)) continue;
  let built;
  try {
    built = builder.build(entry.id, { seed: 1, lod: 0, showroom: process.argv.includes('--showroom') } as any);
  } catch { continue; }
  const tris = triangles(built.object);
  // Bucket by quantised plane (normal direction + offset).
  const buckets = new Map<string, Tri[]>();
  for (const t of tris) {
    const s = t.n.x + t.n.y * 3 + t.n.z * 9 < 0 ? -1 : 1; // treat opposite normals as the same plane
    const key = `${Math.round(t.n.x * s * 50)},${Math.round(t.n.y * s * 50)},${Math.round(t.n.z * s * 50)},${Math.round((t.d * s) / PLANE_EPS)}`;
    (buckets.get(key) ?? buckets.set(key, []).get(key)!).push(t);
  }
  let total = 0;
  const pairs = new Map<string, number>();
  for (const list of buckets.values()) {
    if (list.length < 2 || list.length > 4000) continue;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const t = list[i]!, u = list[j]!;
      if (t.owner === u.owner) continue;
      // Real distance between the planes (bucketing alone can pair faces 2 cm apart on curved slopes).
      const cu = new THREE.Vector3().add(u.a).add(u.b).add(u.c).divideScalar(3);
      const ct = new THREE.Vector3().add(t.a).add(t.b).add(t.c).divideScalar(3);
      if (Math.abs(t.n.dot(cu) - t.d) > PLANE_EPS || Math.abs(u.n.dot(ct) - u.d) > PLANE_EPS) continue;
      const bt = new THREE.Box3().setFromPoints([t.a, t.b, t.c]), bu = new THREE.Box3().setFromPoints([u.a, u.b, u.c]);
      if (!bt.expandByScalar(-1e-3).intersectsBox(bu)) continue;
      // Plane buckets also pair tilted planes far from the origin: require every corner of each
      // triangle within PLANE_EPS of the other's plane, so only truly coplanar faces count.
      const off = (x: Tri, y: Tri) => Math.max(...[y.a, y.b, y.c].map((v) => Math.abs(x.n.dot(v) - x.d)));
      if (off(t, u) > PLANE_EPS || off(u, t) > PLANE_EPS) continue;
      const o = overlap(t, u);
      if (o <= 0) continue;
      total += o;
      const k = [t.owner.split('@')[0], u.owner.split('@')[0]].sort().join(' vs ');
      pairs.set(k, (pairs.get(k) ?? 0) + o);
    }
  }
  if (total >= MIN_AREA) report.push({ id: entry.id, area: total, pairs: [...pairs].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v.toFixed(2)} m²`) });
  built.dispose?.();
  disposeGeometries(built.object);
}
for (const r of report.sort((a, b) => b.area - a.area)) console.log(`${r.area.toFixed(2).padStart(8)} m²  ${r.id}\n           ${r.pairs.join('\n           ')}`);
console.error(`${report.length} entries with coplanar overlaps`);
