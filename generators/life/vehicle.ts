/**
 * Kind `road-vehicle`: generic road and farm vehicles, parked or standing, without brands,
 * logos or liveries.
 *
 * `form` selects the build:
 * - `car`, `van`, `bus`: a side profile (hood, windscreen, roof, rear glass as shares of the
 *   length) extruded to the body width, a cabin on top, glass panels, wheels and lamps.
 * - `tractor`, `transporter`, `trailer`, `loader-wagon`, `mower`: farm machines from boxes,
 *   rods and wheels.
 * `pick: [ids]` makes a mixed type: it builds one of the listed types, chosen by seed (for
 * example the parked car that is a hatchback, an estate or an SUV).
 *
 * Levels of detail: 0 a few hundred triangles (about 1000 for a bus), 1 without small parts and
 * with coarser wheels, 2 two boxes, 3 one box. Facing −Z, origin on the ground at the centre.
 */
import * as THREE from 'three';
import type { BuildContext, Built, Generator, Lod } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { rng, seedFor } from '../../core/random.ts';
import { beam, box, colourOf, list, num, obj, paint, rod, str, v3, type Params } from './kit.ts';

type Pt = [number, number];

/** A polygon in the side view (z, y) extruded across the width, centred on x = 0. */
function extrudeSide(profile: Pt[], width: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, curveSegments: 1 });
  g.rotateY(-Math.PI / 2);
  g.translate(width / 2, 0, 0);
  return g;
}

/** Shrinks a polygon towards its centre (for window panes inside a cabin side). */
function shrink(profile: Pt[], fz: number, fy: number): Pt[] {
  const cz = profile.reduce((s, p) => s + p[0], 0) / profile.length, cy = profile.reduce((s, p) => s + p[1], 0) / profile.length;
  return profile.map(([z, y]) => [cz + (z - cz) * fz, cy + (y - cy) * fy]);
}

function wheel(batch: MeshBatch, tyre: THREE.Material, hub: THREE.Material | null, x: number, z: number, r: number, w: number, sides: number): void {
  const m = new THREE.Matrix4().makeTranslation(x, r, z).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
  batch.add(new THREE.CylinderGeometry(r, r, w, sides, 1, false), tyre, m);
  if (hub) {
    const side = Math.sign(x) || 1;
    const mh = new THREE.Matrix4().makeTranslation(x + side * (w / 2 + 0.005), r, z).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
    batch.add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.02, sides, 1, false), hub, mh);
  }
}

interface Mats {
  body: THREE.Material;
  glass: THREE.Material;
  trim: THREE.Material;
  tyre: THREE.Material;
  hub: THREE.Material;
  lamp: THREE.Material;
  tail: THREE.Material;
  band: THREE.Material | null;
  dark: THREE.Material;
}

function materials(ctx: BuildContext, entry: Params): Mats {
  return {
    body: paint(ctx, colourOf(ctx, entry.colours, 'body', '#8a8f93'), 0.45, 0.25),
    glass: paint(ctx, colourOf(ctx, entry.glass, 'glass', '#2f3b44'), 0.15, 0.2),
    trim: paint(ctx, colourOf(ctx, entry.trim, 'trim', '#3a3d3f'), 0.7),
    tyre: paint(ctx, '#232425', 0.9),
    hub: paint(ctx, colourOf(ctx, entry.hubs, 'hub', '#9a9fa2'), 0.4, 0.6),
    lamp: paint(ctx, '#e8e6dc', 0.3),
    tail: paint(ctx, '#8e2a24', 0.4),
    band: entry.band !== undefined ? paint(ctx, colourOf(ctx, entry.band, 'band', '#4a4e52'), 0.5, 0.2) : null,
    dark: paint(ctx, '#2c2e30', 0.7),
  };
}

/** Cars, vans and buses from a side profile. */
function buildRoadBody(entry: Params, m: Mats, lod: Lod, batch: MeshBatch): void {
  const form = str(entry.form, 'car');
  const L = num(entry.lengthM, 4.3), W = num(entry.widthM, 1.8), H = num(entry.heightM, 1.5);
  const p = obj(entry.profile);
  const c = num(entry.clearanceM, form === 'bus' ? 0.3 : 0.16);
  const b = H * num(p.belt, form === 'bus' ? 0.38 : 0.55);
  const zA = -L / 2 + L * num(p.hood, 0.28);
  const zB = zA + L * num(p.screen, 0.17);
  const zC = Math.min(L / 2 - 0.02, zB + L * num(p.roof, 0.38));
  const zD = Math.min(L / 2 - 0.01, zC + L * num(p.rear, 0.12));
  const nose = Math.min(0.12 * L, Math.max(0.05, zA + L / 2 - 0.05));

  if (lod >= 2) {
    box(batch, m.body, v3(W, b - c, L), v3(0, (b + c) / 2, 0));
    if (lod === 2) box(batch, form === 'bus' ? m.glass : m.body, v3(W * 0.9, H - b, zD - zA), v3(0, (H + b) / 2, (zA + zD) / 2));
    return;
  }
  const lower: Pt[] = [[-L / 2, c + 0.12], [-L / 2 + 0.02 * L, b - 0.06], [-L / 2 + nose, b], [L / 2 - 0.03 * L, b], [L / 2, b - 0.1], [L / 2, c + 0.12], [L / 2 - 0.04 * L, c], [-L / 2 + 0.04 * L, c]];
  batch.add(extrudeSide(lower, W), m.body);
  const cw = W * (form === 'car' ? 0.86 : 0.97);
  const cabin: Pt[] = [[zA, b - 0.01], [zB, H], [zC, H], [zD, b - 0.01]];
  batch.add(extrudeSide(cabin, cw), m.body);

  // Glass: windscreen, rear window, and side panes (full side, cab only, or a band).
  const pane = (a: THREE.Vector3, bb: THREE.Vector3, width: number) => {
    const dy = bb.y - a.y, dz = bb.z - a.z, n = Math.hypot(dy, dz) || 1;
    // The pane stands 1.2 cm off the body (never in its plane: no z-fighting).
    const off = v3(0, dz / n, -dy / n).multiplyScalar(0.022);
    const k = 0.08;
    beam(batch, m.glass, a.clone().lerp(bb, k).add(off), a.clone().lerp(bb, 1 - k).add(off), width, 0.02);
  };
  pane(v3(0, b, zA), v3(0, H, zB), cw * 0.9);
  if (zD - zC > 0.05) pane(v3(0, H, zC), v3(0, b, zD), cw * 0.85);
  const sideGlass = str(entry.sideGlass, form === 'car' ? 'full' : form === 'bus' ? 'band' : 'cab');
  let side: Pt[];
  if (sideGlass === 'full') side = shrink(cabin, 0.9, 0.72);
  else if (sideGlass === 'band') side = [[zB + 0.15, b + 0.1], [zB + 0.15, H - 0.3], [zD - 0.25, H - 0.3], [zD - 0.25, b + 0.1]];
  else {
    const end = zB + Math.min(0.9, (zC - zB) * 0.4);
    side = shrink([[zA, b], [zB, H], [end, H], [end, b]], 0.85, 0.7);
  }
  const g = extrudeSide(side, cw + 0.025);
  batch.add(g, m.glass);

  // Bumpers, lamps and the dark band of buses.
  if (lod === 0) {
    box(batch, m.trim, v3(W * 1.01, 0.14, 0.1), v3(0, c + 0.12, -L / 2 + 0.02));
    box(batch, m.trim, v3(W * 1.01, 0.14, 0.1), v3(0, c + 0.12, L / 2 - 0.02));
    for (const sx of [-1, 1]) {
      box(batch, m.lamp, v3(0.22, 0.09, 0.04), v3(sx * (W / 2 - 0.2), b - 0.12, -L / 2 + 0.012));
      box(batch, m.tail, v3(0.2, 0.1, 0.04), v3(sx * (W / 2 - 0.18), b - 0.1, L / 2 - 0.005));
      // Mirrors.
      box(batch, m.dark, v3(0.12, 0.1, 0.06), v3(sx * (W / 2 + 0.05), b + 0.08, zA + 0.15));
    }
    if (form === 'bus') {
      // Doors on the right (+x), a blank destination panel at the front: no text.
      for (const zd of [zA + 0.6, (zA + zD) / 2]) box(batch, m.dark, v3(0.03, b + 0.55 - c, 1.1), v3(W / 2 + 0.01, (b + 0.55 + c) / 2, zd));
      box(batch, m.dark, v3(cw * 0.7, 0.22, 0.03), v3(0, H - 0.18, zA - 0.01));
    }
  }
  if (m.band && lod <= 1) box(batch, m.band, v3(W + 0.01, (b - c) * 0.32, L * 0.99), v3(0, c + (b - c) * 0.18, 0));
}

function wheelsFor(entry: Params, m: Mats, lod: Lod, batch: MeshBatch): void {
  if (lod >= 2) return;
  const W = num(entry.widthM, 1.8), r = num(entry.wheelRadiusM, 0.32), wb = num(entry.wheelbaseM, 2.6), tw = num(entry.tyreM, 0.21);
  const axles = list<number>(entry.extraAxlesM);
  const sides = lod === 0 ? 12 : 6;
  for (const z of [-wb / 2, wb / 2, ...axles.map((a) => num(a, 0))]) for (const sx of [-1, 1]) wheel(batch, m.tyre, lod === 0 ? m.hub : null, sx * (W / 2 - tw / 2 - 0.02), z, r, tw, sides);
}

/** Tractor: engine hood, cab on four posts, big rear wheels. */
function buildTractor(entry: Params, m: Mats, lod: Lod, batch: MeshBatch): void {
  const wb = num(entry.wheelbaseM, 2.3), rr = num(entry.rearWheelM, 0.75), fr = num(entry.frontWheelM, 0.47);
  const zr = wb / 2, zf = -wb / 2;
  const track = num(entry.widthM, 2.1);
  const cabH = num(entry.heightM, 2.75);
  if (lod >= 2) {
    box(batch, m.body, v3(0.8, 0.8, wb + 0.8), v3(0, 1.05, -0.2));
    if (lod === 2) box(batch, m.body, v3(1.3, cabH - 1.2, 1.3), v3(0, (cabH + 1.2) / 2, zr - 0.3));
    return;
  }
  const sides = lod === 0 ? 14 : 8;
  for (const sx of [-1, 1]) {
    wheel(batch, m.tyre, lod === 0 ? m.hub : null, sx * (track / 2 - 0.22), zr, rr, 0.45, sides);
    wheel(batch, m.tyre, lod === 0 ? m.hub : null, sx * (track / 2 - 0.35), zf, fr, 0.3, sides);
  }
  box(batch, m.body, v3(0.8, 0.85, wb + 0.2), v3(0, 1.05, zf + (wb + 0.2) / 2 - 0.55));
  box(batch, m.trim, v3(0.7, 0.5, 0.5), v3(0, 0.8, zr - 0.15));
  // Cab: four posts, roof and glass.
  const z0 = zr - 0.95, z1 = zr + 0.35, x = 0.62, y0 = 1.25;
  box(batch, m.glass, v3(x * 2 - 0.06, cabH - y0 - 0.15, z1 - z0 - 0.06), v3(0, (cabH + y0) / 2 - 0.05, (z0 + z1) / 2));
  box(batch, m.body, v3(x * 2 + 0.15, 0.12, z1 - z0 + 0.25), v3(0, cabH, (z0 + z1) / 2));
  if (lod === 0) {
    for (const px of [-x, x]) for (const pz of [z0, z1]) box(batch, m.dark, v3(0.07, cabH - y0, 0.07), v3(px, (cabH + y0) / 2, pz));
    // Fenders over the rear wheels, front weight, exhaust and lamps.
    for (const sx of [-1, 1]) box(batch, m.body, v3(0.55, 0.06, rr * 1.6), v3(sx * (track / 2 - 0.22), rr * 2 + 0.05, zr));
    box(batch, m.dark, v3(0.75, 0.45, 0.3), v3(0, 0.8, zf - 0.75));
    rod(batch, m.dark, v3(0.32, 1.4, z0 - 0.15), v3(0.32, cabH - 0.1, z0 - 0.15), 0.05, 0.05, 6);
    for (const sx of [-1, 1]) box(batch, m.lamp, v3(0.15, 0.1, 0.04), v3(sx * 0.3, 1.32, zf - 0.6));
  }
}

/** Swiss-style mountain transporter: a low cab at the front and a flat bed. */
function buildTransporter(entry: Params, m: Mats, lod: Lod, batch: MeshBatch): void {
  const L = num(entry.lengthM, 4.4), W = num(entry.widthM, 1.8), r = num(entry.wheelRadiusM, 0.42);
  if (lod >= 2) {
    box(batch, m.body, v3(W, 0.9, L), v3(0, 0.85, 0));
    if (lod === 2) box(batch, m.glass, v3(W * 0.9, 0.9, 1.2), v3(0, 1.75, -L / 2 + 0.6));
    return;
  }
  box(batch, m.trim, v3(W * 0.6, 0.3, L * 0.9), v3(0, 0.6, 0));
  box(batch, m.body, v3(W, 1.1, 1.3), v3(0, 1.3, -L / 2 + 0.65));
  box(batch, m.glass, v3(W * 0.92, 0.75, 1.1), v3(0, 2.2, -L / 2 + 0.65));
  box(batch, m.body, v3(W * 0.98, 0.08, 1.35), v3(0, 2.6, -L / 2 + 0.65));
  // Bed with side boards.
  const bed = L - 1.4;
  box(batch, m.body, v3(W, 0.12, bed), v3(0, 1.0, L / 2 - bed / 2));
  if (lod === 0) for (const sx of [-1, 1]) box(batch, m.body, v3(0.05, 0.4, bed), v3(sx * (W / 2 - 0.03), 1.25, L / 2 - bed / 2));
  const sides = lod === 0 ? 12 : 6;
  for (const z of [-L / 2 + 0.75, L / 2 - 0.8]) for (const sx of [-1, 1]) wheel(batch, m.tyre, lod === 0 ? m.hub : null, sx * (W / 2 - 0.2), z, r, 0.35, sides);
}

/** Trailers: a flat bed with boards, or a tall loader wagon. */
function buildTrailer(entry: Params, m: Mats, lod: Lod, batch: MeshBatch, tall: boolean): void {
  const L = num(entry.lengthM, 5), W = num(entry.widthM, 2.1), r = num(entry.wheelRadiusM, 0.45);
  const deck = num(entry.deckM, 1.05), sideH = tall ? num(entry.heightM, 3.2) - deck : 0.5;
  if (lod >= 2) {
    box(batch, m.body, v3(W, sideH + 0.1, L), v3(0, deck + sideH / 2, 0));
    return;
  }
  box(batch, m.trim, v3(W, 0.12, L), v3(0, deck, 0));
  if (tall) {
    // Loader wagon: closed sides, an open top, the pick-up under the front.
    for (const sx of [-1, 1]) box(batch, m.body, v3(0.06, sideH, L), v3(sx * (W / 2 - 0.03), deck + sideH / 2, 0));
    box(batch, m.body, v3(W, sideH, 0.06), v3(0, deck + sideH / 2, L / 2 - 0.03));
    box(batch, m.body, v3(W, sideH * 0.7, 0.06), v3(0, deck + sideH * 0.65, -L / 2 + 0.03));
    if (lod === 0) box(batch, m.dark, v3(W * 0.9, 0.35, 0.6), v3(0, 0.35, -L / 2 + 0.8));
  } else if (lod === 0) {
    for (const sx of [-1, 1]) box(batch, m.body, v3(0.05, sideH, L), v3(sx * (W / 2 - 0.025), deck + sideH / 2, 0));
    for (const sz of [-1, 1]) box(batch, m.body, v3(W, sideH, 0.05), v3(0, deck + sideH / 2, sz * (L / 2 - 0.025)));
  }
  // Drawbar to the front.
  rod(batch, m.dark, v3(0, deck - 0.1, -L / 2), v3(0, 0.5, -L / 2 - 1.3), 0.06, 0.05, lod === 0 ? 6 : 4, false);
  const sides = lod === 0 ? 12 : 6;
  const axles = str(entry.axles, 'tandem') === 'single' ? [0.2] : [-0.55, 0.55];
  for (const z of axles) for (const sx of [-1, 1]) wheel(batch, m.tyre, lod === 0 ? m.hub : null, sx * (W / 2 - 0.18), z, r, 0.32, sides);
}

/** Two-wheeled motor mower with a cutter bar and long handlebars. */
function buildMower(entry: Params, m: Mats, lod: Lod, batch: MeshBatch): void {
  const r = num(entry.wheelRadiusM, 0.33), bar = num(entry.cutterM, 1.9);
  if (lod >= 2) {
    box(batch, m.body, v3(0.8, 0.7, 1.4), v3(0, 0.5, 0));
    return;
  }
  box(batch, m.body, v3(0.55, 0.45, 0.6), v3(0, 0.65, 0));
  box(batch, m.dark, v3(bar, 0.06, 0.25), v3(0, 0.08, -0.75));
  for (const sx of [-1, 1]) {
    wheel(batch, m.tyre, lod === 0 ? m.hub : null, sx * 0.45, 0, r, 0.22, lod === 0 ? 12 : 6);
    rod(batch, m.dark, v3(sx * 0.15, 0.8, 0.25), v3(sx * 0.3, 1.0, 1.5), 0.025, 0.025, 4);
  }
}

export const roadVehicle: Generator = {
  kind: 'road-vehicle',
  build(entry, ctx): Built {
    const pick = list<string>(entry.pick);
    if (pick.length) return ctx.build(rng(seedFor(ctx.seed, 'pick')).pick(pick), { seed: seedFor(ctx.seed, 'picked') });
    const m = materials(ctx, entry);
    const batch = new MeshBatch();
    const form = str(entry.form, 'car');
    switch (form) {
      case 'tractor':
        buildTractor(entry, m, ctx.lod, batch);
        break;
      case 'transporter':
        buildTransporter(entry, m, ctx.lod, batch);
        break;
      case 'trailer':
      case 'loader-wagon':
        buildTrailer(entry, m, ctx.lod, batch, form === 'loader-wagon');
        break;
      case 'mower':
        buildMower(entry, m, ctx.lod, batch);
        break;
      default:
        buildRoadBody(entry, m, ctx.lod, batch);
        wheelsFor(entry, m, ctx.lod, batch);
    }
    const object = batch.build(entry.id);
    const b = new THREE.Box3().setFromObject(object);
    return { object, size: { width: b.max.x - b.min.x, depth: b.max.z - b.min.z, height: b.max.y - b.min.y } };
  },
};
