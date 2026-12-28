/**
 * Horizontal log wall (Blockbau).
 * Run: node tools/materials/logs.ts  →  catalogue/materials/timber/logs/
 *
 * Tile 1.6 m: 10 courses of 16 cm. Squared logs with rounded edges run the full width of the tile
 * (no butt joints), separated by dark recessed joints. Horizontal grain streaks, per-log tone,
 * occasional knots and checks (drying cracks).
 */
import { SIZE, clamp, eachTexel, fbm, field, hash, heightToNormal, mod, noise, normaliseMean, rng, smoothstep, wrapDelta, writeMaterial } from './synth.ts';

const REPEAT = 1.6; // metres per tile
const TILE = REPEAT * 100; // cm
const COURSES = 10;
const COURSE = TILE / COURSES; // 16 cm
const JOINT = 0.1; // fraction of the half-course (from the joint centre) that is open joint
const SEED = 4127;

interface Knot { x: number; y: number; r: number }
interface Check { x: number; y: number; len: number; w: number; seed: number }

// Knots and checks per course, from a seeded PRNG (positions in cm; x wraps).
const knots: Knot[] = [];
const checks: Check[] = [];
const random = rng(SEED);
for (let k = 0; k < COURSES; k++) {
  const centre = (k + 0.5) * COURSE;
  const nk = random() < 0.35 ? 2 : random() < 0.75 ? 1 : 0;
  for (let j = 0; j < nk; j++) knots.push({ x: random() * TILE, y: centre + (random() - 0.5) * 7, r: 1.2 + random() * 1.4 });
  const nc = Math.floor(random() * 2.6);
  for (let j = 0; j < nc; j++) checks.push({ x: random() * TILE, y: centre + (random() - 0.5) * 6, len: 18 + random() * 45, w: 0.12 + random() * 0.14, seed: Math.floor(random() * 1e6) });
}

const base = new Float32Array(SIZE * SIZE * 3);
const height = field();
const rough = field();

eachTexel((u, v, i) => {
  const x = u * TILE, y = v * TILE;
  const k = Math.floor(y / COURSE);
  const t = y / COURSE - k; // 0 at the joint below, 1 at the joint above
  const s = Math.abs(2 * t - 1); // 0 at the log centre, 1 at the joints
  const id = mod(k, COURSES);
  const tone = 0.88 + 0.22 * hash(id, 0, SEED);

  // Knots: dark ellipses with a darker rim; the grain bends around them.
  let knot = 0, warp = 0;
  for (const kn of knots) {
    const dx = wrapDelta(x, kn.x, TILE), dy = y - kn.y;
    const dist = Math.hypot(dx / 1.4, dy) / kn.r;
    knot = Math.max(knot, 1 - smoothstep(0.75, 1.05, dist));
    warp += Math.sign(dy || 1) * kn.r * 0.9 * Math.exp(-((dx / (4 * kn.r)) ** 2) - (dy / (1.8 * kn.r)) ** 2);
  }
  const rim = knot > 0 && knot < 1 ? 1 - Math.abs(2 * knot - 1) : 0;

  // Horizontal grain: long thin cells along u, wobbled across v, offset per log.
  const wv = v + (warp / TILE) + 0.004 * (noise(u, v, 8, 20, SEED + 5) - 0.5) + hash(id, 1, SEED) * 0.37;
  const grain = fbm(u, wv, 4, 160, SEED + 11, 3);
  const streak = noise(u, wv, 2, 48, SEED + 17);
  const along = fbm(u, v, 3, 10, SEED + 29, 3);
  let lum = tone * (0.76 + 0.18 * grain + 0.1 * streak) * (0.92 + 0.16 * along);
  lum *= 1 - 0.28 * knot - 0.22 * rim;

  // Checks: thin dark cracks along the grain, tapering at both ends.
  let crack = 0;
  for (const c of checks) {
    const dx = wrapDelta(x, c.x, TILE);
    if (Math.abs(dx) > c.len / 2) continue;
    const yl = c.y + 0.8 * (noise(dx / TILE + 0.5, 0.5, 8, 1, c.seed) - 0.5);
    const w = c.w * Math.sqrt(1 - (2 * dx / c.len) ** 2);
    crack = Math.max(crack, 1 - smoothstep(w * 0.5, w * 1.4 + 0.06, Math.abs(y - yl)));
  }
  lum *= 1 - 0.55 * crack;

  // Rounded edges shade towards the open joint, which is dark but not black.
  const edge = smoothstep(0.35, 1 - JOINT, s);
  const joint = smoothstep(1 - JOINT - 0.03, 1 - JOINT + 0.04, s);
  lum *= 1 - 0.3 * edge * edge;
  lum = lum * (1 - joint) + 0.5 * joint;

  const warm = 0.02 * (hash(id, 2, SEED) - 0.5);
  base[i * 3] = lum * (1.03 + warm);
  base[i * 3 + 1] = lum;
  base[i * 3 + 2] = lum * (0.94 - warm);

  // Height (cm): rounded log profile bulging out of a recessed joint.
  let h = 2.2 * Math.sqrt(Math.max(0, 1 - s ** 3)) * (1 - joint) - 0.6 * joint;
  h += 0.06 * grain + 0.04 * streak - 0.25 * crack + 0.15 * knot - 0.1 * rim;
  height[i] = h / 100;

  rough[i] = clamp(0.68 + 0.12 * grain + 0.06 * (1 - along) - 0.1 * knot + 0.25 * crack + 0.25 * joint);
});

// The joints pull the mean down; aim a little lower so the log faces stay close to the tint.
normaliseMean(base, 0.71);
writeMaterial(
  {
    dir: 'timber/logs',
    name: 'Horizontal log wall (Blockbau)',
    repeatMetres: REPEAT,
    colour: '#6a4a33',
    usage: ['timber', 'wall'],
    uv: 'Courses run horizontally along U',
    generator: 'logs.ts',
  },
  { base, normal: heightToNormal(height, REPEAT / SIZE, 1), roughness: rough },
);
console.log(`logs: ${COURSES} courses of ${COURSE} cm, ${knots.length} knots, ${checks.length} checks per tile`);
