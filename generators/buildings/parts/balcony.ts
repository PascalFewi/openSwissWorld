/**
 * Balconies and galleries along a wall: timber (plain or carved, with flower boxes), iron, concrete.
 * LOD 0 has balusters (at most 28, so a part stays under 500 triangles), LOD 1 a solid parapet,
 * LOD 2 the slab and the front of the parapet, LOD 3 nothing.
 */
import type * as THREE from 'three';
import { at, type Basis } from '../mesh.ts';
import { flowerBox } from './openings.ts';
import { bool, num, str, type Params, type PartEnv } from './common.ts';

const MAX_BALUSTERS = 28;

export function balconyPart(env: PartEnv, p: Params, b: Basis, u0: number, u1: number, y: number): void {
  const { out, mats, lod } = env;
  if (lod >= 3 || u1 - u0 < 0.8) return;
  const style = str(p, 'style', 'timber');
  const depth = num(p, 'depthM', style === 'iron' ? 0.9 : 1.3);
  const rail = num(p, 'railM', 1.0);
  const len = u1 - u0, cu = (u0 + u1) / 2;
  const slabMat: THREE.Material = style === 'concrete' || style === 'iron' ? mats.plain('light', 0.85) : mats.timber;
  const railMat: THREE.Material = style === 'iron' ? mats.metal : style === 'concrete' ? mats.plain('light', 0.85) : mats.timber;
  const solid = style === 'concrete' || lod >= 1;

  out.box(slabMat, b, cu, y - 0.08, depth / 2, len, 0.16, depth, ['z-']);
  if (lod === 2) {
    out.panel(railMat, b, cu, y + rail / 2, depth, len, rail);
    return;
  }
  // Parapet or rails.
  if (solid) {
    out.box(railMat, b, cu, y + rail / 2, depth - 0.04, len, rail, 0.07);
    for (const k of [-1, 1]) out.box(railMat, b, cu + k * (len / 2 - 0.035), y + rail / 2, depth / 2, 0.07, rail, depth - 0.08);
  } else {
    out.box(railMat, b, cu, y + rail, depth - 0.04, len, 0.08, 0.1);
    for (const k of [-1, 1]) out.box(railMat, b, cu + k * (len / 2 - 0.04), y + rail, depth / 2, 0.08, 0.08, depth - 0.08);
    const spacing = style === 'iron' ? 0.16 : 0.24;
    const n = Math.min(MAX_BALUSTERS, Math.max(2, Math.ceil(len / spacing)));
    const carved = style === 'carved';
    for (let i = 0; i < n; i++) {
      const u = u0 + ((i + 0.5) * len) / n;
      out.box(railMat, b, u, y + rail / 2, depth - 0.04, carved ? 0.16 : style === 'iron' ? 0.03 : 0.11, rail - 0.08, 0.04, ['y-', 'y+', 'z-']);
    }
    // Side balusters as one panel each: cheaper, looks the same from the road.
    for (const k of [-1, 1]) out.box(railMat, b, cu + k * (len / 2 - 0.04), y + rail / 2, depth / 2, 0.03, rail - 0.1, depth - 0.12, ['y-', 'y+']);
  }
  // Brackets under the slab.
  if (style !== 'concrete') {
    const brackets = Math.min(5, Math.max(2, Math.round(len / 2.2)));
    for (let i = 0; i < brackets; i++) {
      const u = u0 + 0.15 + (i * (len - 0.3)) / (brackets - 1);
      out.beam(style === 'iron' ? mats.metal : mats.timber, at(b, u, y - 0.6, 0.02), at(b, u, y - 0.12, depth * 0.8), 0.09, b.x);
    }
  }
  if (lod === 0 && bool(p, 'flowers', style === 'timber' || style === 'carved')) {
    const boxes = Math.min(3, Math.floor(len / 1.9));
    for (let i = 0; i < boxes; i++) flowerBox(env, { ...b, o: at(b, 0, 0, depth + 0.02) }, u0 + ((i + 0.5) * len) / boxes, y + rail - 0.02, 1.0);
  }
}
