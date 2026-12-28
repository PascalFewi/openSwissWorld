/**
 * Kind `conveyor`: a skiers' conveyor belt ("magic carpet", OSM `aerialway=magic_carpet`) lying on
 * the ground along a mapped line: a rubber belt in a low steel frame, boarding plates at both
 * ends, a control box at the bottom and, optionally, the arched polycarbonate gallery most Swiss
 * belts have against snow and wind.
 *
 * Like the ropeways (lift.ts) the line is straight from its first to its last point and, when
 * mapped (world/pipeline/lifts.py), follows the terrain under it (`inputs.groundM`); the showroom
 * uses an even slope (`preview`). An openSwissWorld design (no GPT original).
 */
import * as THREE from 'three';
import type { BuildContext, Built, Generator, Vec2 } from '../../core/generator.ts';
import { COLOURS, headingYaw, num, Painter, perLod, sizeOf } from './common.ts';
import { profileAt } from './lift.ts';

export const conveyor: Generator = {
  kind: 'conveyor',
  anchor: 'line',
  build(entry, ctx: BuildContext): Built {
    const lod = ctx.lod;
    const preview = (entry.preview as Record<string, unknown>) ?? {};
    const pts = ctx.anchor && (ctx.anchor.type === 'line' || ctx.anchor.type === 'path') && ctx.anchor.points.length >= 2 ? ctx.anchor.points : null;
    const mapped = !!pts;
    const showLength = num(preview.lengthM, 40);
    const ends: [Vec2, Vec2] = pts ? [pts[0]!, pts[pts.length - 1]!] : [[-showLength / 2, 0], [showLength / 2, 0]];
    const L = Math.max(4, Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]));
    const rise = num(ctx.inputs.riseM, mapped ? 0 : num(preview.riseM, L * 0.12));
    const profile = mapped && Array.isArray(ctx.inputs.groundM) && ctx.inputs.groundM.length >= 2 ? (ctx.inputs.groundM as number[]) : null;
    const ground = profile ? profileAt(profile, L) : (s: number) => (rise * s) / L;

    const belt = num(entry.beltWidthM, 0.8);
    const frame = num(entry.frameWidthM, 1.3);
    const deck = num(entry.deckM, 0.18); // belt surface over the ground
    const frameColour = String(entry.frameColour ?? COLOURS.silver);
    const beltColour = String(entry.beltColour ?? COLOURS.black);

    const p = new Painter(ctx);
    if (!mapped && lod <= 2) {
      const angle = Math.atan2(rise, L);
      p.box(COLOURS.moss, L / 2, rise / 2 - 0.3, 0, Math.hypot(L, rise) + 8, 0.5, frame + 8, { rz: angle, finish: 'grass' });
    }

    // Along the line in pieces that follow the ground.
    const pieces = Math.max(1, Math.min(perLod(lod, [80, 40, 16, 4]), Math.ceil(L / perLod(lod, [1, 2, 4, 10]))));
    const at = (k: number) => (L * k) / pieces;
    for (let k = 0; k < pieces; k++) {
      const s0 = at(k), s1 = at(k + 1);
      const y0 = ground(s0), y1 = ground(s1);
      // Frame: one flat box under the belt, side skirts at both edges.
      p.beam(frameColour, [s0, y0 + deck / 2 - 0.02, 0], [s1, y1 + deck / 2 - 0.02, 0], deck, 'metal', frame);
      p.beam(beltColour, [s0, y0 + deck, 0], [s1, y1 + deck, 0], 0.03, 'matte', belt);
      if (lod <= 1) {
        for (const side of [-1, 1]) {
          const z = (side * (belt + frame)) / 4 + (side * belt) / 4;
          p.beam(frameColour, [s0, y0 + deck + 0.06, z], [s1, y1 + deck + 0.06, z], 0.1, 'metal', 0.06);
        }
      }
    }
    // Boarding plates at both ends and the control box at the bottom.
    const plate = num(entry.plateM, 1.6);
    for (const [s, dir] of [[0, -1], [L, 1]] as const) {
      const y = ground(s);
      p.box(COLOURS.steel, s + (dir * plate) / 2, y + deck / 2 - 0.04, 0, plate, deck, frame + 0.3, { finish: 'metal' });
    }
    if (lod <= 2) {
      const y = ground(0);
      p.box(String(entry.boxColour ?? COLOURS.ochre), -0.6, y + 0.65, frame / 2 + 0.6, 0.5, 1.3, 0.35);
    }

    // Gallery: arched ribs and panels over the belt.
    if (entry.gallery !== false && lod <= 2) {
      const w = num(entry.galleryWidthM, 2.2) / 2;
      const h = num(entry.galleryHeightM, 2.3);
      const arc = perLod(lod, [8, 6, 4, 4]);
      const arch = (y: number) => Array.from({ length: arc + 1 }, (_, i) => {
        const a = (Math.PI * i) / arc;
        return [Math.cos(a) * w, y + Math.sin(a) * h] as [number, number];
      });
      const panel = String(entry.galleryColour ?? '#dbe7ea');
      const rib = String(entry.ribColour ?? COLOURS.silver);
      const spacing = num(entry.ribSpacingM, 2.4);
      const bays = Math.max(1, Math.round(L / spacing));
      for (let b = 0; b <= bays; b++) {
        const s = (L * b) / bays;
        const c = arch(ground(s));
        for (let i = 0; i < arc; i++) p.beam(rib, [s, c[i]![1], c[i]![0]], [s, c[i + 1]![1], c[i + 1]![0]], 0.07, 'metal');
        if (b === bays) break;
        const s1 = (L * (b + 1)) / bays;
        const d = arch(ground(s1));
        for (let i = 0; i < arc; i++) {
          p.quad(panel, [[s, c[i]![1], c[i]![0]], [s1, d[i]![1], d[i]![0]], [s1, d[i + 1]![1], d[i + 1]![0]], [s, c[i + 1]![1], c[i + 1]![0]]], 'glass');
        }
      }
    }

    const line = p.build(entry.id);
    const object = new THREE.Group();
    object.add(line);
    if (mapped) {
      line.position.set(ends[0][0], 0, ends[0][1]);
      line.rotation.y = headingYaw(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]);
    } else line.position.x = -L / 2;
    return { object, size: sizeOf(object) };
  },
};
