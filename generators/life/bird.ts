/**
 * Kind `bird`: small low-poly birds. Two modes:
 * - `circling`: a raptor soaring on a circle high above its anchor (origin = circle centre on
 *   the ground). `update(seconds)` moves it round the circle, banked, with rare wing beats.
 * - `ground`: a bird walking on the ground (crow, chough, chicken); `update` makes it peck.
 *
 * Levels of detail: 0 about 150 triangles; 1 about 50; 2 a box and a wing card; 3 a card or a
 * box. The motion is a function of seed and time only.
 */
import * as THREE from 'three';
import type { Built, Generator } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { seedFor } from '../../core/random.ts';
import { addLoft, ball, box, card, colourOf, num, obj, paint, phaseOf, rod, shiftGeometry, spanOf, str, v3, type Ring } from './kit.ts';

const DEG = Math.PI / 180;

export const bird: Generator = {
  kind: 'bird',
  build(entry, ctx): Built {
    const lod = ctx.lod;
    const mode = str(entry.mode, 'ground');
    const size = obj(entry.size), colours = obj(entry.colours);
    const len = num(size.lengthM, 0.45), span = num(size.wingspanM, 0.9), br = num(size.bodyM, 0.07);
    const plump = num(entry.plump, 1);
    const legLen = mode === 'ground' ? num(size.legsM, len * 0.22) : 0;
    const bodyColour = colourOf(ctx, colours.body, 'body', '#2b2b2d');
    const mBody = paint(ctx, bodyColour, 0.85);
    const mWing = paint(ctx, colours.wing === undefined ? bodyColour : colourOf(ctx, colours.wing, 'wing', '#2b2b2d'), 0.85, 0, THREE.DoubleSide);
    const mHead = paint(ctx, colours.head === undefined ? bodyColour : colourOf(ctx, colours.head, 'head', '#2b2b2d'), 0.85);
    const mBeak = paint(ctx, colourOf(ctx, colours.beak, 'beak', '#3a3633'), 0.6);
    const mLegs = paint(ctx, colourOf(ctx, colours.legs, 'legs', '#3a3633'), 0.7);

    // Body centre: in the air at the origin of the flyer, on the ground above the legs.
    const cy = mode === 'ground' ? legLen + br * plump * 0.9 : 0;
    const neck = v3(0, cy + br * 0.6, -len * 0.32);
    const headC = mode === 'ground' ? neck.clone().add(v3(0, br * 0.9, -br * 0.3)) : v3(0, cy + br * 0.15, -len * 0.42);
    const hr = br * num(size.headScale, 0.75);

    const root = new THREE.Group();
    root.name = entry.id;
    const flyer = new THREE.Group();
    flyer.rotation.order = 'YXZ';
    root.add(flyer);

    const bodyBatch = new MeshBatch();
    const headBatch = lod === 0 && mode === 'ground' ? new MeshBatch() : bodyBatch;
    const wings: THREE.Group[] = [];
    const halfSpan = span / 2, chord = len * 0.38;

    if (lod >= 2) {
      if (lod === 2 || mode === 'ground') box(bodyBatch, mBody, v3(br * 2 * plump, br * 2 * plump, len * 0.8), v3(0, cy, 0));
      if (mode === 'circling') card(bodyBatch, mWing, [v3(-halfSpan, 0, 0), v3(halfSpan, 0, 0), v3(0, 0, chord * 0.8)]);
      flyer.add(bodyBatch.build('bird'));
    } else {
      const fine = lod === 0;
      const t = fine ? [0, 0.25, 0.55, 0.8, 1] : [0, 0.5, 1];
      const w = fine ? [0.3, 0.85, 1, 0.85, 0.45] : [0.4, 1, 0.5];
      const rings: Ring[] = t.map((f, i) => ({ c: v3(0, cy + (mode === 'ground' ? f * br * 0.5 : 0), len * 0.3 - f * len * 0.62), w: br * plump * w[i]!, h: br * plump * w[i]! * 1.05 }));
      addLoft(bodyBatch, [mBody], rings, fine ? 7 : 5);
      if (fine) ball(headBatch, mHead, headC, hr, 6, 4);
      else box(headBatch, mHead, v3(hr * 1.6, hr * 1.6, hr * 1.8), headC);
      const beakLen = num(size.beakM, br * 0.9);
      rod(headBatch, mBeak, headC.clone().add(v3(0, 0, -hr * 0.8)), headC.clone().add(v3(0, -beakLen * 0.25, -hr * 0.8 - beakLen)), hr * 0.35, 0.004, 4);
      if (fine && entry.comb === true) {
        const mComb = paint(ctx, colourOf(ctx, colours.comb, 'comb', '#b8342c'), 0.7);
        box(headBatch, mComb, v3(hr * 0.25, hr * 0.7, hr * 1.2), headC.clone().add(v3(0, hr * 0.95, -hr * 0.1)));
        box(headBatch, mComb, v3(hr * 0.25, hr * 0.6, hr * 0.35), headC.clone().add(v3(0, -hr * 0.9, -hr * 0.7)));
      }
      // Tail fan.
      const tailLen = num(size.tailM, len * 0.3);
      const tailUp = mode === 'ground' && entry.comb === true ? tailLen * 0.8 : 0;
      card(bodyBatch, mWing, [v3(0, cy, len * 0.22), v3(-br * 1.2, cy + tailUp, len * 0.22 + tailLen), v3(br * 1.2, cy + tailUp, len * 0.22 + tailLen)]);
      // Legs.
      if (mode === 'ground') for (const sx of [-1, 1]) rod(bodyBatch, mLegs, v3(sx * br * 0.4, cy - br * 0.6, 0.02), v3(sx * br * 0.45, 0, 0.0), 0.007, 0.006, 3, false);
      // Wings: spread when flying, folded along the body on the ground.
      for (const sx of [-1, 1]) {
        const pivot = new THREE.Group();
        const wb = new MeshBatch();
        const shoulder = v3(sx * br * 0.6, cy + br * 0.2, -len * 0.08);
        if (mode === 'circling') {
          // Slightly raised, with "fingers" at the tip (two cards: arm and hand).
          const elbow = v3(sx * halfSpan * 0.5, cy + halfSpan * 0.05, -len * 0.06);
          const tip = v3(sx * halfSpan, cy + halfSpan * 0.12, len * 0.02);
          card(wb, mWing, [shoulder, elbow, elbow.clone().add(v3(0, 0, chord)), shoulder.clone().add(v3(0, 0, chord * 0.9))]);
          card(wb, mWing, [elbow, tip, tip.clone().add(v3(-sx * halfSpan * 0.08, 0, chord * 0.6)), elbow.clone().add(v3(0, 0, chord))]);
        } else {
          const back = v3(sx * br * plump * 0.95, cy + br * 0.3, len * 0.28);
          card(wb, mWing, [shoulder.clone().setX(sx * br * plump * 0.98), back, back.clone().add(v3(0, -br * 0.9, -len * 0.05)), shoulder.clone().add(v3(sx * br * 0.35, -br * 0.8, 0))]);
        }
        pivot.add(wb.build('wing'));
        shiftGeometry(pivot, shoulder.clone().negate());
        pivot.position.copy(shoulder);
        flyer.add(pivot);
        wings.push(pivot);
      }
      flyer.add(bodyBatch.build('bird'));
    }

    let headPivot: THREE.Group | null = null;
    if (headBatch !== bodyBatch) {
      headPivot = new THREE.Group();
      headPivot.add(headBatch.build('head'));
      shiftGeometry(headPivot, neck.clone().negate());
      headPivot.position.copy(neck);
      flyer.add(headPivot);
    }

    const circle = obj(entry.circle), flap = obj(entry.flap), peck = obj(entry.peck);
    const radius = spanOf(circle.radiusM, 40, seedFor(ctx.seed, 'radius'));
    const height = spanOf(circle.heightM, 80, seedFor(ctx.seed, 'height'));
    const period = Math.max(4, num(circle.periodS, 40));
    const start = phaseOf(ctx.seed, 'circle');
    const flapPeriod = Math.max(0.2, num(flap.periodS, 0.8)), flapAmp = num(flap.degrees, 25) * DEG;
    const peckPeriod = Math.max(0.3, num(peck.periodS, 1.6));
    const p1 = phaseOf(ctx.seed, 'flap'), p2 = phaseOf(ctx.seed, 'peck');

    const place = (seconds: number) => {
      if (mode === 'circling') {
        const a = start + ((Math.PI * 2) / period) * seconds;
        flyer.position.set(radius * Math.cos(a), height + 2 * Math.sin(a * 3 + p1), radius * Math.sin(a));
        flyer.rotation.set(0, Math.PI - a, -18 * DEG);
        // Long glides, now and then a few beats.
        const gate = Math.max(0, Math.sin(((Math.PI * 2) / 11) * seconds + p1) - 0.6) / 0.4;
        const beat = Math.sin(((Math.PI * 2) / flapPeriod) * seconds) * flapAmp * gate;
        wings.forEach((wing, i) => (wing.rotation.z = (i === 0 ? -1 : 1) * beat));
      } else if (headPivot) {
        const s = Math.max(0, Math.sin(((Math.PI * 2) / peckPeriod) * seconds + p2));
        headPivot.rotation.x = -0.9 * s * s * s;
      }
    };
    place(0);
    const extent = mode === 'circling' ? { width: radius * 2 + span, depth: radius * 2 + span, height: height + 4 } : { width: span * 0.3, depth: len, height: cy + br + hr * 2 };
    return { object: root, size: extent, update: place };
  },
};
