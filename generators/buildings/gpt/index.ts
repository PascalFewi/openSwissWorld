/**
 * Runs GPT's chapter 08 model (gpt/model.ts) for a building type and turns its triangles into a
 * few batched meshes with our shared library materials.
 *
 * - The GPT record comes from the YAML `origin.entry` (GPT id); the form from `origin.note`
 *   ("form: Valley station") matched against the record's forms. Silo and greenhouse alternate
 *   forms (bunker silo, polytunnels) are form 1.
 * - Object seed 1 gives GPT's reference look (variation 01, colours 01). Other seeds pick a
 *   geometry variation 1–11 and a palette slot from the seed (GPT's `paletteSlot`), independently.
 * - LOD 0/1/2 are GPT's near/mid/far meshes; LOD 3 is a box with its roof in the same colours.
 * - Materials: GPT texture layers map to our library (plaster, timber, stone, tiles, slabs, sheet
 *   metal, asphalt, gravel, cobbles, grass, rock, the five trims) plus our brick, shingle and log
 *   materials; GPT's glass keeps its fake sky reflection (glassMaterial). Faces are
 *   double-sided like GPT's (its model does not keep a consistent winding).
 * - GPT's front faces +z; the model is turned half a turn so the front faces -z (our convention).
 */
import * as THREE from 'three';
import type { Entry } from '../../../core/catalogue.ts';
import type { Built, BuildContext } from '../../../core/generator.ts';
import { MeshBatch } from '../../../core/geometry.ts';
import { seedFor } from '../../../core/random.ts';
import { GPT_TYPES, type GptType } from './data.ts';
import { gptModel, LOGS, SHINGLES } from './model.ts';
import { finishesFor, paletteSlot } from './palette.ts';
import type { Finish } from '../finish.ts';

const LAYER_MATERIAL: Record<number, string> = {
  0: 'materials/wall/plaster',
  1: 'materials/timber/planks',
  2: 'materials/stone/masonry',
  3: 'materials/roof/clay-tiles',
  4: 'materials/roof/stone-slabs',
  5: 'materials/metal/standing-seam',
  6: 'materials/road/asphalt',
  7: 'materials/road/gravel',
  8: 'materials/road/cobbles',
  9: 'materials/ground/grass',
  10: 'materials/ground/rock',
  11: 'materials/trims/generic/window-4',
  12: 'materials/trims/generic/window-6',
  13: 'materials/trims/generic/door-pair',
  14: 'materials/trims/generic/shutter-louvred',
  15: 'materials/trims/generic/ornament-band',
  16: 'materials/wall/plaster',
  19: 'materials/wall/brick',
  [SHINGLES]: 'materials/timber/shingles-scalloped',
  [LOGS]: 'materials/timber/logs',
};

export interface GptRef {
  spec: GptType;
  index: number;
  form: number;
}

/** The GPT record and form an entry was ported from, or undefined (our own types). */
export function gptRefOf(entry: Entry): GptRef | undefined {
  const origin = entry.origin as { source?: string; entry?: string; note?: string } | undefined;
  const own = entry.gpt as { entry?: string; form?: string; set?: Partial<GptType> } | undefined;
  const id = own?.entry ?? (origin?.source === 'gpt-chapter-08' ? origin.entry : undefined);
  if (!id) return undefined;
  const index = GPT_TYPES.findIndex((t) => t.id === id);
  if (index < 0) return undefined;
  const spec = own?.set ? { ...GPT_TYPES[index]!, ...own.set } : GPT_TYPES[index]!;
  const name = (own?.form ?? /form:\s*(.+)$/.exec(origin?.note ?? '')?.[1])?.trim().toLowerCase();
  let form = 0;
  if (name && spec.forms) form = Math.max(0, spec.forms.findIndex((f) => f.toLowerCase() === name));
  else if (name && /bunker silo|polytunnel/.test(name)) form = 1;
  return { spec, index, form };
}

/** Geometry variation and palette slot for an object seed (seed 1 = GPT's reference). */
export function gptVariation(spec: GptType, seed: number): { variant: number; slot: number } {
  if ((seed >>> 0) <= 1) return { variant: 0, slot: 0 };
  return { variant: 1 + (seedFor(seed, 'gpt/variation') % 11), slot: paletteSlot(spec.id, seed) };
}

/**
 * GPT's facade, timber, accent and stone colours for an object seed, written into our finish, so
 * a type keeps its GPT colours on a measured shell too (and at every LOD).
 */
export function applyGptFinish(finish: Finish, ref: GptRef, seed: number): Finish {
  const { slot } = gptVariation(ref.spec, seed);
  const f = finishesFor(ref.spec, slot, ref.form);
  finish.facade.set(f.wall);
  finish.timber.set(f.wood);
  finish.accent.set(f.shade);
  finish.stone.set(f.stone);
  return finish;
}

/**
 * GPT's look for the shell generator (measured plans too irregular for GPT's model): GPT's roof
 * cover and colour, its white window casings, dark timber trims, iron and sky-lit glass, on top of
 * the facade, timber, accent and stone colours of applyGptFinish. Returns the roof material id.
 */
export function applyGptShellLook(finish: Finish, ref: GptRef, seed: number): string {
  applyGptFinish(finish, ref, seed);
  const { variant } = gptVariation(ref.spec, seed);
  const cover = ref.spec.cover;
  const tiles = ['#9e5133', '#915039', '#794431'];
  const roof = cover === 'metal' ? '#717d7b' : cover === 'glass' ? '#b1c9c2' : cover === 'tile' ? (variant ? tiles[variant % 3]! : '#a3593c')
    : cover === 'shingle' ? '#6c5341' : cover === 'slate' ? '#515968' : '#77746e';
  finish.roof.set(roof);
  finish.frame.set('#f5ebd5');
  finish.dark.set('#473428');
  finish.metal.set('#4d4b45');
  finish.glass.set(new THREE.Color('#75909b').lerp(new THREE.Color('#c9dbe4'), 0.32));
  const roofId = cover === 'metal' ? 5 : cover === 'tile' ? 3 : cover === 'shingle' ? SHINGLES : 4;
  return LAYER_MATERIAL[roofId]!;
}

interface Bucket {
  pos: number[];
  normal: number[];
  uv: number[];
}

/**
 * GPT's glass (layers 17 and 18): its own fake sky reflection, ported from GPT's shader. The
 * reflected ray's height against a wavy horizon and the height on the pane (GPT's metre UVs / 2)
 * scale the colour between 0.32-0.41 (dark, under eaves and canopies) and 1.27-1.36 (sky); layer
 * 18 is greener. (A flat tint lifted towards the sky read far too light in arched openings.)
 */
const glassCache = new Map<string, THREE.MeshStandardMaterial>();
function glassMaterial(layer: number, hex: string): THREE.Material {
  const key = `${layer}|${hex}`;
  let m = glassCache.get(key);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ color: `#${hex}`, roughness: 0.22, metalness: 0, side: THREE.DoubleSide });
  m.defines = { ...(m.defines ?? {}), USE_UV: '' };
  m.customProgramCacheKey = () => `gpt-glass-${layer}`;
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
{
  vec2 tex = vUv * .5;
  vec3 ray = reflect(-normalize(vViewPosition), normalize(vNormal));
  vec3 wr = inverseTransformDirection(ray, viewMatrix);
  float horizon = wr.y + .021 * sin(wr.x * 39.) + .035 * sin(wr.z * 22.);
  float sky = .18 + .41 * tex.y + .30 * smoothstep(-.14, .19, horizon);
  sky += .042 * cos(9. * wr.x + 7. * wr.z);
  sky -= .11 * (1. - smoothstep(0., .06, min(tex.x, 1. - tex.x)));
  sky -= .15 * smoothstep(.92, .99, tex.y);
  diffuseColor.rgb *= mix(vec3(.32, .39, .41), vec3(1.27, 1.31, 1.36), sky);
  ${layer === 18 ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .735, .68), .36);' : ''}
}`,
    );
  };
  glassCache.set(key, m);
  return m;
}

function materialFor(ctx: BuildContext, layer: number, hex: string): THREE.Material {
  const side = THREE.DoubleSide;
  if (layer === 17 || layer === 18) return glassMaterial(layer, hex);
  const id = LAYER_MATERIAL[layer];
  if (layer < 0 || !id) return ctx.materials.plain(`#${hex}`, { roughness: 0.8, side });
  // GPT repeats every surface texture every 2 m (timber 1.62 m), whatever the layer's own
  // repeatMetres; our kit divides the metre UVs by repeatMetres, so scale to GPT's 2 m. (Slate
  // at its library 2.7 m read coarser and flatter than GPT's roofs.) Our own layers keep theirs.
  const own = layer === SHINGLES || layer === LOGS || layer >= 11 && layer <= 15;
  const repeat = Number(ctx.catalogue.entries.get(id)?.repeatMetres) || 0;
  const scale = own || !repeat ? undefined : (layer === 1 ? 1.62 : 2) / repeat;
  return ctx.materials.surface(id, { tint: `#${hex}`, projection: 'uv', side, scale });
}

/** LOD 3: the box and its roof, in the model's colours, placed by `matrix`. */
function massing(batch: MeshBatch, ctx: BuildContext, roofShape: string, rise: number, w: number, d: number, h: number, wall: string, roof: string, matrix: THREE.Matrix4): void {
  const flat = roofShape === 'flat' || roofShape === 'varied' || roofShape === 'cone' || roofShape === 'twin';
  const eave = flat ? h : Math.max(2, h - rise);
  batch.add(new THREE.BoxGeometry(w, eave, d), ctx.materials.plain(wall), matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, eave / 2, 0)));
  if (flat) return;
  const long = roofShape === 'long';
  const g = new THREE.BufferGeometry();
  const A = long ? d / 2 : w / 2, C = long ? w / 2 : d / 2, R = h - eave;
  const p = [-A, 0, -C, A, 0, -C, 0, R, -C, -A, 0, C, 0, R, C, A, 0, C];
  // Two roof planes and two gable triangles (6 triangles).
  const tri = [0, 2, 3, 3, 2, 4, 1, 5, 2, 2, 5, 4, 0, 1, 2, 3, 4, 5];
  const pos: number[] = [];
  for (const i of tri) pos.push(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const m = matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, eave, 0));
  if (long) m.multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
  batch.add(g, ctx.materials.plain(roof, { side: THREE.DoubleSide }), m);
}

/**
 * One run of GPT's model placed in the object: the whole building, or one wing of a measured
 * footprint. `matrix` maps GPT's frame (front +z) into ours; `fit` sets the wall rectangle.
 */
export interface GptPiece {
  spec: GptType;
  matrix: THREE.Matrix4;
  fit?: { w: number; d: number; wing?: boolean };
  /** Place the model's assets (cars, cabins). */
  props: boolean;
  /** Highest point allowed (measured ridge plus chimneys); taller models are scaled down. */
  maxHeight?: number;
}

/** A convex volume as planes `n·p ≤ c` (inside), with its bounding box, in object coordinates. */
interface Volume {
  planes: { n: THREE.Vector3; c: number }[];
  box: THREE.Box3;
}

/**
 * The volume a fitted piece encloses: its wall rectangle up to the roof planes (gable, long,
 * hip/mansard as four pitches, flat/bespoke at the eaves). Pieces of one building are clipped
 * against each other's volumes, so wings meet the main block in clean valleys and no walls,
 * windows or roofs remain inside the other part.
 */
function volumeOf(spec: GptType, fit: { w: number; d: number }, h: number, matrix: THREE.Matrix4): Volume {
  const W = fit.w / 2 - 0.02, D = fit.d / 2 - 0.02, R = Math.max(0, spec.rise), H = Math.max(1, h - R);
  const local: [THREE.Vector3, number][] = [
    [new THREE.Vector3(1, 0, 0), W], [new THREE.Vector3(-1, 0, 0), W],
    [new THREE.Vector3(0, 0, 1), D], [new THREE.Vector3(0, 0, -1), D],
    [new THREE.Vector3(0, -1, 0), 1],
  ];
  const top = H + R;
  const roof = spec.roof;
  if (roof === 'gable' || roof === 'halfhip') for (const k of [-1, 1]) local.push([new THREE.Vector3((k * R) / W, 1, 0), top]);
  else if (roof === 'long') for (const k of [-1, 1]) local.push([new THREE.Vector3(0, 1, (k * R) / D), top]);
  else if (roof === 'hip' || roof === 'mansard') {
    // Hip planes rise from the eaves on every side at one pitch.
    const s = R / Math.min(W, D);
    for (const k of [-1, 1]) local.push([new THREE.Vector3(k * s, 1, 0), H + s * W], [new THREE.Vector3(0, 1, k * s), H + s * D]);
  } else local.push([new THREE.Vector3(0, 1, 0), H]);
  const nm = new THREE.Matrix3().getNormalMatrix(matrix);
  const planes = local.map(([n, c]) => {
    const p = n.clone().multiplyScalar(c / n.lengthSq()).applyMatrix4(matrix);
    const N = n.clone().applyMatrix3(nm).normalize();
    return { n: N, c: N.dot(p) };
  });
  const box = new THREE.Box3();
  for (const x of [-W, W]) for (const z of [-D, D]) for (const y of [-1, top]) box.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(matrix));
  return { planes, box };
}

/** Vertex: position, normal, uv. */
type Vx = [number, number, number, number, number, number, number, number];

const lerpVx = (a: Vx, b: Vx, t: number): Vx => a.map((v, i) => v + (b[i]! - v) * t) as Vx;

/** The parts of a polygon outside a convex volume, as polygons. */
function outside(poly: Vx[], vol: Volume): Vx[][] {
  const out: Vx[][] = [];
  let inside: Vx[][] = [poly];
  for (const { n, c } of vol.planes) {
    const next: Vx[][] = [];
    for (const pg of inside) {
      const d = pg.map((v) => n.x * v[0] + n.y * v[1] + n.z * v[2] - c);
      if (d.every((x) => x <= 1e-4)) { next.push(pg); continue; }
      if (d.every((x) => x >= -1e-4)) { out.push(pg); continue; }
      const o: Vx[] = [], i: Vx[] = [];
      for (let k = 0; k < pg.length; k++) {
        const a = pg[k]!, b = pg[(k + 1) % pg.length]!, da = d[k]!, db = d[(k + 1) % pg.length]!;
        if (da > 0) o.push(a); else i.push(a);
        if ((da > 0) !== (db > 0)) {
          const v = lerpVx(a, b, da / (da - db));
          o.push(v);
          i.push(v);
        }
      }
      if (o.length >= 3) out.push(o);
      if (i.length >= 3) next.push(i);
    }
    inside = next;
    if (!inside.length) break;
  }
  return out;
}

/** Clips a triangle against other pieces' volumes; returns the remaining triangles. */
function clipTriangle(tri: Vx[], volumes: Volume[]): Vx[][] {
  let polys: Vx[][] = [tri];
  const bb = new THREE.Box3();
  for (const vol of volumes) {
    const next: Vx[][] = [];
    for (const pg of polys) {
      bb.makeEmpty();
      for (const v of pg) bb.expandByPoint(new THREE.Vector3(v[0], v[1], v[2]));
      if (!bb.intersectsBox(vol.box)) next.push(pg);
      else next.push(...outside(pg, vol));
    }
    polys = next;
  }
  const tris: Vx[][] = [];
  for (const pg of polys) for (let k = 1; k + 1 < pg.length; k++) tris.push([pg[0]!, pg[k]!, pg[k + 1]!]);
  return tris;
}

/** Our convention without an anchor: half a turn about y, GPT's front (+z) becomes ours (−z). */
export const TURN = new THREE.Matrix4().makeRotationY(Math.PI);

export function buildGpt(entry: Entry, ref: GptRef, ctx: BuildContext, finish: Finish, pieces?: GptPiece[]): Built {
  const { variant, slot } = gptVariation(ref.spec, ctx.seed);
  const lod = Math.min(2, ctx.lod);
  const batch = new MeshBatch();
  const buckets = new Map<string, Bucket>();
  const colour = new THREE.Color();
  const roofLayers = new Set([3, 4, 5, SHINGLES]);
  const placed: { id: string; seed: number; inputs?: Record<string, unknown>; matrix: THREE.Matrix4 }[] = [];
  const p = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  let squeeze = 1;
  const runs = (pieces ?? [{ spec: ref.spec, matrix: TURN, props: true }]).map((piece) => {
    const mesh = gptModel(piece.spec, ref.index, variant, lod, slot, ref.form, piece.fit);
    let matrix = piece.matrix, props = piece.props;
    if (piece.fit) {
      // Bespoke layouts (the industry redesigns, castles) do not follow `fit`: squeeze them into
      // the rectangle (plus their eaves), without their assets.
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < mesh.pos.length; i += 3) {
        x0 = Math.min(x0, mesh.pos[i]!); x1 = Math.max(x1, mesh.pos[i]!);
        z0 = Math.min(z0, mesh.pos[i + 2]!); z1 = Math.max(z1, mesh.pos[i + 2]!);
      }
      const room = 2 * piece.spec.eave + 1.5;
      const sx = Math.min(1, (piece.fit.w + room) / Math.max(1e-3, x1 - x0)), sz = Math.min(1, (piece.fit.d + room) / Math.max(1e-3, z1 - z0));
      squeeze = Math.min(squeeze, sx, sz);
      if (piece.maxHeight !== undefined) {
        // Towers, belfries and rooftop plant: the measured height is the highest point.
        let top = 0;
        for (let i = 1; i < mesh.pos.length; i += 3) top = Math.max(top, mesh.pos[i]!);
        const sy = piece.maxHeight / Math.max(1e-3, top * piece.matrix.elements[5]!);
        if (sy < 1) matrix = matrix.clone().multiply(new THREE.Matrix4().makeScale(1, sy, 1));
      }
      if (sx < 1 || sz < 1) {
        matrix = matrix.clone().multiply(new THREE.Matrix4().makeScale(sx, 1, sz)).multiply(new THREE.Matrix4().makeTranslation(-(x0 + x1) / 2, 0, -(z0 + z1) / 2));
        props = false;
      }
    }
    return { piece, mesh, matrix, props };
  });
  // Several pieces (a measured plan with wings): each is clipped against the others' volumes.
  const volumes = runs.length > 1 ? runs.map((r) => volumeOf(r.piece.spec, r.piece.fit ?? { w: r.mesh.w, d: r.mesh.d }, r.mesh.h, r.matrix)) : [];
  runs.forEach(({ piece, mesh, matrix, props }, index) => {
    const others = volumes.filter((_, j) => j !== index);
    nm.getNormalMatrix(matrix);
    let wallHex = '', roofHex = '';
    for (let t = 0; t * 9 < mesh.pos.length; t++) {
      const v = t * 3;
      const layer = mesh.layer[v]!;
      colour.setRGB(mesh.color[v * 3]!, mesh.color[v * 3 + 1]!, mesh.color[v * 3 + 2]!);
      const hex = colour.getHexString();
      if (!wallHex && (layer === 0 || layer === LOGS || layer === 2 || layer === 19)) wallHex = hex;
      if (!roofHex && roofLayers.has(layer) && mesh.normal[v * 3 + 1]! > 0.3) roofHex = hex;
      if (ctx.lod >= 3) continue;
      const key = `${layer}|${hex}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { pos: [], normal: [], uv: [] }));
      const tri: Vx[] = [];
      for (let k = 0; k < 3; k++) {
        const i = v + k;
        p.set(mesh.pos[i * 3]!, mesh.pos[i * 3 + 1]!, mesh.pos[i * 3 + 2]!).applyMatrix4(matrix);
        n.set(mesh.normal[i * 3]!, mesh.normal[i * 3 + 1]!, mesh.normal[i * 3 + 2]!).applyMatrix3(nm).normalize();
        tri.push([p.x, p.y, p.z, n.x, n.y, n.z, mesh.uv[i * 2]!, mesh.uv[i * 2 + 1]!]);
      }
      for (const t3 of others.length ? clipTriangle(tri, others) : [tri])
        for (const q of t3) {
          b.pos.push(q[0], q[1], q[2]);
          b.normal.push(q[3], q[4], q[5]);
          b.uv.push(q[6], q[7]);
        }
    }
    if (ctx.lod >= 3) {
      massing(batch, ctx, piece.spec.roof, piece.spec.rise, mesh.w, mesh.d, mesh.civic ? boundsHeight(mesh.pos) : mesh.h, `#${wallHex || 'd8cfbf'}`, `#${roofHex || '8a5a44'}`, matrix);
    }
    if (props) {
      for (const a of mesh.props) {
        if (ctx.lod > (a.maxLod ?? 1)) continue;
        const m = matrix.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(a.x, a.y, a.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a.ry), new THREE.Vector3(1, 1, 1)));
        placed.push({ id: a.id, seed: a.seed, inputs: a.inputs, matrix: m });
      }
    }
  });
  for (const [key, b] of buckets) {
    const [layer, hex] = key.split('|') as [string, string];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    batch.add(g, materialFor(ctx, Number(layer), hex));
  }
  const object = batch.build(entry.id);
  // Placed assets (cars, cabins): near levels only, turned like the model.
  for (const a of placed) {
    const child = ctx.build(a.id, { seed: a.seed, lod: ctx.lod, inputs: a.inputs }).object;
    a.matrix.decompose(child.position, child.quaternion, child.scale);
    object.add(child);
  }
  object.userData.gpt = { id: ref.spec.id, form: ref.form, variant, slot };
  // How far a bespoke layout was squeezed into the measured rectangle (1 = not at all).
  if (pieces) object.userData.squeeze = squeeze;
  object.userData.finish = Object.fromEntries(Object.entries(finish).map(([k, c]) => [k, `#${c.getHexString()}`]));
  if (ctx.showroom && !pieces) return showroomStudy(object);
  const box = new THREE.Box3().setFromObject(object);
  const size = box.isEmpty() ? { width: 10, depth: 10, height: 8 } : { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y - box.min.y };
  return { object, size };
}

/**
 * Showroom only: GPT's study set-up. The building is turned so its front faces the afternoon sun
 * (+z; the reference sky lights from the south-west), as in GPT's viewer, and camera hints frame
 * it like GPT's default camera (yaw 0.55, pitch 0.245, every vertex in view). The game never sets
 * `showroom`, so placed buildings keep the −Z front convention.
 */
export function showroomStudy(inner: THREE.Object3D): Built {
  inner.rotation.y += Math.PI;
  const object = new THREE.Group();
  object.name = inner.name;
  object.add(inner);
  object.userData = { ...inner.userData };
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const centre = box.getCenter(new THREE.Vector3());
  const points: THREE.Vector3[] = [];
  object.traverse((o) => {
    const p = ((o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined)?.getAttribute?.('position');
    if (!p) return;
    const step = Math.max(1, Math.floor(p.count / 3000));
    for (let i = 0; i < p.count; i += step) points.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld));
  });
  const frame = (pitch: number, fill: number) => {
    const yaw = 0.55, fov = 50, aspect = 1.2;
    const a = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const right = new THREE.Vector3(a.z, 0, -a.x);
    const back = a.multiplyScalar(Math.cos(pitch)).addScaledVector(new THREE.Vector3(0, 1, 0), Math.sin(pitch));
    const up = back.clone().cross(right);
    const tan = Math.tan((fov * Math.PI) / 360);
    let dist = 0;
    for (const q of points) {
      const r = q.clone().sub(centre);
      dist = Math.max(dist, r.dot(back) + (fill * Math.max(Math.abs(r.dot(up)), Math.abs(r.dot(right)) / aspect)) / tan);
    }
    return centre.clone().addScaledVector(back, dist);
  };
  const eye = frame(0.245, 1.086);
  const rider = frame(-0.105, 1);
  rider.y = 2.5;
  object.userData.orbit = { eye: eye.toArray(), target: centre.toArray() };
  object.userData.rider = { eye: rider.toArray(), target: centre.toArray() };
  const size = box.isEmpty() ? { width: 10, depth: 10, height: 8 } : { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y - box.min.y };
  return { object, size };
}

function boundsHeight(pos: number[]): number {
  let h = 0;
  for (let i = 1; i < pos.length; i += 3) h = Math.max(h, pos[i]!);
  return h;
}
