/**
 * Kind `rail-vehicle`: trains, trams, rack and funicular cars, built car by car from a
 * formation, with bogies and current collectors from parts, and the livery as colour roles.
 *
 * Origin: the top of rail under the middle of the train. Without an anchor the train stands
 * still with its head towards −Z (showroom). With a `path` (or `line`) anchor the cars follow
 * the path and `update(seconds)` runs the train along it at `motion.speedKmh`: around a loop,
 * or back and forth on an open line. Each car is its own group so it can turn in curves.
 *
 * Operator names are metadata (`operator:`), never artwork: liveries are colour schemes only.
 * Ported from GPT chapter 09B (`fleet/source/src/model.ts`) and 09A (`infrastructure`).
 */
import * as THREE from 'three';
import type { Built, Generator, Lod } from '../../../core/generator.ts';
import { along, lineLength } from '../../../core/geometry.ts';
import { COLOURS, faceForward, headingYaw, num, Painter, placement, sizeOf } from '../common.ts';
import { linePoints } from '../line.ts';
import { drawCar, drawFunicular, drawWagon } from './carbody.ts';
import { isPassenger, layout, liveryOf, type CarLayout, type VehicleSpec, resolveVehicle } from './spec.ts';

/** Bogie centres along one car, relative to its middle. */
function bogiePositions(spec: VehicleSpec, c: CarLayout): number[] {
  const len = c.car.lengthM;
  const offset = Math.max(0, len / 2 - spec.bogie.inset);
  let mode = c.car.bogies ?? 'both';
  if (!c.car.bogies && spec.bogie.articulated && !c.last) mode = 'front';
  if (offset === 0 || mode === 'centre') return [0];
  if (mode === 'none') return [];
  if (mode === 'front') return [offset];
  return [offset, -offset];
}

function drawRunningGear(p: Painter, spec: VehicleSpec, c: CarLayout, next: CarLayout | undefined, lod: Lod): void {
  const car = c.car;
  const W = spec.width / 2;
  const h = car.heightM ?? spec.height;
  if (spec.bogie.part && lod <= 2) {
    p.part(spec.bogie.part, bogiePositions(spec, c).map((x) => placement(x, 0, 0)), { gaugeMm: spec.gauge * 1000 });
  }
  if (lod >= 3) return;
  if (next) {
    // Coupler and, between passenger cars, a gangway bellows.
    const x = -car.lengthM / 2 - spec.gap / 2;
    p.box(COLOURS.ink, x, 0.74, 0, spec.gap + 0.46, 0.19, 0.33);
    const through = car.type !== 'loco' && next.car.type !== 'loco' && !car.type.startsWith('wagon') && !next.car.type.startsWith('wagon');
    if (through && lod <= 2) {
      const gh = Math.min(h, next.car.heightM ?? spec.height);
      p.box(COLOURS.dark, x, gh * 0.526, 0, spec.gap + 0.047, gh * 0.79, W * 1.72);
      if (lod === 0) for (let t = 0; t < 6; t++) p.box('#52575a', x - spec.gap / 2 + (spec.gap * (t + 0.5)) / 6, gh * 0.526, 0, spec.gap / 12, gh * 0.807, W * 1.754);
    }
  }
  if (car.collector && spec.collector.part && lod <= 2) {
    const u = (c.rear - c.front) / 2, l = car.lengthM - c.front - c.rear;
    const base = h + 0.165;
    p.part(spec.collector.part, [placement(u - (l > 7 ? l * 0.33 : 0), base, 0)], { reachM: Math.max(0.4, spec.collector.wireHeight - base) });
  }
}

function buildCar(ctx: Parameters<Generator['build']>[1], spec: VehicleSpec, c: CarLayout, next: CarLayout | undefined): THREE.Group {
  const p = new Painter(ctx);
  const lod = ctx.lod;
  if (c.car.type.startsWith('wagon')) drawWagon(p, spec, c, lod);
  else if (c.car.type === 'funicular') drawFunicular(p, spec, c, lod);
  else drawCar(p, spec, c, lod);
  drawRunningGear(p, spec, c, next, lod);
  const group = p.build(`${spec.id}#car${c.index + 1}`);
  group.userData.car = { index: c.index, type: c.car.type, lengthM: c.car.lengthM, passenger: isPassenger(c.car.type), colour: liveryOf(spec, c.car).body };
  return group;
}

/** The track the showroom shows a vehicle on: `preview.track`, or one that fits gauge and traction. */
function showroomTrack(preview: Record<string, unknown>, spec: VehicleSpec, cars: CarLayout[]): string | undefined {
  if (preview.track === false) return undefined;
  if (typeof preview.track === 'string') return preview.track;
  const electric = Boolean(spec.collector.part) && cars.some((c) => c.car.collector);
  if (spec.tram) return 'profiles/rail/street-tram';
  if (cars.some((c) => c.car.type === 'funicular')) return 'profiles/rail/funicular';
  if (spec.rack) {
    if (spec.gauge > 1.3) return 'profiles/rail/rack-railway-standard-gauge';
    if (spec.gauge < 0.9) return 'profiles/rail/rack-railway-800';
    return electric ? 'profiles/rail/rack-railway-electrified' : 'profiles/rail/rack-railway';
  }
  if (spec.gauge < 1.2) return electric ? 'profiles/rail/narrow-gauge-electrified' : 'profiles/rail/narrow-gauge';
  return electric ? 'profiles/rail/standard-gauge-electrified' : 'profiles/rail/standard-gauge';
}

/** Places the cars along a path for a head position s, measured along the path. */
function follow(points: [number, number][], cars: Array<{ group: THREE.Group; offset: number; half: number }>, head: number, total: number, loop: boolean): void {
  const wrap = (s: number) => (loop ? ((s % total) + total) % total : Math.min(total, Math.max(0, s)));
  for (const { group, offset, half } of cars) {
    const f = along(points, wrap(head - offset + half));
    const r = along(points, wrap(head - offset - half));
    const dx = f.p[0] - r.p[0], dz = f.p[1] - r.p[1];
    group.position.set((f.p[0] + r.p[0]) / 2, 0, (f.p[1] + r.p[1]) / 2);
    group.rotation.set(0, Math.hypot(dx, dz) > 1e-6 ? headingYaw(dx, dz) : group.rotation.y, 0);
  }
}

export const railVehicle: Generator = {
  kind: 'rail-vehicle',
  build(entry, ctx): Built {
    const spec = resolveVehicle(entry, ctx.seed);
    const { cars, length } = layout(spec);
    const groups = cars.map((c, i) => buildCar(ctx, spec, c, cars[i + 1]));
    const onPath = ctx.anchor && (ctx.anchor.type === 'path' || ctx.anchor.type === 'line');

    if (!onPath) {
      // Standing still: merge all cars into one batch, a few draw calls for the whole train.
      const merged = new Painter(ctx);
      cars.forEach((c, i) => merged.absorb({ object: groups[i]! }, [placement(c.x, 0, 0)]));
      const train = new THREE.Group();
      train.add(merged.build(entry.id));
      const preview = (entry.preview as Record<string, unknown> | undefined) ?? {};
      const stage = new THREE.Group();
      stage.add(train);
      // Viewer showroom only (never in the game): the train stands on its track, under the
      // overhead line when it is electric, as in GPT's fleet viewer.
      const track = ctx.showroom ? showroomTrack(preview, spec, cars) : undefined;
      if (track && ctx.catalogue.has(track)) {
        const half = length / 2 + 9;
        const bed = ctx.build(track, { lod: ctx.lod, seed: ctx.seed, anchor: { type: 'line', points: [[-half, 0], [half, 0]] }, inputs: { previewStreet: true } }).object;
        train.position.y = num(bed.userData.railTopM, 0);
        stage.add(bed);
      }
      // Showroom only: a funicular car is shown on its gradient (preview.gradePct).
      const grade = num(preview.gradePct, 0);
      if (grade) {
        stage.rotation.z = Math.atan(grade / 100);
        stage.updateMatrixWorld(true);
        stage.position.y = -new THREE.Box3().setFromObject(stage).min.y;
      }
      const object = faceForward(stage);
      object.userData.lengthM = length;
      return { object, size: sizeOf(object) };
    }

    const { points, loop } = linePoints(ctx.anchor);
    const total = lineLength(points);
    const object = new THREE.Group();
    const placed = cars.map((c, i) => {
      object.add(groups[i]!);
      const bogies = bogiePositions(spec, c);
      const half = bogies.length === 2 ? Math.abs(bogies[0]!) : Math.max(1, c.car.lengthM / 2 - 1);
      return { group: groups[i]!, offset: length / 2 - c.x, half };
    });
    const start = num(ctx.inputs.startM, loop ? 0 : length);
    const speed = num(ctx.inputs.speedMs, spec.speed);
    const span = Math.max(1e-3, total - length);
    const headAt = (seconds: number) => {
      const s = start + speed * seconds;
      if (loop) return s;
      // Back and forth on an open line, the whole train staying on it.
      const u = (((s - length) % (2 * span)) + 2 * span) % (2 * span);
      return length + (u < span ? u : 2 * span - u);
    };
    follow(points, placed, headAt(0), total, loop);
    object.userData.lengthM = length;
    return {
      object,
      size: sizeOf(object),
      update(seconds) {
        follow(points, placed, headAt(seconds), total, loop);
      },
    };
  },
};
