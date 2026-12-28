/**
 * The showroom of GPT chapter 05B (`study.js`) shared by surfaces, cross-sections, markings,
 * point features and junctions: a straight 180 m road along z through a 200 m grass plot with
 * 95 trees (`plot05b`), framed for the viewer like GPT's inspection cameras.
 *
 * The viewer's rider camera stands 1.25 × frame before the centre and 0.15 × that to the +x side,
 * looking along +z; the road is shifted so that the rider stands `riderM` right of its centre line
 * (GPT: 2.1 m for cross-sections, 0 for surfaces). Our paths measure offsets to the left; GPT's
 * x (to the right of its rider) is our offset −x.
 */
import * as THREE from 'three';
import type { Built, BuildContext } from '../../core/generator.ts';
import { Path } from './common.ts';
import { plot05b, Study } from './study.ts';

export interface Showroom05b {
  st: Study;
  path: Path;
  /** Wraps the drawn objects into a built showroom with GPT's framing. */
  finish(...objects: THREE.Object3D[]): Built;
}

export function showroom05b(ctx: BuildContext, opts: { frameM: number; riderM?: number; clearZM?: number; lengthM?: number; name: string }): Showroom05b {
  const st = new Study(ctx, 'study-05b');
  st.keepOrbitClear(opts.frameM);
  const d = 1.25 * opts.frameM;
  const x = 0.15 * d + (opts.riderM ?? 0);
  const L = opts.lengthM ?? 180;
  const path = new Path([[x, -L / 2], [x, L / 2]]);
  return {
    st,
    path,
    finish(...objects) {
      plot05b(st, { clearZM: opts.clearZM });
      const group = new THREE.Group();
      group.name = opts.name;
      for (const o of objects) group.add(o);
      group.add(st.build('study'));
      return { object: group, size: { width: opts.frameM, depth: opts.frameM, height: 0.5 }, ownGround: true };
    },
  };
}
