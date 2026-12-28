/**
 * kind: water-study: GPT chapter 03's scene (`build()` in main.js), for the viewer's showroom
 * only. Water surfaces build it around themselves; shore, river-bed, harbour and reservoir
 * ensembles use it as a `preview.slots` entry with `follow: true`. The game never builds it.
 *
 * Ported in GPT's own frame and numbers: x towards the water, z along the road, the road top at
 * y = 0 and the water at `level` (GPT −0.59 m; reservoir −3.5 m):
 *
 * - the test road (6 m asphalt at x = −4, gravel verges, centre dashes, delineators every 9 m);
 * - the land (x < 0) with spruces 13–38 m behind the road;
 * - the near bank strip from the verge down under the waterline (gravel, sand, grass or
 *   drawdown colour), the water from `start` (GPT: 3 m; 1 m for walled shores; 9 m beach;
 *   12 m reservoir) `widthM` wide, its edge wobbling as GPT's `left(z)` / `right(z)`;
 *   small waters (pond, small lake) close to a lens over ±`small` metres;
 * - the far bank strip and plot with trees, a tree row past the far end, end walls with rocks;
 * - the extras of GPT's scene types: stones along the waterline, boulders in a torrent or
 *   stream, gravel bars, reeds and floating leaves, the rock wall behind mountain shores, quay
 *   and canal walls.
 *
 * The scene is placed so GPT's x = `lineAtM` lies on the anchor line (shores: the waterline;
 * rivers: the centre line; reservoir: the full-supply line at GPT x = 0), GPT's +x points to the
 * right of the line (the water side) and GPT's y = `lineY` sits at the line's height. It sets
 * GPT's Rider view (`userData.rider`) and Raised view (`userData.orbit`), and leaves everything
 * out of the camera framing box.
 */
import * as THREE from 'three';
import type { Anchor, BuildContext, Built, Generator, Vec2 } from '../../core/generator.ts';
import { defaultAnchor } from '../../core/geometry.ts';
import { rng, seedFor } from '../../core/random.ts';
import { gptTree, type Site } from '../environment/showroom.ts';
import { Instances } from '../environment/instances.ts';

const EDGE: Record<string, string> = { gravel: '#b5a999', sand: '#dfc591', grass: '#899b50', drawdown: '#b38d69' };
const STONE = '#948e80';
const WHITE = '#f6f2dc';

function value<T>(ctx: BuildContext, entry: Record<string, unknown>, key: string, fallback: T): T {
  const v = ctx.inputs[key] ?? entry[key];
  return (v === undefined || v === null ? fallback : v) as T;
}

type Edge = (z: number) => [number, number];

/** GPT's `strip(a, b)`: a band between two edge functions [x, y] of z, over z ∈ [−limit, limit]. */
function strip(a: Edge, b: Edge, limit: number, segments: number): THREE.BufferGeometry {
  const v: number[] = [], index: number[] = [], uv: number[] = [];
  for (let j = 0; j <= segments; j++) {
    const z = limit * ((2 * j) / segments - 1);
    const A = a(z), B = b(z);
    v.push(A[0], A[1], z, B[0], B[1], z);
    uv.push(A[0], z, B[0], z);
    // A at x small, B at x large, z rising: (A_j, A_j+1, B_j) faces up for this winding.
    if (j) {
      const q = j * 2;
      index.push(q - 2, q, q - 1, q - 1, q, q + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export const waterStudyKind: Generator = {
  kind: 'water-study',
  anchor: 'line',
  build(entry, ctx): Built {
    const e = entry as unknown as Record<string, unknown>;
    const get = <T>(key: string, fallback: T) => value<T>(ctx, e, key, fallback);
    const anchor: Anchor = ctx.anchor ?? defaultAnchor('line');
    const points = anchor.type === 'line' || anchor.type === 'path' ? anchor.points : (defaultAnchor('line') as { points: Vec2[] }).points;

    const water = get('water', 'surfaces/water/lake');
    const w = get('widthM', 40);
    const y = get('level', -0.59);
    const start = get('start', 3);
    const centred = get('centred', false);
    const lineAt = get('lineAtM', centred ? start + w / 2 : start);
    const originZ = get('originZ', 0);
    const lineY = get('lineY', y);
    const hard = get('hard', false);
    const straight = get('straight', false);
    const wiggle = get('wiggle', hard ? 0 : 1);
    const small = get('small', 0);
    const edge = get<string>('edge', 'gravel');
    const farBank = get<string>('farBank', 'grass');
    const look = get<Record<string, unknown> | undefined>('look', undefined);
    const keep = [1, 0.6, 0.35, 0.15][ctx.lod]!;
    const r = rng(seedFor(ctx.seed, 'gpt-water-scene'));
    const rand = () => r.next();

    const limit = small || 84;
    const lens = (z: number) => (small ? Math.min(1, (z / small) ** 2) : 0);
    const left = (z: number) => start + wiggle * (0.64 * Math.sin(z * 0.22) + 0.26 * Math.cos(z * 0.62)) + lens(z) * w * 0.43;
    const right = (z: number) => left(z) + w * (small ? Math.max(0.002, 1 - (z / small) ** 2) : straight ? 1 : 1 + 0.061 * Math.sin(z * 0.19));

    const scene = new THREE.Group();
    scene.name = 'gpt-water-scene';
    const updates: Array<(t: number) => void> = [];
    const disposers: Array<() => void> = [];
    const kit = ctx.materials;
    const tex = (id: string) => kit.surface(id, { tint: '#ffffff', seed: ctx.seed, projection: 'top' });
    const layer = {
      plain: kit.plain('#ffffff', { roughness: 0.88 }),
      asphalt: tex('materials/road/asphalt'),
      gravel: tex('materials/road/gravel'),
      grass: tex('materials/ground/grass'),
      stone: tex('materials/stone/masonry'),
    };
    const ground = (hex: string, id: 'gravel' | 'grass') =>
      kit.surface(id === 'grass' ? 'materials/ground/grass' : 'materials/road/gravel', { tint: hex, seed: ctx.seed, projection: 'top' });

    const instances = new Instances();
    const site: Site = { ctx, instances, lod: ctx.lod, bounds: { minX: 0, maxX: 0, minZ: -84, maxZ: 84 }, height: () => 0 };
    const add = instances.add.bind(instances);
    const box = (x: number, by: number, z: number, sx: number, sy: number, sz: number, hex: string, m: THREE.Material = layer.plain, yaw = 0, tilt = 0) =>
      add('box', m, x, by, z, [sx, sy, sz], new THREE.Color(hex), yaw, tilt);
    const stone = new THREE.Color(STONE);
    const rock = (x: number, ry: number, z: number, s: number) =>
      add('rock', layer.plain, x, ry, z, [s, s * (0.47 + rand()), s * 0.81], stone.clone().multiplyScalar(0.65 + rand() * 0.57), rand() * 5, rand());

    // Road, verges, dashes and delineators.
    box(-4, -0.103, 0, 6, 0.21, 179, '#686b70', layer.asphalt);
    for (const x of [-0.61, -7.39]) box(x, -0.095, 0, 1.024, 0.18, 179, '#aba18d', layer.gravel);
    if (ctx.lod < 2) {
      for (let z = -86; z < 89; z += 9) {
        box(-4, 0.01, z, 0.092, 0.009, 3, WHITE);
        box(-7.6, 0.39, z, 0.13, 0.91, 0.14, WHITE);
        box(-7.6, 0.683, z, 0.144, 0.171, 0.15, '#354043');
      }
    }
    // Land behind the road.
    // 4 cm shorter than the road (GPT: both 179 m), so their end faces do not lie flush.
    box(-46, -0.66, 0, 92, 1.26, 178.96, '#88a058', layer.grass);
    if (!small) {
      for (const k of [-1, 1]) {
        box(91, -2.98, k * 86.4, 184, 6, 5.1, '#72884d', layer.grass);
        for (let j = 0; j < 123 * keep; j++) rock(rand() * 163, y + 0.12, k * (83.6 + rand() * 1.5), 0.31 + rand() * 1.2);
      }
    } else {
      // 2 cm off the land box's face at x = 0.
      for (const k of [-1, 1]) box(70.01, -0.56, k * (limit + 35), 139.98, 1.174, 70, '#819546', layer.grass);
    }

    // Banks and plots (GPT's strips).
    const segs = ctx.lod === 0 ? 128 : 48;
    const banks = new THREE.Group();
    banks.name = 'banks';
    const edgeMat = ground(EDGE[edge] ?? EDGE.gravel!, edge === 'grass' ? 'grass' : 'gravel');
    banks.add(new THREE.Mesh(strip(() => [-0.11, -0.021], (z) => [left(z) + 0.37, y - 0.098], limit, segs), edgeMat));
    const farGravel = farBank === 'gravel';
    banks.add(new THREE.Mesh(strip((z) => [right(z) - 0.35, y - 0.12], (z) => [right(z) + 3, 0.22], limit, segs), ground(farGravel ? '#b6ad9c' : '#839653', farGravel ? 'gravel' : 'grass')));
    banks.add(new THREE.Mesh(strip((z) => [right(z) + 2.98, 0.219], (z) => [Math.max(168, right(z) + 4), 0.21], limit, segs), ground('#859b53', 'grass')));
    // Under the water: a dark bed so nothing shows through gaps.
    banks.add(new THREE.Mesh(strip((z) => [left(z) - 0.2, y - 0.6], (z) => [right(z) + 0.2, y - 0.6], limit, 24), ground('#4d5a48', 'gravel')));
    for (const m of banks.children as THREE.Mesh[]) m.receiveShadow = true;
    scene.add(banks);

    // The water, built by its own generator on GPT's outline.
    const form = String(ctx.catalogue.entries.get(water)?.form ?? 'still');
    const inputs: Record<string, unknown> = { widthM: w, ...(look ? { look } : {}) };
    let built: Built;
    if (form === 'flowing') {
      const line: Vec2[] = [];
      for (let j = 0; j <= 48; j++) {
        const z = limit * (1 - (2 * j) / 48);
        line.push([(left(z) - 0.14 + right(z) + 0.12) / 2, z]);
      }
      built = ctx.build(water, { seed: ctx.seed, lod: ctx.lod, anchor: { type: 'line', points: line }, inputs: { ...inputs, widthM: w + 0.26 } });
    } else {
      const ring: Vec2[] = [];
      const n = small ? 40 : 48;
      for (let j = 0; j <= n; j++) { const z = limit * ((2 * j) / n - 1); ring.push([right(z) + 0.12, z]); }
      for (let j = n; j >= 0; j--) { const z = limit * ((2 * j) / n - 1); ring.push([left(z) - 0.14, z]); }
      built = ctx.build(water, { seed: ctx.seed, lod: ctx.lod, anchor: { type: 'area', ring }, inputs });
    }
    built.object.position.y = y;
    if (built.update) updates.push(built.update);
    if (built.dispose) disposers.push(built.dispose);
    scene.add(built.object);

    // Quay and canal walls.
    const canalWall = get('canalWall', false);
    if (hard || canalWall) {
      box(0.36, -0.421, 0, 1.16, 0.91, 168, STONE, layer.stone);
      box(0.378, 0.059, 0, 1.25, 0.126, 168.04, '#c1b7a3', layer.gravel);
      if (canalWall) box(start + w, -0.21, 0, 0.48, 1.054, 168, STONE, layer.stone);
    }

    // Trees: spruces behind the road, mixed trees beyond the far bank, a row past the far end.
    const farTrees = get('farTrees', 1);
    // Each trunk stands a few cm lower or higher (GPT: all on one plane), so the flat ends of
    // trunks that touch never lie flush.
    const sink = () => -rand() * 0.06;
    // Trees closer than 1.5 m to one already standing are left out: their trunks and crown faces
    // would share planes (GPT let them interpenetrate).
    const stood: Vec2[] = [];
    const tree = (x: number, z: number, h: number, pine: boolean, ground: number) => {
      if (stood.some(([sx, sz]) => (sx - x) ** 2 + (sz - z) ** 2 < 2.25)) return;
      stood.push([x, z]);
      gptTree(site, r, x, z, h, pine, '#537e36', '#244f3e', ground);
    };
    for (let j = 0; j < 160; j++) {
      const z = rand() * 154 - 77, x = right(z) + 4 + rand() * 18;
      if (j % 3 === 0 && rand() < keep) tree(-13 - rand() * 25, z, rand() * 11 + 7, true, -0.03 + sink());
      if (rand() < farTrees * keep) tree(x, z, 5 + rand() * 14, rand() > 0.27, 0.21 + sink());
    }
    for (let j = 0; j < 60 * keep; j++) tree(rand() * 111 - 10, -86 - rand() * 4, 6 + rand() * 12, true, -1 + sink());
    // The rock wall behind mountain shores (mountain lake, rocky shore, torrent, reservoir).
    if (get('rockWall', false)) {
      for (let j = 0; j < 420 * keep; j++) { const z = rand() * 133 - 66; rock(right(z) + 2 + rand() * 7, 0, z, 1 + rand() * 5); }
    }
    // Stones along the waterline; boulders in a torrent or stream.
    const shoreRocks = get('shoreRocks', hard ? 0 : 0.136);
    const streamRocks = get('streamRocks', 0);
    if (shoreRocks > 0 && ctx.lod < 3) {
      for (let j = 0; j < 840 * keep; j++) {
        const z = (rand() - 0.5) * limit * 2, x = left(z), s = rand() ** 2 * shoreRocks;
        rock(x + (rand() - 0.5) * 1.7, y, z, s);
        if (streamRocks > 0) rock(x + rand() * w, y - 0.13, z, rand() * streamRocks);
      }
    }
    // Gravel bars in wide rivers.
    const bars = get('bars', 0);
    for (let j = 0; j < bars; j++) {
      const x = start + 5 + (j % 3) * 13 + rand() * 3, z = -59 + j * 13;
      add('blob', layer.gravel, x, y - 0.38, z, [2.5 + rand() * 3.7, 0.79 + rand() * 0.45, 11 + rand() * 10], new THREE.Color('#bdaf99'), rand() * 0.3 - 0.15);
      if (ctx.lod < 2) for (let n = 0; n < 78; n++) rock(x + rand() * 8 - 4, y + 0.29, z + rand() * 17 - 8, rand() * 0.37);
    }
    // Reeds with cattails along the near edge; floating leaves on a pond.
    if (get('reeds', false) && ctx.lod < 3) {
      const band = get('reedBandM', 1.85), leaves = get('leaves', false);
      for (let j = 0; j < 1450 * keep; j++) {
        const z = (rand() - 0.5) * limit * 2, x = left(z) + rand() * band, h = 0.51 + rand() * 1.34;
        if (Math.sin(z * 0.45) > 0.54) continue;
        add('cone', layer.plain, x, y + h * 0.44, z, [0.052, h, 0.039], new THREE.Color(j % 2 ? '#8c9939' : '#5c783a'), rand() * 6, rand() * 0.62 - 0.31);
        if (j % 5 === 0) add('cylinder', layer.plain, x, y + h * 0.85, z, [0.028, 0.26, 0.03], new THREE.Color('#814a2c'));
        if (leaves && j % 4 === 0) add('cylinder', layer.plain, x + rand() * 8, y + 0.017, z * 0.55, [0.136, 0.034, 0.144], new THREE.Color('#638940'));
      }
    }
    const setting = instances.build('gpt-setting');
    scene.add(setting);

    // Place GPT's frame on the line: +x to the right of the line, −z along it.
    const a = points[0]!, b = points[points.length - 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const dir: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const toWater: Vec2 = [-dir[1], dir[0]];
    const group = new THREE.Group();
    group.name = 'water-study';
    scene.rotation.y = Math.atan2(-toWater[1], toWater[0]);
    // GPT's point (lineAtM, originZ) lands on the line's midpoint.
    scene.position.set((a[0] + b[0]) / 2 - toWater[0] * lineAt + dir[0] * originZ, -lineY, (a[1] + b[1]) / 2 - toWater[1] * lineAt + dir[1] * originZ);
    group.add(scene);
    scene.updateMatrix();
    const local = (p: number[]) => new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(scene.matrix).toArray();

    // GPT's cameras with GPT's 57° lens (the viewer honours `fov`). Rider: on the road edge,
    // 2.5 m up, turned towards the water. Raised: 18 m up behind the road.
    // GPT's canvas was wider than the viewer's: the raised eye moves back 25 % along its line of
    // sight (matched on the screenshots). The rider cannot step back into the trees, so the same
    // widening comes from a 72° lens instead.
    const view = (eye: number[], yaw: number, pitch: number, back = 0, fov = 57) => {
      const d = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
      const t = pitch < -0.2 ? Math.min(80, (eye[1]! - y) / -d[1]!) : 30;
      const target = [eye[0]! + d[0]! * t, eye[1]! + d[1]! * t, eye[2]! + d[2]! * t];
      const e = eye.map((c, i) => c - d[i]! * t * back);
      return { eye: local(e), target: local(target), fov };
    };
    group.userData.rider = view([-3, 2.5, 11], get('riderYaw', 0.787), get('riderPitch', -0.104), 0, 72);
    group.userData.orbit = view([-10, 18, 15], get('raisedYaw', 1.012), -0.536, 0.25);

    group.traverse((o) => {
      const mesh = o as THREE.Mesh & { boundingBox?: THREE.Box3 | null };
      if (!mesh.isMesh) return;
      if ((mesh as unknown as THREE.InstancedMesh).isInstancedMesh) (mesh as unknown as THREE.InstancedMesh).computeBoundingSphere();
      mesh.boundingBox = new THREE.Box3();
    });
    return {
      object: group,
      size: { width: 168, depth: 60, height: 2 },
      ownGround: true,
      update: updates.length ? (t) => { for (const u of updates) u(t); } : undefined,
      dispose: () => { for (const d of disposers) d(); },
    };
  },
};

/**
 * Shows a structure or vessel where GPT's scene had it: the GPT scene is built around the
 * object so that GPT's point `at` [x, z] lies on the object's origin, GPT's axes turned by
 * `turnDeg` (0: GPT +x along the object's +x). The object's y = 0 is GPT's water level. Showroom
 * only; the object's camera hints become GPT's Rider and Raised views. `liftM` raises the object
 * above GPT's water (a weir's crest stood above both reaches in GPT).
 */
export function inGptScene(ctx: BuildContext, built: Built, at: [number, number], turnDeg: number, inputs: Record<string, unknown>, liftM = 0): Built {
  if (!ctx.showroom || ctx.anchor) return built;
  built.object.position.y += liftM;
  const t = (turnDeg * Math.PI) / 180;
  const dir: Vec2 = [-Math.sin(t), -Math.cos(t)];
  const scene = ctx.build('assets/water/showroom-shore', {
    seed: ctx.seed,
    lod: ctx.lod,
    anchor: { type: 'line', points: [[-dir[0], -dir[1]], [dir[0], dir[1]]] },
    inputs: { ...inputs, lineAtM: at[0], originZ: at[1] },
  });
  const group = new THREE.Group();
  group.name = built.object.name;
  group.add(built.object, scene.object);
  group.userData.rider = scene.object.userData.rider;
  group.userData.orbit = scene.object.userData.orbit;
  const update = (s: number) => { built.update?.(s); scene.update?.(s); };
  group.userData.update = update;
  return {
    object: group,
    size: built.size,
    ownGround: true,
    update,
    dispose: () => { built.dispose?.(); scene.dispose?.(); },
  };
}
