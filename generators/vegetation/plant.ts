/**
 * Trees and shrubs (kinds `tree` and `shrub`).
 *
 * Ported from GPT chapter 04 `src/plants.js` and the Bergün v3.5 `foliage.ts` (measured crown
 * colour). Types with a `cards:` block are built at levels 0 and 1 by cards.ts, a faithful port
 * of GPT's alpha-masked leaf and needle cards (2–3 draw calls, GPT's triangle counts). This file
 * builds the far levels (2: solid crowns ≤ 50 triangles, 3: a crossed silhouette ≤ 12) and every
 * level of types without `cards:` (bark, shaded foliage, sunlit foliage, at most four draw calls).
 *
 * Size: `heightM` × a seeded 0.9–1.1; a measured `heightM` input (vegetation height model)
 * replaces it for trees, within 0.25–2.5 × the type's height. `spread` is the crown diameter
 * relative to the height, `base` the crown start relative to the height (as in GPT's catalogue).
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Built, Generator, Lod } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { rng, seedFor, type Rng } from '../../core/random.ts';
import { clamp, crownColour, levelOf, num, plantLook, type Look } from './common.ts';
import { cardPlant, cardsOf, farPlant, seasonal, seasonOf, type CardPlantInput } from './cards.ts';
import { blob, crossed, GOLDEN, limb, placed, Soup, tier, TAU, UP } from './shapes.ts';

const V = THREE.Vector3;

export type CrownShape =
  | 'conical'
  | 'rounded'
  | 'oval'
  | 'spreading'
  | 'columnar'
  | 'weeping'
  | 'clustered'
  | 'bush'
  | 'mound'
  | 'palm'
  | 'bare'
  | 'snag';

export interface Crown {
  shape: CrownShape;
  /** Conical: number of whorls at the nearest level. */
  tiers: number;
  /** Conical: branch tips hang (positive) or turn up (negative), relative to the whorl radius. */
  droop: number;
  /** Conical: how the whorl radius shrinks towards the top, (1 − f)^profile. */
  profile: number;
  /** Conical: 0 dense … 1 open (larch): thinner whorls with gaps. */
  open: number;
  /** Leaf masses (or palm fronds) at the nearest level. */
  puffs: number;
  /** Radius of a leaf mass, relative to the crown diameter. */
  puffSize: number;
  /** Vertical squash of a leaf mass (1 round, < 1 flat layers, > 1 tall). */
  flatten: number;
  lumpiness: number;
  /** Height of the visible trunk, relative to the plant height. */
  trunkShare: number;
  /** Trunk radius at the foot, relative to the plant height. */
  trunkRadius: number;
  /** Several stems from the ground instead of one trunk (shrubs). */
  stems: number;
  /** Hanging curtains of foliage (willow, birch), 0–1. */
  weep: number;
  /** Lean of the trunk, relative to the height. */
  lean: number;
  /** Main branches (bare trees, snags). */
  branches: number;
}

const DEFAULT_CROWN: Crown = {
  shape: 'rounded',
  tiers: 14,
  droop: 0.25,
  profile: 0.77,
  open: 0,
  puffs: 18,
  puffSize: 0.24,
  flatten: 0.85,
  lumpiness: 0.22,
  trunkShare: 0.74,
  trunkRadius: 0.021,
  stems: 1,
  weep: 0,
  lean: 0.02,
  branches: 6,
};

/** Defaults per shape, under what the type file says. */
const SHAPE_DEFAULTS: Partial<Record<CrownShape, Partial<Crown>>> = {
  conical: { trunkRadius: 0.014, trunkShare: 0.94 },
  oval: { flatten: 1 },
  spreading: { puffs: 20, puffSize: 0.22, flatten: 0.7, trunkShare: 0.55, trunkRadius: 0.028 },
  columnar: { puffs: 16, puffSize: 0.38, flatten: 1.5, trunkShare: 0.9 },
  weeping: { weep: 0.6 },
  clustered: { puffs: 16, puffSize: 0.22, flatten: 0.5, trunkShare: 0.92, trunkRadius: 0.018 },
  bush: { puffs: 14, puffSize: 0.3, stems: 5, trunkShare: 0.3, trunkRadius: 0.02 },
  mound: { puffs: 14, puffSize: 0.24, flatten: 0.6, stems: 4, trunkShare: 0.2, trunkRadius: 0.025 },
  palm: { puffs: 14, trunkShare: 0.92, trunkRadius: 0.024 },
  bare: { trunkShare: 0.95, trunkRadius: 0.02 },
  snag: { trunkShare: 1, trunkRadius: 0.035 },
};

/** Trunk segments per level of detail. */
const TRUNK_SEGMENTS = [8, 6, 3, 3];

interface Plant {
  H: number;
  W: number;
  base: number;
  crown: Crown;
  lod: Lod;
  r: Rng;
  seed: number;
  look: Look;
  batch: MeshBatch;
  /** Top of the trunk axis (the trunk leans slightly). */
  top: THREE.Vector3;
}

interface Puff {
  centre: THREE.Vector3;
  rx: number;
  ry: number;
}

function crownOf(entry: Entry): Crown {
  const own = (entry.crown as Partial<Crown>) ?? {};
  const shape = own.shape ?? DEFAULT_CROWN.shape;
  return { ...DEFAULT_CROWN, ...SHAPE_DEFAULTS[shape], ...own, shape };
}

function sizeOf(entry: Entry, ctx: BuildContext, r: Rng): { H: number; W: number; base: number } {
  const nominal = Math.max(0.1, num(entry.heightM, 10));
  const measured = num(ctx.inputs.heightM, 0);
  const H = entry.kind === 'tree' && measured > 0 ? clamp(measured, nominal * 0.25, nominal * 2.5) : nominal * r.range(0.9, 1.1);
  const W = H * Math.max(0.05, num(entry.spread, 0.6)) * r.range(0.87, 1.1);
  return { H, W, base: H * clamp(num(entry.base, 0.2), 0, 0.9) };
}

// ---------------------------------------------------------------------------------------------
// Trunks and stems

function trunk(p: Plant, share = p.crown.trunkShare): void {
  const foot = new V(0, -0.05, 0);
  const radius = Math.max(0.02, p.H * p.crown.trunkRadius);
  p.batch.add(limb(foot, p.top.clone().multiplyScalar(share), radius, radius * 0.35, TRUNK_SEGMENTS[p.lod]!), p.look.bark);
}

/** Shrub stems fanning out from the ground into the crown. */
function stems(p: Plant): void {
  const count = [p.crown.stems, Math.ceil(p.crown.stems / 2), 0, 0][p.lod]!;
  const radius = Math.max(0.012, p.H * p.crown.trunkRadius);
  for (let i = 0; i < count; i++) {
    const a = i * GOLDEN + p.r.range(-0.3, 0.3);
    const foot = new V(Math.cos(a) * p.W * 0.05, -0.03, Math.sin(a) * p.W * 0.05);
    const tip = new V(Math.cos(a) * p.W * 0.28, p.H * p.r.range(0.45, 0.7), Math.sin(a) * p.W * 0.28);
    p.batch.add(limb(foot, tip, radius, radius * 0.4, p.lod === 0 ? 5 : 3), p.look.bark);
  }
}

// ---------------------------------------------------------------------------------------------
// Crowns

/** Conifers: a trunk and whorls of ragged tiers, smaller towards the top (spruce, fir, larch). */
function conifer(p: Plant): void {
  const { H, W, base, crown, lod, r } = p;
  trunk(p);
  const levels = [crown.tiers, Math.max(4, Math.ceil(crown.tiers / 2)), 3][lod]!;
  const radial = [14, 8, 6][lod]!;
  const rings = [3, 2, 1][lod]!;
  const span = H - base;
  const overlap = 2.1 - 0.9 * crown.open;
  for (let j = 0; j < levels; j++) {
    const f = (j + 0.28) / levels;
    const y = base + f * span;
    const radius = Math.max(W * 0.06, (W / 2) * Math.pow(1 - f, crown.profile) * r.range(0.84, 1.1) * (1 - 0.25 * crown.open));
    const bottom = y - 0.35 * (span / levels) * overlap;
    const height = Math.min((span / levels) * overlap, H - bottom);
    const g = tier({ radial, rings, radius, height, droop: crown.droop, notch: lod === 0 ? 0.38 : 0.25, seed: seedFor(p.seed, `tier${j}`) });
    const axis = p.top.clone().multiplyScalar(bottom / H);
    p.batch.add(g, f < 0.45 ? p.look.dark : p.look.light, placed(axis.x, bottom, axis.z, 1, 1, 1, r.next() * TAU));
  }
}

/** Broadleaf crowns, pines and shrubs: leaf masses spread over an envelope by the golden angle. */
function leafMasses(p: Plant): Puff[] {
  const { H, W, base, crown, lod, r } = p;
  const span = Math.max(0.1, H - base);
  const cy = base + span / 2;
  const puffs: Puff[] = [];
  if (crown.stems > 1) {
    stems(p);
    if (lod <= 1) trunk(p, crown.trunkShare);
  } else trunk(p);

  const add = (centre: THREE.Vector3, rx: number, ry: number, detail: number, material: THREE.Material, salt: string) => {
    const g = blob({ detail, seed: seedFor(p.seed, salt), lumpiness: crown.lumpiness });
    p.batch.add(g, material, placed(centre.x, centre.y, centre.z, rx, ry, rx * r.range(0.9, 1.1), r.next() * TAU));
    puffs.push({ centre, rx, ry });
  };

  if (lod === 2) {
    // Two masses: the whole crown in under 50 triangles.
    const lean = p.top.clone().multiplyScalar(0.5 / H);
    add(new V(lean.x * cy, Math.max(base + span * 0.38, H * 0.25), lean.z * cy), W * 0.48, span * 0.36, 0, p.look.dark, 'far0');
    add(new V(lean.x * cy, base + span * 0.68, lean.z * cy), W * 0.36, span * 0.3, 0, p.look.light, 'far1');
    return puffs;
  }

  const n = lod === 0 ? crown.puffs : Math.max(5, Math.round(crown.puffs * 0.42));
  const detail = lod === 0 ? 1 : 0;
  const size = crown.puffSize * W * (lod === 0 ? 1 : 1.3);
  const clustered = crown.shape === 'clustered';
  const trunkTop = H * crown.trunkShare;
  let curtains = 0;

  // A shaded core fills the gaps between the masses.
  add(new V(p.top.x * (cy / H), cy, p.top.z * (cy / H)), W * 0.34, span * 0.36, 0, p.look.dark, 'core');

  for (let j = 0; j < n; j++) {
    const f = (j + 0.5) / n;
    // Cosine of the polar angle: from the top of the envelope down.
    const h = clustered ? 0.9 - 1.2 * f : 0.92 - 1.6 * f;
    const ring = Math.sqrt(Math.max(0, 1 - h * h));
    const a = j * GOLDEN + r.range(-0.3, 0.3);
    const reach = W * 0.5 * (clustered ? 0.75 : 0.56) * ring * r.range(0.85, 1.1);
    const rx = size * r.range(0.8, 1.15);
    const ry = rx * crown.flatten;
    const y = clamp(cy + h * span * 0.36, Math.max(ry * 0.6, base * 0.6 + ry * 0.3), Math.max(ry * 0.6, H - ry));
    const lean = p.top.clone().multiplyScalar(y / H);
    const centre = new V(lean.x + Math.cos(a) * reach, y, lean.z + Math.sin(a) * reach);
    add(centre, rx, ry, detail, h > -0.25 ? p.look.light : p.look.dark, `puff${j}`);

    // Branches into the lower masses (mostly hidden, but they show in gaps and in winter).
    const branches = lod === 0 ? 8 : 4;
    if (j >= n - branches && crown.stems <= 1) {
      const from = p.top.clone().multiplyScalar(Math.min(trunkTop, y * 0.8) / H);
      const to = from.clone().lerp(centre, 0.85);
      p.batch.add(limb(from, to, Math.max(0.015, H * 0.008), Math.max(0.008, H * 0.003), lod === 0 ? 5 : 3), p.look.bark);
    }

    // Hanging curtains: willow, birch.
    if (crown.weep > 0 && h < 0.3 && ring > 0.6 && curtains < (lod === 0 ? 6 : 3)) {
      const hang = new V(centre.x * 1.05, centre.y - ry * 1.3 * crown.weep, centre.z * 1.05);
      if (hang.y - ry * 1.6 * crown.weep > 0.2) {
        add(hang, rx * 0.55, ry * 1.6 * crown.weep, 0, p.look.light, `hang${j}`);
        curtains++;
      }
    }
  }
  return puffs;
}

/** Fan palm (Trachycarpus, as in Ticino gardens): a slender trunk and pleated fan leaves. */
function palm(p: Plant): void {
  const { H, W, lod, r } = p;
  const radius = Math.max(0.06, H * p.crown.trunkRadius);
  const mid = new V(p.top.x * 0.35, H * 0.5, p.top.z * 0.35);
  const top = p.top.clone().multiplyScalar(p.crown.trunkShare);
  p.batch.add(limb(new V(0, -0.05, 0), mid, radius, radius * 0.9, TRUNK_SEGMENTS[lod]!), p.look.bark);
  p.batch.add(limb(mid, top, radius * 0.9, radius * 0.8, TRUNK_SEGMENTS[lod]!), p.look.bark);
  const leaves = [p.crown.puffs, 8, 4][lod]!;
  const wedges = [6, 4, 2][lod]!;
  const light = new Soup(), dark = new Soup();
  for (let j = 0; j < leaves; j++) {
    const a = j * GOLDEN + r.range(-0.2, 0.2);
    const e = 0.95 - 1.5 * ((j + 0.5) / leaves);
    const dir = new V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    const side = new V(-Math.sin(a), 0, Math.cos(a));
    const normal = dir.clone().cross(side).normalize();
    const stalk = top.clone().addScaledVector(dir, W * 0.16);
    const R = W * 0.3 * r.range(0.85, 1.1);
    const soup = e > 0 ? light : dark;
    if (lod === 0) soup.quad(top, top.clone().addScaledVector(side, 0.03), stalk.clone().addScaledVector(side, 0.02), stalk);
    let previous: THREE.Vector3 | null = null;
    for (let k = 0; k <= wedges; k++) {
      const t = -1.1 + (2.2 * k) / wedges;
      const pleat = (k % 2 === 0 ? 1 : -1) * R * 0.05;
      const point = stalk
        .clone()
        .addScaledVector(dir, Math.cos(t) * R)
        .addScaledVector(side, Math.sin(t) * R)
        .addScaledVector(UP, -R * 0.25 * Math.sin(t) ** 2)
        .addScaledVector(normal, pleat);
      if (previous) soup.tri(stalk, previous, point);
      previous = point;
    }
  }
  if (!light.empty) p.batch.add(light.geometry(), p.look.light);
  if (!dark.empty) p.batch.add(dark.geometry(), p.look.dark);
}

/** A dead tree: trunk and bare, forking branches. */
function bare(p: Plant): void {
  const { H, W, base, crown, lod, r } = p;
  trunk(p);
  const main = [crown.branches, 4, 3][lod]!;
  const segments = [5, 4, 3][lod]!;
  for (let i = 0; i < main; i++) {
    const f = (i + 0.5) / main;
    const a = i * GOLDEN + r.range(-0.3, 0.3);
    const y0 = base + (H - base) * (0.05 + 0.6 * f);
    const start = p.top.clone().multiplyScalar(Math.min(y0, H * crown.trunkShare) / H);
    const reach = W * 0.45 * (1 - 0.4 * f) * r.range(0.7, 1);
    const tip = new V(start.x + Math.cos(a) * reach, y0 + (H - base) * r.range(0.25, 0.45), start.z + Math.sin(a) * reach);
    p.batch.add(limb(start, tip, Math.max(0.02, H * 0.012 * (1 - 0.5 * f)), Math.max(0.008, H * 0.004), segments), p.look.bark);
    if (lod === 2) continue;
    for (let s = 0; s < 2; s++) {
      const fork = start.clone().lerp(tip, r.range(0.45, 0.7));
      const twigEnd = fork.clone().add(new V(r.range(-0.3, 0.3) * W, r.range(0.05, 0.22) * H, r.range(-0.3, 0.3) * W));
      p.batch.add(limb(fork, twigEnd, Math.max(0.01, H * 0.005), Math.max(0.005, H * 0.002), lod === 0 ? 4 : 3), p.look.bark);
      if (lod === 1) continue;
      for (let t = 0; t < 2; t++) {
        const from = fork.clone().lerp(twigEnd, r.range(0.5, 0.8));
        const to = from.clone().add(new V(r.range(-0.12, 0.12) * W, r.range(0.03, 0.12) * H, r.range(-0.12, 0.12) * W));
        p.batch.add(limb(from, to, Math.max(0.006, H * 0.002), 0.004, 3), p.look.bark);
      }
    }
  }
}

/** A snag: a broken, barkless trunk with a splintered top and a few stubs. */
function snag(p: Plant): void {
  const { H, crown, lod, r } = p;
  const radius = Math.max(0.12, H * crown.trunkRadius);
  const segments = [10, 6, 4][lod]!;
  const phase = r.next() * TAU;
  const splinter = (a: number) => (0.5 + 0.5 * Math.sin(a * 3 + phase)) * radius * 2.2;
  const g = new THREE.CylinderGeometry(radius * 0.75, radius, H, segments, 1, true);
  g.translate(0, H / 2 - 0.05, 0);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > H * 0.9) pos.setY(i, pos.getY(i) - splinter(Math.atan2(pos.getZ(i), pos.getX(i))));
  }
  g.computeVertexNormals();
  p.batch.add(g, p.look.bark);
  // The broken top shows pale wood.
  const cap = new Soup();
  const centre = new V(0, H - 0.05 - radius * 1.6, 0);
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * TAU, a1 = ((i + 1) / segments) * TAU;
    const rim = (a: number) => new V(Math.sin(a) * radius * 0.75, H - 0.05 - splinter(a), Math.cos(a) * radius * 0.75);
    cap.tri(centre, rim(a0), rim(a1));
  }
  p.batch.add(cap.geometry(), p.look.light);
  const stubs = [crown.branches, 3, 0][lod]!;
  for (let i = 0; i < stubs; i++) {
    const a = i * GOLDEN;
    const y = H * r.range(0.3, 0.85);
    const from = new V(0, y, 0);
    const to = new V(Math.cos(a) * r.range(0.4, 1), y + r.range(0.1, 0.4), Math.sin(a) * r.range(0.4, 1));
    p.batch.add(limb(from, to, radius * 0.25, radius * 0.1, lod === 0 ? 4 : 3), p.look.bark);
  }
}

/** Fruit, berries or blossom on the outside of the leaf masses (nearest level only). */
function accents(p: Plant, puffs: Puff[], spec: { count?: number; sizeM?: number } | undefined): void {
  if (!spec || !p.look.accent || puffs.length < 2 || p.lod > 0) return;
  const count = Math.round(num(spec.count, 24));
  const size = num(spec.sizeM, 0.06);
  const soup = new THREE.OctahedronGeometry(1, 0);
  soup.deleteAttribute('uv');
  for (let i = 0; i < count; i++) {
    const puff = puffs[1 + (i % (puffs.length - 1))]!;
    const dir = new V(p.r.range(-1, 1), p.r.range(-0.6, 0.8), p.r.range(-1, 1)).normalize();
    const at = puff.centre.clone().add(new V(dir.x * puff.rx, dir.y * puff.ry, dir.z * puff.rx).multiplyScalar(0.96));
    p.batch.add(soup, p.look.accent, placed(at.x, at.y, at.z, size, size, size, p.r.next() * TAU));
  }
  soup.dispose();
}

/** The farthest level: two crossed flat silhouettes, crown and trunk (≤ 12 triangles). */
function impostor(p: Plant): void {
  const { H, W, base, crown } = p;
  const tw = Math.max(0.04, H * crown.trunkRadius);
  const span = H - base;
  const cy = base + span / 2;
  if (crown.shape === 'snag') {
    p.batch.add(crossed([[-tw, 0], [tw, 0], [tw * 0.75, H], [-tw * 0.75, H]]), p.look.bark);
    return;
  }
  const trunkTop = crown.shape === 'bare' ? H * 0.9 : crown.shape === 'palm' ? H * 0.92 : base + span * 0.25;
  p.batch.add(crossed([[-tw, 0], [tw, 0], [tw * 0.6, trunkTop], [-tw * 0.6, trunkTop]]), p.look.bark);
  if (crown.shape === 'bare') {
    for (const s of [1, -1]) p.batch.add(crossed([[0, H * 0.45], [s * tw, H * 0.5], [s * W * 0.38, H * 0.9], [s * W * 0.3, H * 0.95]]), p.look.bark);
    return;
  }
  if (crown.shape === 'conical') {
    p.batch.add(crossed([[-W / 2, base], [W / 2, base], [0, H]]), p.look.light);
    return;
  }
  const outline: Array<[number, number]> = [];
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i / 6) * TAU;
    outline.push([Math.cos(a) * W * 0.5, clamp(cy + Math.sin(a) * span * 0.5, 0, H)]);
  }
  p.batch.add(crossed(outline), p.look.light);
}

// ---------------------------------------------------------------------------------------------

/**
 * Size, colours and randomness of a card plant (as buildPlant): for plant.ts and for hedges
 * that grow shrubs. Undefined when the type has no `cards:` block.
 */
export function cardInput(entry: Entry, ctx: BuildContext, lod: Lod): CardPlantInput | undefined {
  if (!cardsOf(entry)) return undefined;
  const r = rng(seedFor(ctx.seed, 'plant'));
  const { H, W, base } = sizeOf(entry, ctx, r);
  const crown = crownOf(entry);
  const deadwood = crown.shape === 'bare' || crown.shape === 'snag';
  const { colour: foliage, bare } = seasonal(entry, seasonOf(ctx.inputs), crownColour(entry, ctx, entry.kind === 'shrub' ? '#567f3a' : '#5c8a40'));
  const bark = ctx.materials.colour((deadwood ? entry.colour : entry.bark) as string | undefined, ctx.seed, '#6b4d35');
  const accent = entry.accent as { colour?: string; count?: number; sizeM?: number } | undefined;
  return {
    H, W, base, lod, r, colour: foliage, bare,
    bark: '#' + bark.getHexString(),
    accent: accent?.colour ? { colour: accent.colour, count: Math.round(num(accent.count, 30)), sizeM: num(accent.sizeM, 0.05) } : undefined,
  };
}

function buildPlant(entry: Entry, ctx: BuildContext, fallbackColour: string): Built {
  const lod = levelOf(entry, ctx);
  const r = rng(seedFor(ctx.seed, 'plant'));
  const { H, W, base } = sizeOf(entry, ctx, r);
  const crown = crownOf(entry);
  const deadwood = crown.shape === 'bare' || crown.shape === 'snag';
  // Deadwood: `colour` is the weathered wood itself; `wood` the pale broken top.
  const foliage = deadwood ? ctx.materials.colour((entry.wood as string) ?? '#c9b59a') : crownColour(entry, ctx, fallbackColour);
  const bark = ctx.materials.colour((deadwood ? entry.colour : entry.bark) as string | undefined, ctx.seed, '#6b4d35');
  const accent = entry.accent as { colour?: string; count?: number; sizeM?: number } | undefined;
  // Near and middle: GPT's alpha-masked leaf and needle cards (cards.ts).
  const cards = cardsOf(entry);
  if (cards) return (lod <= 1 ? cardPlant : farPlant)(entry, ctx, cards, cardInput(entry, ctx, lod)!);
  const look = plantLook(ctx, foliage, bark, lod, accent?.colour ? ctx.materials.colour(accent.colour) : undefined);
  const leanAngle = r.next() * TAU;
  const top = new V(Math.cos(leanAngle) * crown.lean * H, H, Math.sin(leanAngle) * crown.lean * H);
  const plant: Plant = { H, W, base, crown, lod, r, seed: ctx.seed, look, batch: new MeshBatch(), top };

  if (lod === 3) impostor(plant);
  else if (crown.shape === 'conical') conifer(plant);
  else if (crown.shape === 'palm') palm(plant);
  else if (crown.shape === 'bare') bare(plant);
  else if (crown.shape === 'snag') snag(plant);
  else accents(plant, leafMasses(plant), accent);

  const object = plant.batch.build(entry.id);
  // Lean, crown and seed decide the facing; the batch is centred on the trunk foot.
  return { object, size: { width: Math.max(W, 0.5), depth: Math.max(W, 0.5), height: H } };
}

export const tree: Generator = {
  kind: 'tree',
  build: (entry, ctx) => buildPlant(entry, ctx, '#5c8a40'),
};

export const shrub: Generator = {
  kind: 'shrub',
  build: (entry, ctx) => buildPlant(entry, ctx, '#567f3a'),
};
