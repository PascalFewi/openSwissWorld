/**
 * Kind `rider`: the player's rider on a bike (referenced by ID), pedalling.
 * Kind `figure`: pedestrians, hikers and other cyclists as simpler bodies.
 *
 * The rider sits on the saddle, which is set from the leg length; the torso leans until the
 * arms reach the grips (so any bike and body height fit); feet follow the pedals through
 * two-bone leg kinematics. `update(seconds)` turns the cranks at `ride.cadenceRpm`, rolls the
 * wheels at `ride.speedKmh` and moves the legs: a function of seed and time only, so a replay
 * looks the same.
 *
 * Levels of detail: the rider uses the level as body and bike detail (0 about 5000 triangles,
 * well under the 15k budget); levels 0 and 1 are animated, 2 and 3 are one static batch.
 * Figures use one level coarser (a figure at level 0 has rider detail 1) and walk in place at
 * level 0; the game moves them along their path.
 */
import * as THREE from 'three';
import type { BuildContext, Built, Generator, Lod } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { rng, seedFor } from '../../core/random.ts';
import { rigOf, type BikeRig } from './bike.ts';
import { Body, bodySize, proportions, readKit, solveTwoBone, type Pose, type Proportions } from './body.ts';
import { num, obj, phaseOf, str, v3, weighted, type Params } from './kit.ts';

const DEG = Math.PI / 180;

/** The upper body on a bike: fixed while pedalling (calm to watch, no rocking). */
export function upperBodyOnBike(rig: BikeRig, p: Proportions, reach: number): Pose {
  const hipC = rig.saddleTop.clone().add(v3(0, p.H * 0.04, 0.03));
  const wristOf = (side: number) => rig.grips[side < 0 ? 0 : 1].clone().add(v3(0, 0.025, 0.04));
  // Lean the torso until the shoulder-to-wrist distance matches the slightly bent arm.
  const target = (p.upperArm + p.forearm) * reach;
  let best = 45 * DEG, err = Infinity;
  for (let deg = 12; deg <= 85; deg += 0.5) {
    const a = deg * DEG;
    const shoulder = hipC.clone().add(v3(p.shoulderHalf, p.torso * Math.sin(a) - 0.03, -p.torso * Math.cos(a)));
    const e = Math.abs(shoulder.distanceTo(wristOf(1)) - target);
    if (e < err) [err, best] = [e, a];
  }
  const neck = hipC.clone().add(v3(0, p.torso * Math.sin(best), -p.torso * Math.cos(best)));
  const look = Math.min(85 * DEG, best + 35 * DEG);
  const head = neck.clone().add(v3(0, Math.sin(look), -Math.cos(look)).multiplyScalar(p.neck + p.headR));
  const pose: Pose = { pelvis: hipC, neck, head };
  for (const [s, side] of [['L', -1], ['R', 1]] as const) {
    const shoulder = neck.clone().add(v3(side * p.shoulderHalf, -0.03, 0));
    const wrist = wristOf(side);
    pose[`shoulder${s}`] = shoulder;
    pose[`wrist${s}`] = wrist;
    pose[`elbow${s}`] = solveTwoBone(shoulder, wrist, p.upperArm, p.forearm, v3(side * 0.35, -0.7, 0.5));
    pose[`hip${s}`] = hipC.clone().add(v3(side * p.hipHalf, 0, 0));
  }
  return pose;
}

/** Legs for a crank angle: ankle and toe ride on the pedal, the heel drops at the bottom. */
export function legsOnBike(rig: BikeRig, p: Proportions, theta: number, pose: Pose): void {
  for (const [s, side] of [['L', -1], ['R', 1]] as const) {
    const angle = side > 0 ? theta : theta + Math.PI;
    const pedal = rig.pedal(side, theta);
    const ankling = (-6 + 10 * Math.cos(angle - 0.6)) * DEG;
    const rot = new THREE.Matrix4().makeRotationX(ankling);
    const ankle = pedal.clone().add(v3(0, p.ankle * 1.6, p.foot * 0.5).applyMatrix4(rot));
    const toe = pedal.clone().add(v3(0, -0.005, -p.foot * 0.38).applyMatrix4(rot));
    const hip = pose[`hip${s}`]!;
    pose[`ankle${s}`] = ankle;
    pose[`toe${s}`] = toe;
    pose[`knee${s}`] = solveTwoBone(hip, ankle, p.thigh, p.shin, v3(side * 0.05, 0.3, -1));
  }
}

interface CyclistOptions {
  bikeId: string;
  detail: Lod;
  animate: boolean;
}

/** A body on a bike, pedalling. Shared by `rider` and cycling `figure`s. */
function buildCyclist(entry: Params, ctx: BuildContext, opts: CyclistOptions): Built {
  const bike = ctx.build(opts.bikeId, { seed: seedFor(ctx.seed, 'bike'), lod: opts.detail });
  const rig = rigOf(bike.object);
  if (!rig) throw new Error(`${opts.bikeId} is not a bike (no rig)`);
  const kit = readKit(ctx, entry);
  const size = bodySize(entry, rng(seedFor(ctx.seed, 'height')).next());
  const p = proportions(size.height, size.build);
  const ride = obj(entry.ride);
  rig.setSaddleHeight(num(ride.saddleFactor, 0.845) * 0.47 * p.H);
  const body = new Body(ctx, kit, p, opts.detail);
  const upper = upperBodyOnBike(rig, p, num(ride.reach, 0.9));
  const cadence = num(ride.cadenceRpm, 85), speed = num(ride.speedKmh, 26) / 3.6;
  const phase = phaseOf(ctx.seed, 'crank');
  const root = new THREE.Group();
  root.add(bike.object);
  const poseAt = (seconds: number) => {
    const theta = phase + (seconds * cadence * Math.PI * 2) / 60;
    const pose: Pose = { ...upper };
    legsOnBike(rig, p, theta, pose);
    rig.setCrank(theta);
    rig.setRolled(seconds * speed);
    body.apply(pose);
  };
  poseAt(0);
  const height = (upper.head?.y ?? 1.6) + p.headR * 1.3;
  const extent = { width: 0.6, depth: bike.size?.depth ?? 1.8, height };
  if (!opts.animate) {
    const batch = new MeshBatch();
    body.bake(batch);
    root.add(batch.build('body'));
    return { object: root, size: extent };
  }
  root.add(body.group);
  return { object: root, size: extent, update: poseAt, dispose: () => body.dispose() };
}

export const rider: Generator = {
  kind: 'rider',
  build(entry, ctx): Built {
    return buildCyclist(entry, ctx, { bikeId: str(entry.bike, 'assets/rider/bike/road-bike'), detail: ctx.lod, animate: ctx.lod <= 1 });
  },
};

/** Standing or walking on the spot. */
function walkPose(p: Proportions, seconds: number, walking: boolean, period: number, phase: number, poles: boolean): Pose {
  const phi = walking ? (seconds * Math.PI * 2) / period + phase : 0;
  const sway = walking ? 0 : 0.01 * Math.sin(seconds * 0.7 + phase);
  const hipY = p.hipHeight - 0.012 + (walking ? 0.012 * Math.cos(2 * phi) : 0);
  const pelvis = v3(sway, hipY, 0);
  const neck = pelvis.clone().add(v3(0, p.torso, walking ? -0.03 : 0.01));
  const pose: Pose = { pelvis, neck, head: neck.clone().add(v3(0, p.neck + p.headR, -0.01)) };
  for (const [s, side, offset] of [['L', -1, 0], ['R', 1, Math.PI]] as const) {
    const swing = walking ? Math.sin(phi + offset) : 0;
    const a = 0.38 * swing;
    const k = walking ? 0.08 + 0.6 * Math.max(0, Math.sin(phi + offset + Math.PI / 2)) : 0.04;
    const hip = pelvis.clone().add(v3(side * p.hipHalf, 0, 0));
    const knee = hip.clone().add(v3(0, -Math.cos(a), -Math.sin(a)).multiplyScalar(p.thigh));
    const shinA = a - k;
    const ankle = knee.clone().add(v3(0, -Math.cos(shinA), -Math.sin(shinA)).multiplyScalar(p.shin));
    const toe = ankle.clone().add(v3(0, -p.ankle * 0.45, -p.foot * 0.72));
    const shoulder = neck.clone().add(v3(side * p.shoulderHalf, -0.03, 0));
    const b = poles ? -0.35 - 0.2 * swing : -0.3 * swing;
    const elbow = shoulder.clone().add(v3(side * 0.04, -Math.cos(b), -Math.sin(b)).multiplyScalar(p.upperArm));
    const fb = b - (poles ? 0.9 : 0.25);
    const wrist = elbow.clone().add(v3(0, -Math.cos(fb), -Math.sin(fb)).multiplyScalar(p.forearm));
    Object.assign(pose, { [`hip${s}`]: hip, [`knee${s}`]: knee, [`ankle${s}`]: ankle, [`toe${s}`]: toe, [`shoulder${s}`]: shoulder, [`elbow${s}`]: elbow, [`wrist${s}`]: wrist });
    if (poles) pose[`pole${s}`] = v3(wrist.x * 1.15, 0.02, wrist.z - 0.2 - 0.25 * swing);
  }
  return pose;
}

export const figure: Generator = {
  kind: 'figure',
  build(entry, ctx): Built {
    const detail = Math.min(3, ctx.lod + 1) as Lod;
    const activity = weighted(obj(entry.activities), seedFor(ctx.seed, 'activity'), 'stand');
    if (activity === 'cycle') return buildCyclist(entry, ctx, { bikeId: str(entry.bike, 'assets/rider/bike/city-bike'), detail, animate: ctx.lod === 0 });
    const kit = readKit(ctx, entry);
    const size = bodySize(entry, rng(seedFor(ctx.seed, 'height')).next());
    const p = proportions(size.height, size.build);
    const body = new Body(ctx, kit, p, detail);
    const walking = activity === 'walk';
    const period = num(obj(entry.walk).periodS, 1.1), phase = phaseOf(ctx.seed, 'gait');
    const update = (seconds: number) => body.apply(walkPose(p, seconds, walking, period, phase, kit.poles));
    update(0);
    const extent = { width: 0.6, depth: 0.5, height: p.H + 0.05 };
    const root = new THREE.Group();
    if (ctx.lod > 0) {
      const batch = new MeshBatch();
      body.bake(batch);
      root.add(batch.build('figure'));
      return { object: root, size: extent };
    }
    root.add(body.group);
    return { object: root, size: extent, update, dispose: () => body.dispose() };
  },
};
