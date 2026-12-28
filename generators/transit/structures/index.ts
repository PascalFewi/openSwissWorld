/**
 * Kind `rail-structure`: viaducts, truss bridges, tunnel portals, the spiral tunnel and
 * protective galleries, fitted to the mapped line of the bridge, tunnel or gallery way.
 *
 * Bridges and galleries are built from straight modules (an arch span, a truss panel, a gallery
 * bay) laid end to end along the line, so they follow curves. Tunnels get a portal at each end
 * of the line, facing out. The formation (deck top) is at y = 0; the track itself comes from
 * the rail profile. Without an anchor the showroom shows a straight stretch with
 * `preview.track` on it; bridges then stand on the ground and a single portal faces −Z.
 *
 * Inputs the pipeline may pass: `deckHeightM` (deck above the valley floor, from the terrain),
 * `uphillSide` (`left`/`right` of the way, for galleries).
 */
import * as THREE from 'three';
import type { BuildContext, Built, Generator, Vec2 } from '../../../core/generator.ts';
import { along, lineLength } from '../../../core/geometry.ts';
import { COLOURS, faceForward, headingYaw, num, Painter, placement, sizeOf } from '../common.ts';
import { linePoints } from '../line.ts';
import { girderSpan, trussAbutment, trussPanel, viaductPier, viaductSpan } from './bridges.ts';
import { galleryBay, galleryEnd, portal, portalCut, spiral, type PortalParams } from './tunnels.ts';

/** Matrices for n equal straight modules along a polyline, and their length. */
function modules(points: Vec2[], target: number): { matrices: THREE.Matrix4[]; length: number; ends: THREE.Matrix4[] } {
  const total = lineLength(points);
  const n = Math.max(1, Math.round(total / target));
  const length = total / n;
  const matrices: THREE.Matrix4[] = [];
  for (let i = 0; i < n; i++) {
    const a = along(points, i * length).p, b = along(points, (i + 1) * length).p;
    matrices.push(placement(a[0], 0, a[1], headingYaw(b[0] - a[0], b[1] - a[1])));
  }
  const first = along(points, 0), last = along(points, total);
  return {
    matrices,
    length,
    ends: [placement(first.p[0], 0, first.p[1], headingYaw(first.dir[0], first.dir[1])), placement(last.p[0], 0, last.p[1], headingYaw(last.dir[0], last.dir[1]))],
  };
}

/** Draws one module in its own painter and merges copies of it into the main painter. */
function repeat(ctx: BuildContext, main: Painter, matrices: THREE.Matrix4[], draw: (p: Painter) => void): void {
  if (!matrices.length) return;
  const temp = new Painter(ctx);
  draw(temp);
  main.absorb({ object: temp.build('module') }, matrices);
}

function portalParams(entry: Record<string, unknown>): PortalParams {
  return {
    radius: num(entry.boreRadiusM, 2.33),
    springing: num(entry.springingM, 3.48),
    width: num(entry.widthM, 8.22),
    height: num(entry.heightM, 6.7),
    stone: String(entry.stone ?? COLOURS.stone),
  };
}

export const railStructure: Generator = {
  kind: 'rail-structure',
  build(entry, ctx): Built {
    const lod = ctx.lod;
    const kind = String(entry.structure);
    const preview = (entry.preview as Record<string, unknown>) ?? {};
    const mappedLine = ctx.anchor && (ctx.anchor.type === 'line' || ctx.anchor.type === 'path');
    const showroomLength = num(preview.lengthM, 40);
    const points: Vec2[] = mappedLine ? linePoints(ctx.anchor).points : [[-showroomLength / 2, 0], [showroomLength / 2, 0]];
    const main = new Painter(ctx);
    const stone = String(entry.stone ?? COLOURS.stone);
    let trackPoints: Vec2[] | null = mappedLine ? null : points;
    let bridge = false;
    let portalShowroom = false;

    if (kind === 'stone-arch-viaduct') {
      const v = { span: num(entry.spanM, 11), height: num(ctx.inputs.deckHeightM ?? entry.heightM, 13.5), deckWidth: num(entry.deckWidthM, 4.07), stone };
      const m = modules(points, v.span);
      v.span = m.length;
      repeat(ctx, main, m.matrices, (p) => viaductSpan(p, v, lod));
      repeat(ctx, main, [m.ends[1]!], (p) => viaductPier(p, v, 0));
      bridge = true;
    } else if (kind === 'steel-truss-bridge') {
      const t = { panel: num(entry.panelM, 4.25), depth: num(entry.depthM, 6.1), width: num(entry.widthM, 4.64), colour: String(entry.colour ?? '#40625c'), stone };
      const m = modules(points, t.panel);
      t.panel = m.length;
      repeat(ctx, main, m.matrices.filter((_, i) => i % 2 === 0), (p) => trussPanel(p, t, false, lod));
      repeat(ctx, main, m.matrices.filter((_, i) => i % 2 === 1), (p) => trussPanel(p, t, true, lod));
      const height = num(ctx.inputs.deckHeightM ?? entry.heightM, 7.4);
      const [start, end] = m.ends;
      repeat(ctx, main, [start!, end!.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI))], (p) => trussAbutment(p, t, height));
      bridge = true;
    } else if (kind === 'girder-bridge') {
      const g = { span: num(entry.spanM, 20), depth: num(entry.depthM, 1.6), width: num(entry.widthM, 4.8), height: num(ctx.inputs.deckHeightM ?? entry.heightM, 8), colour: String(entry.colour ?? '#5b6b70') };
      const m = modules(points, g.span);
      g.span = m.length;
      repeat(ctx, main, m.matrices.slice(0, 1), (p) => girderSpan(p, g, lod, false));
      repeat(ctx, main, m.matrices.slice(1), (p) => girderSpan(p, g, lod, true));
      const [start, end] = m.ends;
      const abutment = { panel: g.span, depth: g.depth, width: g.width, colour: g.colour, stone: COLOURS.concrete };
      repeat(ctx, main, [start!, end!.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI))], (p) => trussAbutment(p, abutment, g.depth + 1.5));
      bridge = true;
    } else if (kind === 'protective-gallery') {
      // The showroom shows the open, pillared side towards the viewer (−Z).
      const side = ctx.inputs.uphillSide ?? (mappedLine ? 'left' : 'right');
      const uphill = side === 'right' ? 1 : -1;
      const g = { bay: num(entry.bayM, 3.4), height: num(entry.heightM, 6.05), width: num(entry.widthM, 5.2), uphill };
      const m = modules(points, g.bay);
      g.bay = m.length;
      repeat(ctx, main, m.matrices, (p) => galleryBay(p, g, lod));
      if (lod <= 2) repeat(ctx, main, m.ends, (p) => galleryEnd(p, g));
    } else if (kind === 'tunnel-portal' || kind === 'spiral-tunnel') {
      const o = portalParams(entry);
      if (mappedLine) {
        // A portal at each end of the tunnel way, facing out of the hill.
        const m = modules(points, lineLength(points));
        const [start, end] = m.ends;
        repeat(ctx, main, [start!.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI)), end!], (p) => portal(p, o, lod));
      } else if (kind === 'spiral-tunnel') {
        const turn = { ...o, turnRadius: num(entry.turnRadiusM, 12.9), rise: num(entry.riseM, 8) };
        spiral(main, turn, lod);
        repeat(ctx, main, [placement(0, 0, 0, Math.PI), placement(0, turn.rise, 0)], (p) => portal(p, o, lod, false));
        trackPoints = null;
      } else {
        repeat(ctx, main, [placement(2.3, 0, 0)], (p) => {
          portal(p, o, lod);
          if (lod <= 2) portalCut(p, o, lod);
        });
        trackPoints = [[-6, 0], [14, 0]];
        portalShowroom = true;
      }
    } else {
      throw new Error(`${entry.id}: unknown structure "${kind}"`);
    }

    const object = new THREE.Group();
    object.add(main.build(entry.id));
    if (trackPoints && typeof preview.track === 'string' && ctx.catalogue.has(preview.track)) {
      object.add(ctx.build(preview.track, { lod, seed: ctx.seed, anchor: { type: 'line', points: trackPoints } }).object);
    }
    if (portalShowroom) {
      // Showroom: the portal faces −Z, towards the viewer.
      const outer = faceForward(object);
      return { object: outer, size: sizeOf(outer) };
    }
    if (!mappedLine && bridge) {
      // Showroom: the bridge stands on the ground, its deck raised to the height of the bridge.
      const outer = new THREE.Group();
      object.position.y = -new THREE.Box3().setFromObject(object).min.y;
      outer.add(object);
      return { object: outer, size: sizeOf(outer) };
    }
    return { object, size: sizeOf(object) };
  },
};
