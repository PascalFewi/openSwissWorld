/**
 * Sky entries (kinds `sky-preset`, `sky-weather`, `sky-season`): light, haze, a sky dome with
 * clouds, precipitation and far terrain as the environment, plus GPT's chapter 10 light study
 * as the object (test village, road with the snow clearance pattern, trees; season-study.ts).
 *
 * The dome shader is GPT's (chapters 01 and 10): horizon-to-zenith gradient, fair-weather
 * cumulus from five-octave noise, cirrus streaks, an overcast layer, the sun glow, stars and
 * the moon at night. Clouds drift slowly through `environment.update`.
 *
 * The numbers come from sky-model.ts; this file only builds three.js objects.
 */
import * as THREE from 'three';
import type { Built, Environment, Generator } from '../../core/generator.ts';
import { rng, seedFor } from '../../core/random.ts';
import { NOISE_GLSL } from './noise.ts';
import { seasonStudy } from './season-study.ts';
import { lightFor, resolveSky, responseFor, type Light, type Precipitation, type SkyState } from './sky-model.ts';

function skyDome(light: Light, state: SkyState): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      uLight: { value: light.sunDir.clone() },
      uMoon: { value: light.moonDir.clone() },
      uHorizon: { value: light.horizon.clone() },
      uZenith: { value: light.zenith.clone() },
      uDay: { value: light.day },
      uCover: { value: light.cover },
      uWisps: { value: state.clouds === 'cirrus' ? 1 : 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        // Rotation only: the dome stays centred on the camera, drawn behind everything.
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = vec4(p.xy, p.w * 0.99999, p.w);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLight, uMoon, uHorizon, uZenith;
      uniform float uDay, uCover, uWisps, uTime;
      varying vec3 vDir;
      ${NOISE_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        float y = max(.001, d.y), glow = max(0., dot(d, uLight)), cover = uCover;
        vec3 c = mix(uHorizon, uZenith, pow(min(1., y * 1.45), .56));
        vec2 p = d.xz / (y + .045) + vec2(uTime * .004, uTime * .0015);
        float f = oswFbm(p * .95);
        float cumulus = smoothstep(.72 - cover * .52, .84 - cover * .52, f);
        float cirrus = smoothstep(.45, .74, oswFbm(p * vec2(.87, 6.) + 7.));
        float mask = mix(cumulus, cirrus, uWisps) * smoothstep(.04, .24, y) * smoothstep(0., .18, cover);
        vec3 cloud = mix(vec3(.99, .97, .92), vec3(.41, .51, .62), smoothstep(.56, .9, f)) * (.055 + .95 * uDay);
        c = mix(c, cloud, mask * (1. - uWisps * .47));
        c += vec3(1., .75, .44) * uDay * (pow(glow, 45.) * .28 + smoothstep(.99984, .99996, glow) * 2.) * (1. - mask);
        c = mix(c, vec3(.58, .64, .69) * (.045 + uDay) * (.78 + .3 * f), smoothstep(.66, .97, cover));
        c += step(.998, oswHash(floor(d.xy * 620.))) * (1. - uDay) * .36 * smoothstep(.07, .4, y);
        c += vec3(.95, .94, .8) * (1. - uDay) * (1. - cover) * smoothstep(.9989, .9992, dot(d, uMoon));
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 44, 26), material);
  mesh.name = 'sky-dome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, material };
}

/** Rain streaks or snow flakes falling through a 40 × 25 × 40 m box (GPT's weather points). */
function precipitationPoints(p: Precipitation, seed: number): { points: THREE.Points; update(t: number): void } {
  const r = rng(seed);
  const base = new Float32Array(p.particles * 3);
  for (let i = 0; i < p.particles; i++) base.set([r.range(-20, 20), r.range(0, 25), r.range(-20, 20)], i * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(base.slice(), 3));
  const rain = p.type === 'rain' ? 1 : 0;
  const material = new THREE.PointsMaterial({ size: p.sizeM, color: 0xffffff, transparent: true, depthWrite: false, opacity: p.opacity });
  material.onBeforeCompile = (shader) => {
    // Round flakes; rain is stretched into slanted streaks.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `vec2 point = gl_PointCoord - .5; point.x += ${rain.toFixed(1)} * .14 * point.y; point.x *= 1. + ${rain.toFixed(1)} * 6.;
       diffuseColor.a *= 1. - smoothstep(.25, .5, length(point));
       #include <opaque_fragment>`,
    );
  };
  const points = new THREE.Points(geometry, material);
  points.name = 'precipitation';
  points.frustumCulled = false;
  // GPT kept the box around the rider: 7 m below the eye and 5 m ahead.
  const ahead = new THREE.Vector3();
  points.onBeforeRender = (_renderer, _scene, camera) => {
    camera.getWorldDirection(ahead).setY(0).normalize();
    points.position.set(camera.position.x + ahead.x * 5, camera.position.y - 7, camera.position.z + ahead.z * 5);
    points.updateMatrixWorld();
  };
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const wrap = (v: number, m: number) => ((v % m) + m) % m;
  return {
    points,
    update(t) {
      for (let i = 0; i < p.particles; i++) {
        pos.setX(i, wrap(base[i * 3]! + 20 + p.driftMps * t, 40) - 20);
        pos.setY(i, wrap(base[i * 3 + 1]! - p.fallMps * t, 25));
      }
      pos.needsUpdate = true;
    },
  };
}

export const sky: Generator = {
  kind: ['sky-preset', 'sky-weather', 'sky-season'],
  build(entry, ctx): Built {
    const state = resolveSky(entry, ctx.catalogue);
    const light = lightFor(state);
    const response = responseFor(state);

    const backdrop = new THREE.Group();
    backdrop.name = 'sky-backdrop';
    const dome = skyDome(light, state);
    backdrop.add(dome.mesh);
    const disposers: Array<() => void> = [() => { dome.mesh.geometry.dispose(); dome.material.dispose(); }];
    const updates: Array<(t: number) => void> = [(t) => { dome.material.uniforms.uTime!.value = t; }];

    if (state.precipitation) {
      const fall = precipitationPoints(state.precipitation, seedFor(ctx.seed, 'precipitation'));
      backdrop.add(fall.points);
      updates.push(fall.update);
      disposers.push(() => { fall.points.geometry.dispose(); (fall.points.material as THREE.Material).dispose(); });
    }

    const farId = entry.farTerrain;
    if (typeof farId === 'string' && ctx.catalogue.has(farId)) {
      // The far terrain hazes itself with GPT's exponential haze towards the horizon colour.
      const far = ctx.build(farId, {
        lod: ctx.lod,
        inputs: { snowlineM: state.snowlineM, elevationM: state.sampleElevationM, haze: state.haze, valley: state.valley, mist: '#' + light.horizon.getHexString() },
      });
      backdrop.add(far.object);
      disposers.push(() => { far.dispose?.(); far.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); });
    }

    const environment: Environment = {
      sun: light.sun,
      ambient: light.ambient,
      fog: light.fog,
      exposure: light.exposure,
      backdrop,
      update(seconds) {
        for (const u of updates) u(seconds);
      },
    };
    const study = seasonStudy(state, response, light, ctx);
    const object = study.object;
    object.userData.sky = { state, response };
    return {
      object,
      environment,
      size: { width: 30, depth: 30, height: 10 },
      update: study.update,
      dispose() {
        study.dispose();
        for (const d of disposers) d();
      },
    };
  },
};
