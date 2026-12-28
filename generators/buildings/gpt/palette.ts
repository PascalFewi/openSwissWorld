/**
 * GPT's finish sampler (chapter 08 `src/palette.ts`), ported unchanged: a stable, salted
 * permutation of each palette group per type and material role, so slot 0 is the reference
 * colour and the 12 slots differ visibly. It never consumes the geometry random stream.
 */
import { GPT_PALETTES, type GptType } from './data.ts';

function hash(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

const sq = (a: string, b: string) => [1, 3, 5].reduce((sum, i) => sum + (parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) ** 2, 0);
const cache = new Map<string, string[]>();

function sequence(key: string, group: string, original: string): string[] {
  const name = key + '|' + group + '|' + original;
  const hit = cache.get(name);
  if (hit) return hit;
  const colors = GPT_PALETTES[group];
  if (!colors) throw new Error('Missing palette group ' + group);
  let state = hash(name);
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pool = [original, ...colors.filter((c) => c !== original)];
  const dist = pool.map((x) => pool.map((y) => Math.sqrt(sq(x, y))));
  let best = -1, list: string[] = [];
  for (let t = 0; t < 96; t++) {
    const order = pool.map((_, j) => j);
    for (let i = order.length - 1; i > 1; i--) {
      const j = 1 + Math.floor(next() * i);
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    let score = 0, min = Infinity;
    for (let i = 0; i < 12; i++) {
      for (let step = 1; step <= 4; step++) {
        const d = dist[order[i]!]![order[(i + step) % 12]!]!;
        score += d * (step === 1 ? 1 : step === 2 ? 0.47 : 0.24);
        min = Math.min(min, d * (step === 1 ? 1 : step === 2 ? 1.65 : 3));
      }
    }
    score += min * 9 + dist[0]![order[1]!]! * 1.6;
    if (score > best) {
      list = order.slice(0, 12).map((i) => pool[i]!);
      best = score;
    }
  }
  cache.set(name, list);
  return list;
}

export interface GptFinishes {
  wall: string;
  wood: string;
  shade: string;
  stone: string;
}

export function finishesFor(s: GptType, slot: number, form: number): GptFinishes {
  const at = (role: string, group: string, base: string) => sequence(s.id + '/' + role, group, base)[slot % 12]!;
  const p = s.palette, film = s.id === 'greenhouse' && form === 1, bunker = s.id === 'silo' && form === 1;
  const wall = at('facade', film ? 'film' : bunker ? 'stone' : p.facade, film ? '#dae4d5' : bunker ? '#bcb7a9' : s.colors[0]!);
  const wood = at('timber', p.timber, s.colors[2]!);
  const shade = at('accent', p.accent, s.colors[1]!);
  const stone = at('stone', 'baseStone', '#afa492');
  return { wall, wood, shade, stone };
}

/** Palette slot for a stable object seed, independent of the geometry variation. */
export function paletteSlot(typeId: string, objectSeed: number): number {
  return hash(typeId + '/finish/' + (objectSeed >>> 0)) % 12;
}
