/**
 * The animated water material, ported from GPT chapter 03 `src/surface.js`.
 *
 * GPT's shader replaced the whole lighting with its own sky uniforms. Here the material stays a
 * MeshStandardMaterial, so the viewer's and the game's sun, ambient light and fog light the body
 * of the water as everything else, and the shader adds GPT's look:
 *
 * - vertex waves: two crossing sine swells, damped to zero at the bank (GPT's formula);
 * - ripples: two moving noise layers that tilt the normal (sun glints come from the standard
 *   specular), stronger near the camera;
 * - flow: the ripple pattern drifts along the flow coordinate at `flowMps` metres per second, so
 *   rivers follow their bends and waterfalls fall;
 * - depth tint: bed colour → shallow turquoise → body colour with distance from the bank;
 * - foam: noisy white water from the flow speed, the type's `foam` value and a lip along banks;
 * - reflection: GPT's mirror image of the scene (reflection.ts), displaced by the ripples
 *   (× 0.34), blended by GPT's Fresnel term, plus GPT's tight sun glint (power 185); where no
 *   mirror image exists (far levels, vertical sheets) the Fresnel blend goes to `skyColour`.
 *
 * Geometry feeds two attributes: `waterBank` (metres to the nearest bank) and `waterFlow`
 * (across, along: metres in the flow frame). Time comes from `Built.update(seconds)`.
 */
import * as THREE from 'three';
import type { MaterialKit } from '../../core/materials.ts';
import { mirrorUniforms, type MirrorUniforms } from './reflection.ts';

/** How a water type looks. Colours are sRGB hex; numbers follow the GPT catalogue. */
export interface WaterLook {
  /** Deep water body colour. */
  colour: string;
  /** Colour of the bed seen through very shallow water. */
  bedColour: string;
  /** Turquoise of shallow water between the bed and the body colour. */
  shallowColour: string;
  /** Colour reflected at grazing angles (the sky). */
  skyColour: string;
  /** Relative wave amplitude (GPT `waves`, 1 = open lake in wind). */
  waves: number;
  /** Drift of the ripple pattern in metres per second (GPT `flow`). */
  flowMps: number;
  /** Distance from the bank at which the water reaches its body colour, in metres. */
  depthM: number;
  /** Extra white water, 0–1. */
  foam: number;
  /** Multiplies the Fresnel reflection, 0–1.5. */
  reflection: number;
  /** A vertical sheet (waterfall, weir spill): no vertex waves. */
  vertical: boolean;
  /** How clearly the gravel bed shows through the shallows, 0–1 (mountain lakes: 1). */
  clarity: number;
}

export const DEFAULT_LOOK: WaterLook = {
  colour: '#286978',
  bedColour: '#8fa48a',
  shallowColour: '#48a8a6',
  skyColour: '#a9c3d6',
  waves: 0.4,
  flowMps: 0,
  depthM: 6,
  foam: 0,
  reflection: 1,
  vertical: false,
  clarity: 0.35,
};

export const NOISE = /* glsl */ `
float waterHash(vec2 p) { vec3 q = fract(p.xyx * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float waterNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(waterHash(i), waterHash(i + vec2(1., 0.)), f.x), mix(waterHash(i + vec2(0., 1.)), waterHash(i + 1.), f.x), f.y);
}
float waterFbm(vec2 p) {
  float a = 0., b = .53;
  for (int i = 0; i < 5; i++) { a += b * waterNoise(p); p = mat2(1.73, 1.08, -1.08, 1.73) * p + 11.; b *= .5; }
  return a;
}
`;

const VERTEX_HEAD = /* glsl */ `
attribute float waterBank;
attribute vec2 waterFlow;
uniform float uWaterTime, uWaterWaves, uWaterVertical, uWaterSwell;
uniform mat4 uMirrorMatrix;
varying float vWaterBank;
varying vec2 vWaterFlow;
varying vec3 vWaterWorld;
varying vec4 vWaterMirror;
`;

const VERTEX_WAVES = /* glsl */ `
#include <begin_vertex>
vWaterBank = waterBank;
vWaterFlow = waterFlow;
{
  vec2 p = (modelMatrix * vec4(position, 1.)).xz;
  float swell = sin(p.x * 1.79 + p.y * .69 + uWaterTime * 1.7) + .51 * sin(p.y * 3.54 - uWaterTime * 2.09);
  transformed.y += (1. - uWaterVertical) * uWaterSwell * uWaterWaves * .064 * min(1., waterBank) * swell;
  vec4 world = modelMatrix * vec4(transformed, 1.);
  vWaterWorld = world.xyz;
  vWaterMirror = uMirrorMatrix * world;
}
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform float uWaterTime, uWaterWaves, uWaterFlow, uWaterDepth, uWaterFoam, uWaterReflection, uWaterVertical, uWaterClarity, uMirrorOn;
uniform vec3 uWaterBed, uWaterShallow, uWaterSky;
uniform sampler2D uMirror;
varying float vWaterBank;
varying vec2 vWaterFlow;
varying vec3 vWaterWorld;
varying vec4 vWaterMirror;
${NOISE}
`;

// GPT surface.js: two moving noise layers, depth tint from the bank, brightness from the first
// layer, foam and a white lip at the bank. The body is lit by the scene's lights (GPT: × day).
const FRAGMENT_COLOUR = /* glsl */ `
#include <color_fragment>
vec2 waterP = vWaterFlow;
waterP.y -= uWaterFlow * uWaterTime;
float waterNear = 1. - smoothstep(18., 134., length(vViewPosition));
float waterA = waterFbm(waterP * vec2(1.7, .87) + vec2(uWaterTime * .58, 0.));
float waterB = waterFbm(waterP.yx * vec2(3.6, 1.57) - uWaterTime * .61);
vec2 waterRipple = (vec2(waterA, waterB) - .5) * uWaterWaves * (.24 + .76 * waterNear);
float waterDepth = smoothstep(0., uWaterDepth, vWaterBank + .26 * (waterB - .5));
vec3 waterShallowTint = mix(uWaterBed, uWaterShallow, waterDepth);
// Clear shallows: the gravel bed shows through, its pebbles wobbling with the ripples, and the
// mirror image fades there (GPT's mountain lake: "clear shallows").
float waterClear = uWaterClarity * (1. - smoothstep(0., .7, waterDepth)) * (1. - uWaterVertical);
float waterPebbles = waterFbm(vWaterWorld.xz * 2.6 + waterRipple * 1.6) * .75 + waterNoise(vWaterWorld.xz * 9.) * .35;
vec3 waterBedSeen = uWaterBed * (.55 + .8 * waterPebbles);
waterShallowTint = mix(waterShallowTint, waterBedSeen, waterClear * .85);
vec3 waterBody = mix(waterShallowTint, diffuseColor.rgb, waterDepth) * mix(.69 + waterA * .47, 1., waterClear * .6);
float waterFoam = smoothstep(.67, .91, waterA * .64 + waterB * .36 + uWaterFoam * .31 + .044 * uWaterFlow);
float waterLip = 1. - smoothstep(.025, .28, vWaterBank);
float waterWhite = clamp(waterFoam + .36 * waterLip * uWaterWaves, 0., 1.);
diffuseColor.rgb = mix(waterBody, vec3(.86, .94, .93), waterWhite);
`;

const FRAGMENT_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
normal = normalize(normal + (viewMatrix * vec4(waterRipple.x, 0., waterRipple.y, 0.)).xyz);
`;

// GPT: col = mix(body, mirror image displaced by the ripples, Fresnel) + a tight sun glint.
const FRAGMENT_REFLECTION = /* glsl */ `
{
  vec3 waterN = uWaterVertical > .5 ? inverseTransformDirection(normal, viewMatrix) : normalize(vec3(waterRipple.x, 1., waterRipple.y));
  vec3 waterV = normalize(cameraPosition - vWaterWorld);
  float facing = clamp(dot(waterN, waterV), 0., 1.);
  float fresnel = (.12 + .79 * pow(1. - facing, 3.)) * uWaterReflection * (1. - waterWhite) * (1. - .55 * waterClear);
  vec3 mirrored = uWaterSky;
  if (uMirrorOn > .5) {
    vec2 uv = vWaterMirror.xy / vWaterMirror.w + waterRipple * .34;
    mirrored = min(texture2D(uMirror, clamp(uv, .002, .998)).rgb, vec3(1.));
  }
  outgoingLight = mix(outgoingLight, mirrored, clamp(fresnel, 0., 1.));
  #if NUM_DIR_LIGHTS > 0
    vec3 waterSun = inverseTransformDirection(directionalLights[0].direction, viewMatrix);
    outgoingLight += pow(max(0., dot(reflect(-waterSun, waterN), waterV)), 185.) * directionalLights[0].color * .19 * (1. - waterWhite);
  #endif
}
#include <opaque_fragment>
`;

export interface WaterMaterial {
  material: THREE.MeshStandardMaterial;
  /** Shared time uniform: set `.value` to seconds. */
  time: { value: number };
  /** 1 draws the vertex swell, 0 leaves it out (for meshes too coarse to carry it). */
  swell: { value: number };
  /** Mirror image state; pass to `enableMirror` for horizontal water meshes. */
  mirror: MirrorUniforms;
}

function linear(kit: MaterialKit, hex: string): THREE.Vector3 {
  const c = kit.colour(hex);
  return new THREE.Vector3(c.r, c.g, c.b);
}

/**
 * Creates one water material. It is not cached in the kit (it carries its own time and mirror
 * state), so the generator that creates it disposes it.
 */
export function createWaterMaterial(kit: MaterialKit, look: WaterLook, time: { value: number } = { value: 0 }): WaterMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: kit.colour(look.colour),
    // Matte body: the shine comes from the mirror image and the sun glint.
    roughness: 0.9,
    metalness: 0,
    side: look.vertical ? THREE.DoubleSide : THREE.FrontSide,
  });
  material.name = 'water';
  const swell = { value: 1 };
  const mirror = mirrorUniforms();
  const uniforms = {
    uWaterTime: time,
    uWaterSwell: swell,
    uWaterWaves: { value: look.waves },
    uWaterVertical: { value: look.vertical ? 1 : 0 },
    uWaterFlow: { value: look.flowMps },
    uWaterDepth: { value: Math.max(0.05, look.depthM) },
    uWaterFoam: { value: look.foam },
    uWaterReflection: { value: look.reflection },
    uWaterClarity: { value: look.clarity },
    uWaterBed: { value: linear(kit, look.bedColour) },
    uWaterShallow: { value: linear(kit, look.shallowColour) },
    uWaterSky: { value: linear(kit, look.skyColour) },
    ...mirror,
  };
  material.customProgramCacheKey = () => 'osw-water-3';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = VERTEX_HEAD + shader.vertexShader.replace('#include <begin_vertex>', VERTEX_WAVES);
    shader.fragmentShader =
      FRAGMENT_HEAD +
      shader.fragmentShader
        .replace('#include <color_fragment>', FRAGMENT_COLOUR)
        .replace('#include <normal_fragment_maps>', FRAGMENT_NORMAL)
        .replace('#include <opaque_fragment>', FRAGMENT_REFLECTION);
  };
  return { material, time, swell, mirror };
}

/** Reads a WaterLook from a catalogue entry, with defaults for anything left out. */
export function lookFrom(entry: Record<string, unknown>, base: WaterLook = DEFAULT_LOOK): WaterLook {
  const text = (v: unknown, f: string) => (typeof v === 'string' && v ? v : f);
  const number = (v: unknown, f: number) => (typeof v === 'number' && Number.isFinite(v) ? v : f);
  return {
    colour: text(entry.colour, base.colour),
    bedColour: text(entry.bedColour, base.bedColour),
    shallowColour: text(entry.shallowColour, base.shallowColour),
    skyColour: text(entry.skyColour, base.skyColour),
    waves: number(entry.waves, base.waves),
    flowMps: number(entry.flowMps, base.flowMps),
    depthM: number(entry.depthM, base.depthM),
    foam: number(entry.foam, base.foam),
    reflection: number(entry.reflection, base.reflection),
    vertical: base.vertical,
    clarity: number(entry.clarity, base.clarity),
  };
}
