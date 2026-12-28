/**
 * Renderer, light and sky of the Explorer: the same settings as the viewer's stage
 * (viewer/stage.ts): Neutral tone mapping, PCF soft shadows, GPT's small equirectangular sky for
 * irradiance at 0.24, light and fog from a sky entry (summer afternoon by default). The shadow
 * camera follows the point the camera looks at.
 */
import * as THREE from 'three';
import type { Environment } from '../core/generator.ts';

const DEG = Math.PI / 180;

export const DEFAULT_ENVIRONMENT: Environment = {
  sun: { elevationDeg: 42, azimuthDeg: 225, color: '#fff1dc', intensity: 2.6 },
  ambient: { sky: '#c9deef', ground: '#8d8a72', intensity: 1.1 },
  fog: { color: '#cbdce6', near: 400, far: 6000 },
  exposure: 1,
};

/** GPT's low-resolution sky for irradiance and reflections (as in viewer/stage.ts). */
function skyLight(): THREE.DataTexture {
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
  private sunDir = new THREE.Vector3(0, 1, 0);
  private backdrop: THREE.Object3D | null = null;
  environment: Environment = DEFAULT_ENVIRONMENT;
  /** Fog distances scale with the area: the sky's haze is made for a valley, not a 2 km tile. */
  fogScale = 1;
  private host: HTMLElement;

  constructor(host: HTMLElement) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, logarithmicDepthBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.info.autoReset = false;
    host.append(this.renderer.domElement);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.05;
    const cam = this.sun.shadow.camera;
    cam.left = -180; cam.right = 180; cam.top = 180; cam.bottom = -180;
    cam.near = 1; cam.far = 2000;
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.scene.environment = skyLight();
    this.scene.environmentIntensity = 0.24;
    this.applyEnvironment(DEFAULT_ENVIRONMENT);
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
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
    // Azimuth from north (−z), clockwise towards east (+x).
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
  }

  render(): void {
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
  }
}
