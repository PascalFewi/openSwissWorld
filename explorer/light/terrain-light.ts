/**
 * Light of the terrain at area scale, baked on the CPU from the height grid (swissALTI3D, 2 m):
 * - sun-shadow height: the height a point must exceed to see the sun, so mountains shade the
 *   valley however far the shadow map reaches. S(p) = max(h(p), S(p + Δu) − Δ·tan(elevation)),
 *   one sweep over the grid from the sun's side (u: towards the sun); the linear interpolation
 *   between neighbours of the previous row softens the edge with distance, about as much as the
 *   sun's disc does;
 * - the same over a surface model: the terrain raised by the placed trees (crown by height and
 *   leaf type) and buildings (footprint, eave and ridge), so forests and villages cast soft
 *   shadows beyond the reach of the shadow map. The shader reads it a few metres towards the sun
 *   (so an object does not shade itself) and only outside the shadow map;
 * - sky view: the share of the sky a point sees over the surrounding terrain (16 directions,
 *   horizons from 8 m to 1 km, counted above the horizontal and the local slope, so a plain
 *   slope is not occluded); valleys and gullies get less sky light than ridges.
 * - canopy depth: the surface model averaged over about 22 m; a point well below it (forest
 *   floor, lower crowns inside a forest, the foot of a wall in a narrow street) gets less of the
 *   indirect light, a coarse ambient occlusion at the scale of trees and houses.
 * The texture (RGBA32F, one texel per grid point): r terrain shadow height, g mean surface
 * height, b sky view, a shadow height of terrain and objects.
 * General: no per-area values; the area's own heights and placements are the only input.
 */
import * as THREE from 'three';
import type { Placement } from '../../world/format.ts';
import type { Heightfield } from '../terrain.ts';

const DIRS = 16;
const REACH = [8, 16, 32, 64, 128, 256, 512, 1024];

export class TerrainLight {
  readonly texture: THREE.DataTexture;
  private data: Float32Array;
  private field: Heightfield;
  /** Terrain raised by the objects (surface model), or null. */
  private surface: Float32Array | null = null;
  bakeMs = { shadow: 0, sky: 0, surface: 0 };

  constructor(field: Heightfield) {
    this.field = field;
    this.data = new Float32Array(field.cols * field.rows * 4);
    for (let i = 0; i < field.h.length; i++) {
      this.data[i * 4] = field.h[i]!;
      this.data[i * 4 + 1] = field.h[i]!;
      this.data[i * 4 + 2] = 1;
      this.data[i * 4 + 3] = field.h[i]!;
    }
    this.texture = new THREE.DataTexture(this.data, field.cols, field.rows, THREE.RGBAFormat, THREE.FloatType);
    this.texture.magFilter = this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.flipY = false;
    const t0 = performance.now();
    this.bakeSky();
    this.bakeMs.sky = performance.now() - t0;
    this.texture.needsUpdate = true;
  }

  /** Grid uniform: half size, step, columns, rows. */
  grid(): THREE.Vector4 {
    return new THREE.Vector4(this.field.half, this.field.step, this.field.cols, this.field.rows);
  }

  /** The surface model from the placed trees and buildings (call bakeShadow afterwards). */
  setObjects(placements: Placement[]): void {
    const t0 = performance.now();
    const f = this.field;
    const s = Float32Array.from(f.h);
    const raise = (x: number, z: number, y: number) => {
      const c = Math.round((x + f.half) / f.step), r = Math.round((z + f.half) / f.step);
      if (c < 0 || r < 0 || c >= f.cols || r >= f.rows) return;
      const i = r * f.cols + c;
      if (y > s[i]!) s[i] = y;
    };
    for (const p of placements) {
      if (p.domain === 'trees') {
        const h = Number(p.inputs.heightM) || 0;
        if (h < 2) continue;
        const conifer = p.inputs.leaf === 'conifer';
        // Crown: a cone over the upper three quarters (conifers) or an ellipsoid (broadleaf).
        const R = h * (conifer ? 0.17 : 0.28), base = p.at[1];
        const cells = Math.ceil(R / f.step);
        const c0 = Math.round((p.at[0] + f.half) / f.step), r0 = Math.round((p.at[2] + f.half) / f.step);
        for (let dr = -cells; dr <= cells; dr++) {
          for (let dc = -cells; dc <= cells; dc++) {
            const x = -f.half + (c0 + dc) * f.step, z = -f.half + (r0 + dr) * f.step;
            const d = Math.hypot(x - p.at[0], z - p.at[2]) / R;
            if (d > 1) continue;
            raise(x, z, base + (conifer ? h * (1 - 0.75 * d) : h * (0.6 + 0.4 * Math.sqrt(1 - d * d))));
          }
        }
      } else if (p.domain === 'buildings' && p.anchor?.type === 'building') {
        const a = p.anchor as { footprint: Array<[number, number]>; eaveM?: number; ridgeM?: number };
        const fp = a.footprint;
        if (!fp || fp.length < 3) continue;
        const top = p.at[1] + ((a.eaveM ?? 6) + (a.ridgeM ?? a.eaveM ?? 6)) / 2;
        const cs = Math.cos(p.yaw || 0), sn = Math.sin(p.yaw || 0);
        const pts = fp.map(([x, z]) => [p.at[0] + x * cs + z * sn, p.at[2] - x * sn + z * cs] as const);
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (const [x, z] of pts) {
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
        }
        for (let z = Math.ceil((z0 + f.half) / f.step) * f.step - f.half; z <= z1; z += f.step) {
          for (let x = Math.ceil((x0 + f.half) / f.step) * f.step - f.half; x <= x1; x += f.step) {
            let inside = false;
            for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
              const [xi, zi] = pts[i]!, [xj, zj] = pts[j]!;
              if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
            }
            if (inside) raise(x, z, top);
          }
        }
      }
    }
    this.surface = s;
    // The surface model averaged over about 22 m (a box, separable): how deep a point lies under
    // the canopy and roofs around it, the occlusion of forests and streets (wide enough that the
    // middle of a street between five-storey houses still counts as in the street).
    const tmp = new Float32Array(s.length), avg = new Float32Array(s.length);
    const R = Math.max(1, Math.round(11 / f.step));
    for (let r = 0; r < f.rows; r++) {
      for (let c = 0; c < f.cols; c++) {
        let sum = 0, n = 0;
        for (let k = Math.max(0, c - R); k <= Math.min(f.cols - 1, c + R); k++, n++) sum += s[r * f.cols + k]!;
        tmp[r * f.cols + c] = sum / n;
      }
    }
    for (let r = 0; r < f.rows; r++) {
      for (let c = 0; c < f.cols; c++) {
        let sum = 0, n = 0;
        for (let k = Math.max(0, r - R); k <= Math.min(f.rows - 1, r + R); k++, n++) sum += tmp[k * f.cols + c]!;
        avg[r * f.cols + c] = sum / n;
      }
    }
    for (let i = 0; i < s.length; i++) this.data[i * 4 + 1] = avg[i]!;
    this.texture.needsUpdate = true;
    this.bakeMs.surface = performance.now() - t0;
  }

  /** Sun-shadow heights for a direction towards the sun (world, y up). */
  bakeShadow(sun: THREE.Vector3): void {
    const t0 = performance.now();
    const f = this.field, d = this.data;
    const terrain = this.sweep(f.h, sun);
    const surface = this.surface ? this.sweep(this.surface, sun) : terrain;
    for (let i = 0; i < f.h.length; i++) {
      d[i * 4] = terrain[i]!;
      d[i * 4 + 3] = surface[i]!;
    }
    this.texture.needsUpdate = true;
    this.bakeMs.shadow = performance.now() - t0;
  }

  /** Shadow heights over the heights h (grid of the field). */
  private sweep(h: Float32Array, sun: THREE.Vector3): Float32Array {
    const { cols, rows, step } = this.field;
    const S = new Float32Array(h.length);
    const horiz = Math.hypot(sun.x, sun.z);
    if (sun.y <= 0.01) {
      // Sun at or below the horizon: everything in shadow.
      for (let i = 0; i < h.length; i++) S[i] = h[i]! + 1e4;
      return S;
    }
    if (horiz < 1e-4) {
      S.set(h);
      return S;
    }
    const ux = sun.x / horiz, uz = sun.z / horiz, tanEl = sun.y / horiz;
    const majorX = Math.abs(ux) >= Math.abs(uz);
    // Along the major axis one grid step towards the sun; the minor axis moves by a fraction.
    const m = majorX ? ux : uz, n = majorX ? uz : ux;
    const sm = Math.sign(m), frac = n / Math.abs(m);
    const drop = (step / Math.abs(m)) * tanEl;
    const lines = majorX ? cols : rows, len = majorX ? rows : cols;
    const at = (line: number, k: number) => (majorX ? k * cols + line : line * cols + k);
    const start = sm > 0 ? lines - 1 : 0;
    for (let k = 0; k < len; k++) S[at(start, k)] = h[at(start, k)]!;
    for (let line = start - sm; line >= 0 && line < lines; line -= sm) {
      const prev = line + sm;
      for (let k = 0; k < len; k++) {
        const own = h[at(line, k)]!;
        const kk = k + frac;
        if (kk < 0 || kk > len - 1) {
          S[at(line, k)] = own;
          continue;
        }
        const k0 = Math.min(len - 2, Math.floor(kk)), fr = kk - k0;
        const up = S[at(prev, k0)]! * (1 - fr) + S[at(prev, k0 + 1)]! * fr - drop;
        S[at(line, k)] = up > own ? up : own;
      }
    }
    return S;
  }

  /** Sky view on a 2× coarser grid, spread back to every grid point. */
  private bakeSky(): void {
    const f = this.field;
    const k = 2;
    const cw = Math.floor((f.cols - 1) / k) + 1, ch = Math.floor((f.rows - 1) / k) + 1;
    const sky = new Float32Array(cw * ch);
    const dirs = Array.from({ length: DIRS }, (_, i) => [Math.cos((i / DIRS) * 2 * Math.PI), Math.sin((i / DIRS) * 2 * Math.PI)] as const);
    const local = 6;
    for (let r = 0; r < ch; r++) {
      for (let c = 0; c < cw; c++) {
        const x = -f.half + c * k * f.step, z = -f.half + r * k * f.step;
        const h0 = f.at(x, z);
        let occluded = 0;
        for (const [dx, dz] of dirs) {
          // The local slope along this direction: terrain only occludes above the tangent plane.
          const slope = (f.at(x + dx * local, z + dz * local) - f.at(x - dx * local, z - dz * local)) / (2 * local);
          let best = -Infinity;
          for (const dist of REACH) {
            const px = x + dx * dist, pz = z + dz * dist;
            if (Math.abs(px) > f.half || Math.abs(pz) > f.half) break;
            const t = (f.at(px, pz) - h0) / dist;
            if (t > best) best = t;
          }
          if (best === -Infinity) continue;
          // Sky hidden by terrain: from the horizontal (below it the environment is ground
          // already) or the tangent plane, whichever is higher, up to the horizon; sin² of each.
          const top = Math.atan(best), bottom = Math.max(0, Math.atan(slope));
          if (top > bottom) occluded += Math.sin(top) ** 2 - Math.sin(bottom) ** 2;
        }
        sky[r * cw + c] = 1 - occluded / DIRS;
      }
    }
    const d = this.data;
    for (let r = 0; r < f.rows; r++) {
      const gr = Math.min(ch - 1.001, r / k), r0 = Math.floor(gr), fr = gr - r0;
      for (let c = 0; c < f.cols; c++) {
        const gc = Math.min(cw - 1.001, c / k), c0 = Math.floor(gc), fc = gc - c0;
        const i = r0 * cw + c0;
        d[(r * f.cols + c) * 4 + 2] = (sky[i]! * (1 - fc) + sky[i + 1]! * fc) * (1 - fr) + (sky[i + cw]! * (1 - fc) + sky[i + cw + 1]! * fc) * fr;
      }
    }
  }

  dispose(): void {
    this.texture.dispose();
  }
}
