/**
 * The shared material library and palettes, as used by every generator.
 *
 * Materials live in `catalogue/materials/<group>/<name>/material.yaml` with their maps next to
 * them (`base.png`: relative colour, 0.75 = neutral; `normal.png`: tangent-space normal;
 * `roughness.png`). At runtime all maps are packed into two texture arrays, one layer per
 * material, shared by every mesh (one library, not one texture per object).
 *
 * `surface(id)` gives a MeshStandardMaterial whose colour (the tint: a palette colour, a measured
 * roof colour, a land-cover colour) is modulated by the material's texture, with metre-based
 * UVs, so the same material looks the same size on every object. Detail fades out with distance
 * (35–155 m) so nothing flickers in motion.
 *
 * In Node (tests, pack) the kit is built without textures: same interface, plain colours.
 */
import * as THREE from 'three';
import type { Catalogue, Entry } from './catalogue.ts';
import { isId } from './ids.ts';
import { rng, seedFor } from './random.ts';

export type Projection = 'box' | 'top' | 'uv';

export interface SurfaceOptions {
  /** Base colour: hex string, a palette ID (picked by `seed`), or a THREE.Color. */
  tint?: string | THREE.Color;
  /** Seed for picking from a palette. */
  seed?: number;
  /** box: by face direction (walls, rocks); top: horizontal (ground, roads); uv: mesh UVs (trims). */
  projection?: Projection;
  /** Multiplies the material's repeat size. */
  scale?: number;
  side?: THREE.Side;
  roughness?: number;
  metalness?: number;
  transparent?: boolean;
  opacity?: number;
  /** Strength of the normal map, 0–1.5. */
  relief?: number;
  /** Extra emissive colour (lamps, lit windows). */
  emissive?: string;
  /** Road surface shading (wheel paths, patches, cracks, edge dust, joints): see ROAD_GLSL. */
  road?: RoadLook;
  /** Worn paint (markings): share of the paint worn off, 0–1. Plain materials only. */
  worn?: number;
}

/**
 * What the road shader draws on a road surface (from the `road-surface` entry's `shading`,
 * generators/roads/common.ts `roadLook`). Lateral effects (wheel paths, patches, edge dust, a
 * ragged edge) need the band's lateral coordinate in `uv` (generators/roads/common.ts
 * `Sheet.band(…, lateral)`); without it only the world-space effects are drawn.
 */
export interface RoadLook {
  /** 0 asphalt, 1 paving (setts, cobbles, pavers), 2 unbound (gravel, dirt), 3 concrete. */
  kind: number;
  /** Darkened, polished wheel paths, 0–1. */
  wear: number;
  /** Macro variation, oil in the lane centres, 0–1. */
  age: number;
  /** Dust and grime towards the edges, 0–1. */
  dust: number;
  /** Crack network density, 0–1. */
  cracks: number;
  /** Share of 7 m stretches with a repair patch, 0–1. */
  patches: number;
  /** Dirt in the joints of paving, 0–1. */
  joints: number;
  /** A crumbling edge onto the verge (roads without a kerb). */
  ragged: boolean;
}

/** Lateral coordinate in `uv.x` of a road band: k + f, k = half width in 5 cm, f ∈ [LAT_LO, LAT_HI] across. */
export const LAT_LO = 0.02;
export const LAT_HI = 0.98;

export interface MaterialKit {
  /** True when the texture library is loaded (browser); false in Node. */
  textured: boolean;
  /** Texture layer of a material, or -1 if it has no maps. */
  layer(materialId: string): number;
  /** A shaded material using a library material, tinted. `null` gives a plain colour. */
  surface(materialId: string | null, options?: SurfaceOptions): THREE.Material;
  /** A plain colour material (far levels of detail, glass, paint). */
  plain(color: string | THREE.Color, options?: Omit<SurfaceOptions, 'tint' | 'projection' | 'scale' | 'relief'>): THREE.Material;
  /** A colour from a palette ID (picked by seed), a hex string or a list of hex strings. */
  colour(value: string | string[] | THREE.Color | undefined, seed?: number, fallback?: string): THREE.Color;
  /** Uniforms shared by all library materials (for generators writing their own shaders). */
  uniforms: Record<string, THREE.IUniform>;
  dispose(): void;
}

export interface MaterialMaps {
  base: string;
  normal: string;
  roughness: string;
}

/** Textures as decoded pixel data, 256 × 256 RGBA per material. */
export interface DecodedLibrary {
  size: number;
  ids: string[];
  /** RGB relative colour, A roughness; one layer per id. */
  colour: Uint8Array;
  /** RGB tangent normal encoded 0.5 + 0.5·n, A unused. */
  normal: Uint8Array;
}

const SHADER_HEAD = /* glsl */ `
uniform highp sampler2DArray oswColour;
uniform highp sampler2DArray oswNormal;
varying vec3 oswWorld;
varying vec3 oswWorldNormal;
vec3 oswDetail = vec3(0., 0., 1.);
float oswRough = -1.;
float oswRoughAdd = 0.;
vec2 oswUv = vec2(0.);
vec2 oswProject(int mode, vec3 p, vec3 n, vec2 uv) {
  if (mode == 2) return uv;
  if (mode == 1) return p.xz;
  vec3 a = abs(n);
  if (a.y > a.x && a.y > a.z) return p.xz;
  return a.x > a.z ? vec2(p.z, p.y) : vec2(p.x, p.y);
}
float oswLum = .75;
vec3 oswFinish(vec3 albedo, float layer, vec2 p, float relief) {
  oswUv = p;
  vec4 c = texture(oswColour, vec3(p, layer));
  vec3 n = texture(oswNormal, vec3(p, layer)).xyz * 2. - 1.;
  float near = 1. - smoothstep(35., 155., length(vViewPosition));
  oswDetail = vec3(n.xy * near * relief, max(.35, n.z));
  oswRough = c.a;
  oswLum = dot(c.rgb, vec3(.2126, .7152, .0722));
  return albedo * mix(vec3(1.), pow(c.rgb / .75, vec3(1.65)), near);
}
`;

/** Value noise for the road and paint shaders (world metres). */
const NOISE_GLSL = /* glsl */ `
float oswRH(vec2 p) {
  uvec2 q = uvec2(ivec2(floor(p)) + 1048576);
  uint h = (q.x * 1597334677u) ^ (q.y * 3812015801u);
  h = (h ^ (h >> 15)) * 2246822519u;
  h ^= h >> 13;
  return float(h) * (1. / 4294967296.);
}
float oswRN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(oswRH(i), oswRH(i + vec2(1, 0)), f.x), mix(oswRH(i + vec2(0, 1)), oswRH(i + 1.), f.x), f.y);
}
`;

/**
 * The road shader, on top of the library material (the colour is already tinted and textured):
 * - macro variation in world space (5, 17 and 1.3 m noise), stronger with age;
 * - by the lateral coordinate (uv): darkened, polished wheel paths in each lane (asphalt; lighter,
 *   compacted ruts on gravel; polished tops on setts), oil in the lane centres, repair patches
 *   across part of the road with a dark seam, dust and grime towards the edges over a ragged line,
 *   and (roads without a kerb) a crumbling edge that lets the verge show through;
 * - a crack network (cellular noise) in patches, fading where a pixel covers more than 5 cm;
 * - dirt in the joints of paving (the dark texels of the material).
 */
const ROAD_GLSL = /* glsl */ `
uniform vec4 oswRoadA; // wear, age, dust, kind
uniform vec4 oswRoadB; // cracks, patches, joints, ragged
vec2 oswCell(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8., d2 = 8.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = vec2(oswRH(i + g + 3.1), oswRH(i + g + 17.7));
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return vec2(d1, d2);
}
vec3 oswRoad(vec3 albedo, vec3 wp, vec2 lat) {
  float kind = oswRoadA.w;
  vec2 p = wp.xz;
  float fp = max(length(dFdx(p)), length(dFdy(p)));
  float m = .55 * oswRN(p / 5.3) + .3 * oswRN(p / 17. + 7.1) + .15 * oswRN(p / 1.3 + 3.3) - .5;
  albedo *= 1. + m * (.3 + .3 * oswRoadA.y);
  // A faint warm or cold cast per stretch: aggregate and bitumen differ from place to place.
  albedo *= 1. + (oswRN(p / 31. + 11.) - .5) * vec3(.06, .02, -.05);
  if (kind > .5 && kind < 1.5) albedo = mix(albedo, albedo * vec3(.5, .5, .44), oswRoadB.z * (1. - smoothstep(.42, .62, oswLum)));
  float k = floor(lat.x);
  if (k > .5) {
    float hw = k / 20.;
    float off = ((fract(lat.x) - ${LAT_LO}) / ${(LAT_HI - LAT_LO).toFixed(2)} * 2. - 1.) * hw;
    float s = lat.y;
    float edge = hw - abs(off);
    float lc = hw >= 2.8 ? sign(off) * hw * .5 : 0.;
    float dl = abs(off - lc);
    float ruts = exp(-pow((dl - .85) / .3, 2.)) * (.7 + .3 * oswRN(vec2(s / 4., off)));
    float mid = exp(-pow(dl / .28, 2.)) * smoothstep(.35, .75, oswRN(vec2(s / 3.5, lc + 4.)));
    if (kind < .5 || kind > 2.5) {
      albedo *= 1. - .4 * oswRoadA.x * ruts;
      oswRoughAdd -= .25 * oswRoadA.x * ruts;
      albedo *= 1. - .25 * oswRoadA.y * mid;
    } else if (kind > 1.5) {
      albedo *= 1. + .14 * ruts - .1 * mid;
      oswRoughAdd -= .1 * ruts;
    } else {
      albedo *= 1. + .08 * oswRoadA.x * ruts;
      oswRoughAdd -= .14 * oswRoadA.x * ruts;
    }
    if (oswRoadB.y > 0.) {
      float cell = floor(s / 7.);
      float h = oswRH(vec2(cell, k + 13.));
      if (h < oswRoadB.y) {
        float sl = s - cell * 7.;
        float a0 = fract(h * 13.7) * 2.5, a1 = min(6.9, a0 + 1.2 + fract(h * 7.3) * 4.);
        float pc = (fract(h * 29.1) * 2. - 1.) * hw * .6, pe = hw * (.35 + .5 * fract(h * 3.1));
        float o0 = pc - pe, o1 = pc + pe;
        float inP = step(a0, sl) * step(sl, a1) * step(o0, off) * step(off, o1);
        float d = min(min(sl - a0, a1 - sl), min(off - o0, o1 - off));
        albedo *= mix(1., .7 + .12 * fract(h * 91.), inP);
        albedo *= 1. - .45 * inP * (1. - smoothstep(0., .035 + fp, d));
        oswRoughAdd -= .06 * inP;
      }
    }
    float rag = .7 * oswRN(vec2(s * 1.3, sign(off) * 5.)) + .3 * oswRN(vec2(s * 5.1, sign(off) * 9.)) - .5;
    float e2 = edge + rag * .3;
    float ed = 1. - smoothstep(0., .45 + .7 * oswRoadA.z, e2);
    vec3 dust = vec3(.2, .17, .13) * (.7 + .6 * oswRN(p * 2.3));
    albedo = mix(albedo, dust, ed * (.3 + .55 * oswRoadA.z));
    albedo *= 1. - .4 * oswRoadA.z * (1. - smoothstep(0., .16, e2));
    if (oswRoadB.w > .5 && edge < .2 && e2 - .17 < 0.) discard;
  }
  if (oswRoadB.x > 0. && fp < .06) {
    vec2 c = oswCell(p / 1.6);
    float line = 1. - smoothstep(0., .025 + fp * .8, c.y - c.x);
    float mask = smoothstep(1. - oswRoadB.x, 1.2 - oswRoadB.x, oswRN(p / 5. + 2.));
    albedo *= 1. - .55 * line * mask * (1. - smoothstep(.02, .06, fp));
  }
  return albedo;
}
`;

/** Worn markings: the paint is gone in patches (the road shows through) and dirty elsewhere. */
const PAINT_GLSL = /* glsl */ `
uniform float oswPaintWear;
varying vec3 oswWorld;
`;

const SHADER_NORMAL = /* glsl */ `
{
  vec3 vx = dFdx(-vViewPosition), vy = dFdy(-vViewPosition);
  vec2 tx = dFdx(oswUv), ty = dFdy(oswUv);
  vec3 px = cross(vy, normal), py = cross(normal, vx);
  vec3 t = px * tx.x + py * ty.x, b = px * tx.y + py * ty.y;
  float m = max(dot(t, t), dot(b, b));
  if (m > 1.e-13) normal = normalize(normal * oswDetail.z + (t * oswDetail.x + b * oswDetail.y) * inversesqrt(m));
  if (oswRough >= 0.) roughnessFactor = clamp(oswRough * oswRoughScale + oswRoughAdd, .05, 1.);
}
`;

const VERTEX_WORLD = /* glsl */ `
#include <project_vertex>
{
  vec4 w = vec4(transformed, 1.);
  vec3 wn = objectNormal;
  #ifdef USE_INSTANCING
  w = instanceMatrix * w;
  wn = mat3(instanceMatrix) * wn;
  #endif
  oswWorld = (modelMatrix * w).xyz;
  oswWorldNormal = normalize(mat3(modelMatrix) * wn);
}
`;

function paletteColours(entry: Entry): string[] {
  if (Array.isArray(entry.colours)) return entry.colours as string[];
  if (entry.named && typeof entry.named === 'object') return Object.values(entry.named as Record<string, string>);
  return [];
}

/**
 * Builds the kit. Pass decoded textures in the browser; leave out in Node.
 */
export function createMaterialKit(catalogue: Catalogue, library?: DecodedLibrary): MaterialKit {
  const layers = new Map<string, number>();
  library?.ids.forEach((id, i) => layers.set(id, i));
  const uniforms: Record<string, THREE.IUniform> = {};
  const textures: THREE.Texture[] = [];
  if (library) {
    const make = (data: Uint8Array) => {
      const t = new THREE.DataArrayTexture(data, library.size, library.size, library.ids.length);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.anisotropy = 4;
      t.needsUpdate = true;
      textures.push(t);
      return t;
    };
    uniforms.oswColour = { value: make(library.colour) };
    uniforms.oswNormal = { value: make(library.normal) };
  }

  const cache = new Map<string, THREE.Material>();

  const colour: MaterialKit['colour'] = (value, seed = 0, fallback = '#9a9a9a') => {
    if (value instanceof THREE.Color) return value.clone();
    if (Array.isArray(value)) return new THREE.Color(value.length ? rng(seed).pick(value) : fallback);
    if (typeof value === 'string') {
      if (isId(value)) {
        const entry = catalogue.entries.get(value);
        const list = entry ? paletteColours(entry) : [];
        return new THREE.Color(list.length ? rng(seedFor(seed, value)).pick(list) : fallback);
      }
      return new THREE.Color(value);
    }
    return new THREE.Color(fallback);
  };

  const plain: MaterialKit['plain'] = (color, options = {}) => {
    const c = colour(color);
    const key = `plain|${c.getHexString()}|${options.side ?? 0}|${options.roughness ?? ''}|${options.metalness ?? ''}|${options.opacity ?? ''}|${options.emissive ?? ''}|${options.worn ?? ''}`;
    let m = cache.get(key);
    if (!m) {
      const worn = options.worn ?? 0;
      m = new THREE.MeshStandardMaterial({
        color: c,
        roughness: options.roughness ?? 0.85,
        metalness: options.metalness ?? 0,
        side: options.side ?? THREE.FrontSide,
        transparent: options.transparent ?? (options.opacity !== undefined && options.opacity < 1),
        opacity: options.opacity ?? 1,
        emissive: options.emissive ? new THREE.Color(options.emissive) : new THREE.Color(0),
      });
      if (worn > 0 && library) {
        m.customProgramCacheKey = () => 'osw:paint';
        m.onBeforeCompile = (shader) => {
          shader.uniforms.oswPaintWear = { value: worn };
          shader.vertexShader = 'varying vec3 oswWorld;\nvarying vec3 oswWorldNormal;\n' + shader.vertexShader.replace('#include <project_vertex>', VERTEX_WORLD);
          shader.fragmentShader =
            PAINT_GLSL +
            NOISE_GLSL +
            shader.fragmentShader.replace(
              '#include <color_fragment>',
              `#include <color_fragment>
{
  vec2 p = oswWorld.xz;
  float n = .55 * oswRN(p * 1.7) + .3 * oswRN(p * 6.1 + 3.) + .15 * oswRN(p * 23. + 9.);
  float w = oswPaintWear * (.5 + oswRN(p / 7.));
  if (n < w * .6) discard;
  diffuseColor.rgb *= 1. - oswPaintWear * (.35 * smoothstep(.2, .8, oswRN(p * .9)) + .25 * (1. - smoothstep(w * .6, w * .6 + .15, n)));
}`,
            );
        };
      }
      // Same material but for the colour: lets a consumer share one material with vertex colours.
      m.userData.oswBase = key.replace(`|${c.getHexString()}|`, '||');
      cache.set(key, m);
    }
    return m;
  };

  const surface: MaterialKit['surface'] = (materialId, options = {}) => {
    if (!materialId) return plain(colour(options.tint, options.seed), options);
    const entry = catalogue.entries.get(materialId);
    const isTrim = entry?.kind === 'trim';
    const tint = options.tint !== undefined ? colour(options.tint, options.seed) : isTrim ? new THREE.Color().setRGB(0.56, 0.56, 0.56, THREE.LinearSRGBColorSpace) : colour((entry?.colour as string) ?? undefined, options.seed);
    const projection: Projection = options.projection ?? (isTrim ? 'uv' : 'box');
    const repeat = (Number(entry?.repeatMetres) || 1) * (options.scale ?? 1);
    const roughMean = Number(entry?.roughnessMean) || 0.85;
    const layer = layers.get(materialId) ?? -1;
    const key = `s|${materialId}|${tint.getHexString()}|${projection}|${repeat}|${options.side ?? 0}|${options.roughness ?? ''}|${options.metalness ?? ''}|${options.opacity ?? ''}|${options.relief ?? ''}|${options.emissive ?? ''}|${options.road ? JSON.stringify(options.road) : ''}`;
    let m = cache.get(key);
    if (m) return m;
    const road = options.road;
    const mat = new THREE.MeshStandardMaterial({
      color: tint,
      roughness: options.roughness ?? roughMean,
      metalness: options.metalness ?? (Number(entry?.metalness) || 0),
      side: options.side ?? THREE.FrontSide,
      transparent: options.transparent ?? (options.opacity !== undefined && options.opacity < 1),
      opacity: options.opacity ?? 1,
      emissive: options.emissive ? new THREE.Color(options.emissive) : new THREE.Color(0),
    });
    if (library && layer >= 0) {
      const mode = projection === 'uv' ? 2 : projection === 'top' ? 1 : 0;
      const relief = options.relief ?? 1;
      const roughScale = options.roughness !== undefined ? options.roughness / roughMean : 1;
      if (mode === 2 || road) mat.defines = { ...(mat.defines ?? {}), USE_UV: '' };
      mat.customProgramCacheKey = () => `osw:${mode}${isTrim ? ':trim' : ''}${road ? ':road' : ''}`;
      mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms, {
          oswLayer: { value: layer },
          oswRepeat: { value: isTrim ? 1 : 1 / repeat },
          oswRelief: { value: relief },
          oswRoughScale: { value: roughScale },
        });
        if (road) {
          shader.uniforms.oswRoadA = { value: new THREE.Vector4(road.wear, road.age, road.dust, road.kind) };
          shader.uniforms.oswRoadB = { value: new THREE.Vector4(road.cracks, road.patches, road.joints, road.ragged ? 1 : 0) };
        }
        shader.vertexShader = 'varying vec3 oswWorld;\nvarying vec3 oswWorldNormal;\n' + shader.vertexShader.replace('#include <project_vertex>', VERTEX_WORLD);
        shader.fragmentShader =
          'uniform float oswLayer, oswRepeat, oswRelief, oswRoughScale;\n' +
          shader.fragmentShader
            .replace('#include <common>', '#include <common>\n' + SHADER_HEAD + (road ? NOISE_GLSL + ROAD_GLSL : ''))
            .replace(
              '#include <color_fragment>',
              `#include <color_fragment>\n{ vec2 p = oswProject(${mode}, oswWorld, oswWorldNormal, ${mode === 2 ? 'vUv' : 'vec2(0.)'}) * oswRepeat;\n${isTrim ? 'p = clamp(p, vec2(.009), vec2(.991));' : ''}\n diffuseColor.rgb = oswFinish(diffuseColor.rgb, oswLayer, p, oswRelief);${road ? '\n diffuseColor.rgb = oswRoad(diffuseColor.rgb, oswWorld, vUv);' : ''} }`,
            )
            .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + SHADER_NORMAL);
      };
    }
    mat.userData.oswBase = key.replace(`|${tint.getHexString()}|`, '||');
    cache.set(key, mat);
    return mat;
  };

  return {
    textured: !!library,
    layer: (id) => layers.get(id) ?? -1,
    surface,
    plain,
    colour,
    uniforms,
    dispose() {
      for (const m of cache.values()) m.dispose();
      cache.clear();
      for (const t of textures) t.dispose();
    },
  };
}

/** Material IDs that have maps, in a stable order (the texture layer order). */
export function libraryIds(catalogue: Catalogue): string[] {
  return catalogue
    .list('materials')
    .filter((e) => (e.kind === 'material' || e.kind === 'trim') && e.maps)
    .map((e) => e.id)
    .sort();
}
