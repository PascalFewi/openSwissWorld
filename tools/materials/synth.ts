/**
 * Shared helpers for the Node material generators (shingles.ts, logs.ts, brick.ts).
 *
 * Conventions (see core/materials.ts and viewer/textures.ts):
 * - Tiles are SIZE × SIZE texels. Generators work in tile coordinates u, v in [0, 1):
 *   u runs right, v runs UP (world up on walls). PNG row 0 is the top of the texture (v → 1).
 * - base.png: relative colour, 0.75 = neutral (the shader multiplies the tint by pow(base / 0.75, 1.65)).
 * - normal.png: tangent normal encoded 0.5 + 0.5·N, R = +u, G = +v, B = out of the surface.
 * - roughness.png: greyscale roughness.
 * Everything must tile: noise lattices and cell lookups wrap modulo the tile.
 * Randomness comes from integer hashes and a seeded PRNG, so output is reproducible.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pkg from 'pngjs';

const { PNG } = pkg;

export const SIZE = 256;

/** Repository root (tools/materials/ → ../../). */
export const REPO = fileURLToPath(new URL('../../', import.meta.url));

/** Small deterministic PRNG (mulberry32). Returns floats in [0, 1). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer hash of up to three ints and a seed, as a float in [0, 1). */
export function hash(x: number, y: number, seed: number, z = 0): number {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x9e3779b1) ^ Math.imul(seed | 0, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const mod = (a: number, n: number): number => ((a % n) + n) % n;
export const clamp = (x: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/** Signed wrapped difference a − b on a period (result in [−p/2, p/2)). */
export function wrapDelta(a: number, b: number, period = 1): number {
  return mod(a - b + period / 2, period) - period / 2;
}

/**
 * Tileable value noise in [0, 1). (u, v) are tile coordinates; the lattice has fx × fy cells
 * across the tile and wraps, so the noise tiles exactly. fx and fy must be integers.
 */
export function noise(u: number, v: number, fx: number, fy: number, seed: number): number {
  const x = mod(u, 1) * fx, y = mod(v, 1) * fy;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const tx = x - x0, ty = y - y0;
  const sx = tx * tx * tx * (tx * (tx * 6 - 15) + 10), sy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
  const x1 = (x0 + 1) % fx, y1 = (y0 + 1) % fy;
  const a = hash(x0, y0, seed), b = hash(x1, y0, seed), c = hash(x0, y1, seed), d = hash(x1, y1, seed);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
}

/** Tileable fractal noise in [0, 1): octaves double the lattice in both directions. */
export function fbm(u: number, v: number, fx: number, fy: number, seed: number, octaves = 4, gain = 0.5): number {
  let sum = 0, amp = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(u, v, fx << o, fy << o, seed + o * 1013);
    norm += amp;
    amp *= gain;
  }
  return sum / norm;
}

/** A map of SIZE × SIZE floats; index = row * SIZE + col with row 0 at the TOP of the PNG. */
export type Field = Float32Array;
export const field = (): Field => new Float32Array(SIZE * SIZE);

/**
 * Calls fn for every texel with tile coordinates (u, v) of the texel centre, v up.
 * fn receives the field index as well.
 */
export function eachTexel(fn: (u: number, v: number, i: number) => void): void {
  for (let row = 0; row < SIZE; row++) {
    const v = 1 - (row + 0.5) / SIZE;
    for (let col = 0; col < SIZE; col++) fn((col + 0.5) / SIZE, v, row * SIZE + col);
  }
}

/**
 * Tangent normals from a height field with wrapped central differences. Height is in metres;
 * texelMetres is the size of one texel, strength exaggerates the relief.
 * Returns interleaved xyz floats.
 */
export function heightToNormal(height: Field, texelMetres: number, strength = 1): Float32Array {
  const out = new Float32Array(SIZE * SIZE * 3);
  const at = (c: number, r: number): number => height[mod(r, SIZE) * SIZE + mod(c, SIZE)]!;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const dhdu = ((at(c + 1, r) - at(c - 1, r)) / (2 * texelMetres)) * strength;
      // Rows run downwards, v upwards.
      const dhdv = ((at(c, r - 1) - at(c, r + 1)) / (2 * texelMetres)) * strength;
      let x = -dhdu, y = -dhdv, z = 1;
      const len = Math.hypot(x, y, z);
      x /= len; y /= len; z /= len;
      const i = (r * SIZE + c) * 3;
      out[i] = x; out[i + 1] = y; out[i + 2] = z;
    }
  }
  return out;
}

/** Scales RGB so the mean luminance is `target` (0.75 keeps the tint unchanged on average). */
export function normaliseMean(rgb: Float32Array, target = 0.75): void {
  let s = 0;
  for (let i = 0; i < SIZE * SIZE; i++) s += 0.2126 * rgb[i * 3]! + 0.7152 * rgb[i * 3 + 1]! + 0.0722 * rgb[i * 3 + 2]!;
  const k = target / (s / (SIZE * SIZE));
  for (let i = 0; i < rgb.length; i++) rgb[i] = rgb[i]! * k;
}

const byte = (x: number): number => Math.round(clamp(x) * 255);

function writePng(path: string, data: Uint8Array | Buffer, grey: boolean): void {
  const png = new PNG({ width: SIZE, height: SIZE, colorType: grey ? 0 : 2, inputColorType: 6, inputHasAlpha: true });
  png.data = Buffer.from(data);
  writeFileSync(path, PNG.sync.write(png, { colorType: grey ? 0 : 2, inputColorType: 6, inputHasAlpha: true }));
}

export interface MaterialMaps {
  /** Interleaved RGB relative colour, 0.75 neutral. */
  base: Float32Array;
  /** Interleaved xyz unit tangent normals. */
  normal: Float32Array;
  /** Roughness 0–1. */
  roughness: Field;
}

export interface MaterialMeta {
  /** Catalogue directory relative to catalogue/materials, e.g. "timber/logs". */
  dir: string;
  name: string;
  priority?: string;
  repeatMetres: number;
  colour: string;
  usage: string[];
  uv?: string;
  /** Generator file name in tools/materials. */
  generator: string;
  note?: string;
}

/**
 * Writes base.png, normal.png, roughness.png and material.yaml into catalogue/materials/<dir>.
 * Returns the mean roughness. If OSW_PREVIEW is set to a directory, also writes 2 × 2 tiled
 * previews there: raw base, tinted with the default colour, and tinted + lit with the normals.
 */
export function writeMaterial(meta: MaterialMeta, maps: MaterialMaps): number {
  const out = join(REPO, 'catalogue', 'materials', meta.dir);
  mkdirSync(out, { recursive: true });
  const n = SIZE * SIZE;
  const base = new Uint8Array(n * 4), nrm = new Uint8Array(n * 4), rough = new Uint8Array(n * 4);
  let roughSum = 0;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) {
      base[i * 4 + c] = byte(maps.base[i * 3 + c]!);
      nrm[i * 4 + c] = byte(0.5 + 0.5 * maps.normal[i * 3 + c]!);
    }
    const r = byte(maps.roughness[i]!);
    roughSum += r;
    rough[i * 4] = rough[i * 4 + 1] = rough[i * 4 + 2] = r;
    base[i * 4 + 3] = nrm[i * 4 + 3] = rough[i * 4 + 3] = 255;
  }
  writePng(join(out, 'base.png'), base, false);
  writePng(join(out, 'normal.png'), nrm, false);
  writePng(join(out, 'roughness.png'), rough, true);
  const roughnessMean = roughSum / n / 255;
  const yaml = [
    `name: ${meta.name}`,
    'kind: material',
    `priority: ${meta.priority ?? 'P2'}`,
    `repeatMetres: ${meta.repeatMetres}`,
    `colour: "${meta.colour}"`,
    `usage: [${meta.usage.join(', ')}]`,
    ...(meta.uv ? [`uv: ${JSON.stringify(meta.uv)}`] : []),
    `roughnessMean: ${roughnessMean.toFixed(3)}`,
    'maps: { base: base.png, normal: normal.png, roughness: roughness.png }',
    `source: "Synthesized by tools/materials/${meta.generator} (Node, pngjs; tileable)"`,
    `origin: { source: openswissworld, version: "0.1"${meta.note ? `, note: ${JSON.stringify(meta.note)}` : ''} }`,
    '',
  ].join('\n');
  writeFileSync(join(out, 'material.yaml'), yaml);
  const preview = process.env['OSW_PREVIEW'];
  if (preview) writePreviews(preview, meta, base, maps.normal);
  console.log(`${meta.dir}: roughnessMean ${roughnessMean.toFixed(3)} → ${out}`);
  return roughnessMean;
}

const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function writePreviews(dir: string, meta: MaterialMeta, base: Uint8Array, normal: Float32Array): void {
  mkdirSync(dir, { recursive: true });
  const tint = [1, 3, 5].map((k) => toLinear(parseInt(meta.colour.slice(k, k + 2), 16) / 255));
  const L = [-0.45, 0.55, 0.7];
  const ll = Math.hypot(L[0]!, L[1]!, L[2]!);
  const W = SIZE * 2;
  const name = meta.dir.replace(/\//g, '-');
  for (const mode of ['base', 'tinted', 'lit'] as const) {
    const png = new PNG({ width: W, height: W });
    for (let y = 0; y < W; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y % SIZE) * SIZE + (x % SIZE);
        const o = (y * W + x) * 4;
        const ndl = (normal[i * 3]! * L[0]! + normal[i * 3 + 1]! * L[1]! + normal[i * 3 + 2]! * L[2]!) / ll;
        const light = mode === 'lit' ? 0.3 + 0.85 * Math.max(0, ndl) : 1;
        for (let c = 0; c < 3; c++) {
          const b = base[i * 4 + c]! / 255;
          png.data[o + c] = mode === 'base' ? base[i * 4 + c]! : byte(toSrgb(tint[c]! * (b / 0.75) ** 1.65 * light));
        }
        png.data[o + 3] = 255;
      }
    }
    writeFileSync(join(dir, `${name}-${mode}.png`), PNG.sync.write(png));
  }
}
