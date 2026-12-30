/**
 * Bug crawl, in the Explorer page (loaded by scripts/crawl/crawl.ts through the dev server, so it
 * shares the page's three.js). Rides an area's ways sample by sample and runs the detectors:
 *
 * - geometry, along the road ahead (scene raycasts and the placements' measured footprints):
 *   terrain over the road surface, buildings over or in the roadway, the camera in a building,
 *   objects floating over or sunk into what is under them, lift ropes and poles through meshes;
 * - images, per view (rider eye, chase camera), rendered off screen with the clock stopped:
 *   z-fighting (the same view with the near plane moved: coplanar faces flip), holes (sky and
 *   background replaced by a key colour where the terrain says ground must be) and LOD pops (the
 *   same view after the detail distances grow by LOD_STEP, as if the rider came that much closer).
 *
 * Only general rules: nothing here knows a place.
 */
import * as THREE from 'three';
import { blobs, dense, diffMask, DEFAULT_WIDTH, FLOOR_TOLERANCE, kinks, minRadiusOf, rideable, samplesOf, viewsOf, type BugClass, type Hit, type Sample, type V2, type V3, type Way } from './core.ts';

type App = any;

/** Off-screen frame size for the image detectors. */
const W = 480, H = 270;
/** Near plane jitter for z-fighting (factor). */
const NEAR_JITTER = 1.1;
/** LOD step: the detail distances grow by this factor (the rider about 8 % closer). */
const LOD_STEP = 1.08;
/** Colour difference (sum over RGB, 0–765) that counts as changed. */
const DIFF = 48;
/** Terrain over the road surface by more than this (m) counts. */
const POKE_M = 0.05;
/** Objects whose base is this far above everything under them float (m). */
const FLOAT_M = 0.3;
/** Share of an object's height under the lowest ground beneath it that counts as buried. */
const BURIED_SHARE = 0.5;
/** Kinds of objects checked for floating and burial. */
const STANDING = new Set(['buildings', 'points', 'trees', 'hedges']);
/** What a road surface is drawn by. */
const SURFACES = new Set(['roads', 'junctions', 'bridges']);
/** Objects mounted on walls or meant to hang (shop fronts, signs): not floating. */
const MOUNTED = /\/pois\/shop-|awning|wall-sign|facade/;
/** Roofed ways and covers (open on all sides). */
const COVERS = /canopy|roof|shelter|carport|arcade/;

const osw = () => (window as any).osw as App;
const app = (): App => osw().app;

let frozen = false;
/** Stops the clock (no animation between the frames compared) and the animation loop. */
export function freeze(): void {
  const a = app();
  if (frozen) return;
  a.clock.getDelta = () => 0;
  a.view.renderer.setAnimationLoop(null);
  a.controls.setMode('fly');
  frozen = true;
}

/** The area's rideable ways (roads domain, rideable highway, not in a tunnel), as world polylines with the road profile. */
export function ways(): Way[] {
  const out: Way[] = [];
  for (const p of app().area.doc.placements) {
    if (p.domain !== 'roads' || p.anchor?.type !== 'line') continue;
    const osmTags = p.inputs?.osm ?? {};
    const hw = String(osmTags.highway ?? '');
    if (!rideable(osmTags)) continue;
    const hs: number[] = p.heights ?? [];
    const points: V3[] = p.anchor.points.map(([x, z]: [number, number], i: number) => [x + p.at[0], p.at[1] + (hs[i] ?? 0), z + p.at[2]]);
    if (points.length < 2) continue;
    const w = Number(p.inputs?.widthM);
    const ws = Array.isArray(p.inputs?.widthsM) ? (p.inputs.widthsM as unknown[]).map(Number) : undefined;
    out.push({ fid: p.fid, highway: hw, widthM: Number.isFinite(w) && w > 0 ? w : DEFAULT_WIDTH[hw] ?? 3, widthsM: ws?.every((x) => Number.isFinite(x) && x > 0) ? ws : undefined, points });
  }
  return out;
}

/** Every sample of the area (or within `radiusM` of `centre`; only some highway classes), `spacingM` apart. */
export function samples(spacingM: number, centre?: [number, number], radiusM?: number, highways?: string[]): Sample[] {
  const all = ways().filter((w) => !highways?.length || highways.includes(w.highway)).flatMap((w) => samplesOf(w, spacingM));
  if (!centre || !radiusM) return all;
  return all.filter((s) => Math.hypot(s.at[0] - centre[0], s.at[2] - centre[1]) <= radiusM);
}

/** Moves the camera and builds what it needs (every level of detail it wants), then draws one frame. */
export async function settle(cam: string, maxMs = 30000): Promise<boolean> {
  const a = app();
  a.setCamera(cam);
  a.controls.update(0);
  const o = a.area.objects;
  o.lastAssign.set(1e9, 0, 0);
  o.lastAssignTime = -1e9;
  const t0 = performance.now();
  let pending = 1;
  // The clock is frozen, but instanced sets only re-assign after 0.2 s of clock time: let time run
  // while building, then put the animations back at the frozen time.
  const base = a.clock.elapsedTime;
  while (performance.now() - t0 < maxMs) {
    pending = o.update(a.view.camera.position, base + (performance.now() - t0) / 1000 + 1, 250);
    if (pending === 0 && o.instancePending === 0) break;
    await new Promise((r) => setTimeout(r, 0));
  }
  o.update(a.view.camera.position, base, 0);
  a.frame();
  return pending === 0;
}

// ---------------------------------------------------------------- scene queries

const ray = new THREE.Raycaster();
const DOWN = new THREE.Vector3(0, -1, 0);

interface Near {
  groups: any[];
  domainOf: (o: THREE.Object3D) => { idx: number; p: any } | null;
}

/** Shown unique objects within r of c (optionally of some domains), with a lookup from a hit to its placement. */
function nearby(c: THREE.Vector3, r: number, domains?: Set<string>): Near {
  const o = app().area.objects;
  const groups = o.unique.filter((it: any) => it.shown >= 0 && it.group.children.length && it.center.distanceTo(c) - it.radius < r && (!domains || domains.has(it.p.domain))).map((it: any) => it.group);
  const domainOf = (obj: THREE.Object3D) => {
    let q: THREE.Object3D | null = obj;
    while (q) {
      if (typeof q.userData.placement === 'number') return { idx: q.userData.placement, p: o.placements[q.userData.placement] };
      q = q.parent;
    }
    return null;
  };
  return { groups, domainOf };
}

function terrainHit(x: number, z: number, top: number): THREE.Intersection | undefined {
  ray.set(new THREE.Vector3(x, top, z), DOWN);
  ray.far = 400;
  return ray.intersectObject(app().area.terrain, true)[0];
}

/** Placement info for a hit. */
const info = (p: any) => (p ? { fid: String(p.fid), id: String(p.id), domain: String(p.domain) } : undefined);

/** Footprint ring of a building placement (world x z), shrunk by `inset` towards its centroid. */
function ringOf(p: any, inset = 0.3): Array<[number, number]> {
  const fp: Array<[number, number]> = p.anchor?.footprint ?? [];
  const cx = fp.reduce((s, q) => s + q[0], 0) / (fp.length || 1), cz = fp.reduce((s, q) => s + q[1], 0) / (fp.length || 1);
  return fp.map(([x, z]) => {
    const d = Math.hypot(x - cx, z - cz) || 1;
    const k = Math.max(0, d - inset) / d;
    return [p.at[0] + cx + (x - cx) * k, p.at[2] + cz + (z - cz) * k];
  });
}

function inRing(x: number, z: number, ring: Array<[number, number]>): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

/** The building (not a cover) whose measured footprint and height contain the point, if any. */
function buildingAt(x: number, y: number, z: number): any {
  const o = app().area.objects;
  for (const it of o.unique) {
    if (it.p.domain !== 'buildings' || it.p.anchor?.type !== 'building' || COVERS.test(it.p.id) || it.p.inputs?.coversRail) continue;
    if (Math.hypot(it.center.x - x, it.center.z - z) > it.radius + 1) continue;
    if (!inRing(x, z, ringOf(it.p))) continue;
    const box = o.boxOf(it.index);
    if (box && (y < box.min.y - 0.5 || y > box.max.y)) continue;
    return it.p;
  }
  return null;
}

// ---------------------------------------------------------------- geometry detectors

type Found = Omit<Hit, 'area' | 'cam' | 'sample' | 'distM' | 'evidence'> & { distM?: number };

/** Terrain over the road: a vertical ray finds the terrain first where the road's surface lies under it. */
function terrainThroughRoad(s: Sample): Found[] {
  const out: Found[] = [];
  const c = new THREE.Vector3(...s.at);
  const surf = nearby(c, 80, SURFACES);
  const across = [-0.35, 0, 0.35].map((f) => f * s.widthM);
  let run: Found | null = null;
  for (let i = 0; i < s.ahead.length; i++) {
    const q = s.ahead[i]!, next = s.ahead[Math.min(i + 1, s.ahead.length - 1)]!, prev = s.ahead[Math.max(0, i - 1)]!;
    let dx = next[0] - prev[0], dz = next[2] - prev[2];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    let worst = 0, where: V3 | null = null, how = '';
    for (const a of across) {
      const x = q[0] - dz * a, z = q[2] + dx * a;
      const t = terrainHit(x, z, q[1] + 30);
      if (!t) continue;
      ray.set(new THREE.Vector3(x, q[1] + 30, z), DOWN);
      ray.far = 60;
      const r = ray.intersectObjects(surf.groups, true)[0];
      let depth = 0;
      if (r) depth = t.point.y - r.point.y;
      else depth = t.point.y - q[1] - 0.1;
      if (depth > worst) [worst, where, how] = [depth, [x, t.point.y, z], r ? 'over the drawn road' : 'over the road profile (no surface drawn)'];
    }
    if (worst > POKE_M && where) {
      if (run && i > 0) {
        if (worst > run.measure) [run.measure, run.at, run.detail] = [worst, where, `terrain ${worst.toFixed(2)} m ${how}`];
      } else {
        run = { cls: 'terrain-through-road', at: where, view: 'geometry', measure: worst, detail: `terrain ${worst.toFixed(2)} m ${how}` };
        out.push(run);
      }
    } else run = null;
  }
  return out;
}

/** Buildings over the road or in the roadway (rays across it at 1 m), and the road inside a building. */
function buildingsInRoad(s: Sample): Found[] {
  const out: Found[] = [];
  const c = new THREE.Vector3(...s.at);
  const near = nearby(c, 80, new Set(['buildings']));
  const half = (s.widthM / 2) * 0.8;
  const seen = new Set<string>();
  for (let i = 0; i < s.ahead.length; i += 2) {
    const q = s.ahead[i]!, next = s.ahead[Math.min(i + 1, s.ahead.length - 1)]!, prev = s.ahead[Math.max(0, i - 1)]!;
    let dx = next[0] - prev[0], dz = next[2] - prev[2];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const inside = buildingAt(q[0], q[1] + 1, q[2]);
    if (inside && !seen.has(`in|${inside.fid}`)) {
      seen.add(`in|${inside.fid}`);
      out.push({ cls: 'inside-building', at: [q[0], q[1] + 1, q[2]], view: 'geometry', measure: 1, detail: `road inside ${inside.id}`, placement: info(inside) });
      continue;
    }
    if (half < 0.3) continue;
    for (const side of [-1, 1]) {
      ray.set(new THREE.Vector3(q[0], q[1] + 1, q[2]), new THREE.Vector3(-dz * side, 0, dx * side));
      ray.far = half;
      const h = ray.intersectObjects(near.groups, true)[0];
      if (!h) continue;
      const pl = near.domainOf(h.object)?.p;
      if (!pl || COVERS.test(pl.id) || pl.inputs?.coversRail) continue;
      const key = `wall|${pl.fid}`;
      const intrusion = half - h.distance;
      const prior = out.find((f) => f.cls === 'wall-in-road' && f.placement?.fid === pl.fid);
      if (prior) {
        if (intrusion > prior.measure) [prior.measure, prior.at] = [intrusion, [h.point.x, h.point.y, h.point.z]];
        continue;
      }
      seen.add(key);
      out.push({ cls: 'wall-in-road', at: [h.point.x, h.point.y, h.point.z], view: 'geometry', measure: intrusion, detail: `wall ${(s.widthM / 2 - h.distance).toFixed(2)} m into the ${s.highway} (half width ${(s.widthM / 2).toFixed(1)} m)`, placement: info(pl) });
    }
  }
  return out;
}

/** Ground under a plan point: the highest terrain, road, junction or bridge surface below `top`. */
function groundUnder(x: number, z: number, top: number, surf: Near): number | null {
  ray.set(new THREE.Vector3(x, top, z), DOWN);
  ray.far = 300;
  const hits = ray.intersectObjects([app().area.terrain, ...surf.groups], true);
  return hits[0]?.point.y ?? null;
}

/** Debug: every hit of a vertical ray from `top` down at x, z (terrain and the shown objects), with what it hit. */
export function column(x: number, z: number, top: number): Array<{ y: number; what: string }> {
  const o = app().area.objects;
  ray.set(new THREE.Vector3(x, top, z), DOWN);
  ray.far = 600;
  return ray.intersectObjects([app().area.terrain, ...o.pickables()], true).map((h) => {
    const i = o.placementOf(h);
    return { y: +h.point.y.toFixed(2), what: i === null ? `terrain:${h.object.name}` : `${o.placements[i].domain}:${o.placements[i].id}` };
  });
}

/**
 * A measured part that hangs on another building (a roof or a canopy stored as its own object):
 * another building's box, reaching lower, touches its box.
 */
function attached(idx: number, box: THREE.Box3, reach = 0.5): boolean {
  const o = app().area.objects;
  const grown = box.clone().expandByScalar(reach);
  for (const it of o.unique) {
    if (it.index === idx || it.p.domain !== 'buildings' || it.shown < 0) continue;
    if (Math.hypot(it.center.x - (box.min.x + box.max.x) / 2, it.center.z - (box.min.z + box.max.z) / 2) > it.radius + grown.max.x - grown.min.x + grown.max.z - grown.min.z) continue;
    const b: THREE.Box3 | null = o.boxOf(it.index);
    if (b && b.intersectsBox(grown) && b.min.y < box.min.y - FLOAT_M) return true;
  }
  return false;
}

/** Objects floating over, or sunk into, what is under them (terrain, road, bridge deck). */
function standing(s: Sample, done: Set<number>): Found[] {
  const out: Found[] = [];
  const a = app(), o = a.area.objects;
  const mid = s.ahead[Math.floor(s.ahead.length / 2)] ?? s.at;
  const c = new THREE.Vector3(...mid);
  const R = 35;
  const surf = nearby(c, R + 40, SURFACES);
  const check = (idx: number, instanced: boolean) => {
    if (done.has(idx)) return;
    done.add(idx);
    const p = o.placements[idx];
    if (!p || !STANDING.has(p.domain) || MOUNTED.test(p.id) || p.bridge) return;
    const box: THREE.Box3 | null = o.boxOf(idx);
    if (!box || box.isEmpty()) return;
    const h = box.max.y - box.min.y;
    if (h < 0.2) return;
    const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
    const hx = (box.max.x - box.min.x) * 0.35, hz = (box.max.z - box.min.z) * 0.35;
    // Instanced objects (trees, props) stand at their placement: probe at the base; others over their plan.
    const probes: Array<[number, number]> = instanced ? [[p.at[0], p.at[2]]] : [[cx, cz], [cx - hx, cz - hz], [cx + hx, cz - hz], [cx - hx, cz + hz], [cx + hx, cz + hz]];
    const gs = probes.map(([x, z]) => groundUnder(x, z, box.max.y + 2, surf)).filter((g): g is number => g !== null);
    if (!gs.length) return;
    const gap = Math.min(...gs.map((g) => box.min.y - g));
    if (gap > FLOAT_M && !(p.domain === 'buildings' && attached(idx, box, COVERS.test(p.id) || MOUNTED.test(p.id) ? 1.5 : 0.5))) {
      out.push({ cls: 'floating', at: [cx, box.min.y, cz], view: 'geometry', measure: gap, detail: `${p.id} ${gap.toFixed(2)} m above the ground (base ${box.min.y.toFixed(2)}, ground ${gs.map((g) => g.toFixed(2)).join('/')}, height ${h.toFixed(1)})`, placement: info(p) });
      return;
    }
    if (p.domain === 'buildings') return; // measured walls reach below the ground by design
    const sunk = (Math.min(...gs) - box.min.y) / h;
    if (sunk > BURIED_SHARE) out.push({ cls: 'buried', at: [cx, Math.min(...gs), cz], view: 'geometry', measure: Math.min(1, sunk), detail: `${p.id}: ${(sunk * 100).toFixed(0)} % of its ${h.toFixed(1)} m under the ground`, placement: info(p) });
  };
  for (const it of o.unique) if (it.shown >= 0 && it.center.distanceTo(c) < R + it.radius) check(it.index, false);
  for (const set of o.sets) set.members.forEach((idx: number, k: number) => {
    if (set.positions[k].distanceTo(c) < R) check(idx, true);
  });
  return out;
}

/** Lift ropes through buildings, terrain or bridges; poles through buildings and decks. */
function ropesAndPoles(s: Sample, doneLifts: Set<number>, donePoles: Set<number>): Found[] {
  const out: Found[] = [];
  const a = app(), o = a.area.objects;
  const c = new THREE.Vector3(...s.at);
  for (const it of o.unique) {
    if (it.p.domain !== 'lifts' || doneLifts.has(it.index) || it.center.distanceTo(c) > it.radius + 300) continue;
    doneLifts.add(it.index);
    let rope: any = null;
    it.group.traverse((q: THREE.Object3D) => (rope ??= q.userData.rope ?? null));
    const pts: Array<[number, number]> = it.p.anchor?.points ?? [];
    if (!rope || pts.length < 2 || !rope.supports?.length) continue;
    const line: V3[] = pts.map(([x, z]) => [x + it.p.at[0], 0, z + it.p.at[2]]);
    const sup = rope.supports as Array<{ s: number; y: number }>;
    const yAt = (sv: number) => {
      for (let i = 1; i < sup.length; i++) if (sv <= sup[i]!.s) {
        const t = (sv - sup[i - 1]!.s) / (sup[i]!.s - sup[i - 1]!.s || 1);
        return it.p.at[1] + sup[i - 1]!.y + (sup[i]!.y - sup[i - 1]!.y) * t;
      }
      return it.p.at[1] + sup[sup.length - 1]!.y;
    };
    const s0 = sup[0]!.s + 3, s1 = sup[sup.length - 1]!.s - 3;
    const near = nearby(c, 2000, new Set(['buildings', 'bridges']));
    const targets = [a.area.terrain, ...near.groups];
    const posAt = (sv: number): V3 => {
      let acc = 0;
      for (let i = 1; i < line.length; i++) {
        const l = Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![2] - line[i - 1]![2]);
        if (acc + l >= sv) {
          const t = (sv - acc) / (l || 1);
          return [line[i - 1]![0] + (line[i]![0] - line[i - 1]![0]) * t, yAt(sv), line[i - 1]![2] + (line[i]![2] - line[i - 1]![2]) * t];
        }
        acc += l;
      }
      return [line[line.length - 1]![0], yAt(sv), line[line.length - 1]![2]];
    };
    for (let sv = s0; sv < s1; sv += 5) {
      const p0 = posAt(sv), p1 = posAt(Math.min(sv + 5, s1));
      const from = new THREE.Vector3(...p0), dir = new THREE.Vector3(...p1).sub(from);
      const len = dir.length();
      if (len < 0.1) continue;
      ray.set(from, dir.normalize());
      ray.far = len;
      const h = ray.intersectObjects(targets, true)[0];
      if (!h) continue;
      const pl = near.domainOf(h.object)?.p;
      out.push({ cls: 'rope-through-mesh', at: [h.point.x, h.point.y, h.point.z], view: 'geometry', measure: 1, detail: `${it.p.id} rope through ${pl ? pl.id : 'the terrain'}`, placement: info(it.p) });
      break;
    }
  }
  // Poles: thin, tall props (lamps, flagpoles, sign poles).
  const surf = nearby(c, 80, new Set(['buildings', 'bridges']));
  for (const set of o.sets) set.members.forEach((idx: number, k: number) => {
    if (donePoles.has(idx) || set.positions[k].distanceTo(c) > 40) return;
    donePoles.add(idx);
    const p = o.placements[idx];
    if (!p || p.domain !== 'points') return;
    const box: THREE.Box3 | null = o.boxOf(idx);
    if (!box || box.isEmpty()) return;
    const h = box.max.y - box.min.y;
    if (h < 2.5 || Math.max(box.max.x - box.min.x, box.max.z - box.min.z) > 1.2) return;
    const inB = buildingAt(p.at[0], box.min.y + 1, p.at[2]);
    if (inB) {
      out.push({ cls: 'pole-through-mesh', at: [p.at[0], box.min.y + 1, p.at[2]], view: 'geometry', measure: 1, detail: `${p.id} inside ${inB.id}`, placement: info(p) });
      return;
    }
    ray.set(new THREE.Vector3(p.at[0], box.max.y - 0.05, p.at[2]), DOWN);
    ray.far = Math.max(0, h - 0.4);
    const hit = ray.intersectObjects(surf.groups, true)[0];
    if (hit) out.push({ cls: 'pole-through-mesh', at: [hit.point.x, hit.point.y, hit.point.z], view: 'geometry', measure: 1, detail: `${p.id} through ${surf.domainOf(hit.object)?.p?.id ?? 'a mesh'}`, placement: info(p) });
  });
  return out;
}

// ---------------------------------------------------------------- image detectors

let rt: THREE.WebGLRenderTarget | null = null;
function frame(): Uint8Array {
  const a = app(), r: THREE.WebGLRenderer = a.view.renderer;
  rt ??= new THREE.WebGLRenderTarget(W, H, { depthBuffer: true, samples: 0 });
  const cam: THREE.PerspectiveCamera = a.view.camera;
  const aspect = cam.aspect;
  cam.aspect = W / H;
  cam.updateProjectionMatrix();
  r.setRenderTarget(rt);
  r.render(a.view.scene, cam);
  const px = new Uint8Array(W * H * 4);
  r.readRenderTargetPixels(rt, 0, 0, W, H, px);
  r.setRenderTarget(null);
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
  // Rows from the top, as the blob coordinates are used.
  const out = new Uint8Array(px.length);
  for (let y = 0; y < H; y++) out.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
  return out;
}

/** World point and placement under a pixel of the off-screen frame (x, y from the top-left). */
function under(x: number, y: number): { at: V3; distM: number; p: any } | null {
  const a = app(), cam: THREE.PerspectiveCamera = a.view.camera;
  const aspect = cam.aspect;
  cam.aspect = W / H;
  cam.updateProjectionMatrix();
  const rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2((x / W) * 2 - 1, -(y / H) * 2 + 1), cam);
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
  const hits = rc.intersectObjects([...a.area.objects.pickables(), a.area.terrain], true);
  const h = hits[0];
  if (!h) {
    const g = a.area.field.raycast(rc.ray, 3000);
    return g ? { at: [g.x, g.y, g.z], distM: g.distanceTo(cam.position), p: null } : null;
  }
  const idx = a.area.objects.placementOf(h);
  return { at: [h.point.x, h.point.y, h.point.z], distM: h.distance, p: idx === null ? null : a.area.objects.placements[idx] };
}

/** Pixel direction ray of the off-screen frame. */
function pixelRay(x: number, y: number): THREE.Ray {
  const cam: THREE.PerspectiveCamera = app().view.camera;
  const aspect = cam.aspect;
  cam.aspect = W / H;
  cam.updateProjectionMatrix();
  const rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2((x / W) * 2 - 1, -(y / H) * 2 + 1), cam);
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
  return rc.ray;
}

interface ImageFound extends Found {
  box: [number, number, number, number];
}

function blobHits(cls: BugClass, mask: Uint8Array, minShare: number, what: string): ImageFound[] {
  const out: ImageFound[] = [];
  for (const b of blobs(mask, W, H, Math.max(4, Math.round(minShare * W * H))).slice(0, 6)) {
    const u = under(b.cx, b.cy);
    // Nothing pickable under the blob (sky, far terrain): a point 150 m along its ray.
    const far = pixelRay(b.cx, b.cy).at(150, new THREE.Vector3());
    out.push({
      cls, at: u?.at ?? [far.x, far.y, far.z], view: 'rider', measure: b.n / (W * H), distM: u?.distM ?? 150,
      detail: `${what}: ${b.n} px (${((100 * b.n) / (W * H)).toFixed(2)} % of the frame)${u?.p ? ` on ${u.p.id}` : ''}`,
      placement: info(u?.p), box: [b.x0 / W, b.y0 / H, (b.x1 + 1) / W, (b.y1 + 1) / H],
    });
  }
  return out;
}

function zFighting(): ImageFound[] {
  const cam: THREE.PerspectiveCamera = app().view.camera;
  const r: THREE.WebGLRenderer = app().view.renderer;
  const a = frame();
  // Same shadow map for both frames: shadow edges move with the frustum and are not z-fighting.
  const auto = r.shadowMap.autoUpdate;
  r.shadowMap.autoUpdate = false;
  const near = cam.near;
  cam.near = near * NEAR_JITTER;
  cam.updateProjectionMatrix();
  const b = frame();
  cam.near = near;
  cam.updateProjectionMatrix();
  r.shadowMap.autoUpdate = auto;
  return blobHits('z-fighting', dense(diffMask(a, b, DIFF), W, H, 2), 0.00015, 'flicker between two depths of the same view');
}

/** Holes nearer the world's edge than this are the edge itself. */
const EDGE_M = 25;
/** Domains drawn as water (a mirror: the hole pass sees its background through it). */
const WATER = new Set(['water', 'waterways']);

function holes(): ImageFound[] {
  const a = app(), scene: THREE.Scene = a.view.scene;
  const hidden: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (o.visible && /^(sky|precipitation|cloud)/i.test(o.name)) hidden.push(o);
  });
  for (const o of hidden) o.visible = false;
  const bg = scene.background, fog = scene.fog;
  scene.background = new THREE.Color(1, 0, 1);
  scene.fog = null;
  const px = frame();
  scene.background = bg;
  scene.fog = fog;
  for (const o of hidden) o.visible = true;
  const cam: THREE.PerspectiveCamera = a.view.camera;
  const mask = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (px[i * 4]! > 200 && px[i * 4 + 1]! < 70 && px[i * 4 + 2]! > 200) mask[i] = 1;
  const out: ImageFound[] = [];
  for (const b of blobs(mask, W, H, Math.round(0.0001 * W * H))) {
    // A hole only where the terrain says there is ground along the pixel's ray (within the drawn distance).
    // Probe pixels of the blob itself (not its box corners, which may lie on terrain beside it).
    const inBlob: Array<[number, number]> = [];
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (mask[y * W + x]) inBlob.push([x, y]);
    const step = Math.max(1, Math.floor(inBlob.length / 12));
    const probes = inBlob.filter((_, i) => i % step === 0).slice(0, 12);
    let ground = 0, dist = Infinity, at: THREE.Vector3 | null = null;
    for (const [x, y] of probes) {
      const g = a.area.field.raycast(pixelRay(x, y), cam.far * 0.9);
      if (g) {
        ground++;
        const d = g.distanceTo(cam.position);
        if (d < dist) [dist, at] = [d, g];
      }
    }
    if (ground < 0.75 * probes.length || !at) continue;
    // Not past the world's edge (the terrain ends there by design) and not a water surface, which
    // mirrors the (magenta) background.
    if (Math.max(Math.abs(at.x), Math.abs(at.z)) > a.area.field.half - EDGE_M) continue;
    const mid = inBlob[inBlob.length >> 1]!, u = under(mid[0], mid[1]);
    if (u?.p && WATER.has(u.p.domain)) continue;
    out.push({ cls: 'hole', at: [at.x, at.y, at.z], view: 'rider', measure: b.n / (W * H), distM: dist, detail: `sky or background through the ground: ${b.n} px`, box: [b.x0 / W, b.y0 / H, (b.x1 + 1) / W, (b.y1 + 1) / H] });
    if (out.length >= 6) break;
  }
  return out;
}

async function lodPops(): Promise<ImageFound[]> {
  const a = app(), o = a.area.objects;
  const before = frame();
  const scale = o.lodScale;
  o.lodScale = scale * LOD_STEP;
  await settle(camString(), 20000);
  const after = frame();
  o.lodScale = scale;
  await settle(camString(), 20000);
  return blobHits('lod-pop', dense(diffMask(before, after, DIFF * 1.5), W, H, 3), 0.0008, `change when the detail distances grow ${Math.round((LOD_STEP - 1) * 100)} %`);
}

function camString(): string {
  const cam: THREE.PerspectiveCamera = app().view.camera;
  const d = cam.getWorldDirection(new THREE.Vector3());
  const yaw = (Math.atan2(-d.x, -d.z) * 180) / Math.PI, pitch = (Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)) * 180) / Math.PI;
  return [cam.position.x, cam.position.y, cam.position.z, yaw, pitch].map((v) => v.toFixed(2)).join(',');
}

// ---------------------------------------------------------------- evidence

function blank(g: CanvasRenderingContext2D, w: number, h: number): boolean {
  const d = g.getImageData(0, 0, w, h).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4 * 97) sum += d[i]! + d[i + 1]! + d[i + 2]!;
  return sum / (d.length / (4 * 97)) < 6;
}

/** The current view as a JPEG data URL with the hits marked (boxes for image hits, rings for points). */
function evidence(marks: Array<{ at?: V3; box?: [number, number, number, number]; label: string }>): string {
  const a = app();
  a.view.render();
  const src: HTMLCanvasElement = a.view.renderer.domElement;
  const w = 800, h = Math.round((800 * src.height) / src.width);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.drawImage(src, 0, 0, w, h);
  // A frame drawn while the canvas was being reset comes out black: draw it once more.
  for (let k = 0; k < 2 && blank(g, w, h); k++) {
    a.view.renderer.setRenderTarget(null);
    a.frame();
    g.drawImage(src, 0, 0, w, h);
  }
  g.lineWidth = 3;
  g.font = 'bold 14px sans-serif';
  const cam: THREE.PerspectiveCamera = a.view.camera;
  for (const m of marks) {
    let x0: number, y0: number, x1: number, y1: number;
    if (m.box) [x0, y0, x1, y1] = [m.box[0] * w, m.box[1] * h, m.box[2] * w, m.box[3] * h];
    else if (m.at) {
      const v = new THREE.Vector3(...m.at).project(cam);
      if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) continue;
      const x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h;
      [x0, y0, x1, y1] = [x - 14, y - 14, x + 14, y + 14];
    } else continue;
    g.strokeStyle = '#ff00ff';
    g.strokeRect(x0 - 3, y0 - 3, x1 - x0 + 6, y1 - y0 + 6);
    g.fillStyle = '#ff00ff';
    g.fillText(m.label, x0, Math.max(14, y0 - 6));
  }
  return c.toDataURL('image/jpeg', 0.8);
}

// ---------------------------------------------------------------- lines and bridges (area-wide)

type Line = { p: any; tags: Record<string, unknown>; pts: V3[]; half: number };

/** Lines of a domain set as world polylines (x, surface y, z) with their tags and half width. */
function linesOf(domains: Set<string>): Line[] {
  const out: Line[] = [];
  for (const p of app().area.doc.placements) {
    if (!domains.has(p.domain) || p.anchor?.type !== 'line' || (p.anchor.points?.length ?? 0) < 2) continue;
    const tags = p.inputs?.osm ?? {};
    if (tags.tunnel && tags.tunnel !== 'no') continue;
    const hs: number[] = p.heights ?? [];
    const pts: V3[] = p.anchor.points.map(([x, z]: [number, number], i: number) => [x + p.at[0], p.at[1] + (hs[i] ?? 0), z + p.at[2]]);
    const w = Number(p.inputs?.widthM);
    const half = (Number.isFinite(w) && w > 0 ? w : p.domain === 'rail' ? 4.4 : DEFAULT_WIDTH[String(tags.highway ?? '')] ?? 3) / 2;
    out.push({ p, tags, pts, half });
  }
  return out;
}

/** Plan crossing of segment ab with cd: point and the parameters along each. */
function crossing(a: V3, b: V3, c: V3, d: V3): { t: number; u: number } | null {
  const rx = b[0] - a[0], rz = b[2] - a[2], sx = d[0] - c[0], sz = d[2] - c[2];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sz - (c[2] - a[2]) * sx) / den, u = ((c[0] - a[0]) * rz - (c[2] - a[2]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
}

const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Sharp turns of every road and rail line against its class minimum radius. */
export function sharpKinks(): Array<Found & { cam: string }> {
  const out: Array<Found & { cam: string }> = [];
  for (const l of linesOf(new Set(['roads', 'rail', 'bridges']))) {
    const min = minRadiusOf(l.tags, typeof l.p.inputs?.region === 'string' ? l.p.inputs.region : undefined);
    if (!min) continue;
    for (const k of kinks(l.pts.map((q) => [q[0], q[2]] as V2), min.r / FLOOR_TOLERANCE)) {
      // Height and direction at the kink: from the nearest vertex.
      let best = 0, bd = Infinity;
      l.pts.forEach((q, i) => {
        const d = Math.hypot(q[0] - k.at[0], q[2] - k.at[1]);
        if (d < bd) [best, bd] = [i, d];
      });
      const q = l.pts[best]!, prev = l.pts[Math.max(0, best - 1)]!, next = l.pts[Math.min(l.pts.length - 1, best + 1)]!;
      let dx = next[0] - prev[0], dz = next[2] - prev[2];
      const n = Math.hypot(dx, dz) || 1;
      dx /= n;
      dz /= n;
      const eye: V3 = [k.at[0] - dx * 14, q[1] + (l.p.domain === 'rail' ? 4 : 1.6), k.at[1] - dz * 14];
      const yaw = (Math.atan2(-dx, -dz) * 180) / Math.PI;
      out.push({
        cls: 'sharp-kink', at: [k.at[0], q[1], k.at[1]], view: 'geometry', measure: 1 - k.r / min.r,
        detail: `${min.cls} turns at radius ${k.r.toFixed(1)} m (minimum ${min.r} m): ${k.turnDeg.toFixed(0)}° within 6 m`,
        placement: info(l.p), cam: [...eye, yaw, -8].map((v) => v.toFixed(1)).join(','),
      });
    }
  }
  return out;
}

/** Bridges: supports in the ways under them, the space under them closed, parts outside their plan. */
export async function bridges(name: string, maxImages = 40): Promise<SampleResult> {
  const t0 = performance.now();
  freeze();
  const a = app(), o = a.area.objects;
  const hits: SampleResult['hits'] = [];
  const images: Record<string, string> = {};
  const under = linesOf(new Set(['roads', 'rail', 'waterways'])).filter((l) => !l.p.bridge);
  const roadsAll = linesOf(new Set(['roads', 'rail']));
  let settled = true, shots = 0;
  for (const it of o.unique) {
    if (it.p.domain !== 'bridges' || it.p.anchor?.type !== 'line') continue;
    const deck: V3[] = it.p.anchor.points.map(([x, z]: [number, number], i: number) => [x + it.p.at[0], it.p.at[1] + (it.p.heights?.[i] ?? 0), z + it.p.at[2]]);
    const tags = it.p.inputs?.osm ?? {};
    const dw = Number(it.p.inputs?.widthM);
    const deckHalf = (Number.isFinite(dw) && dw > 0 ? dw : tags.railway ? 4.4 : DEFAULT_WIDTH[String(tags.highway ?? '')] ?? 6) / 2 + 0.5;
    // Ways passing under the deck.
    const crossings: Array<{ l: Line; at: V3; dir: V2; deckY: number }> = [];
    for (const l of under) {
      for (let i = 1; i < l.pts.length; i++) for (let j = 1; j < deck.length; j++) {
        const c = crossing(l.pts[i - 1]!, l.pts[i]!, deck[j - 1]!, deck[j]!);
        if (!c) continue;
        const at = lerp3(l.pts[i - 1]!, l.pts[i]!, c.t), deckY = lerp3(deck[j - 1]!, deck[j]!, c.u)[1];
        if (at[1] > deckY - 2.5) continue;
        const dx = l.pts[i]![0] - l.pts[i - 1]![0], dz = l.pts[i]![2] - l.pts[i - 1]![2], n = Math.hypot(dx, dz) || 1;
        crossings.push({ l, at, dir: [dx / n, dz / n], deckY });
      }
    }
    // Build the bridge at full detail, seen from the first way under it (or from beside it).
    const mid = deck[Math.floor(deck.length / 2)]!;
    const look = crossings[0];
    const cam = look
      ? `${look.at[0] - look.dir[0] * 25},${look.at[1] + 1.6},${look.at[2] - look.dir[1] * 25},${(Math.atan2(-look.dir[0], -look.dir[1]) * 180) / Math.PI},${(Math.atan2(look.deckY - look.at[1] - 1.6, 25) * 180) / Math.PI * 0.5}`
      : `${mid[0] + 30},${mid[1] + 6},${mid[2] + 30},${(Math.atan2(30, 30) * 180) / Math.PI},-8`;
    settled = (await settle(cam, 20000)) && settled;
    const found: Found[] = [];
    for (const x of crossings) {
      const isWater = x.l.p.domain === 'waterways';
      const half = x.l.half * (isWater ? 0.9 : 0.8);
      const n: V2 = [-x.dir[1], x.dir[0]];
      const reach = deckHalf + 10;
      const blocked = [-1, -0.5, 0, 0.5, 1].map((f) => {
        const o3 = new THREE.Vector3(x.at[0] + n[0] * f * half - x.dir[0] * reach, x.at[1] + (isWater ? 0.5 : 1.0), x.at[2] + n[1] * f * half - x.dir[1] * reach);
        ray.set(o3, new THREE.Vector3(x.dir[0], 0, x.dir[1]));
        ray.far = 2 * reach;
        return ray.intersectObject(it.group, true)[0] ?? null;
      });
      const nb = blocked.filter(Boolean).length;
      const what = `${x.l.p.domain === 'waterways' ? 'water' : String(x.l.tags.highway ?? x.l.tags.railway ?? x.l.p.domain)} ${x.l.p.fid}`;
      if (nb === blocked.length) {
        const h = blocked[2]!;
        found.push({ cls: 'closed-under-bridge', at: [h.point.x, h.point.y, h.point.z], view: 'geometry', measure: 1, detail: `${it.p.id}: the ${what} under it is closed (${nb} of ${blocked.length} rays across it blocked, deck ${(x.deckY - x.at[1]).toFixed(1)} m above)`, placement: info(it.p) });
      } else if (nb && !isWater) {
        const h = blocked.find(Boolean)!;
        found.push({ cls: 'pier-in-way', at: [h.point.x, h.point.y, h.point.z], view: 'geometry', measure: nb / blocked.length, detail: `${it.p.id}: a support stands in the ${what} (${nb} of ${blocked.length} rays across its width blocked)`, placement: info(it.p) });
      }
    }
    // Parts outside the plan: vertices farther than deckHalf + 3 m to the side of the deck line, or 8 m beyond its ends.
    const cells = new Map<string, { n: number; at: V3; excess: number }>();
    it.group.updateMatrixWorld(true);
    it.group.traverse((m: any) => {
      if (!m.isMesh || !m.visible || !m.geometry?.attributes?.position) return;
      const pos = m.geometry.attributes.position, v = new THREE.Vector3();
      const stride = Math.max(1, Math.floor(pos.count / 20000));
      for (let i = 0; i < pos.count; i += stride) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        let lat = Infinity, beyond = 0;
        for (let j = 1; j < deck.length; j++) {
          const p0 = deck[j - 1]!, p1 = deck[j]!;
          const dx = p1[0] - p0[0], dz = p1[2] - p0[2], l2 = dx * dx + dz * dz || 1;
          const t = ((v.x - p0[0]) * dx + (v.z - p0[2]) * dz) / l2;
          const tc = Math.max(0, Math.min(1, t));
          const d = Math.hypot(p0[0] + dx * tc - v.x, p0[2] + dz * tc - v.z);
          if (d < lat) {
            lat = d;
            beyond = (j === 1 && t < 0) || (j === deck.length - 1 && t > 1) ? d : 0;
          }
        }
        const excess = beyond ? beyond - 8 : lat - deckHalf - 3;
        if (excess <= 0) continue;
        const k = `${Math.round(v.x / 3)},${Math.round(v.z / 3)}`;
        const c = cells.get(k);
        if (c) {
          c.n++;
          if (excess > c.excess) [c.excess, c.at] = [excess, [v.x, v.y, v.z]];
        } else cells.set(k, { n: 1, at: [v.x, v.y, v.z], excess });
      }
    });
    const parts = [...cells.values()].filter((c) => c.n >= 3).sort((p, q) => q.excess - p.excess);
    if (parts.length) {
      const worst = parts[0]!;
      const onWay = roadsAll.find((l) => l.p.fid !== it.p.fid && l.pts.some((q, i) => i > 0 && segDist(worst.at, l.pts[i - 1]!, q) < l.half));
      found.push({ cls: 'bridge-part-outside', at: worst.at, view: 'geometry', measure: worst.excess, detail: `${it.p.id}: parts ${worst.excess.toFixed(1)} m outside its plan in ${parts.length} places${onWay ? `, on ${String(onWay.tags.highway ?? onWay.tags.railway ?? onWay.p.domain)} ${onWay.p.fid}` : ''}`, placement: info(it.p) });
    }
    if (!found.length) continue;
    let file: string | undefined;
    if (shots < maxImages) {
      file = `${name}-${String(shots).padStart(3, '0')}.jpg`;
      images[file] = evidence(found.map((f) => ({ at: f.at, label: f.cls })));
      shots++;
    }
    const eye = a.view.camera.position as THREE.Vector3;
    for (const f of found) hits.push({ ...f, distM: eye.distanceTo(new THREE.Vector3(...f.at)), cam, evidence: file });
  }
  return { hits, images, ms: performance.now() - t0, settled, times: {} };
}

function segDist(p: V3, a: V3, b: V3): number {
  const dx = b[0] - a[0], dz = b[2] - a[2], l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / l2));
  return Math.hypot(a[0] + dx * t - p[0], a[2] + dz * t - p[2]);
}

/** Sharp kinks with evidence for the worst `maxImages`. */
export async function kinkPass(name: string, maxImages = 30): Promise<SampleResult> {
  const t0 = performance.now();
  freeze();
  const found = sharpKinks().sort((p, q) => q.measure - p.measure);
  const hits: SampleResult['hits'] = [];
  const images: Record<string, string> = {};
  let settled = true;
  for (let i = 0; i < found.length; i++) {
    const f = found[i]!;
    let file: string | undefined;
    if (i < maxImages) {
      settled = (await settle(f.cam, 15000)) && settled;
      file = `${name}-${String(i).padStart(3, '0')}.jpg`;
      images[file] = evidence([{ at: f.at, label: 'sharp-kink' }]);
    }
    const c = f.cam.split(',').map(Number);
    hits.push({ ...f, distM: Math.hypot(c[0]! - f.at[0], c[2]! - f.at[2]), evidence: file });
  }
  return { hits, images, ms: performance.now() - t0, settled, times: {} };
}

// ---------------------------------------------------------------- one sample

export interface SampleResult {
  hits: Array<Omit<Hit, 'area' | 'sample'>>;
  images: Record<string, string>;
  ms: number;
  settled: boolean;
  /** Time per stage (ms). */
  times: Record<string, number>;
}

const doneStanding = new Set<number>(), doneLifts = new Set<number>(), donePoles = new Set<number>();
/** Forget which objects were checked (a new area). */
export function reset(): void {
  doneStanding.clear();
  doneLifts.clear();
  donePoles.clear();
}

/** Rides one sample: both views, every detector; evidence images by name. */
/** Whether the WebGL context is gone: every frame read after that is meaningless. */
export function lost(): boolean {
  return (app().view.renderer as THREE.WebGLRenderer).getContext().isContextLost();
}

export async function ride(s: Sample, name: string, opts: { image?: boolean; lod?: boolean; zfight?: boolean } = {}): Promise<SampleResult> {
  const t0 = performance.now();
  freeze();
  const views = viewsOf(s);
  const out: SampleResult['hits'] = [];
  const images: Record<string, string> = {};
  const times: Record<string, number> = {};
  let tick = performance.now();
  const lap = (k: string) => {
    const t = performance.now();
    times[k] = Math.round((times[k] ?? 0) + t - tick);
    tick = t;
  };
  let settled = await settle(views[0]!.cam);
  lap('settle');
  const rider = new THREE.Vector3(...views[0]!.eye);
  // Geometry along the road ahead.
  const geo: Found[] = [...terrainThroughRoad(s), ...buildingsInRoad(s), ...standing(s, doneStanding), ...ropesAndPoles(s, doneLifts, donePoles)];
  // Only the rider's eye: the chase camera is the crawl's own, not something a rider meets.
  for (const v of views) {
    if (v.view !== 'rider') continue;
    const b = buildingAt(v.eye[0], v.eye[1], v.eye[2]);
    if (b) geo.push({ cls: 'inside-building', at: v.eye, view: 'geometry', measure: 1, detail: `${v.view} camera inside ${b.id}`, placement: info(b) });
  }
  lap('geometry');
  if (geo.length) {
    const file = `${name}-rider.jpg`;
    images[file] = evidence(geo.map((f) => ({ at: f.at, label: f.cls })));
    for (const f of geo) out.push({ ...f, distM: rider.distanceTo(new THREE.Vector3(...f.at)), cam: views[0]!.cam, evidence: file });
  }
  // Images per view.
  if (opts.image !== false) for (const v of views) {
    if (v.view !== 'rider') settled = (await settle(v.cam)) && settled;
    lap('settle');
    // Z-fighting by near-plane jitter is off by default: with the logarithmic depth buffer it finds
    // no planted coincident surfaces (no recall), and its hits were shadow and light changes.
    const found: ImageFound[] = [...(opts.zfight ? zFighting() : []), ...holes()];
    lap('holes');
    if (opts.lod !== false) found.push(...(await lodPops()));
    lap('lod');
    if (!found.length) continue;
    const file = `${name}-${v.view}-img.jpg`;
    images[file] = evidence(found.map((f) => ({ box: f.box, label: f.cls })));
    for (const f of found) {
      out.push({ cls: f.cls, at: f.at, measure: f.measure, detail: f.detail, placement: f.placement, view: v.view, distM: f.distM ?? 0, cam: v.cam, evidence: file });
    }
  }
  lap('evidence');
  return { hits: out, images, ms: performance.now() - t0, settled, times };
}
export { THREE };
/** For hand checks of the image detectors. */
export const debug = { frame: () => frame(), zFighting: () => zFighting(), holes: () => holes(), W, H };
