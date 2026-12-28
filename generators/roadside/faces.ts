/**
 * Sign faces: the printed side of a sign, drawn procedurally onto a canvas (ported from GPT
 * chapter 07 `sign.js`). Faces are original game graphics in the Swiss manner: no logos, no
 * trademarks, no real place names baked in. Place and street names come from the data at
 * runtime; the showroom shows generic placeholders.
 *
 *   face: { design: speed-limit, value: 50 }
 *   face: { design: place-name, text: { input: osm.name, placeholder: Ortsname } }
 *   face: { design: warning, symbol: falling-rocks }
 *
 * Every design draws in a 100 × 100 unit square that is stretched to the panel; text is drawn
 * with its own aspect correction so letters are never distorted. One texture per distinct face
 * (design, values, aspect), cached per material kit: never one per sign.
 *
 * In Node (tests, pack) there is no canvas: the face falls back to its main colour.
 */
import * as THREE from 'three';
import type { BuildContext } from '../../core/generator.ts';
import type { MaterialKit } from '../../core/materials.ts';

/** A text on a face: fixed, or read from the data inputs with a generic placeholder. */
export type TextValue = string | number | { input: string; placeholder: string | string[]; format?: 'metres' };

export interface Face {
  design: string;
  [param: string]: unknown;
}

/** Colours of Swiss-style signs (original values, not a standard's colour table). */
export const SIGN = {
  red: '#c31d2d',
  white: '#fffdf6',
  dark: '#141d22',
  blue: '#125799',
  yellow: '#ffcc24',
  green: '#09754c',
  grey: '#999999',
  stone: '#e1d9c6',
  cycle: '#9f2430',
} as const;

const NAMED: Record<string, string> = SIGN;

function colourOf(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  return NAMED[value] ?? value;
}

function readInput(inputs: Record<string, unknown>, path: string): unknown {
  if (path in inputs) return inputs[path];
  let v: unknown = inputs;
  for (const part of path.split('.')) {
    if (!v || typeof v !== 'object') return undefined;
    v = (v as Record<string, unknown>)[part];
  }
  return v;
}

/** Formats metres with a thin space every three digits: 2 170 m. */
function metres(value: number): string {
  return `${String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} m`;
}

/**
 * The placeholder for missing data: one text, or a list of GPT's fictional names (Tannwil,
 * Seedorf …) of which the seed picks one, the first for seed 1.
 */
function placeholderOf(placeholder: string | string[], seed: number): string {
  if (!Array.isArray(placeholder)) return placeholder;
  const n = placeholder.length;
  return n ? placeholder[(((Math.round(seed) - 1) % n) + n) % n]! : '';
}

/** Resolves a text value against the data inputs. */
export function resolveText(value: unknown, inputs: Record<string, unknown>, seed = 1): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (typeof value === 'object' && 'input' in value) {
    const v = value as { input: string; placeholder: string | string[]; format?: string };
    const data = readInput(inputs, v.input);
    const fallback = placeholderOf(v.placeholder, seed);
    if (data === undefined || data === null || data === '') return v.format === 'metres' ? metres(Number(fallback) || 0) : fallback;
    return v.format === 'metres' && Number.isFinite(Number(data)) ? metres(Number(data)) : String(data);
  }
  return '';
}

/** The face with all its texts resolved: the cache key and what is drawn. */
export function resolveFace(face: Face, inputs: Record<string, unknown>, seed = 1): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(face)) out[k] = v && typeof v === 'object' && 'input' in v ? resolveText(v, inputs, seed) : v;
  return out;
}

/** The main colour of a face: what it shows when no canvas is available, and far away. */
export function faceColour(face: Face): string {
  switch (face.design) {
    case 'milestone':
      return SIGN.stone;
    case 'speed-limit':
    case 'give-way':
    case 'warning':
    case 'zone':
    case 'priority-road':
      return SIGN.white;
    case 'stop':
      return SIGN.red;
    case 'direction':
    case 'blank':
      return colourOf(face.background, SIGN.blue);
    case 'hiking-finger':
      return SIGN.yellow;
    case 'trail-marker':
      return face.style === 'walking' ? SIGN.yellow : SIGN.white;
    case 'cycle-route':
      return SIGN.cycle;
    case 'info-board':
    case 'local-map':
      return '#f7f2df';
    default:
      return SIGN.blue;
  }
}

/** Designs this module can draw; the test checks every sign uses one of them. */
export const DESIGNS = [
  'milestone', 'place-name', 'speed-limit', 'zone', 'give-way', 'stop', 'priority-road', 'pedestrian-crossing',
  'direction', 'pass-summit', 'warning', 'tunnel', 'lights-on', 'hiking-finger', 'trail-marker', 'cycle-route',
  'street-name', 'house-number', 'info-board', 'local-map', 'blank',
] as const;

export const WARNING_SYMBOLS = ['gradient', 'hairpins', 'cattle', 'falling-rocks', 'ice'] as const;

/** Drawing helpers in the 100 × 100 unit space of a face. */
export class Painter {
  readonly g: CanvasRenderingContext2D;
  /** Pixels per unit across and down: differ on panels that are not square. */
  private readonly sx: number;
  private readonly sy: number;

  constructor(g: CanvasRenderingContext2D, width: number, height: number) {
    this.g = g;
    this.sx = width / 100;
    this.sy = height / 100;
    g.scale(this.sx, this.sy);
    g.lineJoin = 'round';
    g.lineCap = 'round';
  }

  rect(x: number, y: number, w: number, h: number, c: string): void {
    this.g.fillStyle = c;
    this.g.fillRect(x, y, w, h);
  }

  disk(x: number, y: number, r: number, c: string): void {
    this.g.fillStyle = c;
    this.g.beginPath();
    this.g.arc(x, y, r, 0, Math.PI * 2);
    this.g.fill();
  }

  /** A polygon (filled) or a polyline (stroked when `width` is given). */
  path(points: number[], c: string, width = 0): void {
    const g = this.g;
    g.beginPath();
    for (let i = 0; i < points.length; i += 2) g.lineTo(points[i]!, points[i + 1]!);
    if (width) {
      g.strokeStyle = c;
      g.lineWidth = width;
      g.stroke();
    } else {
      g.fillStyle = c;
      g.fill();
    }
  }

  /**
   * Bold centred text, `size` units high; squeezed to `maxWidth` units if longer. On wide panels
   * the letters are widened towards `maxWidth` (at most 1.6 times), as GPT's lettering filled
   * its wide signs; square faces keep undistorted glyphs.
   */
  text(s: string, x: number, y: number, size: number, c: string = SIGN.dark, maxWidth = 88): void {
    const g = this.g;
    g.save();
    g.translate(x, y);
    // Undo the stretch of the panel (and of any symbol transform) for the glyphs: their width
    // follows the height scale.
    const k = this.stretch();
    g.fillStyle = c;
    g.font = `bold ${size}px sans-serif`;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    const metrics = typeof g.measureText === 'function' ? g.measureText(s) : undefined;
    const natural = metrics && Number.isFinite(metrics.width) ? metrics.width * k : 0;
    const widen = k < 1 && natural > 0 ? Math.max(1, Math.min(maxWidth / natural, 1 / k, 1.6)) : 1;
    g.scale(k * widen, 1);
    g.fillText(s, 0, 0, maxWidth / (k * widen));
    g.restore();
  }

  /** Height scale over width scale of the current transform (1 = undistorted). */
  private stretch(): number {
    const t = typeof this.g.getTransform === 'function' ? this.g.getTransform() : undefined;
    if (t && typeof t.a === 'number') {
      const across = Math.hypot(t.a, t.b), down = Math.hypot(t.c, t.d);
      if (across > 0 && down > 0) return down / across;
    }
    return this.sy / this.sx;
  }

  /** A coloured panel with a thin border line in `line`, as on Swiss direction signs. */
  frame(c: string, line: string = SIGN.white): void {
    this.rect(0, 0, 100, 100, c);
    this.rect(1, 2, 98, 96, line);
    this.rect(2, 5, 96, 90, c);
  }

  speed(value: string, ring: string = SIGN.red): void {
    this.disk(50, 50, 49, ring);
    this.disk(50, 50, 39, SIGN.white);
    this.text(value, 50, 52, 41, SIGN.dark, 70);
  }
}

function drawWarningSymbol(p: Painter, symbol: string, text: string): void {
  const g = p.g;
  const D = SIGN.dark;
  g.save();
  if (symbol === 'gradient') {
    p.path([31, 63, 77, 78, 22, 78], D);
    g.translate(54, 57);
    g.rotate(0.31);
    p.text(text || '12%', 0, 0, 15);
  } else if (symbol === 'hairpins') {
    p.path([42, 76, 42, 65, 62, 65, 62, 54, 40, 54, 40, 43, 51, 43, 51, 33], D, 5);
    p.path([43, 38, 51, 27, 59, 38], D);
  } else if (symbol === 'cattle') {
    g.translate(8, 10);
    g.scale(0.84, 0.84);
    p.path([30, 56, 36, 50, 58, 50, 63, 46, 72, 52, 69, 58, 63, 57, 59, 64, 60, 75, 56, 75, 53, 65, 43, 65, 38, 75, 34, 75, 36, 59, 31, 66], D);
    p.path([63, 49, 61, 44, 69, 49, 72, 45, 71, 53], D);
  } else if (symbol === 'falling-rocks') {
    g.translate(7, 7);
    g.scale(0.87, 0.87);
    p.path([19, 77, 44, 37, 52, 46, 41, 57, 43, 72, 58, 77], D);
    for (const [x, y] of [[55, 51], [60, 64], [72, 73], [52, 69]]) p.disk(x!, y!, 3, D);
  } else if (symbol === 'ice') {
    g.translate(50, 58);
    for (let k = 0; k < 6; k++) {
      p.path([0, 0, 0, -21, -5, -16, 0, -21, 5, -16], D, 2.3);
      g.rotate(Math.PI / 3);
    }
  }
  g.restore();
}

function drawMap(p: Painter, title: string, info: boolean): void {
  const { white: W, red: R, blue: B } = SIGN;
  p.rect(0, 0, 100, 100, '#f7f2df');
  p.rect(0, 0, 100, 18, '#21534b');
  p.text(title, 50, 10, 8, W);
  p.rect(4, 23, 92, 70, '#c3d5a5');
  for (let a = 0; a < 9; a++) p.path([5, 30 + a * 7, 34, 23 + a * 7, 57, 29 + a * 7, 81, 24 + a * 7, 95, 31 + a * 7], '#9fb58d', 0.6);
  p.path([5, 65, 33, 70, 55, 49, 94, 42], '#5ca6ba', 5);
  p.path([13, 91, 24, 56, 65, 62, 78, 31], W, 4);
  p.path([5, 39, 58, 70, 89, 88], R, 1);
  p.disk(51, 66, 3, R);
  p.text('Alp', 77, 28, 5);
  p.text('Dorf', 44, 59, 5);
  if (info) {
    p.rect(57, 23, 39, 70, '#f7f2df');
    p.text('i', 77, 38, 21, B);
    for (let k = 0; k < 7; k++) p.rect(63, 57 + k * 4, 22 + (k % 3) * 3, 1, '#6b7a68');
  }
}

/** Draws a resolved face. */
export function drawFace(p: Painter, face: Record<string, unknown>): void {
  const { red: R, white: W, dark: D, blue: B, yellow: Y } = SIGN;
  const text = String(face.text ?? '');
  const value = String(face.value ?? '');
  const g = p.g;
  switch (face.design) {
    case 'milestone':
      p.rect(0, 0, 100, 100, SIGN.stone);
      p.text(value || text, 50, 55, 64);
      break;
    case 'place-name':
      p.frame(B);
      p.text(text, 50, 53, 57, W);
      if (face.exit) p.path([3, 94, 97, 6], R, 5);
      break;
    case 'speed-limit':
      p.speed(value);
      break;
    case 'zone':
      p.frame(W, D);
      p.text('ZONE', 50, 18, 19);
      g.save();
      g.translate(12, 34);
      g.scale(0.76, 0.54);
      p.speed(value, face.end ? SIGN.grey : R);
      g.restore();
      if (face.end) for (let d = 0; d < 4; d++) p.path([4 + d * 4, 94, 83 + d * 4, 6], D, 2);
      break;
    case 'give-way':
      p.path([0, 6, 100, 6, 50, 94], R);
      p.path([16, 15, 84, 15, 50, 76], W);
      break;
    case 'stop':
      for (const r of [53, 50, 47]) {
        const pts: number[] = [];
        for (let n = 0; n < 8; n++) {
          const t = ((n + 0.5) * Math.PI) / 4;
          pts.push(50 + r * Math.cos(t), 50 + r * Math.sin(t));
        }
        p.path(pts, r === 50 ? W : R);
      }
      p.text('STOP', 50, 52, 30, W, 83);
      break;
    case 'priority-road':
      for (const r of [50, 48, 36]) p.path([50, 50 - r, 50 + r, 50, 50, 50 + r, 50 - r, 50], r === 50 ? D : r === 48 ? W : Y);
      break;
    case 'pedestrian-crossing':
      p.frame(B);
      p.path([50, 8, 95, 88, 5, 88], W);
      p.disk(53, 39, 4, D);
      p.path([53, 45, 47, 60, 37, 72], D, 5);
      p.path([47, 59, 60, 72], D, 5);
      p.path([40, 54, 50, 46, 60, 56], D, 4);
      for (let k = 0; k < 5; k++) p.rect(22 + k * 12, 76, 8, 5, D);
      break;
    case 'direction': {
      const bg = colourOf(face.background, B);
      const fg = colourOf(face.foreground, W);
      p.frame(bg, fg);
      p.text(text, 40, 54, 48, fg, 62);
      p.path([79, 51, 93, 51, 88, 35, 93, 51, 88, 67], fg, 3);
      break;
    }
    case 'pass-summit':
      p.frame(B);
      p.text(text, 50, 34, 37, W);
      p.text(String(face.altitude ?? ''), 50, 74, 29, W);
      break;
    case 'warning':
      p.path([50, 2, 100, 91, 0, 91], R);
      p.path([50, 19, 85, 82, 15, 82], W);
      drawWarningSymbol(p, String(face.symbol ?? ''), text);
      break;
    case 'tunnel':
      p.frame(B);
      p.rect(11, 15, 78, 70, W);
      p.disk(50, 52, 28, D);
      p.rect(22, 52, 56, 29, D);
      p.path([50, 56, 36, 81, 64, 81], '#888888');
      break;
    case 'lights-on':
      p.frame(B);
      p.disk(62, 40, 22, W);
      p.rect(37, 17, 17, 47, B);
      for (const y of [23, 32, 41, 50]) p.path([15, y + 6, 36, y], W, 3);
      p.text(text || 'LICHT', 50, 79, 16, W);
      break;
    case 'hiking-finger': {
      const left = face.direction === 'left';
      g.save();
      if (left) {
        g.translate(100, 0);
        g.scale(-1, 1);
      }
      p.path([0, 0, 90, 0, 100, 50, 90, 100, 0, 100], Y);
      const tip = face.tip === 'mountain' ? R : face.tip === 'alpine' ? B : '';
      if (tip) {
        p.path([87, 3, 97, 50, 87, 97], W);
        p.rect(86, 36, 8, 28, tip);
      }
      g.restore();
      const x = left ? 55 : 45;
      const time = String(face.time ?? '');
      if (time) {
        // The destination large on top, the walking time smaller beneath.
        p.text(text, x, 38, 50, D, 74);
        p.text(time, x, 80, 28, D, 60);
      } else p.text(text, x, 54, 60, D, 74);
      break;
    }
    case 'trail-marker':
      p.rect(0, 0, 100, 100, face.style === 'walking' ? Y : W);
      if (face.style === 'mountain' || face.style === 'alpine') p.rect(0, 33, 100, 34, face.style === 'mountain' ? R : B);
      break;
    case 'cycle-route': {
      const C = SIGN.cycle;
      p.frame(C);
      p.path([78, 72, 91, 29, 81, 29, 91, 29, 91, 58], W, 2.3);
      p.text(value || text, 57, 54, 53, W, 25);
      g.save();
      g.scale(1, 3);
      for (const a of [13, 32]) {
        p.disk(a, 20, 7, W);
        p.disk(a, 20, 5, C);
      }
      p.path([13, 20, 18, 11, 23, 20, 13, 20, 29, 11, 32, 20, 28, 8, 32, 8], W, 1.4);
      g.restore();
      break;
    }
    case 'street-name':
      p.frame(B);
      p.text(text, 50, 55, 49, W);
      break;
    case 'house-number':
      p.frame(B);
      p.text(value || text, 50, 52, 62, W);
      break;
    case 'info-board':
      drawMap(p, text, true);
      break;
    case 'local-map':
      drawMap(p, text, false);
      break;
    case 'blank':
      p.frame(colourOf(face.background, B), colourOf(face.foreground, W));
      if (text) p.text(text, 50, 52, 40, colourOf(face.foreground, W));
      break;
  }
}

/** Long side of a face texture in pixels. */
const TEXTURE_PX = 768;

const cache = new WeakMap<MaterialKit, Map<string, THREE.Material>>();

function canvasAvailable(): boolean {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

/**
 * The material of a face on a panel of `width` × `height` metres. Cached per material kit by
 * design, values and aspect: a village sign for every village shares one texture per name.
 */
export function faceMaterial(ctx: BuildContext, face: Face, width: number, height: number): THREE.Material {
  const resolved = resolveFace(face, ctx.inputs, ctx.seed);
  if (!canvasAvailable()) return ctx.materials.plain(faceColour(face), { roughness: 0.5 });
  const aspect = Math.round((width / height) * 100) / 100;
  const key = `${JSON.stringify(resolved)}|${aspect}`;
  let byKit = cache.get(ctx.materials);
  if (!byKit) cache.set(ctx.materials, (byKit = new Map()));
  const known = byKit.get(key);
  if (known) return known;

  const canvas = document.createElement('canvas');
  canvas.width = aspect >= 1 ? TEXTURE_PX : Math.max(32, Math.round(TEXTURE_PX * aspect));
  canvas.height = aspect >= 1 ? Math.max(32, Math.round(TEXTURE_PX / aspect)) : TEXTURE_PX;
  const g = canvas.getContext('2d');
  if (!g) return ctx.materials.plain(faceColour(face), { roughness: 0.5 });
  drawFace(new Painter(g, canvas.width, canvas.height), resolved);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  // Retroreflective sheeting: GPT draws faces unlit (MeshBasicMaterial); a strong self-light keeps
  // them as bright and saturated while still taking some shading from the sun.
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.45,
    // Cut the antialiased rim of round and triangular faces instead of blending it.
    alphaTest: 0.4,
    metalness: 0,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: texture,
    emissiveIntensity: 0.45,
  });
  byKit.set(key, material);
  return material;
}
