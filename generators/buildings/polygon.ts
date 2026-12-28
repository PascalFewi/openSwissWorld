/**
 * 2D polygon helpers for footprints, roof regions and wall cells.
 *
 * Footprint convention (core/generator.ts): rings of (x, z), x east, z south, counter-clockwise
 * seen from above. In (x, z) numbers that ring has a negative shoelace sum, and for an edge with
 * direction (dx, dz) the outward normal is (-dz, dx).
 */
import type { P2 } from './mesh.ts';

/** a·x + b·y + c ≥ 0 */
export type HalfPlane = [number, number, number];

/** Shoelace sum / 2 in plain (x, y) terms. Negative for our "counter-clockwise from above" rings. */
export function shoelace(ring: P2[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]!, [x2, y2] = ring[(i + 1) % ring.length]!;
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

/**
 * A clean footprint: no repeated closing point, no duplicate or nearly collinear points, and
 * oriented counter-clockwise seen from above (negative shoelace in x, z).
 */
export function cleanRing(input: P2[], tolerance = 0.05): P2[] {
  let ring = input.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (ring.length > 1) {
    const f = ring[0]!, l = ring[ring.length - 1]!;
    if (Math.hypot(f[0] - l[0], f[1] - l[1]) < tolerance) ring = ring.slice(0, -1);
  }
  let changed = true;
  while (changed && ring.length > 3) {
    changed = false;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[(i + ring.length - 1) % ring.length]!, b = ring[i]!, c = ring[(i + 1) % ring.length]!;
      const ab = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // Distance of b from the line a-c: drop points that add nothing to the outline.
      const ac = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      const off = Math.abs((c[0] - a[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (c[1] - a[1])) / ac;
      if (ab < tolerance || off < tolerance * 0.5) {
        ring = ring.filter((_, j) => j !== i);
        changed = true;
        break;
      }
    }
  }
  return shoelace(ring) > 0 ? ring.reverse() : ring;
}

/** Keeps the part of a polygon where a·x + b·y + c ≥ 0 (Sutherland–Hodgman). */
export function clip(poly: P2[], [a, b, c]: HalfPlane): P2[] {
  const out: P2[] = [];
  const f = (p: P2) => a * p[0] + b * p[1] + c;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!, q = poly[(i + 1) % poly.length]!;
    const fp = f(p), fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) {
      const t = fp / (fp - fq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

export function clipAll(poly: P2[], planes: HalfPlane[]): P2[] {
  let out = poly;
  for (const h of planes) {
    if (out.length < 3) return [];
    out = clip(out, h);
  }
  return out.length < 3 ? [] : out;
}

/** The polygon inside an axis-aligned rectangle. */
export function clipRect(poly: P2[], x0: number, x1: number, y0: number, y1: number): P2[] {
  return clipAll(poly, [
    [1, 0, -x0],
    [-1, 0, x1],
    [0, 1, -y0],
    [0, -1, y1],
  ]);
}

/**
 * Offsets a footprint ring (counter-clockwise from above) outwards by d, with mitred corners
 * (limited to 3·d at sharp corners).
 */
export function offsetRing(ring: P2[], d: number): P2[] {
  if (Math.abs(d) < 1e-6) return ring.map((p) => [p[0], p[1]] as P2);
  const n = ring.length;
  const normals: P2[] = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i]!, b = ring[(i + 1) % n]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    normals.push([-(b[1] - a[1]) / l, (b[0] - a[0]) / l]);
  }
  return ring.map((p, i) => {
    const n1 = normals[(i + n - 1) % n]!, n2 = normals[i]!;
    const k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    let mx = (n1[0] + n2[0]) / Math.max(k, 0.25), my = (n1[1] + n2[1]) / Math.max(k, 0.25);
    const len = Math.hypot(mx, my);
    if (len > 3) {
      mx *= 3 / len;
      my *= 3 / len;
    }
    return [p[0] + mx * d, p[1] + my * d] as P2;
  });
}

export function isConvex(ring: P2[]): boolean {
  let sign = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!, c = ring[(i + 2) % ring.length]!;
    const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(z) < 1e-9) continue;
    const s = Math.sign(z);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

/**
 * Whether the corner at ring[i] is reflex (points into the building, as in the inner corner of
 * an L). For our orientation the turn there has a positive cross product.
 */
export function isReflex(ring: P2[], i: number): boolean {
  const n = ring.length;
  const a = ring[(i + n - 1) % n]!, b = ring[i]!, c = ring[(i + 1) % n]!;
  const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
  return z > 1e-9;
}

export function pointInPolygon([x, y]: P2, ring: P2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!, [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Distance from a point to the boundary of a ring. */
export function distanceToRing([x, y]: P2, ring: P2[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i]!, [bx, by] = ring[(i + 1) % ring.length]!;
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
}

/** Regular polygon (counter-clockwise from above) of radius r around the origin. */
export function circleRing(r: number, sides = 16): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < sides; i++) {
    const a = -(i / sides) * Math.PI * 2;
    out.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return cleanRing(out, 0.001);
}
