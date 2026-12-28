/**
 * kind: boat: sailing boat, rowing boat, paddle steamer, car ferry. Ported from `vessel()` in
 * GPT chapter 03 `src/main.js` (scenes 23–25); the rowing boat is new.
 *
 * Origin at the waterline, bow towards −Z (GPT's bow pointed to +Z; mirrored here to follow the
 * library's "forward is −Z"). Boats are stationary; nothing is written on them: no names, no
 * logos, no operator colours beyond the generic ones in the YAML.
 *
 * The hull is a loft of cross-sections along the length (GPT: 25 sections of 3 points per side);
 * an open hull (rowing boat) continues the section inside the gunwale down to a floor.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Built, Generator } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { byLod, num, sizeOf, text } from './common.ts';

import { inGptScene } from './shore-study.ts';
import { rect, waterStudy, withStudy } from './study.ts';

const DEG = Math.PI / 180;

type Form = 'sailboat' | 'rowing' | 'paddle-steamer' | 'ferry';

interface HullSpec {
  length: number;
  beam: number;
  /** Height of the gunwale above the waterline. */
  height: number;
  /** pointed: fine bow and stern; barge: nearly full width to the ends (ferry). */
  shape: 'pointed' | 'barge';
  open: boolean;
  /** Rise of the gunwale at the ends. */
  sheer: number;
}

/** Half-section from the keel up (and, for open hulls, back down inside): [y factor, width factor]. */
function profile(open: boolean): Array<[number, number]> {
  const outside: Array<[number, number]> = [[-0.36, 0.72], [0.64, 0.927], [1, 1]];
  return open ? [...outside, [0.94, 0.9], [0.2, 0.8]] : outside;
}

function halfBeam(spec: HullSpec, u: number): number {
  if (spec.shape === 'barge') return (spec.beam / 2) * (1 - 0.28 * Math.abs(u) ** 6);
  // Bow (u < 0) finer than the stern, as in GPT's exponents 2.6 and 5.
  const e = u < 0 ? 2.6 : 5;
  return (spec.beam / 2) * Math.max(0, 1 - Math.abs(u) ** e) ** 0.61;
}

function hullGeometry(spec: HullSpec, stations: number): THREE.BufferGeometry {
  const sections = profile(spec.open);
  const ringSize = sections.length * 2;
  const position: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= stations; j++) {
    const u = (2 * j) / stations - 1;
    const r = halfBeam(spec, u);
    const z = (u * spec.length) / 2;
    const lift = spec.sheer * u * u;
    // Left side from the keel up, then the right side from the top down.
    const ring: Array<[number, number]> = [...sections.map(([y, w]) => [-r * w, y] as [number, number]), ...[...sections].reverse().map(([y, w]) => [r * w, y] as [number, number])];
    for (const [x, y] of ring) position.push(x, y * spec.height + (y > 0.5 ? lift : 0), z);
    if (j > 0) {
      const a = (j - 1) * ringSize, b = j * ringSize;
      for (let k = 0; k < ringSize - 1; k++) index.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
    }
  }
  if (spec.shape === 'barge') {
    // Close the square ends with a fan.
    for (const j of [0, stations]) {
      const base = j * ringSize;
      const centre = position.length / 3;
      position.push(0, 0.3 * spec.height, ((2 * j) / stations - 1) * (spec.length / 2));
      for (let k = 0; k < ringSize - 1; k++) index.push(centre, base + k, base + k + 1);
      index.push(centre, base + ringSize - 1, base);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  // Flat shading: separate the faces so the gunwale and deck edges stay crisp.
  const flat = g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  return flat;
}

/** A cylinder lying along x (paddle boxes, wheels). */
function cylinderX(batch: MeshBatch, material: THREE.Material, radius: number, length: number, x: number, y: number, z: number, segments: number): void {
  const m = new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(x, y, z);
  batch.add(new THREE.CylinderGeometry(radius, radius, length, segments), material, m);
}

interface Palette {
  hull: THREE.Material;
  white: THREE.Material;
  dark: THREE.Material;
  glass: THREE.Material;
  roof: THREE.Material;
  funnel: THREE.Material;
  accent: THREE.Material;
}

function palette(entry: Entry, ctx: BuildContext): Palette {
  const c = (entry.colours as Record<string, string> | undefined) ?? {};
  const plain = (key: string, fallback: string, options: { roughness?: number; side?: THREE.Side } = {}) => ctx.materials.plain(ctx.materials.colour(c[key] ?? fallback, ctx.seed), options);
  return {
    hull: plain('hull', '#264365', { roughness: 0.45, side: THREE.DoubleSide }),
    white: plain('superstructure', '#f6f2dc', { roughness: 0.6 }),
    dark: plain('trim', '#344450', { roughness: 0.5 }),
    glass: plain('windows', '#294354', { roughness: 0.15 }),
    roof: plain('roof', '#ae6639'),
    funnel: plain('funnel', '#edaa38', { roughness: 0.5 }),
    accent: plain('accent', '#a6482c'),
  };
}

function sailboatDetails(batch: MeshBatch, p: Palette, lod: number, h: number): void {
  batch.box(p.white, 1.46, 0.135, 3.63, 0, h + 0.068, 0);
  batch.box(p.white, 1.25, 0.423, 1.91, 0, h + 0.34, 0.2);
  if (lod <= 1) batch.box(p.glass, 1.28, 0.175, 1.66, 0, h + 0.41, 0.21);
  // Mast, boom and the furled sail on it.
  if (lod <= 1) batch.cylinder(p.white, 0.035, 0.035, 6.72, 0, h - 0.32, 0, lod === 0 ? 8 : 5);
  else batch.box(p.white, 0.07, 6.72, 0.07, 0, h - 0.32 + 3.36, 0);
  if (lod <= 2) batch.box(p.white, 0.094, 0.074, 2.24, 0, h + 1.15, 1);
  if (lod === 0) batch.box(p.white, 0.16, 0.18, 2.0, 0, h + 1.27, 1);
}

function rowingDetails(batch: MeshBatch, p: Palette, lod: number, spec: HullSpec): void {
  if (lod >= 2) return;
  const seat = spec.height * 0.62;
  for (const z of [-0.7, 0.45, 1.3]) batch.box(p.roof, spec.beam * 0.78, 0.04, 0.24, 0, seat, z);
  if (lod === 0) {
    // Two oars lying in the boat.
    for (const side of [-1, 1]) {
      const m = new THREE.Matrix4().makeRotationY(side * 3 * DEG).setPosition(side * spec.beam * 0.22, seat + 0.05, 0.1);
      batch.add(new THREE.BoxGeometry(0.06, 0.03, spec.length * 0.62), p.roof, m);
    }
  }
}

/** Two-deck lake paddle steamer: superstructures, windows, awning roofs, funnel, paddle boxes. */
function steamerDetails(batch: MeshBatch, p: Palette, lod: number, spec: HullSpec): void {
  const b = spec.beam, H = spec.height;
  for (let j = 0; j < 2; j++) {
    const len = j ? 15 : 22;
    const h = H + 1 + j * 2.22;
    batch.box(p.white, b * 0.736, 2, len, 0, h, 0);
    if (lod === 0) {
      for (const k of [-1, 1]) for (let q = -len / 2 + 0.664; q < len / 2; q += 1.14) batch.box(p.glass, 0.132, 1.06, 0.912, k * b * 0.371, h + 0.08, q);
    } else if (lod === 1) {
      for (const k of [-1, 1]) batch.box(p.glass, 0.132, 1.06, len - 0.6, k * b * 0.371, h + 0.08, 0);
    }
    if (lod <= 1) batch.box(p.glass, 0.64 * b, 1.05, 0.14, 0, h + 0.17, -len / 2);
    batch.box(p.roof, b * 0.944, 0.205, len + 1.69, 0, h + 1.046, 0);
  }
  funnelAndMast(batch, p, lod);
  // Paddle boxes amidships, with a fan of boards and a hub ornament (no lettering).
  if (lod <= 2) {
    for (const k of [-1, 1]) {
      cylinderX(batch, p.white, 2, 1.35, k * (b / 2 + 0.2), 0.37, 0, byLod(lod as 0 | 1 | 2 | 3, [28, 16, 8, 8]));
      if (lod <= 1) cylinderX(batch, p.accent, 0.538, 0.119, k * (b / 2 + 0.9), 0.37, 0, 12);
      if (lod === 0) {
        for (let q = 0; q < 12; q++) {
          const theta = (q * Math.PI) / 12;
          const m = new THREE.Matrix4().makeRotationX(-theta).setPosition(k * (b / 2 + 0.88), 0.37 + Math.sin(theta) * 1.18, Math.cos(theta) * 1.18);
          batch.add(new THREE.BoxGeometry(0.042, 0.194, 1.04), p.accent, m);
        }
      }
    }
  }
  railings(batch, p, lod, b);
}

/** Car ferry: vehicle deck with cars, pillars, a raised wheelhouse, ramps at both ends. */
function ferryDetails(batch: MeshBatch, p: Palette, lod: number, spec: HullSpec, carColours: string[], plain: (c: string) => THREE.Material): void {
  const b = spec.beam, H = spec.height, l = spec.length;
  batch.box(p.dark, b * 0.86, 0.05, l * 0.86, 0, H + 0.025, 0);
  // Pillars carrying the canopy and the wheelhouse.
  if (lod <= 2) for (const k of [-1, 1]) for (let q = -7; q <= 7; q += 3.5) batch.box(p.white, 0.248, 2.12, 0.246, k * 3.63, H + 1, q);
  batch.box(p.roof, b * 0.944, 0.205, 16 + 1.69, 0, H + 2.046, 0);
  const h = H + 1 + 2.22;
  batch.box(p.white, b * 0.736, 2, 6, 0, h, 0);
  if (lod <= 1) for (const k of [-1, 1]) batch.box(p.glass, 0.132, 1.06, 5.2, k * b * 0.371, h + 0.08, 0);
  if (lod <= 1) batch.box(p.glass, 0.64 * b, 1.05, 0.14, 0, h + 0.17, -3);
  batch.box(p.roof, b * 0.944, 0.205, 6 + 1.69, 0, h + 1.046, 0);
  funnelAndMast(batch, p, lod);
  // Ramps at both ends.
  for (const k of [-1, 1]) batch.box(p.dark, b * 0.72, 0.48, 0.34, 0, 1.32, (k * l) / 2);
  // Three parked cars on the vehicle deck, without markings.
  if (lod <= 1) {
    for (let j = 0; j < 3; j++) {
      const z = (j - 1) * 5.4, y = H + 0.4;
      batch.box(plain(carColours[j % carColours.length]!), 1.8, 0.66, 4.3, -1.64, y, z);
      batch.box(p.glass, 1.65, 0.59, 2.61, -1.64, y + 0.54, z);
      batch.box(p.white, 1.6, 0.118, 2.33, -1.64, y + 0.88, z);
      if (lod === 0) for (const side of [-1, 1]) for (const k of [-1, 1]) cylinderX(batch, p.dark, 0.33, 0.23, -1.64 + side * 0.85, y - 0.18, z + k * 1.38, 10);
    }
  }
  railings(batch, p, lod, b);
}

function funnelAndMast(batch: MeshBatch, p: Palette, lod: number): void {
  const segments = byLod(lod as 0 | 1 | 2 | 3, [16, 10, 6, 4]);
  batch.cylinder(p.funnel, 0.72, 0.72, 3.94, 0, 7.04 - 1.97, 1, segments);
  if (lod <= 2) batch.cylinder(p.dark, 0.743, 0.743, 0.69, 0, 8.85 - 0.345, 1, segments);
  if (lod <= 1) batch.cylinder(p.white, 0.077, 0.077, 7, 0, 1.5, -8, 6);
}

function railings(batch: MeshBatch, p: Palette, lod: number, beam: number): void {
  if (lod > 1) return;
  for (const k of [-1, 1]) {
    if (lod === 0) for (let j = -8; j <= 8; j++) batch.box(p.white, 0.05, 0.91, 0.05, k * beam * 0.441, 2, j);
    batch.box(p.white, 0.057, 0.052, 16, k * beam * 0.441, 2.42, 0);
  }
}

export const boat: Generator = {
  kind: 'boat',
  build(entry, ctx): Built {
    const form = text(entry.form, 'sailboat') as Form;
    const spec: HullSpec = {
      length: num(entry.lengthM, 5.6),
      beam: num(entry.beamM, 1.86),
      height: num(entry.hullHeightM, 0.59),
      shape: form === 'ferry' ? 'barge' : 'pointed',
      open: form === 'rowing',
      sheer: num(entry.sheerM, form === 'rowing' ? 0.12 : 0.05),
    };
    const p = palette(entry, ctx);
    const batch = new MeshBatch();
    const stations = byLod(ctx.lod, [24, 12, 6, 2]);
    batch.add(hullGeometry(spec, stations), p.hull);

    if (form === 'sailboat') sailboatDetails(batch, p, ctx.lod, spec.height);
    else if (form === 'rowing') rowingDetails(batch, p, ctx.lod, spec);
    else if (ctx.lod === 3) batch.box(p.white, spec.beam * 0.74, 4.2, spec.length * 0.6, 0, spec.height + 2.1, 0);
    else if (form === 'paddle-steamer') steamerDetails(batch, p, ctx.lod, spec);
    else {
      const cars = Array.isArray(entry.carColours) ? (entry.carColours as string[]) : ['#9e392c', '#d9d7c8', '#425269'];
      ferryDetails(batch, p, ctx.lod, spec, cars, (c) => ctx.materials.plain(c, { roughness: 0.4 }));
    }

    const group = batch.build(entry.id);
    if (ctx.anchor?.type === 'point') {
      group.position.set(ctx.anchor.at[0], 0, ctx.anchor.at[1]);
      group.rotation.y = (ctx.anchor.heading ?? 0) * DEG;
    }
    const built: Built = { object: group, size: sizeOf(group) };
    if (!ctx.showroom || ctx.anchor) return built;
    // Showroom: GPT's scene (steamer, ferry): the vessel 21 m out, 10 m ahead, parallel to the
    // road, bow towards the rider (GPT's bow pointed +z, ours −z: turned 180°).
    const gpt = (entry.preview as { gptScene?: Record<string, number | string> } | undefined)?.gptScene;
    if (gpt) {
      return inGptScene(ctx, built, [21, -10], 180, {
        water: 'surfaces/water/lake', widthM: gpt.widthM ?? 110, start: 1, hard: true, riderYaw: 1.01,
        look: { waves: gpt.waves, flowMps: gpt.flowMps, colour: gpt.colour },
      });
    }
    // Other boats: on GPT's lake, the shore a few boat lengths away.
    const half = Math.max(22, spec.length * 1.4);
    const water = String((entry.preview as { water?: string } | undefined)?.water ?? 'surfaces/water/lake');
    return withStudy(built, waterStudy(ctx, { water, ring: rect(-half * 1.2, -half, half * 1.2, half), treesPer100m: 5 }));
  },
};
