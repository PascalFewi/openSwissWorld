/**
 * Showroom helpers for the road structures (bridges, portals, galleries, walls, rockfall
 * protection), ported from GPT chapter 05B `study.js` (entries 42–55): the straight showroom road
 * along z, the stone faces of the river banks, and boxes placed along a path through the shared
 * `Study` instancing (per-instance colours, GPT texture layers).
 */
import * as THREE from 'three';
import type { Path } from './common.ts';
import { GPT, type Study } from './study.ts';

/** GPT `road(z, l)`: the showroom carriageway, a 0.21 m box whose top is at y = 0, along z. */
export function showroomRoad(st: Study, half: number, z0: number, z1: number, colour: string = GPT.A, layer = 6): void {
  st.box(0, -0.105, (z0 + z1) / 2, 2 * half, 0.21, Math.abs(z1 - z0), colour, layer);
}

/**
 * The vertical faces of the river banks at z = ±20 (GPT's grass shader showed rock on steep faces:
 * 0.31, 0.292, 0.266 × the rock layer).
 */
export function bankFaces(st: Study, depth = 8, at = 20): void {
  for (const k of [-1, 1]) st.box(0, -depth / 2 - 0.06, k * (at - 0.03), 200, depth, 0.05, '#97938c', 10);
}

/** A box centred across the path at s, offset o (left), base at y; `along` × `across` × `high`. */
export function boxAlong(st: Study, path: Path, s: number, o: number, y: number, along: number, across: number, high: number, colour: string | THREE.Color, layer = -1): void {
  const p = path.at(s, o, y + high / 2);
  st.box(p[0], p[1], p[2], along, high, across, colour, layer, path.yaw(s));
}

/** GPT `tint(c, a)`: a colour scaled by 1 − a/2 … 1 + a/2 (linear, as three.js scales colours). */
export function tint(st: Study, colour: string, a = 0.25): THREE.Color {
  return new THREE.Color(colour).multiplyScalar(1 - a / 2 + st.rand() * a);
}
