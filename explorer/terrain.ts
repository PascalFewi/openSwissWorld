/**
 * The terrain of an area package: swissALTI3D heights (carved under roads and water by the
 * pipeline) as 8 × 8 chunks at full resolution, with SWISSIMAGE draped on top. Near the camera
 * a fine brightness grain adds detail where the aerial image is blurred, chosen by what the photo
 * shows and by the ground rule's surface material (see GROUND_GLSL), keeping the aerial colour.
 */
import * as THREE from 'three';
import type { MaterialKit } from '../core/materials.ts';

export interface TerrainInfo {
  cols: number;
  rows: number;
  stepM: number;
  minM: number;
  scaleM: number;
}

export class Heightfield {
  readonly h: Float32Array;
  readonly cols: number;
  readonly rows: number;
  readonly step: number;
  readonly half: number;

  constructor(info: TerrainInfo, raw: ArrayBuffer, baseM: number) {
    const q = new Uint16Array(raw);
    this.cols = info.cols;
    this.rows = info.rows;
    this.step = info.stepM;
    this.half = ((info.cols - 1) * info.stepM) / 2;
    this.h = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) this.h[i] = info.minM + q[i]! * info.scaleM - baseM;
  }

  /** Height at x, z (local frame) on the drawn terrain triangles; clamped at the edges. */
  at(x: number, z: number): number {
    const c = THREE.MathUtils.clamp((x + this.half) / this.step, 0, this.cols - 1.001);
    const r = THREE.MathUtils.clamp((z + this.half) / this.step, 0, this.rows - 1.001);
    const c0 = Math.floor(c), r0 = Math.floor(r);
    const fc = c - c0, fr = r - r0;
    const i = r0 * this.cols + c0;
    const h = this.h;
    // On the terrain mesh's own triangles (diagonal from (c+1, r) to (c, r+1), see `buildTerrain`),
    // not bilinear: what stands or lies on the ground meets the surface that is drawn.
    const a = h[i]!, b = h[i + 1]!, e = h[i + this.cols]!, f = h[i + this.cols + 1]!;
    return fc + fr <= 1 ? a + (b - a) * fc + (e - a) * fr : f + (e - f) * (1 - fc) + (b - f) * (1 - fr);
  }

  /** First hit of a ray with the terrain (marching, then refining), or null. */
  raycast(ray: THREE.Ray, maxDistance = 6000): THREE.Vector3 | null {
    const p = new THREE.Vector3();
    let prev = 0;
    let entered = false;
    for (let t = 0; t < maxDistance; t += Math.max(0.5, t * 0.01)) {
      ray.at(t, p);
      // From outside the area (the overview eye) the ray may still come in; once out again, no hit.
      if (Math.abs(p.x) > this.half + 50 || Math.abs(p.z) > this.half + 50) {
        if (entered) return null;
        prev = t;
        continue;
      }
      entered = true;
      if (p.y < this.at(p.x, p.z)) {
        let lo = prev, hi = t;
        for (let k = 0; k < 20; k++) {
          const m = (lo + hi) / 2;
          ray.at(m, p);
          if (p.y < this.at(p.x, p.z)) hi = m;
          else lo = m;
        }
        return ray.at(hi, p);
      }
      prev = t;
    }
    return null;
  }
}

export interface GroundLayers {
  /** Texture layer + 1 per land-cover pixel (0: none), row 0 north, size × size. */
  layers: Uint8Array;
  /** Open-ground slot per land-cover pixel (0: none; see `open`), same grid as `layers`. */
  slots: Uint8Array;
  /**
   * Per open-ground slot (at most OPEN_SLOTS), OPEN_STRIDE floats (5 vec4): flowers per m²
   * (catalogue scatter rate × chance), 1 if open ground (shadow lift), typical lit luminance of
   * the slot in this area's photo, 0; three flower colours (linear RGB, 0); the typical lit colour.
   */
  open: Float32Array;
  /** 255 where a paved ground way (placements.json `groundWays`) covers the pixel, same grid. */
  ways: Uint8Array;
  size: number;
  /**
   * Per library layer, 4 floats: 1 / repeat in metres, mean luminance of its colour map (the
   * detail is normalised to it, so it never shifts the aerial brightness), 1 if vegetation, 0.
   */
  info: Float32Array;
  /**
   * Per library layer, 4 floats: the typical colour of the photo where the land cover gives that
   * layer (linear red and green divided by its luminance; blue follows from them), how far a
   * typical pixel's colour lies from it (the 75th percentile) and the typical lit luminance (the
   * 60th percentile); zeros where the area has too few such pixels. See `classColours`.
   */
  classes?: Float32Array;
  /** Layer of the vegetation grain (grass) and of the hard-surface grain (asphalt), or -1. */
  grass: number;
  grain: number;
}

/**
 * Ground detail on top of the aerial image. The photo stays the colour; the detail only modulates
 * its brightness (±22 % at most, mean 1), and only where the photo agrees with it:
 * - each pixel of the aerial image is classified in the shader: vegetation (excess green),
 *   grey hard surface (low saturation), shadow (dark) and roofs or bare soil (warm, red-brown);
 * - vegetation gets the grass grain, grey ground the land cover's hard material (asphalt, gravel,
 *   rock, cobbles where a square is mapped) or the asphalt grain, shadows and roofs nothing; so a
 *   lawn in a residential polygon gets grass, a lane through a meadow gets grain;
 * - each grain is two samples (the material at its scale + a fine grain at 0.57× and rotated 37°)
 *   so the tile repeat does not show;
 * - it fades where the screen pixel footprint gets as coarse as the aerial pixel (the photo has the detail
 *   there) and beyond 90–180 m.
 * On open ground (grassland, crops, gardens: the ground surface's catalogue group) two more rules:
 * - shadow lift: SWISSIMAGE has the shadows of trees and buildings baked in, which the 3D scene
 *   casts again (and where the photo's tree is not modelled, a black hole is left). A pixel much
 *   darker than its 12 m neighbourhood (a coarse mip of the photo) is lifted towards it;
 * - flowers: the surface's catalogue scatter (flowered parts: rate × chance, their colours) as
 *   procedural dots on a world-anchored 0.22 m grid, clustered by two value noises, only where the
 *   photo shows vegetation; past the dot size the dots become their mean coverage (no shimmer).
 *   Within 30 m the flowers are 3D plants instead (meadow.ts), so the dots start beyond it.
 */
export const OPEN_SLOTS = 16;
export const OPEN_STRIDE = 20;
/**
 * Flower heads per flowered catalogue tuft (the catalogue's scatter is GPT's sparse showroom
 * density, one flower per eight tufts): about early summer, before the first hay cut.
 */
const BLOOM = 12;
const GROUND_GLSL = /* glsl */ `
uniform highp sampler2DArray oswColour;
uniform highp sampler2DArray oswNormal;
vec2 oswGroundRelief = vec2(0.);
uniform sampler2D uLc, uInfo, uOverlay;
uniform float uLayers, uHalf, uDetail, uTexel, uGrass, uGrain, uOverlayOn, uBloom;
uniform vec4 uOpen[${OPEN_SLOTS * 5}];
uniform sampler2D uOpenMask, uWayMask, uClass;
uniform vec2 uPhotoSun;
varying vec3 vGroundWorld;
float oswHash(vec2 p) {
  uvec2 q = uvec2(ivec2(floor(p)) + 1048576);
  uint h = (q.x * 1597334677u) ^ (q.y * 3812015801u);
  h = (h ^ (h >> 15)) * 2246822519u;
  h ^= h >> 13;
  return float(h) * (1. / 4294967296.);
}
float oswNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(oswHash(i), oswHash(i + vec2(1, 0)), f.x), mix(oswHash(i + vec2(0, 1)), oswHash(i + 1.), f.x), f.y);
}
vec4 oswGroundInfo(float l) { return texture(uInfo, vec2((l + .5) / uLayers, .5)); }
// Relative brightness of a library layer at p (metres), 0 = the layer's mean.
float oswGroundGrain(vec2 p, vec2 dx, vec2 dy, float l) {
  vec4 i = oswGroundInfo(l);
  vec3 c = textureGrad(oswColour, vec3(p * i.r, l), dx * i.r, dy * i.r).rgb;
  return dot(c, vec3(.2126, .7152, .0722)) / i.g - 1.;
}
// Steep ground: a layer sampled on the three world planes (triplanar, weights from the ground
// normal n), so its grain is not stretched down a slope; a plane under 6 % weight is skipped.
float oswTriGrain(vec3 w, vec3 dx, vec3 dy, vec3 n, float l) {
  vec3 b = pow(abs(n), vec3(4.));
  b /= b.x + b.y + b.z;
  b *= step(.06, b);
  b /= b.x + b.y + b.z;
  float g = 0.;
  if (b.y > 0.) g += b.y * oswGroundGrain(w.xz, dx.xz, dy.xz, l);
  if (b.z > 0.) g += b.z * oswGroundGrain(w.xy, dx.xy, dy.xy, l);
  if (b.x > 0.) g += b.x * oswGroundGrain(w.zy, dx.zy, dy.zy, l);
  return g;
}
// The land cover's class (a general rule, every class): cc is the typical photo colour of the
// class in this area (classColours: chroma cc.rg, spread cc.b, lit luminance cc.a), blurred
// across class boundaries (classColourMap).
// Colour that contradicts the class: cars, roofs, awnings and the smears they leave where the
// photo was cleared of the ways are strongly coloured pixels far from the class colour (a red
// patch on a lawn, a green or red one on a paved square). Such a pixel takes the class colour
// at its own brightness. Grey pixels are left (shade, gravel or an unmapped path are plausible
// on any class), and so are colours within the class's usual spread, and leaf-green pixels on
// a class whose ground is not vegetation (oswClassVeg 0: lawns and gardens between houses).
// Deep shade the scene does not cast (a slope or building shadow in the photo, dense canopy
// with no 3D trees on it): a pixel under half its class's lit luminance is lifted towards
// 70 % of it, its colour towards the class colour (shade in the photo is blue).
// Applied to the pixel and to the delight's neighbourhood samples alike, so the delight
// does not bring the smear or the shade back from the coarser photo.
float oswClassVeg = 1.;
vec3 oswClassFix(vec3 c, vec4 cc) {
  const vec3 Yc = vec3(.2126, .7152, .0722);
  vec3 typ = vec3(cc.r, cc.g, (1. - Yc.r * cc.r - Yc.g * cc.g) / Yc.b);
  float lk = max(dot(c, Yc), .002);
  vec3 cp = c / lk;
  float sat = length(cp - 1.), off = length(cp - typ);
  float kc = smoothstep(1.1 * cc.b + .04, 2. * cc.b + .12, off) * smoothstep(.08, .2, sat);
  kc *= 1. - (1. - oswClassVeg) * smoothstep(.1, .25, cp.g - max(cp.r, cp.b));
  cp = mix(cp, typ, kc);
  float ks = smoothstep(.5, .25, lk / cc.a);
  float lt = mix(lk, max(lk, .7 * cc.a), ks);
  cp = mix(cp, typ, .6 * ks);
  return cp * lt;
}
vec3 oswTriColour(vec3 w, vec3 dx, vec3 dy, vec3 n, float l, float r) {
  vec3 b = pow(abs(n), vec3(4.));
  b /= b.x + b.y + b.z;
  b *= step(.06, b);
  b /= b.x + b.y + b.z;
  vec3 c = vec3(0.);
  if (b.y > 0.) c += b.y * textureGrad(oswColour, vec3(w.xz * r, l), dx.xz * r, dy.xz * r).rgb;
  if (b.z > 0.) c += b.z * textureGrad(oswColour, vec3(w.xy * r, l), dx.xy * r, dy.xy * r).rgb;
  if (b.x > 0.) c += b.x * textureGrad(oswColour, vec3(w.zy * r, l), dx.zy * r, dy.zy * r).rgb;
  return c;
}
// Tangent-space relief (x east, y north) of a library layer at p, weighted.
void oswGroundBump(vec2 p, vec2 dx, vec2 dy, float l, float w) {
  float r = oswGroundInfo(l).r;
  oswGroundRelief += w * (textureGrad(oswNormal, vec3(p * r, l), dx * r, dy * r).xy * 2. - 1.);
}
`;

const GROUND_FRAGMENT = /* glsl */ `
{
  vec2 gp = vGroundWorld.xz, dpx = dFdx(gp), dpy = dFdy(gp);
  vec3 gw = vGroundWorld, dwx = dFdx(gw), dwy = dFdy(gw);
  vec3 gn = normalize(cross(dwx, dwy));
  gn *= sign(gn.y + 1e-4);
  // Steep ground (beyond about 35°): the photo, seen from above, is stretched down the slope.
  float steep = 1. - smoothstep(.55, .82, gn.y);
  // The photo's own sun (photoSun): a slope facing it is brighter in the photo, one facing
  // away darker. Divided out here (smooth terrain normal), the scene's sun shades it again.
  vec3 nW = normalize((vec4(vNormal, 0.) * viewMatrix).xyz);
  float photoK = clamp(exp(-dot(uPhotoSun, nW.xz)), .55, 2.);
  vec2 lc = (gp + uHalf) / (2. * uHalf);
  if (uOverlayOn > .5) {
    vec4 o = texture(uOverlay, lc);
    diffuseColor.rgb = mix(diffuseColor.rgb, o.rgb, o.a);
  } else {
    diffuseColor.rgb *= photoK;
    vec4 lcv = texture(uLc, lc);
    int slot = int(floor(lcv.g * 255. + .5)) * 5;
    vec4 op = uOpen[slot];
    float dist = length(vViewPosition);
    float fp = sqrt(length(dpx) * length(dpy)); // pixel footprint (area), metres
    float openW = texture(uOpenMask, lc).r; // open ground, filtered: no land-cover staircase
    float way = texture(uWayMask, lc).r * uDetail; // a paved ground way, filtered
    if (openW > .01 && uDetail > .5) {
      // Shadow lift: a pixel much darker than its 12 m neighbourhood or than the typical lit
      // ground of its surface in this area (op.b, its luminance) is lifted to that level, its
      // colour pulled towards the typical lit colour (shadows in the photo are blue).
      vec3 nb = texture(map, vMapUv, 5.).rgb * photoK;
      // At the edge of open ground (filtered mask, the pixel itself not open) the neighbourhood only.
      vec3 typ = op.g > .5 ? uOpen[slot + 4].rgb : nb;
      float ln = dot(nb, vec3(.2126, .7152, .0722)), lp = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
      float ref = max(ln, .9 * op.b);
      float k = clamp(ref / max(lp, .002), 1., 5.);
      float sh = smoothstep(1.4, 2.2, k) * openW;
      vec3 lifted = mix(diffuseColor.rgb * k, typ * (lp * k / max(dot(typ, vec3(.2126, .7152, .0722)), .002)), .5);
      diffuseColor.rgb = mix(diffuseColor.rgb, lifted, .85 * sh);
    }
    vec4 cc = vec4(0.);
    if (uDetail > .5 && way < .99) {
      cc = texture(uClass, lc) * vec4(2., 2., 1., .5);
      float Lc = floor(lcv.r * 255. + .5) - 1.;
      if (Lc >= 0.) oswClassVeg = oswGroundInfo(Lc).b;
      if (cc.a > 0.) diffuseColor.rgb = mix(diffuseColor.rgb, oswClassFix(diffuseColor.rgb, cc), 1. - way);
    }
    if (uDetail > .5) {
      // Delight (every ground but paved ways): SWISSIMAGE has the sun's shading, the shadows of
      // trees, buildings and slopes and dark crowns baked in, which fight the scene's own light.
      // The colour is kept from the photo at about 25 m (fields, meadows, scree fans), its
      // brightness at about 100 m (or the surface's typical lit level on open ground) where
      // that is brighter; the finer photo contrast is compressed, darks much more than lights.
      // Near the camera the material grain and the real light carry the detail instead.
      const vec3 Y = vec3(.2126, .7152, .0722);
      vec3 c0 = diffuseColor.rgb, lo = texture(map, vMapUv, 6.).rgb * photoK, wide = texture(map, vMapUv, 8.).rgb * photoK;
      if (cc.a > 0.) {
        lo = oswClassFix(lo, cc);
        wide = oswClassFix(wide, cc);
      }
      float lp = max(dot(c0, Y), .002), ll = max(dot(lo, Y), .002);
      float lref = max(ll, .8 * dot(wide, Y));
      if (op.g > .5) lref = max(lref, .85 * op.b * openW);
      float t = lp / ll;
      float tc = t < 1. ? pow(t, .3) : pow(t, .55);
      tc = mix(tc, 1., .85 * steep);
      vec3 chroma = mix(c0 / lp, lo / ll, mix(.65, 1., steep));
      // Shadows in the photo are blue: the chroma of a dark pixel is the neighbourhood's.
      chroma = mix(chroma, lo / ll, smoothstep(.9, .5, t));
      // A shadow wider than 25 m (a slope, a stand of trees) takes the colour at 100 m, and no
      // ground keeps the blue cast of shade: blue at most the brighter of red and green.
      float lw = max(dot(wide, Y), .002);
      chroma = mix(chroma, wide / lw, smoothstep(.85, .55, ll / lw));
      // A whole neighbourhood in shade (the valley side at the hour of the flight) has no colour
      // left: open ground takes the typical lit colour of its surface in this area.
      if (op.g > .5) {
        vec3 tp = uOpen[slot + 4].rgb;
        chroma = mix(chroma, tp / max(dot(tp, Y), .002), openW * smoothstep(.8, .45, ll / max(op.b, .002)));
      }
      chroma.b = min(chroma.b, max(chroma.r, chroma.g));
      vec3 delit = chroma * lref * tc;
      // A toe: deep shade and dense canopy (forest seen from afar) stay dark green, not black.
      float ld = dot(delit, Y);
      delit *= sqrt(ld * ld + .0025) / max(ld, 1e-4);
      diffuseColor.rgb = mix(c0, delit, 1. - way);
    }
    vec3 s = sqrt(max(diffuseColor.rgb, 0.)); // about sRGB: the classes are read like the photo looks
    float lum = dot(s, vec3(.299, .587, .114));
    float lit = smoothstep(.10, .20, lum);
    float veg = smoothstep(.03, .10, 2. * s.g - s.r - s.b);
    if (op.r > 0. && uBloom > 0. && uDetail > .5 && dist < 260.) {
      // Flowers: one candidate per 0.22 m cell, clustered in patches of 5–25 m.
      const float CS = .15;
      vec2 cp = gp / CS, ci = floor(cp);
      float patchy = .65 * oswNoise(gp / 6.5) + .55 * oswNoise(gp / 23. + 31.7);
      float pick = oswHash(ci + 5.) * 3.;
      // Each species flowers in its own patches (a second noise per colour).
      float own = oswNoise(gp / 4. + floor(pick) * 17.3);
      float prob = clamp(op.r * uBloom * 2.2 * smoothstep(.3, 1.05, patchy) * smoothstep(.25, .75, own) * CS * CS, 0., .85);
      float r = .012 + .02 * oswHash(ci + 71.);
      vec2 o = .3 + .4 * vec2(oswHash(ci + 13.), oswHash(ci + 29.));
      float d = length(fract(cp) - o) * CS;
      float aa = .6 * fp + .002;
      float cov = step(oswHash(ci), prob) * (1. - smoothstep(r - aa, r + aa, d));
      float far = smoothstep(.01, .04, fp);
      cov = mix(cov, prob * 3.1416 * .0005 / (CS * CS), far);
      vec3 fc = pick < 1. ? uOpen[slot + 1].rgb : pick < 2. ? uOpen[slot + 2].rgb : uOpen[slot + 3].rgb;
      fc = mix(fc, (uOpen[slot + 1].rgb + uOpen[slot + 2].rgb + uOpen[slot + 3].rgb) / 3., far);
      // Lit like the grass around (a flower in a dark patch is dark), a little brighter.
      float gl = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
      fc *= clamp(gl / .09, .35, 1.1);
      diffuseColor.rgb = mix(diffuseColor.rgb, fc, .9 * cov * veg * lit * smoothstep(26., 36., dist) * (1. - smoothstep(150., 260., dist)));
    }
    float near = (1. - smoothstep(.7 * uTexel, 3. * uTexel, fp)) * (1. - smoothstep(90., 180., dist)) * uDetail;
    if (near > .001) {
      float mx = max(s.r, max(s.g, s.b)), mn = min(s.r, min(s.g, s.b));
      float warm = smoothstep(.05, .12, s.r - s.g);
      float grey = 1. - smoothstep(.12, .26, (mx - mn) / max(mx, .02));
      float wv = veg * lit * (1. - way);
      float wh = (1. - veg) * grey * (1. - warm) * lit * (1. - .7 * smoothstep(.75, .92, lum)) * (1. - way);
      float L = floor(lcv.r * 255. + .5) - 1.;
      vec4 li = L < 0. ? vec4(0.) : oswGroundInfo(L);
      float hard = (L < 0. || li.b > .5) ? uGrain : L;
      // A natural floor (forest floor, rock) is what lies under whatever the photo shows there
      // (crowns, shrubs): its grain for vegetation pixels too.
      float soft = li.a > .5 ? L : uGrass;
      const mat2 R = mat2(.799, .602, -.602, .799);
      vec2 q = R * gp * .57 + vec2(17.3, 5.1), qx = R * dpx * .57, qy = R * dpy * .57;
      vec3 qw = gw * .57 + vec3(17.3, 3.3, 5.1);
      // A third, slow-varying blend between the two samples: no tile shows twice the same way.
      float mixer = smoothstep(.3, .7, oswNoise(gp / 9. + 3.7));
      float d = 0.;
      if (wv > .01 && soft >= 0.) {
        float g1 = steep > .01 ? oswTriGrain(gw, dwx, dwy, gn, soft) : oswGroundGrain(gp, dpx, dpy, soft);
        float g2 = steep > .01 ? oswTriGrain(qw, dwx * .57, dwy * .57, gn, soft) : oswGroundGrain(q, qx, qy, soft);
        d += wv * mix(.65 * g1 + .35 * g2, g2, .5 * mixer);
        if (steep < .99) {
          oswGroundBump(gp, dpx, dpy, soft, wv * .6 * (1. - steep));
          oswGroundBump(q, qx, qy, soft, wv * .4 * (1. - steep));
        }
      }
      if (wh > .01 && hard >= 0.) {
        float h1 = steep > .01 ? oswTriGrain(gw, dwx, dwy, gn, hard) : oswGroundGrain(gp, dpx, dpy, hard);
        float h2 = steep > .01 ? oswTriGrain(qw, dwx * .57, dwy * .57, gn, uGrain >= 0. ? uGrain : hard) : oswGroundGrain(q, qx, qy, uGrain >= 0. ? uGrain : hard);
        d += wh * (.65 * h1 + .35 * h2);
        if (steep < .99) oswGroundBump(gp, dpx, dpy, hard, wh * (1. - steep));
      }
      // Close up the photo has nothing left to say: the grain takes over more of the contrast.
      float amp = mix(.4, .22, smoothstep(6., 45., dist));
      diffuseColor.rgb *= 1. + near * clamp(1.8 * d, -amp, amp);
      // Patches finer than the photo's pixel (0.5–6 m): drier and lusher grass, darker and
      // lighter stains on hard ground. The texture grain alone averages out at grazing angles.
      float pa = .5 * oswNoise(gp / 1.7 + 9.1) + .35 * oswNoise(gp / 5.3 + 1.3) + .15 * oswNoise(gp / .6) - .5;
      float pb = oswNoise(gp / 3.1 + 21.7) - .5;
      vec3 lush = vec3(.82, 1.02, .86), dry = vec3(1.2, 1.08, .74);
      vec3 vt = pa > 0. ? mix(vec3(1.), dry, min(1., pa * 2.6)) : mix(vec3(1.), lush, min(1., -pa * 2.6));
      vt *= 1. + .25 * pb;
      diffuseColor.rgb *= mix(vec3(1.), vt, near * wv * .9);
      diffuseColor.rgb *= 1. + near * wh * (.3 * pa + .15 * pb);
      oswGroundRelief *= near * (1. - smoothstep(20., 70., dist));
    }
    if (way > .01) {
      // A paved ground way: the photo there is its surface's colour (explorer/ortho.ts); close up
      // its material's texture at full contrast and relief, as on a modelled road (setts, slabs).
      float L = floor(lcv.r * 255. + .5) - 1.;
      if (L >= 0.) {
        vec4 li = oswGroundInfo(L);
        vec3 c = oswTriColour(gw, dwx, dwy, gn, L, li.r);
        float wn = way * (1. - smoothstep(35., 155., dist));
        diffuseColor.rgb *= mix(vec3(1.), pow(c / max(li.g, .05), vec3(1.65)), wn);
        oswGroundBump(gp, dpx, dpy, L, way * (1. - smoothstep(20., 70., dist)) * (1. - steep));
        // A steep paved way is a flight of steps (a general rule: beyond about 20°, nobody
        // paves a ramp): treads every 16 cm of height, a dark shadow line under each nosing.
        // The riser also turns the normal downhill, so the scene's sun shades it as a face.
        float stairs = (1. - smoothstep(.86, .96, gn.y)) * way * (1. - smoothstep(30., 90., dist));
        if (stairs > .01) {
          float rise = gw.y / .16, f = fract(rise), aa = fwidth(rise) + .02;
          float riser = 1. - smoothstep(0., .2 + aa, f);
          float nose = smoothstep(.86 - aa, 1., f);
          diffuseColor.rgb *= 1. + stairs * (-.6 * riser + .25 * nose);
          oswGroundRelief += stairs * riser * .9 * normalize(gn.xz + 1e-5);
        }
      }
    }
  }
}`;

/**
 * Verges beside a road (bands with `spill` uv, generators/roads/common.ts): dust and grit thrown
 * off the road, over a ragged line 0.3–1.1 m wide, in the hard grain, before the ground detail.
 * Runs before GROUND_FRAGMENT (inserted right after the map lookup) so the grain still applies.
 */
const SPILL_FRAGMENT = /* glsl */ `
if (vOswSpill < -.5) {
  float sd = -vOswSpill - 1.;
  vec2 sp = vGroundWorld.xz;
  float reach = .3 + .8 * oswNoise(sp * .9 + 5.) + .2 * oswNoise(sp * 4.1);
  float spill = 1. - smoothstep(.0, reach, sd);
  vec3 grit = vec3(.2, .18, .145) * (.8 + .4 * oswNoise(sp * 3.3));
  diffuseColor.rgb = mix(diffuseColor.rgb, grit, .55 * spill);
}`;

/** Terrain chunks with the draped aerial image and the ground detail. */
/**
 * The sun baked into the aerial photo, per area: the photo's log luminance (pixels of about
 * 8 m) fitted by least squares against the terrain normal, log L = a + b·n. Returns the
 * horizontal part of b (east, south), damped to 70 % (forest on shaded slopes is darker too,
 * not only lit less) and at most 1.5: how much brighter, in log, a slope facing that way is.
 * Steep valleys get a strong term (Brusio, Zermatt), flat towns almost none.
 */

/**
 * The class colours (GroundLayers.classes) per land-cover cell, blurred over about 8 m and
 * filtered: a class boundary is a ramp, not the land-cover grid's staircase (on a steep bank
 * the photo is stretched down the slope, and the staircase showed as large teeth). A layer
 * without statistics of its own takes the mean of those with. Bytes: chroma r and g / 2,
 * spread, lit luminance × 2 (all zero without class statistics: no class check).
 */
function classColourMap(ground: GroundLayers): THREE.DataTexture {
  const n = ground.size, L = ground.info.length / 4, cls = ground.classes;
  const mean = [0, 0, 0, 0];
  let k = 0;
  for (let l = 0; cls && l < L; l++) {
    if (!(cls[l * 4 + 3]! > 0)) continue;
    for (let j = 0; j < 4; j++) mean[j]! += cls[l * 4 + j]!;
    k++;
  }
  if (k) for (let j = 0; j < 4; j++) mean[j]! /= k;
  const per = new Float32Array(L * 4);
  for (let l = 0; l < L; l++) for (let j = 0; j < 4; j++) per[l * 4 + j] = cls && cls[l * 4 + 3]! > 0 ? cls[l * 4 + j]! : mean[j]!;
  let a = new Float32Array(n * n * 4), b = new Float32Array(n * n * 4);
  for (let p = 0; p < n * n; p++) {
    const l = ground.layers[p]! - 1;
    for (let j = 0; j < 4; j++) a[p * 4 + j] = l >= 0 ? per[l * 4 + j]! : mean[j]!;
  }
  // Box blur, 5 cells, rows then columns.
  const R = 2;
  for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        let r = 0, g = 0, s = 0, v = 0, c = 0;
        for (let t = -R; t <= R; t++) {
          const xx = x + dx * t, yy = y + dy * t;
          if (xx < 0 || yy < 0 || xx >= n || yy >= n) continue;
          const q = (yy * n + xx) * 4;
          r += a[q]!;
          g += a[q + 1]!;
          s += a[q + 2]!;
          v += a[q + 3]!;
          c++;
        }
        const o = (y * n + x) * 4;
        b[o] = r / c;
        b[o + 1] = g / c;
        b[o + 2] = s / c;
        b[o + 3] = v / c;
      }
    }
    [a, b] = [b, a];
  }
  const bytes = new Uint8Array(n * n * 4);
  const scale = [0.5, 0.5, 1, 2];
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.max(0, Math.min(255, Math.round(a[i]! * scale[i % 4]! * 255)));
  const t = new THREE.DataTexture(bytes, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

export function photoSun(field: Heightfield, image: CanvasImageSource | undefined, n = 192): [number, number] {
  if (!image || typeof OffscreenCanvas === 'undefined') return [0, 0];
  const canvas = new OffscreenCanvas(n, n);
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c) return [0, 0];
  c.drawImage(image, 0, 0, n, n);
  const px = c.getImageData(0, 0, n, n).data;
  const lin = (v: number) => (v / 255) ** 2.2;
  const A = new Float64Array(16), b = new Float64Array(4);
  const d = (field.half * 2) / n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = (j * n + i) * 4;
      const L = 0.2126 * lin(px[k]!) + 0.7152 * lin(px[k + 1]!) + 0.0722 * lin(px[k + 2]!);
      if (L < 0.002) continue;
      // Row 0 of the photo is north (z = -half).
      const x = -field.half + (i + 0.5) * d, z = -field.half + (j + 0.5) * d;
      const hx = (field.at(x + d / 2, z) - field.at(x - d / 2, z)) / d, hz = (field.at(x, z + d / 2) - field.at(x, z - d / 2)) / d;
      const inv = 1 / Math.hypot(hx, 1, hz);
      const f = [1, -hx * inv, inv, -hz * inv], y = Math.log(L);
      for (let a = 0; a < 4; a++) {
        b[a]! += f[a]! * y;
        for (let e = 0; e < 4; e++) A[a * 4 + e]! += f[a]! * f[e]!;
      }
    }
  }
  // Gauss-Jordan elimination with partial pivoting.
  for (let col = 0; col < 4; col++) {
    let piv = col;
    for (let r = col + 1; r < 4; r++) if (Math.abs(A[r * 4 + col]!) > Math.abs(A[piv * 4 + col]!)) piv = r;
    if (Math.abs(A[piv * 4 + col]!) < 1e-9) return [0, 0];
    for (let e = 0; e < 4; e++) [A[col * 4 + e], A[piv * 4 + e]] = [A[piv * 4 + e]!, A[col * 4 + e]!];
    [b[col], b[piv]] = [b[piv]!, b[col]!];
    for (let r = 0; r < 4; r++) {
      if (r === col) continue;
      const m = A[r * 4 + col]! / A[col * 4 + col]!;
      for (let e = 0; e < 4; e++) A[r * 4 + e]! -= m * A[col * 4 + e]!;
      b[r]! -= m * b[col]!;
    }
  }
  let gx = (0.7 * b[1]!) / A[5]!, gz = (0.7 * b[3]!) / A[15]!;
  const g = Math.hypot(gx, gz);
  if (!Number.isFinite(g)) return [0, 0];
  if (g > 1.5) (gx *= 1.5 / g), (gz *= 1.5 / g);
  return [gx, gz];
}

export function buildTerrain(
  field: Heightfield,
  ortho: THREE.Texture,
  kit: MaterialKit,
  ground: GroundLayers | null,
): {
  group: THREE.Group;
  material: THREE.MeshStandardMaterial;
  /** The same ground on other meshes (road verges, grass strips): the photo by world x, z. */
  drape: THREE.MeshStandardMaterial;
  detail: { value: number };
  overlay: (rgba: Uint8Array | null) => void;
} {
  const material = new THREE.MeshStandardMaterial({ map: ortho, roughness: 0.95, metalness: 0 });
  const drape = new THREE.MeshStandardMaterial({ map: ortho, roughness: 0.95, metalness: 0 });
  drape.name = 'ground-drape';
  const detail = { value: ground && kit.uniforms.oswColour ? 1 : 0 };
  const overlayOn = { value: 0 };
  let overlay: (rgba: Uint8Array | null) => void = () => {};
  const drapeVertex = (vs: string) =>
    'uniform float uDrapeHalf;\n' +
    vs.replace('#include <project_vertex>', '#include <project_vertex>\n{ vec3 w = (modelMatrix * vec4(transformed, 1.)).xyz; vMapUv = vec2((w.x + uDrapeHalf) / (2. * uDrapeHalf), 1. - (w.z + uDrapeHalf) / (2. * uDrapeHalf)); }');
  drape.onBeforeCompile = (shader) => {
    shader.uniforms.uDrapeHalf = { value: field.half };
    shader.vertexShader = drapeVertex(shader.vertexShader);
  };
  drape.customProgramCacheKey = () => 'osw-explorer-drape-plain';
  if (ground && kit.uniforms.oswColour) {
    const rg = new Uint8Array(ground.size * ground.size * 2);
    for (let p = 0; p < ground.layers.length; p++) {
      rg[p * 2] = ground.layers[p]!;
      rg[p * 2 + 1] = ground.slots[p]!;
    }
    const lc = new THREE.DataTexture(rg, ground.size, ground.size, THREE.RGFormat, THREE.UnsignedByteType);
    lc.magFilter = lc.minFilter = THREE.NearestFilter;
    lc.flipY = false;
    lc.unpackAlignment = 1;
    lc.needsUpdate = true;
    const openBytes = new Uint8Array(ground.slots.length);
    for (let p = 0; p < openBytes.length; p++) openBytes[p] = ground.slots[p] ? 255 : 0;
    const openMask = new THREE.DataTexture(openBytes, ground.size, ground.size, THREE.RedFormat, THREE.UnsignedByteType);
    openMask.magFilter = openMask.minFilter = THREE.LinearFilter;
    openMask.flipY = false;
    openMask.unpackAlignment = 1;
    openMask.needsUpdate = true;
    const wayMask = new THREE.DataTexture(ground.ways, ground.size, ground.size, THREE.RedFormat, THREE.UnsignedByteType);
    wayMask.magFilter = wayMask.minFilter = THREE.LinearFilter;
    wayMask.flipY = false;
    wayMask.unpackAlignment = 1;
    wayMask.needsUpdate = true;
    const layers = ground.info.length / 4;
    const info = new THREE.DataTexture(ground.info, layers, 1, THREE.RGBAFormat, THREE.FloatType);
    const classTex = classColourMap(ground);
    info.magFilter = info.minFilter = THREE.NearestFilter;
    info.needsUpdate = true;
    // Debug view (key B): flat false colours per land-cover pixel, same grid as the layers.
    const over = new THREE.DataTexture(new Uint8Array(ground.size * ground.size * 4), ground.size, ground.size, THREE.RGBAFormat, THREE.UnsignedByteType);
    over.magFilter = over.minFilter = THREE.NearestFilter;
    over.colorSpace = THREE.SRGBColorSpace;
    over.flipY = false;
    overlay = (rgba) => {
      overlayOn.value = rgba ? 1 : 0;
      if (rgba) {
        (over.image.data as Uint8Array).set(rgba);
        over.needsUpdate = true;
      }
    };
    const image = ortho.image as { width?: number } | undefined;
    const texel = (field.half * 2) / (image?.width || 4096);
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        oswColour: kit.uniforms.oswColour,
        oswNormal: kit.uniforms.oswNormal,
        uLc: { value: lc },
        uInfo: { value: info },
        uOverlay: { value: over },
        uOverlayOn: overlayOn,
        uLayers: { value: layers },
        uHalf: { value: field.half },
        uTexel: { value: texel },
        uGrass: { value: ground.grass },
        uGrain: { value: ground.grain },
        uDetail: detail,
        uBloom: { value: BLOOM },
        uOpen: { value: ground.open },
        uOpenMask: { value: openMask },
        uWayMask: { value: wayMask },
        uClass: { value: classTex },
        uPhotoSun: { value: new THREE.Vector2(...photoSun(field, ortho.image as CanvasImageSource | undefined)) },
      });
      shader.vertexShader = 'varying vec3 vGroundWorld;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvGroundWorld = (modelMatrix * vec4(transformed, 1.)).xyz;');
      shader.fragmentShader =
        GROUND_GLSL +
        shader.fragmentShader
          .replace('#include <map_fragment>', '#include <map_fragment>\n' + GROUND_FRAGMENT)
          // The grain's relief tilts the normal (texture u = world x, v = world z), near only.
          .replace(
            '#include <normal_fragment_maps>',
            '#include <normal_fragment_maps>\nif (dot(oswGroundRelief, oswGroundRelief) > 1e-6) normal = normalize(normal + .9 * (mat3(viewMatrix) * vec3(oswGroundRelief.x, 0., oswGroundRelief.y)));',
          );
    };
    material.customProgramCacheKey = () => 'osw-explorer-ground-13';
    // The drape: the same shading, the photo looked up by world position instead of the uv.
    const terrainCompile = material.onBeforeCompile;
    drape.onBeforeCompile = (shader, renderer) => {
      terrainCompile.call(material, shader, renderer);
      shader.uniforms.uDrapeHalf = { value: field.half };
      shader.vertexShader = 'varying float vOswSpill;\n' + drapeVertex(shader.vertexShader).replace('#include <project_vertex>', '#include <project_vertex>\nvOswSpill = uv.x;');
      shader.fragmentShader = 'varying float vOswSpill;\n' + shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + SPILL_FRAGMENT);
    };
    drape.customProgramCacheKey = () => 'osw-explorer-drape-5';
  }
  const group = new THREE.Group();
  group.name = 'terrain';
  const chunks = 8;
  const cellsX = field.cols - 1, cellsZ = field.rows - 1;
  const size = field.half * 2;
  for (let cz = 0; cz < chunks; cz++) {
    for (let cx = 0; cx < chunks; cx++) {
      const c0 = Math.floor((cx * cellsX) / chunks), c1 = Math.floor(((cx + 1) * cellsX) / chunks);
      const r0 = Math.floor((cz * cellsZ) / chunks), r1 = Math.floor(((cz + 1) * cellsZ) / chunks);
      const w = c1 - c0 + 1, d = r1 - r0 + 1;
      const pos = new Float32Array(w * d * 3), nrm = new Float32Array(w * d * 3), uv = new Float32Array(w * d * 2);
      for (let r = 0; r < d; r++) {
        for (let c = 0; c < w; c++) {
          const gc = c0 + c, gr = r0 + r, i = r * w + c;
          const x = -field.half + gc * field.step, z = -field.half + gr * field.step;
          const hAt = (cc: number, rr: number) => field.h[Math.min(field.rows - 1, Math.max(0, rr)) * field.cols + Math.min(field.cols - 1, Math.max(0, cc))]!;
          pos[i * 3] = x;
          pos[i * 3 + 1] = hAt(gc, gr);
          pos[i * 3 + 2] = z;
          const dx = (hAt(gc + 1, gr) - hAt(gc - 1, gr)) / (2 * field.step);
          const dz = (hAt(gc, gr + 1) - hAt(gc, gr - 1)) / (2 * field.step);
          const n = new THREE.Vector3(-dx, 1, -dz).normalize();
          nrm.set([n.x, n.y, n.z], i * 3);
          uv[i * 2] = (x + field.half) / size;
          uv[i * 2 + 1] = 1 - (z + field.half) / size;
        }
      }
      const index: number[] = [];
      for (let r = 0; r < d - 1; r++) {
        for (let c = 0; c < w - 1; c++) {
          const a = r * w + c, b = a + 1, e = a + w, f = e + 1;
          index.push(a, e, b, b, e, f);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(index);
      g.computeBoundingBox();
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, material);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      mesh.name = `terrain ${cx},${cz}`;
      mesh.userData.terrain = true;
      group.add(mesh);
    }
  }
  // Skirts: the cut edges of the area as walls down below the lowest point.
  let low = Infinity;
  for (const v of field.h) low = Math.min(low, v);
  low -= 40;
  const skirt = new THREE.MeshStandardMaterial({ color: '#7d7462', roughness: 1, side: THREE.DoubleSide });
  const edges: Array<(k: number) => [number, number]> = [
    (k) => [k, 0],
    (k) => [field.cols - 1, k],
    (k) => [field.cols - 1 - k, field.rows - 1],
    (k) => [0, field.rows - 1 - k],
  ];
  for (const edge of edges) {
    const n = field.cols;
    const pos: number[] = [];
    for (let k = 0; k < n; k++) {
      const [c, r] = edge(k);
      const x = -field.half + c * field.step, z = -field.half + r * field.step;
      pos.push(x, field.h[r * field.cols + c]!, z, x, low, z);
    }
    const index: number[] = [];
    for (let k = 0; k < n - 1; k++) {
      const a = 2 * k;
      index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, skirt);
    mesh.name = 'terrain skirt';
    group.add(mesh);
  }
  return { group, material, drape, detail, overlay };
}
