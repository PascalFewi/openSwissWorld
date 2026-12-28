/**
 * Planar reflections for the water shader, ported from GPT chapter 03 `src/surface.js`.
 *
 * GPT rendered the scene a second time from a camera mirrored at the water level (640 × 360,
 * everything below the water discarded) and the water sampled that image, distorted by its
 * ripples. Here the same pass needs nothing from the viewer or the game: a reflecting water mesh
 * registers its level with the scene it is drawn in, and the scene's `onBeforeRender` (chained,
 * installed once per scene) draws one mirror image per level before the frame. Any renderer
 * that draws the water therefore also draws its reflection.
 *
 * - One pass per renderer, camera and water level per frame, shared by every water mesh at that
 *   level (a lake cut into tiles, several ponds at the same height cost one pass).
 * - Geometry below the water is cut away with a clipping plane during the pass (GPT discarded it
 *   in every material). An oblique near plane, as in three.js' `Reflector`, skews the far plane
 *   and cuts away the distant mountains; clipping inside a mesh's `onBeforeRender` would leak
 *   into the rest of the frame, hence the scene hook.
 * - Half the canvas resolution, at most 1024 px wide (GPT: 640 × 360).
 * - A level first seen in a frame gets its image from the next frame on; water seen from below,
 *   orthographic cameras and vertical sheets get none. The shader then falls back to the type's
 *   sky colour.
 */
import * as THREE from 'three';

/** Per-material mirror state the water shader reads. */
export interface MirrorUniforms {
  uMirror: { value: THREE.Texture };
  uMirrorMatrix: { value: THREE.Matrix4 };
  uMirrorOn: { value: number };
}

interface MirrorPass {
  target: THREE.WebGLRenderTarget;
  camera: THREE.PerspectiveCamera;
  matrix: THREE.Matrix4;
  /** The renderer frame number the image belongs to, and the camera it was drawn for. */
  frame: number;
  for: THREE.Camera | null;
}

interface Level {
  level: number;
  meshes: Set<THREE.Mesh>;
  /** Outer frame in which a mesh at this level was last drawn. */
  seen: number;
}

/** Levels not drawn for this many frames lose their pass. */
const FORGET_FRAMES = 120;
const MAX_LEVELS = 4;

const passes = new WeakMap<THREE.WebGLRenderer, Map<string, MirrorPass>>();
const levels = new WeakMap<THREE.Scene, Map<string, Level>>();
let rendering = false;

const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const cameraPos = new THREE.Vector3();
const lookAt = new THREE.Vector3();
const up = new THREE.Vector3();
const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const size = new THREE.Vector2();
const fallback = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
fallback.needsUpdate = true;

export function mirrorUniforms(): MirrorUniforms {
  return { uMirror: { value: fallback }, uMirrorMatrix: { value: new THREE.Matrix4() }, uMirrorOn: { value: 0 } };
}

const keyOf = (level: number) => level.toFixed(2);

function passFor(renderer: THREE.WebGLRenderer, key: string): MirrorPass {
  let map = passes.get(renderer);
  if (!map) passes.set(renderer, (map = new Map()));
  let pass = map.get(key);
  if (!pass) {
    pass = {
      target: new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 0, depthBuffer: true }),
      camera: new THREE.PerspectiveCamera(),
      matrix: new THREE.Matrix4(),
      frame: -1,
      for: null,
    };
    pass.target.texture.generateMipmaps = false;
    pass.target.texture.minFilter = THREE.LinearFilter;
    map.set(key, pass);
  }
  return pass;
}

function dropPass(renderer: THREE.WebGLRenderer, key: string): void {
  const map = passes.get(renderer);
  map?.get(key)?.target.dispose();
  map?.delete(key);
}

/** Renders the scene mirrored at y = level into the pass's target. */
function renderMirror(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, pass: MirrorPass, entry: Level): void {
  const level = entry.level;
  renderer.getSize(size);
  const w = Math.max(64, Math.min(1024, Math.round(size.x * 0.5)));
  const h = Math.max(36, Math.round((w * size.y) / Math.max(1, size.x)));
  if (pass.target.width !== w || pass.target.height !== h) pass.target.setSize(w, h);

  // Mirror the camera: position, view direction and up vector reflected at the plane.
  const mirror = pass.camera;
  cameraPos.setFromMatrixPosition(camera.matrixWorld);
  lookAt.set(0, 0, -1).transformDirection(camera.matrixWorld).add(cameraPos);
  up.set(0, 1, 0).transformDirection(camera.matrixWorld);
  mirror.position.set(cameraPos.x, 2 * level - cameraPos.y, cameraPos.z);
  mirror.up.set(up.x, -up.y, up.z);
  mirror.lookAt(lookAt.x, 2 * level - lookAt.y, lookAt.z);
  mirror.near = camera.near;
  mirror.far = camera.far;
  mirror.updateMatrixWorld();
  mirror.matrixWorldInverse.copy(mirror.matrixWorld).invert();
  mirror.projectionMatrix.copy(camera.projectionMatrix);
  // The image is mirrored horizontally, so a view offset must be too.
  mirror.projectionMatrix.elements[8]! *= -1;
  mirror.projectionMatrix.elements[12]! *= -1;
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  pass.matrix.copy(BIAS).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);

  const target = renderer.getRenderTarget();
  const xr = renderer.xr.enabled;
  const shadows = renderer.shadowMap.autoUpdate;
  const clipping = renderer.clippingPlanes;
  const hidden: THREE.Mesh[] = [];
  for (const m of entry.meshes) if (m.visible) (m.visible = false), hidden.push(m);
  waterPlane.constant = -level + 0.004;
  renderer.xr.enabled = false;
  renderer.shadowMap.autoUpdate = false;
  rendering = true;
  try {
    renderer.clippingPlanes = [waterPlane];
    renderer.setRenderTarget(pass.target);
    renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, mirror);
  } finally {
    rendering = false;
    renderer.clippingPlanes = clipping;
    for (const m of hidden) m.visible = true;
    renderer.xr.enabled = xr;
    renderer.shadowMap.autoUpdate = shadows;
    renderer.setRenderTarget(target);
  }
  // The outer render counts its frame after this hook.
  pass.frame = renderer.info.render.frame + 1;
  pass.for = camera;
}

/** Draws the mirror images of every level seen recently, before the scene's frame. */
function beforeScene(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
  const map = levels.get(scene);
  if (!map || rendering) return;
  const frame = renderer.info.render.frame + 1;
  for (const [key, entry] of map) {
    if (frame - entry.seen > FORGET_FRAMES) {
      map.delete(key);
      dropPass(renderer, key);
      continue;
    }
    cameraPos.setFromMatrixPosition(camera.matrixWorld);
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera && cameraPos.y > entry.level + 0.05) {
      renderMirror(renderer, scene, camera as THREE.PerspectiveCamera, passFor(renderer, key), entry);
    }
    // Meshes register again when they are drawn; removed ones are forgotten.
    entry.meshes.clear();
  }
}

function hook(scene: THREE.Scene): Map<string, Level> {
  let map = levels.get(scene);
  if (map) return map;
  levels.set(scene, (map = new Map()));
  const previous = scene.onBeforeRender;
  scene.onBeforeRender = function (...args: Parameters<THREE.Scene['onBeforeRender']>) {
    previous.apply(this, args);
    const [renderer, , camera] = args;
    beforeScene(renderer, scene, camera);
  };
  return map;
}

/**
 * Makes a horizontal water mesh reflect the scene. Its level is its world y; the material's
 * mirror uniforms point at that level's image while it is drawn.
 */
export function enableMirror(mesh: THREE.Mesh, uniforms: MirrorUniforms): void {
  mesh.onBeforeRender = (renderer, scene, camera) => {
    if (rendering) return;
    const level = mesh.matrixWorld.elements[13]!;
    const key = keyOf(level);
    const map = hook(scene as THREE.Scene);
    let entry = map.get(key);
    if (!entry) {
      if (map.size >= MAX_LEVELS) {
        uniforms.uMirrorOn.value = 0;
        return;
      }
      map.set(key, (entry = { level, meshes: new Set(), seen: 0 }));
    }
    entry.meshes.add(mesh);
    entry.seen = renderer.info.render.frame;
    const pass = passes.get(renderer)?.get(key);
    if (pass && pass.frame === renderer.info.render.frame && pass.for === camera) {
      uniforms.uMirror.value = pass.target.texture;
      uniforms.uMirrorMatrix.value.copy(pass.matrix);
      uniforms.uMirrorOn.value = 1;
    } else uniforms.uMirrorOn.value = 0;
  };
}
