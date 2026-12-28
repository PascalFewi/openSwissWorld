/**
 * Power lines.
 *
 * Kind `power-support`: one pylon or pole. `structure: lattice` builds a steel lattice tower
 * (legs, X bracing, truss cross-arms, earth-wire peaks, suspension insulators); `structure:
 * pole` a timber or concrete pole with a cross-arm and pin insulators. The wires attach at
 * points computed from the same parameters (`attachPoints`), so lines and supports always fit.
 * Local frame: the line runs along Z, cross-arms along X.
 *
 * Kind `power-line` (anchor: line): supports every `spanM` along the mapped line, turned to the
 * line, and sagging wires between them (parabolic approximation of the catenary). Without a
 * mapped line, the showroom line is `previewScale` times the default 80 m curve.
 */
import * as THREE from 'three';
import type { Built, Generator, Lod } from '../../core/generator.ts';
import { along, defaultAnchor, lineLength, MeshBatch } from '../../core/geometry.ts';
import type { Entry } from '../../core/catalogue.ts';
import { seedFor } from '../../core/random.ts';
import { box, colourOf, list, num, obj, paint, rod, str, v3, type Params } from './kit.ts';

interface Arm {
  heightM: number;
  phases: number[];
  depthM: number;
}

function armsOf(entry: Params): Arm[] {
  return list<Params>(entry.arms).map((a) => ({ heightM: num(a.heightM, 10), phases: list<number>(a.phases).map((x) => num(x, 0)), depthM: num(a.depthM, 2) }));
}

/** Wire attachment points [x, y] of a support, and whether each is an earth wire. */
export function attachPoints(entry: Params): Array<{ x: number; y: number; earth: boolean }> {
  const ins = obj(entry.insulator);
  const len = num(ins.lengthM, str(entry.structure, 'pole') === 'lattice' ? 3 : 0.25);
  const hanging = str(ins.style, str(entry.structure, 'pole') === 'lattice' ? 'suspension' : 'pin') === 'suspension';
  const out: Array<{ x: number; y: number; earth: boolean }> = [];
  for (const arm of armsOf(entry)) for (const x of arm.phases) out.push({ x, y: hanging ? arm.heightM - len : arm.heightM + len, earth: false });
  for (const p of list<Params>(entry.peaks)) out.push({ x: num(p.x, 0), y: num(p.heightM, num(entry.heightM, 40)), earth: true });
  return out;
}

/** Half-width of a lattice tower at height y. */
function towerHalfWidth(entry: Params, y: number): number {
  const H = num(entry.heightM, 45);
  const w0 = num(entry.baseHalfWidthM, 4), waist = obj(entry.waist);
  const hw = num(waist.heightM, H * 0.6), w1 = num(waist.halfWidthM, w0 * 0.35), w2 = num(entry.topHalfWidthM, w1 * 0.7);
  if (y <= hw) return w0 + (w1 - w0) * (y / hw);
  return w1 + (w2 - w1) * Math.min(1, (y - hw) / Math.max(0.1, H - hw));
}

function buildLattice(entry: Params, batch: MeshBatch, steel: THREE.Material, insulator: THREE.Material, lod: Lod): void {
  const H = num(entry.heightM, 45);
  const arms = armsOf(entry);
  const top = Math.max(H, ...arms.map((a) => a.heightM));
  const w = (y: number) => towerHalfWidth(entry, y);
  const corner = (y: number, cx: number, cz: number) => v3(cx * w(y), y, cz * w(y));
  const legR = num(entry.memberM, 0.14);
  const corners: Array<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

  if (lod === 3) {
    rod(batch, steel, v3(0, 0, 0), v3(0, H, 0), w(0) * 0.8, w(H) * 0.8, 4, false);
    for (const a of arms) box(batch, steel, v3(Math.max(...a.phases.map(Math.abs)) * 2, 0.6, 0.6), v3(0, a.heightM, 0));
    return;
  }
  const sides = lod === 0 ? 4 : 3;
  // Legs, with a kink at the waist.
  const levels = [0, num(obj(entry.waist).heightM, H * 0.6), top];
  for (const [cx, cz] of corners) for (let i = 0; i < 2; i++) rod(batch, steel, corner(levels[i]!, cx, cz), corner(levels[i + 1]!, cx, cz), legR, legR * 0.8, sides, false);
  // Bracing panels on the four faces.
  const panels = Math.max(3, Math.round(top / (lod === 0 ? 3.2 : 6.4)));
  if (lod <= 1) {
    for (let j = 0; j < panels; j++) {
      const y0 = (top * j) / panels, y1 = (top * (j + 1)) / panels;
      for (let f = 0; f < 4; f++) {
        const [ax, az] = corners[f]!, [bx, bz] = corners[(f + 1) % 4]!;
        rod(batch, steel, corner(y0, ax, az), corner(y1, bx, bz), legR * 0.35, legR * 0.35, 3, false);
        if (lod === 0) rod(batch, steel, corner(y0, bx, bz), corner(y1, ax, az), legR * 0.35, legR * 0.35, 3, false);
        if (lod === 0 || j % 2 === 0) rod(batch, steel, corner(y1, ax, az), corner(y1, bx, bz), legR * 0.4, legR * 0.4, 3, false);
      }
    }
  }
  // Cross-arms: a truss (two bottom chords, one top chord, diagonals) to the outermost phase.
  for (const a of arms) {
    const reach = Math.max(...a.phases.map(Math.abs), w(a.heightM) + 0.5);
    for (const sx of [-1, 1]) {
      const root = w(a.heightM);
      if (lod === 2) {
        box(batch, steel, v3(reach - root, 0.5, 0.5), v3(sx * (root + reach) / 2, a.heightM, 0));
        continue;
      }
      const tip = v3(sx * reach, a.heightM, 0);
      for (const cz of [-1, 1]) rod(batch, steel, v3(sx * root, a.heightM, cz * root), tip, legR * 0.6, legR * 0.4, sides, false);
      const topRoot = v3(sx * w(a.heightM + a.depthM), a.heightM + a.depthM, 0);
      rod(batch, steel, topRoot, tip, legR * 0.5, legR * 0.4, sides, false);
      if (lod === 0) {
        const n = Math.max(2, Math.round((reach - root) / 2));
        for (let i = 1; i < n; i++) {
          const t = i / n;
          const b = v3(sx * (root + (reach - root) * t), a.heightM, 0);
          const u = topRoot.clone().lerp(tip, t);
          rod(batch, steel, b, u, legR * 0.25, legR * 0.25, 3, false);
        }
      }
    }
  }
  // Earth-wire peaks.
  for (const p of list<Params>(entry.peaks)) {
    const px = num(p.x, 0), py = num(p.heightM, H);
    if (py <= top + 0.01 && Math.abs(px) < 0.01) continue;
    rod(batch, steel, v3(Math.sign(px) * w(top), top, 0), v3(px, py, 0), legR * 0.6, legR * 0.4, sides, false);
    if (Math.abs(px) > 0.01) rod(batch, steel, v3(-Math.sign(px) * w(top) * 0.5, top, 0), v3(px, py, 0), legR * 0.4, legR * 0.3, 3, false);
  }
  // Suspension insulator strings.
  if (lod === 0) {
    const ins = num(obj(entry.insulator).lengthM, 3);
    for (const a of arms) for (const x of a.phases) rod(batch, insulator, v3(x, a.heightM, 0), v3(x, a.heightM - ins, 0), 0.13, 0.13, 6, true);
  }
}

function buildPole(entry: Params, batch: MeshBatch, pole: THREE.Material, arm: THREE.Material, insulator: THREE.Material, lod: Lod): void {
  const H = num(entry.heightM, 11);
  const p = obj(entry.pole);
  const r0 = num(p.radiusBottomM, 0.15), r1 = num(p.radiusTopM, 0.11);
  const sides = [10, 6, 4, 3][lod]!;
  rod(batch, pole, v3(0, 0, 0), v3(0, H, 0), r0, r1, sides, lod < 3);
  if (lod === 3) return;
  const ins = obj(entry.insulator);
  const insLen = num(ins.lengthM, 0.25);
  for (const a of armsOf(entry)) {
    const reach = Math.max(0.3, ...a.phases.map(Math.abs)) + 0.15;
    if (a.phases.some((x) => Math.abs(x) > 0.05)) box(batch, arm, v3(reach * 2, 0.1, 0.1), v3(0, a.heightM - 0.05, 0));
    if (lod === 0 && entry.braces === true && reach > 0.5) {
      for (const sx of [-1, 1]) rod(batch, arm, v3(0, a.heightM - 0.7, 0), v3(sx * reach * 0.6, a.heightM - 0.1, 0), 0.02, 0.02, 4, false);
    }
    if (lod <= 1) for (const x of a.phases) rod(batch, insulator, v3(x, a.heightM, 0), v3(x, a.heightM + insLen, 0), 0.045, 0.03, lod === 0 ? 6 : 4);
  }
  // A pole-mounted transformer, as on rural medium-voltage lines.
  const tr = obj(entry.transformer);
  if (Object.keys(tr).length && lod <= 2) {
    const h = num(tr.heightM, H * 0.55);
    box(batch, arm, v3(0.7, 0.9, 0.55), v3(0, h, -0.4));
    if (lod === 0) rod(batch, insulator, v3(0, h + 0.45, -0.4), v3(0, h + 0.75, -0.4), 0.04, 0.03, 6);
  }
}

export const powerSupport: Generator = {
  kind: 'power-support',
  build(entry, ctx): Built {
    const batch = new MeshBatch();
    const insulator = paint(ctx, colourOf(ctx, obj(entry.insulator).colour, 'insulator', '#c9c4b6'), 0.35);
    const H = num(entry.heightM, 12);
    let width = 1;
    if (str(entry.structure, 'pole') === 'lattice') {
      const steel = paint(ctx, colourOf(ctx, entry.colour, 'steel', '#8c9496'), 0.55, 0.4);
      buildLattice(entry, batch, steel, insulator, ctx.lod);
      width = 2 * Math.max(num(entry.baseHalfWidthM, 4), ...armsOf(entry).flatMap((a) => a.phases.map(Math.abs)));
    } else {
      const p = obj(entry.pole);
      const material = str(p.material, 'timber');
      const tint = colourOf(ctx, p.colour, 'pole', material === 'timber' ? '#6b5341' : '#a8a7a0');
      const pole = material === 'timber' ? ctx.materials.surface('materials/timber/planks', { tint, scale: 0.6 }) : ctx.materials.surface('materials/wall/plaster', { tint, scale: 0.8 });
      const arm = paint(ctx, colourOf(ctx, obj(entry.arm).colour, 'arm', '#6f7577'), 0.6, 0.3);
      buildPole(entry, batch, pole, arm, insulator, ctx.lod);
      width = 2 * Math.max(0.5, ...armsOf(entry).flatMap((a) => a.phases.map(Math.abs)));
    }
    return { object: batch.build(entry.id), size: { width, depth: width * 0.5, height: H } };
  },
};

/** Points of a sagging wire between two attachment points. */
function sagPoints(a: THREE.Vector3, b: THREE.Vector3, sag: number, segments: number): THREE.Vector3[] {
  return Array.from({ length: segments + 1 }, (_, i) => {
    const t = i / segments;
    return a.clone().lerp(b, t).add(v3(0, -4 * sag * t * (1 - t), 0));
  });
}

export const powerLine: Generator = {
  kind: 'power-line',
  anchor: 'line',
  build(entry, ctx): Built {
    const anchor = ctx.anchor?.type === 'line' || ctx.anchor?.type === 'path' ? ctx.anchor : defaultAnchor('line', num(entry.previewScale, 1));
    if (anchor.type !== 'line' && anchor.type !== 'path') throw new Error('power-line needs a line anchor');
    const points = anchor.points;
    const total = lineLength(points);
    const spans = Math.max(1, Math.round(total / num(entry.spanM, 200)));
    const supportId = str(entry.support, 'assets/utilities/power-pole-wood');
    const supportEntry: Entry | undefined = ctx.catalogue.entries.get(supportId);
    const attach = supportEntry ? attachPoints(supportEntry) : [{ x: 0, y: 10, earth: false }];
    const group = new THREE.Group();
    group.name = entry.id;

    // Supports, each turned so its cross-arms are square to the line.
    const stations = Array.from({ length: spans + 1 }, (_, i) => {
      const s = (total * i) / spans;
      const here = along(points, s);
      const before = along(points, Math.max(0, s - 1)), after = along(points, Math.min(total, s + 1));
      const dir = new THREE.Vector2(after.p[0] - before.p[0], after.p[1] - before.p[1]).normalize();
      if (!Number.isFinite(dir.x)) dir.set(here.dir[0], here.dir[1]);
      const yaw = Math.atan2(dir.x, dir.y);
      return { x: here.p[0], z: here.p[1], yaw, across: v3(Math.cos(yaw), 0, -Math.sin(yaw)) };
    });
    stations.forEach((st, i) => {
      const built = ctx.build(supportId, { seed: seedFor(ctx.seed, `support${i}`) });
      built.object.position.set(st.x, 0, st.z);
      built.object.rotation.y = st.yaw;
      group.add(built.object);
    });

    // Wires.
    const wire = obj(entry.wire);
    const segments = [12, 6, 3, 0][ctx.lod]!;
    if (segments > 0) {
      const batch = new MeshBatch();
      const mWire = paint(ctx, colourOf(ctx, wire.colour, 'wire', '#4f5557'), 0.5, 0.6);
      const radius = num(wire.radiusM, 0.025) * (ctx.lod >= 2 ? 1.6 : 1);
      const sagRatio = num(entry.sagRatio, 0.03);
      const bundle = Math.max(1, Math.round(num(wire.bundle, 1)));
      const spacing = num(wire.bundleSpacingM, 0.4);
      const sides = ctx.lod === 0 ? 4 : 3;
      for (let i = 0; i < spans; i++) {
        const a = stations[i]!, b = stations[i + 1]!;
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        for (const p of attach) {
          const offsets = p.earth || ctx.lod >= 2 ? [0] : Array.from({ length: bundle }, (_, k) => (k - (bundle - 1) / 2) * spacing);
          for (const o of offsets) {
            const pa = v3(a.x, p.y, a.z).addScaledVector(a.across, p.x + o);
            const pb = v3(b.x, p.y, b.z).addScaledVector(b.across, p.x + o);
            const pts = sagPoints(pa, pb, len * sagRatio * (p.earth ? 0.85 : 1), segments);
            for (let k = 0; k < segments; k++) rod(batch, mWire, pts[k]!, pts[k + 1]!, radius, radius, sides, false);
          }
        }
      }
      group.add(batch.build('wires', false));
    }
    const box3 = new THREE.Box3().setFromObject(group);
    return { object: group, size: { width: box3.max.x - box3.min.x, depth: box3.max.z - box3.min.z, height: box3.max.y - box3.min.y } };
  },
};
