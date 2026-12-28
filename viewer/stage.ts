/**
 * The 3D stage: renderer, camera and controls, light (from a sky entry or a neutral default),
 * ground, framing and frame statistics.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Built, Environment } from '../core/generator.ts';

export type View = 'orbit' | 'cyclist';

const DEG = Math.PI / 180;

const DEFAULT_ENVIRONMENT: Environment = {
  sun: { elevationDeg: 42, azimuthDeg: 225, color: '#fff1dc', intensity: 2.6 },
  ambient: { sky: '#c9deef', ground: '#8d8a72', intensity: 1.1 },
  fog: { color: '#cbdce6', near: 400, far: 6000 },
  exposure: 1,
};

/** GPT's low-resolution sky for irradiance and reflections (chapter 08 world/finishes.ts). */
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

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 30000);
  readonly controls: OrbitControls;
  private sun = new THREE.DirectionalLight();
  private sunDir = new THREE.Vector3(0, 1, 0);
  private hemi = new THREE.HemisphereLight();
  private content = new THREE.Group();
  private groundGroup = new THREE.Group();
  private backdrop: THREE.Object3D | null = null;
  private updates: Array<(t: number) => void> = [];
  private environment: Environment = DEFAULT_ENVIRONMENT;
  private clock = new THREE.Clock();
  private frames = 0;
  private lastFps = performance.now();
  fps = 0;
  view: View = 'orbit';
  onFrame: (() => void) | null = null;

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
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0002;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target, this.hemi, this.content, this.groundGroup);
    // GPT's sky irradiance: a small equirectangular sky (horizon #ddebf3 to zenith #5287c1 over
    // ground #978d72) at 0.24, which gives slate and metal roofs their cool reflections.
    this.scene.environment = skyLight();
    this.scene.environmentIntensity = 0.24;
    this.applyEnvironment(DEFAULT_ENVIRONMENT);
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  private resize(): void {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  /** Light and atmosphere from a sky entry, or the neutral default. */
  applyEnvironment(env: Environment | null): void {
    const e = env ?? DEFAULT_ENVIRONMENT;
    this.environment = e;
    const el = e.sun.elevationDeg * DEG, az = e.sun.azimuthDeg * DEG;
    // Azimuth from north (−z), clockwise towards east (+x).
    this.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 250);
    this.sun.color.set(e.sun.color);
    this.sun.intensity = e.sun.intensity;
    this.hemi.color.set(e.ambient.sky);
    this.hemi.groundColor.set(e.ambient.ground);
    this.hemi.intensity = e.ambient.intensity;
    this.scene.fog = e.fog ? new THREE.Fog(e.fog.color, e.fog.near, e.fog.far) : null;
    this.scene.background = new THREE.Color(e.fog?.color ?? '#cbdce6');
    this.renderer.toneMappingExposure = e.exposure ?? 1;
    if (this.backdrop) this.scene.remove(this.backdrop);
    this.backdrop = e.backdrop ?? null;
    if (this.backdrop) this.scene.add(this.backdrop);
  }

  /** Replaces the ground under the objects (a built surface, or none). */
  setGround(ground: THREE.Object3D | null): void {
    this.groundGroup.clear();
    if (ground) this.groundGroup.add(ground);
  }

  /** Shows built objects; returns the previous ones for disposal. */
  show(items: Built[]): void {
    this.content.clear();
    this.updates = [];
    for (const b of items) {
      this.content.add(b.object);
      if (b.update) this.updates.push(b.update);
      if (b.environment?.update) this.updates.push(b.environment.update);
    }
    if (this.environment.update) this.updates.push(this.environment.update);
  }

  get contentGroup(): THREE.Group {
    return this.content;
  }

  /** Points the camera at the content; size in metres. */
  frameContent(size?: { width: number; depth: number; height: number }): void {
    const box = new THREE.Box3().setFromObject(this.content);
    // Optional hints on a single built object (local coordinates): `focus` is the point to frame
    // (when showroom dressing makes the bounding box much larger than the type), `rider` an eye
    // and target for the cyclist view (e.g. on the test road beside a ground patch), `orbit` the
    // same for the initial orbit view.
    const only = this.content.children.length === 1 ? this.content.children[0]! : undefined;
    const hint = (only?.userData ?? {}) as { focus?: number[]; rider?: { eye: number[]; target: number[]; fov?: number }; orbit?: { eye: number[]; target: number[]; fov?: number } };
    const local = (v: number[]) => new THREE.Vector3(v[0], v[1], v[2]).add(only!.position);
    const centre = hint.focus ? local(hint.focus) : box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
    const extent = size ? Math.max(size.width, size.depth, size.height * 1.6) : box.isEmpty() ? 10 : box.getSize(new THREE.Vector3()).length() * 0.7;
    // Long, thin objects (track, fences, walls, galleries) seen three-quarter on need less distance
    // than their length suggests; frame them tighter, as GPT's studies did.
    const elongated = size !== undefined && Math.max(size.width, size.depth) > 3 * Math.max(1, Math.min(size.width, size.depth));
    const d = Math.max(3, extent * (elongated ? 0.8 : 1.25));
    const area = size && Math.max(size.width, size.depth) >= 12 && size.height < 0.25 * Math.max(size.width, size.depth);
    if (this.view === 'cyclist' && hint.rider) {
      this.camera.position.copy(local(hint.rider.eye));
      this.controls.target.copy(local(hint.rider.target));
    } else if (this.view === 'cyclist' && area) {
      // A flat area (field, square, lake): eye height beside its −x edge, near the +z end,
      // looking along it and turned about 20° towards it, as GPT's rider beside a ground study.
      const eye = new THREE.Vector3(centre.x - size.width / 2 - 3, 1.6, centre.z + size.depth / 2 - Math.min(6, size.depth * 0.2));
      this.camera.position.copy(eye);
      this.controls.target.set(eye.x + Math.sin(0.36) * 20, 1.2, eye.z - Math.cos(0.36) * 20);
    } else if (this.view !== 'cyclist' && hint.orbit) {
      this.camera.position.copy(local(hint.orbit.eye));
      this.controls.target.copy(local(hint.orbit.target));
    } else if (this.view === 'cyclist') {
      // Eye height of a rider, a few metres back, looking slightly up at the object.
      this.camera.position.set(centre.x + d * 0.15, 1.6, centre.z - Math.max(6, d));
      this.controls.target.set(centre.x, Math.min(centre.y, 2.5), centre.z);
    } else {
      // Front-left three-quarter view: objects face −Z (docs/AUTHORING.md conventions).
      this.camera.position.set(centre.x - d * 0.75, centre.y + d * 0.45, centre.z - d * 0.85);
      this.controls.target.copy(centre);
    }
    // A hint may bring its own vertical field of view (GPT's showrooms used 57°); default 50°.
    this.camera.fov = (this.view === 'cyclist' ? hint.rider?.fov : hint.orbit?.fov) ?? 50;
    this.camera.near = Math.max(0.05, d / 2000);
    this.camera.far = Math.max(3000, d * 40);
    this.camera.updateProjectionMatrix();
    // Shadows cover the content.
    const r = Math.max(10, extent);
    const cam = this.sun.shadow.camera;
    cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r;
    cam.near = 1; cam.far = 600;
    cam.updateProjectionMatrix();
    this.sun.target.position.copy(centre);
    this.sun.position.copy(centre).addScaledVector(this.sunDir, 250);
    this.controls.update();
  }

  private frame(): void {
    const t = this.clock.getElapsedTime();
    for (const u of this.updates) u(t);
    this.controls.update();
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
    this.frames++;
    const now = performance.now();
    if (now - this.lastFps > 500) {
      this.fps = (this.frames * 1000) / (now - this.lastFps);
      this.frames = 0;
      this.lastFps = now;
      this.onFrame?.();
    }
  }

  screenshot(name: string): void {
    const a = document.createElement('a');
    a.download = `${name.replace(/\//g, '_')}.png`;
    a.href = this.renderer.domElement.toDataURL('image/png');
    a.click();
  }
}
