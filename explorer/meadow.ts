/**
 * Near ground cover: grass tufts and flowers as small 3D plants around the camera, on open ground
 * only (the same slots as the terrain's shadow lift and flowers, terrain.ts), and only where the
 * aerial photo shows vegetation there. The rules are the same everywhere:
 *
 * - candidates lie on a world-anchored grid (0.4 m for tufts, 0.3 m for flowers) with a hashed
 *   jitter, so a plant stays where it is when the camera moves and the scatter regenerates;
 * - density: tufts from the photo's greenness (a lawn is dense, a dry or trodden patch sparse);
 *   flowers from the surface's catalogue rate (flowered scatter parts: per100m2 × chance) × BLOOM,
 *   in patches (two value noises), each colour in patches of its own;
 * - a tuft takes the photo's colour at its foot (varied ±15 %), so it never contradicts the photo;
 *   its blades are darker at the foot and lighter at the tip (the grass shades itself) and lit
 *   as foliage (generators/vegetation/foliage.ts: wrapped light, sunlight through the blades,
 *   wind);
 * - where: open ground, wild cover (a land cover whose ground layer is vegetation) and built
 *   ground (villages: the lawns between the houses), wherever the photo is green (`at`);
 * - green means vegetation (`green`): green over red and blue together and over blue alone, with
 *   some colour at all (a grey pixel with a faint green cast is paving: chroma under about 10 %
 *   of its brightness gets nothing; grey-cyan paving, shade and the smears left where the photo
 *   was cleared of the ways are not grass);
 * - height: open ground whose catalogue surface flowers (meadows, pastures) and wild cover grow
 *   0.2–0.55 m tall grass, other open ground and built ground (lawns, parks) 0.08–0.26 m;
 * - beyond 10 m the tufts thin out to half towards the radius and grow a little wider instead;
 * - plants shrink to nothing towards the radius (no popping edge); everything is regenerated when
 *   the camera has moved 4 m, within a few milliseconds.
 *
 * Three instanced meshes, one draw call each: about 12 000 tufts (18 triangles each) within 24 m,
 * 6 000 flowers within 34 m at most (with the camera above 40 m nothing is drawn).
 */
import * as THREE from 'three';
import { foliageMaterial } from '../generators/vegetation/foliage.ts';
import { OPEN_STRIDE, type GroundLayers, type Heightfield } from './terrain.ts';

const TUFT_R = 24, TUFT_CELL = 0.3;
const FLOWER_R = 34, FLOWER_CELL = 0.3;
const MAX_TUFTS = 20000, MAX_FLOWERS = 8000;
/** Flower heads per flowered catalogue tuft (see terrain.ts BLOOM). */
const BLOOM = 12;
const MOVE_M = 4;
const MAX_EYE_M = 40;

function hash(x: number, z: number, k: number): number {
  let h = (Math.imul(x | 0, 1597334677) ^ Math.imul(z | 0, 3812015801) ^ Math.imul(k, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
function noise(x: number, z: number, k: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  let fx = x - ix, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx);
  fz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz, k), b = hash(ix + 1, iz, k), c = hash(ix, iz + 1, k), d = hash(ix + 1, iz + 1, k);
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
}

/**
 * A tuft: ten narrow blades rooted over a small patch, 1 m tall (scaled per instance), mostly
 * upright with a slight outward lean, so a clump reads as grass and not as a rosette. A blade is a
 * bent, tapering strip (a quad to its middle, then the tip: three triangles), drawn from both
 * sides, darker at the foot and lighter at the tip (vertex colours times the instance colour);
 * normals mostly up (lit like the ground under them, never black on their back side).
 */
function tuftGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], col: number[] = [];
  const BLADES = 10;
  for (let b = 0; b < BLADES; b++) {
    const a = (b / BLADES) * Math.PI * 2 + 2.4 * b;
    const lean = 0.1 + 0.06 * (b % 4);
    const tall = 0.55 + (0.45 * ((b * 7) % 10)) / 9;
    const dx = Math.cos(a), dz = Math.sin(a);
    // Roots spread over a patch of about a tenth of the height.
    const r = 0.03 + 0.07 * (((b * 3) % 5) / 4), fx = dx * r, fz = dz * r;
    const w = 0.016, ox = -dz * w, oz = dx * w;
    // The blade bends: a third of its lean at the middle, all of it at the tip.
    const mx = fx + dx * lean * tall * 0.3, my = tall * 0.55, mz = fz + dz * lean * tall * 0.3;
    const bl = [fx + ox, 0, fz + oz], br = [fx - ox, 0, fz - oz];
    const ml = [mx + ox * 0.6, my, mz + oz * 0.6], mr = [mx - ox * 0.6, my, mz - oz * 0.6];
    const tip = [fx + dx * lean * tall, tall, fz + dz * lean * tall];
    const shade = { foot: 0.55, middle: 0.88, tip: 1.12 };
    const put = (v: number[], c: number) => (pos.push(v[0]!, v[1]!, v[2]!), col.push(c, c, c), nrm.push(dx * 0.3, 0.95, dz * 0.3));
    put(bl, shade.foot), put(br, shade.foot), put(mr, shade.middle);
    put(bl, shade.foot), put(mr, shade.middle), put(ml, shade.middle);
    put(ml, shade.middle), put(mr, shade.middle), put(tip, shade.tip);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** A flower: a thin stalk (green) and a head (instance colour), 1 m tall (scaled per instance). */
function stalkGeometry(): THREE.BufferGeometry {
  const one = [-0.02, 0, 0, 0.02, 0, 0, 0, 1, 0, 0, 0, -0.02, 0, 0, 0.02, 0, 1, 0];
  const back = [0.02, 0, 0, -0.02, 0, 0, 0, 1, 0, 0, 0, 0.02, 0, 0, -0.02, 0, 1, 0];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...one, ...back], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(12).fill([0, 1, 0]).flat(), 3));
  return g;
}
function headGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.11, 0);
  g.scale(1, 0.55, 1);
  g.translate(0, 1, 0);
  return g;
}

export class Meadow {
  readonly group = new THREE.Group();
  private tufts: THREE.InstancedMesh;
  private stalks: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  private last = new THREE.Vector3(1e9, 0, 0);
  private photo: Uint8ClampedArray;
  private photoSize: number;
  private colours: THREE.Color[][] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();
  private c = new THREE.Color();
  private up = new THREE.Vector3(0, 1, 0);

  private field: Heightfield;
  private ground: GroundLayers;
  private paved: Uint8Array;
  private pavedSize: number;

  /** `paved`: the ways' paved footprint on a square grid (ortho.ts pavedMask), no plants there. */
  constructor(field: Heightfield, ground: GroundLayers, photo: HTMLCanvasElement, paved: Uint8Array) {
    this.field = field;
    this.ground = ground;
    this.paved = paved;
    this.pavedSize = Math.round(Math.sqrt(paved.length));
    this.group.name = 'meadow';
    // The photo at the land-cover grid (about 1.5 m), read once.
    const S = Math.min(2048, photo.width);
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const ctx = cv.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(photo, 0, 0, S, S);
    this.photo = ctx.getImageData(0, 0, S, S).data;
    this.photoSize = S;
    cv.width = 0;
    for (let slot = 0; slot < ground.open.length / OPEN_STRIDE; slot++) {
      const o = slot * OPEN_STRIDE;
      this.colours.push([0, 1, 2].map((k) => new THREE.Color().setRGB(ground.open[o + 4 + k * 4]!, ground.open[o + 5 + k * 4]!, ground.open[o + 6 + k * 4]!)));
    }
    const grass = foliageMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), {
      translucent: true,
      sway: 0.06,
      flutter: false,
      wrap: 0.6,
    });
    const stalk = new THREE.MeshStandardMaterial({ color: '#4f6b2a', roughness: 0.9 });
    const head = new THREE.MeshStandardMaterial({ roughness: 0.7 });
    this.tufts = new THREE.InstancedMesh(tuftGeometry(), grass, MAX_TUFTS);
    this.stalks = new THREE.InstancedMesh(stalkGeometry(), stalk, MAX_FLOWERS);
    this.heads = new THREE.InstancedMesh(headGeometry(), head, MAX_FLOWERS);
    for (const im of [this.tufts, this.stalks, this.heads]) {
      im.count = 0;
      im.frustumCulled = false;
      im.receiveShadow = true;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(im);
    }
    this.tufts.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_TUFTS * 3), 3);
    this.heads.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLOWERS * 3), 3);
  }

  /**
   * Land-cover slot, the photo's sRGB colour (0–1) at x, z, and where grass may grow (`grass`:
   * 0 none, 1 lawn, 2 meadow). Open ground (a slot) as before; besides it, wherever the land
   * cover's ground layer is vegetation (wild cover: scrub, heath) or the built-ground grain (a
   * village or quarter: the lawns between the houses), the photo decides like the terrain's
   * grain does (`update`). Never on paved ways, forest floor, rock or water.
   */
  private at(x: number, z: number): { slot: number; grass: number; r: number; g: number; b: number } {
    const half = this.field.half, size = this.ground.size, S = this.photoSize;
    const u = (x + half) / (2 * half), v = (z + half) / (2 * half);
    if (u < 0 || v < 0 || u >= 1 || v >= 1) return { slot: 0, grass: 0, r: 0, g: 0, b: 0 };
    const P = this.pavedSize;
    const paved = this.paved[Math.floor(v * P) * P + Math.floor(u * P)];
    const cell = Math.floor(v * size) * size + Math.floor(u * size);
    const slot = paved ? 0 : this.ground.slots[cell]!;
    const layer = this.ground.layers[cell]! - 1;
    const wild = layer >= 0 && this.ground.info[layer * 4 + 2] === 1;
    const built = layer >= 0 && layer === this.ground.grain;
    const grass = paved ? 0 : slot ? (this.ground.open[slot * OPEN_STRIDE]! > 0 ? 2 : 1) : wild ? 2 : built ? 1 : 0;
    const i = (Math.floor(v * S) * S + Math.floor(u * S)) * 4;
    return { slot, grass, r: this.photo[i]! / 255, g: this.photo[i + 1]! / 255, b: this.photo[i + 2]! / 255 };
  }

  /**
   * Greenness of the photo (sRGB 0-1) as vegetation: 2g - r - b, but at most twice g - b, so a
   * grey-cyan pixel (paving, shade) is not green, and none on a nearly grey pixel.
   */
  private green(a: { r: number; g: number; b: number }): number {
    const hi = Math.max(a.r, a.g, a.b), lo = Math.min(a.r, a.g, a.b);
    return Math.min(2 * a.g - a.r - a.b, 2 * (a.g - a.b)) * THREE.MathUtils.smoothstep((hi - lo) / Math.max(hi, 0.01), 0.06, 0.14);
  }

  update(eye: THREE.Vector3, enabled: boolean): void {
    const ground = this.field.at(eye.x, eye.z);
    const show = enabled && eye.y - ground < MAX_EYE_M;
    this.group.visible = show;
    if (!show || eye.distanceToSquared(this.last) < MOVE_M * MOVE_M) return;
    this.last.copy(eye);
    let nt = 0, nf = 0;
    // Tufts.
    for (let gz = Math.floor((eye.z - TUFT_R) / TUFT_CELL); gz <= (eye.z + TUFT_R) / TUFT_CELL && nt < MAX_TUFTS; gz++) {
      for (let gx = Math.floor((eye.x - TUFT_R) / TUFT_CELL); gx <= (eye.x + TUFT_R) / TUFT_CELL && nt < MAX_TUFTS; gx++) {
        const x = (gx + hash(gx, gz, 1)) * TUFT_CELL, z = (gz + hash(gx, gz, 2)) * TUFT_CELL;
        const d = Math.hypot(x - eye.x, z - eye.z);
        if (d > TUFT_R) continue;
        const a = this.at(x, z);
        if (!a.grass) continue;
        const green = this.green(a);
        const lum = 0.3 * a.r + 0.59 * a.g + 0.11 * a.b;
        const keep = THREE.MathUtils.smoothstep(green, 0.02, 0.12) * THREE.MathUtils.smoothstep(lum, 0.08, 0.18);
        // Thinner beyond 10 m (half at the radius), the remaining tufts a little wider.
        const thin = 1 - 0.5 * THREE.MathUtils.smoothstep(d, 10, TUFT_R);
        if (hash(gx, gz, 3) > 0.85 * keep * thin) continue;
        const fade = 1 - THREE.MathUtils.smoothstep(d, TUFT_R * 0.6, TUFT_R);
        // Meadows, pastures and wild cover grow tall, lawns short.
        const meadow = a.grass === 2;
        const tall = 0.5 * (hash(gx, gz, 4) + hash(gx, gz, 4) * hash(gx, gz, 7));
        const h = (meadow ? 0.2 + 0.35 * tall : 0.08 + 0.18 * tall) * fade;
        const wide = 1.25 / Math.sqrt(thin);
        this.q.setFromAxisAngle(this.up, hash(gx, gz, 5) * Math.PI * 2);
        this.s.set(h * wide, h, h * wide);
        this.p.set(x, this.field.at(x, z) - 0.01, z);
        this.tufts.setMatrixAt(nt, this.m.compose(this.p, this.q, this.s));
        const k = 0.95 + 0.3 * hash(gx, gz, 6);
        this.c.setRGB(a.r * k, a.g * k, a.b * k, THREE.SRGBColorSpace);
        this.tufts.setColorAt(nt, this.c);
        nt++;
      }
    }
    // Flowers.
    for (let gz = Math.floor((eye.z - FLOWER_R) / FLOWER_CELL); gz <= (eye.z + FLOWER_R) / FLOWER_CELL && nf < MAX_FLOWERS; gz++) {
      for (let gx = Math.floor((eye.x - FLOWER_R) / FLOWER_CELL); gx <= (eye.x + FLOWER_R) / FLOWER_CELL && nf < MAX_FLOWERS; gx++) {
        const x = (gx + hash(gx, gz, 11)) * FLOWER_CELL, z = (gz + hash(gx, gz, 12)) * FLOWER_CELL;
        const d = Math.hypot(x - eye.x, z - eye.z);
        if (d > FLOWER_R) continue;
        const a = this.at(x, z);
        const rate = this.ground.open[a.slot * OPEN_STRIDE]!;
        if (!a.slot || !rate) continue;
        // Only on lit, green photo: a dark photo is the shade of a forest edge or its floor.
        if (this.green(a) < 0.03 || 0.3 * a.r + 0.59 * a.g + 0.11 * a.b < 0.14) continue;
        const kind = Math.floor(hash(gx, gz, 13) * 3);
        const patchy = 0.65 * noise(x / 6.5, z / 6.5, 21) + 0.55 * noise(x / 23, z / 23, 22);
        const own = noise(x / 4, z / 4, 30 + kind);
        const per = rate * BLOOM * 2.2 * THREE.MathUtils.smoothstep(patchy, 0.3, 1.05) * THREE.MathUtils.smoothstep(own, 0.25, 0.75);
        if (hash(gx, gz, 14) > per * FLOWER_CELL * FLOWER_CELL) continue;
        const fade = 1 - THREE.MathUtils.smoothstep(d, FLOWER_R * 0.6, FLOWER_R);
        const h = (0.18 + 0.22 * hash(gx, gz, 15)) * fade;
        this.q.setFromAxisAngle(this.up, hash(gx, gz, 16) * Math.PI * 2);
        this.s.set(h, h, h);
        this.p.set(x, this.field.at(x, z) - 0.01, z);
        this.m.compose(this.p, this.q, this.s);
        this.stalks.setMatrixAt(nf, this.m);
        this.heads.setMatrixAt(nf, this.m);
        this.heads.setColorAt(nf, this.colours[a.slot]![kind]!);
        nf++;
      }
    }
    this.tufts.count = nt;
    this.stalks.count = this.heads.count = nf;
    for (const im of [this.tufts, this.stalks, this.heads]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const im of [this.tufts, this.stalks, this.heads]) {
      im.geometry.dispose();
      (im.material as THREE.Material).dispose();
      im.dispose();
    }
  }
}
