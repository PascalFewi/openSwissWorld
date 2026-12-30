/**
 * What stands under a mapped bridge (docs/domains/infrastructure.md part 2), from the inputs the
 * pipeline measured (world/pipeline/bridges.py): supports (abutments and piers placed outside
 * every opening), openings with the deepest the structure may reach over them, and the ground
 * below the deck. The generator draws exactly this layout, so the audit's checks hold for the
 * drawing:
 *
 * - piers stand on the supports, from the local ground up to the structure;
 * - over an opening nothing comes lower than its free height: girders become shallower (down to
 *   the slab alone);
 * - an arch span must clear every opening it spans; one that cannot is a beam span.
 */

/** One opening: from, to (m along the bridge), the deepest the structure may reach below the deck. */
export interface Opening {
  from: number;
  to: number;
  maxDepth: number;
  kind: string;
}

export interface Span {
  from: number;
  to: number;
  /** The deepest the structure may reach below the deck within this span (Infinity: free). */
  limit: number;
  /** Arch span (the bridge's form is arch and the arch clears its openings), else a beam span. */
  arch: boolean;
  /** Arch geometry (depths below the deck): crown, springing; radius of the intrados. */
  crown?: number;
  springing?: number;
  radius?: number;
}

export interface Layout {
  /** Stations of every support; the first and last are the ends. */
  supports: number[];
  abutments: [boolean, boolean];
  openings: Opening[];
  spans: Span[];
  /** Depth of the ground below the deck at s. */
  depth: (s: number) => number;
  /**
   * Per inner support, where its pier stands across the deck: null for the full width, else its
   * legs as [from, to] offsets from the deck's centre line (positive to the left); two legs are a
   * portal frame over the ways below (world/pipeline/bridges.py `pier_legs`).
   */
  legs: Array<Array<[number, number]> | null>;
  /**
   * Per end, an abutment moved out along the axis past a way below the deck end: [metres beyond
   * the end, depth of the ground below the deck there] (bridges.py `_seat`); null where it stands
   * at the end.
   */
  seats: [[number, number] | null, [number, number] | null];
}

/** Depth below the deck of a crown of masonry (parapet, fill and ring) over an arch. */
export const ARCH_CROWN_M = 1.0;
/** An arch needs at least this rise to be built (m). */
export const ARCH_MIN_RISE_M = 0.8;

function numbers(v: unknown): number[] | null {
  return Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as number[]) : null;
}

/**
 * The layout of a mapped bridge of length `length` (the drawn path) from its inputs, or null when
 * the inputs carry none (the showroom and older packages). Stations in the inputs are along the
 * measured line (`inputs.lengthM`); they are scaled to the drawn path.
 */
export function bridgeLayout(inputs: Record<string, unknown>, length: number, form: string): Layout | null {
  const supports0 = numbers(inputs.supportsM);
  if (!supports0 || supports0.length < 2) return null;
  const measured = Number(inputs.lengthM) || supports0[supports0.length - 1] || length;
  const k = measured > 0 ? length / measured : 1;
  const supports = supports0.map((s) => Math.min(length, Math.max(0, s * k)));
  supports[0] = 0;
  supports[supports.length - 1] = length;
  const openings: Opening[] = (Array.isArray(inputs.openings) ? inputs.openings : [])
    .filter((o): o is [number, number, number, string] => Array.isArray(o) && o.length >= 3)
    .map(([a, b, d, kind]) => ({ from: a * k, to: b * k, maxDepth: Number(d), kind: String(kind ?? '') }));
  const depths = numbers(inputs.depthM) ?? [];
  const stepM = (Number(inputs.depthStepM) || 2) * k;
  const depth = (s: number): number => {
    if (!depths.length) return Number(inputs.heightM) || 8;
    const x = Math.max(0, s) / stepM;
    const i = Math.min(depths.length - 1, Math.floor(x));
    const j = Math.min(depths.length - 1, i + 1);
    return depths[i]! + (depths[j]! - depths[i]!) * (x - i);
  };
  const ab = Array.isArray(inputs.abutments) ? (inputs.abutments as boolean[]) : [true, true];
  const spans: Span[] = [];
  for (let i = 0; i + 1 < supports.length; i++) {
    const from = supports[i]!, to = supports[i + 1]!;
    if (to - from < 0.05) continue;
    const inside = openings.filter((o) => o.to > from && o.from < to);
    const limit = Math.min(Infinity, ...inside.map((o) => o.maxDepth));
    const span: Span = { from, to, limit, arch: false };
    if (form === 'arch') Object.assign(span, archSpan(from, to, depth, inside));
    spans.push(span);
  }
  // Leg offsets are from the axis; the structure is built on the deck's centre line.
  const left = Number(inputs.deckLeftM), right = Number(inputs.deckRightM);
  const centre = Number.isFinite(left) && Number.isFinite(right) ? (left - right) / 2 : 0;
  const rawLegs = Array.isArray(inputs.pierLegsM) ? (inputs.pierLegsM as unknown[]) : [];
  const legs = supports.slice(1, -1).map((_, j) => {
    const l = rawLegs[j];
    if (!Array.isArray(l) || !l.length) return null;
    const out = l.filter((x): x is [number, number] => numbers(x)?.length === 2).map(([a, b]) => [Math.min(a, b) - centre, Math.max(a, b) - centre] as [number, number]);
    return out.length ? out : null;
  });
  const rawSeats = Array.isArray(inputs.seatM) ? (inputs.seatM as unknown[]) : [];
  const seat = (v: unknown): [number, number] | null => (numbers(v)?.length === 2 ? [(v as number[])[0]!, (v as number[])[1]!] : null);
  return { supports, abutments: [ab[0] !== false, ab[1] !== false], openings, spans, depth, legs, seats: [seat(rawSeats[0]), seat(rawSeats[1])] };
}

/** Depth below the deck of a segmental arch's intrados at s (Infinity outside the span). */
export function intrados(span: Span, s: number): number {
  if (!span.arch || span.radius === undefined || span.crown === undefined) return Infinity;
  const mid = (span.from + span.to) / 2, x = s - mid;
  const r = span.radius;
  if (Math.abs(x) > (span.to - span.from) / 2 + 1e-6) return Infinity;
  return span.crown + r - Math.sqrt(Math.max(0, r * r - x * x));
}

/** An arch on the supports of [from, to]: springing at the shallower ground beside it, crown under
 * the deck; null fields (a beam span) when it cannot rise enough or does not clear an opening. */
function archSpan(from: number, to: number, depth: (s: number) => number, inside: Opening[]): Partial<Span> {
  const l = to - from;
  const springing = Math.min(depth(from), depth(to));
  const rise = Math.min(l / 2, springing - ARCH_CROWN_M);
  if (rise < ARCH_MIN_RISE_M) return { arch: false };
  const half = l / 2;
  const radius = (half * half + rise * rise) / (2 * rise);
  const span: Span = { from, to, limit: Infinity, arch: true, crown: ARCH_CROWN_M, springing: ARCH_CROWN_M + rise, radius };
  // Every opening's free height: the intrados over it is no deeper than its limit.
  for (const o of inside) {
    for (const s of [Math.max(from, o.from), Math.min(to, o.to)]) {
      if (intrados(span, s) > o.maxDepth + 1e-6) return { arch: false };
    }
  }
  return { arch: true, crown: span.crown, springing: span.springing, radius };
}
