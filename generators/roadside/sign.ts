/**
 * Signs and signals (kind `sign`): traffic signs, place-name and direction signs, wayfinding,
 * information boards and traffic lights. A sign is a mount (posts, or none for wall plates)
 * plus panels; each panel has a shape and a face drawn by faces.ts, or a plain colour (signal
 * lenses).
 *
 *   kind: sign
 *   mount: { posts: 1, diameterM: 0.076, colour: "#859599" }   # heightM: top of the posts
 *   panels:
 *     - shape: circle            # rect | circle | triangle | triangle-down | octagon | diamond | arrow-right | arrow-left
 *       size: [0.6, 0.6]         # width, height in metres
 *       at: [0, 2.0]             # centre: x across, y height (z: in front of the posts unless given)
 *       face: { design: speed-limit, value: 50 }
 *     - { shape: circle, size: [0.2, 0.2], at: [0, 2.6], colour: "#36f896", emissive: "#2bd97a" }
 *   pieces: [ … ]                # extra solids: a signal housing, a board's roof (pieces.ts)
 *
 * Faces point to −Z ("forward"). Levels of detail: 0–1 full plates with edges, 2 a flat back,
 * 3 only the faces and the post as a box.
 */
import * as THREE from 'three';
import type { BuildContext, Built, Generator, Lod, Vec2 } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { addShowroom, focusOf, wantsShowroom, type Placement } from './showroom.ts';
import { faceMaterial, type Face } from './faces.ts';
import { addPieces, type Piece } from './pieces.ts';

export type PanelShape = 'rect' | 'circle' | 'triangle' | 'triangle-down' | 'octagon' | 'diamond' | 'arrow-right' | 'arrow-left';

export interface Panel {
  shape?: PanelShape;
  size: [number, number];
  at?: [number, number] | [number, number, number];
  face?: Face;
  colour?: string;
  emissive?: string;
  /** Turn around the post axis, in degrees (fingerposts pointing different ways). */
  yawDeg?: number;
  depthM?: number;
  /** Colour of the back and edge of the plate. */
  back?: string;
  minLod?: number;
  maxLod?: number;
}

interface Mount {
  posts?: number;
  spacingM?: number;
  heightM?: number;
  diameterM?: number;
  colour?: string;
  metalness?: number;
  material?: string;
}

/** Aluminium of sign backs. */
const BACK = '#a7adb0';

/** Outline of a shape in the 0–100 face units (y down), matching where faces.ts draws. */
function outlineUnits(shape: PanelShape, lod: Lod): Vec2[] {
  switch (shape) {
    case 'circle': {
      const n = [40, 28, 16, 10][lod]!;
      return Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return [50 + 49.5 * Math.cos(a), 50 - 49.5 * Math.sin(a)] as Vec2;
      });
    }
    case 'triangle':
      return [[50, 2], [0, 91], [100, 91]];
    case 'triangle-down':
      return [[0, 6], [50, 94], [100, 6]];
    case 'octagon':
      return Array.from({ length: 8 }, (_, n) => {
        const t = -((n + 0.5) * Math.PI) / 4;
        return [50 + 53 * Math.cos(t), 50 + 53 * Math.sin(t)] as Vec2;
      });
    case 'diamond':
      return [[50, 0], [0, 50], [50, 100], [100, 50]];
    case 'arrow-right':
      return [[0, 0], [0, 100], [90, 100], [100, 50], [90, 0]];
    case 'arrow-left':
      return [[100, 0], [10, 0], [0, 50], [10, 100], [100, 100]];
    case 'rect':
    default:
      return [[0, 0], [0, 100], [100, 100], [100, 0]];
  }
}

/** Outline in metres, centred, x right and y up as seen from the front. */
function outline(shape: PanelShape, w: number, h: number, lod: Lod): THREE.Vector2[] {
  const pts = outlineUnits(shape, lod).map(([u, v]) => new THREE.Vector2((u / 100 - 0.5) * w, (0.5 - v / 100) * h));
  // THREE shapes want counter-clockwise outlines for front faces towards +z.
  if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse();
  return pts;
}

/** A flat panel facing −Z with UVs spanning its bounding box (where the face is drawn). */
function faceGeometry(points: THREE.Vector2[], w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(new THREE.Shape(points), 1);
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) / w + 0.5;
    uv[i * 2 + 1] = pos.getY(i) / h + 0.5;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  // Turned half round: seen from −Z, +x of the drawing is on the viewer's right.
  g.rotateY(Math.PI);
  return g;
}

/**
 * Adds one panel to a batch at `place` (the frame of the sign: origin on the ground at the post,
 * −Z forward). `postRadius` sets how far in front of the posts the plate sits.
 */
export function addPanel(batch: MeshBatch, ctx: BuildContext, panel: Panel, place: THREE.Matrix4, postRadius = 0): void {
  const lod = ctx.lod;
  if (lod < (panel.minLod ?? 0) || lod > (panel.maxLod ?? 3)) return;
  const [w, h] = panel.size;
  const depth = panel.depthM ?? 0.02;
  const at = panel.at ?? [0, 1.5];
  const z = at[2] ?? -(postRadius + depth / 2 + 0.01);
  const shape = panel.shape ?? 'rect';
  const points = outline(shape, w, h, lod);
  const local = new THREE.Matrix4().makeRotationY(((panel.yawDeg ?? 0) * Math.PI) / 180).multiply(new THREE.Matrix4().makeTranslation(at[0], at[1], z));
  const matrix = place.clone().multiply(local);

  const front = panel.face
    ? faceMaterial(ctx, panel.face, w, h)
    : ctx.materials.plain(ctx.materials.colour(panel.colour, ctx.seed, '#ffffff'), { roughness: 0.4, emissive: panel.emissive });
  batch.add(faceGeometry(points, w, h).translate(0, 0, -depth / 2 - 0.002), front, matrix);

  // The plate seen from behind: the outline mirrored like the face, kept counter-clockwise.
  const mirrored = points.map((p) => new THREE.Vector2(-p.x, p.y)).reverse();
  const back = ctx.materials.plain(panel.back ?? BACK, { roughness: 0.55, metalness: 0.2 });
  if (lod <= 1) {
    const plate = new THREE.ExtrudeGeometry(new THREE.Shape(mirrored), { depth, bevelEnabled: false, curveSegments: 1 });
    plate.translate(0, 0, -depth / 2);
    batch.add(withoutFrontCap(plate, -depth / 2), back, matrix);
  } else if (lod === 2) {
    batch.add(new THREE.ShapeGeometry(new THREE.Shape(mirrored), 1).translate(0, 0, depth / 2), back, matrix);
  }
}

/**
 * The plate without its front cap: the face covers it 2 mm in front, and two
 * nearly coplanar faces flicker (z-fighting). Extrude output is non-indexed.
 */
function withoutFrontCap(plate: THREE.BufferGeometry, frontZ: number): THREE.BufferGeometry {
  const pos = plate.getAttribute('position');
  const keep: number[] = [];
  for (let t = 0; t < pos.count; t += 3) {
    const cap = [0, 1, 2].every((i) => Math.abs(pos.getZ(t + i) - frontZ) < 1e-5);
    if (!cap) keep.push(t, t + 1, t + 2);
  }
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(plate.attributes)) {
    const src = plate.getAttribute(name);
    const data = new Float32Array(keep.length * src.itemSize);
    keep.forEach((v, i) => { for (let c = 0; c < src.itemSize; c++) data[i * src.itemSize + c] = src.getComponent(v, c); });
    out.setAttribute(name, new THREE.BufferAttribute(data, src.itemSize));
  }
  plate.dispose();
  return out;
}

/** Top of the highest panel. */
function panelsTop(panels: Panel[]): number {
  return panels.reduce((top, p) => Math.max(top, (p.at?.[1] ?? 1.5) + p.size[1] / 2), 0);
}

export const sign: Generator = {
  kind: 'sign',
  build(entry, ctx: BuildContext): Built {
    const batch = new MeshBatch();
    const panels = (entry.panels as Panel[] | undefined) ?? [];
    const mount = entry.mount as Mount | 'none' | undefined;
    const place = new THREE.Matrix4();
    let postRadius = 0;

    if (mount !== 'none') {
      const m = mount ?? {};
      const count = m.posts ?? 1;
      const d = m.diameterM ?? 0.076;
      postRadius = d / 2;
      const height = m.heightM ?? panelsTop(panels) + 0.05;
      const spacing = m.spacingM ?? 0.8;
      const posts: Piece[] = Array.from({ length: count }, (_, i) => ({
        shape: 'cylinder',
        size: [d, height],
        at: [(i - (count - 1) / 2) * spacing, 0, 0],
        colour: m.colour ?? '#859599',
        metalness: m.metalness ?? 0.25,
        roughness: 0.5,
        material: m.material,
      }));
      addPieces(batch, ctx, posts, place);
    }
    addPieces(batch, ctx, (entry.pieces as Piece[] | undefined) ?? [], place);
    for (const panel of panels) addPanel(batch, ctx, panel, place, postRadius);

    const object = batch.build(entry.id);
    const box = new THREE.Box3().setFromObject(object);
    const size = box.isEmpty() ? { width: 1, depth: 1, height: 2 } : { width: box.max.x - box.min.x, depth: box.max.z - box.min.z, height: box.max.y };
    if (wantsShowroom(ctx)) {
      const preview = (entry.preview as { placement?: Placement; wall?: boolean } | undefined) ?? {};
      const top = box.isEmpty() ? 1 : box.max.y;
      // Look at the face: the top panel's centre for signs, two thirds up for posts and stones.
      addShowroom(object, ctx, preview.placement ?? 'facing', top, focusOf(entry, top), { wall: preview.wall });
    }
    return { object, size };
  },
};
