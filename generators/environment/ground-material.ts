/**
 * The ground shader of GPT chapter 01 (`material()` in `main.js`, the `layer >= 0` branch), for
 * ground-cover patches. On top of the library texture (the same finish as `core/materials.ts`:
 * relative colour, normal and roughness in metres, fading out at 35–155 m) it adds what made
 * GPT's ground studies read as fields rather than tiles:
 *
 * - broad brightness variation: colour × (0.82 + 0.32 · noise(p · 0.21)), p in metres;
 * - on grass, rock showing through where the ground is steep:
 *   exposed = smoothstep(0.27, 0.59, (1 − |n.y|) + 0.32 · noise(p · 0.36)), mixed towards
 *   (0.31, 0.292, 0.266) × the rock texture at 3 m;
 * - mowing stripes as a colour band (GPT drew 3 m boxes in the field colour × 0.86 every 6 m),
 *   here in the shader, so they cost nothing and follow any polygon.
 *
 * Materials are cached per kit and key and shared like the kit's own; never mutate one.
 * Without textures (Node) the kit's plain surface material is returned.
 */
import * as THREE from 'three';
import type { BuildContext } from '../../core/generator.ts';
import type { MaterialKit } from '../../core/materials.ts';
import { NOISE_GLSL } from './noise.ts';

export interface Stripes {
  /** Distance between stripe starts, metres. */
  spacingM: number;
  /** Width of a darker stripe, metres. */
  widthM: number;
  /** Brightness inside a stripe (GPT 0.86). */
  shade: number;
  /** Stripes run along z (bands vary with x, GPT's mowing passes) or along x. */
  axis?: 'x' | 'z';
  /** Offset of the first stripe, metres. */
  offsetM?: number;
}

export interface GroundOptions {
  materialId: string | null;
  tint: string | THREE.Color;
  seed?: number;
  /** Multiplies the material's repeat size. */
  scale?: number;
  roughness?: number;
  /** Strength of the normal map (GPT 0.55 on ground). */
  relief?: number;
  /** Amplitude of the broad brightness noise (GPT: 0.82 + 0.32 · noise). 0 turns it off. */
  variation?: number;
  /** Rock shows through on steep ground (GPT: grass only). */
  rockOnSlope?: boolean;
  stripes?: Stripes;
}

const caches = new WeakMap<MaterialKit, Map<string, THREE.Material>>();

const HEAD = /* glsl */ `
uniform highp sampler2DArray oswColour;
uniform highp sampler2DArray oswNormal;
uniform float gcLayer, gcRockLayer, gcRepeat, gcRelief, gcRoughScale, gcVariation, gcRockOnSlope;
uniform vec4 gcStripes;
uniform float gcStripesAxis, gcStripesOffset;
varying vec3 gcWorld;
varying vec3 gcWorldNormal;
vec3 gcDetail = vec3(0., 0., 1.);
float gcRough = -1.;
vec2 gcUv = vec2(0.);
${NOISE_GLSL}
`;

const COLOUR = /* glsl */ `
#include <color_fragment>
{
  // Horizontal ground maps from above; walls (skirts, slope sides) from their facing axis.
  vec3 an = abs(normalize(gcWorldNormal));
  vec2 p = an.y >= max(an.x, an.z) ? gcWorld.xz : (an.x > an.z ? gcWorld.zy : gcWorld.xy);
  vec2 tc = p * gcRepeat;
  gcUv = tc;
  vec4 c = texture(oswColour, vec3(tc, gcLayer));
  vec3 n = texture(oswNormal, vec3(tc, gcLayer)).xyz * 2. - 1.;
  float near = 1. - smoothstep(35., 155., length(vViewPosition));
  gcDetail = vec3(n.xy * near * gcRelief, max(.35, n.z));
  gcRough = c.a;
  diffuseColor.rgb *= mix(vec3(1.), pow(c.rgb / .75, vec3(1.65)), near);
  diffuseColor.rgb *= 1. - gcVariation * .5 + gcVariation * oswNoise(p * .21);
  if (gcStripes.x > 0.) {
    float u = (gcStripesAxis > .5 ? gcWorld.z : gcWorld.x) - gcStripesOffset;
    float m = mod(u, gcStripes.x);
    float w = max(fwidth(u), .001);
    float band = smoothstep(-w, w, m) * (1. - smoothstep(gcStripes.y - w, gcStripes.y + w, m));
    diffuseColor.rgb *= mix(1., gcStripes.z, band);
  }
  if (gcRockOnSlope > .5) {
    float grade = 1. - abs(normalize(gcWorldNormal).y);
    float exposed = smoothstep(.27, .59, grade + .32 * oswNoise(p * .36));
    vec3 rock = vec3(.31, .292, .266) * pow(texture(oswColour, vec3(p / 3., gcRockLayer)).rgb / .75, vec3(1.65));
    diffuseColor.rgb = mix(diffuseColor.rgb, rock, exposed);
  }
}
`;

const NORMAL = /* glsl */ `
#include <normal_fragment_maps>
{
  vec3 vx = dFdx(-vViewPosition), vy = dFdy(-vViewPosition);
  vec2 tx = dFdx(gcUv), ty = dFdy(gcUv);
  vec3 px = cross(vy, normal), py = cross(normal, vx);
  vec3 t = px * tx.x + py * ty.x, b = px * tx.y + py * ty.y;
  float m = max(dot(t, t), dot(b, b));
  if (m > 1.e-13) normal = normalize(normal * gcDetail.z + (t * gcDetail.x + b * gcDetail.y) * inversesqrt(m));
  if (gcRough >= 0.) roughnessFactor = clamp(gcRough * gcRoughScale, .05, 1.);
}
`;

const VERTEX = /* glsl */ `
#include <project_vertex>
{
  vec4 w = vec4(transformed, 1.);
  vec3 wn = objectNormal;
  #ifdef USE_INSTANCING
  w = instanceMatrix * w;
  wn = mat3(instanceMatrix) * wn;
  #endif
  gcWorld = (modelMatrix * w).xyz;
  gcWorldNormal = normalize(mat3(modelMatrix) * wn);
}
`;

/** A ground material with GPT's field shading. */
export function groundSurface(ctx: BuildContext, o: GroundOptions): THREE.Material {
  const kit = ctx.materials;
  const layer = o.materialId ? kit.layer(o.materialId) : -1;
  if (!kit.textured || layer < 0) {
    return kit.surface(o.materialId, { tint: o.tint, seed: o.seed, projection: 'top', scale: o.scale, roughness: o.roughness });
  }
  const tint = kit.colour(o.tint, o.seed);
  const s = o.stripes;
  const key = [o.materialId, tint.getHexString(), o.scale ?? 1, o.roughness ?? '', o.relief ?? '', o.variation ?? '', o.rockOnSlope ?? '', s ? `${s.spacingM},${s.widthM},${s.shade},${s.axis ?? 'z'},${s.offsetM ?? 0}` : ''].join('|');
  let cache = caches.get(kit);
  if (!cache) caches.set(kit, (cache = new Map()));
  const hit = cache.get(key);
  if (hit) return hit;

  const entry = o.materialId ? ctx.catalogue.entries.get(o.materialId) : undefined;
  const repeatM = (Number(entry?.repeatMetres) || 1) * (o.scale ?? 1);
  const roughMean = Number(entry?.roughnessMean) || 0.85;
  const material = new THREE.MeshStandardMaterial({ color: tint, roughness: o.roughness ?? roughMean });
  const rockLayer = kit.layer('materials/ground/rock');
  const uniforms: Record<string, THREE.IUniform> = {
    gcLayer: { value: layer },
    gcRockLayer: { value: Math.max(0, rockLayer) },
    gcRepeat: { value: 1 / repeatM },
    gcRelief: { value: o.relief ?? 0.55 },
    gcRoughScale: { value: o.roughness !== undefined ? o.roughness / roughMean : 1 },
    gcVariation: { value: o.variation ?? 0.32 },
    gcRockOnSlope: { value: o.rockOnSlope && rockLayer >= 0 ? 1 : 0 },
    gcStripes: { value: new THREE.Vector4(s?.spacingM ?? 0, s?.widthM ?? 0, s?.shade ?? 1, 0) },
    gcStripesAxis: { value: s?.axis === 'x' ? 1 : 0 },
    gcStripesOffset: { value: s?.offsetM ?? 0 },
  };
  material.userData.groundUniforms = uniforms;
  material.customProgramCacheKey = () => 'osw-ground';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { oswColour: kit.uniforms.oswColour, oswNormal: kit.uniforms.oswNormal });
    shader.vertexShader = 'varying vec3 gcWorld;\nvarying vec3 gcWorldNormal;\n' + shader.vertexShader.replace('#include <project_vertex>', VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + HEAD)
      .replace('#include <color_fragment>', COLOUR)
      .replace('#include <normal_fragment_maps>', NORMAL);
  };
  cache.set(key, material);
  return material;
}

