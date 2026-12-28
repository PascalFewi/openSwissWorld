/**
 * Places the type's wall kit (balconies, galleries, stairs, bay windows, arcades, canopies,
 * woodpiles, clocks, towers) and its ornament (bands, corner stones, timber framing, log
 * corners, crenellations) on the measured walls.
 *
 * Placement keywords (`on:`): front, back, sides, gables, eaves, all. Parts that project from a
 * wall keep clear of inner corners by their depth, so they do not run into the neighbouring wing
 * of an L-shaped house. `previewOnly` parts (a church tower beside the nave, a petrol-station
 * forecourt) would stand outside a measured footprint and are only built in the showroom.
 */
import type { Catalogue } from '../../core/catalogue.ts';
import type { Layout } from './layout.ts';
import { isOpenWall } from './layout.ts';
import { at, standing } from './mesh.ts';
import { balconyPart } from './parts/balcony.ts';
import { num, partParams, str, type Params, type PartEnv } from './parts/common.ts';
import { arcadePart, bayWindowPart, canopyPart, clockPart, stairPart, woodpilePart } from './parts/extras.ts';
import { bandPart, crenellationPart, logCornersPart, quoinsPart, timberFramePart } from './parts/ornament.ts';
import { towerPart } from './parts/tower.ts';
import { floorY, storeyHeight, topMinOver, type Shell, type Wall } from './shell.ts';
import type { BuildingSpec, KitItem } from './spec.ts';

const ROOF_PARTS = new Set(['chimney', 'dormer', 'roof-window', 'snow-guard', 'gutter']);

export function matches(wall: Wall, on: string | undefined, fallback: string): boolean {
  const where = on ?? fallback;
  if (wall.party) return false;
  switch (where) {
    case 'all':
      return true;
    case 'front':
      return wall.role === 'front';
    case 'back':
      return wall.role === 'back';
    case 'sides':
      return wall.role === 'side';
    case 'gables':
      return wall.gable;
    case 'eaves':
      return !wall.gable;
    case 'front-back':
      return wall.role === 'front' || wall.role === 'back';
    default:
      return wall.role === 'front';
  }
}

export function isRoofPart(catalogue: Catalogue, item: KitItem): boolean {
  return ROOF_PARTS.has(String(catalogue.entries.get(item.part)?.element ?? ''));
}

/** The usable stretch of a wall for a part projecting `depth`: clear of inner corners. */
export function usable(wall: Wall, depth: number): [number, number] {
  return [wall.reflexStart ? depth + 0.25 : 0.15, wall.len - (wall.reflexEnd ? depth + 0.25 : 0.15)];
}

export function buildWallKit(env: PartEnv, catalogue: Catalogue, shell: Shell, walls: Wall[], layout: Layout, spec: BuildingSpec, items: KitItem[]): void {
  const { rng, lod } = env;
  if (lod >= 3) return;
  for (const item of items) {
    if (isRoofPart(catalogue, item)) continue;
    if (item.previewOnly && shell.measured) continue;
    if (item.chance !== undefined && !rng.chance(item.chance)) continue;
    const p = partParams(catalogue, item, item.part);
    const element = str(p, 'element', '');
    const share = item.share ?? 0.7;
    switch (element) {
      case 'balcony': {
        const depth = num(p, 'depthM', 1.2);
        const gallery = str(p, 'style', '') === 'gallery' || share >= 0.95;
        for (const wall of walls) {
          if (!matches(wall, item.on, 'front') || isOpenWall(spec, wall) || wall.len < 3) continue;
          const rows = item.floors ?? [1];
          for (const r of rows) {
            const row = r < 0 ? shell.floors + r : r;
            if (row < 1) continue;
            const y = floorY(shell, row);
            let [u0, u1] = usable(wall, depth);
            if (!gallery) {
              const len = (u1 - u0) * share;
              const c = (u0 + u1) / 2;
              [u0, u1] = [c - len / 2, c + len / 2];
            }
            // Shrink until the rail clears the roof line (gable balconies).
            for (let k = 0; k < 6 && topMinOver(wall, u0, u1) < y + 1.4; k++) {
              const c = (u0 + u1) / 2, len = (u1 - u0) * 0.75;
              [u0, u1] = [c - len / 2, c + len / 2];
            }
            if (topMinOver(wall, u0, u1) < y + 1.4 || u1 - u0 < 1.2) continue;
            balconyPart(env, gallery ? { ...p, flowers: false } : p, wall.basis, u0, u1, y);
          }
        }
        break;
      }
      case 'external-stair': {
        const wall = walls.filter((w) => matches(w, item.on, 'sides') && !isOpenWall(spec, w) && w.len >= 4).sort((a, b) => b.len - a.len)[0];
        if (!wall) break;
        const top = floorY(shell, Math.min(1, shell.floors - 1) || 1) - shell.baseY;
        if (top <= 0.5) break;
        const sign = wall.index % 2 ? 1 : -1;
        const u0 = sign > 0 ? usable(wall, 1.3)[0] + 0.2 : usable(wall, 1.3)[1] - 0.2;
        stairPart(env, p, { ...wall.basis, o: at(wall.basis, 0, shell.baseY, 0) }, u0, sign, top);
        break;
      }
      case 'bay-window': {
        for (const wall of walls) {
          if (!matches(wall, item.on, 'front') || wall.len < 4 || shell.floors < 2) continue;
          const bays = layout.bays.get(wall.index) ?? [wall.len / 2];
          const u = bays[Math.floor((bays.length - 1) / 2)]!;
          const y0 = floorY(shell, 1) + 0.3;
          const y1 = Math.min(floorY(shell, shell.floors), topMinOver(wall, u - 1.5, u + 1.5) - 0.3);
          bayWindowPart(env, p, wall.basis, u, y0, y1);
        }
        break;
      }
      case 'arcade': {
        for (const wall of walls) {
          if (!matches(wall, item.on, 'front') || wall.len < 3) continue;
          const rows = item.floors ?? [0];
          for (const r of rows) {
            const row = r < 0 ? shell.floors + r : r;
            if (row < 0 || row >= shell.floors) continue;
            const y0 = floorY(shell, row), h = storeyHeight(shell, row) - 0.25;
            if (topMinOver(wall, 0.2, wall.len - 0.2) < y0 + h + 0.2) continue;
            const [u0, u1] = usable(wall, num(p, 'depthM', 0.35));
            arcadePart(env, p, wall.basis, u0 + 0.1, u1 - 0.1, y0, h);
          }
        }
        break;
      }
      case 'canopy': {
        const style = str(p, 'style', 'door');
        if (style === 'forecourt') {
          // Petrol-station roof on posts in front of the building (showroom only by default).
          const front = layout.front;
          if (!front) break;
          const w = num(p, 'widthM', 14), d = num(p, 'depthM', 9), h = num(p, 'heightM', 4.8);
          const c = at(front.basis, front.len / 2, 0, 3 + d / 2);
          const b = standing(c[0], 0, c[2], Math.atan2(front.out[1], front.out[0]));
          env.out.box(env.mats.plain('light', 0.6), b, 0, h, 0, w, 0.6, d);
          env.out.box(env.mats.plain('accent', 0.5), b, 0, h, 0, w + 0.05, 0.35, d + 0.05, ['y+', 'y-']);
          for (const k of [-1, 1]) env.out.prism(env.mats.metal, b, k * w * 0.28, 0, 0, 0.18, 0.18, h - 0.3, lod === 0 ? 8 : 4, false);
          if (lod <= 1) for (const k of [-1, 1]) env.out.box(env.mats.plain('light', 0.6), b, k * w * 0.28, 0.75, 1.2, 0.8, 1.5, 0.5);
          break;
        }
        for (const o of layout.openings) {
          if (style === 'door' ? o.kind !== 'door' : o.kind !== 'shop' || o.wall.role !== 'front') continue;
          const y = o.spot.y + o.spot.h + (style === 'door' ? 0.3 : 0.25);
          if (y + 0.3 > topMinOver(o.wall, o.spot.u - 1, o.spot.u + 1)) continue;
          canopyPart(env, p, o.wall.basis, o.spot.u, y, o.spot.w + (style === 'door' ? 0.8 : 0.3));
        }
        break;
      }
      case 'woodpile': {
        const wall = walls.find((w) => matches(w, item.on, 'sides') && w.len > 4 && !isOpenWall(spec, w));
        if (!wall) break;
        const w = Math.min(3, wall.len * 0.35);
        const busy = layout.openings.filter((o) => o.wall === wall && o.row === 0).map((o) => [o.spot.u - o.spot.w / 2, o.spot.u + o.spot.w / 2]);
        const u = [wall.len * 0.3, wall.len * 0.7].find((c) => busy.every(([a, b]) => c + w / 2 < a! || c - w / 2 > b!));
        if (u !== undefined) woodpilePart(env, p, { ...wall.basis, o: at(wall.basis, 0, shell.baseY, 0) }, u, w);
        break;
      }
      case 'clock': {
        for (const wall of walls) {
          if (!matches(wall, item.on, 'front')) continue;
          const r = num(p, 'radiusM', 0.7);
          const y = wall.gable ? shell.eave + (wall.topMax - shell.eave) * 0.35 : wall.topMin - r - 0.5;
          if (y - r < floorY(shell, shell.floors - 1) + 0.2 && !wall.gable) continue;
          clockPart(env, wall.basis, wall.len / 2, y, r);
        }
        break;
      }
      case 'tower': {
        const front = layout.front;
        if (!front) break;
        const a = num(p, 'widthM', 5) / 2;
        const where = str(p, 'at', 'front');
        const wall = where === 'side' ? (walls.find((w) => w.role === 'side') ?? front) : front;
        const u = where === 'corner' ? wall.len - a : wall.len / 2;
        const c = at(wall.basis, u, 0, a - num(p, 'insetM', 0.5));
        towerPart(env, p, c[0], c[2], 0, Math.atan2(wall.out[1], wall.out[0]));
        break;
      }
      default:
        break;
    }
  }
}

export function buildOrnament(env: PartEnv, catalogue: Catalogue, shell: Shell, walls: Wall[], layout: Layout, spec: BuildingSpec): void {
  const { rng, lod } = env;
  if (lod >= 2) return;
  for (const item of spec.ornament) {
    if (item.chance !== undefined && !rng.chance(item.chance)) continue;
    const p: Params = partParams(catalogue, item, item.part);
    const element = str(p, 'element', '');
    for (const wall of walls) {
      if (!matches(wall, item.on, 'all') || isOpenWall(spec, wall) || wall.len < 1) continue;
      const base = shell.baseY;
      switch (element) {
        case 'band': {
          const where = str(p, 'at', 'floors');
          const h = num(p, 'heightM', 0.22);
          if (where === 'floors') {
            for (let r = 1; r < shell.floors; r++) {
              const y = floorY(shell, r) - h / 2;
              if (y + h < topMinOver(wall, 0, wall.len) - 0.1) bandPart(env, p, wall.basis, 0, wall.len, y);
            }
          } else if (where === 'eave' || where === 'top') {
            const y = (wall.gable ? Math.min(shell.eave, wall.topMin) : wall.topMin) - h - (where === 'eave' ? 0.15 : 0);
            if (y > base + 1) bandPart(env, p, wall.basis, 0, wall.len, y);
          } else if (where === 'ground') {
            bandPart(env, p, wall.basis, 0, wall.len, base + 0.5);
          } else if (where === 'plinth-top') {
            const ph = spec.walls.plinth ? (spec.walls.plinth.heightM ?? 0.5) : 0.5;
            bandPart(env, p, wall.basis, 0, wall.len, base + ph);
          }
          break;
        }
        case 'quoins': {
          const top = Math.min(shell.eave, wall.topMin);
          if (!wall.reflexStart) quoinsPart(env, p, wall.basis, 0, -1, base, top);
          if (!wall.reflexEnd) quoinsPart(env, p, wall.basis, wall.len, 1, base, top);
          break;
        }
        case 'timber-frame': {
          const from = Math.round(num(p, 'fromFloor', 0));
          for (let r = from; r < shell.floors; r++) {
            const y0 = floorY(shell, r), y1 = Math.min(r + 1 < shell.floors ? floorY(shell, r + 1) : shell.eave, wall.topMin);
            if (y1 - y0 < 1) continue;
            const avoid = layout.openings.filter((o) => o.wall === wall && o.row === r).map((o) => [o.spot.u - o.spot.w / 2 - 0.08, o.spot.u + o.spot.w / 2 + 0.08] as [number, number]);
            timberFramePart(env, p, wall.basis, 0.08, wall.len - 0.08, y0, y1, avoid);
          }
          break;
        }
        case 'log-corners': {
          const y0 = spec.walls.upper ? floorY(shell, spec.walls.upper.fromFloor ?? 1) : base;
          const top = Math.min(shell.eave, wall.topMin);
          if (!wall.reflexStart) logCornersPart(env, p, wall.basis, 0, -1, y0, top);
          if (!wall.reflexEnd) logCornersPart(env, p, wall.basis, wall.len, 1, y0, top);
          break;
        }
        case 'crenellation':
          crenellationPart(env, p, wall.basis, 0, wall.len, wall.topMin);
          break;
        default:
          break;
      }
    }
  }
}

/** Shop sign bands over shop windows (generic: no text, no brand). */
export function buildShopSigns(env: PartEnv, layout: Layout): void {
  if (env.lod >= 2) return;
  for (const o of layout.openings) {
    if (o.kind !== 'shop') continue;
    env.out.panel(env.mats.plain('accent', 0.6), o.spot.basis, o.spot.u, o.spot.y + o.spot.h + 0.32, 0.03, o.spot.w + 0.2, 0.4);
  }
}

