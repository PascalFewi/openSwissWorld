/**
 * Renderer, light and sky of the Explorer. The light comes from a sky entry (summer afternoon by
 * default): sun, ambient, haze and the sky dome.
 *
 * World light (default; explorer/light/): the sun is shaded by the area's terrain everywhere
 * (terrain-light.ts: a sun-shadow height baked from the height grid), the indirect light comes
 * from the sky dome itself (sky-env.ts: prefiltered cube map, a ground bounce below the
 * horizon) and is reduced where the terrain hides the sky, the haze thins with height and
 * brightens towards the sun (hook.ts). The sky entry's ambient was tuned for a scene without
 * any sky occlusion; here the sky gives SKY_SHARE of it, so sunlit and shaded sides differ as
 * outdoors (about 2.5–3 : 1 on open ground instead of 2 : 1, more in valleys and streets), and
 * the exposure makes up for the darker shade.
 *
 * The tone curve is Neutral's with a smaller toe (TONE_GLSL), so shade stays grey, not navy.
 *
 * `#light=old` keeps the earlier look for comparison: Neutral tone mapping, PCF shadows, GPT's
 * small equirectangular sky for irradiance at 0.24, hemisphere light, linear fog, the same
 * settings as the viewer's stage (viewer/stage.ts, the catalogue showroom, which keeps them).
 *
 * Quality (`#quality=low|medium|high`, key L cycles): low draws at device pixel ratio 1 with a
 * 2048 sun shadow map, medium (default) at up to 2× with 4096 (as before), high replaces the
 * sun by a cascaded one (three's SunLight: two 2048² cascades fitted to the view up to 1.6 km,
 * so trees and houses cast sharp shadows across the whole area). The world light itself is on
 * at every level. The single shadow map follows the point the camera looks at.
 */
import * as THREE from 'three';
import type { Environment } from '../core/generator.ts';
import { SunLight } from 'three/examples/jsm/lights/SunLight.js';
import { legacyLight, lightUniforms } from './light/hook.ts';
import { skyLight } from './light/sky-env.ts';
import { TerrainLight } from './light/terrain-light.ts';
import type { Heightfield } from './terrain.ts';
import type { Placement } from '../world/format.ts';

const DEG = Math.PI / 180;

export const DEFAULT_ENVIRONMENT: Environment = {
  sun: { elevationDeg: 42, azimuthDeg: 225, color: '#fff1dc', intensity: 2.6 },
  ambient: { sky: '#c9deef', ground: '#8d8a72', intensity: 1.1 },
  fog: { color: '#cbdce6', near: 400, far: 6000 },
  exposure: 1,
};

/** Reach of the cascaded sun shadows of the high setting, m from the camera. */
const CSM_FAR = 1600;
/** Share of the sky entry's ambient irradiance the sky dome gives (world light). */
const SKY_SHARE = 0.75;
/** Exposure on top of the entry's, for the darker shade of the world light. */
const EXPOSURE_GAIN = 1.15;
/** Haze: extinction so that the entry's fog distance takes away 1 âˆ’ e^-HAZE_DEPTH of the view. */
const HAZE_DEPTH = 1.1;
/** Scale height of the haze above the area's lowest point, m. */
const HAZE_HEIGHT = 1400;
/** Mean ground albedo (linear) for the bounce below the horizon: meadow, forest, rock. */
const GROUND_ALBEDO = new THREE.Color(0.11, 0.12, 0.08);
/**
 * Mean albedo (linear) of what hides the sky from a point in a street, a valley or under trees:
 * plastered and stone façades, rock, slopes; light and a little warm. Its bounce fills the hidden
 * part of the sky (explorer/light/hook.ts `oswBounce`).
 */
const SURROUND_ALBEDO = new THREE.Color(0.27, 0.25, 0.22);
/** Irradiance of those surroundings: this share of the sun (part of them lit, at an angle) and of the sky. */
const SURROUND_SUN = 0.55;
const SURROUND_SKY = 0.5;

/**
 * Tone curve of the world light: Khronos PBR Neutral (three's NeutralToneMapping) with a smaller
 * toe. Neutral first subtracts up to 0.04 (linear) from every channel, quadratically below 0.08:
 * made for albedo under unit light, it crushes shade, which outdoors lies at 0.01–0.08, and it
 * saturates it (the same amount off every channel turns a slightly cool dark grey navy). Here
 * the offset is 0.01, quadratic below 0.02; the shoulder is Neutral's.
 */
const TONE_GLSL = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  const float StartCompression = 0.8 - 0.01;
  const float Desaturation = 0.15;
  color *= toneMappingExposure;
  float x = min( color.r, min( color.g, color.b ) );
  color -= x < 0.02 ? x - 25. * x * x : 0.01;
  float peak = max( color.r, max( color.g, color.b ) );
  if ( peak < StartCompression ) return color;
  float d = 1. - StartCompression;
  float newPeak = 1. - d * d / ( peak + d - StartCompression );
  color *= newPeak / peak;
  float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );
  return mix( color, vec3( newPeak ), g );
}`;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', TONE_GLSL);

export type Quality = 'low' | 'medium' | 'high';
const QUALITIES: Quality[] = ['low', 'medium', 'high'];

/** GPT's low-resolution sky for irradiance and reflections (as in viewer/stage.ts). */
function gradientSky(): THREE.DataTexture {
  const w = 128, h = 64, p = new Uint8Array(w * h * 4);
  const ground = new THREE.Color(0x978d72), horizon = new THREE.Color(0xddebf3), zenith = new THREE.Color(0x5287c1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const alt = Math.sin(((y + 0.5) / h - 0.5) * Math.PI);
    const c = alt < 0 ? ground : horizon.clone().lerp(zenith, Math.sqrt(alt));
    p.set([255 * c.r, 255 * c.g, 255 * c.b, 255], 4 * (x + w * y));
  }
  const env = new THREE.DataTexture(p, w, h);
  env.mapping = THREE.EquirectangularReflectionMapping;
  env.needsUpdate = true;
  return env;
}

export class ExplorerScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.3, 40000);
  readonly sun = new THREE.DirectionalLight();
  readonly hemi = new THREE.HemisphereLight();
  /** Earlier light (`#light=old`): no world light. */
  readonly legacy = legacyLight;
  quality: Quality;
  private sunDir = new THREE.Vector3(0, 1, 0);
  private backdrop: THREE.Object3D | null = null;
  private envTexture: THREE.Texture | null = null;
  private terrainLight: TerrainLight | null = null;
  private bakedSun = new THREE.Vector3();
  /** The cascaded sun of the high setting (replaces `sun` while shown). */
  private csm: SunLight | null = null;
  environment: Environment = DEFAULT_ENVIRONMENT;
  /** Fog distances scale with the area: the sky's haze is made for a valley, not a 2 km tile. */
  fogScale = 1;
  private host: HTMLElement;

  constructor(host: HTMLElement) {
    this.host = host;
    const q = new URLSearchParams(location.hash.slice(1)).get('quality') as Quality | null;
    this.quality = q && QUALITIES.includes(q) ? q : 'medium';
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, logarithmicDepthBuffer: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.info.autoReset = false;
    host.append(this.renderer.domElement);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.05;
    const cam = this.sun.shadow.camera;
    cam.left = -180; cam.right = 180; cam.top = 180; cam.bottom = -180;
    cam.near = 1; cam.far = 2000;
    // The scene never moves: with its matrix auto-updated, three would force every world
    // matrix below it to be recomputed each frame (see objects.ts `freeze`).
    this.scene.matrixAutoUpdate = false;
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.scene.environment = gradientSky();
    this.scene.environmentIntensity = 0.24;
    this.applyQuality();
    this.applyEnvironment(DEFAULT_ENVIRONMENT);
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyL' || (e.target as HTMLElement).closest('input, select, textarea')) return;
      this.setQuality(QUALITIES[(QUALITIES.indexOf(this.quality) + 1) % QUALITIES.length]!);
    });
  }

  setQuality(q: Quality): void {
    this.quality = q;
    this.applyQuality();
    this.resize();
  }

  private applyQuality(): void {
    const q = this.legacy ? 'medium' : this.quality;
    this.renderer.setPixelRatio(q === 'low' ? 1 : Math.min(2, window.devicePixelRatio));
    const size = q === 'low' ? 2048 : 4096;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    // High: the sun as a cascaded light (two 2048² cascades fitted to the view up to CSM_FAR m).
    const cascaded = q === 'high';
    if (cascaded && !this.csm) {
      this.csm = new SunLight();
      this.csm.castShadow = true;
      this.csm.shadow.mapSize.set(2048, 2048);
      this.csm.shadow.bias = -0.0003;
      this.csm.shadow.normalBias = 0.05;
      this.csm.shadow.camera.far = CSM_FAR;
      this.scene.add(this.csm);
    }
    if (this.csm) this.csm.visible = cascaded;
    this.sun.visible = !cascaded;
    this.syncCascaded();
  }

  private syncCascaded(): void {
    if (!this.csm) return;
    this.csm.color.copy(this.sun.color);
    this.csm.intensity = this.sun.intensity;
    this.csm.position.copy(this.sunDir);
    this.csm.updateMatrixWorld();
  }

  resize(): void {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  applyEnvironment(env: Environment | null): void {
    const e = env ?? DEFAULT_ENVIRONMENT;
    this.environment = e;
    const el = e.sun.elevationDeg * DEG, az = e.sun.azimuthDeg * DEG;
    // Azimuth from north (âˆ’z), clockwise towards east (+x).
    this.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    this.sun.color.set(e.sun.color);
    this.sun.intensity = e.sun.intensity;
    this.hemi.color.set(e.ambient.sky);
    this.hemi.groundColor.set(e.ambient.ground);
    this.hemi.intensity = e.ambient.intensity;
    this.scene.fog = e.fog ? new THREE.Fog(e.fog.color, e.fog.near * this.fogScale, e.fog.far * this.fogScale) : null;
    this.scene.background = new THREE.Color(e.fog?.color ?? '#cbdce6');
    this.renderer.toneMappingExposure = e.exposure ?? 1;
    if (this.backdrop) this.scene.remove(this.backdrop);
    this.backdrop = e.backdrop ?? null;
    if (this.backdrop) this.scene.add(this.backdrop);
    if (!this.legacy) this.applyWorldLight(e);
    this.syncCascaded();
  }

  /** The world light for the current environment (see the file comment). */
  private applyWorldLight(e: Environment): void {
    const sky = skyLight(this.renderer, e, this.sunDir, SKY_SHARE, GROUND_ALBEDO);
    this.envTexture?.dispose();
    this.envTexture = sky.texture;
    this.scene.environment = sky.texture;
    this.scene.environmentIntensity = sky.intensity;
    this.hemi.intensity = 0;
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.toneMappingExposure = (e.exposure ?? 1) * EXPOSURE_GAIN;
    const u = lightUniforms;
    u.oswLightOn.value = 1;
    u.oswSunDir.value.copy(this.sunDir);
    u.oswHazeSun.value.set(e.sun.color).multiplyScalar(0.55 * Math.min(1, e.sun.intensity / 2.5));
    // Bounce of the lit surroundings: albedo × (sun on part of them + sky on a wall).
    const amb = new THREE.Color(e.ambient.sky);
    const skyE = SKY_SHARE * e.ambient.intensity * (0.2126 * amb.r + 0.7152 * amb.g + 0.0722 * amb.b);
    const sunE = SURROUND_SUN * e.sun.intensity * Math.min(1, 2 * Math.max(0, this.sunDir.y));
    u.oswBounce.value.set(e.sun.color).multiplyScalar(sunE).add(new THREE.Color(1, 1, 1).multiplyScalar(SURROUND_SKY * skyE)).multiply(SURROUND_ALBEDO);
    const far = (e.fog?.far ?? 6000) * this.fogScale, near = (e.fog?.near ?? 400) * this.fogScale;
    u.oswHaze.value.set(HAZE_DEPTH / far, 1 / HAZE_HEIGHT, u.oswHaze.value.z, near);
    this.bakeSun();
  }

  /** Area terrain for the world light (null: none). */
  setTerrain(field: Heightfield | null, placements: Placement[] = []): void {
    this.terrainLight?.dispose();
    this.terrainLight = null;
    const u = lightUniforms;
    if (!field || this.legacy) {
      u.oswTerrainMix.value.set(0, 0);
      return;
    }
    this.terrainLight = new TerrainLight(field);
    this.terrainLight.setObjects(placements);
    let low = Infinity;
    for (const v of field.h) low = Math.min(low, v);
    u.oswHaze.value.z = low;
    u.oswTerrainLight.value = this.terrainLight.texture;
    u.oswTerrainGrid.value.copy(this.terrainLight.grid());
    u.oswTerrainMix.value.set(1, 1);
    this.bakedSun.set(0, 0, 0);
    this.bakeSun();
  }

  /** The world light's shared uniforms (tests and A/B comparisons). */
  get light(): typeof lightUniforms {
    return lightUniforms;
  }

  /** Terrain light timings of the last bake (ms), for the HUD and tests. */
  get terrainBakeMs(): { shadow: number; sky: number } | null {
    return this.terrainLight?.bakeMs ?? null;
  }

  private bakeSun(): void {
    if (!this.terrainLight || this.bakedSun.distanceToSquared(this.sunDir) < 1e-8) return;
    this.terrainLight.bakeShadow(this.sunDir);
    this.bakedSun.copy(this.sunDir);
  }

  /** Keeps the shadow map around `focus`, sized for the camera's distance to it. */
  followShadow(focus: THREE.Vector3, distance: number): void {
    const r = THREE.MathUtils.clamp(distance * 0.9, 60, 450);
    const cam = this.sun.shadow.camera;
    if (Math.abs(cam.right - r) > r * 0.15) {
      cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r;
      cam.updateProjectionMatrix();
    }
    // Snap to shadow texels so shadows do not swim while flying.
    const texel = (2 * r) / this.sun.shadow.mapSize.x;
    const f = new THREE.Vector3(Math.round(focus.x / texel) * texel, Math.round(focus.y / texel) * texel, Math.round(focus.z / texel) * texel);
    this.sun.target.position.copy(f);
    this.sun.position.copy(f).addScaledVector(this.sunDir, 900);
    this.sun.target.updateMatrixWorld();
    // The objects' baked shadows take over where the shadow map ends.
    if (this.csm?.visible) lightUniforms.oswShadowArea.value.set(this.camera.position.x, this.camera.position.z, CSM_FAR);
    else lightUniforms.oswShadowArea.value.set(f.x, f.z, r);
  }

  render(): void {
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
  }
}
