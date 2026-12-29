/**
 * Image-based light from the sky the Explorer shows: the sky entry's own dome (horizon, zenith,
 * sun glow, clouds) rendered into a cube map and prefiltered (PMREM), over a ground disc lit
 * by the sun and the sky. Replaces the hemisphere light and the tiny gradient: shaded walls get
 * the blue of the sky above and the warm bounce below, glass and metal reflect the real sky.
 */
import * as THREE from 'three';
import type { Environment } from '../../core/generator.ts';

/** Share of the bounce veil over the sky (see below). */
const VEIL = 0.55;
const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

export interface SkyLight {
  texture: THREE.Texture;
  /** environmentIntensity that gives the wanted sky irradiance on a horizontal surface. */
  intensity: number;
}

/**
 * @param skyShare  sky irradiance on a horizontal surface as a share of the entry's ambient
 *                  (hemisphere) irradiance, which was tuned for a light without sky occlusion.
 * @param albedo    mean ground albedo (linear) for the bounce below the horizon.
 */
export function skyLight(renderer: THREE.WebGLRenderer, env: Environment, sunDir: THREE.Vector3, skyShare: number, albedo: THREE.Color): SkyLight {
  const scene = new THREE.Scene();
  const dome = env.backdrop?.getObjectByName('sky-dome') as THREE.Mesh | undefined;
  const sky = new THREE.Color(env.ambient.sky), ground = new THREE.Color(env.ambient.ground);
  // Radiance of the upper sky, about: what the dome shows between horizon and zenith.
  let skyRadiance: THREE.Color;
  if (dome) {
    const copy = new THREE.Mesh(dome.geometry, dome.material);
    copy.renderOrder = -10;
    copy.frustumCulled = false;
    scene.add(copy);
    const u = (dome.material as THREE.ShaderMaterial).uniforms;
    const horizon = (u.uHorizon?.value as THREE.Color | undefined) ?? sky, zenith = (u.uZenith?.value as THREE.Color | undefined) ?? sky;
    skyRadiance = horizon.clone().lerp(zenith, 0.55);
  } else {
    // No dome: a gradient from the ambient colours.
    const geo = new THREE.SphereGeometry(50, 32, 16);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true });
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const c = sky.clone().lerp(new THREE.Color(env.fog?.color ?? '#cbdce6'), 1 - Math.max(0, pos.getY(i) / 50));
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    scene.add(new THREE.Mesh(geo, mat));
    skyRadiance = sky.clone().multiplyScalar(0.8);
  }
  // Sky irradiance on a horizontal surface from that radiance: π L (uniform sky).
  const skyE = Math.PI * lum(skyRadiance);
  const wantE = skyShare * env.ambient.intensity * lum(sky);
  const intensity = wantE / Math.max(1e-4, skyE);
  // The ground below the horizon: albedo × (sun + sky) / π, tinted by the entry's ground colour,
  // and divided by the intensity the whole cube map gets.
  const sunE = Math.max(0, sunDir.y) * env.sun.intensity;
  const sunC = new THREE.Color(env.sun.color);
  const bounce = albedo.clone().multiply(sunC.clone().multiplyScalar(sunE).add(sky.clone().multiplyScalar(wantE))).multiplyScalar(1 / Math.PI);
  bounce.lerp(ground.clone().multiplyScalar(lum(bounce) / Math.max(1e-4, lum(ground))), 0.3).multiplyScalar(1 / intensity);
  // Sunlit walls, roofs and ground around a point light its shade too (no global illumination
  // here): a veil of that light over the dome, sun-coloured and as bright as the sky, takes the
  // saturated zenith blue out of the shade.
  const veilColour = sunC.clone().lerp(new THREE.Color(1, 1, 1), 0.5);
  veilColour.multiplyScalar(lum(skyRadiance) / Math.max(1e-4, lum(veilColour)));
  const veil = new THREE.Mesh(
    new THREE.SphereGeometry(80, 32, 16),
    new THREE.MeshBasicMaterial({ color: veilColour, side: THREE.BackSide, transparent: true, opacity: VEIL, depthTest: false, depthWrite: false }),
  );
  veil.renderOrder = -5;
  scene.add(veil);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: bounce, side: THREE.DoubleSide, depthTest: false }));
  disc.position.y = -1;
  scene.add(disc);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0, 0.1, 200);
  pmrem.dispose();
  for (const m of [disc, veil]) {
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
  }
  return { texture: target.texture, intensity };
}
