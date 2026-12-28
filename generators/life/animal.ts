/**
 * Kind `animal`: a parametric low-poly quadruped (cow, goat, sheep, horse, marmot, ibex, chamois).
 *
 * The body is a loft of elliptic rings along the spine; neck and head are lofts too, legs are
 * tapered rods, horns follow a species shape (`short`, `curved-back`, `ridged`, `hook`, `spiral`).
 * Coat patches come from seeded 3D noise that sorts the body's faces into a base and a patch
 * material: no textures, a few draw calls. A pose is picked by seed from `poses` weights
 * (grazing, standing, lying, upright for marmot sentinels).
 *
 * Levels of detail: 0 is the full animal (≤ 1500 triangles) with a separate head and tail that
 * `update(seconds)` moves gently (grazing nods, a look around, a tail swish), deterministic in
 * seed and time; 1 is about 200 triangles, static; 2 is two boxes and two leg cards (≤ 30);
 * 3 is one box. Facing −Z, origin on the ground under the body centre.
 */
import * as THREE from 'three';
import type { BuildContext, Built, Generator } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { rng, seedFor } from '../../core/random.ts';
import { addLoft, ball, beam, blend, card, colourOf, list, num, obj, paint, patchNoise, phaseOf, rod, rodPath, shiftGeometry, str, v3, weighted, type Params, type Ring } from './kit.ts';

const DEG = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0);

type Pose = 'grazing' | 'standing' | 'lying' | 'upright';

/** Body measurements after seeded size variation, in metres. */
interface Dims {
  L: number; // body length, chest to rump
  Hw: number; // height at the withers
  W: number; // body width
  D: number; // barrel depth
  nl: number; // neck length
  nt: number; // neck thickness (half)
  hl: number; // head length
  hw: number; // head width
  hd: number; // head depth
  lt: number; // leg thickness (radius at the top)
}

function readDims(entry: Params, seed: number): Dims {
  const size = obj(entry.size), neck = obj(entry.neck), head = obj(entry.head), legs = obj(entry.legs);
  const s = 1 + rng(seedFor(seed, 'size')).range(-1, 1) * num(entry.variation, 0.06);
  return {
    L: num(size.lengthM, 1.9) * s,
    Hw: num(size.withersM, 1.38) * s,
    W: num(size.widthM, 0.62) * s,
    D: num(size.depthM, 0.78) * s,
    nl: num(neck.lengthM, 0.45) * s,
    nt: num(neck.thicknessM, 0.2) * s,
    hl: num(head.lengthM, 0.52) * s,
    hw: num(head.widthM, 0.24) * s,
    hd: num(head.depthM, 0.26) * s,
    lt: num(legs.thicknessM, 0.075) * s,
  };
}

/** The coat: base and patch colours, where the patches are, and the small coloured parts. */
interface Coat {
  base: THREE.Color;
  patch: THREE.Color | null;
  patchThreshold: number;
  patchScale: number;
  head: THREE.Color | null;
  legs: THREE.Color | null;
  belly: THREE.Color | null;
  muzzle: THREE.Color;
  hooves: THREE.Color;
  tuft: THREE.Color;
  mane: THREE.Color;
  udder: THREE.Color;
}

function readCoat(ctx: BuildContext, entry: Params): Coat {
  const coats = list<Params>(entry.coats);
  const c = coats.length ? rng(seedFor(ctx.seed, 'coat')).pick(coats) : {};
  const base = colourOf(ctx, c.base, 'coat-base', '#8b6a50');
  const patches = obj(c.patches);
  const amount = num(patches.amount, 0);
  const optional = (v: unknown, salt: string) => (v === undefined ? null : colourOf(ctx, v, salt, '#808080'));
  return {
    base,
    patch: amount > 0 ? colourOf(ctx, patches.colour, 'coat-patch', '#f1ede4') : null,
    // The noise is roughly normal with a spread of 0.7: this maps "amount" to a share of faces.
    patchThreshold: (0.5 - amount) * 1.8,
    patchScale: num(patches.scaleM, 0.7),
    head: optional(c.head, 'coat-head'),
    legs: optional(c.legs, 'coat-legs'),
    belly: optional(c.belly, 'coat-belly'),
    muzzle: colourOf(ctx, c.muzzle, 'coat-muzzle', '#3b3330'),
    hooves: colourOf(ctx, c.hooves, 'coat-hooves', '#2e2a27'),
    tuft: c.tuft !== undefined ? colourOf(ctx, c.tuft, 'coat-tuft', '#3b3330') : base.clone().multiplyScalar(0.6),
    mane: c.mane !== undefined ? colourOf(ctx, c.mane, 'coat-mane', '#3b3330') : base.clone().multiplyScalar(0.55),
    udder: colourOf(ctx, c.udder, 'coat-udder', '#d9a79b'),
  };
}

/** Points of a horn for one side (sx = ±1), in head-frame units: [out, up, along the head]. */
function hornShape(type: string, len: number, hw: number): Array<[number, number, number]> {
  switch (type) {
    case 'short':
      return [[0.38 * hw, 0, 0], [0.38 * hw + 0.5 * len, 0.12 * len, 0.05 * len], [0.38 * hw + 0.75 * len, 0.55 * len, 0.15 * len]];
    case 'curved-back':
      return [[0.2 * hw, 0, 0], [0.24 * hw, 0.45 * len, -0.15 * len], [0.3 * hw + 0.1 * len, 0.75 * len, -0.5 * len], [0.34 * hw + 0.15 * len, 0.78 * len, -0.9 * len]];
    case 'hook':
      return [[0.15 * hw, 0, 0], [0.18 * hw, 0.7 * len, -0.05 * len], [0.2 * hw, 0.95 * len, -0.22 * len], [0.2 * hw, 0.85 * len, -0.38 * len]];
    case 'ridged': {
      // A long scimitar arc sweeping back.
      const r = len / 1.9;
      return Array.from({ length: 6 }, (_, i) => {
        const a = (i / 5) * 1.9;
        return [0.2 * hw + 0.12 * len * (i / 5), r * Math.sin(a), -r * (1 - Math.cos(a))] as [number, number, number];
      });
    }
    case 'spiral': {
      // A ram's curl: up, back, down and forward at the side of the head.
      const turn = 1.5 * Math.PI, R = len / (turn * 0.8);
      return Array.from({ length: 8 }, (_, i) => {
        const f = i / 7, a = f * turn, r = R * (1 - 0.35 * f);
        return [0.35 * hw + 0.25 * len * f, r * Math.sin(a), -R + r * Math.cos(a)] as [number, number, number];
      });
    }
    default:
      return [];
  }
}

/** Where the parts of the animal are, for a pose. All in the torso frame (before `upright`). */
interface Frame {
  yc: number; // body centre height
  N0: THREE.Vector3; // neck base (head pivot)
  N1: THREE.Vector3; // neck end
  neckDir: THREE.Vector3;
  headDir: THREE.Vector3;
  T0: THREE.Vector3; // tail root
  torso: THREE.Matrix4;
}

function frameFor(d: Dims, pose: Pose, neckAngle: number, dropAngle: number): Frame {
  const yc = pose === 'lying' ? d.D * 0.5 + 0.02 : pose === 'upright' ? d.D * 0.55 : d.Hw - d.D * 0.5;
  const N0 = v3(0, yc + d.D * 0.22, -d.L / 2 + d.D * 0.12);
  const dirOf = (a: number) => v3(0, Math.sin(a), -Math.cos(a));
  let a = neckAngle * DEG;
  if (pose === 'grazing') {
    // Lower the neck until the muzzle reaches the grass.
    let best = a, err = Infinity;
    for (let deg = 10; deg >= -85; deg -= 1) {
      const n = deg * DEG;
      const h = Math.max(n - dropAngle * DEG, -95 * DEG);
      const y = N0.y + d.nl * Math.sin(n) + d.hl * Math.sin(h);
      if (Math.abs(y - 0.05) < err) [err, best] = [Math.abs(y - 0.05), n];
    }
    a = best;
  } else if (pose === 'lying') a += 10 * DEG;
  const neckDir = dirOf(a);
  const headDir = dirOf(Math.max(a - dropAngle * DEG, -95 * DEG));
  const N1 = N0.clone().addScaledVector(neckDir, d.nl);
  const T0 = v3(0, yc + d.D * 0.3, d.L / 2 - 0.02);
  const torso = new THREE.Matrix4();
  if (pose === 'upright') {
    // Sitting up on the hind legs: pitch the torso up around the hips.
    const pivot = v3(0, d.D * 0.3, d.L / 2 - 0.16 * d.L);
    torso.makeTranslation(pivot.x, pivot.y, pivot.z).multiply(new THREE.Matrix4().makeRotationX(70 * DEG)).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
  }
  return { yc, N0, N1, neckDir, headDir, T0, torso };
}

const BODY_RINGS = {
  // t along the body (0 rump … 1 chest), width and height factors, lift of the centre (× depth)
  0: { t: [0, 0.07, 0.2, 0.4, 0.6, 0.8, 0.93, 1], w: [0.35, 0.8, 0.97, 1, 1, 0.95, 0.78, 0.4], h: [0.4, 0.82, 0.97, 1, 1, 0.96, 0.85, 0.5], y: [0.1, 0.05, 0.01, -0.02, -0.03, 0, 0.06, 0.12], sides: 10 },
  1: { t: [0, 0.2, 0.75, 1], w: [0.5, 1, 1, 0.55], h: [0.55, 1, 1, 0.6], y: [0.06, 0, 0, 0.08], sides: 6 },
};

export const animal: Generator = {
  kind: 'animal',
  build(entry, ctx): Built {
    const lod = ctx.lod;
    const d = readDims(entry, ctx.seed);
    const coat = readCoat(ctx, entry);
    const pose = weighted(obj(entry.poses), seedFor(ctx.seed, 'pose'), 'standing') as Pose;
    const neckP = obj(entry.neck), headP = obj(entry.head);
    const f = frameFor(d, pose, num(neckP.angleDeg, 15), num(headP.dropDeg, 75));
    const r = rng(seedFor(ctx.seed, 'details'));
    const root = new THREE.Group();
    root.name = entry.id;
    const size = { width: d.W + 0.4, depth: d.L + d.nl + d.hl, height: d.Hw + d.nl * 0.6 };

    // Materials. Far away, patches blend into one colour.
    const patchShare = coat.patch ? Math.max(0, Math.min(1, 0.5 - coat.patchThreshold / 1.8)) : 0;
    const farCoat = coat.patch ? blend(coat.base, coat.patch, patchShare) : coat.base;
    const mBase = paint(ctx, lod >= 2 ? farCoat : coat.base, 0.92);
    const mPatch = coat.patch ? paint(ctx, coat.patch, 0.92) : mBase;
    const mBelly = coat.belly ? paint(ctx, coat.belly, 0.92) : mBase;
    const mHead = coat.head ? paint(ctx, coat.head, 0.9) : null;
    const mLegs = coat.legs ? paint(ctx, coat.legs, 0.9) : mBase;
    const mMuzzle = paint(ctx, coat.muzzle, 0.7);
    const mHoof = paint(ctx, coat.hooves, 0.6);
    const mHorn = paint(ctx, colourOf(ctx, obj(entry.horns).colour, 'horn', '#cfc4ae'), 0.5);

    if (lod >= 2) {
      const batch = new MeshBatch();
      batch.add(new THREE.BoxGeometry(d.W, d.D, d.L), mBase, f.torso.clone().multiply(new THREE.Matrix4().makeTranslation(0, f.yc, 0)));
      if (lod === 2) {
        const tip = f.N1.clone().addScaledVector(f.headDir, d.hl);
        const headLen = tip.distanceTo(f.N0);
        const pitch = Math.atan2(tip.y - f.N0.y, -(tip.z - f.N0.z));
        const m = new THREE.Matrix4().compose(f.N0.clone().add(tip).multiplyScalar(0.5), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, 0, 0)), new THREE.Vector3(1, 1, 1));
        batch.add(new THREE.BoxGeometry(d.hw, d.hd, headLen), mHead ?? mBase, f.torso.clone().multiply(m));
        if (pose !== 'lying') {
          const legTop = f.yc - d.D * 0.2, sides = paint(ctx, coat.legs ?? farCoat, 0.9, 0, THREE.DoubleSide);
          for (const z of pose === 'upright' ? [d.L / 2 - 0.16 * d.L] : [-d.L / 2 + 0.16 * d.L, d.L / 2 - 0.16 * d.L]) {
            card(batch, sides, [v3(-d.W * 0.3, 0, z), v3(d.W * 0.3, 0, z), v3(d.W * 0.3, legTop, z), v3(-d.W * 0.3, legTop, z)]);
          }
        }
      }
      root.add(batch.build('animal'));
      return { object: root, size };
    }

    // Levels 0 and 1: lofted body, neck and head; rods for legs, horns and tail.
    const fine = lod === 0;
    const torsoBatch = new MeshBatch();
    const headBatch = fine ? new MeshBatch() : torsoBatch;
    const tailBatch = fine ? new MeshBatch() : torsoBatch;
    const outsideBatch = new MeshBatch(); // hind legs of an upright animal: not pitched

    // Body with patches and belly.
    const spec = BODY_RINGS[fine ? 0 : 1];
    const rings: Ring[] = spec.t.map((t, i) => ({ c: v3(0, f.yc + spec.y[i]! * d.D, d.L / 2 - t * d.L), w: (d.W / 2) * spec.w[i]!, h: (d.D / 2) * spec.h[i]! }));
    const noise = patchNoise(ctx.seed, coat.patchScale);
    const classify = (p: THREE.Vector3) => {
      if (coat.belly && p.y < f.yc - d.D * 0.28) return 2;
      return coat.patch && noise(p) > coat.patchThreshold ? 1 : 0;
    };
    addLoft(torsoBatch, [mBase, mPatch, mBelly], rings, spec.sides, classify);

    // Neck and head.
    const neckRings: Ring[] = (fine ? [0, 0.35, 0.7, 1] : [0, 1]).map((t) => ({
      c: f.N0.clone().addScaledVector(f.neckDir, d.nl * t),
      w: d.nt * (1.25 - 0.4 * t),
      h: d.nt * (1.5 - 0.55 * t),
    }));
    addLoft(headBatch, [mBase, mPatch, mBelly], neckRings, fine ? 8 : 5, classify);
    const headStart = f.N1.clone().addScaledVector(f.headDir, -0.04);
    const hf = fine ? { t: [0, 0.15, 0.45, 0.8, 1], w: [0.75, 0.95, 0.85, 0.7, 0.55], h: [0.8, 1, 0.85, 0.65, 0.45] } : { t: [0, 0.4, 1], w: [0.85, 0.9, 0.6], h: [0.9, 0.9, 0.5] };
    const headRings: Ring[] = hf.t.map((t, i) => ({ c: headStart.clone().addScaledVector(f.headDir, d.hl * t), w: (d.hw / 2) * hf.w[i]!, h: (d.hd / 2) * hf.h[i]! }));
    const muzzleFrom = headStart.clone().addScaledVector(f.headDir, d.hl * 0.78);
    const classifyHead = (p: THREE.Vector3) => (p.clone().sub(muzzleFrom).dot(f.headDir) > 0 ? 3 : mHead ? 4 : classify(p));
    addLoft(headBatch, [mBase, mPatch, mBelly, mMuzzle, mHead ?? mBase], headRings, fine ? 8 : 5, classifyHead);

    // Head frame for horns, ears and beard.
    const up = X.clone().cross(f.headDir).normalize();
    const poll = headStart.clone().addScaledVector(f.headDir, d.hl * 0.12).addScaledVector(up, d.hd * 0.36);
    const inHead = (sx: number, [a, b, c]: [number, number, number]) => poll.clone().addScaledVector(X, sx * a).addScaledVector(up, b).addScaledVector(f.headDir, c);

    const horns = obj(entry.horns);
    const hornType = str(horns.type, 'none');
    if (hornType !== 'none') {
      const shape = hornShape(hornType, num(horns.lengthM, 0.2) * (d.L / num(obj(entry.size).lengthM, d.L)), d.hw);
      const hr = num(horns.radiusM, 0.025);
      for (const sx of [-1, 1]) {
        const pts = shape.map((p) => inHead(sx, p));
        if (fine) rodPath(headBatch, mHorn, pts, hr, hr * 0.3, 5);
        else rod(headBatch, mHorn, pts[0]!, pts[pts.length - 1]!, hr, hr * 0.4, 4, false);
      }
    }
    const ears = obj(entry.ears);
    if (fine && num(ears.lengthM, 0.15) > 0) {
      const el = num(ears.lengthM, 0.15), ea = num(ears.angleDeg, -10) * DEG;
      for (const sx of [-1, 1]) {
        const base = poll.clone().addScaledVector(X, sx * d.hw * 0.4).addScaledVector(up, -d.hd * 0.08).addScaledVector(f.headDir, 0.02);
        const tip = base.clone().addScaledVector(X, sx * Math.cos(ea) * el).addScaledVector(up, Math.sin(ea) * el).addScaledVector(f.headDir, -0.2 * el);
        rod(headBatch, mHead ?? mBase, base, tip, el * 0.25, el * 0.06, 4);
      }
    }
    if (fine && entry.beard === true) {
      const chin = headStart.clone().addScaledVector(f.headDir, d.hl * 0.7).addScaledVector(up, -d.hd * 0.4);
      rod(headBatch, mMuzzle, chin, chin.clone().add(v3(0, -0.13, 0.02)), 0.035, 0.008, 4);
    }
    if (entry.mane === true) {
      const neckUp = X.clone().cross(f.neckDir).normalize();
      beam(headBatch, paint(ctx, coat.mane, 0.9), f.N0.clone().addScaledVector(neckUp, d.nt * 1.35), f.N1.clone().addScaledVector(neckUp, d.nt * 0.9), 0.05, 0.1);
    }

    // Bell on a strap around the neck.
    const bellP = obj(entry.bell);
    if (fine && pose !== 'lying' && rng(seedFor(ctx.seed, 'bell')).chance(num(bellP.chance, 0))) {
      const at = f.N0.clone().addScaledVector(f.neckDir, d.nl * 0.35);
      const strap = new THREE.TorusGeometry(d.nt * 1.32, 0.018, 4, 10);
      const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), f.neckDir);
      headBatch.add(strap, paint(ctx, colourOf(ctx, bellP.strap, 'strap', '#3a2a22'), 0.8), new THREE.Matrix4().compose(at, q, new THREE.Vector3(1, 1, 1)));
      const top = at.clone().add(v3(0, -d.nt * 1.35, 0));
      const bh = num(bellP.sizeM, 0.16);
      rod(headBatch, paint(ctx, colourOf(ctx, bellP.colour, 'bell', '#a98a4c'), 0.35, 0.7), top, top.clone().add(v3(0, -bh, 0)), bh * 0.35, bh * 0.55, 8);
    }

    // Udder.
    if (entry.udder === true && pose !== 'lying' && pose !== 'upright') {
      ball(torsoBatch, paint(ctx, coat.udder, 0.7), v3(0, f.yc - d.D * 0.47, d.L / 2 - 0.28 * d.L), d.D * 0.16, fine ? 7 : 4, fine ? 5 : 3, v3(1, 0.7, 1.25));
    }

    // Tail.
    const tail = obj(entry.tail);
    const tl = num(tail.lengthM, 0.7), tt = num(tail.thicknessM, 0.03), ta = num(tail.angleDeg, 10) * DEG;
    if (tl > 0) {
      const dir = v3(0, -Math.cos(ta), Math.sin(ta));
      const mid = f.T0.clone().addScaledVector(dir, tl * 0.5).add(v3(0, 0, 0.03));
      const end = f.T0.clone().addScaledVector(dir, tl);
      if (fine) {
        rodPath(tailBatch, mBase, [f.T0, mid, end], tt, tt * 0.6, 5);
        if (tail.tuft === true) rod(tailBatch, paint(ctx, coat.tuft, 0.9), mid.clone().lerp(end, 0.55), end.clone().addScaledVector(dir, 0.12), tt * 1.8, tt * 0.6, 5);
      } else rod(tailBatch, mBase, f.T0, end, tt, tt * 0.7, 3, false);
    }

    // Legs.
    const legs = obj(entry.legs);
    const hoofH = num(legs.hoofM, 0.06);
    const legTop = f.yc - d.D * 0.12;
    const frontZ = -d.L / 2 + 0.16 * d.L, hindZ = d.L / 2 - 0.16 * d.L;
    const stepSide = r.chance(0.5) ? 1 : -1;
    for (const [z, front] of [[frontZ, true], [hindZ, false]] as const) {
      for (const sx of [-1, 1]) {
        const x = sx * d.W * 0.27;
        const target = pose === 'upright' && !front ? outsideBatch : torsoBatch;
        if (pose === 'lying') {
          const knee = v3(x * 1.3, 0.1, z + (front ? -0.05 : 0.08));
          const foot = v3(x * 1.1, 0.06, z + (front ? -0.32 : -0.25) * d.L * 0.6);
          rod(target, mLegs, v3(x, f.yc - d.D * 0.2, z), knee, d.lt, d.lt * 0.75, fine ? 6 : 4);
          rod(target, mLegs, knee, foot, d.lt * 0.7, d.lt * 0.55, fine ? 6 : 4);
          continue;
        }
        let top = v3(x, legTop, z), foot = v3(x, 0, z);
        if (pose === 'upright' && front) foot = v3(x, legTop - (legTop - hoofH) * 0.5, z - 0.05);
        if (pose === 'upright' && !front) {
          top = top.applyMatrix4(f.torso);
          foot = v3(x, 0, top.z - 0.08);
        }
        if (pose === 'grazing' && front && sx === stepSide) foot.z -= 0.12 * d.L;
        const kneeY = top.y * 0.45 + foot.y * 0.55;
        const knee = v3(x, kneeY, (top.z + foot.z) / 2 + (front ? -0.01 : 0.06 * d.Hw));
        if (fine) {
          rod(target, mBase, top, knee, d.lt, d.lt * 0.7, 6);
          rod(target, mLegs, knee, foot.clone().setY(foot.y + hoofH), d.lt * 0.65, d.lt * 0.5, 6);
          rod(target, mHoof, foot.clone().setY(foot.y + hoofH), foot, d.lt * 0.5, d.lt * 0.58, 6);
        } else rod(target, mLegs, top, foot, d.lt, d.lt * 0.55, 4);
      }
    }

    // Assemble: at level 0 the head and the tail hang on pivots so they can move.
    const torso = new THREE.Group();
    torso.applyMatrix4(f.torso);
    torso.add(torsoBatch.build('body'));
    root.add(torso);
    if (!outsideBatch.empty) root.add(outsideBatch.build('hind-legs'));
    if (!fine) return { object: root, size };

    const headPivot = new THREE.Group();
    headPivot.name = 'head';
    if (!headBatch.empty) headPivot.add(headBatch.build('head'));
    shiftGeometry(headPivot, f.N0.clone().negate());
    headPivot.position.copy(f.N0);
    torso.add(headPivot);
    const tailPivot = new THREE.Group();
    tailPivot.name = 'tail';
    if (!tailBatch.empty) tailPivot.add(tailBatch.build('tail'));
    shiftGeometry(tailPivot, f.T0.clone().negate());
    tailPivot.position.copy(f.T0);
    torso.add(tailPivot);

    const idle = obj(entry.idle);
    const period = Math.max(0.5, num(idle.periodS, 4));
    const headAmp = num(idle.headDeg, 5) * DEG, lookAmp = num(idle.lookDeg, 12) * DEG, tailAmp = num(idle.tailDeg, 18) * DEG;
    const p1 = phaseOf(ctx.seed, 'head'), p2 = phaseOf(ctx.seed, 'look'), p3 = phaseOf(ctx.seed, 'tail');
    const w = (Math.PI * 2) / period;
    return {
      object: root,
      size,
      update(seconds: number) {
        const t = seconds;
        if (pose === 'grazing') {
          // Small nods while biting grass, never a jerk.
          headPivot.rotation.x = headAmp * (0.6 * Math.sin(w * t + p1) + 0.4 * Math.sin(w * 2.7 * t + p2));
          headPivot.rotation.y = lookAmp * 0.25 * Math.sin((w / 2.3) * t + p2);
        } else {
          headPivot.rotation.x = headAmp * 0.4 * Math.sin((w / 1.7) * t + p1);
          headPivot.rotation.y = lookAmp * Math.sin((w / 2.3) * t + p2) * (pose === 'upright' ? 2 : 1);
        }
        tailPivot.rotation.z = tailAmp * Math.sin(w * 1.6 * t + p3) * (0.6 + 0.4 * Math.sin((w / 3.1) * t + p1));
      },
    };
  },
};

