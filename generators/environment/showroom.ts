/**
 * Showroom-only objects of GPT chapter 01's ground studies (`build()` in `main.js`): the trees
 * that stand on forest floors, orchards, parks and squares, benches and lamps. They come from the YAML `preview:` block, which the game ignores
 * (there the vegetation and roadside domains place the real objects on mapped data); they are
 * here so a ground class is judged in the setting GPT showed it in.
 *
 * GPT's simple shapes are ported as they were: a spruce is a trunk, eight stacked cones and
 * four leaning needle clumps on the lower six tiers; a broadleaf tree is a trunk and seven
 * round crown blobs. All instanced (one draw call per shape).
 *
 *   preview:
 *     trees:                       # any number of groups
 *       - count: 290               # random positions …
 *         grid: [8, 9]             # … or a grid with this spacing in metres
 *         area: { x: [-0.5, 0.5], z: [-0.5, 0.5] }   # part of the patch, as in detail layers
 *         heightM: [7, 19]
 *         pine: 0.84               # share of spruces (else broadleaf)
 *         chance: 0.46             # grid: share of the grid points planted
 *         clearing: { z: 0, halfWidthM: 11, amplitudeM: 3, wavelengthM: 30 }  # strip kept free
 *     benches: { x: -0.45, spacingM: 11, lamps: true }
 */
import * as THREE from 'three';
import type { BuildContext, Lod } from '../../core/generator.ts';
import { mix, rng, seedFor, type Rng } from '../../core/random.ts';
import type { Instances } from './instances.ts';

type Pair = [number, number];

export interface TreeGroup {
  count?: number;
  grid?: Pair;
  area?: { x?: Pair; z?: Pair };
  heightM?: Pair;
  pine?: number;
  chance?: number;
  leaf?: string;
  conifer?: string;
  clearing?: { z?: number; halfWidthM: number; amplitudeM?: number; wavelengthM?: number };
}

export interface Preview {
  slope?: number;
  sizeM?: number | Pair;
  trees?: TreeGroup[];
  benches?: { x?: number; spacingM?: number; lamps?: boolean };
  /** GPT's showroom around the patch (test road, barns, trees, forest belt); default on. */
  dressing?: boolean;
}

export interface Site {
  ctx: BuildContext;
  instances: Instances;
  lod: Lod;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  height(x: number, z: number): number;
}

const WOOD = '#755238';
const DARK = '#41494c';
const WHITE = '#f6f2dc';

function areaOf(site: Site, area: TreeGroup['area']) {
  const b = site.bounds;
  const w = b.maxX - b.minX, d = b.maxZ - b.minZ;
  const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  const ax = area?.x ?? [-0.5, 0.5], az = area?.z ?? [-0.5, 0.5];
  return { minX: cx + ax[0] * w, maxX: cx + ax[1] * w, minZ: cz + az[0] * d, maxZ: cz + az[1] * d };
}

/** GPT's `tree(x, z, h, pine, y)`. Fewer clumps and blobs at LOD 1–2. */
export function gptTree(site: Site, r: Rng, x: number, z: number, h: number, pine: boolean, leaf = '#537e36', conifer = '#244f3e', ground?: number): void {
  const paint = site.ctx.materials.plain('#ffffff', { roughness: 0.88 });
  const y = ground ?? site.height(x, z);
  const add = site.instances.add.bind(site.instances);
  // Trunks, legs and posts reach 10 cm into the ground, so their base never shares its plane.
  add('cylinder', paint, x, y + h * 0.38 - 0.05, z, [h * 0.019, h * 0.76 + 0.1, h * 0.019], new THREE.Color(WOOD));
  if (pine) {
    const tint = new THREE.Color(conifer).multiplyScalar(0.68 + r.next() * 0.74);
    for (let j = 0; j < 8; j++) {
      const rad = h * (0.162 - j * 0.016) * (0.87 + r.next() * 0.32);
      add('cone', paint, x, y + h * (0.31 + j * 0.089), z, [rad, h * 0.254, rad], tint.clone().multiplyScalar(0.78 + j * 0.054), r.next() * 3);
      if (j < 6 && site.lod === 0) {
        for (let a = 0; a < 4; a++) {
          const t = a * 1.57 + j * 2.5;
          add('rock', paint, x + Math.cos(t) * rad * 0.57, y + h * (0.259 + j * 0.089), z + Math.sin(t) * rad * 0.57, [rad * 0.73, rad * 0.49, rad * 0.39], tint.clone().multiplyScalar(0.83 + r.next() * 0.41), -t, -0.36);
        }
      }
    }
  } else {
    const blobs = site.lod === 0 ? 7 : 4;
    for (let j = 0; j < blobs; j++) {
      add(site.lod === 0 ? 'blob' : 'rock', paint, x + h * 0.18 * Math.sin(j * 2.4), y + h * (0.63 + r.next() * 0.25), z + h * 0.18 * Math.cos(j * 2.4), [h * 0.234, h * 0.28, h * 0.223], new THREE.Color(leaf).multiplyScalar(0.73 + r.next() * 0.53));
    }
  }
}

function trees(site: Site, group: TreeGroup, seed: number): void {
  const b = areaOf(site, group.area);
  const [h0, h1] = group.heightM ?? [6, 19];
  const keep = [1, 0.6, 0.35, 0][site.lod]!;
  const place = (x: number, z: number, r: Rng) => {
    const c = group.clearing;
    if (c && Math.abs(z - (c.z ?? 0) - Math.sin((x / (c.wavelengthM ?? 30)) * Math.PI * 2) * (c.amplitudeM ?? 0)) < c.halfWidthM) return;
    gptTree(site, r, x, z, h0 + r.next() * (h1 - h0), r.next() < (group.pine ?? 0), group.leaf, group.conifer);
  };
  if (group.grid) {
    let i = 0;
    for (let x = b.minX + group.grid[0] / 2; x <= b.maxX; x += group.grid[0]) {
      for (let z = b.minZ + group.grid[1] / 2; z <= b.maxZ; z += group.grid[1]) {
        const r = rng(mix(seed, i++));
        if (r.next() >= keep) continue;
        if (group.chance !== undefined && r.next() >= group.chance) continue;
        place(x, z, r);
      }
    }
    return;
  }
  for (let i = 0; i < (group.count ?? 0); i++) {
    const r = rng(mix(seed, i));
    if (r.next() >= keep) continue;
    place(r.range(b.minX, b.maxX), r.range(b.minZ, b.maxZ), r);
  }
}

/** GPT's benches (seat, back, two legs) with a lamp post beside each, along one edge. */
function benches(site: Site, spec: NonNullable<Preview['benches']>): void {
  if (site.lod > 1) return;
  const paint = site.ctx.materials.plain('#ffffff', { roughness: 0.88 });
  const b = site.bounds;
  const x = (b.minX + b.maxX) / 2 + (spec.x ?? -0.45) * (b.maxX - b.minX);
  const wood = new THREE.Color(WOOD), dark = new THREE.Color(DARK), white = new THREE.Color(WHITE);
  for (let z = b.minZ + 4; z < b.maxZ - 2; z += spec.spacingM ?? 11) {
    const y = site.height(x, z);
    site.instances.add('box', paint, x, y + 0.44, z, [0.64, 0.125, 2], wood);
    site.instances.add('box', paint, x + 0.29, y + 0.724, z, [0.092, 0.51, 2], wood);
    for (const k of [-0.76, 0.76]) site.instances.add('box', paint, x, y + 0.17, z + k, [0.42, 0.54, 0.13], dark);
    if (spec.lamps ?? true) {
      site.instances.add('cylinder', paint, x + 3, site.height(x + 3, z) + 1.95, z, [0.06, 4.1, 0.06], dark);
      site.instances.add('box', paint, x + 3, site.height(x + 3, z) + 4, z, [0.49, 0.12, 0.49], white);
    }
  }
}

/**
 * GPT's showroom setting (`build()` lines before the per-study code), around the patch:
 * a 6 m test road along the near (−x) edge with gravel verges, centre dashes every 9 m and
 * white delineator posts; 90 trees beyond the road; a tree line and three barns about 40 m past the far
 * (−z) end (GPT: 80 m ahead of the rider); a forest belt of 470 cones beyond the +x edge. GPT's numbers, measured from the
 * patch's near edge instead of its x = 0. Returns GPT's Raised view (`orbit`) and the rider's eye on the road (GPT's Rider view:
 * in the right lane, looking along the road, turned about 20° towards the plot (GPT 27° at a wider field of view)).
 */
type View = { eye: [number, number, number]; target: [number, number, number] };

export function dressing(site: Site, floor: number, seed: number): View & { orbit: View } {
  const { minX, maxX, minZ, maxZ } = site.bounds;
  const kit = site.ctx.materials;
  const add = site.instances.add.bind(site.instances);
  const paint = kit.plain('#ffffff', { roughness: 0.88 });
  const asphalt = kit.surface('materials/road/asphalt', { tint: '#ffffff', projection: 'top' });
  const gravel = kit.surface('materials/road/gravel', { tint: '#ffffff', projection: 'top' });
  const r = rng(seed);
  const keep = [1, 0.6, 0.35, 0][site.lod]!;
  const road = minX - 4, z0 = minZ - 100, z1 = maxZ + 40, length = z1 - z0, zc = (z0 + z1) / 2;
  const deck = 0.01 - floor;
  // GPT's Raised view: from 10 m behind the road edge, 18 m up, turned 53° towards the plot and
  // looking 25° down. The pivot is where that ray meets the ground; the eye is moved back along
  // the ray (×1.8) because GPT's wide canvas and 57° lens show about twice our horizontal angle.
  const a = 0.92, b = -0.435, t = 18 / -Math.sin(b);
  const dir = [Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b)];
  const pivot: [number, number, number] = [minX - 10 + dir[0]! * t, 0, maxZ - 2 + dir[2]! * t];
  const back = t * 1.8;
  const orbit: View = { eye: [pivot[0] - dir[0]! * back, -dir[1]! * back, pivot[2] - dir[2]! * back], target: pivot };
  // Keep the raised view's line of sight clear of the trees beyond the road.
  const inSight = (x: number, z: number): boolean => {
    const ex = orbit.eye[0], ez = orbit.eye[2], dx = pivot[0] - ex, dz = pivot[2] - ez;
    const k = Math.max(0, Math.min(1, ((x - ex) * dx + (z - ez) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - ex - k * dx, z - ez - k * dz) < 9 + 12 * (1 - k);
  };
  // Road and verges, from the floor up to the road surface.
  add('box', asphalt, road, floor + deck / 2, zc, [6, deck, length], new THREE.Color('#686b70'));
  for (const x of [minX - 0.61, minX - 7.39]) add('box', gravel, x, floor + (deck - 0.01) / 2, zc, [0.78, deck - 0.01, length], new THREE.Color('#aba18d'));
  if (site.lod < 2) {
    const white = new THREE.Color(WHITE), cap = new THREE.Color('#354043');
    for (let z = z0 + 4; z < z1; z += 9) {
      add('box', paint, road, 0.015, z, [0.092, 0.009, 3], white);
      add('box', paint, minX - 7.6, 0.39, z, [0.13, 0.91, 0.14], white);
      add('box', paint, minX - 7.6, 0.683, z, [0.144, 0.171, 0.15], cap);
    }
  }
  // Barns past the far end of the plot.
  if (site.lod < 3) {
    const wood = new THREE.Color(WOOD), roof = new THREE.Color('#584646'), glass = new THREE.Color('#293935');
    for (let j = 0; j < 3; j++) {
      const x = minX + 15 + j * 18, z = minZ - 40 + r.next() * 8, y = floor;
      add('box', paint, x, y + 2.8, z, [10, 5.8, 8], j ? wood : new THREE.Color('#e7dcbb'));
      for (const k of [-1, 1]) add('box', paint, x + k * 2.74, y + 6.62, z, [6.44, 0.28, 9.6], roof, 0, -k * 0.38);
      add('box', paint, x, y + 5.48, z, [7.7, 2, 8], wood);
      add('box', paint, x, y + 6.73, z, [4, 1.42, 8], wood);
      add('box', paint, x, y + 1.33, z + 4.06, [1.52, 2.68, 0.08], wood);
      for (let k = -1; k < 2; k++) add('box', paint, x + 3 * k, y + 3.3, z + 4.03, [1.3, 1.61, 0.097], glass);
    }
  }
  // Trees beyond the road and a tree line past the far end (GPT: 175, 16 % broadleaf).
  for (let j = 0; j < 175; j++) {
    const t = rng(mix(seed, 1000 + j));
    const x = j < 90 ? minX - 12 - t.next() * 49 : minX + t.next() * 119 - 33;
    const z = j < 90 ? minZ - 60 + t.next() * (maxZ - minZ + 90) : minZ - 34 - t.next() * 20;
    const h = 6 + t.next() * 13, pine = t.next() > 0.16;
    if (t.next() >= keep) continue;
    if (Math.abs(x - road) <= 5 || (x > minX + 10 && x < minX + 35) || inSight(x, z)) continue;
    gptTree(site, t, x, z, h, pine, '#537e36', '#244f3e', floor);
  }
  // The forest belt beyond the +x side: simple cones, with clearings.
  if (site.lod < 3) {
    for (let n = 0; n < 470; n++) {
      const t = rng(mix(seed, 5000 + n));
      const x = maxX + 12 + t.next() * 144, z = minZ - 100 + t.next() * (maxZ - minZ + 130), h = 6 + t.next() * 12;
      if (t.next() >= keep || Math.sin(x * 0.11) + Math.cos(z * 0.088) > 0.89) continue;
      add('cone', paint, x, floor + h * 0.43 - 0.6, z, [h * 0.21, h * 1.13, h * 0.21], new THREE.Color('#34553e').multiplyScalar(0.68 + t.next() * 0.63));
    }
  }
  const eye: [number, number, number] = [road + 1, 1.6, maxZ - 6];
  const yaw = 0.36, pitch = 0.06;
  return { eye, target: [eye[0] + Math.sin(yaw) * 20, eye[1] + Math.sin(pitch) * 20, eye[2] - Math.cos(yaw) * 20], orbit };
}

export function buildPreview(preview: Preview | undefined, site: Site, seed: number): void {
  if (!preview || site.lod === 3) return;
  (preview.trees ?? []).forEach((g, i) => trees(site, g, seedFor(seed, `trees${i}`)));
  if (preview.benches) benches(site, preview.benches);
}
