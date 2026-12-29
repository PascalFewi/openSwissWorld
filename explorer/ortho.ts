/**
 * The aerial image without the modelled ways: SWISSIMAGE shows every road and track, which the
 * scene draws again as geometry. Where the mapped line and the photographed road do not match
 * exactly (a metre is common), the photo's asphalt shows beside the model, and every surface that
 * takes its colour from the photo next to a road (verges, grass strips) turns grey.
 *
 * Rule, the same everywhere: the footprint of every drawn road and rail line (its catalogue
 * cross-section: carriageway, shoulder, sidewalk, verge, plus a margin) is cut out of the photo
 * with a soft edge and filled from the ground around it by pull–push: the photo halved step by
 * step (premultiplied alpha, so holes do not count), then each level filled from the coarser one
 * behind it (`destination-over`). Five canvas operations per level, on the GPU.
 *
 * Tunnels are left alone (the ground above them is not a road).
 *
 * Ways that are not modelled but lie on the ground (pedestrian ways, placements.json
 * `groundWays`) are painted into the photo instead (`paintGroundWays`).
 */
import type { Catalogue } from '../core/catalogue.ts';

type Vec2 = [number, number];

interface WayPlacement {
  domain: string;
  id: string;
  at: [number, number, number];
  inputs: Record<string, unknown>;
  anchor?: { type: string; points?: Vec2[]; ring?: Vec2[] };
}

/** Margin around the drawn cross-section, metres (mapping offset of OSM lines against the photo). */
const MARGIN_M = 0.8;
/** Soft edge of the cut, metres. */
const FEATHER_M = 0.5;

const n = (v: unknown): number => (typeof v === 'number' && isFinite(v) ? v : 0);

/** Half the width a profile covers on the ground, metres (0 if unknown); `paved`: without the verge. */
export function profileReach(entry: Record<string, unknown> | undefined, paved = false): number {
  if (!entry) return 0;
  const part = (k: string) => n((entry[k] as { widthM?: number } | undefined)?.widthM);
  const ballast = entry.ballast as { topWidthM?: number; shoulderM?: number } | undefined;
  if (ballast) return n(ballast.topWidthM) / 2 + n(ballast.shoulderM);
  const width = n(entry.widthM);
  if (!width) return 0;
  return width / 2 + part('shoulder') + part('sidewalk') + (entry.kerb ? 0.3 : 0) + (paved ? 0 : part('verge'));
}

/**
 * Draws the footprint of the drawn ways (black) on a canvas `px` pixels per metre, north up:
 * the whole cross-section plus `margin`, or (`paved`) only what is not grass.
 */
function drawWays(ctx: CanvasRenderingContext2D, px: number, sizeM: number, placements: WayPlacement[], catalogue: Catalogue, margin: number, paved: boolean): void {
  const half = sizeM / 2;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = ctx.fillStyle = '#000';
  const trace = (at: [number, number, number], pts: Vec2[]) => {
    ctx.beginPath();
    pts.forEach((q, i) => {
      const x = (at[0] + q[0] + half) * px, y = (at[2] + q[1] + half) * px;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
  };
  for (const p of placements) {
    const osm = (p.inputs.osm ?? {}) as Record<string, unknown>;
    if (osm.tunnel && osm.tunnel !== 'no') continue;
    if ((p.domain === 'roads' || p.domain === 'rail') && p.anchor?.type === 'line' && p.anchor.points && p.anchor.points.length > 1) {
      const reach = profileReach(catalogue.has(p.id) ? (catalogue.get(p.id) as unknown as Record<string, unknown>) : undefined, paved);
      if (!reach) continue;
      ctx.lineWidth = Math.max(1, 2 * (reach + margin) * px);
      trace(p.at, p.anchor.points);
      ctx.stroke();
    } else if (p.domain === 'junctions' && p.anchor?.type === 'area' && p.anchor.ring && p.anchor.ring.length > 2) {
      ctx.lineWidth = Math.max(1, 2 * margin * px);
      trace(p.at, p.anchor.ring);
      ctx.closePath();
      ctx.fill();
      if (margin > 0) ctx.stroke();
    }
  }
}

/** A way painted on the ground (world/format.ts `GroundWay`). */
export interface GroundWayLike {
  surface: string;
  widthM: number;
  at: [number, number, number];
  points: Vec2[];
}

/**
 * Paved ground ways are drawn this much wider (metres, both sides together): OSM lines lie a
 * metre or so off the photo, and a lane or a set of steps between houses is often paved from
 * wall to wall, wider than its mapped width; between two narrow ways the photo's shadows showed.
 */
export const PAVED_MARGIN_M = 1.2;

/** Strokes the ground ways at their width plus `margin` metres; `style` gives each one's colour (null: skipped). */
function strokeGroundWays(ctx: CanvasRenderingContext2D, px: number, sizeM: number, ways: GroundWayLike[], style: (w: GroundWayLike) => string | null, margin = 0): void {
  const half = sizeM / 2;
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const w of ways) {
    const s = style(w);
    if (!s) continue;
    ctx.strokeStyle = s;
    ctx.lineWidth = Math.max(1, (w.widthM + margin) * px);
    ctx.beginPath();
    w.points.forEach((q, i) => {
      const x = (w.at[0] + q[0] + half) * px, y = (w.at[2] + q[1] + half) * px;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.stroke();
  }
}

/**
 * The ground ways painted into the photo in their surface's colour (the catalogue colour, the
 * albedo a road of that surface has), with a soft edge: a lane between houses then reads as setts
 * or asphalt rather than the photo's roofs, shadows and parked things (the scene casts its own
 * shadows; the photo's would be doubled). Paved ways cover the photo; unbound surfaces (gravel,
 * dirt, grass) are painted thinner: the photo of a trail is already the trail. Close up the
 * terrain shader draws the surface's own texture on the paved ones (explorer/terrain.ts).
 */
export function paintGroundWays(photo: HTMLCanvasElement, sizeM: number, ways: GroundWayLike[], catalogue: Catalogue): void {
  if (!ways.length) return;
  const ctx = photo.getContext('2d')!;
  const px = photo.width / sizeM;
  // The ways are stroked sharp on a layer of their own, which is then blurred onto the photo in
  // one pass. (A canvas filter applies to every draw call: with the blur set while stroking, a
  // town's thousands of ways meant thousands of full-size blur passes, enough for the GPU to
  // reset and the WebGL context to be lost: a black scene.)
  const layer = document.createElement('canvas');
  layer.width = photo.width;
  layer.height = photo.height;
  const lctx = layer.getContext('2d')!;
  for (const [alpha, unbound] of [[1, false], [0.45, true]] as const) {
    lctx.clearRect(0, 0, layer.width, layer.height);
    let any = false;
    strokeGroundWays(
      lctx,
      px,
      sizeM,
      ways,
      (w) => {
        const e = catalogue.has(w.surface) ? (catalogue.get(w.surface) as unknown as Record<string, unknown>) : undefined;
        const loose = e?.group === 'unbound' || e?.group === 'grass';
        const ok = loose === unbound && typeof e?.colour === 'string';
        any ||= ok;
        return ok ? (e!.colour as string) : null;
      },
      unbound ? 0 : PAVED_MARGIN_M,
    );
    if (!any) continue;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.filter = `blur(${Math.max(0.5, 0.25 * px)}px)`;
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  }
  layer.width = 0;
}

/** Per pixel of an S × S grid (row 0 north): `value` of the ground way there (1–255), 0 none; ways widened by `margin` m. */
export function groundWayRaster(S: number, sizeM: number, ways: GroundWayLike[], value: (w: GroundWayLike) => number, margin = 0): Uint8Array {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  strokeGroundWays(ctx, S / sizeM, sizeM, ways, (w) => {
    const v = value(w);
    return v > 0 && v < 256 ? `rgb(${v},0,0)` : null;
  }, margin);
  const data = ctx.getImageData(0, 0, S, S).data;
  const out = new Uint8Array(S * S);
  // Antialiased edges blend with transparent black: keep only pixels at (nearly) full coverage.
  for (let i = 0; i < out.length; i++) out[i] = data[i * 4 + 3]! > 200 ? data[i * 4]! : 0;
  c.width = 0;
  return out;
}

/**
 * Where the ways are paved (carriageway, shoulder, sidewalk, ballast; the ground ways), on an
 * S × S grid, row 0 north: 1 = way.
 */
export function pavedMask(S: number, sizeM: number, placements: WayPlacement[], catalogue: Catalogue, ground: GroundWayLike[] = []): Uint8Array {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  drawWays(ctx, S / sizeM, sizeM, placements, catalogue, 0.2, true);
  strokeGroundWays(ctx, S / sizeM, sizeM, ground, () => '#000');
  const data = ctx.getImageData(0, 0, S, S).data;
  const out = new Uint8Array(S * S);
  for (let i = 0; i < out.length; i++) out[i] = data[i * 4 + 3]! > 64 ? 1 : 0;
  c.width = 0;
  return out;
}

/** A canvas with the photo, the drawn ways cut out and filled from around them. */
export function orthoWithoutWays(image: HTMLImageElement | ImageBitmap, sizeM: number, placements: WayPlacement[], catalogue: Catalogue): HTMLCanvasElement {
  const W = image.width, H = image.height;
  const px = W / sizeM;
  const make = (w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return [c, c.getContext('2d', { willReadFrequently: false })!] as const;
  };
  // The footprint, sharp, on its own canvas; then cut out of the photo once, blurred.
  const [mask, ctx] = make(W, H);
  drawWays(ctx, px, sizeM, placements, catalogue, MARGIN_M, false);
  const [base, bctx] = make(W, H);
  bctx.drawImage(image, 0, 0);
  bctx.globalCompositeOperation = 'destination-out';
  bctx.filter = `blur(${Math.max(1, FEATHER_M * px * 0.5)}px)`;
  bctx.drawImage(mask, 0, 0);
  bctx.filter = 'none';
  bctx.globalCompositeOperation = 'source-over';
  mask.width = 0;
  // Pull: halve down to 8 px (premultiplied averages: holes do not count).
  const levels: Array<readonly [HTMLCanvasElement, CanvasRenderingContext2D]> = [[base, bctx]];
  while (levels.at(-1)![0].width > 8) {
    const [prev] = levels.at(-1)!;
    const lv = make(Math.max(1, prev.width >> 1), Math.max(1, prev.height >> 1));
    lv[1].imageSmoothingEnabled = true;
    lv[1].imageSmoothingQuality = 'medium';
    lv[1].drawImage(prev, 0, 0, lv[0].width, lv[0].height);
    levels.push(lv);
  }
  // The coarsest level made opaque, then push: each level filled from the coarser one behind it.
  const [top, tctx] = levels.at(-1)!;
  tctx.globalCompositeOperation = 'destination-over';
  tctx.fillStyle = '#6f7d4f';
  tctx.fillRect(0, 0, top.width, top.height);
  for (let l = levels.length - 2; l >= 0; l--) {
    const [c, cx] = levels[l]!;
    cx.globalCompositeOperation = 'destination-over';
    cx.imageSmoothingEnabled = true;
    cx.drawImage(levels[l + 1]![0], 0, 0, c.width, c.height);
    cx.globalCompositeOperation = 'source-over';
  }
  for (let l = 1; l < levels.length; l++) levels[l]![0].width = 0;
  return base;
}
