/**
 * Fish-scale timber shingles (Appenzell / Toggenburg Schindelschirm).
 * Run: node tools/materials/shingles.ts  →  catalogue/materials/timber/shingles-scalloped/
 *
 * Tile 0.96 m: 12 shingles of 8 cm across, 16 rows of 6 cm exposure. Each row is offset by half a
 * shingle; the rounded (semicircular, radius 4 cm) butts point down and overlap the row below.
 */
import { SIZE, clamp, eachTexel, fbm, field, hash, heightToNormal, mod, noise, normaliseMean, smoothstep, writeMaterial } from './synth.ts';

const REPEAT = 0.96; // metres per tile
const TILE = REPEAT * 100; // cm
const WIDTH = 8; // shingle width, cm
const ROW = 6; // visible row height, cm
const COLS = TILE / WIDTH; // 12
const ROWS = TILE / ROW; // 16
const RADIUS = WIDTH / 2;
const GAP = 0.18; // half-width of the joint between neighbouring shingles, cm
const SEED = 7301;

/** Bottom (butt) curve of the shingle in row r at x, and its column. */
function butt(r: number, x: number): { y: number; col: number; dx: number } {
  const off = mod(r, 2) * RADIUS;
  const col = Math.floor((x - off) / WIDTH);
  const dx = x - (off + col * WIDTH + RADIUS);
  const y = r * ROW + RADIUS - Math.sqrt(Math.max(0, RADIUS * RADIUS - dx * dx));
  return { y, col, dx };
}

const base = new Float32Array(SIZE * SIZE * 3);
const height = field();
const rough = field();

eachTexel((u, v, i) => {
  const x = u * TILE, y = v * TILE;
  // The visible shingle is the highest row whose butt lies below the point (upper rows lie on top).
  let r = Math.floor(y / ROW);
  let b = butt(r, x);
  if (y < b.y) { r -= 1; b = butt(r, x); }
  const above = butt(r + 1, x);
  const d = y - b.y; // distance above this shingle's butt, cm
  const e = Math.max(0, above.y - y); // distance below the overlapping butt above, cm
  const id = [mod(r, ROWS), mod(b.col, COLS)] as const;
  const h0 = hash(id[0], id[1], SEED), h1 = hash(id[0], id[1], SEED, 1), h2 = hash(id[0], id[1], SEED, 2);

  // Per-shingle tone plus fine vertical grain (cells long in v, narrow in u), shifted per shingle.
  const tone = 0.9 + 0.18 * h0;
  const grain = fbm(u + h1 * 0.31, v + h2 * 0.53, 96, 6, SEED + 11, 3);
  const fine = noise(u + h2 * 0.17, v, 192, 12, SEED + 23);
  const blotch = fbm(u, v, 6, 6, SEED + 37, 4);
  let lum = tone * (0.86 + 0.16 * grain + 0.06 * fine) * (0.95 + 0.1 * blotch);
  // Weathered, slightly darker butt edge; soft shadow cast by the overlapping butt above.
  lum *= 1 - 0.1 * Math.exp(-d / 0.5);
  const shadow = Math.exp(-e / 0.7);
  lum *= 1 - 0.48 * shadow;
  // Joint between neighbouring shingles of a row.
  const side = RADIUS - Math.abs(b.dx);
  const joint = 1 - smoothstep(GAP * 0.4, GAP * 1.6, side);
  lum *= 1 - 0.5 * joint;

  const warm = 0.012 * (h1 - 0.5);
  base[i * 3] = lum * (1.03 + warm);
  base[i * 3 + 1] = lum;
  base[i * 3 + 2] = lum * (0.95 - warm);

  // Height (cm): thick at the butt, tapering upwards, slightly cupped across, rounded butt edge.
  const across = b.dx / RADIUS;
  let h = 0.85 - 0.07 * d + 0.12 * (1 - across * across) + 0.06 * (h0 - 0.5);
  h -= 0.15 * (1 - smoothstep(0, 0.6, d));
  h += 0.03 * grain + 0.012 * fine;
  h -= 0.35 * joint;
  height[i] = h / 100;

  rough[i] = clamp(0.7 + 0.12 * grain - 0.05 * (tone - 1) + 0.12 * shadow + 0.2 * joint, 0, 1);
});

normaliseMean(base);
writeMaterial(
  {
    dir: 'timber/shingles-scalloped',
    name: 'Fish-scale timber shingles',
    repeatMetres: REPEAT,
    colour: '#a77a4a',
    usage: ['timber', 'wall', 'roof'],
    uv: 'Rows run horizontally; butts point down (v up = world up)',
    generator: 'shingles.ts',
    note: "after GPT texture layer 3 'shingle'",
  },
  { base, normal: heightToNormal(height, REPEAT / SIZE, 1), roughness: rough },
);
console.log(`shingles: ${COLS} × ${ROWS} per tile`);
