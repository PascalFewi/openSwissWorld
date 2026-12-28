/**
 * Water geometry: still water on an outline, flowing water along a centre line, and a falling
 * sheet. Every mesh carries the two attributes the water shader reads:
 *   waterBank  metres to the nearest bank (0 on the shoreline)
 *   waterFlow  (across, along) in metres; the ripple pattern drifts along `along`
 *
 * GPT's showroom drew every water as one strip between two bank curves (`strip()` in main.js).
 * Here the same idea is fitted to mapped geometry: lake and pond outlines are cut into a grid so
 * the waves and the depth tint have vertices inside; rivers are strips across their centre line.
 */
import * as THREE from 'three';
import type { Vec2 } from '../../core/generator.ts';
import { along, distanceToLine, lineLength, ringArea, ringBounds } from '../../core/geometry.ts';

/** Vertex data collected before it becomes a BufferGeometry. */
class WaterMeshData {
  position: number[] = [];
  bank: number[] = [];
  flow: number[] = [];
  index: number[] = [];

  vertex(x: number, y: number, z: number, bank: number, across: number, alongM: number): number {
    this.position.push(x, y, z);
    this.bank.push(bank);
    this.flow.push(across, alongM);
    return this.position.length / 3 - 1;
  }

  /** Adds a triangle wound so that it faces up (+Y), whatever order the corners come in. */
  triangleUp(a: number, b: number, c: number): void {
    const p = this.position;
    const ax = p[a * 3]!, az = p[a * 3 + 2]!;
    const ny = (p[b * 3 + 2]! - az) * (p[c * 3]! - ax) - (p[b * 3]! - ax) * (p[c * 3 + 2]! - az);
    if (ny >= 0) this.index.push(a, b, c);
    else this.index.push(a, c, b);
  }

  /** Adds a triangle as given (vertical sheets). */
  triangle(a: number, b: number, c: number): void {
    this.index.push(a, b, c);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('waterBank', new THREE.Float32BufferAttribute(this.bank, 1));
    g.setAttribute('waterFlow', new THREE.Float32BufferAttribute(this.flow, 2));
    // UVs in metres along the flow frame, for any material that wants them.
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.flow, 2));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

/**
 * Clips a polygon with holes to an axis-aligned cell. `rings` are wound with the water on their
 * left in x/z axes (outline: negative ringArea, which is measured seen from above; holes positive). Every ring is cut into the chains that
 * lie in the cell; each chain leaves the cell where it ends and the next chain starts further
 * along the cell's edge, so walking the edge in the same sense joins them into closed outlines
 * (Weiler–Atherton for a rectangle). Rings wholly inside stay whole: outlines, or holes of the
 * piece around them. Returns pieces as [outline, ...holes].
 */
export function clipToCell(rings: Vec2[][], x0: number, z0: number, x1: number, z1: number): Vec2[][][] {
  const w = x1 - x0, h = z1 - z0;
  const eps = 1e-9 * Math.max(1, w, h);
  // Position along the cell's edge from (x0, z0) by (x1, z0), (x1, z1), (x0, z1), in [0, 4).
  const perimeter = ([x, z]: Vec2): number => {
    const dl = Math.abs(x - x0), dr = Math.abs(x - x1), db = Math.abs(z - z0), dt = Math.abs(z - z1);
    const m = Math.min(dl, dr, db, dt);
    if (m === db) return Math.min((x - x0) / w, 1 - 1e-12);
    if (m === dr) return 1 + Math.min((z - z0) / h, 1 - 1e-12);
    if (m === dt) return 2 + Math.min((x1 - x) / w, 1 - 1e-12);
    return 3 + Math.min((z1 - z) / h, 1 - 1e-12);
  };
  const corners: Array<[number, Vec2]> = [[0, [x0, z0]], [1, [x1, z0]], [2, [x1, z1]], [3, [x0, z1]]];
  const chains: Vec2[][] = [];
  const closed: Vec2[][] = [];
  for (const ring of rings) {
    const n = ring.length;
    // Liang–Barsky: the part [ta, tb] of each segment inside the cell, or null.
    const parts = ring.map((a, i) => {
      const b = ring[(i + 1) % n]!;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      let ta = 0, tb = 1;
      for (const [p, q] of [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dz, a[1] - z0], [dz, z1 - a[1]]] as const) {
        if (Math.abs(p) < 1e-15) {
          if (q < 0) return null;
        } else {
          const r = q / p;
          if (p < 0) ta = Math.max(ta, r);
          else tb = Math.min(tb, r);
        }
      }
      if (tb - ta <= 1e-12) return null;
      return { ta, tb, p: [a[0] + dx * ta, a[1] + dz * ta] as Vec2, q: [a[0] + dx * tb, a[1] + dz * tb] as Vec2 };
    });
    if (parts.every((s) => s && s.ta <= 1e-12 && s.tb >= 1 - 1e-12)) {
      closed.push(ring);
      continue;
    }
    // Start after a segment that ends outside, so every chain is met from its entry.
    const start = parts.findIndex((s) => !s || s.tb < 1 - 1e-12);
    if (start < 0) continue;
    let chain: Vec2[] | null = null;
    for (let k = 1; k <= n; k++) {
      const s = parts[(start + k) % n];
      if (!s) {
        if (chain) chains.push(chain);
        chain = null;
        continue;
      }
      if (chain && s.ta > 1e-12) {
        chains.push(chain);
        chain = null;
      }
      if (!chain) chain = [s.p];
      chain.push(s.q);
      if (s.tb < 1 - 1e-12) {
        chains.push(chain);
        chain = null;
      }
    }
    if (chain) chains.push(chain);
  }

  const outlines: Vec2[][] = [];
  const holes: Vec2[][] = [];
  for (const r of closed) (ringArea(r) < 0 ? outlines : holes).push(r);
  if (chains.length) {
    const entry = chains.map((c) => perimeter(c[0]!));
    const used = new Array<boolean>(chains.length).fill(false);
    for (let first = 0; first < chains.length; first++) {
      if (used[first]) continue;
      const out: Vec2[] = [];
      let c = first;
      for (let guard = 0; guard <= chains.length; guard++) {
        used[c] = true;
        out.push(...chains[c]!);
        const exit = perimeter(chains[c]![chains[c]!.length - 1]!);
        // The next entry along the edge (counter-clockwise), this chain's own included.
        let next = -1, best = Infinity;
        for (let j = 0; j < chains.length; j++) {
          if (used[j] && j !== first) continue;
          let d = entry[j]! - exit;
          if (d < -eps) d += 4;
          if (d < best) {
            best = d;
            next = j;
          }
        }
        if (next < 0) break;
        // The cell's corners passed on the way, in order.
        const passed = corners
          .map(([t, p]): [number, Vec2] => [t - exit > eps ? t - exit : t - exit + 4, p])
          .filter(([d]) => d < best - eps)
          .sort((a, b) => a[0] - b[0]);
        for (const [, p] of passed) out.push(p);
        if (next === first) break;
        c = next;
      }
      outlines.push(out);
    }
  } else if (!outlines.length) {
    // No ring crosses the cell: the cell lies wholly inside the water or wholly outside it.
    const px = x0 + w * 0.5001, pz = z0 + h * 0.4999;
    let inside = false;
    for (const r of rings) {
      if (closed.includes(r)) continue;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [xi, zi] = r[i]!, [xj, zj] = r[j]!;
        if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) inside = !inside;
      }
    }
    if (inside) outlines.push(corners.map(([, p]) => p));
  }
  const pieces: Vec2[][][] = outlines.map((o) => [o]);
  for (const hole of holes) {
    const [hx, hz] = hole[0]!;
    const piece = pieces.find(([o]) => {
      let inside = false;
      for (let i = 0, j = o!.length - 1; i < o!.length; j = i++) {
        const [xi, zi] = o![i]!, [xj, zj] = o![j]!;
        if (zi > hz !== zj > hz && hx < ((xj - xi) * (hz - zi)) / (zj - zi) + xi) inside = !inside;
      }
      return inside;
    });
    piece?.push(hole);
  }
  return pieces;
}

/** Keeps at most `max` points of a ring, evenly picked. */
export function decimateRing(ring: Vec2[], max: number): Vec2[] {
  if (ring.length <= max) return ring;
  return Array.from({ length: max }, (_, i) => ring[Math.floor((i * ring.length) / max)]!);
}

export interface AreaWaterOptions {
  /** Grid cell size in metres; 0 = no grid, the outline is triangulated as is (far level). */
  cellM: number;
  /** Upper bound on grid cells; the cell grows for very large outlines. */
  maxCells: number;
  /** Bank distance from which the depth tint is constant (no need to measure further). */
  depthM: number;
  y?: number;
  /** Islands: no water inside these rings; their shores count as banks. */
  holes?: Vec2[][];
}

/**
 * Water on an outline (a lake, a pond, a plunge pool, a river area). Inside the outline a grid
 * gives vertices for waves, the depth tint and (rivers) the slope; cells on the shore are clipped
 * to the outline and the islands.
 */
export function areaWater(ring: Vec2[], options: AreaWaterOptions): THREE.BufferGeometry {
  const data = new WaterMeshData();
  const y = options.y ?? 0;
  const holes = (options.holes ?? []).filter((h) => h.length >= 3);
  const banks = [ring, ...holes].map((r) => [...r, r[0]!]);
  const bankAt = (x: number, z: number) => Math.min(...banks.map((r) => distanceToLine([x, z], r)));

  if (options.cellM <= 0) {
    // Far level: the outline only, coloured as deep water.
    const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
    const faces = THREE.ShapeUtils.triangulateShape(contour, holes.map((h) => h.map(([x, z]) => new THREE.Vector2(x, z))));
    const ids = [ring, ...holes].flat().map(([x, z]) => data.vertex(x, y, z, options.depthM * 2, x, z));
    for (const [a, b, c] of faces) data.triangleUp(ids[a!]!, ids[b!]!, ids[c!]!);
    return data.geometry();
  }

  // Water on the left of every ring in x/z axes (where ringArea, seen from above, is negative).
  const rings = [ringArea(ring) < 0 ? ring : [...ring].reverse(), ...holes.map((h) => (ringArea(h) > 0 ? h : [...h].reverse()))];
  const b = ringBounds(ring);
  const area = Math.abs(ringArea(ring));
  const cell = Math.max(options.cellM, Math.sqrt(area / options.maxCells));
  // The grid starts a little off the outline's corner, so that no mapped edge lies on a grid line.
  const shift = cell * 0.0137;
  const nx = Math.max(1, Math.ceil((b.maxX - b.minX + shift) / cell));
  const nz = Math.max(1, Math.ceil((b.maxZ - b.minZ + shift) / cell));
  const halfDiagonal = cell * Math.SQRT1_2;

  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const x0 = b.minX - shift + ix * cell, z0 = b.minZ - shift + iz * cell;
      const x1 = x0 + cell, z1 = z0 + cell;
      const pieces = clipToCell(rings, x0, z0, x1, z1);
      if (pieces.length === 1 && pieces[0]!.length === 1 && Math.abs(ringArea(pieces[0]![0]!)) > cell * cell * 0.9999) {
        // A whole cell: two triangles. Far from the bank the depth is constant.
        const centre = bankAt(x0 + cell / 2, z0 + cell / 2);
        const far = centre - halfDiagonal > options.depthM;
        const corner = (x: number, z: number) => data.vertex(x, y, z, far ? centre : bankAt(x, z), x, z);
        const a = corner(x0, z0), c1 = corner(x1, z0), c2 = corner(x1, z1), d = corner(x0, z1);
        data.triangleUp(a, c1, c2);
        data.triangleUp(a, c2, d);
        continue;
      }
      // A shore cell: triangulate the clipped pieces (with the islands inside them).
      for (const [outline, ...inner] of pieces) {
        if (outline!.length < 3 || Math.abs(ringArea(outline!)) < 1e-4) continue;
        const v2 = (r: Vec2[]) => r.map(([x, z]) => new THREE.Vector2(x, z));
        const faces = THREE.ShapeUtils.triangulateShape(v2(outline!), inner.map(v2));
        const ids = [outline!, ...inner].flat().map(([x, z]) => data.vertex(x, y, z, bankAt(x, z), x, z));
        for (const [a, c, d] of faces) data.triangleUp(ids[a!]!, ids[c!]!, ids[d!]!);
      }
    }
  }
  return data.geometry();
}

export interface ChannelOptions {
  widthM: number;
  /** Spacing of cross-sections along the line, in metres. */
  stepM: number;
  /** Strips across the width. */
  across: number;
  /** Upper bound on cross-sections. */
  maxStations: number;
  y?: number;
}

/**
 * Flowing water along a centre line drawn in the direction of flow (OSM waterways are). The flow
 * coordinate follows the line, so the ripples drift downstream around every bend.
 */
export function channelWater(points: Vec2[], options: ChannelOptions): THREE.BufferGeometry {
  const data = new WaterMeshData();
  const y = options.y ?? 0;
  const total = lineLength(points);
  const half = options.widthM / 2;
  const stations = Math.min(options.maxStations, Math.max(2, Math.ceil(total / options.stepM) + 1));
  const m = Math.max(1, options.across);
  for (let i = 0; i < stations; i++) {
    const s = (total * i) / (stations - 1);
    const { p, left } = along(points, s);
    for (let j = 0; j <= m; j++) {
      const o = -half + (options.widthM * j) / m;
      data.vertex(p[0] + left[0] * o, y, p[1] + left[1] * o, half - Math.abs(o), o, s);
    }
    if (i > 0) {
      const row = (m + 1) * i, prev = row - (m + 1);
      for (let j = 0; j < m; j++) {
        data.triangleUp(prev + j, prev + j + 1, row + j + 1);
        data.triangleUp(prev + j, row + j + 1, row + j);
      }
    }
  }
  return data.geometry();
}

export interface SheetOptions {
  widthM: number;
  heightM: number;
  /** How far the top lip juts out towards −Z, in metres. */
  leanM: number;
  /** How far the foot lies towards +Z (a sloping weir apron), in metres. */
  runM?: number;
  across: number;
  down: number;
}

/**
 * A falling sheet of water facing −Z: top at y = heightM, bottom at y = 0, centred on x = 0.
 * The flow coordinate grows downwards, so the pattern falls.
 */
export function fallingSheet(options: SheetOptions): THREE.BufferGeometry {
  const data = new WaterMeshData();
  const { widthM: w, heightM: h } = options;
  const m = Math.max(1, options.across), n = Math.max(1, options.down);
  for (let i = 0; i <= n; i++) {
    const t = i / n; // 0 top, 1 bottom
    const yy = h * (1 - t);
    const z = -options.leanM * (1 - t) * (1 - t) + (options.runM ?? 0) * Math.sqrt(t);
    for (let j = 0; j <= m; j++) {
      const x = -w / 2 + (w * j) / m;
      data.vertex(x, yy, z, Math.min(x + w / 2, w / 2 - x), x, h * t);
    }
    if (i > 0) {
      const row = (m + 1) * i, prev = row - (m + 1);
      for (let j = 0; j < m; j++) {
        data.triangle(prev + j, row + j, prev + j + 1);
        data.triangle(prev + j + 1, row + j, row + j + 1);
      }
    }
  }
  return data.geometry();
}

/**
 * The showroom outline of still water: an irregular oval `widthM` across, fixed (not seeded) so
 * screenshots stay comparable. Counter-clockwise seen from above.
 */
export function previewRing(widthM: number, points = 28, centre: Vec2 = [0, 0]): Vec2[] {
  const ring: Vec2[] = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    const r = 1 + 0.09 * Math.sin(3 * a + 0.4) + 0.05 * Math.sin(5 * a + 1.3);
    ring.push([centre[0] + Math.cos(a) * (widthM / 2) * r, centre[1] - Math.sin(a) * widthM * 0.4 * r]);
  }
  return ring;
}

/** The showroom centre line of flowing water: a gentle S-curve along +x, in the flow direction. */
export function previewLine(lengthM = 80): Vec2[] {
  const points: Vec2[] = [];
  for (let i = 0; i <= 20; i++) {
    const x = -lengthM / 2 + (lengthM * i) / 20;
    points.push([x, Math.sin(x * 0.06) * 4]);
  }
  return points;
}
