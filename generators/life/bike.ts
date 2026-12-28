/**
 * Kind `bike`: road, gravel, mountain, city and e-bikes from frame geometry, the way frame
 * builders describe them: stack, reach, head and seat angles, chain stays, bottom-bracket drop,
 * fork rake. Wheels, bars (drop, flat, riser, swept), saddle, drivetrain and the extras of city
 * bikes (fenders, rack, chain guard, kickstand, battery and motor) follow from parameters.
 *
 * The bike exposes a rig (`rigOf(object)`): saddle, cranks, pedals and wheels, so the rider can
 * set the saddle height and drive the pedals. Its own `update(seconds)` turns cranks and wheels
 * at `showroom.cadenceRpm` and `showroom.speedKmh`.
 *
 * Detail by level: 0 about 3000 triangles (spoked wheels), 1 about 900, 2 about 250,
 * 3 two wheel discs and one frame bar. Facing −Z, bottom bracket at z = 0, tyres on y = 0.
 */
import * as THREE from 'three';
import type { BuildContext, Built, Generator, Lod } from '../../core/generator.ts';
import { MeshBatch } from '../../core/geometry.ts';
import { addLoft, beam, box, colourOf, num, obj, paint, phaseOf, rod, rodPath, str, v3, type Params } from './kit.ts';

const DEG = Math.PI / 180;

export interface BikeRig {
  /** Top of the saddle, where the rider sits (moves with `setSaddleHeight`). */
  saddleTop: THREE.Vector3;
  /** Unit vector up the seat tube. */
  seatDir: THREE.Vector3;
  bb: THREE.Vector3;
  crankM: number;
  /** Distance of each pedal centre from the bike's centre plane. */
  pedalX: number;
  wheelR: number;
  /** Where the hands go: left (−x) and right (+x). */
  grips: [THREE.Vector3, THREE.Vector3];
  /** Sets the saddle height from the bottom bracket, along the seat tube. */
  setSaddleHeight(m: number): void;
  /** Turns the cranks to angle theta (0: right crank forward) and moves the pedals. */
  setCrank(theta: number): void;
  /** Turns the wheels by the distance rolled, in metres. */
  setRolled(metres: number): void;
  /** Pedal centre for a side (−1 left, +1 right) at crank angle theta. */
  pedal(side: number, theta: number): THREE.Vector3;
}

const rigs = new WeakMap<THREE.Object3D, BikeRig>();

/** The rig of a built bike, or undefined for other objects. */
export function rigOf(object: THREE.Object3D): BikeRig | undefined {
  return rigs.get(object);
}

interface Geometry {
  R: number; // wheel radius (outside of the tyre)
  tyre: number;
  B: THREE.Vector3;
  rear: THREE.Vector3;
  front: THREE.Vector3;
  htTop: THREE.Vector3;
  htBot: THREE.Vector3;
  seatDir: THREE.Vector3;
  stTop: THREE.Vector3;
  axisUp: THREE.Vector3;
}

function frameGeometry(entry: Params): Geometry {
  const wheel = obj(entry.wheel), f = obj(entry.frame);
  const R = num(wheel.diameterM, 0.68) / 2, tyre = num(wheel.tyreM, 0.028);
  const drop = num(f.bbDropM, 0.07), cs = num(f.chainstayM, 0.41);
  const B = v3(0, R - drop, 0);
  const rear = v3(0, R, Math.sqrt(Math.max(0.01, cs * cs - drop * drop)));
  const h = num(f.headAngleDeg, 73) * DEG, s = num(f.seatAngleDeg, 73.5) * DEG;
  const htTop = v3(0, B.y + num(f.stackM, 0.56), -num(f.reachM, 0.39));
  const axisDown = v3(0, -Math.sin(h), -Math.cos(h));
  const htBot = htTop.clone().addScaledVector(axisDown, num(f.headTubeM, 0.15));
  // Fork length chosen so the front axle sits at wheel height.
  const rake = num(f.rakeM, 0.045);
  const perp = v3(0, Math.cos(h), -Math.sin(h));
  const forkLen = (htBot.y + rake * Math.cos(h) - R) / Math.sin(h);
  const front = htBot.clone().addScaledVector(axisDown, forkLen).addScaledVector(perp, rake);
  front.y = R;
  const seatDir = v3(0, Math.sin(s), Math.cos(s));
  const stTop = B.clone().addScaledVector(seatDir, num(f.seatTubeM, 0.52));
  return { R, tyre, B, rear, front, htTop, htBot, seatDir, stTop, axisUp: axisDown.clone().negate() };
}

function buildWheel(ctx: BuildContext, entry: Params, g: Geometry, detail: Lod, mats: { tyre: THREE.Material; rim: THREE.Material; spoke: THREE.Material }): THREE.Group {
  const wheel = obj(entry.wheel);
  const batch = new MeshBatch();
  const R = g.R, t = g.tyre;
  const rimDepth = num(wheel.rimDepthM, 0.03);
  const turn = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  if (detail === 3) {
    batch.add(new THREE.CircleGeometry(R, 8), paint(ctx, '#2a2b2c', 0.9, 0, THREE.DoubleSide), turn);
  } else {
    const [radial, tubular] = [[6, 40], [4, 20], [3, 10]][detail]!;
    batch.add(new THREE.TorusGeometry(R - t / 2, t / 2, radial, tubular), mats.tyre, turn);
    if (detail <= 1) batch.add(new THREE.TorusGeometry(R - t - rimDepth / 2, Math.max(0.006, rimDepth / 2), detail === 0 ? 4 : 3, tubular), mats.rim, turn);
    const spokes = detail === 0 ? Math.round(num(wheel.spokes, 24)) : detail === 1 ? 6 : 0;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      const side = i % 2 === 0 ? 1 : -1;
      const rimPoint = v3(0, Math.cos(a) * (R - t - rimDepth), Math.sin(a) * (R - t - rimDepth));
      rod(batch, mats.spoke, v3(side * 0.03, Math.cos(a + 0.3) * 0.02, Math.sin(a + 0.3) * 0.02), rimPoint, 0.0018, 0.0018, 3, false);
    }
    if (detail <= 1) rod(batch, mats.spoke, v3(-0.05, 0, 0), v3(0.05, 0, 0), 0.022, 0.022, detail === 0 ? 8 : 5, true);
  }
  return batch.build('wheel');
}

export interface BuiltBike {
  object: THREE.Group;
  rig: BikeRig;
  size: { width: number; depth: number; height: number };
}

/** Builds a bike and its rig. Used by the `bike` generator and by riders. */
export function buildBike(entry: Params, ctx: BuildContext, detail: Lod): BuiltBike {
  const g = frameGeometry(entry);
  const colours = obj(entry.colours);
  const frameM = paint(ctx, colourOf(ctx, colours.frame, 'frame', '#46606b'), 0.4, 0.3);
  const accentM = paint(ctx, colourOf(ctx, colours.accent ?? colours.frame, 'accent', '#d8d6cf'), 0.4, 0.2);
  const partsM = paint(ctx, colourOf(ctx, colours.parts, 'parts', '#2a2c2e'), 0.5, 0.4);
  const steelM = paint(ctx, '#9da2a5', 0.35, 0.8);
  const mats = { tyre: paint(ctx, colourOf(ctx, colours.tyre, 'tyre', '#242526'), 0.9), rim: paint(ctx, colourOf(ctx, colours.rim, 'rim', '#2b2d2f'), 0.4, 0.5), spoke: steelM };
  const f = obj(entry.frame), extras = obj(entry.extras);
  const tubeR = num(f.tubeM, 0.034) / 2;
  const sides = [10, 6, 3, 3][detail]!;
  const caps = detail <= 1;
  const frame = new MeshBatch();
  const root = new THREE.Group();

  // Frame tubes.
  if (detail === 3) {
    beam(frame, frameM, g.rear.clone().setY(g.B.y + 0.15), g.htTop, 0.06, 0.04);
  } else {
    const stepThrough = str(f.topTube, 'level') === 'step-through';
    rod(frame, frameM, g.B, g.htBot.clone().addScaledVector(g.axisUp, 0.03), tubeR * 1.25, tubeR * 1.1, sides, caps); // down tube
    rod(frame, frameM, g.B, g.stTop, tubeR, tubeR, sides, caps); // seat tube
    rod(frame, frameM, g.htBot, g.htTop, tubeR * 1.15, tubeR * 1.15, sides, caps); // head tube
    if (stepThrough) {
      const low = g.B.clone().addScaledVector(g.seatDir, 0.3);
      const bend = g.htBot.clone().lerp(low, 0.45).add(v3(0, -0.06, 0));
      rodPath(frame, frameM, [g.htBot.clone().addScaledVector(g.axisUp, 0.06), bend, low], tubeR, tubeR, sides, caps);
    } else {
      rod(frame, frameM, g.stTop.clone().addScaledVector(g.seatDir, -0.02), g.htTop.clone().addScaledVector(g.axisUp, -0.025), tubeR * 0.9, tubeR, sides, caps); // top tube
    }
    for (const sx of [-1, 1]) {
      rod(frame, frameM, g.B.clone().add(v3(sx * 0.03, 0, 0.02)), g.rear.clone().add(v3(sx * 0.065, 0, 0)), tubeR * 0.6, tubeR * 0.5, Math.max(3, sides - 2), caps); // chain stay
      rod(frame, frameM, g.stTop.clone().add(v3(sx * 0.02, -0.03, 0)), g.rear.clone().add(v3(sx * 0.065, 0, 0)), tubeR * 0.5, tubeR * 0.45, Math.max(3, sides - 2), caps); // seat stay
      // Fork blades: suspension forks have fat stanchions and lowers.
      const crown = g.htBot.clone().add(v3(sx * 0.05, 0, 0));
      const axle = g.front.clone().add(v3(sx * 0.055, 0, 0));
      if (str(entry.fork, 'rigid') === 'suspension') {
        const mid = crown.clone().lerp(axle, 0.45);
        rod(frame, steelM, crown, mid, 0.017, 0.017, sides, caps);
        rod(frame, partsM, mid.clone().addScaledVector(g.axisUp, 0.04), axle, 0.022, 0.02, sides, caps);
      } else rod(frame, frameM, crown, axle, tubeR * 0.7, tubeR * 0.45, Math.max(3, sides - 2), caps);
    }
  }

  // Cockpit: steerer, stem and bars.
  const bar = obj(entry.bar);
  const barW = num(bar.widthM, 0.42), stem = num(bar.stemM, 0.1), rise = num(bar.riseM, 0.03);
  const steererTop = g.htTop.clone().addScaledVector(g.axisUp, 0.04 + num(bar.spacersM, 0.01));
  const barC = steererTop.clone().add(v3(0, rise, -stem));
  const barType = str(bar.type, 'drop');
  let grips: [THREE.Vector3, THREE.Vector3];
  if (detail <= 2) {
    rod(frame, partsM, g.htTop, steererTop, 0.016, 0.016, Math.max(3, sides - 2), caps);
    rod(frame, partsM, steererTop, barC, 0.018, 0.016, Math.max(3, sides - 2), caps);
  }
  const barR = 0.012, bs = Math.max(3, sides - 3);
  if (barType === 'drop') {
    const flare = num(bar.flareM, 0);
    const pts = (sx: number) => [
      v3(0, barC.y, barC.z),
      v3((sx * barW) / 2, barC.y, barC.z),
      v3((sx * barW) / 2, barC.y + 0.01, barC.z - 0.08),
      v3(sx * (barW / 2 + flare * 0.4), barC.y - 0.05, barC.z - 0.12),
      v3(sx * (barW / 2 + flare * 0.8), barC.y - 0.12, barC.z - 0.08),
      v3(sx * (barW / 2 + flare), barC.y - 0.13, barC.z + 0.03),
    ];
    for (const sx of [-1, 1]) {
      if (detail <= 1) rodPath(frame, partsM, pts(sx), barR, barR, bs, false);
      else if (detail === 2) rod(frame, partsM, pts(sx)[0]!, pts(sx)[2]!, barR, barR, 3, false);
      // Brake hoods.
      if (detail === 0) rod(frame, partsM, v3((sx * barW) / 2, barC.y + 0.005, barC.z - 0.075), v3((sx * barW) / 2, barC.y + 0.04, barC.z - 0.12), 0.018, 0.014, 6);
    }
    grips = [v3(-barW / 2, barC.y + 0.03, barC.z - 0.1), v3(barW / 2, barC.y + 0.03, barC.z - 0.1)];
  } else if (barType === 'swept') {
    const end = (sx: number) => v3((sx * barW) / 2, barC.y + 0.05, barC.z + 0.17);
    for (const sx of [-1, 1]) if (detail <= 2) rodPath(frame, partsM, [v3(0, barC.y, barC.z), v3((sx * barW) / 3, barC.y + 0.02, barC.z - 0.03), end(sx)], barR, barR, bs, false);
    grips = [end(-1).add(v3(0.02, 0, -0.04)), end(1).add(v3(-0.02, 0, -0.04))];
  } else {
    const end = (sx: number) => v3((sx * barW) / 2, barC.y + (barType === 'riser' ? 0.03 : 0), barC.z + 0.02);
    if (detail <= 2) for (const sx of [-1, 1]) rodPath(frame, partsM, [v3(0, barC.y, barC.z), v3(sx * 0.08, barC.y + 0.01, barC.z), end(sx)], barR, barR, bs, false);
    if (detail === 0) for (const sx of [-1, 1]) rod(frame, partsM, end(sx).add(v3(-sx * 0.13, 0, 0)), end(sx), 0.017, 0.017, 6);
    grips = [end(-1).add(v3(0.07, 0, 0)), end(1).add(v3(-0.07, 0, 0))];
  }

  // Drivetrain that does not turn: chain, cassette, front derailleur area.
  const ring = num(obj(entry.drivetrain).chainringM, 0.1);
  if (detail <= 1) {
    const cassette = new THREE.CylinderGeometry(0.05, 0.05, 0.03, detail === 0 ? 16 : 8);
    frame.add(cassette, steelM, new THREE.Matrix4().makeTranslation(0.05, g.rear.y, g.rear.z).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)));
    for (const dy of [1, -1]) beam(frame, partsM, v3(0.045, g.B.y + dy * ring, g.B.z), v3(0.045, g.rear.y + dy * 0.05, g.rear.z), 0.008, 0.012);
  }

  // Extras.
  if (detail <= 1) {
    const tyreTop = g.R + 0.02;
    if (extras.fenders === true) {
      const fender = (centre: THREE.Vector3, from: number, arc: number) => {
        const geo = new THREE.TorusGeometry(tyreTop, 0.025, 3, detail === 0 ? 16 : 8, arc);
        geo.scale(1, 1, 1.6);
        const m = new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationZ(from));
        frame.add(geo, accentM, m);
      };
      fender(g.rear, 1.0, 2.3);
      fender(g.front, 0.3, 2.1);
    }
    if (extras.rack === true) {
      const y = g.R + 0.08, z0 = g.stTop.z + 0.02, z1 = g.rear.z + 0.12;
      box(frame, partsM, v3(0.14, 0.015, z1 - z0), v3(0, y, (z0 + z1) / 2));
      for (const sx of [-1, 1]) rod(frame, partsM, v3(sx * 0.07, y, z1 - 0.05), g.rear.clone().add(v3(sx * 0.07, 0, 0)), 0.006, 0.006, 3, false);
    }
    if (extras.chainGuard === true) box(frame, accentM, v3(0.01, 0.09, g.rear.z - g.B.z + 0.1), v3(0.08, g.B.y + 0.04, (g.B.z + g.rear.z) / 2));
    if (extras.kickstand === true) rod(frame, partsM, g.B.clone().add(v3(-0.05, 0, 0.12)), v3(-0.18, 0, 0.3), 0.01, 0.01, 4, false);
    const battery = str(extras.battery, 'none');
    if (battery === 'downtube') {
      const a = g.B.clone().lerp(g.htBot, 0.2), b = g.B.clone().lerp(g.htBot, 0.75);
      const n = b.clone().sub(a).normalize();
      const up = v3(0, n.z, -n.y).multiplyScalar(-1);
      beam(frame, accentM, a.addScaledVector(up, 0.05), b.addScaledVector(up, 0.05), 0.075, 0.07);
    } else if (battery === 'rear') box(frame, accentM, v3(0.1, 0.08, 0.36), v3(0, g.R + 0.12, (g.stTop.z + g.rear.z) / 2 + 0.05));
    if (str(extras.motor, 'none') === 'mid') box(frame, partsM, v3(0.1, 0.16, 0.2), g.B.clone().add(v3(0, -0.02, 0.02)));
    if (extras.lights === true) {
      box(frame, paint(ctx, '#e8e6dc', 0.3), v3(0.05, 0.04, 0.04), barC.clone().add(v3(0, -0.05, -0.04)));
      box(frame, paint(ctx, '#8e2a24', 0.4), v3(0.05, 0.03, 0.02), v3(0, g.R + 0.1, g.rear.z + 0.2));
    }
  }

  // Saddle and seat post: a group that slides along the seat tube.
  const saddleGroup = new THREE.Group();
  const saddleBatch = new MeshBatch();
  const sad = obj(entry.saddle);
  const saddleW = num(sad.widthM, 0.14);
  const baseSaddle = num(entry.saddleHeightM, 0.74);
  const saddleTop0 = g.B.clone().addScaledVector(g.seatDir, baseSaddle);
  if (detail <= 2) {
    rod(saddleBatch, steelM, g.stTop.clone().addScaledVector(g.seatDir, -0.12), saddleTop0.clone().add(v3(0, -0.03, 0)), 0.0135, 0.0135, Math.max(3, sides - 4), caps);
    const z = saddleTop0.z, y = saddleTop0.y - 0.02;
    const rings = [
      { c: v3(0, y, z - 0.14), w: 0.015, h: 0.012 },
      { c: v3(0, y, z - 0.06), w: saddleW * 0.2, h: 0.02 },
      { c: v3(0, y, z + 0.06), w: saddleW * 0.45, h: 0.025 },
      { c: v3(0, y - 0.005, z + 0.12), w: saddleW * 0.5, h: 0.02 },
    ];
    addLoft(saddleBatch, [paint(ctx, colourOf(ctx, sad.colour, 'saddle', '#2a2a2b'), 0.6)], detail <= 1 ? rings : [rings[0]!, rings[3]!], detail === 0 ? 8 : 4);
  }
  if (!saddleBatch.empty) saddleGroup.add(saddleBatch.build('saddle'));

  // Cranks with the chainring: a group turning around the bottom bracket.
  const crankM = num(obj(entry.drivetrain).crankM, 0.1725);
  const pedalX = num(obj(entry.drivetrain).qFactorM, 0.15) / 2 + 0.03;
  const crank = new THREE.Group();
  crank.position.copy(g.B);
  const crankBatch = new MeshBatch();
  if (detail <= 2) {
    beam(crankBatch, partsM, v3(0.075, 0, 0), v3(0.075, 0, -crankM), 0.022, 0.012);
    beam(crankBatch, partsM, v3(-0.075, 0, 0), v3(-0.075, 0, crankM), 0.022, 0.012);
    if (detail <= 1) crankBatch.add(new THREE.CylinderGeometry(ring, ring, 0.006, detail === 0 ? 24 : 10), steelM, new THREE.Matrix4().makeTranslation(0.055, 0, 0).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)));
  }
  if (!crankBatch.empty) crank.add(crankBatch.build('cranks'));
  const pedals: THREE.Group[] = [-1, 1].map(() => {
    const p = new THREE.Group();
    if (detail <= 1) {
      const pb = new MeshBatch();
      box(pb, partsM, v3(0.08, 0.02, 0.07), v3(0, 0, 0));
      p.add(pb.build('pedal'));
    }
    return p;
  });

  // Wheels.
  const wheels = [g.front, g.rear].map((at) => {
    const w = new THREE.Group();
    w.position.copy(at);
    w.add(buildWheel(ctx, entry, g, detail, mats));
    return w;
  });

  root.add(frame.build('frame'), saddleGroup, crank, ...pedals, ...wheels);

  const rig: BikeRig = {
    saddleTop: saddleTop0.clone(),
    seatDir: g.seatDir.clone(),
    bb: g.B.clone(),
    crankM,
    pedalX,
    wheelR: g.R,
    grips,
    setSaddleHeight(m: number) {
      saddleGroup.position.copy(g.seatDir).multiplyScalar(m - baseSaddle);
      rig.saddleTop.copy(g.B).addScaledVector(g.seatDir, m);
    },
    pedal(side: number, theta: number) {
      const s = side > 0 ? 1 : -1;
      return v3(s * pedalX, g.B.y - s * crankM * Math.sin(theta), g.B.z - s * crankM * Math.cos(theta));
    },
    setCrank(theta: number) {
      crank.rotation.x = -theta;
      pedals[0]!.position.copy(rig.pedal(-1, theta));
      pedals[1]!.position.copy(rig.pedal(1, theta));
    },
    setRolled(metres: number) {
      for (const w of wheels) w.rotation.x = -metres / g.R;
    },
  };
  rig.setCrank(0);
  rigs.set(root, rig);
  const length = g.rear.z - g.front.z + 2 * g.R;
  return { object: root, rig, size: { width: Math.max(barW, 0.3), depth: length, height: Math.max(barC.y, saddleTop0.y) + 0.05 } };
}

export const bike: Generator = {
  kind: 'bike',
  build(entry, ctx): Built {
    const built = buildBike(entry, ctx, ctx.lod);
    const show = obj(entry.showroom);
    const cadence = num(show.cadenceRpm, 0), speed = num(show.speedKmh, 0) / 3.6;
    const phase = phaseOf(ctx.seed, 'crank');
    const update = (seconds: number) => {
      built.rig.setCrank(phase + (seconds * cadence * Math.PI * 2) / 60);
      built.rig.setRolled(seconds * speed);
    };
    update(0);
    return { object: built.object, size: built.size, update };
  },
};
