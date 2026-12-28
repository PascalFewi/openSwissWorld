/**
 * The parameters of a `rail-vehicle` entry, resolved with defaults, and the formation laid out
 * along the train: where each car starts and ends, which ends carry a driving cab.
 *
 * Everything a family of vehicles shares (body section, nose shape, window rhythm, doors) lives
 * in an abstract base entry; operator variants extend it and change the livery. See
 * schemas/rail-vehicle.schema.json for every field.
 */
import type { Entry } from '../../../core/catalogue.ts';
import { rng, seedFor } from '../../../core/random.ts';
import { COLOURS, num } from '../common.ts';

export type CarType = 'cab' | 'coach' | 'loco' | 'motor-module' | 'wagon-box' | 'wagon-tank' | 'wagon-open' | 'funicular';

export interface NoseSpec {
  shape: string;
  lengthM: number;
  exponent?: number;
  /** Lowers the middle of the lower windscreen rows (a V-shaped front), in metres. */
  veeM?: number;
  /** A dark centre post between the two windscreen halves. */
  centrePost?: boolean;
}

export interface CarSpec {
  type: CarType;
  lengthM: number;
  heightM?: number;
  deck?: boolean;
  panorama?: boolean;
  collector?: boolean;
  roofEquipment?: boolean;
  nose?: Partial<NoseSpec>;
  /** Colour overrides for this car (doors of one car in another colour, …). */
  livery?: Partial<Livery>;
  bogies?: 'both' | 'front' | 'centre' | 'none';
}

export interface Band {
  /** Centre height above the top of rail. */
  y: number;
  heightM: number;
  colour: string;
  /** Which cars: passenger cars (default), locomotives and power modules, or all. */
  on?: 'passenger' | 'loco' | 'all';
  /** Repeated patches instead of a continuous band: pitch and patch width. */
  repeatM?: number;
  widthM?: number;
  slantDeg?: number;
}

export interface CabBand {
  /** Height fractions of the front (0 = skirt, 1 = roof). */
  from: number;
  to: number;
  colour: string;
  /** Fractions from the centre line (0) to the side (1). */
  sideFrom?: number;
  sideTo?: number;
}

export interface Livery {
  body: string;
  cab: string;
  doors: string;
  accent: string;
  roof: string;
  /** Colour of the roof tray: a livery role or a colour. */
  roofTray: string;
  /** Colour of the chamfered roof shoulder. */
  shoulder: string;
  /** Skirt along the bottom of the body. */
  skirt: string;
  roofCable: string;
  bands: Band[];
  cabBands: CabBand[];
}

export interface VehicleSpec {
  id: string;
  gauge: number;
  width: number;
  height: number;
  floor: number;
  nose: NoseSpec;
  windows: { y: number; height: number; band: boolean; pitch: number; classic: boolean };
  doors: { width: number; bottom: number; top: number; perSide: 'auto' | 1 | 2; insetM: number; single: 'end' | 'centre' | 'quarter' };
  bogie: { part?: string; inset: number; articulated: boolean; wheelRadius: number };
  collector: { part?: string; wireHeight: number };
  gap: number;
  gradePct: number;
  rack: boolean;
  tram: boolean;
  cars: CarSpec[];
  livery: Livery;
  speed: number;
}

export interface CarLayout {
  car: CarSpec;
  index: number;
  /** Centre of the car along the train, the head of the train at +length/2. */
  x: number;
  /** Nose length at the front (+x) and rear (−x) end, 0 for none. */
  front: number;
  rear: number;
  first: boolean;
  last: boolean;
}

const LIVERY_DEFAULT: Livery = {
  body: '#f3f4ef',
  cab: '#d52431',
  doors: '#d52431',
  accent: '#172c49',
  roof: COLOURS.roof,
  roofTray: 'body',
  shoulder: 'body',
  skirt: COLOURS.dark,
  roofCable: COLOURS.red,
  bands: [],
  cabBands: [],
};

/** A colour value: a livery role (body, cab, doors, accent, roof), a named neutral, or hex. */
export function colourOf(value: string | undefined, livery: Livery, fallback: string = COLOURS.dark): string {
  if (!value) return fallback;
  if (value in livery && typeof livery[value as keyof Livery] === 'string') return livery[value as keyof Livery] as string;
  if (value in COLOURS) return COLOURS[value as keyof typeof COLOURS];
  return value;
}

export function resolveVehicle(entry: Entry, seed: number): VehicleSpec {
  const body = (entry.body as Record<string, unknown>) ?? {};
  const nose = (entry.nose as Partial<NoseSpec>) ?? {};
  const windows = (entry.windows as Record<string, unknown>) ?? {};
  const doors = (entry.doors as Record<string, unknown>) ?? {};
  const bogie = (entry.bogie as Record<string, unknown>) ?? {};
  const collector = (entry.collector as Record<string, unknown>) ?? {};
  const gauge = num(entry.gaugeMm, 1435) / 1000;
  const tram = entry.service === 'tram';

  // A generic type may offer several colour schemes; the seed picks one.
  const choices = (entry.liveryChoices as Array<Partial<Livery>>) ?? [];
  const chosen = choices.length ? rng(seedFor(seed, 'livery')).pick(choices) : {};
  const livery: Livery = { ...LIVERY_DEFAULT, ...((entry.livery as Partial<Livery>) ?? {}), ...chosen };

  const formation = (entry.formation as CarSpec[]) ?? [{ type: 'cab', lengthM: 16 }, { type: 'cab', lengthM: 16 }];
  const motion = (entry.motion as Record<string, unknown>) ?? {};

  return {
    id: entry.id,
    gauge,
    width: num(body.widthM, gauge < 0.95 ? 2.32 : gauge < 1.2 ? 2.65 : 2.92),
    height: num(body.heightM, gauge < 1.2 ? 3.54 : 3.84),
    floor: num(body.floorM, tram ? 0.28 : 0.63),
    nose: { shape: nose.shape ?? 'blunt', lengthM: num(nose.lengthM, 2.32), exponent: nose.exponent, veeM: nose.veeM, centrePost: nose.centrePost },
    windows: {
      y: num(windows.y, 2.316),
      height: num(windows.heightM, 1.139),
      band: windows.band !== false,
      pitch: num(windows.pitchM, 1.731),
      classic: windows.style === 'classic',
    },
    doors: {
      width: num(doors.widthM, 1.378),
      bottom: num(doors.bottomM, tram ? 0.38 : 0.754),
      top: num(doors.topM, tram ? 2.612 : 3.046),
      perSide: doors.perSide === 1 || doors.perSide === 2 ? doors.perSide : 'auto',
      insetM: num(doors.insetM, 1.983),
      single: doors.single === 'centre' || doors.single === 'quarter' ? doors.single : 'end',
    },
    bogie: {
      part: typeof bogie.part === 'string' ? bogie.part : undefined,
      inset: num(bogie.insetM, tram ? 1.51 : 2.52),
      articulated: Boolean(bogie.articulated),
      wheelRadius: num(bogie.wheelRadiusM, tram ? 0.315 : gauge < 1.2 ? 0.362 : 0.432),
    },
    collector: { part: typeof collector.part === 'string' ? collector.part : undefined, wireHeight: num(collector.wireHeightM, 5.3) },
    gap: num(entry.gapM, tram ? 0.37 : 0.53),
    gradePct: num(entry.gradePct, 0),
    rack: Boolean(entry.rack),
    tram,
    cars: formation,
    livery,
    speed: num(motion.speedKmh, tram ? 30 : 60) / 3.6,
  };
}

/** Lays the formation out along x, the head of the train at +length/2. */
export function layout(spec: VehicleSpec): { cars: CarLayout[]; length: number } {
  const n = spec.cars.length;
  const length = spec.cars.reduce((sum, c) => sum + c.lengthM, 0) + spec.gap * (n - 1);
  const out: CarLayout[] = [];
  let end = length / 2;
  spec.cars.forEach((car, index) => {
    const first = index === 0, last = index === n - 1;
    const x = end - car.lengthM / 2;
    end -= car.lengthM + spec.gap;
    const nose = car.nose?.lengthM ?? spec.nose.lengthM;
    let front = 0, rear = 0;
    if (car.type === 'loco') front = rear = nose;
    else if (car.type === 'cab') {
      if (first) front = nose;
      if (last) rear = nose;
    }
    out.push({ car, index, x, front, rear, first, last });
  });
  return { cars: out, length };
}

export function noseOf(spec: VehicleSpec, car: CarSpec): NoseSpec {
  return { ...spec.nose, ...(car.nose ?? {}) } as NoseSpec;
}

export function liveryOf(spec: VehicleSpec, car: CarSpec): Livery {
  return car.livery ? { ...spec.livery, ...car.livery } : spec.livery;
}

export function isPassenger(type: CarType): boolean {
  return type === 'cab' || type === 'coach' || type === 'funicular';
}
