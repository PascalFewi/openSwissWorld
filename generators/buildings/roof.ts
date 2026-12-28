/**
 * Roof geometry from the roof model: surfaces over the footprint grown by the overhang (the
 * measured roof planes simply continue past the walls, DESIGN-SPEC §3.2), slab thickness with a
 * soffit and fascia, ridge cap, parapets on flat roofs, tower tops, and the roof kit: chimneys,
 * dormers, roof windows, snow guards and gutters.
 */
import * as THREE from 'three';
import type { Catalogue } from '../../core/catalogue.ts';
import type { Lod } from '../../core/generator.ts';
import type { Rng } from '../../core/random.ts';
import type { Materials } from './finish.ts';
import { norm3, standing, type Collector, type P2, type P3 } from './mesh.ts';
import { partParams, num, type PartEnv } from './parts/common.ts';
import { chimneyPart, dormerPart, gutterPart, roofWindowPart, snowGuardPart } from './parts/roof-parts.ts';
import { towerTopPart } from './parts/tower.ts';
import { distanceToRing, offsetRing, pointInPolygon } from './polygon.ts';
import { fromST, heightAt, planeHeight, profile, regionPieces, toST } from './roof-model.ts';
import type { Shell, Wall } from './shell.ts';
import type { BuildingSpec, KitItem } from './spec.ts';

const UPWARD: P3 = [0, 1, 0];

function world(shell: Shell, st: P2, y: number): P3 {
  const [x, z] = fromST(shell.roof, st);
  return [x, y, z];
}

export function overhangOf(spec: BuildingSpec, shell: Shell, rng: Rng, lod: Lod): number {
  if (lod >= 3 || shell.shape === 'none' || shell.shape === 'tower') return 0;
  const o = spec.roof.overhangM;
  const v = typeof o === 'number' ? o : rng.range(o[0], o[1]);
  return shell.shape === 'flat' ? Math.min(v, 0.35) : v;
}

export function buildRoof(out: Collector, env: PartEnv, shell: Shell, walls: Wall[], spec: BuildingSpec, mats: Materials, overhang: number): void {
  const { lod } = env;
  const model = shell.roof;
  if (shell.shape === 'none') return;
  if (shell.shape === 'tower') {
    buildTowerTop(env, shell, spec);
    return;
  }
  const ring = offsetRing(shell.ring, overhang);
  const thick = lod <= 1 && overhang > 0.05 ? spec.roof.thicknessM : 0;
  const soffit = spec.roof.soffit === 'timber' ? mats.timber : mats.plain(spec.roof.soffit, 0.85);
  for (const piece of regionPieces(model, ring)) {
    const contour = piece.poly.map(([s, t]) => new THREE.Vector2(s, t));
    const faces = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const f of faces) {
      const pts = f.map((i) => piece.poly[i]!);
      const tops = pts.map((p) => world(shell, p, planeHeight(piece.plane, p)));
      out.tri(mats.roof, tops[0]!, tops[1]!, tops[2]!, UPWARD);
      if (thick > 0) {
        const lows = pts.map((p) => world(shell, p, planeHeight(piece.plane, p) - thick));
        out.tri(soffit, lows[0]!, lows[1]!, lows[2]!, [0, -1, 0]);
      }
    }
  }
  // Fascia round the edge of the roof slab.
  if (thick > 0) {
    const fascia = mats.plain(spec.roof.fascia, 0.8);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      const outward: P3 = [-(b[1] - a[1]), 0, b[0] - a[0]];
      const prof = profile(model, a, b);
      for (let j = 0; j + 1 < prof.length; j++) {
        const [t0, h0] = prof[j]!, [t1, h1] = prof[j + 1]!;
        const p0: P2 = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
        const p1: P2 = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
        out.quad(fascia, [p0[0], h0 - thick - 0.04, p0[1]], [p1[0], h1 - thick - 0.04, p1[1]], [p1[0], h1 + 0.02, p1[1]], [p0[0], h0 + 0.02, p0[1]], outward);
      }
    }
  }
  // Ridge cap along the ridge line of gable roofs.
  if (lod === 0 && (shell.shape === 'gable' || shell.shape === 'half-hip') && model.ridge - model.eave > 0.5) {
    const tc = (model.t0 + model.t1) / 2;
    const st = ring.map((p) => toST(model, p));
    const s0 = Math.min(...st.map((p) => p[0])), s1 = Math.max(...st.map((p) => p[0]));
    const inset = shell.shape === 'half-hip' ? (model.t1 - model.t0) * 0.19 : 0;
    const a = world(shell, [s0 + inset, tc], model.ridge + 0.05), b = world(shell, [s1 - inset, tc], model.ridge + 0.05);
    if (pointInPolygon(fromST(model, [(s0 + s1) / 2, tc]), shell.ring)) out.beam(mats.roof, a, b, 0.2, UPWARD);
  }
  // Parapet round flat roofs.
  if (shell.shape === 'flat' && spec.roof.parapetM > 0 && lod <= 2)
    for (const w of walls) out.box(mats.wall, w.basis, w.len / 2, w.topMin + spec.roof.parapetM / 2, -0.12, w.len + 0.24, spec.roof.parapetM, 0.24, lod <= 1 ? ['y-'] : ['y-', 'z-']);
}

function buildTowerTop(env: PartEnv, shell: Shell, spec: BuildingSpec): void {
  const m = shell.roof;
  const centre = fromST(m, [(m.s0 + m.s1) / 2, (m.t0 + m.t1) / 2]);
  const a = Math.min(m.s1 - m.s0, m.t1 - m.t0) / 2;
  const h = shell.measured ? shell.ridge - shell.eave : Math.max(0, spec.preview.riseM);
  const heading = Math.atan2(m.across[1], m.across[0]);
  const params = { top: spec.roof.top ?? 'spire', cross: spec.roof.cross };
  const b = standing(centre[0], 0, centre[1], heading);
  towerTopPart(env, h < 1 ? { ...params, top: 'flat' } : params, b, a, shell.eave, Math.max(1, h));
}

/** Eave walls: those whose top runs level at the eave under a pitched roof. */
function eaveWalls(shell: Shell, walls: Wall[]): Wall[] {
  if (shell.roof.ridge - shell.roof.eave < 0.5) return [];
  return walls.filter((w) => w.len > 2 && w.topMax - w.topMin < 0.08 && Math.abs(w.topMin - shell.eave) < 0.1 && !w.party);
}

/** Chimneys, dormers, roof windows, snow guards and gutters, from the type's kit list. */
export function buildRoofKit(env: PartEnv, catalogue: Catalogue, shell: Shell, walls: Wall[], spec: BuildingSpec, overhang: number, items: KitItem[]): void {
  const { lod, rng } = env;
  if (lod >= 3 || shell.shape === 'none' || shell.shape === 'tower') return;
  const m = shell.roof;
  const rise = m.ridge - m.eave;
  const hs = (m.t1 - m.t0) / 2, hl = (m.s1 - m.s0) / 2;
  const sc = (m.s0 + m.s1) / 2, tc = (m.t0 + m.t1) / 2;
  const inside = (p: P2, margin: number) => pointInPolygon(p, shell.ring) && distanceToRing(p, shell.ring) >= margin;
  const pitched = rise > 1.2 && shell.shape !== 'shed';

  for (const item of items) {
    const p = partParams(catalogue, item, item.part);
    const element = String(p.element ?? '');
    const count = typeof item.count === 'number' ? item.count : Array.isArray(item.count) ? Math.round(rng.range(item.count[0], item.count[1] + 0.999) - 0.499) : 1;
    if (element === 'chimney') {
      const candidates: P2[] = [[0.3, 0.22], [-0.35, -0.2], [0.05, 0.3], [-0.1, 0.12], [0.4, -0.25]];
      let made = 0;
      for (const [f, g] of candidates) {
        if (made >= count) break;
        const pt = fromST(m, [sc + f * hl, tc + g * hs]);
        if (!inside(pt, 0.8)) continue;
        chimneyPart(env, p, pt[0], pt[1], heightAt(m, pt), Math.atan2(m.across[1], m.across[0]));
        made++;
      }
    } else if ((element === 'dormer' || element === 'roof-window') && pitched && rise >= 2.2) {
      const slope = rise / Math.max(1, hs);
      const per = Math.max(1, count);
      for (const side of [-1, 1] as const) {
        if (side === 1 && !(item.on === 'both' || item.on === 'all')) continue;
        for (let i = 0; i < per; i++) {
          const s = m.s0 + 1.6 + ((i + 0.5) * (m.s1 - m.s0 - 3.2)) / per;
          const depthIn = shell.shape === 'mansard' ? Math.max(0.6, 0.22 * Math.min(hs, hl)) * 0.6 : hs * 0.4;
          const t = side < 0 ? m.t0 + depthIn : m.t1 - depthIn;
          const pt = fromST(m, [s, t]);
          if (!inside(pt, 0.5)) continue;
          const toEave: P2 = [m.across[0] * side, m.across[1] * side];
          const y = heightAt(m, pt);
          if (element === 'dormer') dormerPart(env, p, pt[0], pt[1], y, Math.atan2(toEave[1], toEave[0]), slope);
          else {
            const run = Math.hypot(1, slope);
            const down = norm3([toEave[0] / run, -slope / run, toEave[1] / run]);
            const sideDir: P3 = [m.along[0], 0, m.along[1]];
            const normal = norm3([toEave[0] * slope, 1, toEave[1] * slope]);
            roofWindowPart(env, p, [pt[0], y, pt[1]], down, sideDir, normal);
          }
        }
      }
    } else if (element === 'snow-guard' && pitched) {
      for (const w of eaveWalls(shell, walls)) {
        const inward: P2 = [-w.out[0], -w.out[1]];
        const d = num(p, 'insetM', 0.8);
        const a: P2 = [w.a[0] + w.dir[0] * 0.4 + inward[0] * d, w.a[1] + w.dir[1] * 0.4 + inward[1] * d];
        const b: P2 = [w.b[0] - w.dir[0] * 0.4 + inward[0] * d, w.b[1] - w.dir[1] * 0.4 + inward[1] * d];
        const normal = norm3([w.out[0] * (rise / Math.max(1, hs)), 1, w.out[1] * (rise / Math.max(1, hs))]);
        snowGuardPart(env, [a[0], heightAt(m, a), a[1]], [b[0], heightAt(m, b), b[1]], normal);
      }
    } else if (element === 'gutter' && overhang > 0.1) {
      for (const w of eaveWalls(shell, walls)) {
        const a: P2 = [w.a[0] + w.out[0] * overhang, w.a[1] + w.out[1] * overhang];
        const b: P2 = [w.b[0] + w.out[0] * overhang, w.b[1] + w.out[1] * overhang];
        const pipe: P2 = [w.a[0] + w.out[0] * 0.12 + w.dir[0] * 0.25, w.a[1] + w.out[1] * 0.12 + w.dir[1] * 0.25];
        gutterPart(env, [a[0], heightAt(m, a), a[1]], [b[0], heightAt(m, b), b[1]], [w.out[0], 0, w.out[1]], [pipe[0], heightAt(m, a), pipe[1]]);
      }
    }
  }
}
