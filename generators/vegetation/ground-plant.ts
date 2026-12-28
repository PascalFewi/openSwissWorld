/**
 * Ground plants (kind `ground-plant`): small patches of grass, flowers, ferns, reeds, nettles,
 * and window boxes with geraniums. Ensembles scatter them along verges, forest floors and shores.
 *
 * A faithful port of GPT chapter 04 `main.js` (verge and detail studies 49–55): grass blades
 * are open three-sided cones, nettle leaves, fern fronds and flower heads alpha-masked cards
 * (the masks of cards.ts), every clump tinted per vertex. A patch is one solid mesh plus one
 * mesh per mask. GPT filled a study of 10 × 4 plant heights with 340 clumps; a patch keeps that
 * density over its `patchM` disc (at least a few clumps).
 *
 * Levels: 0 full, 1 about 40 % of the clumps, 2 about 12 %, 3 one clump (ensembles usually drop
 * ground plants beyond level 1 with `maxLod`). The window box is GPT's geranium box without
 * the house wall: a planter and many small clumps and blooms.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Built, Generator, Lod } from '../../core/generator.ts';
import { rng, seedFor, type Rng } from '../../core/random.ts';
import { num } from './common.ts';
import { Collector, type Mask, type Shape } from './cards.ts';
import { TAU } from './shapes.ts';

const V = THREE.Vector3;

type Style = 'tufts' | 'tall-grass' | 'flowers' | 'ferns' | 'reeds' | 'nettles' | 'window-box';

interface Patch {
  H: number;
  size: number;
  lod: Lod;
  r: Rng;
}

/** GPT clumps per square metre: 340 over a study of 10 × 4 plant heights. */
const MIN_CLUMPS: Record<string, number> = { tufts: 9, 'tall-grass': 9, flowers: 8, ferns: 2, reeds: 6, nettles: 5 };
const LOD_SHARE = [1, 0.4, 0.12, 0];

/** Clump feet spread evenly over the patch disc, at GPT's density. */
function feet(p: Patch, style: Style, every = 1): THREE.Vector3[] {
  const area = Math.PI * (p.size / 2) ** 2;
  const full = Math.max(MIN_CLUMPS[style] ?? 4, Math.round((340 / every) * area / (40 * p.H * p.H)));
  const n = Math.max(1, Math.round(full * LOD_SHARE[p.lod]!));
  return Array.from({ length: n }, () => {
    const a = p.r.next() * TAU, d = (p.size / 2) * Math.sqrt(p.r.next());
    return new V(Math.cos(a) * d, 0, Math.sin(a) * d);
  });
}

/**
 * GPT `blade(x, y, z, r, len, ang, lean, colour, type)`: a unit shape turned by `lean` about x
 * and `ang` about y, standing on (x, y, z), `r` wide and `len` long.
 */
function blade(out: Collector, shape: Shape, mask: Mask | 'solid', at: THREE.Vector3, r: number, len: number, ang: number, lean: number, colour: THREE.Color | string): void {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, ang, 0, 'YXZ'));
  const centre = at.clone().add(new V(0, len / 2, 0).applyQuaternion(q));
  out.add(shape, centre, q, r, len, r, colour, mask);
}

/** Blades per clump at a level: all near, fewer further away. */
function blades(p: Patch, n: number): number {
  return [n, Math.ceil(n / 2), 2, 1][p.lod]!;
}

function grass(out: Collector, p: Patch, style: Style, colour: THREE.Color): void {
  for (const c of feet(p, style)) {
    const H = p.H * (0.44 + p.r.next() * 0.62);
    for (let n = 0; n < blades(p, style === 'tufts' ? 9 : 5); n++) {
      const a = n * 2.4 + p.r.next();
      blade(out, 'blade', 'solid', c, H * 0.064, H * (0.59 + p.r.next() * 0.46), a, p.r.next() * 0.66, colour.clone().multiplyScalar(0.73 + p.r.next() * 0.66));
    }
  }
}

function flowers(out: Collector, p: Patch, colour: THREE.Color, blooms: string[], alpine: boolean): void {
  const r = p.H * (alpine ? 0.096 : 0.061);
  for (const [j, c] of feet(p, 'flowers').entries()) {
    const H = p.H * (0.44 + p.r.next() * 0.62);
    for (let n = 0; n < blades(p, 5); n++) {
      const a = n * 2.4 + p.r.next();
      blade(out, 'blade', 'solid', c, H * 0.064, H * (0.59 + p.r.next() * 0.46), a, p.r.next() * 0.66, colour.clone().multiplyScalar(0.73 + p.r.next() * 0.66));
    }
    if (p.lod >= 2) continue;
    blade(out, 'blade', 'solid', c, p.H * 0.012, H, 0, 0, '#4c7437');
    blade(out, 'card', 'flower', new V(c.x, H - r * 0.64, c.z - r * 1.48), r * 3.2, r * 3.2, 0, 1.16, blooms[j % blooms.length] ?? '#f6f2dc');
    out.add('fruit', new V(c.x, H + 0.25 * r, c.z), new THREE.Quaternion(), r * 0.53, r * 0.38, r * 0.53, '#fbb220');
  }
}

function ferns(out: Collector, p: Patch, colour: THREE.Color): void {
  // GPT kept one clump in eight for ferns.
  for (const c of feet(p, 'ferns', 8)) {
    const H = p.H * (0.44 + p.r.next() * 0.62);
    for (let n = 0; n < blades(p, 9); n++) {
      const a = n * 2.4 + p.r.next();
      blade(out, 'card', 'fern', c, H * 0.43, H * (0.59 + p.r.next() * 0.46), a, 0.86, colour.clone().multiplyScalar(0.73 + p.r.next() * 0.66));
    }
  }
}

function reeds(out: Collector, p: Patch, colour: THREE.Color, heads: string): void {
  for (const c of feet(p, 'reeds')) {
    const H = p.H * (0.44 + p.r.next() * 0.62);
    if (p.lod <= 1) {
      out.add('rod', new V(c.x, H * 0.5, c.z), new THREE.Quaternion(), 0.009, H, 0.009, '#748446');
      out.add('rod', new V(c.x, H, c.z), new THREE.Quaternion(), 0.029, 0.234, 0.029, heads);
    }
    for (let n = 0; n < blades(p, 5); n++) {
      const a = n * 2.4 + p.r.next();
      blade(out, 'blade', 'solid', c, H * 0.064, H * (0.59 + p.r.next() * 0.46), a, 0.24, colour.clone().multiplyScalar(0.73 + p.r.next() * 0.66));
    }
  }
}

function nettles(out: Collector, p: Patch, colour: THREE.Color): void {
  for (const c of feet(p, 'nettles')) {
    const H = p.H * (0.44 + p.r.next() * 0.62);
    out.add('rod', new V(c.x, H * 0.47, c.z), new THREE.Quaternion(), 0.006, H, 0.006, '#4c7437');
    for (let n = 0; n < blades(p, 6); n++) blade(out, 'card', 'leaves', new V(c.x, H * (0.26 + n * 0.095), c.z), 0.145, 0.241, n * 2.4, 1.17, colour);
  }
}

/**
 * A window box with geraniums (GPT study 58, without the house wall): a planter with a lighter
 * rim, a carpet of small leaf clumps sloping down over the front edge, and every third clump a
 * stalk with a cluster of nine blooms. GPT: 132 clumps on a 1.65 m box; the count follows the
 * length. The front faces −Z.
 */
function windowBox(out: Collector, p: Patch, colour: THREE.Color, planter: THREE.Color, blooms: string[]): void {
  const length = p.size;
  const q = new THREE.Quaternion();
  const ico = (x: number, y: number, z: number, w: number, h: number, d: number, c: THREE.Color | string) => out.add('core', new V(x, y, z), q, w, h, d, c);
  if (p.lod === 3) {
    out.add('card', new V(0, 0.2, 0), q, length, 0.4, 1, planter);
    return;
  }
  // Planter 0.245 m high and 0.295 m deep, rim 0.053 m.
  out.add('box', new V(0, 0.1225, 0), q, length, 0.245, 0.295, planter);
  out.add('box', new V(0, 0.2245, 0), q, length + 0.04, 0.053, 0.331, planter.clone().multiplyScalar(1.22));
  const clumps = Math.round(132 * (length / 1.65) * [1, 0.35, 0.08][p.lod]!);
  const half = (length / 1.65) * 0.79;
  for (let n = 0; n < clumps; n++) {
    const x = p.r.range(-half, half), z = p.r.next() * 0.36;
    ico(x, 0.2995 + 0.136 * p.r.next() - 0.39 * z, -z, 0.098, 0.091, 0.113, colour);
    if (n % 3 === 0) {
      const y = 0.4645 + p.r.next() * 0.17 - 0.63 * z;
      if (p.lod === 0) out.add('rod', new V(x, y - 0.107, -z), q, 0.008, 0.224, 0.008, colour);
      for (let k = 0; k < [9, 3, 1][p.lod]!; k++)
        ico(x + 0.05 * Math.sin(k * 2.4), y + p.r.next() * 0.057, -z + 0.052 * Math.cos(k * 2.4), 0.043, 0.039, 0.043, k % 3 ? (blooms[0] ?? '#d72b36') : (blooms[1] ?? '#fa5051'));
    }
  }
}

export const groundPlant: Generator = {
  kind: 'ground-plant',
  build(entry: Entry, ctx: BuildContext): Built {
    const style = (entry.style as Style) ?? 'tufts';
    const r = rng(seedFor(ctx.seed, 'ground-plant'));
    const H = Math.max(0.05, num(entry.heightM, 0.4)) * r.range(0.85, 1.15);
    const size = Math.max(0.1, num(entry.patchM, 1));
    const colour = ctx.materials.colour(entry.colour as string | undefined, ctx.seed, '#7f9c42');
    const blooms = ((entry.blooms as string[] | undefined) ?? []).filter(Boolean);
    const p: Patch = { H, size, lod: ctx.lod, r };
    const out = new Collector();

    switch (style) {
      case 'tufts':
      case 'tall-grass':
        grass(out, p, style, colour);
        break;
      case 'flowers':
        flowers(out, p, colour, blooms, H < 0.4);
        break;
      case 'ferns':
        ferns(out, p, colour);
        break;
      case 'reeds':
        reeds(out, p, colour, (entry.heads as string | undefined) ?? '#784e2c');
        break;
      case 'nettles':
        nettles(out, p, colour);
        break;
      case 'window-box':
        windowBox(out, p, colour, ctx.materials.colour((entry.planter as string) ?? '#a45136'), blooms);
        break;
    }
    const object = out.build(entry.id, ctx.materials, style === 'window-box');
    return { object, size: { width: size, depth: style === 'window-box' ? 0.4 : size, height: Math.max(H, 0.3) } };
  },
};
