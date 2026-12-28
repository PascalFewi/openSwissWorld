/**
 * The chapter 10 light study: GPT's seeded test village around a 6.5 m road, ported from
 * `10-Seasons/source/src/study.js` and `main.js` (`build`, `tree`, `house`, `material`).
 *
 * The scene: a 220 m meadow, the road with markings, kerbs, snow banks, bollards, street lamps
 * and timber fences, six houses (plaster, tiled roofs, framed windows with shutters, chimney,
 * stone plinth), 130 spruces in the fields, eleven test trees by the road (spruce and
 * broadleaf) and 300 grass tufts with flowers in spring and summer. Everything is instanced:
 * one draw call per shape and finish, as in GPT.
 *
 * The look is GPT's per-pixel material: library textures by world position, snow on up-facing
 * surfaces with noise (road snow follows the clearance pattern and wheel tracks), wet surfaces
 * darker and glossier with a sky sheen on the road, lamp light pools and lit windows after
 * dusk, wind sway of needles and leaves, exponential haze plus the valley fog bank. The
 * shader is GPT's, with its numbers; only the interfaces changed (library texture array from
 * the material kit, stage-local coordinates so the study can be turned to face the viewer).
 */
import * as THREE from 'three';
import type { BuildContext } from '../../core/generator.ts';
import { rng, seedFor } from '../../core/random.ts';
import { NOISE_GLSL } from './noise.ts';
import type { Light, Response, SkyState } from './sky-model.ts';

/** GPT's texture layers (`materials/library.json`) and the library materials that replace them. */
const LIBRARY: Record<number, string> = {
  0: 'materials/wall/plaster',
  1: 'materials/timber/planks',
  2: 'materials/stone/masonry',
  3: 'materials/roof/clay-tiles',
  6: 'materials/road/asphalt',
  7: 'materials/road/gravel',
  8: 'materials/road/cobbles',
  9: 'materials/ground/grass',
  10: 'materials/ground/rock',
};
/** GPT's repeat per layer: tc = p / scale. */
const SCALE: Record<number, number> = { 9: 2.8, 10: 4.6, 6: 2.8, 7: 2.4 };

/** GPT's special layers: lit windows, lamp heads, snow banks, road markings. */
const LIT_WINDOW = -2, LAMP = -3, BANK = -4, MARKING = -7, PLAIN = -1, ROAD = 6, GRASS = 9;

type Instance = [x: number, y: number, z: number, w: number, h: number, d: number, colour: THREE.Color, ry: number, rz: number];

const SHADER_HEAD = /* glsl */ `
uniform float clearance, day, Haze, Valley, winter, wet;
uniform vec3 mist;
uniform highp sampler2DArray oswColour;
uniform highp sampler2DArray oswNormal;
varying vec3 wp;
${NOISE_GLSL}
vec3 detailNormal = vec3(0., 0., 1.);
float surfaceR = .87;
vec2 localUV = vec2(0.);
vec3 finish(vec3 albedo, float layer, vec2 p, float scale) {
  localUV = p;
  vec3 uvw = vec3(p, layer);
  vec4 rgba = texture(oswColour, uvw);
  vec3 n = texture(oswNormal, uvw).xyz * 2. - 1.;
  float power = 1. - smoothstep(35., 155., length(vViewPosition));
  detailNormal = vec3(n.xy * power * scale, max(.35, n.z));
  surfaceR = rgba.a;
  return albedo * mix(vec3(1.), pow(rgba.rgb / .75, vec3(1.65)), power);
}
`;

/** GPT's cotangent frame for metre-based UVs, then the wet gloss. */
const SHADER_NORMAL = /* glsl */ `
{
  vec3 vx = dFdx(-vViewPosition), vy = dFdy(-vViewPosition);
  vec2 tx = dFdx(localUV), ty = dFdy(localUV);
  vec3 px = cross(vy, normal), py = cross(normal, vx);
  vec3 t = px * tx.x + py * ty.x, b = px * tx.y + py * ty.y;
  float m = max(dot(t, t), dot(b, b));
  if (m > 1.e-13) normal = normalize(normal * detailNormal.z + (t * detailNormal.x + b * detailNormal.y) * inversesqrt(m));
  roughnessFactor = clamp(surfaceR, .16, 1.);
}
roughnessFactor *= 1. - wet * .56;
`;

export interface StudyUniforms {
  clockWind: THREE.IUniform<number>;
  clearance: THREE.IUniform<number>;
  day: THREE.IUniform<number>;
  Haze: THREE.IUniform<number>;
  Valley: THREE.IUniform<number>;
  winter: THREE.IUniform<number>;
  wet: THREE.IUniform<number>;
  mist: THREE.IUniform<THREE.Vector3>;
}

/** GPT's `material(color, terrain=false, layer, wind)`, without the terrain branch. */
function studyMaterial(layer: number, wind: boolean, uniforms: StudyUniforms, ctx: BuildContext): THREE.MeshStandardMaterial {
  const kit = ctx.materials;
  const m = new THREE.MeshStandardMaterial({ color: 'white', roughness: 0.88, side: THREE.DoubleSide });
  m.fog = false; // GPT's own haze and valley bank below
  const textured = kit.textured && !!kit.uniforms.oswColour;
  const tex = (gptLayer: number) => kit.layer(LIBRARY[gptLayer] ?? '');
  const own = layer >= 0 ? tex(layer) : -1;
  const rock = tex(10);
  m.customProgramCacheKey = () => `season-study:${layer}:${wind}:${textured}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, textured ? { oswColour: kit.uniforms.oswColour, oswNormal: kit.uniforms.oswNormal } : {});
    s.vertexShader = 'uniform float clockWind;\nvarying vec3 wp;\n' + s.vertexShader.replace(
      '#include <project_vertex>',
      `${wind ? '#ifdef USE_INSTANCING\ntransformed.x += .011 * (position.y + .5) * sin(clockWind * 1.6 + instanceMatrix[3].z);\n#endif' : ''}
      #include <project_vertex>
      {
        vec4 w = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
        w = instanceMatrix * w;
        #endif
        wp = w.xyz; // stage-local metres (GPT used world space with the study at the origin)
      }`,
    );
    const finishCall = textured && own >= 0
      ? `vec2 tc = p / ${(SCALE[layer] ?? 2).toFixed(2)};
         diffuseColor.rgb *= finish(vec3(1.), ${own.toFixed(1)}, tc, .55) * (.82 + .32 * oswNoise(p * .21));`
      : '';
    const exposed = layer === GRASS && textured && rock >= 0
      ? `{ float grade = 1. - abs(inverseTransformDirection(normalize(vNormal), viewMatrix).y);
           float exposed = smoothstep(.27, .59, grade + .32 * oswNoise(p * .36));
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.31, .292, .266) * texture(oswColour, vec3(p / 3., ${rock.toFixed(1)})).rgb, exposed); }`
      : '';
    const road = layer === ROAD || layer === MARKING;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SHADER_HEAD)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float dst = length(vViewPosition);
        vec2 p = wp.xz;
        vec3 wn = inverseTransformDirection(normalize(vNormal), viewMatrix);
        vec3 axes = abs(wn);
        if (axes.y < .51) p = vec2(axes.x > axes.z ? wp.z : wp.x, wp.y);
        ${finishCall}
        ${exposed}
        float speck = oswNoise(wp.xz * 1.4) + .4 * oswNoise(wp.xz * .19);
        float coverSnow = smoothstep(.03, .45, wn.y) * smoothstep(.05, .66, winter + speck * .35 - .24);
        ${layer === BANK ? 'if (winter < .35) discard; coverSnow = 1.;' : ''}
        ${road ? `
        float track = smoothstep(.13, .36, abs(abs(abs(wp.x) - 1.55) - .76));
        float edgeSnow = smoothstep(2.7, 3.25, abs(wp.x) + speck * .21);
        coverSnow *= clearance < .5 ? edgeSnow : clearance < 1.5 ? max(edgeSnow, .39 * track) : .28 + .71 * track;` : ''}
        diffuseColor.rgb *= 1. - wet * .24;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .855, .94) * (.89 + .12 * speck), coverSnow);`,
      )
      .replace('#include <normal_fragment_maps>', textured ? SHADER_NORMAL : '#include <normal_fragment_maps>\nroughnessFactor *= 1. - wet * .56;')
      .replace(
        '#include <opaque_fragment>',
        `${layer === LIT_WINDOW || layer === LAMP ? 'outgoingLight += vec3(1., .54, .17) * pow(1. - day, 2.) * 1.7;' : ''}
        ${road ? `{
          float lamp = length(vec2(abs(wp.x) - 3.2, mod(wp.z + 66., 22.) - 11.));
          outgoingLight += vec3(.38, .196, .047) * (1. - day) * exp(-lamp * lamp * .115);
          outgoingLight += wet * mist * .38 * (.28 + oswNoise(wp.xz * vec2(1., .26))) * smoothstep(.07, .74, oswNoise(wp.xz * .38));
        }` : ''}
        {
          float bank = Valley * .0105 * exp(-max(0., wp.y) / 380.) * smoothstep(5., 108., dst);
          float haze = 1. - exp(-dst * (.000022 + Haze * .0000023));
          outgoingLight = mix(outgoingLight, mist, clamp(haze + bank * (1. - haze), 0., 1.));
        }
        #include <opaque_fragment>`,
      );
  };
  return m;
}

export interface Study {
  object: THREE.Group;
  update(seconds: number): void;
  dispose(): void;
}

/**
 * Builds the study. Levels of detail drop the tufts (1), half the field trees and the window
 * details (2), and keep only ground, road, houses and the road-side trees as blocks (3).
 */
export function seasonStudy(state: SkyState, response: Response, light: Light, ctx: BuildContext): Study {
  const lod = ctx.lod;
  // One random stream per part, so a level of detail that skips details keeps the layout.
  let r = rng(seedFor(ctx.seed, 'season-study'));
  const rand = () => r.next();
  const stream = (name: string) => { r = rng(seedFor(ctx.seed, name)); };
  const look = state.season;
  const C = (c: string | THREE.Color) => (c instanceof THREE.Color ? c.clone() : new THREE.Color(c));
  const { sin, cos, PI } = Math;

  const groups = new Map<string, Instance[]>();
  function put(g: number, x: number, y: number, z: number, w: number, h: number, d: number, c: string | THREE.Color, layer = PLAIN, ry = 0, rz = 0): void {
    const key = `${g}:${layer}`;
    let list = groups.get(key);
    if (!list) groups.set(key, (list = []));
    list.push([x, y, z, w, h, d, C(c), ry, rz]);
  }
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string | THREE.Color, layer = PLAIN, ry = 0, rz = 0) => put(0, x, y, z, w, h, d, c, layer, ry, rz);

  // GPT's colours (study.js, build()).
  const wood = '#755238', stone = '#948e80', white = '#f6f2dc', pale = '#f1ece4';
  const grass = look.grass, B = '#815737', S = '#938879', D = '#34444a';

  // Trees (GPT's tree(x, z, h, pine)).
  function tree(x: number, z: number, h: number, pine: boolean, y = 0): void {
    put(3, x, y + h * 0.38, z, h * 0.019, h * 0.76, h * 0.019, wood);
    if (pine) {
      const larch = x > 0 && z < 0 && !look.bareBroadleaf;
      const tint = C(larch ? look.larch : look.conifer).multiplyScalar(0.68 + rand() * 0.74);
      const tiers = lod >= 3 ? 3 : 8;
      for (let j = 0; j < 8; j += 8 / tiers) {
        const rr = h * (0.162 - j * 0.016) * (0.87 + rand() * 0.32);
        put(2, x, y + h * (0.31 + j * 0.089), z, rr, h * 0.254, rr, tint.clone().multiplyScalar(0.78 + j * 0.054), PLAIN, rand() * 3);
        if (j < 6 && lod < 2) {
          for (let a = 0; a < 4; a++) {
            const t = a * 1.57 + j * 2.5;
            put(1, x + cos(t) * rr * 0.57, y + h * (0.259 + j * 0.089), z + sin(t) * rr * 0.57, rr * 0.73, rr * 0.49, rr * 0.39, tint.clone().multiplyScalar(0.83 + rand() * 0.41), PLAIN, -t, -0.36);
          }
        }
      }
    } else {
      for (let j = 0; j < 7; j++) {
        const a = j * 2.4, rr = 0.55 + rand() * 0.43;
        if (lod < 3) {
          box(x + h * 0.099 * sin(a), y + h * (0.46 + j * 0.036), z + h * 0.099 * cos(a), h * 0.014, h * 0.49, h * 0.014, wood, 1, a - PI / 2, -0.42);
          if (lod < 2) box(x + h * 0.145 * sin(a), y + h * (0.57 + j * 0.036), z + h * 0.145 * cos(a), h * 0.007, h * 0.22, h * 0.007, wood, 1, a - PI / 2, 0.18);
        }
        if (!look.bareBroadleaf) {
          const leaf = look.blossom && j % 2 ? look.blossom : look.leaf;
          put(4, x + h * 0.18 * sin(a), y + h * (0.63 + j * 0.026), z + h * 0.18 * cos(a), h * 0.225, h * 0.235, h * 0.213, C(leaf).multiplyScalar(rr));
        }
      }
    }
  }

  // The road and its furniture (study.js). The meadow is 220 m as in GPT; it reaches under the
  // far terrain's 150 m hole, and its 14 m depth keeps the viewer's framing at eye height.
  box(0, -7.05, 0, 300, 14, 300, grass, GRASS);
  box(0, -0.095, 0, 6.5, 0.19, 180, '#515660', ROAD);
  if (lod < 3) for (let z = -74; z <= 74; z += 8) box(0, 0.005, z, 0.106, 0.009, 3, '#e5e4d7', MARKING);
  for (const k of [-1, 1]) {
    if (lod < 3) box(k * 3.06, 0.006, 0, 0.094, 0.01, 180, '#ebeade', MARKING);
    box(k * 3.52, -0.055, 0, 0.54, 0.065, 180, S, 7);
    if (response.snowCover >= 0.35 && lod < 3) {
      stream(`banks${k}`);
      const step = [1.25, 1.25, 2.5][lod]!;
      for (let z = -65; z < 65; z += step) put(4, k * 3.53, -0.12, z, 0.49, 0.31 + rand() * 0.21, 1.23 * step / 1.25, '#e6e9eb', BANK);
    }
    if (lod < 3) {
      for (let z = -56; z <= 56; z += 14) {
        box(k * 3.57, 0.42, z, 0.125, 0.98, 0.13, '#eeeeeb');
        box(k * 3.57, 0.716, z, 0.13, 0.22, 0.14, D);
        if (lod < 2) box(k * 3.57, 0.716, z + 0.072, 0.07, 0.129, 0.009, '#ffefb5');
      }
      for (let z = -28; z < 45; z += 2) {
        if (k < 0 && z > -8 && z < 6) continue;
        box(k * 4.55, 0.51, z, 0.12, 1.18, 0.13, B, 1);
        for (const y of [0.39, 0.84]) box(k * 4.55, y, z, 0.076, 0.115, 2, B, 1);
      }
    }
    for (let z = -55; z < 55; z += 22) {
      const x = k * 4.02;
      box(x, 2.15, z, 0.098, 4.43, 0.098, D);
      box(x - k * 0.41, 4.32, z, 0.93, 0.08, 0.109, D);
      box(x - k * 0.81, 4.22, z, 0.46, 0.156, 0.34, D);
      box(x - k * 0.81, 4.116, z, 0.416, 0.086, 0.299, '#fff7d4', LAMP);
    }
  }
  const fieldTrees = [130, 130, 65, 30][lod]!;
  for (let j = 0; j < fieldTrees; j++) {
    stream(`field-tree${j}`);
    const x = (rand() < 0.5 ? -1 : 1) * (20 + rand() * 60), z = rand() * 140 - 70, h = 7 + rand() * 13;
    tree(x, z, h, true);
  }
  for (const [x, z, h, p] of [[-7, 16, 12, 0], [7, 12, 13, 1], [6, 3, 9, 0], [-6, -10, 12, 1], [7, -12, 14, 1], [8, -24, 16, 0], [-6, -26, 10, 0], [-11, 21, 13, 1], [11, 21, 10, 0], [-6, -41, 13, 1], [5, -48, 16, 1]] as const) {
    stream(`road-tree${x},${z}`);
    tree(x, z, h, !!p);
  }
  if (lod === 0) {
    stream('tufts');
    for (let j = 0; j < 300; j++) {
      const x = (rand() < 0.5 ? -1 : 1) * (4.7 + rand() * 9), z = rand() * 67 - 33;
      put(2, x, 0.036, z, 0.047, 0.205, 0.043, grass);
      if (look.flowers) put(1, x, 0.148, z, 0.042, 0.042, 0.042, j % 2 ? '#fff7cf' : '#efbd52');
    }
  }

  // Houses (GPT's house(s, k, d, w, h, depth)): the road is GPT's route, x across, z = 32 − s.
  function house(s: number, k: number, d: number, w: number, h: number, depth = 7): void {
    const x = k * (d + depth / 2), y = 0, z = 32 - s, angle = 0;
    const roof = rand() > 0.58 ? '#915945' : '#595c5a';
    const c = ['#eadbbd', '#d3b58c', '#eae4d5', '#c6b798'][Math.floor(rand() * 4)]!;
    const part = (dx: number, dy: number, dz: number, ww: number, hh: number, ll: number, col: string, m = PLAIN, rot = 0) =>
      box(x + cos(angle) * dx + sin(angle) * dz, y + dy, z + sin(angle) * dx - cos(angle) * dz, ww, hh, ll, col, m, -angle, rot);
    part(0, h / 2 - 0.23, 0, depth, h + 0.46, w, c, 0);
    for (const b of [-1, 1]) part(b * depth * 0.25, h + 0.69, 0, depth * 0.61, 0.29, w + 0.98, roof, 3, -b * 0.411);
    part(0, h + 0.128, 0, depth * 0.685, 1.19, w - 0.07, c, 0);
    part(0, h + 1.03, 0, depth * 0.245, 0.84, w - 0.09, c, 0);
    part(-k * depth * 0.24, h + 1.85, 1, 0.6, 2.22, 0.6, stone, 10);
    const detail = lod < 2;
    if (lod < 3) {
      for (const a of [-1, 1]) for (const v of [1.64, 4.38]) {
        const u = a * 1.61, front = -w / 2;
        part(u, v, front - 0.025, 1.15, 1.52, 0.09, pale);
        part(u, v, front - 0.089, 0.96, 1.32, 0.055, '#334958', a === 1 ? LIT_WINDOW : PLAIN);
        if (detail) {
          part(u, v, front - 0.13, 0.046, 1.34, 0.054, pale);
          part(u, v, front - 0.13, 1, 0.052, 0.054, pale);
          part(u, v - 0.78, front - 0.13, 1.37, 0.089, 0.29, stone, 2);
        }
        for (const b of [-1, 1]) part(u + b * 0.84, v, front - 0.065, 0.47, 1.45, 0.12, '#435948', 1);
      }
    }
    const edge = -k * depth / 2;
    part(edge, 0.27, 0, 0.095, 0.66, w, stone, 8);
    const shade = rand() > 0.6 ? '#763c2c' : '#37564b';
    if (lod < 3) {
      for (let a = -1; a <= 1; a++) for (let b = 0; b < Math.floor(h / 2.8); b++) {
        const u = a * w * 0.301, v = 1.63 + b * 2.76;
        if (!a && !b) { part(edge - k * 0.075, 1.15, 0, 0.18, 2.45, 1.39, wood, 1); continue; }
        part(edge - k * 0.028, v, u, 0.119, 1.46, 1.21, white);
        part(edge - k * 0.103, v, u, 0.071, 1.27, 1.036, '#334958', (a + b) % 2 ? LIT_WINDOW : PLAIN);
        if (detail) {
          part(edge - k * 0.16, v, u, 0.061, 1.27, 0.045, pale);
          part(edge - k * 0.16, v, u, 0.061, 0.05, 1.07, pale);
          part(edge - k * 0.16, v - 0.756, u, 0.29, 0.093, 1.36, pale);
        }
        for (const l of [-1, 1]) part(edge - k * 0.085, v, u + l * 0.838, 0.15, 1.39, 0.48, shade);
      }
    }
  }
  stream('houses');
  for (const k of [-1, 1]) for (const z of k === 1 ? [-4, -35, -59] : [0, -18, -51]) house(32 - z, k, 5.7, 9.7, 6.1);

  // Instancing: one mesh per GPT shape and layer.
  const segments = lod >= 2 ? 6 : 8;
  const geos = [
    new THREE.BoxGeometry(),
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.ConeGeometry(1, 1, segments),
    new THREE.CylinderGeometry(1, 1, 1, lod >= 2 ? 5 : 9),
    new THREE.IcosahedronGeometry(1, lod >= 2 ? 0 : 1),
  ];
  const uniforms: StudyUniforms = {
    clockWind: { value: 0 },
    clearance: { value: ['cleared', 'partial', 'tracks'].indexOf(state.clearance) },
    day: { value: light.day },
    Haze: { value: state.haze },
    Valley: { value: state.valley },
    winter: { value: response.snowCover },
    wet: { value: response.wetness },
    mist: { value: new THREE.Vector3(light.horizon.r, light.horizon.g, light.horizon.b) },
  };
  const materials: THREE.Material[] = [];
  const object = new THREE.Group();
  object.name = 'light-study';
  const o = new THREE.Object3D();
  for (const [key, list] of [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const [g, l] = key.split(':').map(Number) as [number, number];
    const material = studyMaterial(l, g === 2 || (g === 4 && l === PLAIN), uniforms, ctx);
    materials.push(material);
    const mesh = new THREE.InstancedMesh(geos[g]!, material, list.length);
    list.forEach(([x, y, z, w, h, d, c, ry, rz], j) => {
      o.position.set(x, y, z);
      o.scale.set(w, h, d);
      o.rotation.set(0, ry, rz);
      o.updateMatrix();
      mesh.setMatrixAt(j, o.matrix);
      mesh.setColorAt(j, c);
    });
    mesh.castShadow = (l === PLAIN || l === 1 || l === 3 || l === 0) && list.length < 3000;
    mesh.receiveShadow = true;
    mesh.name = `study-${key}`;
    mesh.computeBoundingSphere();
    mesh.computeBoundingBox();
    object.add(mesh);
  }
  // GPT's rider looked along −z from z = 20; the viewer looks along +z, so the study turns.
  object.rotation.y = Math.PI;
  return {
    object,
    update(seconds) {
      uniforms.clockWind.value = seconds;
    },
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
