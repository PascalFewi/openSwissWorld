/**
 * Retaining walls (kind `retaining-wall`: dry stone, cast concrete, gabions, stone parapet) and
 * rockfall protection (kind `rockfall-barrier`: net fence, earth dam). Ported from GPT chapter
 * 05B `study.js` (entries 51–55) and the pass-road parapet of 05A `main.js`.
 *
 * Anchor: a line, the foot of the wall (the wall face is on the line). The retained earth, or the
 * slope the barrier protects against, is on the left of the line unless `side: right`.
 * Without an anchor the showroom is GPT's study: a straight road along z, the wall 0.5 m beyond
 * its edge with the grass bank behind, the grass plot and trees.
 *
 * At LOD 0 the stones of a dry stone wall, the panels of a concrete wall and the stones of a
 * gabion are single boxes with their own shade (GPT `tint`), drawn as instances.
 */
import * as THREE from 'three';
import type { BuildContext, Generator, Lod } from '../../core/generator.ts';
import { Kit, lineOf, Materials, PAINT, Path, rect, sizeOf, STEP, trapezoid } from './common.ts';
import { boxAlong, showroomRoad, tint } from './structure-study.ts';
import { GPT, plot05b, Shape, Study } from './study.ts';

type Spec = { material?: string; colour?: string; [k: string]: unknown };

interface Wall {
  form: 'dry-stone' | 'concrete' | 'gabion' | 'parapet';
  heightM: number;
  thicknessM?: number;
  batterPct?: number;
  material?: string;
  colour?: string;
  courseM?: number;
  stoneM?: [number, number];
  panelM?: number;
  basketM?: number;
  coping?: Spec & { heightM?: number; widthM?: number };
  side?: 'left' | 'right';
}

/** GPT texture layer of a library material, for the instanced stones and panels. */
function layerOf(material: string | undefined, fallback: number): number {
  switch (material) {
    case 'materials/wall/plaster': return 0;
    case 'materials/timber/planks': return 1;
    case 'materials/stone/masonry': return 2;
    case 'materials/road/cobbles': return 8;
    case 'materials/ground/rock': return 10;
    default: return fallback;
  }
}

/** Dry stone: courses of single stones of random length and shade (GPT 51). */
function dryStone(kit: Kit, mats: Materials, st: Study, w: Wall, path: Path, side: number, lod: Lod): void {
  const t = w.thicknessM ?? 1, h = w.heightM;
  const lean = (h * (w.batterPct ?? 10)) / 100;
  if (lod >= 1) {
    const stone = kit.sheet(mats.part(w, 'materials/stone/masonry', GPT.S));
    stone.sweep(path, trapezoid(side > 0 ? 0 : -t, side > 0 ? t : 0, side > 0 ? lean : -t, side > 0 ? t : -lean, 0, h), 0, path.length, STEP[lod]!);
    return;
  }
  const course = w.courseM ?? 0.25;
  const [a, b] = w.stoneM ?? [0.3, 0.95];
  const colour = w.colour ?? GPT.S, layer = layerOf(w.material, 2);
  const courses = Math.max(1, Math.round(h / course));
  for (let j = 0; j < courses; j++) {
    const back = (j / courses) * lean;
    for (let s = 0; s < path.length - 0.05; ) {
      const l = Math.min(path.length - s, a + st.rand() * (b - a));
      const o = side * (t / 2 + back + st.rand() * 0.09 - 0.02);
      boxAlong(st, path, s + l / 2, o, j * course, l - 0.014, t, course - 0.009, tint(st, colour, 0.61), layer);
      s += l;
    }
  }
}

/** Cast concrete: panels with joints and slightly different shades, and a coping (GPT 52). */
function concrete(kit: Kit, mats: Materials, st: Study, w: Wall, path: Path, side: number, lod: Lod): void {
  const t = w.thicknessM ?? 1, h = w.heightM, panel = w.panelM ?? 4;
  if (lod >= 1) {
    kit.sheet(mats.part(w, 'materials/wall/plaster', GPT.S)).sweep(path, rect(0, side * t, 0, h), 0, path.length, STEP[lod]!);
    return;
  }
  const colour = w.colour ?? GPT.S, layer = layerOf(w.material, 0);
  for (let s = 0; s < path.length - 0.05; s += panel) {
    const l = Math.min(panel, path.length - s);
    boxAlong(st, path, s + l / 2, (side * t) / 2, -0.04, l - 0.02, t, h + 0.04, tint(st, colour, 0.12), layer);
  }
}

/** The wire grid of gabions and rockfall nets: posts, uprights and horizontals (GPT 53, 54). */
function wireGrid(kit: Kit, mats: Materials, path: Path, o: number, h: number, colour: string, lod: Lod, postEvery = 3.5, mesh = 0.22, rows = 0.2): void {
  const steel = kit.sheet(mats.plain(colour, 0.5, 0.6));
  for (let s = 0; s <= path.length + 1e-6; s += postEvery) steel.block(path, Math.min(s, path.length), o, -0.03, 0.1, 0.098, h + 0.2);
  if (lod > 0) return;
  for (let s = 0; s <= path.length; s += mesh) steel.block(path, s, o, -0.03, 0.021, 0.021, h);
  for (let y = 0; y <= h + 1e-6; y += rows) steel.sweep(path, rect(o - 0.011, o + 0.011, y - 0.01, y + 0.01), 0, path.length, STEP[lod]!);
}

/** Gabions: a stone-filled core, single stones pressing against the mesh, the wire grid (GPT 53). */
function gabion(kit: Kit, mats: Materials, st: Study, w: Wall, path: Path, side: number, lod: Lod): void {
  const h = w.heightM, t = w.thicknessM ?? 1;
  kit.sheet(mats.part(w, 'materials/road/cobbles', '#867963')).sweep(path, rect(0, side * t, 0, h), 0, path.length, STEP[lod]!);
  if (lod > 0) return;
  // GPT: 2700 stones on 68 m of face, 0.24 × 0.16 × 0.13 m, set 0.11 m into the core: they show through the mesh.
  const n = Math.round(path.length * 40);
  for (let j = 0; j < n; j++) {
    const s = st.rand() * path.length, y = st.rand() * h * 0.93 + 0.04;
    const p = path.at(s, side * 0.11, y);
    st.put(Shape.Rock, p[0], p[1], p[2], 0.24, 0.16, 0.13, tint(st, GPT.S, 0.78), -1, path.yaw(s), st.rand() * 2);
  }
  wireGrid(kit, mats, path, -side * 0.03, h, GPT.D, lod);
}

/** Stone parapet: a low wall with a grey coping (GPT 05A pass road). */
function parapet(kit: Kit, mats: Materials, w: Wall, path: Path, lod: Lod): void {
  const t = w.thicknessM ?? 0.467, h = w.heightM;
  kit.sheet(mats.part(w, 'materials/stone/masonry', '#948e80')).sweep(path, rect(-t / 2, t / 2, -0.12, h), 0, path.length, STEP[lod]!);
  const c = w.coping ?? {};
  const cw = c.widthM ?? 0.54, ch = c.heightM ?? 0.103;
  if (lod <= 2) kit.sheet(mats.part(c, 'materials/ground/rock', '#bbb7ac')).sweep(path, rect(-cw / 2, cw / 2, h, h + ch), 0, path.length, STEP[lod]!);
}

/**
 * GPT's wall study around a showroom wall: the road along z, the grass bank behind the wall
 * (GPT: 10 m wide, top at 2.435 m), the plot and trees. Returns the framing.
 */
function wallShowroom(group: THREE.Group, st: Study, side: number, bankFrom: number, bankTop: number): { size: { width: number; depth: number; height: number }; ownGround: boolean } {
  const frame = 8;
  st.keepOrbitClear(frame);
  plot05b(st);
  showroomRoad(st, 3.5, -90, 90);
  st.box(side * (bankFrom + 5), bankTop / 2 - 0.075, 0, 10, bankTop + 0.15, 100, GPT.G, 9);
  group.add(st.build('showroom'));
  return { size: { width: frame, depth: frame, height: 3 }, ownGround: true };
}

/** The line of a wall or barrier: mapped, or the showroom line along z, `x` beside the road. */
function lineFor(ctx: BuildContext, entry: Parameters<Generator['build']>[0], x: number): { path: Path; mapped: boolean } {
  if (ctx.anchor?.type === 'line' || ctx.anchor?.type === 'path') return lineOf(ctx, entry);
  return { path: Path.straight(x, 0, -Math.PI / 2, 100), mapped: false };
}

export const retainingWall: Generator = {
  kind: 'retaining-wall',
  anchor: 'line',
  build(entry, ctx) {
    const w = entry as unknown as Wall;
    const side = w.side === 'right' ? -1 : 1;
    // Showroom: the wall face 0.5 m beyond the 7 m road (GPT: x = −4.03).
    const { path, mapped } = lineFor(ctx, entry, side * 4);
    const mats = new Materials(ctx);
    const kit = new Kit();
    const st = new Study(ctx, 'wall');
    const lod = ctx.lod;
    if (w.form === 'dry-stone') dryStone(kit, mats, st, w, path, side, lod);
    else if (w.form === 'concrete') concrete(kit, mats, st, w, path, side, lod);
    else if (w.form === 'gabion') gabion(kit, mats, st, w, path, side, lod);
    else parapet(kit, mats, w, path, lod);
    if (w.coping && w.form !== 'parapet' && lod <= 2) {
      const t = w.thicknessM ?? 1;
      kit.sheet(mats.part(w.coping, 'materials/wall/plaster', '#bbb7ac')).sweep(path, rect(side * -0.05, side * (t + 0.05), w.heightM, w.heightM + (w.coping.heightM ?? 0.15)), 0, path.length, STEP[lod]!);
    }
    const group = new THREE.Group();
    group.add(kit.build(entry.id));
    if (mapped || w.form === 'parapet' || lod > 2 || !ctx.showroom) {
      group.add(st.build('stones'));
      return { object: group, size: sizeOf(group) };
    }
    const t = w.thicknessM ?? 1;
    return { object: group, ...wallShowroom(group, st, side, 4 + t, Math.max(0.5, w.heightM - 0.065)) };
  },
};

interface Barrier {
  form: 'net' | 'dam';
  heightM: number;
  postEveryM?: number;
  meshM?: number;
  colour?: string;
  baseWidthM?: number;
  crestWidthM?: number;
  surface?: string;
  face?: Spec;
  side?: 'left' | 'right';
}

export const rockfallBarrier: Generator = {
  kind: 'rockfall-barrier',
  anchor: 'line',
  build(entry, ctx) {
    const b = entry as unknown as Barrier;
    const side = b.side === 'right' ? -1 : 1;
    const base = b.baseWidthM ?? 8;
    // Showroom: the net 0.5 m beyond the road (GPT x = −4), the dam's foot 0.5 m beyond it.
    const { path, mapped } = lineFor(ctx, entry, side * (b.form === 'dam' ? 4 + base / 2 : 4));
    const mats = new Materials(ctx);
    const kit = new Kit();
    const lod = ctx.lod;
    const step = STEP[lod]!;
    if (b.form === 'net') {
      // Posts every 3.5 m and a wire mesh (GPT 54): wires up close, a see-through panel further.
      const h = b.heightM;
      wireGrid(kit, mats, path, 0, h, b.colour ?? PAINT.dark, lod, b.postEveryM ?? 3.5, b.meshM ?? 0.22, 0.2);
      if (lod > 0) {
        const veil = kit.sheet(ctx.materials.plain(b.colour ?? PAINT.dark, { transparent: true, opacity: 0.45, side: THREE.DoubleSide }));
        veil.sweep(path, [[0, 0], [0, h]], 0, path.length, step, { closed: false });
      }
    } else {
      // Earth dam: a grassed trapezoid, steep face towards the slope (GPT 55).
      const crest = b.crestWidthM ?? 1.5, h = b.heightM;
      const uphill = side * (base / 2 - crest / 2 - 0.6);
      const sec = trapezoid(-base / 2, base / 2, uphill - crest / 2, uphill + crest / 2, 0, h);
      // GPT's grass shader turned faces steeper than about 40° to rock; so do we, face by face.
      const grass = kit.sheet(mats.surface(b.surface, 'materials/ground/grass', GPT.G));
      const rock = kit.sheet(mats.lib('materials/ground/rock', '#a39c8e'));
      for (let i = 0; i < sec.length; i++) {
        const p = sec[i]!, q = sec[(i + 1) % sec.length]!;
        const steep = Math.abs(q[1] - p[1]) > 0.84 * Math.abs(q[0] - p[0]);
        (steep ? rock : grass).sweep(path, [p, q], 0, path.length, step, { closed: false });
      }
    }
    const group = new THREE.Group();
    group.add(kit.build(entry.id));
    if (mapped || lod > 2 || !ctx.showroom) return { object: group, size: sizeOf(group) };
    const st = new Study(ctx, 'barrier');
    const bankFrom = b.form === 'dam' ? 4 + base + 2 : 4.2;
    return { object: group, ...wallShowroom(group, st, side, bankFrom, 2.435) };
  },
};
