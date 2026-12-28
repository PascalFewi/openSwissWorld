/**
 * Utility structures, one generator per kind of thing:
 * - `tower-mast`: antenna masts (lattice or tube) and concrete radio towers, with platforms,
 *   panel antennas, dishes and optional red-and-white aviation bands.
 * - `wind-turbine`: tower, nacelle and a rotor that `update(seconds)` turns at `rpm`.
 * - `solar-field` (anchor: area): rows of tilted panel tables on posts; alpine fields stand
 *   higher and steeper, clear of the snow.
 * - `penstock` (anchor: line): a pressure pipe on saddles with anchor blocks at the bends.
 * - `utility-building`: small service buildings (transformer kiosk, ski-lift hut, border booth,
 *   water intake) from a footprint, a roof form, doors, vents, windows and optional canopy.
 * - `waste-containers`: a recycling station: igloo bottle banks, skips, columns and bins.
 * - `snow-cannon`: a fan gun on a wheeled stand or a tall lance.
 */
import * as THREE from 'three';
import type { BuildContext, Built, Generator } from '../../core/generator.ts';
import { along, defaultAnchor, lineLength, MeshBatch, pointInRing, ringBounds } from '../../core/geometry.ts';
import type { Vec2 } from '../../core/generator.ts';
import { rng, seedFor } from '../../core/random.ts';
import { ball, beam, box, colourOf, list, num, obj, paint, phaseOf, rod, str, v3, type Params } from './kit.ts';

const DEG = Math.PI / 180;

function sizeOf(object: THREE.Object3D): { width: number; depth: number; height: number } {
  const b = new THREE.Box3().setFromObject(object);
  if (b.isEmpty()) return { width: 1, depth: 1, height: 1 };
  return { width: b.max.x - b.min.x, depth: b.max.z - b.min.z, height: b.max.y - b.min.y };
}

// ---------------------------------------------------------------------------------------------
// Masts and towers

export const towerMast: Generator = {
  kind: 'tower-mast',
  build(entry, ctx): Built {
    const lod = ctx.lod;
    const batch = new MeshBatch();
    const H = num(entry.heightM, 30);
    const shaft = str(entry.shaft, 'lattice');
    const r0 = num(entry.baseRadiusM, shaft === 'concrete' ? 4 : 1.2), r1 = num(entry.topRadiusM, r0 * 0.4);
    const mShaft = shaft === 'concrete' ? ctx.materials.surface('materials/wall/plaster', { tint: colourOf(ctx, entry.colour, 'shaft', '#c9c7c0'), scale: 2 }) : paint(ctx, colourOf(ctx, entry.colour, 'shaft', '#8f9799'), 0.55, 0.4);
    const mPanel = paint(ctx, colourOf(ctx, obj(entry.antennas).colour, 'panel', '#d9d9d4'), 0.6);
    const mRed = paint(ctx, '#b9473b', 0.6);
    const radiusAt = (y: number) => r0 + (r1 - r0) * (y / H);

    if (shaft === 'lattice' && lod <= 1) {
      // Three-legged lattice with zig-zag bracing.
      const legs = [0, 1, 2].map((i) => (i / 3) * Math.PI * 2);
      const at = (y: number, a: number) => v3(Math.cos(a) * radiusAt(y), y, Math.sin(a) * radiusAt(y));
      for (const a of legs) rod(batch, mShaft, at(0, a), at(H, a), 0.08, 0.06, lod === 0 ? 4 : 3, false);
      const panels = Math.round(H / (lod === 0 ? 2 : 4));
      for (let j = 0; j < panels; j++) {
        const y0 = (H * j) / panels, y1 = (H * (j + 1)) / panels;
        for (let k = 0; k < 3; k++) rod(batch, mShaft, at(y0, legs[k]!), at(y1, legs[(k + 1) % 3]!), 0.025, 0.025, 3, false);
      }
    } else if (shaft === 'concrete') {
      rod(batch, mShaft, v3(0, 0, 0), v3(0, H, 0), r0, r1, [16, 10, 6, 4][lod]!, lod < 3);
    } else {
      rod(batch, mShaft, v3(0, 0, 0), v3(0, H, 0), shaft === 'lattice' ? r0 * 0.6 : r0, shaft === 'lattice' ? r1 * 0.6 : r1, [10, 6, 4, 3][lod]!, lod < 3);
    }

    // Platforms (radio towers: the operating floors and open galleries).
    for (const p of list<Params>(entry.platforms)) {
      if (lod === 3) break;
      const y = num(p.heightM, H * 0.6), r = num(p.radiusM, radiusAt(y) + 2), t = num(p.thicknessM, 1);
      rod(batch, mShaft, v3(0, y - t, 0), v3(0, y, 0), r, r, [20, 12, 8, 4][lod]!, true);
    }
    // Top mast (antenna spike) with aviation bands.
    const spike = obj(entry.spike);
    if (Object.keys(spike).length) {
      const sh = num(spike.heightM, 20), sr = num(spike.radiusM, 0.6);
      const bands = lod <= 1 && spike.bands === true ? 6 : 1;
      for (let i = 0; i < bands; i++) {
        const a = H + (sh * i) / bands, b = H + (sh * (i + 1)) / bands;
        rod(batch, bands > 1 && i % 2 === 0 ? mRed : mShaft, v3(0, a, 0), v3(0, b, 0), sr * (1 - (0.5 * i) / bands), sr * (1 - (0.5 * (i + 1)) / bands), lod === 0 ? 8 : 4, lod < 3);
      }
    }
    // Antennas: panel antennas in three sectors per level, and microwave dishes.
    const ant = obj(entry.antennas);
    if (lod <= 2) {
      for (const y of list<number>(ant.levels)) {
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + Math.PI / 6;
          const r = radiusAt(num(y, H)) + 0.35;
          box(batch, mPanel, v3(0.3, num(ant.panelM, 1.6), 0.12), v3(Math.cos(a) * r, num(y, H), Math.sin(a) * r), new THREE.Euler(0, -a + Math.PI / 2, 0));
          if (lod === 0) rod(batch, mShaft, v3(Math.cos(a) * (r - 0.35), num(y, H), Math.sin(a) * (r - 0.35)), v3(Math.cos(a) * r, num(y, H), Math.sin(a) * r), 0.03, 0.03, 4, false);
        }
      }
      const dishes = Math.round(num(ant.dishes, 0));
      for (let k = 0; k < dishes && lod <= 1; k++) {
        const y = H * (0.6 + 0.08 * k), a = k * 2.1;
        const c = v3(Math.cos(a) * (radiusAt(y) + 0.4), y, Math.sin(a) * (radiusAt(y) + 0.4));
        const m = new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a + Math.PI / 2, 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0))), v3(1, 1, 1));
        batch.add(new THREE.CylinderGeometry(0.45, 0.45, 0.25, lod === 0 ? 12 : 6), mPanel, m);
      }
    }
    // Equipment cabinet at the foot.
    if (lod <= 1 && entry.cabinet !== false) box(batch, paint(ctx, '#9da39f', 0.7), v3(1.6, 2, 1), v3(r0 + 1.5, 1, 0));
    const object = batch.build(entry.id);
    return { object, size: sizeOf(object) };
  },
};

// ---------------------------------------------------------------------------------------------
// Wind turbine

function bladeGeometry(length: number, chord: number): THREE.BufferGeometry {
  // A thin, tapered blade along +Y, flattened in Z.
  const g = new THREE.CylinderGeometry(chord * 0.12, chord * 0.5, length, 4, 1, false);
  g.scale(1, 1, 0.22);
  g.translate(0, length / 2, 0);
  return g;
}

export const windTurbine: Generator = {
  kind: 'wind-turbine',
  build(entry, ctx): Built {
    const lod = ctx.lod;
    const H = num(entry.hubHeightM, 100), D = num(entry.rotorDiameterM, 90);
    const white = paint(ctx, colourOf(ctx, entry.colour, 'turbine', '#e9ebe8'), 0.45);
    const batch = new MeshBatch();
    rod(batch, white, v3(0, 0, 0), v3(0, H - 1.5, 0), num(entry.baseRadiusM, 2.2), num(entry.topRadiusM, 1.2), [16, 10, 6, 4][lod]!, lod < 3);
    if (lod <= 2) box(batch, white, v3(3.2, 3.4, num(entry.nacelleM, 11)), v3(0, H, 1.8));
    const rotor = new THREE.Group();
    rotor.position.set(0, H, -3.6);
    const rb = new MeshBatch();
    if (lod <= 1) {
      const hub = new THREE.SphereGeometry(1.6, lod === 0 ? 10 : 6, lod === 0 ? 8 : 4);
      hub.scale(1, 1, 1.4);
      rb.add(hub, white);
    }
    const blades = Math.max(1, Math.round(num(entry.blades, 3)));
    for (let i = 0; i < blades; i++) {
      const m = new THREE.Matrix4().makeRotationZ((i / blades) * Math.PI * 2);
      rb.add(bladeGeometry(D / 2, num(entry.chordM, 3.5)), white, m);
    }
    rotor.add(rb.build('rotor'));
    const object = new THREE.Group();
    object.add(batch.build('tower'), rotor);
    const rpm = num(entry.rpm, 12), phase = phaseOf(ctx.seed, 'rotor');
    const turn = (seconds: number) => {
      rotor.rotation.z = phase + seconds * (rpm / 60) * Math.PI * 2;
    };
    turn(0);
    return { object, size: { width: D, depth: 14, height: H + D / 2 }, update: turn };
  },
};

// ---------------------------------------------------------------------------------------------
// Solar fields

/** x intervals of a horizontal line z inside a ring. */
function rowIntervals(ring: Vec2[], z: number): Array<[number, number]> {
  const xs: number[] = [];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if (zi > z !== zj > z) xs.push(xi + ((z - zi) * (xj - xi)) / (zj - zi));
  }
  xs.sort((a, b) => a - b);
  const out: Array<[number, number]> = [];
  for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i]!, xs[i + 1]!]);
  return out;
}

export const solarField: Generator = {
  kind: 'solar-field',
  anchor: 'area',
  build(entry, ctx): Built {
    const lod = ctx.lod;
    const anchor = ctx.anchor?.type === 'area' ? ctx.anchor : defaultAnchor('area', num(entry.previewScale, 1));
    if (anchor.type !== 'area') throw new Error('solar-field needs an area anchor');
    const rows = obj(entry.rows);
    const spacing = num(rows.spacingM, 6), depth = num(rows.panelDepthM, 3.4), tilt = num(rows.tiltDeg, 25) * DEG;
    const lift = num(rows.heightM, 0.6), table = num(rows.tableM, 10), margin = num(entry.marginM, 2);
    const mPanel = paint(ctx, colourOf(ctx, entry.panelColour, 'panel', '#2b3440'), 0.25, 0.3);
    const mFrame = paint(ctx, colourOf(ctx, entry.frameColour, 'frame', '#9aa0a1'), 0.5, 0.5);
    const batch = new MeshBatch();
    const b = ringBounds(anchor.ring);
    // Panels face south (+z): the low edge is the south edge of each table.
    const rise = Math.sin(tilt) * depth, run = Math.cos(tilt) * depth;
    for (let z = b.minZ + margin + run / 2; z <= b.maxZ - margin - run / 2; z += spacing) {
      for (const [x0, x1] of rowIntervals(anchor.ring, z)) {
        const a = x0 + margin, c = x1 - margin;
        if (c - a < 2) continue;
        if (lod >= 2) {
          box(batch, mPanel, v3(c - a, 0.12, depth), v3((a + c) / 2, lift + rise / 2, z), new THREE.Euler(tilt, 0, 0));
          continue;
        }
        const n = Math.max(1, Math.round((c - a) / table));
        const len = (c - a) / n;
        for (let i = 0; i < n; i++) {
          const cx = a + len * (i + 0.5);
          if (!pointInRing([cx, z], anchor.ring)) continue;
          box(batch, mPanel, v3(len - 0.3, 0.06, depth), v3(cx, lift + rise / 2, z), new THREE.Euler(tilt, 0, 0));
          const posts = lod === 0 ? Math.max(2, Math.round(len / 4) + 1) : 2;
          for (let k = 0; k < posts; k++) {
            const px = cx - (len - 0.8) / 2 + ((len - 0.8) * k) / Math.max(1, posts - 1);
            rod(batch, mFrame, v3(px, 0, z + run * 0.4), v3(px, lift + 0.05, z + run * 0.4), 0.05, 0.05, 4, false);
            rod(batch, mFrame, v3(px, 0, z - run * 0.4), v3(px, lift + rise * 0.9, z - run * 0.4), 0.05, 0.05, 4, false);
          }
        }
      }
    }
    const object = batch.build(entry.id);
    return { object, size: sizeOf(object) };
  },
};

// ---------------------------------------------------------------------------------------------
// Penstock

export const penstock: Generator = {
  kind: 'penstock',
  anchor: 'line',
  build(entry, ctx): Built {
    const lod = ctx.lod;
    const anchor = ctx.anchor?.type === 'line' || ctx.anchor?.type === 'path' ? ctx.anchor : defaultAnchor('line', num(entry.previewScale, 1));
    if (anchor.type !== 'line' && anchor.type !== 'path') throw new Error('penstock needs a line anchor');
    const r = num(entry.pipeRadiusM, 0.8), h = num(entry.heightM, 1.2);
    const mPipe = paint(ctx, colourOf(ctx, entry.colour, 'pipe', '#4f5a55'), 0.5, 0.5);
    const mConcrete = ctx.materials.surface('materials/wall/plaster', { tint: '#b3b0a6' });
    const batch = new MeshBatch();
    const total = lineLength(anchor.points);
    const step = [6, 12, 24, 40][lod]!;
    const n = Math.max(1, Math.round(total / step));
    const sides = [12, 8, 6, 4][lod]!;
    const at = (s: number) => {
      const a = along(anchor.points, s);
      return v3(a.p[0], h + r, a.p[1]);
    };
    for (let i = 0; i < n; i++) rod(batch, mPipe, at((total * i) / n), at((total * (i + 1)) / n), r, r, sides, false);
    if (lod <= 1) {
      const every = num(entry.saddleSpacingM, 12);
      for (let s = every / 2; s < total; s += every) {
        const a = along(anchor.points, s);
        box(batch, mConcrete, v3(r * 2.4, h + r * 0.4, 0.8), v3(a.p[0], (h + r * 0.4) / 2, a.p[1]), new THREE.Euler(0, Math.atan2(a.dir[0], a.dir[1]), 0));
      }
      // Anchor blocks at the ends and the bends.
      for (const p of [anchor.points[0]!, ...anchor.points.slice(1, -1).filter((_, i) => i % 4 === 3), anchor.points[anchor.points.length - 1]!]) {
        box(batch, mConcrete, v3(r * 3.4, h + r * 2.4, 3), v3(p[0], (h + r * 2.4) / 2, p[1]));
      }
    }
    const object = batch.build(entry.id);
    return { object, size: sizeOf(object) };
  },
};

// ---------------------------------------------------------------------------------------------
// Small service buildings

function wallMaterial(ctx: BuildContext, spec: Params, salt: string, fallbackColour: string): THREE.Material {
  const id = typeof spec.material === 'string' ? spec.material : null;
  return ctx.materials.surface(id, { tint: colourOf(ctx, spec.colour, salt, fallbackColour), seed: ctx.seed });
}

export const utilityBuilding: Generator = {
  kind: 'utility-building',
  build(entry, ctx): Built {
    const lod = ctx.lod;
    const fp = obj(entry.footprint);
    const W = num(fp.widthM, 2.6), Dp = num(fp.depthM, 2.2), H = num(entry.heightM, 2.6);
    const plinth = num(entry.plinthM, 0);
    const mWall = wallMaterial(ctx, obj(entry.walls), 'walls', '#c8c4b8');
    const roofP = obj(entry.roof);
    const roofForm = str(roofP.form, 'flat');
    const mRoof = wallMaterial(ctx, roofP, 'roof', '#5d6264');
    const batch = new MeshBatch();
    if (plinth > 0 && lod <= 1) box(batch, ctx.materials.surface('materials/stone/masonry', { tint: '#a9a397' }), v3(W + 0.1, plinth, Dp + 0.1), v3(0, plinth / 2, 0));
    box(batch, mWall, v3(W, H, Dp), v3(0, plinth + H / 2, 0));
    const top = plinth + H;
    const over = num(roofP.overhangM, 0.15);
    const pitch = num(roofP.pitchDeg, 30) * DEG;
    if (roofForm === 'flat' || lod === 3) {
      box(batch, mRoof, v3(W + 2 * over, 0.15, Dp + 2 * over), v3(0, top + 0.075, 0));
    } else if (roofForm === 'mono') {
      const rise = Math.tan(pitch) * (Dp + 2 * over);
      const len = Math.hypot(Dp + 2 * over, rise);
      box(batch, mRoof, v3(W + 2 * over, 0.14, len), v3(0, top + rise / 2, 0), new THREE.Euler(-Math.atan2(rise, Dp + 2 * over), 0, 0));
    } else {
      // Gable: ridge along the depth (Z); the front gable faces −Z.
      const half = W / 2 + over, rise = Math.tan(pitch) * (W / 2);
      const len = Math.hypot(half, Math.tan(pitch) * half);
      for (const sx of [-1, 1]) box(batch, mRoof, v3(len, 0.14, Dp + 2 * over), v3((sx * half) / 2, top + rise - (Math.tan(pitch) * half) / 2, 0), new THREE.Euler(0, 0, -sx * pitch));
      // Gable triangles.
      if (lod <= 1) {
        const tri = new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(0, rise)]);
        const g = new THREE.ShapeGeometry(tri);
        for (const z of [-Dp / 2, Dp / 2]) {
          const m = new THREE.Matrix4().makeTranslation(0, top, z).multiply(new THREE.Matrix4().makeRotationY(z < 0 ? Math.PI : 0));
          batch.add(g, mWall, m);
        }
        g.dispose();
      }
    }
    if (lod <= 1) {
      // Doors, windows and vents as shallow boxes on the faces.
      const face = (name: string, offset: number, y: number, w: number, h: number, mat: THREE.Material) => {
        const d = 0.05;
        const pos: Record<string, [THREE.Vector3, THREE.Vector3]> = {
          front: [v3(offset, y, -Dp / 2 - d / 2), v3(w, h, d)],
          back: [v3(offset, y, Dp / 2 + d / 2), v3(w, h, d)],
          left: [v3(-W / 2 - d / 2, y, offset), v3(d, h, w)],
          right: [v3(W / 2 + d / 2, y, offset), v3(d, h, w)],
        };
        const [c, s] = pos[name] ?? pos.front!;
        box(batch, mat, s, c);
      };
      for (const d of list<Params>(entry.doors)) {
        const h = num(d.heightM, 2.1);
        face(str(d.face, 'front'), num(d.offsetM, 0), plinth + h / 2, num(d.widthM, 1), h, paint(ctx, colourOf(ctx, d.colour, 'door', '#6d7372'), 0.6, 0.2));
      }
      const mGlass = paint(ctx, '#3e4c55', 0.2, 0.1);
      for (const w of list<Params>(entry.windows)) {
        const h = num(w.heightM, 0.9);
        face(str(w.face, 'front'), num(w.offsetM, 0), plinth + num(w.sillM, 1) + h / 2, num(w.widthM, 0.9), h, mGlass);
      }
      for (const v of list<Params>(entry.vents)) {
        const h = num(v.heightM, 0.5);
        face(str(v.face, 'front'), num(v.offsetM, 0), plinth + num(v.atM, H - 0.5), num(v.widthM, 0.8), h, paint(ctx, colourOf(ctx, v.colour, 'vent', '#7b8280'), 0.6, 0.3));
      }
    }
    // Canopy on columns (border crossings, fuel stations).
    const canopy = obj(entry.canopy);
    if (Object.keys(canopy).length) {
      const cw = num(canopy.widthM, 12), cd = num(canopy.depthM, 9), ch = num(canopy.heightM, 5), cz = num(canopy.offsetZM, 0);
      const mCanopy = paint(ctx, colourOf(ctx, canopy.colour, 'canopy', '#dcdcd6'), 0.6);
      box(batch, mCanopy, v3(cw, 0.6, cd), v3(0, ch + 0.3, cz));
      if (lod <= 2) for (const sx of [-1, 1]) for (const sz of [-1, 1]) rod(batch, mCanopy, v3((sx * cw) / 2.6, 0, cz + (sz * cd) / 2.6), v3((sx * cw) / 2.6, ch, cz + (sz * cd) / 2.6), 0.2, 0.2, lod === 0 ? 8 : 4, false);
    }
    // Barrier boom (border crossings): red and white.
    const boom = obj(entry.barrier);
    if (Object.keys(boom).length && lod <= 1) {
      const len = num(boom.lengthM, 5), x = num(boom.xM, W / 2 + 0.8), z = num(boom.zM, -Dp / 2 - 1);
      box(batch, paint(ctx, '#d6d6d0', 0.6), v3(0.35, 1, 0.35), v3(x, 0.5, z));
      const stripes = lod === 0 ? 6 : 1;
      for (let i = 0; i < stripes; i++) {
        const mat = paint(ctx, i % 2 === 0 || stripes === 1 ? '#b44a3e' : '#ecebe6', 0.6);
        box(batch, mat, v3(len / stripes, 0.1, 0.1), v3(x + 0.2 + (len * (i + 0.5)) / stripes, 0.95, z));
      }
    }
    // Grate in front (water intakes): a dark steel grid over a channel.
    const grate = obj(entry.grate);
    if (Object.keys(grate).length && lod <= 2) {
      box(batch, paint(ctx, '#3d4241', 0.5, 0.5), v3(num(grate.widthM, 3), 0.12, num(grate.depthM, 1.5)), v3(0, 0.06, -Dp / 2 - num(grate.depthM, 1.5) / 2 - 0.3));
    }
    const object = batch.build(entry.id);
    return { object, size: sizeOf(object) };
  },
};

// ---------------------------------------------------------------------------------------------
// Recycling station

export const wasteContainers: Generator = {
  kind: 'waste-containers',
  build(entry, ctx): Built {
    const lod = ctx.lod;
    const batch = new MeshBatch();
    const gap = num(entry.gapM, 0.5);
    const items = list<Params>(entry.items).flatMap((it, i) => Array.from({ length: Math.max(1, Math.round(num(it.count, 1))) }, (_, k): Params => ({ ...it, key: `${i}-${k}` })));
    const widthOf = (type: string) => ({ igloo: 1.7, skip: 3.2, column: 1.1, bin: 0.65 })[type] ?? 1.5;
    const total = items.reduce((s, it) => s + widthOf(str(it.type, 'igloo')) + gap, -gap);
    const pad = obj(entry.paving);
    if (Object.keys(pad).length) box(batch, ctx.materials.surface('materials/road/asphalt', { tint: '#8d8c88', projection: 'top' }), v3(Math.max(total + 2, num(pad.widthM, 0)), 0.08, num(pad.depthM, 4)), v3(0, 0.04, 0));
    let x = -total / 2;
    const segs = [14, 8, 6, 4][lod]!;
    for (const it of items) {
      const type = str(it.type, 'igloo');
      const w = widthOf(type);
      const cx = x + w / 2;
      const mat = paint(ctx, colourOf(ctx, it.colours, `item${it.key}`, '#4c6b4e'), 0.6, 0.1);
      if (type === 'igloo') {
        // Bell-shaped bottle bank with a round hatch.
        rod(batch, mat, v3(cx, 0, 0), v3(cx, 1.2, 0), 0.85, 0.75, segs, false);
        if (lod <= 2) {
          const dome = new THREE.SphereGeometry(0.75, segs, Math.max(2, segs / 3), 0, Math.PI * 2, 0, Math.PI / 2);
          batch.add(dome, mat, new THREE.Matrix4().makeTranslation(cx, 1.2, 0));
          if (lod === 0) rod(batch, paint(ctx, '#2f3332', 0.6), v3(cx, 1.6, -0.55), v3(cx, 1.58, -0.75), 0.14, 0.14, 8, true);
        }
      } else if (type === 'skip') {
        const m = new THREE.Matrix4().makeTranslation(cx, 0.75, 0);
        const g = new THREE.CylinderGeometry(1.15, 0.85, 1.4, 4, 1, false).rotateY(Math.PI / 4);
        g.scale(w / 2.3, 1, 0.95);
        batch.add(g, mat, m);
        if (lod <= 1) box(batch, paint(ctx, '#3a3e3d', 0.6, 0.3), v3(w * 0.95, 0.08, 1.9), v3(cx, 1.5, 0));
      } else if (type === 'column') {
        rod(batch, mat, v3(cx, 0, 0), v3(cx, 1.3, 0), 0.5, 0.5, segs, true);
        if (lod <= 1) rod(batch, paint(ctx, '#2f3332', 0.6), v3(cx, 1.3, 0), v3(cx, 1.45, 0), 0.28, 0.22, segs, true);
      } else {
        box(batch, mat, v3(0.58, 1.0, 0.72), v3(cx, 0.5, 0));
        if (lod <= 1) box(batch, mat, v3(0.62, 0.06, 0.78), v3(cx, 1.03, 0));
      }
      x += w + gap;
    }
    const object = batch.build(entry.id);
    return { object, size: sizeOf(object) };
  },
};

// ---------------------------------------------------------------------------------------------
// Snow-making

export const snowCannon: Generator = {
  kind: 'snow-cannon',
  build(entry, ctx): Built {
    const lod = ctx.lod;
    const batch = new MeshBatch();
    const body = paint(ctx, colourOf(ctx, entry.colour, 'body', '#e2e0d8'), 0.55);
    const steel = paint(ctx, '#7f8688', 0.5, 0.5);
    const r = rng(seedFor(ctx.seed, 'aim'));
    const yaw = r.range(-0.6, 0.6);
    const segs = [14, 8, 6, 4][lod]!;
    if (str(entry.form, 'fan') === 'lance') {
      const H = num(entry.heightM, 8);
      rod(batch, steel, v3(0, 0, 0), v3(0, 1.2, 0), 0.25, 0.2, segs, true);
      const tip = v3(Math.sin(yaw) * H * 0.45, H, -Math.cos(yaw) * H * 0.45);
      rod(batch, body, v3(0, 1.2, 0), tip, 0.08, 0.06, Math.max(3, segs / 2), lod < 3);
      if (lod <= 1) ball(batch, steel, tip, 0.18, 6, 4);
    } else {
      // Fan gun: a drum on a yoke over a tower or a wheeled chassis.
      const tower = num(entry.towerM, 0);
      const base = tower > 0 ? tower : 1.1;
      if (tower > 0) rod(batch, steel, v3(0, 0, 0), v3(0, tower, 0), 0.18, 0.15, segs, false);
      else if (lod <= 2) {
        box(batch, steel, v3(1.4, 0.2, 2.2), v3(0, 0.55, 0));
        for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          const m = new THREE.Matrix4().makeTranslation(sx * 0.8, 0.32, sz * 0.8).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
          if (lod <= 1) batch.add(new THREE.CylinderGeometry(0.32, 0.32, 0.22, segs), paint(ctx, '#2c2d2e', 0.8), m);
        }
      }
      const drumLen = num(entry.drumM, 1.6), drumR = num(entry.drumRadiusM, 0.6);
      const pitch = 22 * DEG;
      const centre = v3(0, base + drumR + 0.2, 0);
      const dir = v3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      rod(batch, body, centre.clone().addScaledVector(dir, -drumLen / 2), centre.clone().addScaledVector(dir, drumLen / 2), drumR, drumR * 0.92, segs, true);
      if (lod <= 1) beam(batch, steel, v3(0, base, 0), centre, 0.15, 0.3);
      // The grille starts 2 cm inside the drum, so its back cap does not share the drum's end plane.
      if (lod === 0) rod(batch, paint(ctx, '#2c2d2e', 0.8), centre.clone().addScaledVector(dir, drumLen / 2 - 0.02), centre.clone().addScaledVector(dir, drumLen / 2 + 0.05), drumR * 0.85, drumR * 0.85, segs, true);
    }
    const object = batch.build(entry.id);
    return { object, size: sizeOf(object) };
  },
};
