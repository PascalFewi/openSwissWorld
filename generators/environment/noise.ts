/**
 * Value noise, the CPU twin of the GLSL `hash`, `noise2` and `fb` functions GPT used in its sky
 * and far-terrain shaders (chapters 01 and 10). Pure functions of the position: deterministic.
 */

function fract(v: number): number {
  return v - Math.floor(v);
}

/** Hash of a 2D lattice point to [0, 1) (Dave Hoskins' hash12, as in GPT's shaders). */
export function hash2(x: number, y: number): number {
  let qx = fract(x * 0.1031), qy = fract(y * 0.1031), qz = fract(x * 0.1031);
  const d = qx * (qy + 33.33) + qy * (qz + 33.33) + qz * (qx + 33.33);
  qx += d;
  qy += d;
  qz += d;
  return fract((qx + qy) * qz);
}

/** Smooth value noise in [0, 1). */
export function noise2(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Five octaves of rotated value noise, about [0, 1). */
export function fbm(x: number, y: number): number {
  let sum = 0, amp = 0.53, px = x, py = y;
  for (let i = 0; i < 5; i++) {
    sum += amp * noise2(px, py);
    const nx = 1.73 * px - 1.08 * py + 11;
    const ny = 1.08 * px + 1.73 * py + 11;
    px = nx;
    py = ny;
    amp *= 0.5;
  }
  return sum;
}

export function smoothstep(a: number, b: number, v: number): number {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/** GLSL source of the same functions, for shaders. */
export const NOISE_GLSL = /* glsl */ `
float oswHash(vec2 p) { vec3 q = fract(p.xyx * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float oswNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(oswHash(i), oswHash(i + vec2(1, 0)), f.x), mix(oswHash(i + vec2(0, 1)), oswHash(i + 1.), f.x), f.y);
}
float oswFbm(vec2 p) {
  float a = 0., b = .53;
  for (int i = 0; i < 5; i++) { a += b * oswNoise(p); p = mat2(1.73, 1.08, -1.08, 1.73) * p + 11.; b *= .5; }
  return a;
}
`;
