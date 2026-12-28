/**
 * Shared meshes of GPT's chapter 08 model (`src/world/trim.ts`, `entrances.ts`), ported
 * unchanged: the extruded entrance frame (arched or square) and the geranium strip used in
 * flower boxes (octahedron buds: dark and light foliage plus red or pale blooms, vertex colours).
 * Built once per module and shared.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function gateDimensions(style: number): { arch: boolean; radius: number; spring: number; depth: number } {
  const arch = style === 0;
  return { arch, radius: arch ? 0.85 : 0.565, spring: arch ? 1.585 : 2.19, depth: arch ? 0.235 : 0.16 };
}

/** Projecting frame and interior jambs in one mesh, including the curved soffit. */
export function entryFrame(arch: boolean): THREE.BufferGeometry {
  const { radius: r, spring: h, depth } = gateDimensions(arch ? 0 : 1);
  const t = arch ? 0.157 : 0.115;
  const path = new THREE.Shape();
  path.moveTo(-r - t, 0);
  path.lineTo(-r - t, h);
  if (arch) path.absarc(0, h, r + t, Math.PI, 0, true);
  else {
    path.lineTo(-r - t, h + t);
    path.lineTo(r + t, h + t);
  }
  path.lineTo(r + t, 0);
  path.lineTo(r, 0);
  path.lineTo(r, h);
  if (arch) path.absarc(0, h, r, 0, Math.PI, false);
  else path.lineTo(-r, h);
  path.lineTo(-r, 0);
  path.closePath();
  const geo = new THREE.ExtrudeGeometry(path, { depth: depth + 0.085, curveSegments: 10, bevelEnabled: false });
  return geo.translate(0, 0, -depth - 0.012);
}

/** A strip of geraniums 1 m long (x from −0.5 to 0.5), warm (red) or pale blooms. */
export function flowers(warm: boolean): THREE.BufferGeometry {
  const bits: THREE.BufferGeometry[] = [];
  function bud(x: number, y: number, z: number, r: number, color: number, spread: number, turn = 0) {
    const g = new THREE.OctahedronGeometry(1);
    if (turn) g.rotateY(turn);
    g.scale(r * spread, r, r).translate(x, y, z);
    const c = new THREE.Color(color), rgb: number[] = [];
    for (let i = 0; i < g.attributes.position!.count; i++) rgb.push(c.r, c.g, c.b);
    g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    bits.push(g);
  }
  for (let i = 0; i < 13; i++) {
    const x = (i - 6) / 14, y = 0.035 + 0.043 * Math.sin(i * 7.7), z = 0.037 * Math.cos(3 * i);
    // OSW: odd leaf clumps turned a little, so no two clumps (also of neighbouring boxes) share a
    // face plane (z-fighting between the two greens).
    bud(x, y, z, 0.085, i % 2 ? 0x487130 : 0x385628, 1.36, i % 2 ? 0.35 : 0);
    bud(x, y - 0.043, z + 0.047, 0.052, 0x5f843b, 1.7);
    for (let j = 0; j < 2; j++)
      bud(x + 0.035 * j, y + 0.085 - 0.041 * j, z + 0.032 + j * 0.05, 0.034 + 0.012 * Math.cos(i * 4 + j), warm ? (i % 4 ? 0xb6241a : 0xe54b28) : i % 3 ? 0xf2dcc2 : 0xcc5158, 1.24, i % 4 ? 0 : 0.5);
  }
  const merged = mergeGeometries(bits)!;
  bits.forEach((g) => g.dispose());
  return merged;
}
