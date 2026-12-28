/**
 * Kind `rail-profile`: a track cross-section drawn along a mapped line (OSM railway way).
 *
 * Layers, bottom up: ballast bed (or a street embedding), sleepers, two rails, an optional
 * centre rack or haulage rope, and an optional overhead line with masts from a part.
 * The line is drawn flat at y = 0 (the game drapes it on the terrain); the origin is the
 * formation level, and the top of rail is at `railTopM(entry)` above it, which is where
 * vehicles stand.
 *
 * Ported from GPT chapter 09A `model.ts` (`track()` and `wires()`), rewritten to follow a line
 * instead of a straight showroom stretch.
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { Built, Generator } from '../../core/generator.ts';
import { along, lineLength } from '../../core/geometry.ts';
import type { Vec2 } from '../../core/generator.ts';
import { COLOURS, num, Painter, perLod, sizeOf } from './common.ts';
import { frameMatrix, frames, linePoints, rect, stations, sweep, type Frame } from './line.ts';

interface Rail {
  heightM?: number;
  headWidthM?: number;
  colour?: string;
  /** Grooved tram rail set flush into the street. */
  grooved?: boolean;
}

interface Sleepers {
  type?: 'concrete' | 'timber' | 'steel' | 'none';
  spacingM?: number;
  lengthM?: number;
  widthM?: number;
  heightM?: number;
  colour?: string;
}

interface Ballast {
  topWidthM?: number;
  shoulderM?: number;
  depthM?: number;
  colour?: string;
}

interface Embedding {
  surface?: 'asphalt' | 'setts' | 'grass' | 'concrete';
  widthM?: number;
  colour?: string;
}

interface Rack {
  system?: 'abt' | 'strub' | 'riggenbach' | 'locher';
  colour?: string;
}

export interface Overhead {
  style?: 'catenary' | 'trolley';
  mast?: string;
  spacingM?: number;
  wireHeightM?: number;
  mastOffsetM?: number;
  systemHeightM?: number;
  sides?: 'one' | 'both';
}

/** Gauge in metres. */
export function gaugeOf(entry: Entry): number {
  return num(entry.gaugeMm, 1435) / 1000;
}

/** Height of the top of rail above the formation (y = 0 of the profile). */
export function railTopM(entry: Entry): number {
  const rail = (entry.rail as Rail) ?? {};
  // Embedded rails stand 2 cm proud of the street (GPT `street`), so the heads read in the road.
  if (rail.grooved || entry.embedding) return 0.02;
  const ballast = entry.ballast as Ballast | undefined;
  const depth = ballast ? num(ballast.depthM, 0.35) : 0.12;
  return depth + 0.03 + num(rail.heightM, 0.17);
}

function drawBallast(p: Painter, fr: Frame[], ballast: Ballast): void {
  const top = num(ballast.topWidthM, 3.2) / 2;
  const foot = top + num(ballast.shoulderM, 0.55);
  const depth = num(ballast.depthM, 0.35);
  p.add(sweep(fr, [[foot, 0], [top, depth], [-top, depth], [-foot, 0]]), ballast.colour ?? COLOURS.ballast, 'ballast');
}

function drawEmbedding(p: Painter, fr: Frame[], embedding: Embedding, gauge: number): void {
  const half = num(embedding.widthM, gauge + 1.2) / 2;
  const finish = embedding.surface === 'setts' ? 'setts' : embedding.surface === 'grass' ? 'grass' : embedding.surface === 'concrete' ? 'concrete' : 'asphalt';
  const colour = embedding.colour ?? (finish === 'grass' ? '#7f9a55' : finish === 'setts' ? '#8f8a82' : finish === 'concrete' ? COLOURS.concrete : '#6b6e70');
  p.add(sweep(fr, [[half, 0.004], [-half, 0.004]]), colour, finish);
}

function drawSleepers(p: Painter, points: Frame['p'][], s: Sleepers, top: number, gauge: number, withClips: boolean): void {
  if (s.type === 'none') return;
  const spacing = num(s.spacingM, 0.6);
  const length = num(s.lengthM, gauge + 1.15);
  const width = num(s.widthM, 0.26);
  const height = num(s.heightM, 0.18);
  const finish = s.type === 'timber' ? 'timber' : s.type === 'steel' ? 'metal' : 'concrete';
  const colour = s.colour ?? (s.type === 'timber' ? COLOURS.wood : s.type === 'steel' ? COLOURS.dark : COLOURS.concrete);
  for (const f of stations(points, spacing)) {
    p.add(boxGeometry(width, height, length), colour, finish, frameMatrix(f, 0, top - height / 2));
    if (withClips) {
      for (const k of [-1, 1]) p.add(boxGeometry(0.18, 0.03, 0.24), COLOURS.dark, 'metal', frameMatrix(f, (k * gauge) / 2, top + 0.012));
    }
  }
}

function boxGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d);
}

/** Rail cross-section: head, web and foot near, a plain bar further away. */
function railSection(offset: number, base: number, height: number, head: number, detailed: boolean): Array<[number, number]> {
  if (!detailed) return rect(offset, head, base, base + height);
  const foot = head * 2.1, web = head * 0.25, h1 = base + height * 0.12, h2 = base + height * 0.7;
  return [
    [offset - foot / 2, base], [offset - foot / 2, h1], [offset - web / 2, h1], [offset - web / 2, h2],
    [offset - head / 2, h2], [offset - head / 2, base + height], [offset + head / 2, base + height], [offset + head / 2, h2],
    [offset + web / 2, h2], [offset + web / 2, h1], [offset + foot / 2, h1], [offset + foot / 2, base],
  ];
}

function drawRails(p: Painter, fr: Frame[], rail: Rail, gauge: number, top: number, lod: number): void {
  const height = num(rail.heightM, rail.grooved ? 0.18 : 0.17);
  const head = num(rail.headWidthM, 0.072);
  const colour = rail.colour ?? COLOURS.silver;
  for (const k of [-1, 1]) {
    const offset = k * (gauge / 2 + head / 2);
    // The foot sinks 1 cm into the sleepers so the two faces never share a plane.
    p.add(sweep(fr, railSection(offset, top - height - 0.01, height + 0.01, head, lod === 0 && !rail.grooved), true), colour, 'metal');
    if (rail.grooved && lod <= 1) {
      // The groove: a dark slot on the inside of the head, then the check rail lip.
      p.add(sweep(fr, rect(offset - k * 0.062, 0.036, top - 0.02, top + 0.008)), COLOURS.dark, 'matte');
      p.add(sweep(fr, rect(offset - k * 0.095, 0.02, top - 0.03, top - 0.01)), COLOURS.steel, 'metal');
    }
  }
}

function drawRack(p: Painter, points: Frame['p'][], fr: Frame[], rack: Rack, top: number, lod: number): void {
  const colour = rack.colour ?? COLOURS.dark;
  const locher = rack.system === 'locher';
  const twin = rack.system === 'abt';
  // The rack bar sits slightly above the running rails.
  p.add(sweep(fr, rect(0, locher ? 0.09 : 0.13, top - 0.05, top + 0.06), true), colour, 'metal');
  if (lod > 0) return;
  const pitch = locher ? 0.085 : 0.12;
  for (const f of stations(points, pitch * 2)) {
    if (locher) {
      // Horizontal teeth on both sides of the bar.
      for (const k of [-1, 1]) p.add(boxGeometry(0.05, 0.05, 0.035), COLOURS.steel, 'metal', frameMatrix(f, k * 0.06, top + 0.01));
    } else if (twin) {
      for (const k of [-1, 1]) p.add(boxGeometry(0.06, 0.07, 0.03), COLOURS.steel, 'metal', frameMatrix(f, k * 0.035, top + 0.09));
    } else {
      p.add(boxGeometry(0.06, 0.07, 0.12), COLOURS.steel, 'metal', frameMatrix(f, 0, top + 0.09));
    }
  }
}

function drawHaulageRope(p: Painter, points: Frame['p'][], fr: Frame[], top: number, lod: number): void {
  p.add(sweep(fr, rect(0, 0.05, top - 0.02, top + 0.03), true), COLOURS.dark, 'metal');
  if (lod > 1) return;
  for (const f of stations(points, 7.4)) p.add(new THREE.CylinderGeometry(0.07, 0.07, 0.18, 8).rotateX(Math.PI / 2), COLOURS.steel, 'metal', frameMatrix(f, 0, top - 0.05));
}

/** Overhead line: masts (a part), contact wire, and a sagging messenger with droppers. */
export function drawOverhead(p: Painter, points: Frame['p'][], o: Overhead, top: number, lod: number): void {
  if (lod >= 3) return;
  const spacing = num(o.spacingM, 55);
  const wireY = top + num(o.wireHeightM, 5.3);
  const offset = num(o.mastOffsetM, 2.6);
  const system = num(o.systemHeightM, 1.2);
  const trolley = o.style === 'trolley';
  const masts = stations(points, spacing, 0.5);
  const sides = o.sides === 'both' || trolley ? [-1, 1] : [-1];
  if (o.mast) {
    const matrices = masts.flatMap((f) => sides.map((k) => frameMatrix(f, k * offset, 0, k > 0 ? Math.PI : 0)));
    p.part(o.mast, matrices, { reachM: offset, wireHeightM: wireY, systemHeightM: trolley ? 0 : system, spanWire: trolley });
  }
  const step = perLod(lod as 0 | 1 | 2 | 3, [2, 4, 10, 20]);
  const fr = frames(points, step);
  p.add(sweep(fr, rect(0, 0.016, wireY - 0.016, wireY), true), COLOURS.dark, 'metal');
  if (trolley) {
    if (lod <= 1) for (const f of masts) p.add(boxGeometry(0.012, 0.012, offset * 2), COLOURS.dark, 'metal', frameMatrix(f, 0, wireY + 0.35));
    return;
  }
  if (lod >= 2) return;
  const sag = (s: number) => {
    const t = (((s - 0.5) % spacing) + spacing) % spacing / spacing;
    return wireY + system - system * 0.75 * 4 * t * (1 - t);
  };
  p.add(sweep(fr, rect(0, 0.014, -0.014, 0), true, sag), COLOURS.dark, 'metal');
  if (lod === 0) {
    for (const f of stations(points, spacing / 8, 0.5 + spacing / 16)) {
      const h = sag(f.s) - wireY;
      if (h > 0.05) p.add(boxGeometry(0.01, h, 0.01), COLOURS.dark, 'metal', frameMatrix(f, 0, wireY + h / 2));
    }
  }
}

/** Showroom street around an embedded tram track: asphalt, kerbs and pavements. */
function drawPreviewStreet(p: Painter, fr: Frame[], width: number, points: Vec2[], lod: number): void {
  const half = width / 2;
  p.add(sweep(fr, [[half, -0.002], [-half, -0.002]]), '#737677', 'asphalt');
  for (const k of [-1, 1]) {
    p.add(sweep(fr, rect(k * (half + 0.08), 0.16, -0.02, 0.12), true), COLOURS.concrete, 'concrete');
    p.add(sweep(fr, [[k * (half + 1.8), 0.12], [k * (half + 0.16), 0.12]]), COLOURS.stone, 'setts');
  }
  if (lod >= 2) return;
  // GPT `street`: dashed lane lines (1.5 m every 3.75 m) and, near, gully grates by the kerb.
  const total = lineLength(points);
  const at = (s: number, offset: number) => {
    const a = along(points, s);
    return { x: a.p[0] + a.left[0] * offset, z: a.p[1] + a.left[1] * offset, ry: Math.atan2(-a.dir[1], a.dir[0]) };
  };
  for (const k of [-1, 1]) {
    for (let s = 1.1 + 0.75; s < total - 0.6; s += 3.75) {
      const q = at(s, k * (half - 0.52));
      p.box(COLOURS.cream, q.x, 0.004, q.z, 1.5, 0.012, 0.083, { ry: q.ry, finish: 'matte' });
    }
    if (lod > 0) continue;
    for (let s = 2; s < total - 1; s += 6) {
      const q = at(s, k * (half - 0.274));
      p.box(COLOURS.dark, q.x, 0.002, q.z, 0.591, 0.016, 0.312, { ry: q.ry, finish: 'metal' });
      for (let n = -3; n <= 3; n++) {
        const c = Math.cos(q.ry), d = -Math.sin(q.ry);
        p.box(COLOURS.steel, q.x + c * n * 0.078, 0.012, q.z + d * n * 0.078, 0.027, 0.012, 0.31, { ry: q.ry, finish: 'metal' });
      }
    }
  }
}

export const railProfile: Generator = {
  kind: 'rail-profile',
  anchor: 'line',
  build(entry, ctx): Built {
    const line = linePoints(ctx.anchor);
    const mapped = line.mapped;
    const study = (entry.preview as { lengthM?: number; mastSpacingM?: number } | undefined) ?? {};
    // Showroom: a straight study like GPT's (40 m, three masts), not the long default S-curve.
    const showLength = num(study.lengthM, 40);
    const points: Vec2[] = mapped ? line.points : [[-showLength / 2, 0], [showLength / 2, 0]];
    const lod = ctx.lod;
    const gauge = gaugeOf(entry);
    const rail = (entry.rail as Rail) ?? {};
    const top = railTopM(entry);
    const p = new Painter(ctx);
    const fr = frames(points, perLod(lod, [2, 4, 8, 40]));

    const preview = (entry.preview as { streetWidthM?: number } | undefined) ?? {};
    // inputs.previewStreet: a showroom (vehicle) that gives its own line still wants the street.
    if ((!mapped || ctx.inputs.previewStreet === true) && preview.streetWidthM && lod <= 2) drawPreviewStreet(p, fr, preview.streetWidthM, points, lod);

    if (entry.ballast) drawBallast(p, fr, entry.ballast as Ballast);
    if (entry.embedding) drawEmbedding(p, fr, entry.embedding as Embedding, gauge);
    if (lod <= 1 && entry.sleepers) drawSleepers(p, points, entry.sleepers as Sleepers, top - num(rail.heightM, 0.17), gauge, lod === 0);
    if (lod <= 2) drawRails(p, fr, rail, gauge, top, lod);
    if (entry.rack && lod <= 2) drawRack(p, points, fr, entry.rack as Rack, top, lod);
    if (entry.haulageRope && lod <= 2) drawHaulageRope(p, points, fr, top, lod);
    if (entry.overhead) {
      const overhead = entry.overhead as Overhead;
      drawOverhead(p, points, mapped ? overhead : { ...overhead, spacingM: num(study.mastSpacingM, 19.5) }, top, lod);
    }

    const object = p.build(entry.id);
    object.userData.railTopM = top;
    object.userData.lengthM = lineLength(points);
    return { object, size: sizeOf(object) };
  },
};
