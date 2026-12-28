/**
 * The sky model: how a sky preset, a weather and a season combine into light, haze and the
 * material response of the ground (snow, wetness, road clearance). Pure data → numbers, no
 * three.js scene objects, so it can be tested and reused by the game.
 *
 * Ported from GPT chapters 01 and 10, `lighting()` in `main.js`:
 *   el      = sin((hour − 5.5) / 14 · π)          sun height over an illustrative summer arc
 *   day     = clamp((el + 0.095) · 4)             0 at night, 1 in daylight
 *   warmth  = clamp((0.44 − el) · 2.4)            low sun → warm light and haze
 *   mist    = #c6d9e5 → #ffbf8a (warmth) → #b4bdc3 (cloud · 0.6), × (0.032 + 0.97 · day)
 *   zenith  = #337dc1 → #858fa3 (warmth), × (0.024 + day)
 *   sun     = max(0, 1.2 · el)^0.45 · 2.44 · (1 − cover²), colour #fff1da → #ff9649 (warmth)
 *   ambient = 0.28 + day · (1.67 + 0.42 · cover)   (hemisphere #e8f3ff over #ded1ba)
 *   haze    = exponential, k = 0.000022 + 0.0000023 · Haze per metre
 *   winter  = clamp((elevation − snowline + 150) / 300)      (chapter 10 accumulation)
 *
 * Our additions, documented in docs/domains/environment.md: the sun azimuth follows the clock
 * (180° + 15° per hour from noon) instead of GPT's showroom vector; seasons scale the sun's
 * elevation; the exponential haze becomes the viewer's linear fog with far = 0.33 / k (this
 * gives Bergün's 4,200 m at GPT's default haze of 25 %); valley haze shortens it.
 */
import * as THREE from 'three';
import type { Catalogue, Entry } from '../../core/catalogue.ts';
import { clamp01 } from './noise.ts';

export type Clearance = 'cleared' | 'partial' | 'tracks';

export interface Precipitation {
  type: 'rain' | 'snow';
  /** Particles in the 40 × 25 × 40 m box around the viewer. */
  particles: number;
  sizeM: number;
  opacity: number;
  fallMps: number;
  driftMps: number;
}

export interface SeasonLook {
  grass: string;
  leaf: string;
  conifer: string;
  /** Larch needles (autumn gold). */
  larch: string;
  blossom?: string;
  flowers: boolean;
  bareBroadleaf: boolean;
  sunElevationFactor: number;
}

/** Everything a sky entry decides, after combining preset, weather and season. */
export interface SkyState {
  hour: number;
  /** Cloud cover, haze and valley haze in percent (GPT's sliders). */
  cloud: number;
  haze: number;
  valley: number;
  clouds: 'cumulus' | 'cirrus';
  precipitation?: Precipitation;
  wetness: number;
  snowlineM: number;
  sampleElevationM: number;
  clearance: Clearance;
  season: SeasonLook;
  nightLights: boolean;
  overrides: {
    sun?: Partial<{ elevationDeg: number; azimuthDeg: number; color: string; intensity: number }>;
    ambient?: Partial<{ sky: string; ground: string; intensity: number }>;
    fog?: Partial<{ color: string; near: number; far: number }>;
    zenith?: string;
    exposure?: number;
  };
}

export interface Light {
  /** Unit vector towards the sun (x east, y up, z south). */
  sunDir: THREE.Vector3;
  sun: { elevationDeg: number; azimuthDeg: number; color: string; intensity: number };
  ambient: { sky: string; ground: string; intensity: number };
  fog: { color: string; near: number; far: number };
  exposure: number;
  /** Linear colours for the sky dome. */
  horizon: THREE.Color;
  zenith: THREE.Color;
  day: number;
  cover: number;
  /** Moon direction when the night light comes from it. */
  moonDir: THREE.Vector3;
}

export interface Response {
  /** Snow cover on up-facing ground, 0–1, at the sample elevation. */
  snowCover: number;
  /** Darkening of wet surfaces (albedo × (1 − darken)) and roughness × (1 − gloss). */
  wetness: number;
  wetDarken: number;
  wetGloss: number;
  clearance: Clearance;
}

const SUMMER: SeasonLook = {
  grass: '#829b49',
  leaf: '#537e36',
  conifer: '#244f3e',
  larch: '#4f7a3c',
  flowers: true,
  bareBroadleaf: false,
  sunElevationFactor: 1,
};

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function ref(catalogue: Catalogue, id: unknown): Entry | undefined {
  return typeof id === 'string' && catalogue.has(id) ? catalogue.get(id) : undefined;
}

function seasonLook(entry: Entry | undefined): SeasonLook {
  if (!entry) return SUMMER;
  const look = obj(entry.look);
  return {
    grass: (look.grass as string) ?? SUMMER.grass,
    leaf: (look.leaf as string) ?? SUMMER.leaf,
    conifer: (look.conifer as string) ?? SUMMER.conifer,
    larch: (look.larch as string) ?? SUMMER.larch,
    blossom: look.blossom as string | undefined,
    flowers: look.flowers === undefined ? SUMMER.flowers : !!look.flowers,
    bareBroadleaf: !!look.bareBroadleaf,
    sunElevationFactor: num(look.sunElevationFactor, 1),
  };
}

/**
 * Combines a sky entry with the weather and season it refers to. A `sky-weather` entry is its
 * own weather, a `sky-season` its own season; a `sky-preset` names both.
 */
export function resolveSky(entry: Entry, catalogue: Catalogue): SkyState {
  const weather = entry.kind === 'sky-weather' ? entry : ref(catalogue, entry.weather);
  const season = entry.kind === 'sky-season' ? entry : ref(catalogue, entry.season);
  const w = weather ?? ({} as Entry);
  const precipitation = obj(w.precipitation);
  return {
    hour: num(entry.hour, num(w.hour, 15)),
    cloud: num(w.cloud, 0),
    haze: num(w.haze, 25),
    valley: num(w.valley, 9),
    clouds: w.clouds === 'cirrus' ? 'cirrus' : 'cumulus',
    precipitation: precipitation.type === 'rain' || precipitation.type === 'snow'
      ? {
          type: precipitation.type,
          particles: num(precipitation.particles, 1300),
          sizeM: num(precipitation.sizeM, precipitation.type === 'rain' ? 0.29 : 0.112),
          opacity: num(precipitation.opacity, precipitation.type === 'rain' ? 0.51 : 0.9),
          fallMps: num(precipitation.fallMps, precipitation.type === 'rain' ? 13 : 1.4),
          driftMps: num(precipitation.driftMps, 0.58),
        }
      : undefined,
    wetness: num(entry.wetness, num(w.wetness, 0)),
    snowlineM: num(entry.snowlineM, num(season?.snowlineM, 3000)),
    sampleElevationM: num(entry.sampleElevationM, 1250),
    clearance: (['cleared', 'partial', 'tracks'] as const).find((c) => c === entry.clearance) ?? 'cleared',
    season: seasonLook(season),
    nightLights: !!(entry.nightLights ?? w.nightLights),
    overrides: {
      sun: obj(entry.sun) as SkyState['overrides']['sun'],
      ambient: obj(entry.ambient) as SkyState['overrides']['ambient'],
      fog: obj(entry.fog) as SkyState['overrides']['fog'],
      zenith: (obj(entry.colours).zenith as string) ?? undefined,
      exposure: typeof entry.exposure === 'number' ? entry.exposure : undefined,
    },
  };
}

function hex(c: THREE.Color): string {
  return '#' + c.getHexString();
}

const DEG = 180 / Math.PI;

/** Direction from azimuth (from north, clockwise) and elevation, as the viewer uses. */
export function direction(azimuthDeg: number, elevationDeg: number): THREE.Vector3 {
  const az = azimuthDeg / DEG, el = elevationDeg / DEG;
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
}

export function lightFor(s: SkyState): Light {
  const el = Math.sin(((s.hour - 5.5) / 14) * Math.PI);
  const day = clamp01((el + 0.095) * 4);
  const cover = s.cloud / 100;
  const warmth = clamp01((0.44 - el) * 2.4);

  // GPT's showroom sun vector gives the elevation; the clock gives the azimuth.
  const gpt = new THREE.Vector3(Math.sin((s.hour - 12) * 0.32), el, -0.64).normalize();
  const elevation = Math.asin(gpt.y) * DEG * s.season.sunElevationFactor;
  const azimuth = 180 + (s.hour - 12) * 15;

  const mist = new THREE.Color('#c6d9e5').lerp(new THREE.Color('#ffbf8a'), warmth).lerp(new THREE.Color('#b4bdc3'), cover * 0.6).multiplyScalar(0.032 + 0.97 * day);
  const zenith = new THREE.Color('#337dc1').lerp(new THREE.Color('#858fa3'), warmth).multiplyScalar(0.024 + day);
  let sunIntensity = Math.pow(Math.max(0, el * 1.2), 0.45) * 2.44 * (1 - cover * cover);
  let sunColour = new THREE.Color('#fff1da').lerp(new THREE.Color('#ff9649'), warmth);
  let sunEl = elevation, sunAz = azimuth;

  // At night the moon (chapter 10 draws it in the sky) gives a faint, cool key light.
  const moonDir = new THREE.Vector3(0.38, 0.29, -1).normalize();
  if (el <= 0) {
    sunEl = Math.asin(moonDir.y) * DEG;
    sunAz = Math.atan2(moonDir.x, -moonDir.z) * DEG;
    sunColour = new THREE.Color('#aebfdc');
    sunIntensity = 0.12 * (1 - cover);
  }

  const k = 0.000022 + s.haze * 0.0000023;
  const far = (0.33 / k) * (1 - 0.8 * (s.valley / 100));
  const o = s.overrides;
  const fog = {
    color: o.fog?.color ?? hex(mist),
    near: o.fog?.near ?? Math.round(far / 120),
    far: o.fog?.far ?? Math.round(far),
  };
  const sun = {
    elevationDeg: o.sun?.elevationDeg ?? Math.round(sunEl * 10) / 10,
    azimuthDeg: o.sun?.azimuthDeg ?? Math.round(sunAz * 10) / 10,
    color: o.sun?.color ?? hex(sunColour),
    intensity: o.sun?.intensity ?? Math.round(sunIntensity * 1000) / 1000,
  };
  return {
    sunDir: direction(sun.azimuthDeg, sun.elevationDeg),
    sun,
    ambient: {
      sky: o.ambient?.sky ?? '#e8f3ff',
      ground: o.ambient?.ground ?? '#ded1ba',
      intensity: o.ambient?.intensity ?? Math.round((0.28 + day * (1.67 + cover * 0.42)) * 1000) / 1000,
    },
    fog,
    exposure: o.exposure ?? 1,
    horizon: new THREE.Color(fog.color),
    zenith: o.zenith ? new THREE.Color(o.zenith) : zenith,
    day,
    cover,
    moonDir,
  };
}

/** How the ground reacts: snow at the sample elevation, wetness from rain. */
export function responseFor(s: SkyState): Response {
  return {
    snowCover: clamp01((s.sampleElevationM - s.snowlineM + 150) / 300),
    wetness: s.wetness,
    wetDarken: 0.24 * s.wetness,
    wetGloss: 0.56 * s.wetness,
    clearance: s.clearance,
  };
}

/**
 * Snow left on a road at distance x from its centre (chapter 10): wheel tracks at 0.79 and
 * 2.31 m either side are bare; `partial` keeps 39 % between them, `tracks` at least 28 %;
 * a cleared road keeps snow only beyond 2.7–3.25 m (the banks).
 */
export function roadSnow(x: number, clearance: Clearance): number {
  const d = Math.abs(Math.abs(Math.abs(x) - 1.55) - 0.76);
  const t = (d - 0.13) / (0.36 - 0.13);
  const track = clamp01(t) * clamp01(t) * (3 - 2 * clamp01(t));
  const e = clamp01((Math.abs(x) - 2.7) / (3.25 - 2.7));
  const edge = e * e * (3 - 2 * e);
  if (clearance === 'cleared') return edge;
  if (clearance === 'partial') return Math.max(edge, 0.39 * track);
  return 0.28 + 0.71 * track;
}
