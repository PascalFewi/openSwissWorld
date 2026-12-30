/**
 * Near and middle trees and shrubs as GPT drew them: alpha-masked leaf and needle cards.
 *
 * A faithful port of GPT chapter 04 `src/plants.js` (`plant()` at levels 0 and 1, and the
 * `texture()` masks). Only the interfaces changed: the type's `cards:` block replaces GPT's
 * index checks, randomness comes from core/random.ts, and the result is a few meshes instead of
 * instanced batches. Far levels (2, 3) stay with plant.ts (solid silhouettes).
 *
 * Forms (the branches of GPT's `plant()`):
 * - `whorls`   spruce, fir, larch, upright mountain pine, blue spruce, generic conifer:
 *              a stack of shaded cones with radial needle sprays.
 * - `columns`  cypress, thuja: leaf puffs stacked on the trunk.
 * - `palm`     a trunk and fronds.
 * - `masses`   broadleaf trees, pines with tufts, shrubs, dead trees: limbs from the trunk, each
 *              ending in a leaf puff (a shaded core and crossed leaf cards).
 *
 * Every vertex carries its colour (GPT shaded each puff and card by height and seed), so a plant
 * is one solid mesh (bark, cores, fruit) and one mesh per mask (`leaves`, `spray`, `palm`).
 *
 * The masks are 384 px canvases drawn once per material kit, grey leaves on transparent ground,
 * cut at alpha 0.34. In Node (tests, pack) there is no canvas: cards are plain quads.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Entry } from '../../core/catalogue.ts';
import type { BuildContext, Built, Lod } from '../../core/generator.ts';
import type { MaterialKit } from '../../core/materials.ts';
import type { Rng } from '../../core/random.ts';
import { foliageMaterial, TREE_SWAY } from './foliage.ts';

const { sin, cos, PI, pow, min } = Math;
const V = THREE.Vector3;
const UP = new V(0, 1, 0);

export type CardForm = 'whorls' | 'columns' | 'palm' | 'masses';
export type Mask = 'leaves' | 'spray' | 'fern' | 'palm' | 'flower';

/** The `cards:` block of a tree or shrub type. Unset values are GPT's defaults. */
export interface Cards {
  form: CardForm;
  /** whorls: cone radius (1 − f)^profile (fir 0.52). */
  profile: number;
  /** whorls: height of the spray tips relative to the whorl radius (fir +0.12, larch −0.14). */
  lift: number;
  /** columns: `taper` (thuja, narrowing to the top) or `spindle` (cypress). */
  outline: 'taper' | 'spindle';
  /** masses: visible trunk relative to the height. */
  trunk: number;
  /** masses: trunk radius relative to the height (oak 0.031). */
  trunkRadius: number;
  /** masses: limbs (and leaf puffs) at the nearest level. */
  limbs: number;
  /** masses: limb radius relative to the height. */
  limbRadius: number;
  /** masses: how far the elbow of a limb sags, relative to the height (oak 0.092). */
  sag: number;
  /** masses: crown outline sin(…)^envelope; 0 keeps every limb at full reach (Scots pine). */
  envelope: number;
  /** masses: puff radius relative to the crown diameter. */
  puff: number;
  /** masses: puff height relative to the crown height. */
  puffHeight: number;
  /** masses: hanging spray curtains (willow, birch), length relative to the height; 0 none. */
  hang: number;
  /** masses: seeded extra hanging length relative to the height. */
  hangVary: number;
  /** masses: bare limbs (dead tree, snag). */
  bare: boolean;
  /** masses: twigs at the ends of bare limbs. */
  twigs: boolean;
}

const DEFAULTS: Cards = {
  form: 'masses',
  profile: 0.77,
  lift: -0.28,
  outline: 'taper',
  trunk: 0.74,
  trunkRadius: 0.021,
  limbs: 21,
  limbRadius: 0.012,
  sag: 0.037,
  envelope: 0.65,
  puff: 0.207,
  puffHeight: 0.221,
  hang: 0,
  hangVary: 0,
  bare: false,
  twigs: true,
};

export function cardsOf(entry: Entry): Cards | undefined {
  const own = entry.cards as Partial<Cards> | undefined;
  return own?.form ? { ...DEFAULTS, ...own } : undefined;
}

// ---------------------------------------------------------------------------------------------
// Masks (GPT `texture(kind)`)

function canvasAvailable(): boolean {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

function drawMask(kind: Mask): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const c = canvas.getContext('2d')!;
  let seed = 7483;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const line = (x: number, y: number, u: number, v: number, w: number, colour: string) => {
    c.strokeStyle = colour;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  };
  const leaf = (x: number, y: number, w: number, h: number, a: number) => {
    const v = 136 + Math.floor(rand() * 119);
    c.fillStyle = `rgb(${v},${v},${v})`;
    c.beginPath();
    c.ellipse(x, y, w, h, a, 0, PI * 2);
    c.fill();
  };
  if (kind === 'flower') {
    for (let j = 0; j < 8; j++) {
      const a = (j * PI) / 4;
      c.fillStyle = '#fff';
      c.beginPath();
      c.ellipse(192 + sin(a) * 89, 192 + cos(a) * 89, 44, 89, -a, 0, PI * 2);
      c.fill();
    }
  } else if (kind === 'spray' || kind === 'fern' || kind === 'palm') {
    // A midrib with side ribs: needle sprays carry tufts of needles, fronds one leaflet per rib.
    const pine = kind === 'spray';
    line(192, 379, 192, 8, 5, '#888');
    for (const e of [-1, 1])
      for (let j = 1; j < 47; j++) {
        const y = 370 - j * 7.6;
        const span = pow(y / 384, 0.63) * (pine ? 0.53 + rand() * 0.47 : sin((j / 47) * PI) ** 0.4) * 171;
        const x = 192 + e * span, b = y - 14 - span * (pine ? 0.57 : 0.36);
        line(192, y, x, b, 2, '#aaa');
        if (pine) for (let n = 0; n < 38; n++) {
          const a = rand();
          leaf(192 + e * span * a + rand() * 13 - 6, y + (b - y) * a + rand() * 18 - 9, 3 + rand() * 3, 11 + rand() * 14, e * 0.63);
        }
        else leaf((x + 192) / 2, (y + b) / 2, kind === 'fern' ? 5 : 6, Math.hypot(x - 192, b - y) / 2, e * 1.13);
      }
  } else {
    // A twig cluster: 75 twigs from the centre, each with a cloud of small leaves, kept inside
    // a ragged circle (never out to the canvas edge: a card must not show its square outline).
    for (let j = 0; j < 75; j++) {
      const a = j * 2.4, r = Math.sqrt(rand()) * (96 + 26 * sin(a * 3 + 1)), x = 192 + sin(a) * r, y = 192 + cos(a) * r;
      line(192, 192, x, y, 2, '#888');
      for (let n = 0; n < 34; n++) {
        const q = rand() * 6.28, b = rand() * 38;
        leaf(x + b * sin(q), y + b * cos(q), 3 + rand() * 5, 6 + rand() * 7, q);
      }
    }
  }
  return canvas;
}

interface Kit {
  /** Leaf masks, and far silhouettes under `far|<id>|<bare>`. */
  masks: Map<string, THREE.Texture>;
  materials: Map<string, THREE.Material>;
}
const kits = new WeakMap<MaterialKit, Kit>();

function kitOf(materials: MaterialKit): Kit {
  let kit = kits.get(materials);
  if (!kit) kits.set(materials, (kit = { masks: new Map(), materials: new Map() }));
  return kit;
}

/** The shared mask texture of a kind (browser only). */
export function maskTexture(materials: MaterialKit, kind: Mask): THREE.Texture | null {
  if (!canvasAvailable()) return null;
  const kit = kitOf(materials);
  let map = kit.masks.get(kind);
  if (!map) {
    map = new THREE.CanvasTexture(drawMask(kind));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    kit.masks.set(kind, map);
  }
  return map;
}

/**
 * GPT's plant material: vertex colours, double-sided, Lambert; cards cut by their mask and lit
 * by a faint green self-light so the shaded side of a crown is not black. Foliage light
 * (foliage.ts): crown normals, wrapped light, sunlight through the leaves on the cards, wind.
 */
export function cardMaterial(materials: MaterialKit, mask: Mask | null): THREE.Material {
  const kit = kitOf(materials);
  const key = mask ?? 'solid';
  let m = kit.materials.get(key);
  if (!m) {
    const map = mask ? maskTexture(materials, mask) : null;
    m = foliageMaterial(
      new THREE.MeshLambertMaterial({
        emissive: mask ? 0x060a03 : 0x000000,
        vertexColors: true,
        side: THREE.DoubleSide,
        map,
        alphaTest: map ? 0.34 : 0,
      }),
      { translucent: !!mask && mask !== 'flower', sway: TREE_SWAY, flutter: !!mask, wrap: mask ? 0.5 : 0.3 },
    );
    kit.materials.set(key, m);
  }
  return m;
}

// ---------------------------------------------------------------------------------------------
// Seasons (GPT `plant(…, season)`)

export type Season = 'summer' | 'autumn' | 'late-autumn' | 'winter' | 'spring';
const SEASONS: Season[] = ['summer', 'autumn', 'late-autumn', 'winter', 'spring'];

/** The type's `seasons:` block. */
export interface Seasons {
  /** Autumn foliage colour (GPT replaced the colour), or `none`. */
  autumn?: string;
  /** Winter: `bare` (deciduous), `snow` (evergreen, frosted), `keep`. */
  winter?: 'bare' | 'snow' | 'keep';
  /** Colour of a bare-needled larch's sprays in winter. */
  winterColour?: string;
  /** Spring tint (fresh leaves, blossom), or `none`. */
  spring?: string;
  /** How much of the spring tint: 0.22 leaves; cherry blossom 0.82. */
  springMix?: number;
}

/**
 * The `season` input: a name (`autumn`) or a sky season ID (`sky/seasons/autumn`). Anything
 * else is summer.
 */
export function seasonOf(inputs: Record<string, unknown>): Season {
  const value = typeof inputs.season === 'string' ? inputs.season.split('/').pop()! : 'summer';
  return SEASONS.includes(value as Season) ? (value as Season) : 'summer';
}

/** GPT's seasonal colours: autumn colour, spring tint, frosted evergreens, bare deciduous trees. */
export function seasonal(entry: Entry, season: Season, colour: THREE.Color): { colour: THREE.Color; bare: boolean } {
  const s = (entry.seasons as Seasons | undefined) ?? {};
  const c = colour.clone();
  const has = (v: string | undefined): v is string => !!v && v !== 'none';
  if ((season === 'autumn' || season === 'late-autumn') && has(s.autumn)) c.set(s.autumn);
  if (season === 'spring' && has(s.spring)) c.lerp(new THREE.Color(s.spring), s.springMix ?? 0.22);
  const cold = season === 'winter' || season === 'late-autumn';
  if (season === 'winter' && s.winter === 'snow') c.lerp(new THREE.Color('#e1edef'), 0.38);
  if (season === 'winter' && has(s.winterColour)) c.set(s.winterColour);
  return { colour: c, bare: cold && s.winter === 'bare' };
}

// ---------------------------------------------------------------------------------------------
// Far level (GPT `plant(…, lod 2)`): two crossed planes with a silhouette drawn per type

/**
 * GPT drew 49 leaf or needle masks along the crown into a 192 px canvas, with the trunk, and
 * lightened them; the material colour tints it. One canvas per type and state (not per plant):
 * it is drawn with the type's nominal proportions. The right half (192 px more) is the crown
 * seen from above, for the horizontal card of `farPlant`.
 */
function drawSilhouette(materials: MaterialKit, entry: Entry, needles: boolean, bare: boolean, bark: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 192;
  const c = canvas.getContext('2d')!;
  const H = Math.max(0.1, Number(entry.heightM) || 10);
  const W = H * (Number(entry.spread) || 0.6), base = H * (Number(entry.base) || 0.2);
  const wide = Math.max(W * 1.56, H * 0.39);
  c.translate(96, 190);
  c.scale(186 / wide, -171 / H);
  c.fillStyle = bark;
  c.fillRect(-H * 0.013, 0, H * 0.026, H * 0.91);
  if (!bare) {
    const img = maskTexture(materials, needles ? 'spray' : 'leaves')!.image as CanvasImageSource;
    // Leaf crowns: lobed and a little lopsided, as the near crowns (`grow`), seeded by the type.
    let seed = [...String(entry.id)].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261);
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const lobes = Array.from({ length: 3 }, () => ({ a: rand() * PI * 2, s: 0.6 + 0.4 * rand() }));
    const lobe = (a: number) => Math.max(...lobes.map((l) => l.s * Math.max(0, Math.cos(a - l.a)) ** 3));
    const mid = base + (H - base) * 0.45;
    for (let j = 0; j < 49; j++) {
      const f = j / 49, y = base + f * (H - base) * 0.86;
      const r = W * (needles ? 0.52 * (1 - f * 0.84) : 0.29 * pow(sin(PI * (0.07 + f * 0.86)), 0.51));
      if (needles) c.drawImage(img, -r, y, r * 2, H * 0.21);
      else {
        const x = r * sin(j * 2.4), w = lobe(Math.atan2(x, y - mid)), k = 0.8 + 0.45 * w;
        // Kept under the top of the plane (1.11 H): a clipped puff left a straight top edge.
        const y0 = y - H * 0.049 * k + H * 0.04 * (w - 0.4), h = H * 0.297 * k;
        c.drawImage(img, x * (0.85 + 0.4 * w) - W * 0.23 * k, Math.min(y0, H * 1.08 - h), W * 0.46 * k, h);
      }
    }
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = '#fff';
    c.globalAlpha = 0.4;
    c.fillRect(-wide, 0, wide * 2, H * 1.2);
    // Fake ambient occlusion (a general rule, as near crowns.ts `crown`): the lower crown and the
    // middle of each plane (the inside of the crown, around the trunk) are darker.
    c.globalAlpha = 1;
    const down = c.createLinearGradient(0, base, 0, H);
    down.addColorStop(0, 'rgba(0,0,0,0.5)');
    down.addColorStop(0.55, 'rgba(0,0,0,0.12)');
    down.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = down;
    c.fillRect(-wide, 0, wide * 2, H * 1.2);
    const inner = c.createLinearGradient(-W * 0.5, 0, W * 0.5, 0);
    inner.addColorStop(0, 'rgba(0,0,0,0)');
    inner.addColorStop(0.5, 'rgba(0,0,0,0.22)');
    inner.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = inner;
    c.fillRect(-wide, 0, wide * 2, H * 1.2);
    // From above: leaf or needle masks in a lobed disc (lobes as the side view), lightened, the
    // rim darker than the sunlit top. Drawn in the right half, inside 68 % of it: a conifer's
    // pyramid has its corners on the half's edges and its sides cut it at 71 %; a leaf crown's
    // flat layers take the whole half.
    c.setTransform(1, 0, 0, 1, 288, 96);
    c.globalCompositeOperation = 'source-over';
    for (let j = 0; j < 36; j++) {
      const a = j * 2.4, w = lobe(a), r = Math.sqrt((j + 0.5) / 36) * 38 * (0.75 + 0.35 * w), k = 0.85 + 0.35 * w;
      c.drawImage(img, r * sin(a) - 20 * k, r * cos(a) - 20 * k, 40 * k, 40 * k);
    }
    c.globalCompositeOperation = 'source-atop';
    c.globalAlpha = 0.4;
    c.fillStyle = '#fff';
    c.fillRect(-96, -96, 192, 192);
    c.globalAlpha = 1;
    const rim = c.createRadialGradient(0, 0, 8, 0, 0, 66);
    rim.addColorStop(0, 'rgba(0,0,0,0)');
    rim.addColorStop(1, 'rgba(0,0,0,0.25)');
    c.fillStyle = rim;
    c.fillRect(-96, -96, 192, 192);
  }
  return canvas;
}

/** A tree or shrub far away: GPT's crossed silhouette (8 triangles) and a crown top (4), one draw call. */
export function farPlant(entry: Entry, ctx: BuildContext, cards: Cards, input: CardPlantInput): Built {
  const { H, W } = input;
  const bare = cards.bare || input.bare;
  const needles = entry.leaf === 'conifer';
  const wide = Math.max(W * 1.56, H * 0.39);
  const kit = kitOf(ctx.materials);
  const colour = bare ? new THREE.Color(input.bark) : input.colour;
  const hex = colour.getHexString();
  const key = `far|${entry.id}|${bare}|${Math.round(colour.r * 40)},${Math.round(colour.g * 40)},${Math.round(colour.b * 40)}`;
  let material = kit.materials.get(key);
  if (!material) {
    let map: THREE.Texture | null = null;
    if (canvasAvailable()) {
      const texKey = `far|${entry.id}|${bare}`;
      map = kit.masks.get(texKey as Mask) ?? null;
      if (!map) {
        map = new THREE.CanvasTexture(drawSilhouette(ctx.materials, entry, needles, bare, input.bark));
        map.colorSpace = THREE.SRGBColorSpace;
        kit.masks.set(texKey as Mask, map);
      }
    }
    const fade = !bare && !needles;
    material = foliageMaterial(new THREE.MeshLambertMaterial({ color: new THREE.Color('#' + hex), map, alphaTest: map ? 0.32 : 0, side: THREE.DoubleSide }), {
      translucent: !bare,
      sway: TREE_SWAY,
      flutter: false,
      wrap: 0.5,
      viewFade: fade,
    });
    kit.materials.set(key, material);
  }
  // Two crossed planes, split once down the middle (8 triangles), with the normals of the
  // crown's envelope (outwards and up, as near crowns), so the far tree is lit as a volume. The
  // crown also gets 4 triangles textured with the crown seen from above (from a plane or a
  // hillside crossed planes alone read as thin shards): a low pyramid on a conifer, whose
  // corners lie on the crossed planes, two flat layers on a leaf crown (a pyramid's ridges and
  // straight edges showed as big shards there). Their normals lean up and out, a dome.
  const planes: THREE.BufferGeometry[] = [0, PI / 2].map((a) => new THREE.PlaneGeometry(wide, H * 1.123, 2, 1).translate(0, H * 0.548, 0).rotateY(a));
  for (const g of planes) {
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.5);
  }
  const base = H * (Number(entry.base) || 0.2);
  if (!bare && needles) {
    const d = W * 0.5, y0 = base + (H - base) * 0.4, y1 = base + (H - base) * 0.72;
    const top = new THREE.BufferGeometry();
    top.setAttribute('position', new THREE.Float32BufferAttribute([d, y0, 0, 0, y0, d, -d, y0, 0, 0, y0, -d, 0, y1, 0], 3));
    top.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(15).fill(0), 3));
    top.setAttribute('uv', new THREE.Float32BufferAttribute([1, 0.5, 0.75, 1, 0.5, 0.5, 0.75, 0, 0.75, 0.5], 2));
    top.userData.up = true;
    top.setIndex([4, 1, 0, 4, 2, 1, 4, 3, 2, 4, 0, 3]);
    planes.push(top);
  } else if (!bare) {
    // A leaf crown: two flat layers instead (2 triangles each), the leafy disc of the top view
    // well inside each square, so no straight edge or ridge shows from above: a wide one at
    // mid crown (as wide as the side view) and a smaller one higher, turned 45°, so the crown
    // reads as stacked lumps. The material fades planes and layers by the view (`viewFade`).
    // Each square is cut to 73 % of the top view (the disc keeps inside 69 %): fewer clear
    // pixels to test.
    const cut = 0.73;
    for (const [s, f, turn] of [[0.8, 0.56, 0], [0.56, 0.84, PI / 4]] as const) {
      const layer = new THREE.PlaneGeometry(W * s * 2 * cut, W * s * 2 * cut).rotateX(-PI / 2).rotateY(turn).translate(0, base + (H - base) * f, 0);
      const uv = layer.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.75 + (uv.getX(i) - 0.5) * 0.5 * cut, 0.5 + (uv.getY(i) - 0.5) * cut);
      layer.userData.up = true;
      planes.push(layer);
    }
  }
  for (const g of planes) {
    const pos = g.getAttribute('position') as THREE.BufferAttribute, nrm = g.getAttribute('normal') as THREE.BufferAttribute;
    const n = new V();
    for (let i = 0; i < pos.count; i++) {
      n.set((pos.getX(i) / (wide / 2)) * 0.9, 0.3 + 0.5 * (pos.getY(i) / H), (pos.getZ(i) / (wide / 2)) * 0.9).normalize();
      if (g.userData.up) n.y += 1.2, n.normalize();
      nrm.setXYZ(i, n.x, n.y, n.z);
    }
  }
  const geometry = mergeGeometries(planes)!;
  planes.forEach((g) => g.dispose());
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  const object = new THREE.Group();
  object.name = entry.id;
  object.add(mesh);
  return { object, size: { width: Math.max(W, 0.5), depth: Math.max(W, 0.5), height: H } };
}

// ---------------------------------------------------------------------------------------------
// Geometry (GPT `add`, `stick`, `card`, `puff`)

/**
 * A crown core's faces each show the dense middle of the leaf mask (a triangle inside its inner
 * 30 %, turned per face): drawn with the mask, a core reads as more leaves, not as a plain
 * polygon (from above, plain cores looked like stacked plates).
 */
function leafyCore(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const a = (i % 3) * 2.094 + Math.floor(i / 3) * 0.9;
    uv.setXY(i, 0.5 + 0.28 * Math.cos(a), 0.5 + 0.28 * Math.sin(a));
  }
  return g;
}

const GEO = {
  stick: new THREE.CylinderGeometry(0.58, 1, 1, 5, 1, true),
  core: leafyCore(),
  card: new THREE.PlaneGeometry(),
  cone: new THREE.ConeGeometry(1, 1, 5),
  log: new THREE.CylinderGeometry(0.92, 1, 1, 10),
  fruit: new THREE.OctahedronGeometry(1),
  /** Ground plants (GPT main.js): a grass blade is an open three-sided cone, stems are rods. */
  blade: new THREE.ConeGeometry(1, 1, 3, 1, true),
  rod: new THREE.CylinderGeometry(1, 1, 1, 6, 1, true),
  box: new THREE.BoxGeometry(),
};
export type Shape = keyof typeof GEO;

/**
 * Vertices with colours per material key (`solid` or a mask), as GPT's `out` object. `place`
 * sets a transform for what follows, so several plants (a hedge of shrubs) share one mesh.
 */
export class Collector {
  /** Per key: positions, uvs, colours, normals and a foliage flag per vertex (crown shading). */
  private out = new Map<string, { v: number[]; u: number[]; c: number[]; n: number[]; f: number[]; p: number[] }>();
  /** The leaf mass being added (`lump`): its centre and radius, in the plant's frame. */
  private lumpAt: [number, number, number, number] = [0, 0, 0, 0];
  private o = new V();
  private m = new THREE.Matrix4();
  private nm = new THREE.Matrix3();
  private placement: THREE.Matrix4 | null = null;

  place(matrix: THREE.Matrix4 | null): this {
    this.placement = matrix;
    return this;
  }

  get empty(): boolean {
    return this.out.size === 0;
  }

  /**
   * `foliage`: part of a crown (leaf and needle cards, crown cores and cones), shaded as one
   * volume by `crown`. Default: everything drawn with a mask.
   */
  add(shape: Shape, p: THREE.Vector3, rot: THREE.Quaternion, w: number, h: number, d: number, colour: THREE.Color | string, key = 'solid', foliage = key !== 'solid'): void {
    let b = this.out.get(key);
    if (!b) this.out.set(key, (b = { v: [], u: [], c: [], n: [], f: [], p: [] }));
    const a = GEO[shape], col = new THREE.Color(colour);
    const pos = a.attributes.position as THREE.BufferAttribute, uv = a.attributes.uv as THREE.BufferAttribute;
    const nrm = a.attributes.normal as THREE.BufferAttribute;
    this.m.compose(p, rot, new V(w, h, d));
    if (this.placement) this.m.premultiply(this.placement);
    this.nm.getNormalMatrix(this.m);
    const count = a.index?.count ?? pos.count;
    for (let j = 0; j < count; j++) {
      const k = a.index ? a.index.getX(j) : j;
      this.o.fromBufferAttribute(pos, k).applyMatrix4(this.m);
      b.v.push(this.o.x, this.o.y, this.o.z);
      b.u.push(uv.getX(k), uv.getY(k));
      b.c.push(col.r, col.g, col.b);
      this.o.fromBufferAttribute(nrm, k).applyMatrix3(this.nm).normalize();
      b.n.push(this.o.x, this.o.y, this.o.z);
      b.f.push(foliage ? 1 : 0);
      b.p.push(...this.lumpAt);
    }
  }

  /**
   * What follows belongs to one leaf mass around `centre` (radius `r`; 0 ends it): `crown` gives
   * its leaves some of the mass's own roundness, so a crown reads as lumps, not one smooth ball.
   */
  lump(centre: THREE.Vector3 | null, r = 0): void {
    if (!centre || r <= 0) {
      this.lumpAt = [0, 0, 0, 0];
      return;
    }
    const c = centre.clone();
    if (this.placement) c.applyMatrix4(this.placement);
    this.lumpAt = [c.x, c.y, c.z, r];
  }

  /** Vertex counts per key so far: what `crown` shades is everything added after it. */
  mark(): Map<string, number> {
    return new Map([...this.out].map(([k, t]) => [k, t.f.length]));
  }

  /**
   * Shades the foliage added since `from` as one crown (a general rule for every plant form):
   * - normals: the crown's envelope (an ellipsoid on the foliage's bounding box) with a slight
   *   upward bias, so the crown is lit as a volume, not card by card; leaves of a leaf mass
   *   (`lump`) take 40 % of their mass's own roundness, so the crown reads as lumps;
   * - fake ambient occlusion in the vertex colours: darker towards the inside of the crown
   *   (towards the trunk) and towards its underside.
   */
  crown(from: Map<string, number>): void {
    const lo = new V(Infinity, Infinity, Infinity), hi = new V(-Infinity, -Infinity, -Infinity);
    for (const [key, t] of this.out) {
      for (let i = from.get(key) ?? 0; i < t.f.length; i++) {
        if (!t.f[i]) continue;
        lo.min(this.o.set(t.v[i * 3]!, t.v[i * 3 + 1]!, t.v[i * 3 + 2]!));
        hi.max(this.o);
      }
    }
    if (!(lo.x <= hi.x)) return;
    const c = lo.clone().add(hi).multiplyScalar(0.5);
    const rx = Math.max(0.15, (hi.x - lo.x) / 2), ry = Math.max(0.15, (hi.y - lo.y) / 2), rz = Math.max(0.15, (hi.z - lo.z) / 2);
    const smooth = (e0: number, e1: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    for (const [key, t] of this.out) {
      for (let i = from.get(key) ?? 0; i < t.f.length; i++) {
        if (!t.f[i]) continue;
        const dx = (t.v[i * 3]! - c.x) / rx, dy = (t.v[i * 3 + 1]! - c.y) / ry, dz = (t.v[i * 3 + 2]! - c.z) / rz;
        const rho = Math.sqrt(dx * dx + dy * dy + dz * dz);
        this.o.set(dx, dy * 0.8 + 0.25, dz).normalize();
        const lr = t.p[i * 4 + 3]!;
        if (lr > 0) {
          const lx = (t.v[i * 3]! - t.p[i * 4]!) / lr, ly = (t.v[i * 3 + 1]! - t.p[i * 4 + 1]!) / lr, lz = (t.v[i * 3 + 2]! - t.p[i * 4 + 2]!) / lr;
          const ll = Math.hypot(lx, ly, lz) || 1;
          this.o.multiplyScalar(0.6).add(new V(lx / ll, ly / ll + 0.2, lz / ll).multiplyScalar(0.4)).normalize();
        }
        t.n[i * 3] = this.o.x;
        t.n[i * 3 + 1] = this.o.y;
        t.n[i * 3 + 2] = this.o.z;
        const ao = (0.45 + 0.55 * smooth(0.1, 0.95, rho)) * (0.7 + 0.3 * smooth(-1, 0.6, dy));
        t.c[i * 3]! *= ao;
        t.c[i * 3 + 1]! *= ao;
        t.c[i * 3 + 2]! *= ao;
      }
    }
  }

  /** Squeezes everything vertically so nothing stands above `height` (the plant's height). */
  fit(height: number): void {
    let top = 0;
    for (const t of this.out.values()) for (let i = 1; i < t.v.length; i += 3) top = Math.max(top, t.v[i]!);
    if (top <= height) return;
    for (const t of this.out.values()) for (let i = 1; i < t.v.length; i += 3) t.v[i]! *= height / top;
  }

  build(name: string, materials: MaterialKit, shadows = true): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    for (const [key, t] of this.out) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(t.v, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(t.u, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(t.c, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(t.n, 3));
      const mesh = new THREE.Mesh(g, cardMaterial(materials, key === 'solid' ? null : (key as Mask)));
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

export interface CardPlantInput {
  H: number;
  W: number;
  base: number;
  lod: Lod;
  r: Rng;
  /** Foliage colour, after the season. */
  colour: THREE.Color;
  bark: string;
  /** Leafless (winter, late autumn): limbs without puffs near, bark only far. */
  bare: boolean;
  /** Fruit or blossom: colour, number and size (octahedron radius, m). */
  accent?: { colour: string; count: number; sizeM: number };
}

/** A plant on its own: one solid mesh and one mesh per mask. */
export function cardPlant(entry: Entry, ctx: BuildContext, cards: Cards, input: CardPlantInput): Built {
  const out = new Collector();
  growCards(out, cards, input);
  // GPT's top whorl reached 4–10 % above the height; a measured height is the tree's top.
  out.fit(input.H);
  const object = out.build(entry.id, ctx.materials);
  return { object, size: { width: Math.max(input.W, 0.5), depth: Math.max(input.W, 0.5), height: input.H } };
}

/** GPT `plant(i, variant, season, lod)` for lod 0 and 1, into a collector. */
export function growCards(out: Collector, cards: Cards, input: CardPlantInput): void {
  const from = out.mark();
  grow(out, cards, input);
  out.crown(from);
}

function grow(out: Collector, cards: Cards, input: CardPlantInput): void {
  const { H, W, base, r, colour: color, bark } = input;
  const lod = Math.min(1, input.lod) as 0 | 1;
  const R = () => r.next();
  const q = new THREE.Quaternion();

  const stick = (a: THREE.Vector3, b: THREE.Vector3, w: number, c: string | THREE.Color = bark, shape: Shape = 'stick') => {
    const v = b.clone().sub(a);
    out.add(shape, a.clone().lerp(b, 0.5), q.setFromUnitVectors(UP, v.clone().normalize()), w, v.length(), w, c);
  };
  const card = (a: THREE.Vector3, b: THREE.Vector3, w: number, col: THREE.Color | string, key: Mask, twist: number) => {
    const d = b.clone().sub(a);
    const rot = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(UP, twist));
    out.add('card', a.clone().lerp(b, 0.5), rot, w, d.length(), 1, col, key);
  };
  const puff = (p: THREE.Vector3, rr: number, h: number) => {
    const col = color.clone().multiplyScalar(0.69 + 0.42 * R() + (p.y / H) * 0.22);
    out.lump(p, Math.max(rr * 0.6, h * 0.6));
    out.add('core', p, q.setFromAxisAngle(UP, R() * 6), rr * 0.54, h * 0.61, rr * 0.56, col.clone().multiplyScalar(0.72), 'leaves', true);
    // Middle distance: seven smaller cards instead of GPT's three large ones (no paper sheets).
    // The leaf mask keeps inside a ragged circle (no square outline), so cards are a little
    // larger near. Every other card lies nearly flat: seen from above (a hillside, a plane),
    // upright cards alone read as thin shards.
    const cards = lod ? 7 : 9, size = lod ? 1.45 : 2.1;
    for (let j = 0; j < cards; j++) {
      const a = j * 2.399, u = p.clone().add(new V(sin(a) * rr * 0.39, (R() - 0.5) * h * 0.64, cos(a) * rr * 0.39));
      const flat = j % 2 === 0, tilt = flat ? -PI / 2 + (R() - 0.5) * 1.1 : (R() - 0.5) * 1.8;
      out.add('card', u, q.setFromEuler(new THREE.Euler(tilt, a, R() - 0.5, flat ? 'YXZ' : 'XYZ')), rr * size, h * size * 1.05, 1, col.clone().multiplyScalar(0.8 + R() * 0.42), 'leaves');
    }
    out.lump(null);
  };

  const root = new V(0, -0.03, 0), end = new V((R() - 0.5) * H * 0.045, H, 0);

  if (cards.form === 'palm') {
    stick(root, end, H * 0.024, bark, 'log');
    for (let j = 0; j < (lod ? 9 : 23); j++) {
      const a = j * 2.4, rr = W * (0.28 + 0.25 * R());
      const p = end.clone().add(new V(sin(a) * rr * 0.48, H * 0.075, cos(a) * rr * 0.48));
      const b = end.clone().add(new V(sin(a) * rr, H * (R() * 0.24 - 0.19), cos(a) * rr));
      stick(end, p, 0.045);
      card(p, b, W * 0.22, color, 'palm', a);
    }
  } else if (cards.form === 'columns') {
    stick(root, end.clone().multiplyScalar(0.87), H * 0.018);
    const n = lod ? 6 : 16;
    for (let j = 0; j < n; j++) {
      const f = (j + 0.5) / n, p = new V(0.025 * W * sin(j), H * (0.115 + 0.79 * f), 0);
      const rr = W * 0.45 * (cards.outline === 'spindle' ? sin((0.115 + 0.88 * f) * PI) ** 0.42 : 1 - f * 0.76);
      puff(p, rr, H * 0.139);
    }
  } else if (cards.form === 'whorls') {
    stick(root, end.clone().multiplyScalar(0.935), H * 0.014);
    const levels = lod ? 8 : 14;
    for (let j = 0; j < levels; j++) {
      const f = (j + 0.28) / levels, y = base + f * (H - base);
      const rr = W * 0.5 * pow(1 - f, cards.profile) * (0.84 + 0.26 * R());
      const p = root.clone().lerp(end, y / H), h = (H - base) / levels;
      out.add('cone', p.clone().add(new V(0, h * 0.25, 0)), q.setFromAxisAngle(UP, R() * 5), rr * (lod ? 0.86 : 0.72), h * 2.14, rr * (lod ? 0.86 : 0.72), color.clone().multiplyScalar(0.63 + 0.49 * f), 'solid', true);
      for (let n = 0; n < (lod ? 7 : 10); n++) {
        const a = n * 2.4 + j * 0.86, r1 = rr * (0.89 + 0.32 * R());
        const b = p.clone().add(new V(sin(a) * r1, r1 * cards.lift + h * 0.17, cos(a) * r1));
        const c = color.clone().multiplyScalar(0.72 + 0.5 * R() + f * 0.25);
        card(p, b, rr * 0.72 + h * 0.26, c, 'spray', a);
        if (!lod) card(p, b, rr * 0.58 + h * 0.26, c, 'spray', a + 1.52);
      }
    }
  } else {
    const trunk = cards.trunk;
    stick(root, end.clone().multiplyScalar(trunk), H * cards.trunkRadius);
    const count = lod ? min(6, cards.limbs) : cards.limbs;
    let fruit = 0;
    // An irregular crown (a general rule for leaf-mass crowns): two to four lobes, the limbs
    // towards a lobe reach further and higher, the others stay short; the whole crown leans a
    // little to one side. Seeded per variant, so neighbours differ.
    const lobes = Array.from({ length: 2 + Math.floor(R() * 3) }, () => ({ a: R() * PI * 2, s: 0.6 + 0.4 * R() }));
    const lobe = (a: number) => Math.max(...lobes.map((l) => l.s * Math.max(0, Math.cos(a - l.a)) ** 3));
    const leanA = R() * PI * 2, lean = W * (0.04 + 0.08 * R());
    for (let j = 0; j < count; j++) {
      const a = j * 2.4 + (R() - 0.5) * 0.5, f = (j + 0.45) / count, w = lobe(a);
      const radius = W * 0.398 * (0.66 + 0.24 * R() + 0.42 * w) * (cards.envelope > 0 ? pow(sin(0.35 + f * 2.69), cards.envelope) : 1);
      const y = base + (H - base) * (0.26 + 0.59 * f + (R() - 0.5) * 0.12 + 0.1 * (w - 0.4));
      const p = end.clone().multiplyScalar(min(trunk, (base + (H - base) * f * 0.61) / H));
      const b = new V(radius * sin(a) + lean * sin(leanA) * f, y, radius * cos(a) + lean * cos(leanA) * f), k = p.clone().lerp(b, 0.54);
      k.y -= H * cards.sag;
      stick(p, k, H * cards.limbRadius);
      if (!lod) stick(k, b, H * 0.007);
      if (cards.bare || input.bare) {
        if (cards.twigs && !lod)
          for (let n = 0; n < 3; n++) stick(b, b.clone().add(new V(W * (R() - 0.5) * 0.26, H * R() * 0.18, W * (R() - 0.5) * 0.31)), H * 0.003);
        continue;
      }
      const big = 0.82 + 0.3 * w + 0.12 * R();
      const rr = W * (lod ? 0.293 : cards.puff) * big, h = (H - base) * cards.puffHeight * big;
      puff(b, rr, h);
      if (!lod && cards.hang > 0)
        for (let n = 0; n < 3; n++) {
          const u = b.clone().add(new V(rr * 0.69 * sin(a + n), 0, rr * 0.69 * cos(a + n)));
          card(u, u.clone().add(new V(0.02, -H * (cards.hang + R() * cards.hangVary), 0.012)), rr * 0.68, color, 'spray', a + n);
        }
      // Fruit or blossom: two on each of the first limbs (GPT: 30 in all).
      if (!lod && input.accent)
        for (let n = 0; n < 2 && fruit < input.accent.count; n++, fruit++) {
          const s = input.accent.sizeM;
          out.add('fruit', b.clone().add(new V(rr * sin(a + n) * 0.89, h * (R() - 0.45), rr * cos(a + n) * 0.89)), q.identity(), s, s, s, input.accent.colour);
        }
    }
  }
}
