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
}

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
vec2 oswUv = vec2(0.);
vec2 oswProject(int mode, vec3 p, vec3 n, vec2 uv) {
  if (mode == 2) return uv;
  if (mode == 1) return p.xz;
  vec3 a = abs(n);
  if (a.y > a.x && a.y > a.z) return p.xz;
  return a.x > a.z ? vec2(p.z, p.y) : vec2(p.x, p.y);
}
vec3 oswFinish(vec3 albedo, float layer, vec2 p, float relief) {
  oswUv = p;
  vec4 c = texture(oswColour, vec3(p, layer));
  vec3 n = texture(oswNormal, vec3(p, layer)).xyz * 2. - 1.;
  float near = 1. - smoothstep(35., 155., length(vViewPosition));
  oswDetail = vec3(n.xy * near * relief, max(.35, n.z));
  oswRough = c.a;
  return albedo * mix(vec3(1.), pow(c.rgb / .75, vec3(1.65)), near);
}
`;

const SHADER_NORMAL = /* glsl */ `
{
  vec3 vx = dFdx(-vViewPosition), vy = dFdy(-vViewPosition);
  vec2 tx = dFdx(oswUv), ty = dFdy(oswUv);
  vec3 px = cross(vy, normal), py = cross(normal, vx);
  vec3 t = px * tx.x + py * ty.x, b = px * tx.y + py * ty.y;
  float m = max(dot(t, t), dot(b, b));
  if (m > 1.e-13) normal = normalize(normal * oswDetail.z + (t * oswDetail.x + b * oswDetail.y) * inversesqrt(m));
  if (oswRough >= 0.) roughnessFactor = clamp(oswRough * oswRoughScale, .05, 1.);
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
    const key = `plain|${c.getHexString()}|${options.side ?? 0}|${options.roughness ?? ''}|${options.metalness ?? ''}|${options.opacity ?? ''}|${options.emissive ?? ''}`;
    let m = cache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: c,
        roughness: options.roughness ?? 0.85,
        metalness: options.metalness ?? 0,
        side: options.side ?? THREE.FrontSide,
        transparent: options.transparent ?? (options.opacity !== undefined && options.opacity < 1),
        opacity: options.opacity ?? 1,
        emissive: options.emissive ? new THREE.Color(options.emissive) : new THREE.Color(0),
      });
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
    const key = `s|${materialId}|${tint.getHexString()}|${projection}|${repeat}|${options.side ?? 0}|${options.roughness ?? ''}|${options.metalness ?? ''}|${options.opacity ?? ''}|${options.relief ?? ''}|${options.emissive ?? ''}`;
    let m = cache.get(key);
    if (m) return m;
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
      if (mode === 2) mat.defines = { ...(mat.defines ?? {}), USE_UV: '' };
      mat.customProgramCacheKey = () => `osw:${mode}`;
      mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms, {
          oswLayer: { value: layer },
          oswRepeat: { value: isTrim ? 1 : 1 / repeat },
          oswRelief: { value: relief },
          oswRoughScale: { value: roughScale },
        });
        shader.vertexShader = 'varying vec3 oswWorld;\nvarying vec3 oswWorldNormal;\n' + shader.vertexShader.replace('#include <project_vertex>', VERTEX_WORLD);
        shader.fragmentShader =
          'uniform float oswLayer, oswRepeat, oswRelief, oswRoughScale;\n' +
          shader.fragmentShader
            .replace('#include <common>', '#include <common>\n' + SHADER_HEAD)
            .replace(
              '#include <color_fragment>',
              `#include <color_fragment>\n{ vec2 p = oswProject(${mode}, oswWorld, oswWorldNormal, ${mode === 2 ? 'vUv' : 'vec2(0.)'}) * oswRepeat;\n${isTrim ? 'p = clamp(p, vec2(.009), vec2(.991));' : ''}\n diffuseColor.rgb = oswFinish(diffuseColor.rgb, oswLayer, p, oswRelief); }`,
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
