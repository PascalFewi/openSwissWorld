/**
 * Bridges (kind `bridge`): concrete beam, stone arch, steel truss, covered timber bridge,
 * suspension footbridge and viaduct. Ported from GPT chapter 05B `study.js` (entries 42–47).
 *
 * Anchor: a line, the mapped bridge way. The deck spans the whole line, its top at the line's
 * height (y = 0 locally): the road surface continues across. Everything else hangs below the
 * deck down to `heightM` (from `ctx.inputs.heightM`, the measured clearance, when given), as
 * wide as `ctx.inputs.deckWidthM` when given. A bridge that carries several ways (carriageway,
 * tram tracks, pavements; world/pipeline/bridges.py) has the line as its axis and the deck
 * `deckLeftM` to its left and `deckRightM` to its right: one deck, railings on its outer
 * edges, one set of piers. The
 * showroom uses a 40 m gently curved line, a river below and short approach roads.
 *
 * A mapped bridge carries its layout (world/pipeline/bridges.py, ./bridge-layout.ts): supports
 * placed outside every opening, the free height over each opening, the ground below the deck.
 * Piers stand only on those supports and reach the local ground; abutments sit behind the deck
 * ends; nothing solid comes lower than an opening's free height; an arch span that cannot clear
 * its openings is a beam span (docs/domains/infrastructure.md part 2).
 *
 *   form: beam | arch | truss | covered | suspension
 */
import * as THREE from 'three';
import type { Entry } from '../../core/catalogue.ts';
import type { Generator, Lod } from '../../core/generator.ts';
import { Kit, lineOf, Materials, num, PAINT, Path, rect, sizeOf, STEP, type Sheet } from './common.ts';
import { bankFaces, showroomRoad } from './structure-study.ts';
import { bridgeLayout, intrados, type Layout } from './bridge-layout.ts';
import { plot05b, Study } from './study.ts';

type Spec = { material?: string; colour?: string; [k: string]: unknown };

interface Bridge {
  form: 'beam' | 'arch' | 'truss' | 'covered' | 'suspension';
  heightM?: number;
  deck: Spec & { widthM: number; thicknessM?: number; surface?: string };
  railing?: Spec & { form?: 'steel' | 'timber' | 'parapet' | 'none'; heightM?: number };
  piers?: Spec & { everyM?: number; count?: number; widthM?: number };
  girders?: Spec & { depthM?: number };
  arch?: Spec & { spans?: number; spanM?: number; riseM?: number };
  truss?: Spec & { heightM?: number; panelM?: number };
  roof?: Spec & { pitchDeg?: number; overhangM?: number };
  walls?: Spec & { heightM?: number };
  cables?: Spec & { towerHeightM?: number; towerInsetM?: number; sagM?: number; hangerM?: number };
  abutments?: Spec;
}

/** Railing posts and rails along both deck edges (GPT `rail()`). */
function railing(kit: Kit, mats: Materials, b: Bridge, path: Path, half: number, lod: Lod): void {
  const r = b.railing ?? {};
  if (r.form === 'none') return;
  const h = r.heightM ?? 1.1;
  if (r.form === 'parapet') {
    const m = kit.sheet(mats.part(r, 'materials/stone/masonry', '#ada899'));
    for (const k of [-1, 1]) m.sweep(path, rect(k * half - 0.25, k * half + 0.25, 0, h), 0, path.length, STEP[lod]!);
    return;
  }
  const m = kit.sheet(r.form === 'timber' ? mats.part(r, 'materials/timber/planks', '#805537') : mats.plain(r.colour ?? PAINT.dark, 0.5, 0.5));
  for (const k of [-1, 1]) {
    const o = k * (half - 0.08);
    if (lod <= 1) for (let s = 0; s <= path.length; s += lod === 0 ? 2 : 4) m.block(path, s, o, 0, 0.1, 0.1, h);
    const rails = lod === 0 ? [0.47, h - 0.05] : [h - 0.05];
    if (lod <= 2) for (const y of rails) m.sweep(path, rect(o - 0.04, o + 0.04, y - 0.045, y + 0.045), 0, path.length, STEP[lod]!);
  }
}

/** Piers: square columns from the deck soffit to the ground, in pairs across. */
function piers(sheet: Sheet, b: Bridge, path: Path, half: number, H: number, lod: Lod): void {
  const p = b.piers;
  if (!p) return;
  // GPT: piers in the middle of each span of `everyM` (a 40 m bridge: at 10 m and 30 m).
  const n = p.count ?? Math.max(1, Math.round(path.length / (p.everyM ?? 20)));
  const w = p.widthM ?? 1.2;
  const soffit = -(b.deck.thicknessM ?? 0.52) - (b.girders?.depthM ?? 0);
  for (let j = 1; j <= n; j++) {
    const s = (path.length * (j - 0.5)) / n;
    const offsets = lod >= 2 ? [0] : [-half * 0.65, half * 0.65];
    for (const o of offsets) sheet.block(path, s, o, -H, w, lod >= 2 ? half * 1.3 + w : w, H + soffit);
  }
}

/** Solid masonry with arches cut out: vertical slices from the deck down to the intrados. */
function arches(sheet: Sheet, b: Bridge, path: Path, half: number, H: number, lod: Lod): void {
  const a = b.arch ?? {};
  const spans = a.spans ?? Math.max(1, Math.round(path.length / (a.spanM ?? 13)));
  const l = path.length / spans;
  const rise = a.riseM ?? H * 0.84;
  const slices = [48, 16, 6, 1][lod]!;
  const top = -0.45;
  for (let j = 0; j < spans; j++) {
    for (let i = 0; i < slices; i++) {
      const u = (i + 0.5) / slices - 0.5;
      // GPT: h = 7.9 − 6.6·√(1 − (2.33u)²): a segmental arch with solid pier zones.
      const h = lod === 3 ? H * 0.5 : H - rise * Math.sqrt(Math.max(0, 1 - (u * 2.33) ** 2));
      const s0 = j * l + (i * l) / slices, s1 = j * l + ((i + 1) * l) / slices;
      sheet.sweep(path, rect(-half, half, top - Math.min(H, h), top), s0, s1 + 0.002, l);
    }
  }
}

/** Truss sides: top chord, verticals and alternating diagonals (GPT 44, 45). */
function truss(sheet: Sheet, b: Bridge, path: Path, half: number, lod: Lod): void {
  const t = b.truss ?? {};
  const h = t.heightM ?? 3.5, panel = t.panelM ?? 4;
  const x = half - 0.08;
  for (const k of [-1, 1]) {
    const o = k * x;
    sheet.sweep(path, rect(o - 0.11, o + 0.11, h - 0.13, h + 0.13), 0, path.length, STEP[lod]!);
    if (lod >= 2) continue;
    let up = false;
    for (let s = 0; s < path.length - 0.01; s += panel, up = !up) {
      const e = Math.min(path.length, s + panel);
      sheet.block(path, s, o, 0, 0.2, 0.18, h);
      const a = path.at(s, o, up ? h : 0), c = path.at(e, o, up ? 0 : h);
      sheet.beam(a, c, 0.22);
    }
    sheet.block(path, path.length, o, 0, 0.2, 0.18, h);
  }
}

/** Covered bridge: plank side walls and a pitched roof over the truss (GPT 45). */
function covered(kit: Kit, mats: Materials, b: Bridge, path: Path, half: number, lod: Lod): void {
  const walls = kit.sheet(mats.part(b.walls, 'materials/timber/planks', '#805537'));
  const wh = b.walls?.heightM ?? 2;
  for (const k of [-1, 1]) walls.sweep(path, rect(k * half - 0.08, k * half + 0.08, 0, wh), 0, path.length, STEP[lod]!);
  const roof = kit.sheet(mats.part(b.roof, 'materials/roof/clay-tiles', '#674139'));
  const eave = (b.truss?.heightM ?? 3.5) + 0.2, over = half + (b.roof?.overhangM ?? 0.5);
  const ridge = eave + over * Math.tan(((b.roof?.pitchDeg ?? 28) * Math.PI) / 180), t = 0.22;
  roof.sweep(path, [[-over, eave - t], [-over, eave], [0, ridge], [0, ridge - t]], -0.5, path.length + 0.5, STEP[lod]!);
  roof.sweep(path, [[0, ridge - t], [0, ridge], [over, eave], [over, eave - t]], -0.5, path.length + 0.5, STEP[lod]!);
}

/** Suspension footbridge: two towers per side, parabolic cables and hangers (GPT 46). */
function suspension(sheet: Sheet, b: Bridge, path: Path, half: number, lod: Lod): void {
  const c = b.cables ?? {};
  const tower = c.towerHeightM ?? 5.6, inset = c.towerInsetM ?? 4, low = 1.44;
  const L = path.length, a = inset, z = L - inset;
  const cable = (s: number) => {
    if (s < a) return tower * (s / a);
    if (s > z) return tower * ((L - s) / inset);
    const u = (s - L / 2) / ((z - a) / 2);
    return low + (tower - low) * u * u;
  };
  const x = half - 0.08;
  const step = [1, 2, 5, 10][lod]!;
  for (const k of [-1, 1]) {
    const o = k * x;
    for (const s of [a, z]) sheet.block(path, s, o, 0, 0.24, 0.21, tower + 0.1);
    let prev = path.at(0, o, cable(0));
    for (let s = step; s <= L + 1e-6; s += step) {
      const p = path.at(Math.min(L, s), o, cable(Math.min(L, s)));
      sheet.beam(prev, p, lod === 0 ? 0.076 : 0.1);
      if (lod <= 1 && s > a && s < z) sheet.block(path, s, o, 0, 0.034, 0.034, cable(s));
      prev = p;
    }
  }
}

/** A point `d` metres beyond an end of the path (end 0: before the start), and the outward heading. */
function beyond(path: Path, end: 0 | 1, d: number): { x: number; z: number; dir: [number, number] } {
  const L = path.length;
  const a = path.at(end ? L : 0), b = path.at(end ? Math.max(0, L - 1) : Math.min(L, 1));
  const dx = a[0] - b[0], dz = a[2] - b[2], l = Math.hypot(dx, dz) || 1;
  const dir: [number, number] = [dx / l, dz / l];
  return { x: a[0] + dir[0] * d, z: a[2] + dir[1] * d, dir };
}

/** Everything below the deck of a mapped bridge, from its layout. */
function mappedStructure(kit: Kit, mats: Materials, b: Bridge, path: Path, half: number, layout: Layout, lod: Lod, footbridge: boolean): void {
  const L = path.length, step = STEP[lod]!;
  const thick = b.deck.thicknessM ?? 0.52;
  const deckMat = kit.sheet(mats.part(b.deck, 'materials/wall/plaster', '#ada899'));
  const pierMat = kit.sheet(mats.part(b.form === 'arch' ? b.arch : b.piers, b.form === 'arch' ? 'materials/stone/masonry' : 'materials/wall/plaster', b.form === 'arch' ? '#aa9077' : '#ada899'));
  const masonry = b.form === 'arch' ? kit.sheet(mats.part(b.arch, 'materials/stone/masonry', '#aa9077')) : pierMat;
  const girderMat = kit.sheet(mats.part(b.girders ?? b.piers, 'materials/wall/plaster', '#ada899'));
  const girderDepth = b.form === 'beam' ? (b.girders?.depthM ?? 1) : b.form === 'arch' ? 0.8 : 0;
  // Per span: the slab (thinner where an opening leaves less), girders, or the arch.
  const soffit: number[] = [];
  for (const sp of layout.spans) {
    const t = Math.max(0.25, Math.min(thick, sp.limit));
    deckMat.sweep(path, rect(-half - 0.25, half + 0.25, -t, 0), sp.from, sp.to, step);
    if (sp.arch) {
      const slices = Math.max(2, Math.ceil(((sp.to - sp.from) * [3, 1, 0.4, 0.1][lod]!)));
      for (let i = 0; i < slices; i++) {
        const s0 = sp.from + ((sp.to - sp.from) * i) / slices, s1 = sp.from + ((sp.to - sp.from) * (i + 1)) / slices;
        const sm = (s0 + s1) / 2;
        const d = Math.min(intrados(sp, sm), layout.depth(sm) + 0.5);
        if (d > t + 0.02) masonry.sweep(path, rect(-half, half, -d, -t), s0, s1 + 0.002, s1 - s0);
      }
      soffit.push(sp.springing ?? t);
      continue;
    }
    const g = Math.min(girderDepth, sp.limit - t);
    if (g >= 0.15 && lod <= 2) {
      for (const k of [-1, 1]) girderMat.sweep(path, rect(k * half * 0.76 - 0.29, k * half * 0.76 + 0.29, -t - g, -t), sp.from, sp.to, step);
    }
    soffit.push(t + Math.max(0, g >= 0.15 ? g : 0));
  }
  // Piers on the inner supports, from below the local ground to the structure above.
  if (b.form !== 'suspension') {
    const inner = layout.supports.slice(1, -1);
    inner.forEach((s, j) => {
      const top = Math.min(soffit[j] ?? thick, soffit[j + 1] ?? thick);
      const bottom = layout.depth(s) + 1;
      if (bottom <= top) return;
      // Clear of the openings beside it (2 x the pipeline's pier half width at least).
      const room = Math.min(...layout.openings.map((o) => (s < o.from ? o.from - s : s > o.to ? s - o.to : 0)), Infinity);
      const spanNear = Math.min(s - (layout.supports[j] ?? 0), (layout.supports[j + 2] ?? L) - s);
      const along = Math.max(0.6, Math.min(b.form === 'arch' ? Math.max(1.2, spanNear / 8) : (b.piers?.widthM ?? 1.2), 2 * room));
      const legs = layout.legs[j];
      if (legs) {
        // Off the ways below: a pier on the free part of the cross-section, or a portal frame
        // with a leg either side of them and a crossbeam under the structure.
        for (const [a, c] of legs) pierMat.block(path, s, (a + c) / 2, -bottom, along, c - a, bottom - top);
        if (legs.length > 1) {
          const a = legs[0]![0], c = legs[legs.length - 1]![1];
          pierMat.block(path, s, (a + c) / 2, -top - 0.9, along, c - a, 0.9);
        }
      } else if (b.form === 'arch' || lod >= 2) pierMat.block(path, s, 0, -bottom, along, 2 * half, bottom - top);
      else for (const o of [-half * 0.65, half * 0.65]) pierMat.block(path, s, o, -bottom, along, along, bottom - top);
    });
  }
  // Abutments: bank seats behind the deck ends, into the embankment (never into the span).
  const abut = kit.sheet(mats.part(b.abutments, 'materials/stone/masonry', '#ada899'));
  for (const end of [0, 1] as const) {
    if (!layout.abutments[end]) continue;
    const s = end ? L : 0;
    // Moved out past a way below the deck end (`seats`): the deck runs on to it.
    const seat = layout.seats[end];
    const out = seat ? seat[0] : 0;
    const d = seat ? seat[1] : layout.depth(s);
    const c = beyond(path, end, out + 0.9);
    const y = path.at(s)[1];
    const yaw = Math.atan2(-c.dir[1], c.dir[0]);
    abut.box(c.x, y - d - 1, c.z, 1.8, Math.max(0.2, d + 1 - thick), 2 * half + 0.5, yaw);
    if (out > 0) {
      const m = beyond(path, end, out / 2);
      deckMat.box(m.x, y - thick, m.z, out + 0.05, thick, 2 * half + 0.5, yaw);
    }
    // A footbridge without its path: a ramp down to the ground beyond a raised end.
    if (footbridge && d > 0.5) {
      const run = Math.min(25, d / 0.12);
      const r0 = beyond(path, end, 0), r1 = beyond(path, end, run);
      const ramp = new Path([[r0.x, r0.z], [r1.x, r1.z]], (u) => y - (d * u) / run);
      deckMat.sweep(ramp, rect(-half, half, -0.3, 0), 0, ramp.length, Math.max(1, step));
      kit.sheet(mats.surface(b.deck.surface, 'materials/road/asphalt', '#595e64')).band(ramp, -half, half, 0.005, 0, ramp.length, Math.max(1, step));
      railing(kit, mats, b, ramp, half, lod);
    }
  }
}

export const bridge: Generator = {
  kind: 'bridge',
  anchor: 'line',
  build(entry, ctx) {
    const b = entry as unknown as Bridge & Entry;
    // Showroom: GPT's straight 40 m span along z over a river (study.js 42–47).
    const anchored = ctx.anchor?.type === 'line' || ctx.anchor?.type === 'path';
    const mapped = anchored;
    let path = anchored ? lineOf(ctx, entry).path : Path.straight(0, 0, -Math.PI / 2, num((b.preview as { spanM?: number } | undefined)?.spanM, 40));
    const mats = new Materials(ctx);
    const kit = new Kit();
    const lod = ctx.lod;
    // Mapped: the width of the ways it carries (inputs.deckWidthM), else the entry's. With extents
    // on both sides of the axis, the structure is built on the deck's centre line.
    let half = num(ctx.inputs.deckWidthM, b.deck.widthM) / 2;
    const left = num(ctx.inputs.deckLeftM, NaN), right = num(ctx.inputs.deckRightM, NaN);
    if (anchored && Number.isFinite(left) && Number.isFinite(right)) {
      half = (left + right) / 2;
      const centre = (left - right) / 2;
      if (Math.abs(centre) > 0.05) path = path.slice(0, path.length, centre, 1);
    }
    const H = num(ctx.inputs.heightM, num(b.heightM, 8));
    const thick = b.deck.thicknessM ?? 0.52;
    const L = path.length;
    const step = STEP[lod]!;

    // Deck: slab and the running surface on top.
    const layout = mapped ? bridgeLayout(ctx.inputs, L, b.form) : null;
    const deck = kit.sheet(mats.part(b.deck, 'materials/wall/plaster', '#ada899'));
    if (!layout) deck.sweep(path, rect(-half - 0.25, half + 0.25, -thick, 0), 0, L, step);
    kit.sheet(mats.surface(b.deck.surface, 'materials/road/asphalt', '#595e64')).band(path, -half, half, 0.005, 0, L, step);
    railing(kit, mats, b, path, half, lod);
    if (layout) {
      // A mapped bridge: the pipeline's layout below the deck; truss, roof or cables above it.
      mappedStructure(kit, mats, b, path, half, layout, lod, ctx.inputs.footbridge === true);
      if (b.form === 'truss' || b.form === 'covered') {
        const steel = b.form === 'covered' ? kit.sheet(mats.part(b.truss, 'materials/timber/planks', '#805537')) : kit.sheet(mats.plain(b.truss?.colour ?? '#38706b', 0.5, 0.5));
        truss(steel, b, path, half, lod);
        if (b.form === 'covered') covered(kit, mats, b, path, half, lod);
      } else if (b.form === 'suspension') {
        suspension(kit.sheet(mats.plain(b.cables?.colour ?? PAINT.dark, 0.5, 0.5)), b, path, half, lod);
      }
      const g = new THREE.Group();
      g.add(kit.build(entry.id));
      return { object: g, size: sizeOf(g) };
    }

    // Abutments at both ends (GPT: 8 m deep blocks).
    const abut = kit.sheet(mats.part(b.abutments, 'materials/stone/masonry', '#ada899'));
    for (const s of [0, L]) abut.block(path, s, 0, -H, 1, 2 * half + 0.5, H - thick);

    const structure = kit.sheet(mats.part(b.form === 'arch' ? b.arch : b.form === 'beam' ? b.girders ?? b.piers : b.truss ?? b.cables, b.form === 'arch' ? 'materials/stone/masonry' : null, b.form === 'arch' ? '#aa9077' : '#38706b'));
    if (b.form === 'beam') {
      const g = b.girders?.depthM ?? 1;
      if (lod <= 2) for (const k of [-1, 1]) structure.sweep(path, rect(k * half * 0.76 - 0.29, k * half * 0.76 + 0.29, -thick - g, -thick), 0, L, step);
      piers(kit.sheet(mats.part(b.piers, 'materials/wall/plaster', '#ada899')), b, path, half, H, lod);
    } else if (b.form === 'arch') {
      arches(structure, b, path, half, H, lod);
    } else if (b.form === 'truss' || b.form === 'covered') {
      const steel = b.form === 'covered' ? kit.sheet(mats.part(b.truss, 'materials/timber/planks', '#805537')) : kit.sheet(mats.plain(b.truss?.colour ?? '#38706b', 0.5, 0.5));
      truss(steel, b, path, half, lod);
      if (b.form === 'covered') covered(kit, mats, b, path, half, lod);
      piers(kit.sheet(mats.part(b.piers, 'materials/wall/plaster', '#ada899')), b, path, half, H, lod);
    } else if (b.form === 'suspension') {
      suspension(kit.sheet(mats.plain(b.cables?.colour ?? PAINT.dark, 0.5, 0.5)), b, path, half, lod);
    }

    const group = new THREE.Group();
    group.add(kit.build(entry.id));
    if (mapped || lod > 2 || !ctx.showroom) return { object: group, size: sizeOf(group) };

    // Showroom (GPT study.js): river and banks 8 m down, stone bank faces, approach roads,
    // river stones and trees; framed like GPT's raised view of the span.
    const st = new Study(ctx, 'bridge-study');
    const frame = 20;
    st.keepOrbitClear(frame);
    plot05b(st, { river: true, depthM: H - 0.08 });
    bankFaces(st, H, L / 2);
    for (const k of [-1, 1]) showroomRoad(st, half, k * (L / 2), k * 90);
    group.add(st.build('showroom'));
    // The river lies H below the banks; the sky's far terrain covers everything below −0.4 m, so
    // the study stands on its river bed. Hints: GPT's rider view along the river at the span.
    group.position.y = H;
    group.userData = { focus: [0, -3, 0], rider: { eye: [-40, 3.5, 0], target: [0, -3.5, 0] } };
    return { object: group, size: { width: frame, depth: frame, height: 4 }, ownGround: true };
  },
};
