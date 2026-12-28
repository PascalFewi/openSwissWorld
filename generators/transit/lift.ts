/**
 * Kind `lift`: an aerial ropeway along a mapped line (OSM `aerialway=*` way): terminals at both
 * ends, pylons in between, sagging ropes, and carriers from a part that move in `update()`.
 *
 * Ropeways are straight in plan, so the line from the first to the last point is used. The
 * height difference comes from the data (`inputs.riseM`, terrain at the two terminals); the
 * showroom uses `preview.riseM`. A mapped line (world/pipeline/lifts.py) also brings the terrain
 * under it (`inputs.groundM`), its mapped pylons (`inputs.pylonsM`) and what stands at each end
 * (`inputs.ends`): pylons then stand on the real ground and grow until the rope clears it, and
 * a terminal is drawn only at an `open` end. At a `building` end the measured building is the
 * station (rules/buildings.yaml), at a `cut` end the area ends. Circulating systems (gondola, chairlift, T-bar, material
 * ropeway) run their carriers round the loop; an aerial tramway shuttles two cabins.
 * Ported from GPT chapter 09A `model.ts` (the `lift` block), stretched to real line lengths.
 */
import * as THREE from 'three';
import type { BuildContext, Built, Generator, Vec2 } from '../../core/generator.ts';
import { COLOURS, headingYaw, num, Painter, perLod, placement, sizeOf } from './common.ts';
import { rng, seedFor } from '../../core/random.ts';

interface Support {
  s: number;
  ropeY: number;
}

function liftColours(entry: Record<string, unknown>, seed: number): { body: string; trim: string } {
  const choices = (entry.liveryChoices as Array<{ body: string; trim: string }>) ?? [];
  const fixed = (entry.livery as { body?: string; trim?: string }) ?? {};
  const pick = choices.length ? rng(seedFor(seed, 'livery')).pick(choices) : {};
  return { body: '#bc392c', trim: '#f6f0e3', ...fixed, ...pick };
}

/** Rope height at distance s along the line, sagging between supports. */
function ropeHeight(supports: Support[], s: number, sagRatio: number): number {
  for (let i = 1; i < supports.length; i++) {
    const a = supports[i - 1]!, b = supports[i]!;
    if (s <= b.s || i === supports.length - 1) {
      const span = b.s - a.s || 1;
      const t = Math.min(1, Math.max(0, (s - a.s) / span));
      return a.ropeY + (b.ropeY - a.ropeY) * t - sagRatio * span * 4 * t * (1 - t);
    }
  }
  return supports[0]?.ropeY ?? 0;
}

/** Least height of the rope over the ground (m) by system, so carriers hang clear of it. */
const CLEARANCE: Record<string, number> = { 'aerial-tramway': 10, gondola: 6, chairlift: 5, 't-bar': 3.5, 'material-ropeway': 4 };
/** Near a terminal the rope comes down to it: the clearance is not asked for within this distance (m). */
const TERMINAL_ZONE_M = 25;
/** A pylon is never raised beyond this many times its normal height. */
const MAX_PYLON_FACTOR = 4;

/**
 * A station building's rope deck (cable systems) or outdoor bull wheel (surface lifts) reaches this
 * far beyond half the rope gauge out from the station's wall.
 */
export const ROPE_DECK_M = 1;
/**
 * Where a lift's ropes end at a station building (building study, stage 3): along the line from its
 * end, out past the station's wall (`wallM`, world/pipeline/literal.py) by half the gauge and
 * ROPE_DECK_M; never beyond the line's own end. The station draws the rest (deck, hall, wheel).
 */
export function stationRopeEnd(wallM: number, gauge: number): number {
  return Math.max(0, wallM + gauge / 2 + ROPE_DECK_M);
}
/** The line's first tower outside a station building stands this far out from its wall (A's cable station). */
export const STATION_TOWER_M = 18;
/** Cable systems (their ropes enter the station; a tower outside carries them down to it). */
const CABLE_SYSTEMS = new Set(['aerial-tramway', 'gondola', 'chairlift']);

/** Ground height along the line from an evenly spaced profile (first value at s = 0, last at s = L). */
export function profileAt(profile: number[], L: number): (s: number) => number {
  const n = profile.length - 1;
  return (s: number) => {
    const f = Math.min(n, Math.max(0, (s / L) * n));
    const i = Math.min(n - 1, Math.floor(f));
    return profile[i]! + (profile[i + 1]! - profile[i]!) * (f - i);
  };
}

/**
 * Mapped lines over real terrain: raises pylons (and adds one where a span has none to raise)
 * until the sagging rope keeps `clear` metres above the ground everywhere but near terminals.
 */
function keepClear(supports: Support[], ground: (s: number) => number, sag: number, clear: number, pylonHeight: number, ends: string[]): void {
  const L = supports[supports.length - 1]!.s;
  const fixed = (i: number) => (i === 0 && ends[0] !== 'cut') || (i === supports.length - 1 && ends[1] !== 'cut');
  const need = (s: number) => {
    const fromEnd = Math.min(ends[0] === 'cut' ? Infinity : s, ends[1] === 'cut' ? Infinity : L - s);
    return clear * Math.min(1, fromEnd / TERMINAL_ZONE_M);
  };
  for (let iter = 0; iter < 24 && supports.length < 80; iter++) {
    let worst: { i: number; s: number; deficit: number } | null = null;
    for (let i = 1; i < supports.length; i++) {
      const a = supports[i - 1]!, b = supports[i]!;
      for (let k = 1; k < 16; k++) {
        const s = a.s + ((b.s - a.s) * k) / 16;
        const deficit = ground(s) + need(s) - ropeHeight(supports, s, sag);
        if (deficit > 0.2 && (!worst || deficit > worst.deficit)) worst = { i, s, deficit };
      }
    }
    if (!worst) return;
    const { i, s, deficit } = worst;
    const raise = [i - 1, i].filter((j) => !fixed(j) && supports[j]!.ropeY - ground(supports[j]!.s) < pylonHeight * MAX_PYLON_FACTOR);
    if (raise.length) {
      for (const j of raise) supports[j]!.ropeY += deficit + 0.5;
    } else {
      supports.splice(i, 0, { s, ropeY: ground(s) + pylonHeight });
    }
  }
}

export const lift: Generator = {
  kind: 'lift',
  anchor: 'line',
  build(entry, ctx: BuildContext): Built {
    const lod = ctx.lod;
    const preview = (entry.preview as Record<string, unknown>) ?? {};
    const mappedPoints = ctx.anchor && (ctx.anchor.type === 'line' || ctx.anchor.type === 'path') && ctx.anchor.points.length >= 2 ? ctx.anchor.points : null;
    const mapped = !!mappedPoints;
    const showLength = num(preview.lengthM, 120);
    const ends: [Vec2, Vec2] = mappedPoints ? [mappedPoints[0]!, mappedPoints[mappedPoints.length - 1]!] : [[-showLength / 2, 0], [showLength / 2, 0]];
    const L = Math.max(10, Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]));
    const rise = num(ctx.inputs.riseM, mapped ? 0 : num(preview.riseM, (L * num(entry.gradePct, 20)) / 100));
    // Mapped lines (world/pipeline/lifts.py) bring the terrain under them; else an even slope.
    const profile = mapped && Array.isArray(ctx.inputs.groundM) && ctx.inputs.groundM.length >= 2 ? (ctx.inputs.groundM as number[]) : null;
    const ground = profile ? profileAt(profile, L) : (s: number) => (rise * s) / L;
    // What stands at each end: `open` → the lift's own terminal; `building` → a mapped station
    // building (no terminal of its own); `cut` → the area ends (the rope runs on).
    const endKinds = mapped && Array.isArray(ctx.inputs.ends) ? (ctx.inputs.ends as string[]) : ['open', 'open'];

    const system = String(entry.system ?? 'gondola');
    const gauge = num(entry.ropeGaugeM, 4.9);
    const pylonHeight = num(entry.pylonHeightM, 10);
    const terminalRope = num(entry.terminalRopeM, 4.5);
    const sag = num(entry.sagRatio, 0.02);
    const spacing = num(entry.pylonSpacingM, 60);
    const colours = liftColours(entry, ctx.seed);

    // Supports: terminals at both ends, pylons between (mapped ones where the data has them, else even).
    const mappedPylons = mapped && Array.isArray(ctx.inputs.pylonsM) ? (ctx.inputs.pylonsM as number[]).filter((s) => s > 0 && s < L) : [];
    // A station building may set the height its ropes arrive at (`endRopeM`, by end; the building
    // study's literal stations bring the ropes in under their eave).
    const given = Array.isArray(ctx.inputs.endRopeM) ? (ctx.inputs.endRopeM as unknown[]) : [];
    const endRope = (k: 0 | 1, s: number) => {
      const y = given[k];
      if (endKinds[k] === 'building' && typeof y === 'number' && Number.isFinite(y)) return y;
      return ground(s) + (endKinds[k] === 'cut' ? pylonHeight : terminalRope);
    };
    // At a station building whose wall the study export knows (`endWallM`, by end: the distance
    // along the line from its end out to the wall), the ropes end on the station's rope deck or
    // outdoor wheel just outside it, and a cable system's first tower stands STATION_TOWER_M out.
    const walls = Array.isArray(ctx.inputs.endWallM) ? (ctx.inputs.endWallM as unknown[]) : [];
    const wallOf = (k: 0 | 1) => {
      const w = walls[k];
      return mapped && endKinds[k] === 'building' && typeof w === 'number' && Number.isFinite(w) ? w : undefined;
    };
    const w0 = wallOf(0), w1 = wallOf(1);
    const s0 = w0 === undefined ? 0 : Math.min(L / 3, stationRopeEnd(w0, gauge));
    const s1 = w1 === undefined ? L : Math.max((2 * L) / 3, L - stationRopeEnd(w1, gauge));
    const supports: Support[] = [{ s: s0, ropeY: mapped ? endRope(0, s0) : terminalRope }];
    if (mappedPylons.length) {
      for (const s of mappedPylons) if (s > s0 && s < s1) supports.push({ s, ropeY: ground(s) + pylonHeight });
    } else {
      const pylons = Math.max(0, Math.round(L / spacing) - 1);
      for (let i = 1; i <= pylons; i++) {
        const s = (L * i) / (pylons + 1);
        if (s > s0 && s < s1) supports.push({ s, ropeY: ground(s) + pylonHeight });
      }
    }
    supports.push({ s: s1, ropeY: mapped ? endRope(1, s1) : rise + terminalRope });
    if (CABLE_SYSTEMS.has(system)) {
      for (const [w, k] of [[w0, 0], [w1, 1]] as const) {
        if (w === undefined) continue;
        // The tower: unless the line already has a support between the deck and STATION_TOWER_M + 12 m out.
        const out = (s: number) => (k === 0 ? s : L - s);
        const sT = k === 0 ? w + STATION_TOWER_M : L - w - STATION_TOWER_M;
        const end = k === 0 ? s0 : s1;
        if (supports.slice(1, -1).some((q) => out(q.s) > out(end) + 4 && out(q.s) <= w + STATION_TOWER_M + 12)) continue;
        if (sT <= s0 + 4 || sT >= s1 - 4) continue;
        const i = supports.findIndex((q) => q.s > sT);
        const a = supports[i - 1]!, b = supports[i]!;
        // On the chord between its neighbours (the rope comes straight down to the deck).
        supports.splice(i, 0, { s: sT, ropeY: a.ropeY + ((b.ropeY - a.ropeY) * (sT - a.s)) / (b.s - a.s) });
      }
    }
    if (profile) keepClear(supports, ground, sag, num(entry.clearanceM, CLEARANCE[system] ?? 5), pylonHeight, endKinds);

    const p = new Painter(ctx);
    // Showroom slope under the line.
    if (!mapped && lod <= 2) {
      const angle = Math.atan2(rise, L);
      p.box(COLOURS.moss, L / 2, rise / 2 - 0.35, 0, Math.hypot(L, rise) + 20, 0.5, gauge + 14, { rz: angle, finish: 'grass' });
    }
    if (typeof entry.terminal === 'string') {
      const at = [placement(0, 0, 0), placement(L, mapped ? ground(L) : rise, 0, Math.PI)].filter((_, k) => endKinds[k] === 'open');
      p.part(entry.terminal, at, { ropeHeightM: terminalRope, ropeGaugeM: gauge });
    }
    if (typeof entry.pylon === 'string') {
      // Each pylon reaches up to its rope (taller over hollows); equal heights share one build.
      const byHeight = new Map<number, THREE.Matrix4[]>();
      for (const sp of supports.slice(1, -1)) {
        const h = mapped ? Math.max(pylonHeight * 0.6, Math.round((sp.ropeY - ground(sp.s)) * 2) / 2) : pylonHeight;
        if (mapped) sp.ropeY = ground(sp.s) + h;
        byHeight.set(h, [...(byHeight.get(h) ?? []), placement(sp.s, ground(sp.s), 0)]);
      }
      for (const [h, at] of byHeight) p.part(entry.pylon, at, { heightM: h, ropeGaugeM: gauge });
    }
    // Ropes: track ropes (aerial tramway) and the haul rope, on both sides.
    const segments = perLod(lod, [24, 12, 6, 1]);
    const ropes = system === 'aerial-tramway' ? [0, 0.24] : [0];
    for (const k of [-1, 1]) {
      for (const dy of ropes) {
        for (let i = 1; i < supports.length; i++) {
          const a = supports[i - 1]!, b = supports[i]!;
          for (let j = 0; j < segments; j++) {
            const s0 = a.s + ((b.s - a.s) * j) / segments, s1 = a.s + ((b.s - a.s) * (j + 1)) / segments;
            p.beam(dy ? COLOURS.steel : COLOURS.dark, [s0, ropeHeight(supports, s0, sag) + dy, (k * gauge) / 2], [s1, ropeHeight(supports, s1, sag) + dy, (k * gauge) / 2], 0.045, 'metal');
          }
        }
      }
    }
    const line = new THREE.Group();
    line.add(p.build(entry.id));

    // Carriers, between the rope's two ends.
    const sA = supports[0]!.s, run = supports[supports.length - 1]!.s - sA;
    const carriers: Array<{ group: THREE.Group; u0: number }> = [];
    const shuttle = system === 'aerial-tramway';
    if (typeof entry.carrier === 'string' && lod <= 2 && ctx.catalogue.has(entry.carrier)) {
      const built = ctx.build(entry.carrier, { lod, seed: ctx.seed, inputs: { ...ctx.inputs, body: colours.body, trim: colours.trim } });
      const count = shuttle ? 2 : Math.max(2, Math.min(num(entry.maxCarriers, 40), Math.round((2 * run) / num(entry.carrierSpacingM, 30))));
      for (let i = 0; i < count; i++) {
        const group = new THREE.Group();
        group.add(i === 0 ? built.object : built.object.clone());
        line.add(group);
        carriers.push({ group, u0: shuttle ? i * run : (i * 2 * run) / count });
      }
    }
    const speed = num(entry.speedMs, shuttle ? 8 : 5);
    const place = (seconds: number) => {
      for (const c of carriers) {
        let s: number, k: number;
        if (shuttle) {
          // Both cabins travel between 5 % and 95 % of the line, in opposite directions.
          const period = (2 * run * 0.9) / speed;
          const ph = ((seconds % period) + period) % period / period;
          const f = 0.05 + 0.9 * (ph < 0.5 ? ph * 2 : 2 - ph * 2);
          const up = c.u0 === 0;
          s = sA + (up ? f : 1 - f) * run;
          k = up ? -1 : 1;
        } else {
          const u = (((c.u0 + speed * seconds) % (2 * run)) + 2 * run) % (2 * run);
          k = u < run ? -1 : 1;
          s = sA + (u < run ? u : 2 * run - u);
        }
        c.group.position.set(s, ropeHeight(supports, s, sag), (k * gauge) / 2);
        c.group.rotation.y = k < 0 ? 0 : Math.PI;
      }
    };
    place(0);

    const object = new THREE.Group();
    object.add(line);
    if (mapped) {
      line.position.set(ends[0][0], 0, ends[0][1]);
      line.rotation.y = headingYaw(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]);
    } else line.position.x = -L / 2;
    // The rope's supports (s along the line from its first end, rope height), for checks.
    object.userData.rope = { supports: supports.map((q) => ({ s: q.s, y: q.ropeY })), gauge, sag, length: L };
    return { object, size: sizeOf(object), update: carriers.length ? place : undefined };
  },
};
