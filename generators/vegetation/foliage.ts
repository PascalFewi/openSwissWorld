/**
 * Foliage light for the vegetation materials (cards.ts: leaf and needle cards, crown cores,
 * far silhouettes; ground plants and hedges share them):
 *
 * - **Crown normals.** Leaf cards carry the normal of their crown's envelope, not of the card
 *   (cards.ts `Collector.crown`), so a crown is lit as one volume: bright on the sun side, darker
 *   on the far side and underneath, instead of a flicker of randomly facing cards. These normals
 *   are not flipped on back faces (a card seen from behind belongs to the same side of the crown).
 * - **Wrapped diffuse light.** Light reaches a little past the terminator (leaves scatter it), so
 *   the shaded side of a crown is not flat black.
 * - **Translucency.** Looking towards the sun through a crown, its far side glows: sunlight
 *   through leaves, strongest where the crown faces away from the sun.
 * - **Wind.** Trees bend a little from the foot (more towards the top), leaves and needles
 *   flutter; the phase comes from the instance position, so neighbours do not move in step.
 *   About ten shader instructions per vertex, no extra draw calls. The sun's shadow map does
 *   not follow the sway (a few centimetres).
 *
 * Every rule is general: the material does not know which tree or which place it draws. The
 * Explorer's world light (explorer/light/hook.ts) still applies on top, as for every material.
 */
import * as THREE from 'three';

/** Shared by every foliage material (one assignment animates all of them). */
export const windUniforms = {
  oswWindTime: { value: 0 },
};

/** Sway of trees and shrubs (FoliageOptions.sway). */
export const TREE_SWAY = 0.00018;

export interface FoliageOptions {
  /** Sunlight through the leaves (cards and silhouettes, not bark). */
  translucent: boolean;
  /**
   * Sway of the whole plant from its foot: displacement per (height above the foot)², in the
   * geometry's own units (0: none). Trees `TREE_SWAY` (about 10 cm at the top of a 20 m tree).
   */
  sway: number;
  /** Leaf and needle flutter (cards). */
  flutter: boolean;
  /** Light wrap past the terminator, 0 (none) … 1. */
  wrap: number;
}

const LAMBERT = (o: FoliageOptions) => /* glsl */ `
varying vec3 vViewPosition;

struct LambertMaterial {
	vec3 diffuseColor;
	float specularStrength;
};

void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	float oswNL = dot( geometryNormal, directLight.direction );
	float dotNL = saturate( ( oswNL + ${o.wrap.toFixed(3)} ) / ${(1 + o.wrap).toFixed(3)} );
	vec3 irradiance = dotNL * directLight.color;
	${
    o.translucent
      ? `// Sunlight through the leaves: towards the sun, on the side of the crown that faces away from it.
	float oswBack = pow( saturate( dot( geometryViewDir, - directLight.direction ) ), 3.0 );
	irradiance += directLight.color * oswBack * 0.75 * saturate( 0.35 - 0.65 * oswNL );`
      : ''
  }
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}

void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}

#define RE_Direct				RE_Direct_Lambert
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Lambert
`;

const SWAY = (o: FoliageOptions) => /* glsl */ `
#ifdef USE_INSTANCING
	vec3 oswRoot = instanceMatrix[ 3 ].xyz;
#else
	vec3 oswRoot = modelMatrix[ 3 ].xyz;
#endif
	float oswPhase = dot( oswRoot.xz, vec2( 0.071, 0.113 ) );
	float oswUp = max( transformed.y, 0.0 );
	${
    o.sway
      ? `// The plant bends from its foot.
	vec2 oswGust = vec2( sin( oswWindTime * 0.83 + oswPhase ) + 0.35 * sin( oswWindTime * 2.1 + 1.7 * oswPhase ), 0.5 * cos( oswWindTime * 0.67 + 1.3 * oswPhase ) );
	transformed.xz += oswGust * oswUp * oswUp * ${o.sway.toExponential(3)};`
      : ''
  }
	${
    o.flutter
      ? `// Leaves and needles flutter, a little more in the upper crown.
	float oswF = dot( position, vec3( 1.7, 2.3, 1.9 ) ) + 3.0 * oswPhase;
	transformed += 0.022 * oswUp / ( oswUp + 1.5 ) * vec3( sin( oswWindTime * 4.7 + oswF ), 0.4 * sin( oswWindTime * 6.1 + 1.3 * oswF ), cos( oswWindTime * 5.3 + oswF ) );`
      : ''
  }
`;

function tick(): void {
  windUniforms.oswWindTime.value = performance.now() / 1000;
}

/** Turns a Lambert material into a foliage material (see the file comment). */
export function foliageMaterial(material: THREE.MeshLambertMaterial, options: FoliageOptions): THREE.MeshLambertMaterial {
  const o = options;
  const key = `osw-foliage|${o.translucent ? 1 : 0}|${o.sway}|${o.flutter ? 1 : 0}|${o.wrap.toFixed(3)}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.oswWindTime = windUniforms.oswWindTime;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''))
      .replace('#include <lights_lambert_pars_fragment>', LAMBERT(o));
    if (o.sway || o.flutter)
      shader.vertexShader = 'uniform float oswWindTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY(o));
  };
  material.customProgramCacheKey = () => key;
  if (o.sway || o.flutter) material.onBeforeRender = tick;
  material.userData.oswFoliage = true;
  return material;
}
