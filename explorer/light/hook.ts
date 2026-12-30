/**
 * World light for every lit material of the Explorer, whichever generator made it: the terrain's
 * sun shadow and sky view (explorer/light/terrain-light.ts) and the aerial perspective.
 *
 * Generators build their own materials (MeshStandardMaterial, MeshLambertMaterial, many with
 * their own `onBeforeCompile`), so the Explorer cannot set them up one by one. Instead this module
 * wraps `Material.prototype.onBeforeCompile`: a material's own hook runs first, then `patch`
 * adds the shared uniforms and rewrites three chunks of the shader:
 * - `lights_fragment_begin`: the sun (directional or cascaded light) is multiplied by the
 *   terrain's sun visibility at the fragment's world position (mountains shade the valley) and,
 *   beyond the shadow map, by the baked shadows of trees and buildings;
 * - `lights_fragment_end`: the indirect light (sky and environment) by the terrain's sky view
 *   and the depth under the surrounding canopy and roofs; the hidden sky is replaced by the
 *   bounce of the lit surroundings (`oswBounce`);
 * - `envmap_fragment` of Lambert and Phong materials without their own environment map: removed
 *   (the scene's environment lights them, it is not a reflection that multiplies their colour);
 * - `fog_fragment`: height-dependent haze with extinction and in-scattering towards the sky's
 *   horizon colour, brighter towards the sun, instead of a linear blend.
 * All of it is off while `uniforms.oswLightOn` is 0, so the old look stays one uniform away.
 * Import this module before anything that creates materials (first import of explorer/app.ts).
 * `#light=old` in the URL leaves the hook out entirely (A/B comparison).
 */
import * as THREE from 'three';

export const legacyLight = new URLSearchParams(location.hash.slice(1)).get('light') === 'old';

/** Shared by every patched material (same objects, so one assignment updates all). */
export const lightUniforms = {
  oswLightOn: { value: 0 },
  /** Terrain light texture (RGBA32F, nearest): r terrain shadow height, g mean surface height, b sky view, a shadow height with objects. */
  oswTerrainLight: { value: null as THREE.Texture | null },
  /** x: half size (m), y: grid step (m), z: columns, w: rows. */
  oswTerrainGrid: { value: new THREE.Vector4(1, 1, 1, 1) },
  /** World direction towards the sun. */
  oswSunDir: { value: new THREE.Vector3(0, 1, 0) },
  /** x: extinction per metre at the reference height, y: 1 / scale height, z: reference height, w: clear distance (m). */
  oswHaze: { value: new THREE.Vector4(0, 1 / 1200, 0, 40) },
  /** Haze colour towards the sun (linear, added to the horizon colour by the phase). */
  oswHazeSun: { value: new THREE.Color(0, 0, 0) },
  /** x: strength of the sky view on indirect light (0..1), y: strength of the terrain sun shadow (0..1). */
  oswTerrainMix: { value: new THREE.Vector2(1, 1) },
  /** Reach of the sun's shadow map: focus x, z and radius (m); objects' baked shadows outside. */
  oswShadowArea: { value: new THREE.Vector3(0, 0, 1) },
  /** Irradiance (linear) from the lit surroundings that hide the sky: façades, slopes, crowns. */
  oswBounce: { value: new THREE.Color(0, 0, 0) },
};

const VERTEX_PARS = /* glsl */ `
varying vec3 vOswWorld;
`;
// World position from the view-space position: works for instancing, batching and skinning alike.
const VERTEX_WORLD = /* glsl */ `
vOswWorld = transpose( mat3( viewMatrix ) ) * ( mvPosition.xyz - viewMatrix[ 3 ].xyz );
`;

const FRAGMENT_PARS = /* glsl */ `
#define OSW_LIGHT
// Strength of the backlit slopes' bounce (SKY_VIEW).
#define OSW_AWAY 2.5
varying vec3 vOswWorld;
uniform float oswLightOn;
uniform highp sampler2D oswTerrainLight;
uniform vec4 oswTerrainGrid;
uniform vec3 oswSunDir;
uniform vec4 oswHaze;
uniform vec3 oswHazeSun;
uniform vec2 oswTerrainMix;
uniform vec3 oswShadowArea;
uniform vec3 oswBounce;
// Terrain light at a world x, z: bilinear by hand (float textures need not be filterable).
vec4 oswTerrainAt( vec2 xz ) {
  vec2 g = clamp( ( xz + oswTerrainGrid.x ) / oswTerrainGrid.y, vec2( 0. ), oswTerrainGrid.zw - 1.001 );
  ivec2 i = ivec2( floor( g ) );
  vec2 f = g - vec2( i );
  vec4 a = texelFetch( oswTerrainLight, i, 0 ), b = texelFetch( oswTerrainLight, i + ivec2( 1, 0 ), 0 );
  vec4 c = texelFetch( oswTerrainLight, i + ivec2( 0, 1 ), 0 ), d = texelFetch( oswTerrainLight, i + ivec2( 1, 1 ), 0 );
  return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
}
float oswInside( vec2 xz ) {
  return step( abs( xz.x ), oswTerrainGrid.x ) * step( abs( xz.y ), oswTerrainGrid.x );
}
`;

// After the sun's own shadow map: the terrain's shadow (a point is lit when above the shadow height).
const SUN_VISIBILITY = /* glsl */ `
if ( oswLightOn > .5 ) {
  vec4 oswT = oswTerrainAt( vOswWorld.xz );
  float oswVis = smoothstep( -2.5, -.4, vOswWorld.y - oswT.r );
  // Trees and buildings beyond the shadow map: their surface model, read 4 m
  // towards the sun (at the height of the sun ray there), so an object does not shade itself.
  vec2 oswH = oswSunDir.xz / max( 1e-4, length( oswSunDir.xz ) );
  float oswTan = oswSunDir.y / max( 1e-4, length( oswSunDir.xz ) );
  vec2 oswP = vOswWorld.xz + oswH * 4.;
  float oswObj = smoothstep( -3., -.5, vOswWorld.y + 4. * oswTan - oswTerrainAt( oswP ).a );
  float oswFar = smoothstep( .6, .9, length( vOswWorld.xz - oswShadowArea.xy ) / oswShadowArea.z );
  oswVis *= mix( 1., .15 + .85 * oswObj, oswFar * oswTerrainMix.y );
  directLight.color *= mix( 1., oswVis, oswTerrainMix.y * oswInside( vOswWorld.xz ) );
}
`;

// Sky view of the terrain on the indirect light. The sky a point does not see (terrain around;
// the canopy and roofs above it: forests, streets between houses) is replaced by what hides it,
// lit by the sun and the sky: a neutral to warm bounce (oswBounce), dimmer deep under a canopy
// or between high walls. Shade in a street is then lit by its façades, not by a strip of blue.
const SKY_VIEW = /* glsl */ `
if ( oswLightOn > .5 ) {
  vec4 oswS = oswTerrainAt( vOswWorld.xz );
  float oswDepth = smoothstep( .5, 10., oswS.g - vOswWorld.y );
  float oswSee = mix( 1., oswS.b * ( 1. - .65 * oswDepth ), oswTerrainMix.x * oswInside( vOswWorld.xz ) );
  vec3 oswFill = oswBounce * ( 1. - .3 * oswDepth );
  irradiance *= oswSee;
  iblIrradiance = iblIrradiance * oswSee + oswFill * ( 1. - oswSee );
  // Ground facing away from the sun (a backlit slope) looks across at ground that faces the sun,
  // lit brighter than the mean ground below the sky dome's horizon: the lower part of its view
  // gets the bounce of sunlit surroundings. Walls (normal near horizontal) are left as they are.
  vec3 oswNw = normalize( ( vec4( normal, 0. ) * viewMatrix ).xyz );
  vec2 oswSh = oswSunDir.xz / max( 1e-4, length( oswSunDir.xz ) );
  float oswAway = max( 0., - dot( oswNw.xz, oswSh ) ) * smoothstep( .15, .35, oswNw.y ) * ( 1. - oswNw.y );
  iblIrradiance += OSW_AWAY * oswBounce * oswAway;
  #if defined( RE_IndirectSpecular )
  // Reflections see more open sky than the diffuse light does (along a street, the sky at its end).
  float oswSeeR = mix( 1., oswSee, .6 );
  radiance = radiance * oswSeeR + oswFill * RECIPROCAL_PI * ( 1. - oswSeeR );
  #endif
}
`;

const AERIAL = /* glsl */ `
#ifdef USE_FOG
if ( oswLightOn > .5 ) {
  vec3 oswRay = vOswWorld - cameraPosition;
  float oswD = length( oswRay );
  vec3 oswV = oswRay / max( oswD, 1e-3 );
  // Optical depth of an exponential haze layer (scale height 1 / oswHaze.y above oswHaze.z).
  float oswK = oswHaze.y;
  float oswDy = oswV.y * oswD * oswK;
  float oswLine = abs( oswDy ) > 1e-4 ? ( 1. - exp( - oswDy ) ) / oswDy : 1. - .5 * oswDy;
  float oswDepth = oswHaze.x * max( 0., oswD - oswHaze.w ) * exp( - ( cameraPosition.y - oswHaze.z ) * oswK ) * oswLine;
  float oswTr = exp( - oswDepth );
  float oswMu = max( 0., dot( oswV, oswSunDir ) );
  vec3 oswIn = fogColor + oswHazeSun * ( .25 * oswMu * oswMu + .75 * pow( oswMu, 12. ) );
  #ifdef TONE_MAPPING
  oswIn = toneMapping( oswIn );
  #endif
  oswIn = linearToOutputTexel( vec4( oswIn, 1. ) ).rgb;
  gl_FragColor.rgb = gl_FragColor.rgb * oswTr + oswIn * ( 1. - oswTr );
} else {
  #include <fog_fragment>
}
#else
#include <fog_fragment>
#endif
`;

const DIR_LIGHT_INFO = 'getDirectionalLightInfo( directionalLight, directLight );';
/** The cascaded sun (SunLight, the high setting) gets the same. */
const SUN_LIGHT_INFO = 'getSunLightInfo( sunLight, directLight );';

/** Adds the world light to a compiled shader of a lit material (idempotent). */
function patch(material: THREE.Material, shader: THREE.WebGLProgramParametersWithUniforms): void {
  if ((material as THREE.ShaderMaterial).isShaderMaterial) return;
  const vs = shader.vertexShader, fs = shader.fragmentShader;
  if (fs.includes('#define OSW_LIGHT')) return;
  if (!vs.includes('#include <fog_vertex>') || !fs.includes('#include <lights_fragment_begin>')) return;
  const begin = THREE.ShaderChunk.lights_fragment_begin;
  if (!begin.includes(DIR_LIGHT_INFO)) return;
  Object.assign(shader.uniforms, lightUniforms);
  shader.vertexShader = VERTEX_PARS + vs.replace('#include <fog_vertex>', '#include <fog_vertex>\n' + VERTEX_WORLD);
  // Lambert and Phong materials get the scene's environment as diffuse sky light (three r18x),
  // but also multiply their colour by its reflection (`envmap_fragment`, combine Multiply,
  // reflectivity 1): grass and leaves turned as dark as the ground below the horizon. Without an
  // environment map of their own they keep the light and lose the reflection.
  const matte = ((material as THREE.MeshLambertMaterial).isMeshLambertMaterial || (material as THREE.MeshPhongMaterial).isMeshPhongMaterial) && !(material as THREE.MeshLambertMaterial).envMap;
  shader.fragmentShader =
    FRAGMENT_PARS +
    (matte ? fs.replace('#include <envmap_fragment>', '') : fs)
      .replace('#include <lights_fragment_begin>', begin.replace(DIR_LIGHT_INFO, DIR_LIGHT_INFO + '\n' + SUN_VISIBILITY).replace(SUN_LIGHT_INFO, SUN_LIGHT_INFO + '\n' + SUN_VISIBILITY))
      .replace('#include <lights_fragment_end>', SKY_VIEW + '\n#include <lights_fragment_end>')
      .replace('#include <fog_fragment>', AERIAL);
}

if (!legacyLight) {
  const own = new WeakMap<THREE.Material, (shader: THREE.WebGLProgramParametersWithUniforms, renderer: THREE.WebGLRenderer) => void>();
  const none = THREE.Material.prototype.onBeforeCompile;
  Object.defineProperty(THREE.Material.prototype, 'onBeforeCompile', {
    configurable: true,
    get(this: THREE.Material) {
      const hook = own.get(this);
      return (shader: THREE.WebGLProgramParametersWithUniforms, renderer: THREE.WebGLRenderer) => {
        hook?.call(this, shader, renderer);
        patch(this, shader);
      };
    },
    set(this: THREE.Material, fn) {
      own.set(this, fn);
    },
  });
  // The default cache key is the hook's source: keep it the material's own hook, not the wrapper.
  THREE.Material.prototype.customProgramCacheKey = function (this: THREE.Material) {
    // A hook set before this module ran is an own property, not in the map.
    return (own.get(this) ?? (Object.hasOwn(this, 'onBeforeCompile') ? this.onBeforeCompile : none)).toString();
  };
}
