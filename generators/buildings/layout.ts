/**
 * Facade layout: where windows, doors, gates and shop fronts go on each wall.
 *
 * Works per wall segment of the real footprint, so it fits any shell:
 * - bays: the wall is divided into round(length / bayM) equal bays (GPT's `bays` gives bayM);
 * - rows: one per storey, plus attic rows in gables while the opening clears the roof line;
 * - an opening is kept only if it stays 0.3 m from the wall ends (0.6 m next to an inner corner),
 *   0.35 m under the wall top along its whole width, and does not straddle a material change;
 * - the front wall gets the door (middle bay) and, if the type has one, a gate in the end bay
 *   farthest from the door; ground floors become shop fronts or garage doors by `openings.ground`;
 * - a barn section (farmhouses) gets a barn gate on the front and vents elsewhere;
 * - party walls get nothing.
 */
import type { Catalogue } from '../../core/catalogue.ts';
import type { Rng } from '../../core/random.ts';
import { partParams, num, type Params } from './parts/common.ts';
import type { Spot } from './parts/openings.ts';
import { toST } from './roof-model.ts';
import { floorY, storeyHeight, topMinOver, type Shell, type Wall } from './shell.ts';
import type { BuildingSpec } from './spec.ts';

export type OpeningKind = 'window' | 'door' | 'gate' | 'shop' | 'garage' | 'vent' | 'ribbon' | 'belfry';

export interface Opening {
  wall: Wall;
  kind: OpeningKind;
  spot: Spot;
  params: Params;
  row: number;
  shutters: boolean;
  flowerBox: boolean;
}

export interface Layout {
  openings: Opening[];
  front?: Wall;
  /** Bay centres per wall index. */
  bays: Map<number, number[]>;
  /** Heights where the wall material changes (no opening may straddle them). */
  cuts: number[];
  /** Barn section: u ranges per wall index. */
  barn: Map<number, [number, number]>;
  /** The along-ridge coordinate where the barn starts. */
  barnFrom?: number;
  shutterParams: Params | null;
  windowCount: number;
}

const EDGE = 0.3;
const EDGE_REFLEX = 0.6;
const ROOF_CLEAR = 0.35;

function openSide(spec: BuildingSpec, wall: Wall): boolean {
  const open = spec.walls.open;
  if (!open) return false;
  const sides = open.sides ?? ['all'];
  return sides.some((s) => s === 'all' || s === wall.role || (s === 'sides' && wall.role === 'side') || (s === 'gables' && wall.gable) || (s === 'eaves' && !wall.gable));
}

export function isOpenWall(spec: BuildingSpec, wall: Wall): boolean {
  return openSide(spec, wall);
}

/**
 * Options: `clipTop` (measured shells, stage 2): a window or ribbon reaching into the 0.35 m under
 * the wall top is shortened to fit if at least this height is left, instead of dropped.
 */
export interface LayoutOptions {
  clipTop?: number;
}

export function layoutFacades(catalogue: Catalogue, shell: Shell, walls: Wall[], front: Wall | undefined, spec: BuildingSpec, rng: Rng, opts: LayoutOptions = {}): Layout {
  const o = spec.openings;
  const win = partParams(catalogue, o.window, 'parts/building/window-sash');
  const door = partParams(catalogue, o.door, 'parts/building/door-house');
  const gate = o.gate || spec.barn ? partParams(catalogue, o.gate ?? (spec.barn?.gate ? { part: spec.barn.gate } : undefined), 'parts/building/door-barn-sliding') : null;
  const shop = partParams(catalogue, o.shop, 'parts/building/shop-window');
  const garage = partParams(catalogue, undefined, 'parts/building/door-garage');
  const vent = { ...win, element: 'window', style: 'vent', surround: 'none', sill: 'none', splayM: 0 };
  const shutterRef = o.shutter;
  const shutterParams = shutterRef ? partParams(catalogue, shutterRef, 'parts/building/shutter-swing') : null;
  const withShutters = !!shutterParams && rng.chance(typeof shutterRef?.chance === 'number' ? shutterRef.chance : 1);
  const flowerItem = spec.kit.find((k) => k.part === 'parts/building/flower-box');
  const flowerChance = flowerItem ? (flowerItem.chance ?? 0.5) : 0;

  const ww = num(win, 'widthM', 0.9), wh = num(win, 'heightM', 1.25), sill = num(win, 'sillM', 0.9);
  const cuts: number[] = [];
  if (spec.walls.upper) cuts.push(floorY(shell, spec.walls.upper.fromFloor ?? 1));
  if (spec.walls.gable) cuts.push(shell.eave);

  // Barn section along the ridge axis, at the high-s end.
  const barnInfo = new Map<number, [number, number]>();
  let barnFrom: number | undefined;
  if (spec.barn) {
    const m = shell.roof;
    barnFrom = m.s1 - (m.s1 - m.s0) * Math.min(0.9, Math.max(0.1, spec.barn.share));
    for (const w of walls) {
      const sa = toST(m, w.a)[0], sb = toST(m, w.b)[0];
      const ua = sa >= barnFrom ? 0 : sb >= barnFrom ? ((barnFrom - sa) / (sb - sa)) * w.len : w.len;
      const ub = sb >= barnFrom ? w.len : sa >= barnFrom ? ((barnFrom - sa) / (sb - sa)) * w.len : 0;
      if (ub - ua > 0.05) barnInfo.set(w.index, [Math.min(ua, ub), Math.max(ua, ub)]);
    }
  }
  const inBarn = (w: Wall, u: number) => {
    const r = barnInfo.get(w.index);
    return !!r && u >= r[0] && u <= r[1];
  };

  const layout: Layout = { openings: [], front, bays: new Map(), cuts, barn: barnInfo, barnFrom, shutterParams: withShutters ? shutterParams : null, windowCount: 0 };
  const straddles = (y0: number, y1: number) => cuts.some((c) => y0 < c - 0.02 && y1 > c + 0.02);

  for (const wall of walls) {
    if (wall.party || wall.len < 1.6 || openSide(spec, wall) || spec.walls.decks) continue;
    const startEdge = wall.reflexStart ? EDGE_REFLEX : EDGE, endEdge = wall.reflexEnd ? EDGE_REFLEX : EDGE;
    const fits = (u: number, w: number) => u - w / 2 >= startEdge && u + w / 2 <= wall.len - endEdge;
    const clearOfRoof = (u: number, w: number, top: number) => top <= topMinOver(wall, u - w / 2, u + w / 2) - ROOF_CLEAR;
    const n = Math.max(1, Math.round(wall.len / o.bayM));
    const bay = wall.len / n;
    const centres = Array.from({ length: n }, (_, i) => (i + 0.5) * bay);
    layout.bays.set(wall.index, centres);
    const isFront = wall === front;
    const blank = wall.role !== 'front' ? o.blankShare : 0;

    const add = (kind: OpeningKind, u: number, y: number, w: number, h: number, params: Params, row: number) => {
      if (opts.clipTop !== undefined && (kind === 'window' || kind === 'ribbon') && !clearOfRoof(u, w, y + h)) {
        const room = topMinOver(wall, u - w / 2, u + w / 2) - ROOF_CLEAR - y;
        if (room >= opts.clipTop) h = room;
      }
      if (!fits(u, w) || !clearOfRoof(u, w, y + h) || straddles(y, y + h)) return false;
      const barn = barnInfo.get(wall.index);
      if (barn && barn.some((edge) => u - w / 2 < edge + 0.1 && u + w / 2 > edge - 0.1 && edge > 0.01 && edge < wall.len - 0.01)) return false;
      const isWindow = kind === 'window' || kind === 'ribbon';
      layout.openings.push({
        wall,
        kind,
        spot: { basis: wall.basis, u, y, w, h },
        params,
        row,
        shutters: isWindow && kind === 'window' && withShutters && row >= (num(shutterParams ?? {}, 'fromFloor', 0)),
        flowerBox: isWindow && row >= 1 && wall.role !== 'back' && flowerChance > 0 && rng.chance(flowerChance),
      });
      if (isWindow) layout.windowCount++;
      return true;
    };

    // Towers: one tall opening per face near the top (belfry); clock and top are kit and roof.
    if (o.pattern === 'tower') {
      const w = Math.min(1.4, wall.len * 0.3), h = Math.min(2.6, (shell.eave - shell.baseY) * 0.18);
      add('belfry', wall.len / 2, shell.eave - h - 1.2, w, h, { ...win, arch: true, splayM: 0, surround: 'none' }, 9);
      if (isFront) add('door', wall.len / 2, shell.baseY, num(door, 'widthM', 1.2), num(door, 'heightM', 2.3), door, 0);
      continue;
    }

    // Front ground floor: door bay and gate bay.
    let doorBay = -1, gateBay = -1;
    if (isFront) {
      const living = centres.map((u, i) => (inBarn(wall, u) ? -1 : i)).filter((i) => i >= 0);
      if (living.length && living.length < n) doorBay = living[Math.floor((living.length - 1) / 2)]!;
      else doorBay = n % 2 ? (n - 1) / 2 : n / 2 - (rng.chance(0.5) ? 1 : 0);
      if (gate && n > 1) {
        gateBay = doorBay < n / 2 ? n - 1 : 0;
        if (bay < num(gate, 'widthM', 2.4) + 0.4) gateBay = -1;
      }
    }

    const attic = o.gableWindows && wall.gable ? 2 : 0;
    for (let row = 0; row < shell.floors + attic; row++) {
      const base = floorY(shell, row);
      if (row >= shell.floors && base + sill + wh * 0.6 > wall.topMax - ROOF_CLEAR) break;
      const storey = storeyHeight(shell, Math.min(row, shell.floors - 1));
      // Taller storeys (public buildings) get taller windows.
      const h = row >= shell.floors ? wh * 0.75 : Math.min(storey - 0.9, wh * Math.max(1, storey / 3.1));
      const y = base + (row === 0 && shell.baseY === 0 ? sill : Math.min(sill, storey - h - 0.35));

      if (o.pattern === 'ribbon' && row >= 1 && row < shell.floors) {
        const m = Math.max(0.7, wall.len * 0.08);
        const w = wall.len - 2 * m;
        if (w > 1.5) add('ribbon', wall.len / 2, y, w, h, { ...win, style: 'ribbon', splayM: 0 }, row);
        continue;
      }
      centres.forEach((u, i) => {
        if (row === 0 && isFront && i === doorBay) {
          add('door', u, base, num(door, 'widthM', 1.1), Math.min(storey - 0.3, num(door, 'heightM', 2.2)), door, 0);
          return;
        }
        if (row === 0 && isFront && i === gateBay && gate) {
          add('gate', u, base, num(gate, 'widthM', 2.4), Math.min(storey + (shell.floors > 1 ? 0 : -0.3), num(gate, 'heightM', 2.6)), gate, 0);
          return;
        }
        if (inBarn(wall, u)) {
          if (row === 0 && isFront && gate && gateBay < 0 && i === n - 1) add('gate', u, base, Math.min(bay - 0.5, num(gate, 'widthM', 2.6)), Math.min(storey - 0.2, num(gate, 'heightM', 2.6)), gate, 0);
          else if (row >= 1 && (i + row) % 2 === 0) add('vent', u, base + storey * 0.45, 0.6, 0.4, vent, row);
          return;
        }
        if (row === 0 && isFront && o.ground === 'none') return;
        if (row === 0 && (o.ground === 'shop' && (isFront || wall.role === 'side'))) {
          if (isFront || i % 2 === 0) add('shop', u, base + 0.35, Math.min(bay - 0.6, num(shop, 'widthM', 2.4)), Math.min(storey - 0.8, num(shop, 'heightM', 2.3)), shop, 0);
          return;
        }
        if (row === 0 && isFront && o.ground === 'garage') {
          if (i !== doorBay) add('garage', u, base, Math.min(bay - 0.5, num(garage, 'widthM', 2.5)), Math.min(storey - 0.3, num(garage, 'heightM', 2.2)), garage, 0);
          return;
        }
        if (row === 0 && isFront && o.ground === 'arcade') return;
        if (blank > 0 && rng.chance(blank)) return;
        if (o.pattern === 'sparse' && wall.role !== 'front' && (i + row) % 2 === 1) return;
        if (o.pattern === 'paired' && bay >= 2 * ww + 0.9) {
          const d = ww / 2 + 0.08;
          add('window', u - d, y, ww, h, win, row);
          add('window', u + d, y, ww, h, win, row);
          return;
        }
        const w = o.pattern === 'grid' ? Math.min(bay - 0.5, ww) : ww;
        add('window', u, y, w, h, win, row);
      });
    }
  }
  return layout;
}
