/**
 * A low-poly human body made of segments between joints, shared by riders and figures.
 *
 * Proportions follow the body height (anthropometric shares of the stature), so a body scale
 * is one number. Kit colours, helmet style, sleeves and leg cover are parameters, which leaves
 * room for the choosable characters later (they change colours, helmet and extras).
 *
 * The caller computes a pose (joint positions) and calls `apply(pose)`; animated bodies do this
 * every frame. `bake()` merges a posed body into one batch for far levels of detail.
 */
import * as THREE from 'three';
import type { BuildContext, Lod } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { loft, colourOf, num, obj, paint, str, v3, type Params } from './kit.ts';

export type Joint =
  | 'pelvis' | 'neck' | 'head'
  | 'hipL' | 'hipR' | 'kneeL' | 'kneeR' | 'ankleL' | 'ankleR' | 'toeL' | 'toeR'
  | 'shoulderL' | 'shoulderR' | 'elbowL' | 'elbowR' | 'wristL' | 'wristR'
  | 'poleL' | 'poleR';

export type Pose = Partial<Record<Joint, THREE.Vector3>>;

/** Lengths derived from the stature, in metres. */
export interface Proportions {
  H: number;
  hipHeight: number;
  hipHalf: number;
  thigh: number;
  shin: number;
  ankle: number;
  foot: number;
  torso: number;
  shoulderHalf: number;
  upperArm: number;
  forearm: number;
  neck: number;
  headR: number;
  girth: number;
}

export function proportions(heightM: number, build = 1): Proportions {
  const H = heightM;
  return {
    H,
    hipHeight: 0.53 * H,
    hipHalf: 0.055 * H * build,
    thigh: 0.245 * H,
    shin: 0.246 * H,
    ankle: 0.039 * H,
    foot: 0.15 * H,
    torso: 0.29 * H,
    shoulderHalf: 0.115 * H * build,
    upperArm: 0.172 * H,
    forearm: 0.157 * H,
    neck: 0.045 * H,
    headR: 0.066 * H,
    girth: build,
  };
}

export interface Kit {
  skin: THREE.Color;
  hair: THREE.Color;
  top: THREE.Color;
  accent: THREE.Color | null;
  bottom: THREE.Color;
  lower: THREE.Color; // shins: skin for shorts, cloth for long trousers or tights
  socks: THREE.Color;
  shoes: THREE.Color;
  gloves: THREE.Color | null;
  helmet: { style: string; colour: THREE.Color } | null;
  headwear: { style: string; colour: THREE.Color } | null; // caps and hats without helmet
  sleeves: 'short' | 'long';
  backpack: THREE.Color | null;
  poles: boolean;
}

/** Reads `body:` and `kit:` of an entry; lists of colours are picked by seed. */
export function readKit(ctx: BuildContext, entry: Params): Kit {
  const body = obj(entry.body), kit = obj(entry.kit);
  const skin = colourOf(ctx, body.skin, 'skin', '#d9a988');
  const maybe = (v: unknown, salt: string, fallback: string) => (v === undefined ? null : colourOf(ctx, v, salt, fallback));
  const helmet = obj(kit.helmet), headwear = obj(kit.headwear);
  const legs = str(kit.legs, 'short');
  const bottom = colourOf(ctx, kit.bottom, 'bottom', '#2a2d33');
  return {
    skin,
    hair: colourOf(ctx, body.hair, 'hair', '#4a3426'),
    top: colourOf(ctx, kit.top, 'top', '#4f6d8a'),
    accent: maybe(kit.accent, 'accent', '#e8e4da'),
    bottom,
    lower: legs === 'long' ? bottom : skin,
    socks: colourOf(ctx, kit.socks, 'socks', '#e9e7e1'),
    shoes: colourOf(ctx, kit.shoes, 'shoes', '#2b2c2e'),
    gloves: maybe(kit.gloves, 'gloves', '#2b2c2e'),
    helmet: helmet.style && helmet.style !== 'none' ? { style: str(helmet.style, 'road'), colour: colourOf(ctx, helmet.colour, 'helmet', '#ecebe6') } : null,
    headwear: headwear.style && headwear.style !== 'none' ? { style: str(headwear.style, 'cap'), colour: colourOf(ctx, headwear.colour, 'headwear', '#6d5b47') } : null,
    sleeves: str(kit.sleeves, 'short') === 'long' ? 'long' : 'short',
    backpack: maybe(kit.backpack, 'backpack', '#6b4a3a'),
    poles: kit.poles === true,
  };
}

const Y = new THREE.Vector3(0, 1, 0);

interface Segment {
  mesh: THREE.Mesh;
  from: Joint;
  to: Joint;
  /** Share of the way from `from` to `to` where the segment starts and ends. */
  span: [number, number];
}

interface Attached {
  mesh: THREE.Mesh;
  at: Joint;
  offset: THREE.Vector3;
}

/** A body of segment meshes. `animated` limbs stay separate meshes; the rest may be baked. */
export class Body {
  readonly group = new THREE.Group();
  readonly p: Proportions;
  private segments: Segment[] = [];
  private attached: Attached[] = [];
  private backpack: THREE.Mesh | null = null;
  private ctx: BuildContext;

  constructor(ctx: BuildContext, kit: Kit, p: Proportions, detail: Lod) {
    this.p = p;
    this.ctx = ctx;
    const sides = [10, 7, 4, 3][detail]!;
    const caps = detail <= 1;
    const m = (c: THREE.Color, rough = 0.85) => paint(ctx, c, rough);
    const g = p.girth;
    const limb = (from: Joint, to: Joint, rFrom: number, rTo: number, colour: THREE.Color, span: [number, number] = [0, 1]) => {
      const geo = new THREE.CylinderGeometry(rTo, rFrom, 1, sides, 1, !caps).translate(0, 0.5, 0);
      this.add(geo, m(colour), from, to, span);
    };

    // Torso: a loft from the hips to the shoulders, with an optional accent band on the chest.
    const torsoRings = (detail <= 1 ? [0, 0.3, 0.6, 0.85, 1] : [0, 0.5, 1]).map((t) => ({
      c: v3(0, t, 0),
      w: (t < 0.4 ? p.hipHalf * 1.75 - t * 0.05 : p.shoulderHalf * (0.75 + 0.25 * t)) * (t > 0.95 ? 0.85 : 1),
      h: 0.1 * p.H * 0.6 * g * (t < 0.4 ? 1 : 1.1) * (t > 0.95 ? 0.7 : 1),
    }));
    const mats = [m(kit.top), m(kit.accent ?? kit.top), m(kit.bottom)];
    const band = kit.accent ? [0.55, 0.75] : [2, 2];
    const torsoGeo = loft(torsoRings, Math.max(4, sides + 2), (c) => (c.y < 0.18 ? 2 : c.y > band[0]! && c.y < band[1]! ? 1 : 0));
    for (const geo of torsoGeo) this.add(geo, mats[geo.userData.group as number]!, 'pelvis', 'neck');

    // Legs.
    for (const s of ['L', 'R'] as const) {
      limb(`hip${s}`, `knee${s}`, 0.072 * p.H * 0.6 * g, 0.05 * p.H * 0.6 * g, kit.bottom);
      if (detail === 0) {
        limb(`knee${s}`, `ankle${s}`, 0.05 * p.H * 0.6, 0.032 * p.H * 0.6, kit.lower, [0, 0.8]);
        limb(`knee${s}`, `ankle${s}`, 0.036 * p.H * 0.6, 0.03 * p.H * 0.6, kit.socks, [0.78, 1]);
      } else limb(`knee${s}`, `ankle${s}`, 0.05 * p.H * 0.6, 0.032 * p.H * 0.6, kit.lower);
      const shoe = new THREE.BoxGeometry(0.095 * p.H * 0.6, 1, 0.07 * p.H * 0.6).translate(0, 0.5, 0);
      this.add(shoe, m(kit.shoes, 0.6), `ankle${s}`, `toe${s}`, [-0.15, 1]);
      if (detail === 0) this.joint(`knee${s}`, 0.05 * p.H * 0.6 * g, kit.bottom, 6, 4);
    }
    // Arms.
    for (const s of ['L', 'R'] as const) {
      limb(`shoulder${s}`, `elbow${s}`, 0.045 * p.H * 0.6 * g, 0.035 * p.H * 0.6, kit.top);
      limb(`elbow${s}`, `wrist${s}`, 0.033 * p.H * 0.6, 0.026 * p.H * 0.6, kit.sleeves === 'long' ? kit.top : kit.skin);
      if (detail <= 1) this.joint(`wrist${s}`, 0.04 * p.H * 0.6, kit.gloves ?? kit.skin, detail === 0 ? 6 : 4, detail === 0 ? 4 : 3, v3(0, 0, -0.02));
      if (detail === 0) this.joint(`shoulder${s}`, 0.05 * p.H * 0.6 * g, kit.top, 6, 4);
      if (kit.poles && detail <= 2) limb(`wrist${s}`, `pole${s}`, 0.009, 0.008, new THREE.Color('#5d6466'));
    }
    // Head and what is on it.
    const headSeg = [[12, 8], [8, 6], [6, 4], [4, 3]][detail]!;
    this.joint('head', p.headR, kit.skin, headSeg[0]!, headSeg[1]!);
    if (detail <= 2) {
      if (kit.helmet) {
        const geo = new THREE.SphereGeometry(p.headR * 1.14, headSeg[0]!, Math.max(2, headSeg[1]! / 2), 0, Math.PI * 2, 0, Math.PI / 2);
        geo.scale(1, 0.95, kit.helmet.style === 'road' ? 1.3 : 1.12);
        this.attach(geo, m(kit.helmet.colour, 0.4), 'head', v3(0, p.headR * 0.1, kit.helmet.style === 'road' ? p.headR * 0.15 : 0));
        if (kit.helmet.style === 'mtb' && detail <= 1) this.attach(new THREE.BoxGeometry(p.headR * 1.8, 0.012, p.headR * 0.6), m(kit.helmet.colour, 0.4), 'head', v3(0, p.headR * 0.55, -p.headR * 1.1));
      } else {
        const hairGeo = new THREE.SphereGeometry(p.headR * 1.04, headSeg[0]!, Math.max(2, headSeg[1]! / 2), 0, Math.PI * 2, 0, Math.PI * 0.55);
        this.attach(hairGeo, m(kit.headwear?.colour ?? kit.hair, 0.9), 'head', v3(0, p.headR * 0.08, p.headR * 0.06));
        if (kit.headwear && detail <= 1) {
          const brim = kit.headwear.style === 'hat' ? new THREE.CylinderGeometry(p.headR * 1.7, p.headR * 1.7, 0.01, headSeg[0]!) : new THREE.BoxGeometry(p.headR * 1.3, 0.01, p.headR * 0.9);
          this.attach(brim, m(kit.headwear.colour, 0.9), 'head', kit.headwear.style === 'hat' ? v3(0, p.headR * 0.35, 0) : v3(0, p.headR * 0.4, -p.headR * 1.05));
        }
      }
    }
    if (kit.backpack && detail <= 2) {
      const geo = new THREE.BoxGeometry(p.shoulderHalf * 1.5, 1, 0.16 * p.H * 0.6).translate(0, 0.5, 0);
      this.backpack = new THREE.Mesh(geo, m(kit.backpack));
      this.group.add(this.backpack);
    }
  }

  private add(geometry: THREE.BufferGeometry, material: THREE.Material, from: Joint, to: Joint, span: [number, number] = [0, 1]): void {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    this.segments.push({ mesh, from, to, span });
    this.group.add(mesh);
  }

  private joint(at: Joint, r: number, colour: THREE.Color, ws: number, hs: number, offset = v3(0, 0, 0)): void {
    this.attach(new THREE.SphereGeometry(r, ws, hs), paint(this.ctx, colour, 0.85), at, offset);
  }

  private attach(geometry: THREE.BufferGeometry, material: THREE.Material, at: Joint, offset: THREE.Vector3): void {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    this.attached.push({ mesh, at, offset });
    this.group.add(mesh);
  }

  /** Moves every segment to the joints of a pose. Missing joints hide their segments. */
  apply(pose: Pose): void {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
    for (const s of this.segments) {
      const pa = pose[s.from], pb = pose[s.to];
      s.mesh.visible = !!(pa && pb);
      if (!pa || !pb) continue;
      a.copy(pa).lerp(pb, s.span[0]);
      b.copy(pa).lerp(pb, s.span[1]);
      d.copy(b).sub(a);
      const len = Math.max(1e-4, d.length());
      s.mesh.position.copy(a);
      s.mesh.quaternion.setFromUnitVectors(Y, d.multiplyScalar(1 / len));
      s.mesh.scale.set(1, len, 1);
    }
    for (const t of this.attached) {
      const p = pose[t.at];
      t.mesh.visible = !!p;
      if (p) t.mesh.position.copy(p).add(t.offset);
    }
    if (this.backpack && pose.pelvis && pose.neck) {
      const up = pose.neck.clone().sub(pose.pelvis);
      const back = v3(0, -up.z, up.y).normalize().multiplyScalar(-1);
      if (back.z < 0) back.negate();
      const from = pose.pelvis.clone().lerp(pose.neck, 0.3).addScaledVector(back, 0.1 * this.p.H * 0.6 + 0.06);
      const to = pose.pelvis.clone().lerp(pose.neck, 0.95).addScaledVector(back, 0.1 * this.p.H * 0.6 + 0.06);
      d.copy(to).sub(from);
      const len = d.length();
      this.backpack.position.copy(from);
      this.backpack.quaternion.setFromUnitVectors(Y, d.multiplyScalar(1 / len));
      this.backpack.scale.set(1, len, 1);
    }
  }

  /** Merges the posed body into a batch (for static levels of detail). Frees the meshes. */
  bake(batch: MeshBatch, matrix = new THREE.Matrix4()): void {
    this.group.updateMatrixWorld(true);
    const inverse = this.group.matrixWorld.clone().invert();
    for (const child of [...this.group.children]) {
      const mesh = child as THREE.Mesh;
      if (!mesh.visible || !mesh.geometry) continue;
      const m = matrix.clone().multiply(inverse).multiply(mesh.matrixWorld);
      batch.add(mesh.geometry, mesh.material as THREE.Material, m);
    }
    this.dispose();
  }

  dispose(): void {
    for (const child of this.group.children) (child as THREE.Mesh).geometry?.dispose();
    this.group.clear();
  }
}

/** Two-bone inverse kinematics: the middle joint for a root, an end and a bend direction. */
export function solveTwoBone(root: THREE.Vector3, end: THREE.Vector3, l1: number, l2: number, bend: THREE.Vector3): THREE.Vector3 {
  const d = end.clone().sub(root);
  const dist = Math.min(Math.max(d.length(), Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-4);
  const u = d.normalize();
  const cosA = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist);
  const a = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const n = bend.clone().addScaledVector(u, -bend.dot(u));
  if (n.lengthSq() < 1e-10) n.set(0, 0, -1);
  n.normalize();
  return root.clone().addScaledVector(u, l1 * Math.cos(a)).addScaledVector(n, l1 * Math.sin(a));
}

/** Reads `body.heightM` and `body.build` with a seeded spread of a few per cent. */
export function bodySize(entry: Params, seed01: number): { height: number; build: number } {
  const body = obj(entry.body);
  const h = num(body.heightM, 1.76), spread = num(body.heightSpreadM, 0);
  return { height: h + (seed01 * 2 - 1) * spread, build: num(body.build, 1) };
}
