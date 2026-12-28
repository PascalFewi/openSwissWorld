/**
 * Wall surfaces on the measured footprint: each wall is the polygon from the ground to its roof
 * line, split into cells where the material changes (timber upper floors, timber gable, barn
 * section), with real holes for the openings at LOD 0. Plus the structural variants: glazed
 * walls, open sides on posts, open decks and raised granaries.
 */
import type * as THREE from 'three';
import type { Lod } from '../../core/generator.ts';
import type { Materials } from './finish.ts';
import { isOpenWall, type Layout } from './layout.ts';
import { standing, type Collector, type P2 } from './mesh.ts';
import { outline } from './parts/openings.ts';
import { clipRect, offsetRing } from './polygon.ts';
import { floorY, topAt, type Shell, type Wall } from './shell.ts';
import type { BuildingSpec, WallLayer } from './spec.ts';

interface Cell {
  u0: number;
  u1: number;
  y0: number;
  y1: number;
  material: THREE.Material;
}

function layerMaterial(mats: Materials, layer: WallLayer | undefined, fallbackRole: 'timber' | 'facade'): THREE.Material {
  // Timber layers default to horizontal logs (Blockbau); vertical boards only where a type says so.
  return mats.surface(layer?.material === undefined ? 'materials/timber/logs' : layer.material, layer?.colour ?? fallbackRole);
}

/** The material cells of one wall. */
export function cellsOf(wall: Wall, shell: Shell, spec: BuildingSpec, layout: Layout, mats: Materials, lod: Lod): Cell[] {
  const top = wall.topMax + 1;
  const base = mats.wall;
  if (lod >= 3) return [{ u0: -1, u1: wall.len + 1, y0: -1, y1: top, material: base }];
  const bands: Array<[number, number, THREE.Material]> = [];
  const upperY = spec.walls.upper ? floorY(shell, spec.walls.upper.fromFloor ?? 1) : Infinity;
  const gableY = spec.walls.gable && wall.gable ? shell.eave : Infinity;
  const upper = spec.walls.upper ? layerMaterial(mats, spec.walls.upper, 'timber') : base;
  const gable = spec.walls.gable ? layerMaterial(mats, spec.walls.gable, 'timber') : upper;
  const y1 = Math.min(upperY, gableY);
  bands.push([-1, y1, base]);
  if (upperY < gableY) bands.push([upperY, gableY, upper]);
  if (gableY < Infinity) bands.push([gableY, top, gable]);
  else if (upperY < Infinity) bands[bands.length - 1]![1] = top;
  const cells: Cell[] = [];
  const barn = layout.barn.get(wall.index);
  const barnMat = spec.barn ? mats.surface(spec.barn.material === undefined ? 'materials/timber/planks' : spec.barn.material, spec.barn.colour ?? 'timber') : base;
  const columns: Array<[number, number, boolean]> = barn
    ? ([[-1, barn[0], false], [barn[0], barn[1], true], [barn[1], wall.len + 1, false]] as Array<[number, number, boolean]>).filter(([a, b]) => b - a > 0.01)
    : [[-1, wall.len + 1, false]];
  for (const [u0, u1, isBarn] of columns)
    for (const [y0, yb, m] of bands) {
      if (yb <= y0) continue;
      if (!isBarn) {
        cells.push({ u0, u1, y0, y1: yb, material: m });
        continue;
      }
      // The barn section is clad from the ground up; the plinth gives it its stone base.
      cells.push({ u0, u1, y0, y1: yb, material: barnMat });
    }
  return cells;
}

export function buildWalls(out: Collector, shell: Shell, walls: Wall[], layout: Layout, spec: BuildingSpec, mats: Materials, lod: Lod, holes: boolean): void {
  for (const wall of walls) {
    if (isOpenWall(spec, wall) || spec.walls.decks) continue;
    const contour: P2[] = [[0, shell.baseY], [wall.len, shell.baseY]];
    for (let i = wall.top.length - 1; i >= 0; i--) contour.push([wall.top[i]![0], wall.top[i]![1]]);
    const holeList = holes
      ? layout.openings.filter((o) => o.wall === wall && o.params.style !== 'sliding').map((o) => ({ poly: outline(o.spot, o.params, 10), u: o.spot.u, y: o.spot.y + o.spot.h / 2 }))
      : [];
    for (const cell of cellsOf(wall, shell, spec, layout, mats, lod)) {
      const poly = clipRect(contour, cell.u0, cell.u1, cell.y0, cell.y1);
      if (poly.length < 3) continue;
      const inside = holeList.filter((h) => h.u > cell.u0 && h.u < cell.u1 && h.y > cell.y0 && h.y < cell.y1).map((h) => h.poly);
      out.polygon(cell.material, wall.basis, poly, inside);
    }
    if (spec.walls.glazed && lod <= 1) glazingBars(out, shell, wall, spec, mats);
  }
}

/** Mullions and spandrels on glass walls. */
function glazingBars(out: Collector, shell: Shell, wall: Wall, spec: BuildingSpec, mats: Materials): void {
  const g = spec.walls.glazed || {};
  const frame = mats.plain(g.frame ?? 'metal', 0.5, 0.3);
  const n = Math.max(1, Math.round(wall.len / (g.mullionM ?? 1.5)));
  for (let i = 0; i <= n; i++) {
    const u = Math.min(wall.len - 0.04, Math.max(0.04, (i * wall.len) / n));
    const h = topAt(wall, u) - shell.baseY;
    out.box(frame, wall.basis, u, shell.baseY + h / 2, 0.03, 0.08, h, 0.06, ['z-']);
  }
  for (let row = 0; row <= shell.floors; row++) {
    const y = Math.min(floorY(shell, row), wall.topMin - 0.05);
    if (g.spandrel && row > 0 && row < shell.floors) out.box(mats.surface(spec.walls.material === null ? null : 'materials/wall/plaster', 'facade'), wall.basis, wall.len / 2, y - 0.35, 0.04, wall.len, 0.9, 0.08, ['z-']);
    else out.box(frame, wall.basis, wall.len / 2, y + 0.04, 0.03, wall.len, 0.08, 0.06, ['z-']);
  }
}

/** Plinth: a projecting stone band along the base, interrupted by doors and gates. */
export function buildPlinth(out: Collector, shell: Shell, walls: Wall[], layout: Layout, spec: BuildingSpec, mats: Materials, lod: Lod): void {
  const p = spec.walls.plinth;
  if (!p || lod >= 2 || spec.walls.glazed || spec.walls.decks) return;
  const h = p.heightM ?? 0.5, proj = p.projectionM ?? 0.05;
  if (h <= 0) return;
  const m = mats.surface(p.material === undefined ? 'materials/stone/masonry' : p.material, p.colour ?? 'stone');
  for (const wall of walls) {
    if (isOpenWall(spec, wall)) continue;
    const gaps = layout.openings
      .filter((o) => o.wall === wall && o.spot.y < shell.baseY + h && (o.kind === 'door' || o.kind === 'gate' || o.kind === 'garage' || o.kind === 'shop'))
      .map((o) => [o.spot.u - o.spot.w / 2 - 0.05, o.spot.u + o.spot.w / 2 + 0.05] as [number, number])
      .sort((a, b) => a[0] - b[0]);
    let u = -proj;
    const pieces: Array<[number, number]> = [];
    for (const [a, b] of gaps) {
      if (a > u) pieces.push([u, a]);
      u = Math.max(u, b);
    }
    if (wall.len + proj > u) pieces.push([u, wall.len + proj]);
    for (const [a, b] of pieces) if (b - a > 0.05) out.box(m, wall.basis, (a + b) / 2, shell.baseY + h / 2, proj / 2, b - a, h, proj + 0.02, lod === 0 ? ['z-'] : ['z-', 'y-']);
  }
}

/** Posts along open sides (carports, open stables, sheds) and under raised granaries. */
export function buildPosts(out: Collector, shell: Shell, walls: Wall[], spec: BuildingSpec, mats: Materials, lod: Lod): void {
  const open = spec.walls.open;
  if (open) {
    const post = open.postM ?? 0.2;
    const m = open.colour === 'metal' ? mats.metal : open.colour === 'light' ? mats.plain('light', 0.8) : mats.timber;
    for (const wall of walls) {
      if (!isOpenWall(spec, wall)) continue;
      // Distant levels keep fewer posts: every second one at LOD 2, the corner post only at LOD 3.
      const n = lod >= 3 ? 1 : Math.max(1, Math.round(wall.len / ((open.spacingM ?? 3.5) * (lod === 2 ? 2 : 1))));
      for (let i = 0; i < n; i++) {
        const u = Math.min(wall.len - post / 2, Math.max(post / 2, (i * wall.len) / n));
        const h = topAt(wall, u) - shell.baseY;
        out.box(m, wall.basis, u, shell.baseY + h / 2, -post / 2, post, h, post, ['y-', 'y+']);
      }
      if (lod <= 1) out.box(m, wall.basis, wall.len / 2, wall.topMin - 0.12, -post / 2, wall.len, 0.24, post);
      if ((open.parapetM ?? 0) > 0 && lod <= 2) out.box(mats.wall, wall.basis, wall.len / 2, shell.baseY + open.parapetM! / 2, -0.1, wall.len, open.parapetM!, 0.2);
    }
  }
  const raised = spec.walls.raised;
  if (raised && shell.baseY > 0.2) {
    // Posts at the corners and along long walls, each with a stone disc on top (rat stones).
    const inset = offsetRing(shell.ring, -0.4);
    if (lod >= 3) return; // the LOD 3 walls reach the ground
    for (const [x, z] of inset) {
      const b = standing(x, 0, z);
      out.box(mats.timber, b, 0, (shell.baseY - 0.1) / 2, 0, 0.22, shell.baseY - 0.1, 0.22, ['y-']);
      if (raised.stones !== false && lod <= 2) out.prism(mats.stone, b, 0, shell.baseY - 0.32, 0, 0.42, 0.45, 0.12, lod === 0 ? 10 : 6);
    }
    // Floor frame under the walls.
    if (lod <= 1) for (const wall of walls) out.box(mats.timber, wall.basis, wall.len / 2, shell.baseY - 0.08, -0.1, wall.len, 0.16, 0.2);
  }
}

/** Open decks: floor slabs and parapets per storey (parking garage, lookout tower). */
export function buildDecks(out: Collector, shell: Shell, walls: Wall[], spec: BuildingSpec, mats: Materials, lod: Lod): void {
  const decks = spec.walls.decks;
  if (!decks) return;
  const slab = mats.plain(decks.colour ?? 'light', 0.85);
  const parapet = decks.parapetM ?? 1;
  for (let row = 0; row <= shell.floors; row++) {
    const y = row === shell.floors ? shell.eave : floorY(shell, row);
    if (row > 0) {
      out.polygon(slab, { o: [0, y, 0], x: [1, 0, 0], y: [0, 0, 1], z: [0, 1, 0] }, shell.ring, [], 0, [0, 1, 0]);
      out.polygon(slab, { o: [0, y - 0.25, 0], x: [1, 0, 0], y: [0, 0, 1], z: [0, 1, 0] }, shell.ring, [], 0, [0, -1, 0]);
    }
    if (row === 0 || lod >= 3) continue;
    for (const wall of walls) {
      out.box(slab, wall.basis, wall.len / 2, y + parapet / 2 - 0.25, -0.1, wall.len, parapet + 0.25, 0.2, lod <= 1 ? [] : ['z-']);
    }
  }
  // Columns at the corners.
  for (const wall of walls) {
    const b = standing(wall.a[0], 0, wall.a[1]);
    out.box(slab, b, 0, shell.eave / 2, 0, 0.45, shell.eave, 0.45, ['y-']);
  }
}
