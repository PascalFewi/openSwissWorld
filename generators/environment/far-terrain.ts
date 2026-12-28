/**
 * Far terrain (kind `far-terrain`): layered ridges from 650 m to about 15 km around the
 * viewer, shaded by altitude, slope and noise into meadow, forest, alpine grass, rock and snow
 * above the snow line. A faithful port of GPT chapter 01 (`mountains()` and the `terrain`
 * branch of its material shader in `main.js`):
 *
 * - the grid (n × n, denser near the viewer: t · (155 + t² · extent)) and GPT's four ridge
 *   bands with its 8-octave ridged noise;
 * - the per-pixel shading: turf from two noise scales, forest below 1,680–2,020 m, alpine
 *   grass, rock on slopes and from 2,120 m, snow above the snow line, large-scale brightness;
 * - GPT's exponential haze (k = 0.000022 + 0.0000023 · haze per metre) and its height-dependent
 *   valley bank, computed in the shader, so distant ranges keep their contrast (the scene's
 *   linear fog would hide everything beyond its far distance);
 * - the showroom floor: inside `innerRadiusM` the terrain is flat at `floorM` and shaded like
 *   GPT's 182 m grass plot (#8f9d56, library grass at 2.8 m, broad noise), so objects never
 *   float over a void. Leave `floorM` out (null) to cut a hole instead, for the game, where
 *   real terrain fills the middle.
 *
 * Beyond 2 km the vertices are pulled towards the camera along their view ray (screen position
 * unchanged, order along each ray kept), so the far ranges fit inside a 3 km camera far plane.
 *
 * Inputs from the sky preset that uses it: `snowlineM`, `elevationM` (of the viewer),
 * `haze`, `valley` (percent) and `mist` (the horizon colour).
 */
import * as THREE from 'three';
import type { Built, Generator } from '../../core/generator.ts';
import { NOISE_GLSL } from './noise.ts';

interface Ridge {
  distanceM: number;
  widthM: number;
  heightM: number;
  /** Share of the ridged noise added to the band's height. */
  relief: number;
}

/** GPT's four bands: near hills, a valley wall, a main range and distant peaks. */
const RIDGES: Ridge[] = [
  { distanceM: 650, widthM: 391, heightM: 65, relief: 0.045 },
  { distanceM: 2700, widthM: 1000, heightM: 408, relief: 0.39 },
  { distanceM: 6730, widthM: 1920, heightM: 1770, relief: 1.25 },
  { distanceM: 12000, widthM: 2020, heightM: 2490, relief: 0.81 },
];

function ridgedNoise(x: number, z: number): number {
  let h = 0;
  for (let k = 0; k < 8; k++) {
    const f = 0.00037 * 2 ** k;
    h += ((1 - Math.abs(Math.sin(x * f + 1.7 * Math.cos(z * f * 0.74)) * Math.cos(z * f * 1.48 + x * f * 0.4))) - 0.57) * (980 / 1.92 ** k);
  }
  return h;
}

function heightAt(x: number, z: number, ridges: Ridge[], inner: number): number {
  // GPT bends the valley axis: a = |x + sin(z · 0.00083) · min(1200, |z| · 0.22)| (unused by
  // its bands, which depend on the radius only), so only the radius matters here.
  const r = Math.hypot(x, z);
  const h = ridgedNoise(x, z);
  const band = (d: number, w: number) => Math.exp(-(((r - d) / w) ** 2));
  // Each band has its own large-scale undulation, as in GPT's formula.
  const wobble = [28 * Math.sin(x * 0.009) + 23 * Math.cos(z * 0.023), Math.sin(x * 0.0026) * 157 + Math.cos(z * 0.0031) * 162, 275 * Math.sin(x * 0.002 + z * 0.0012), 0];
  let y = -12;
  ridges.forEach((b, i) => (y += band(b.distanceM, b.widthM) * (b.heightM + (wobble[i] ?? 0) + h * b.relief)));
  return Math.max(0, Math.min(1, (r - inner) / 210)) * y;
}

function span(v: unknown, fallback: [number, number]): [number, number] {
  return Array.isArray(v) && v.length === 2 ? [Number(v[0]), Number(v[1])] : fallback;
}

const VERTEX = /* glsl */ `
#include <project_vertex>
{
  ftWorld = (modelMatrix * vec4(transformed, 1.)).xyz;
  ftNormal = normalize(mat3(modelMatrix) * objectNormal);
  // Pull far vertices in along the view ray: same pixel, same order, inside the far plane.
  float fd = length(mvPosition.xyz);
  if (fd > 2000.) {
    mvPosition.xyz *= (2000. + (fd - 2000.) * .065) / fd;
    gl_Position = projectionMatrix * mvPosition;
  }
}
`;

/** GPT's terrain branch, the showroom floor and the haze. */
const FRAGMENT_COLOUR = /* glsl */ `
#include <color_fragment>
{
  vec2 p = ftWorld.xz;
  float alt = ftHeight + ftWorld.y;
  float slope = abs(normalize(ftNormal).y);
  float crag = oswFbm(p * .014);
  float rock = smoothstep(.39, .86, 1. - slope + crag * .24);
  vec3 turf = mix(vec3(.048, .132, .062), vec3(.32, .41, .108), smoothstep(.28, .71, oswFbm(p * .003)));
  turf = mix(turf, vec3(.29, .31, .15), smoothstep(ftAlpine.x, ftAlpine.y, alt));
  rock = max(rock, smoothstep(ftRock.x, ftRock.y, alt + crag * 320.));
  vec3 stone = vec3(.26, .25, .23) * (.44 + crag);
  float forest = (1. - smoothstep(ftForest.x, ftForest.y, alt)) * smoothstep(.34, .67, oswFbm(p * .004) + .12 * crag);
  turf = mix(turf, vec3(.035, .109, .069) * (.64 + .64 * oswNoise(p * .23)), forest);
  vec3 c = mix(turf, stone, rock);
  float snow = smoothstep(-90., 120., alt - ftSnowline + (crag - .5) * 580. + (slope - .8) * 535.);
  c = mix(c, vec3(.91, .94, .98), snow);
  c *= .78 + .42 * oswNoise(p * .0007);
  // Showroom floor: GPT's grass plot, fading into the terrain where the ridges begin.
  float plot = 1. - smoothstep(ftInner * .7, ftInner + 60., length(p));
  vec3 floorColour = ftFloor * (.82 + .32 * oswNoise(p * .21));
  #ifdef FT_TEXTURE
  {
    vec4 t = texture(oswColour, vec3(p / 2.8, ftLayer));
    float near = 1. - smoothstep(35., 155., length(cameraPosition - ftWorld));
    floorColour *= mix(vec3(1.), pow(t.rgb / .75, vec3(1.65)), near);
  }
  #endif
  diffuseColor.rgb = mix(c, floorColour, plot);
}
`;

const FRAGMENT_HAZE = /* glsl */ `
{
  float dst = length(cameraPosition - ftWorld);
  float bank = ftValley * exp(-max(0., ftWorld.y) / 255.) * smoothstep(8., 185., dst);
  float fog = 1. - exp(-dst * ftHaze);
  outgoingLight = mix(outgoingLight, ftMist, clamp(fog + bank * (1. - fog), 0., 1.));
}
#include <opaque_fragment>
`;

export const farTerrain: Generator = {
  kind: 'far-terrain',
  build(entry, ctx): Built {
    const n = [292, 192, 96, 32][ctx.lod]!;
    const inner = Number(entry.innerRadiusM ?? 100);
    const floorM = entry.floorM === undefined || entry.floorM === null ? null : Number(entry.floorM);
    const extent = Number(entry.extentM ?? 15300);
    const ridges = (entry.ridges as Ridge[] | undefined) ?? RIDGES;
    const base = Number(ctx.inputs.elevationM ?? entry.baseElevationM ?? 1250);
    const snowline = Number(ctx.inputs.snowlineM ?? entry.snowlineM ?? 2950);
    const haze = Number(ctx.inputs.haze ?? 25);
    const valley = Number(ctx.inputs.valley ?? 9);
    const mist = new THREE.Color((ctx.inputs.mist as string | undefined) ?? '#c6d9e5');
    const forest = span(entry.forestTopM, [1680, 2020]);
    const alpine = span(entry.alpineGrassM, [1770, 2300]);
    const rockM = span(entry.rockM, [2120, 2700]);

    // Grid denser near the viewer: t·(155 + t²·extent), as GPT.
    const axis = (i: number) => {
      const t = (i / n) * 2 - 1;
      return t * (155 + Math.abs(t) ** 2 * extent);
    };
    const pos: number[] = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const x = axis(i), z = axis(j);
      pos.push(x, heightAt(x, z, ridges, inner) + (floorM ?? -1), z);
    }
    const index: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
      if (floorM === null) {
        // No floor: leave a hole around the showroom so the far terrain never covers the stage.
        const cx = (axis(i) + axis(i + 1)) / 2, cz = (axis(j) + axis(j + 1)) / 2;
        if (Math.hypot(cx, cz) < inner) continue;
      }
      index.push(a, c, b, b, c, d);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), extent + 200);

    const kit = ctx.materials;
    const grassLayer = kit.textured ? kit.layer('materials/ground/grass') : -1;
    const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, fog: false });
    const uniforms: Record<string, THREE.IUniform> = {
      ftHeight: { value: base },
      ftSnowline: { value: snowline },
      ftForest: { value: new THREE.Vector2(...forest) },
      ftAlpine: { value: new THREE.Vector2(...alpine) },
      ftRock: { value: new THREE.Vector2(...rockM) },
      ftInner: { value: inner },
      ftFloor: { value: new THREE.Color((entry.floorColour as string | undefined) ?? '#8f9d56') },
      ftLayer: { value: grassLayer },
      ftHaze: { value: 0.000022 + haze * 0.0000023 },
      ftValley: { value: valley / 100 },
      ftMist: { value: mist },
    };
    if (grassLayer >= 0) material.defines = { FT_TEXTURE: '' };
    material.customProgramCacheKey = () => `far-terrain:${grassLayer >= 0}`;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, grassLayer >= 0 ? { oswColour: kit.uniforms.oswColour } : {});
      shader.vertexShader = 'varying vec3 ftWorld;\nvarying vec3 ftNormal;\n' + shader.vertexShader.replace('#include <project_vertex>', VERTEX);
      shader.fragmentShader =
        'varying vec3 ftWorld;\nvarying vec3 ftNormal;\nuniform float ftHeight, ftSnowline, ftInner, ftLayer, ftHaze, ftValley;\nuniform vec2 ftForest, ftAlpine, ftRock;\nuniform vec3 ftFloor, ftMist;\n' +
        (grassLayer >= 0 ? 'uniform highp sampler2DArray oswColour;\n' : '') +
        shader.fragmentShader
          .replace('#include <common>', '#include <common>\n' + NOISE_GLSL)
          .replace('#include <color_fragment>', FRAGMENT_COLOUR)
          .replace('#include <opaque_fragment>', FRAGMENT_HAZE);
    };
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'far-terrain';
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.frustumCulled = false;
    const group = new THREE.Group();
    group.add(mesh);
    return { object: group, size: { width: 3000, depth: 3000, height: 400 }, dispose: () => material.dispose() };
  },
};
