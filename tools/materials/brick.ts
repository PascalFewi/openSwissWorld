/**
 * Red brick in running bond.
 * Run: node tools/materials/brick.ts  →  catalogue/materials/wall/brick/
 *
 * Tile 1.5 m: 6 bricks across (25 cm module = 24 cm brick + 1 cm joint) and 20 courses
 * (7.5 cm module = 6.5 cm brick + 1 cm joint). Courses alternate by half a brick. The base stays
 * near neutral so the palette tint supplies the red; the mortar is lighter and slightly cooler.
 */
import { SIZE, clamp, eachTexel, fbm, field, hash, heightToNormal, mod, noise, normaliseMean, smoothstep, writeMaterial } from './synth.ts';

const REPEAT = 1.5; // metres per tile
const TILE = REPEAT * 100; // cm
const BRICKS = 6;
const COURSES = 20;
const MX = TILE / BRICKS; // 25 cm
const MY = TILE / COURSES; // 7.5 cm
const MORTAR = 1; // cm
const SEED = 9049;

const base = new Float32Array(SIZE * SIZE * 3);
const height = field();
const rough = field();

eachTexel((u, v, i) => {
  const x = u * TILE, y = v * TILE;
  const k = Math.floor(y / MY);
  const ly = y - k * MY;
  const off = mod(k, 2) * (MX / 2);
  const c = Math.floor((x - off) / MX);
  const lx = x - off - c * MX;
  const idK = mod(k, COURSES), idC = mod(c, BRICKS);
  const h0 = hash(idK, idC, SEED), h1 = hash(idK, idC, SEED, 1), h2 = hash(idK, idC, SEED, 2);

  // Signed distance (cm) into the brick face; joints sit at the left and bottom of each module.
  const chip = 0.35 * (fbm(u, v, 48, 48, SEED + 3, 3) - 0.5);
  const ed = Math.min(lx - MORTAR, MX - lx, ly - MORTAR, MY - ly) + chip;
  const brick = smoothstep(-0.12, 0.12, ed);

  // Brick: per-brick tone, some darker overburnt bricks with one darker end, fine speckle.
  const burnt = h0 < 0.13;
  let tone = 0.62 + 0.14 * h1;
  if (burnt) tone *= 0.72 + 0.2 * (h2 < 0.5 ? lx / MX : 1 - lx / MX);
  const speckle = noise(u, v, 256, 256, SEED + 7);
  const mottle = fbm(u + h2 * 0.21, v, 32, 64, SEED + 13, 3);
  const bl = tone * (0.9 + 0.12 * mottle + 0.06 * speckle) * (0.94 + 0.06 * smoothstep(0, 0.8, ed));
  const j = 2 * h2 - 1; // slight warm/cool hue jitter per brick
  const br = [bl * (1.04 + 0.04 * j), bl * (0.99 - 0.015 * j), bl * (0.95 - 0.04 * j)];

  // Mortar: lighter, slightly cooler, sandy.
  const sand = noise(u, v, 256, 256, SEED + 19) * 0.6 + fbm(u, v, 64, 64, SEED + 23, 2) * 0.4;
  const ml = 0.9 + 0.1 * sand;
  const mo = [ml * 0.98, ml * 0.99, ml * 1.0];

  for (let ch = 0; ch < 3; ch++) base[i * 3 + ch] = br[ch]! * brick + mo[ch]! * (1 - brick);

  // Height (cm): mortar recessed 0.6 cm, brick arrises slightly rounded.
  height[i] = (-0.6 + 0.6 * smoothstep(-0.15, 0.4, ed) + 0.05 * mottle + 0.03 * speckle - 0.04 * sand * (1 - brick)) / 100;

  rough[i] = clamp(brick * (0.76 + 0.08 * mottle + 0.04 * (burnt ? -1 : 0)) + (1 - brick) * (0.9 + 0.08 * sand));
});

normaliseMean(base);
writeMaterial(
  {
    dir: 'wall/brick',
    name: 'Red brick (running bond)',
    repeatMetres: REPEAT,
    colour: '#a4543a',
    usage: ['wall'],
    uv: 'Courses run horizontally along U',
    generator: 'brick.ts',
  },
  { base, normal: heightToNormal(height, REPEAT / SIZE, 1), roughness: rough },
);
console.log(`brick: ${BRICKS} × ${COURSES} per tile, module ${MX} × ${MY} cm, ${MORTAR} cm joints`);
