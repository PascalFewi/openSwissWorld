/**
 * The openSwissWorld Explorer: fly over an area package built from open data (world/, see
 * docs/EXPLORER.md) with every object made by the catalogue's generators, chosen by the rules.
 *
 * URL state: #area=bergun&cam=x,y,z,yawDeg,pitchDeg (local metres), plus the buildings
 * `&buildings=generated|shell` (default: the measured meshes, see applyBuildingStudy) and their
 * stage `&stage=exact|texture` (default: 3d). `window.osw` gives scripts (screenshots) the build
 * state and the camera.
 */
// First: the world light hooks into every material created after it (explorer/light/hook.ts).
import './light/hook.ts';
import * as THREE from 'three';
import { loadCatalogue, type Catalogue } from '../core/catalogue.ts';
import { createMaterialKit, type MaterialKit } from '../core/materials.ts';
import { createBuilder, createRegistry, type Builder } from '../core/registry.ts';
import { parseRules, type RuleTable } from '../core/rules.ts';
import { catalogueFiles, generators, ruleTexts } from '../viewer/load.ts';
import { decodeLibrary } from '../viewer/textures.ts';
import type { Placement, PlacementsDoc } from '../world/format.ts';
import { clearLiteralMeshes, groundOf, setLiteralGround, setLiteralMesh } from '../generators/buildings/literal.ts';
import { Controls, type Mode } from './controls.ts';
import { Objects } from './objects.ts';
import { ExplorerScene } from './scene.ts';
import { Meadow } from './meadow.ts';
import { groundWayRaster, orthoWithoutWays, paintGroundWays, PAVED_MARGIN_M, pavedMask } from './ortho.ts';
import { buildTerrain, Heightfield, OPEN_SLOTS, OPEN_STRIDE, type GroundLayers } from './terrain.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const DEG = Math.PI / 180;
/** Under the site's base path: `/` on the dev server, the repository's name on GitHub Pages. */
const WORLD = `${import.meta.env.BASE_URL}world`;
const PACKAGES = `${WORLD}/out`;
/** Buildings: 'mesh' (the default), 'shell', or null for the generated ones (`#buildings=generated`). */
let buildingStudy: string | null = 'mesh';
/** Stage of the measured meshes (literal.ts): exact | texture | 3d (the default) | legacy. */
let literalStage: string | null = '3d';

/**
 * Buildings: by default every measured building is its literal swissBUILDINGS3D mesh dressed by
 * the rules (generators/buildings/literal.ts, stage 3d), from the area's meshes.json/meshes.bin/
 * ground.bin (world/pipeline/literal.py) and links.json (world/place.ts); a building without a
 * mesh, or an area without meshes, gets the generated building. `#buildings=generated` shows the
 * generated buildings (A) everywhere, `#buildings=shell` the measured shells (B).
 */
async function applyBuildingStudy(id: string, doc: PlacementsDoc): Promise<void> {
  clearLiteralMeshes();
  const study = buildingStudy;
  if (study !== 'shell' && study !== 'mesh') return;
  let index: Record<string, [number, number]> = {};
  let ground: Record<string, [number, number, number, number, number]> = {};
  let links: Record<string, { rope?: unknown; rail?: { at: [number, number]; distM: number; side: number } }> = {};
  let liftEnds: Record<string, Array<number | null>> = {};
  let liftWalls: Record<string, Array<number | null>> = {};
  let data = new Float32Array(0);
  let terrain = new Float32Array(0);
  if (study === 'mesh') {
    // The dev server answers a missing file with the page itself: only JSON and data count.
    const html = (r: Response) => (r.headers.get('content-type') ?? '').includes('text/html');
    const json = (r: Response) => (r.headers.get('content-type') ?? '').includes('json');
    const [j, b, g, l] = await Promise.all([
      fetch(`${PACKAGES}/${id}/meshes.json`).then((r) => (r.ok && json(r) ? r.json() : { index: {} })),
      fetch(`${PACKAGES}/${id}/meshes.bin`).then((r) => (r.ok && !html(r) ? r.arrayBuffer() : new ArrayBuffer(0))),
      fetch(`${PACKAGES}/${id}/ground.bin`).then((r) => (r.ok && !html(r) ? r.arrayBuffer() : new ArrayBuffer(0))),
      fetch(`${PACKAGES}/${id}/links.json`).then((r) => (r.ok && json(r) ? r.json() : {})),
    ]);
    const meta = j as { index: typeof index; ground?: typeof ground };
    const linked = l as { links?: typeof links; liftEnds?: typeof liftEnds; liftWalls?: typeof liftWalls };
    index = meta.index ?? {};
    ground = meta.ground ?? {};
    links = linked.links ?? {};
    liftEnds = linked.liftEnds ?? {};
    liftWalls = linked.liftWalls ?? {};
    data = new Float32Array(b);
    terrain = new Float32Array(g);
  }
  // Lifts ending at a literal station: the ropes arrive at the height the station gives them (the
  // station's portal is stage 3 of the study).
  if (literalStage === 'legacy' || literalStage === '3d') for (const p of doc.placements) if (p.domain === 'lifts' && liftEnds[p.fid]) p.inputs = { ...p.inputs, endRopeM: liftEnds[p.fid] };
  // Stage 3: the ropes end on the station's rope deck or outdoor wheel, just outside its wall.
  if (literalStage === '3d') for (const p of doc.placements) if (p.domain === 'lifts' && liftWalls[p.fid]) p.inputs = { ...p.inputs, endWallM: liftWalls[p.fid] };
  // Shop POIs on a facade (C turns the bay behind them into a shop window).
  const shopPois = doc.placements.filter((q) => q.domain === 'points' && q.id.startsWith('ensembles/pois/shop-'));
  for (const p of doc.placements) {
    if (p.domain !== 'buildings' || p.anchor?.type !== 'building') continue;
    const inputs: Record<string, unknown> = { ...p.inputs, study };
    if (literalStage) inputs.literalStage = literalStage;
    const fp = p.anchor.footprint;
    const near = shopPois
      .map((q) => [q.at[0] - p.at[0], q.at[2] - p.at[2], q.at[1] - p.at[1]] as [number, number, number])
      .filter(([x, z]) => fp.some((a, i) => {
        const b = fp[(i + 1) % fp.length]!;
        const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
        return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < 1.5;
      }));
    if (near.length) inputs.shopFronts = near;
    // What the study export linked to the building: the rope of a lift, a station's track.
    const link = links[p.fid];
    if (link?.rope) inputs.rope = link.rope;
    if (link?.rail) inputs.railAt = link.rail.at;
    const e = index[p.fid];
    if (e) {
      const tris = data.slice(e[0] * 9, (e[0] + e[1]) * 9);
      for (let i = 0; i + 2 < tris.length; i += 3) {
        tris[i] = tris[i]! - p.at[0];
        tris[i + 1] = tris[i + 1]! - p.at[1];
        tris[i + 2] = tris[i + 2]! - p.at[2];
      }
      setLiteralMesh(p.fid, tris);
      const g = ground[p.fid];
      if (g && terrain.length >= g[0] + g[3] * g[4]) setLiteralGround(p.fid, groundOf(g, terrain, p.at));
      inputs.literal = p.fid;
    }
    p.inputs = inputs;
  }
}
const MODE_NAMES: Record<Mode, string> = { map: 'Map', fly: 'Fly', street: 'Street' };
const SKY = 'sky/presets/summer-afternoon';

interface AreaDef {
  id: string;
  name: string;
  region: string;
  note?: string;
}

interface Manifest {
  id: string;
  name: string;
  region: string;
  note: string;
  sizeM: number;
  baseM: number;
  terrain: { file: string; cols: number; rows: number; stepM: number; minM: number; scaleM: number };
  ortho: { file: string; size: number };
  landcover: { file: string; size: number };
  placements: string;
  attribution: string[];
  timings: Record<string, number>;
}

interface Loaded {
  manifest: Manifest;
  field: Heightfield;
  doc: PlacementsDoc;
  objects: Objects;
  terrain: THREE.Group;
  ortho: THREE.Texture;
  ground: GroundLayers;
  groundByFid: Map<string, number>;
  detail: { value: number };
  overlay: (rgba: Uint8Array | null) => void;
  meadow: Meadow;
}

/** Debug colours of the simplified land-cover classes (key B). */
const LANDCOVER_COLOURS: Record<string, string> = {
  meadow: '#8fd16a', pasture: '#c9e27a', 'alpine-meadow': '#5fb39a', forest: '#1f6b2a', rock: '#8a8a8a', scree: '#c2b9a6',
  glacier: '#dff4ff', wetland: '#3fa7a0', water: '#2f6fd6', field: '#ecd35a', vineyard: '#9b4fb0', orchard: '#7c9a2c',
  garden: '#b5f055', park: '#3fd18b', cemetery: '#5d6f4d', sports: '#ff9b3d', urban: '#e0403a', industrial: '#c03ad0',
  railway: '#7a4b2a', construction: '#ffcf33', gravel: '#d2a679',
};
const GROUND_VIEWS = ['aerial', 'land cover', 'ground surface'] as const;
/** Catalogue groups of ground surfaces that are open land (shadow lift, flowers): see terrain.ts. */
const OPEN_GROUPS = ['Grassland', 'Slope studies', 'Crops', 'Cultivation', 'Recreation'];

/**
 * The typical lit luminance (linear) of each open-ground slot in this area's photo: the 60th
 * percentile over its pixels, on a 512 px copy. The shadow lift (terrain.ts) lifts pixels far below it.
 */
function openGroundLuminance(ground: GroundLayers, photo: HTMLCanvasElement): void {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(photo, 0, 0, S, S);
  const px = ctx.getImageData(0, 0, S, S).data;
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const bySlot = new Map<number, number[][]>();
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const slot = ground.slots[Math.floor((y * ground.size) / S) * ground.size + Math.floor((x * ground.size) / S)]!;
      if (!slot) continue;
      const i = (y * S + x) * 4;
      const l = 0.2126 * lin(px[i]!) + 0.7152 * lin(px[i + 1]!) + 0.0722 * lin(px[i + 2]!);
      let list = bySlot.get(slot);
      if (!list) bySlot.set(slot, (list = []));
      list.push([l, lin(px[i]!), lin(px[i + 1]!), lin(px[i + 2]!)]);
    }
  }
  for (const [slot, list] of bySlot) {
    if (list.length < 50) continue;
    list.sort((a, b) => a[0]! - b[0]!);
    const ref = list[Math.floor(list.length * 0.6)]![0];
    ground.open[slot * OPEN_STRIDE + 2] = ref;
    // The typical lit colour: the mean of the pixels between the 45th and 75th percentile.
    const mid = list.slice(Math.floor(list.length * 0.45), Math.floor(list.length * 0.75));
    for (let k = 0; k < 3; k++) ground.open[slot * OPEN_STRIDE + 16 + k] = mid.reduce((s, e) => s + e[1 + k]!, 0) / mid.length;
  }
  c.width = 0;
}

/**
 * The typical photo colour of each library layer in this area (GroundLayers.classes): over the
 * land-cover pixels of the layer (paved ways excepted: they are drawn), the colour divided by its
 * luminance, the median per channel of the lit ones (between the 30th and 90th percentile of
 * luminance), the 75th percentile of the distance of a pixel's colour from it, and the 60th
 * percentile of luminance (the typical lit level).
 */
function classColours(ground: GroundLayers, photo: HTMLCanvasElement): Float32Array {
  const out = new Float32Array(ground.info.length);
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(photo, 0, 0, S, S);
  const px = ctx.getImageData(0, 0, S, S).data;
  c.width = 0;
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const byLayer = new Map<number, number[][]>();
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const g = Math.floor((y * ground.size) / S) * ground.size + Math.floor((x * ground.size) / S);
      const layer = ground.layers[g]! - 1;
      if (layer < 0 || ground.ways[g]) continue;
      const i = (y * S + x) * 4;
      const r = lin(px[i]!), gr = lin(px[i + 1]!), b = lin(px[i + 2]!);
      const l = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
      if (l < 0.004) continue;
      let list = byLayer.get(layer);
      if (!list) byLayer.set(layer, (list = []));
      list.push([l, r / l, gr / l, b / l]);
    }
  }
  const median = (v: number[]) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
  for (const [layer, list] of byLayer) {
    if (list.length < 200 || layer * 4 + 3 >= out.length) continue;
    list.sort((a, b) => a[0]! - b[0]!);
    const lit = list.slice(Math.floor(list.length * 0.3), Math.floor(list.length * 0.9));
    const typ = [1, 2, 3].map((k) => median(lit.map((e) => e[k]!)));
    const spread = list.map((e) => Math.hypot(e[1]! - typ[0]!, e[2]! - typ[1]!, e[3]! - typ[2]!));
    spread.sort((a, b) => a - b);
    out.set([typ[0]!, typ[1]!, Math.max(0.05, spread[Math.floor(spread.length * 0.75)]!), list[Math.floor(list.length * 0.6)]![0]!], layer * 4);
  }
  return out;
}

async function imagePixels(url: string): Promise<{ data: Uint8ClampedArray; width: number; height: number }> {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  const out = { data: ctx.getImageData(0, 0, bmp.width, bmp.height).data, width: bmp.width, height: bmp.height };
  bmp.close();
  return out;
}

class Explorer {
  catalogue: Catalogue = loadCatalogue(catalogueFiles());
  kit!: MaterialKit;
  builder!: Builder;
  rules = new Map<string, RuleTable>();
  view = new ExplorerScene($('stage'));
  controls = new Controls(this.view.camera, this.view.renderer.domElement);
  area: Loaded | null = null;
  areas: AreaDef[] = [];
  available = new Set<string>();
  clock = new THREE.Clock();
  frameMs = 16;
  selection = new THREE.Box3Helper(new THREE.Box3(), 0xff3b1f);
  selected: number | null = null;
  loading = false;
  hashTimer = 0;
  startedAt = 0;

  async start(): Promise<void> {
    const library = await decodeLibrary(this.catalogue);
    this.kit = createMaterialKit(this.catalogue, library);
    this.builder = createBuilder(this.catalogue, this.kit, createRegistry(generators()));
    for (const [file, text] of Object.entries(ruleTexts())) {
      try {
        const t = parseRules(text, file);
        this.rules.set(file, t);
      } catch (e) {
        console.error(e);
      }
    }
    try {
      const env = this.builder.build(SKY, { seed: 1 }).environment ?? null;
      // The sky's far terrain is a showroom backdrop: its ridges start 650 m from the origin,
      // inside a real area. Keep the dome (and precipitation), leave the ridges out.
      if (env?.backdrop) for (const child of [...env.backdrop.children]) if (child.name !== 'sky-dome' && child.name !== 'precipitation') env.backdrop.remove(child);
      this.view.applyEnvironment(env);
    } catch (e) {
      console.error(e);
    }
    this.selection.visible = false;
    this.view.scene.add(this.selection);
    this.bind();
    await this.listAreas();
    $('loading').hidden = true;
    const p = new URLSearchParams(location.hash.slice(1));
    const asked = p.get('buildings');
    buildingStudy = asked === 'generated' ? null : (asked ?? 'mesh');
    literalStage = p.get('stage') ?? '3d';
    const first = p.get('area') ?? (this.available.has('bergun') ? 'bergun' : [...this.available][0]);
    if (first) await this.load(first, p.get('cam'));
    else $('progress').textContent = 'No area package built yet: see docs/EXPLORER.md';
    this.view.renderer.setAnimationLoop(() => this.frame());
  }

  async listAreas(): Promise<void> {
    const res = await fetch(`${WORLD}/areas.json`);
    this.areas = ((await res.json()) as { areas: AreaDef[] }).areas;
    await Promise.all(
      this.areas.map(async (a) => {
        const r = await fetch(`${PACKAGES}/${a.id}/manifest.json`, { method: 'HEAD' });
        if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) this.available.add(a.id);
      }),
    );
    const sel = $<HTMLSelectElement>('area');
    sel.innerHTML = this.areas
      .map((a) => `<option value="${a.id}" ${this.available.has(a.id) ? '' : 'disabled'}>${esc(a.name)} · ${a.region}${this.available.has(a.id) ? '' : ' (not built)'}</option>`)
      .join('');
  }

  bind(): void {
    const sel = $<HTMLSelectElement>('area');
    sel.onchange = () => void this.load(sel.value, null);
    $('mode').onclick = () => this.toggleMode();
    $('overview').onclick = () => this.overview(true);
    $('help-close').onclick = () => this.toggleHelp(false);
    $<HTMLInputElement>('detail').onchange = (e) => {
      if (this.area) this.area.detail.value = (e.target as HTMLInputElement).checked ? 1 : 0;
    };
    $<HTMLSelectElement>('lodscale').onchange = (e) => {
      if (this.area) this.area.objects.lodScale = Number((e.target as HTMLSelectElement).value);
    };
    $('inspect-close').onclick = () => this.select(null);
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).closest('input, select, textarea')) return;
      if (e.code === 'KeyH') this.toggleHelp();
      if (e.code === 'KeyB') this.toggleGroundView();
      if (e.code === 'Home') this.overview(true);
      if (e.code === 'Escape') {
        this.select(null);
        this.toggleHelp(false);
      }
    });
    this.controls.onSpeed = (s) => ($('speed').textContent = s);
    this.controls.onChange = () => this.scheduleHash();
    this.controls.onMode = (m) => {
      $('mode').textContent = MODE_NAMES[m];
      if (!$('help').hidden) this.toggleHelp(true);
    };
    this.controls.groundAt = (x, z) => this.area?.field.at(x, z) ?? -1e9;
    this.controls.hit = (ray) => this.area?.field.raycast(ray) ?? null;
    $('mode').textContent = MODE_NAMES[this.controls.mode];
    const canvas = this.view.renderer.domElement;
    let down = { x: 0, y: 0 };
    canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
    canvas.addEventListener('pointerup', (e) => {
      if (e.button !== 0 || e.ctrlKey || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      this.pickAt(e.clientX, e.clientY);
    });
  }

  /** Map → fly → street → map. */
  toggleMode(): void {
    const order: Mode[] = ['map', 'fly', 'street'];
    this.controls.setMode(order[(order.indexOf(this.controls.mode) + 1) % order.length]!);
  }

  /** The help overlay with the controls of the current mode. */
  toggleHelp(show = $('help').hidden): void {
    $('help').hidden = !show;
    if (!show) return;
    $('help-body').innerHTML =
      `<h2>${MODE_NAMES[this.controls.mode]} mode</h2><table>` +
      [...this.controls.help(), ['B', 'ground data: land-cover classes, then ground surfaces, as flat false colours with a legend; again: back to the aerial']]
        .map(([k, v]) => `<tr><th>${esc(k!)}</th><td>${esc(v!)}</td></tr>`)
        .join('') +
      '</table>';
  }

  /** The whole area from the south-west; glides there when `glide` (no jump cut). */
  overview(glide = false): void {
    if (!this.area) return;
    const s = this.area.manifest.sizeM;
    const c = this.area.field.at(0, 0);
    if (this.controls.mode !== 'map') this.controls.setMode('map');
    const eye = new THREE.Vector3(-s * 0.32, c + s * 0.42, s * 0.62), target = new THREE.Vector3(0, c, 0);
    if (glide) this.controls.glideLookAt(eye, target, 1.6);
    else this.controls.lookAt(eye, target);
  }

  scheduleHash(): void {
    clearTimeout(this.hashTimer);
    this.hashTimer = window.setTimeout(() => {
      if (!this.area) return;
      const p = this.view.camera.position;
      const d = this.view.camera.getWorldDirection(new THREE.Vector3());
      const yaw = Math.atan2(-d.x, -d.z) / DEG, pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)) / DEG;
      const cam = [p.x, p.y, p.z, yaw, pitch].map((v) => v.toFixed(1)).join(',');
      history.replaceState(null, '', `#area=${this.area.manifest.id}&cam=${cam}${buildingStudy === 'mesh' ? '' : `&buildings=${buildingStudy ?? 'generated'}`}${literalStage && literalStage !== '3d' ? `&stage=${literalStage}` : ''}`);
    }, 300);
  }

  setCamera(cam: string | null): boolean {
    const v = cam?.split(',').map(Number);
    if (!v || v.length < 5 || v.some((x) => !Number.isFinite(x))) return false;
    this.controls.set(new THREE.Vector3(v[0], v[1], v[2]), v[3]! * DEG, v[4]! * DEG);
    return true;
  }

  async load(id: string, cam: string | null): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    this.select(null);
    const progress = $('progress');
    progress.textContent = `Loading ${id}…`;
    const hadArea = !!this.area;
    try {
      if (this.area) {
        this.view.scene.remove(this.area.terrain, this.area.objects.root);
        this.area.objects.dispose();
        this.area.meadow.dispose();
        this.area.terrain.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
        this.area.ortho.dispose();
        this.area = null;
      }
      const base = `${PACKAGES}/${id}`;
      const manifest = (await (await fetch(`${base}/manifest.json`)).json()) as Manifest;
      const [raw, doc, lc, loaded] = await Promise.all([
        fetch(`${base}/${manifest.terrain.file}`).then((r) => r.arrayBuffer()),
        fetch(`${base}/${manifest.placements}`).then((r) => r.json() as Promise<PlacementsDoc>),
        imagePixels(`${base}/${manifest.landcover.file}`),
        new THREE.TextureLoader().loadAsync(`${base}/${manifest.ortho.file}`),
      ]);
      await applyBuildingStudy(id, doc);
      // The photo without the ways the scene draws itself (explorer/ortho.ts).
      const photo = orthoWithoutWays(loaded.image as HTMLImageElement, manifest.sizeM, doc.placements, this.catalogue);
      // The ways painted on the ground (pedestrian ways): their surface's colour in the photo.
      paintGroundWays(photo, manifest.sizeM, doc.groundWays ?? [], this.catalogue);
      const cleared = new THREE.CanvasTexture(photo);
      loaded.dispose();
      const ortho: THREE.Texture = cleared;
      ortho.colorSpace = THREE.SRGBColorSpace;
      ortho.anisotropy = this.view.renderer.capabilities.getMaxAnisotropy();
      const field = new Heightfield(manifest.terrain, raw, manifest.baseM);
      this.view.setTerrain(field, doc.placements);
      this.controls.limit = manifest.sizeM * 1.2;
      const groundByFid = new Map<string, number>();
      doc.placements.forEach((p, i) => {
        if (p.domain === 'ground') groundByFid.set(p.fid, i);
      });
      const ground = this.groundLayers(doc, lc, groundByFid, manifest.sizeM);
      openGroundLuminance(ground, photo);
      ground.classes = classColours(ground, photo);
      this.landcoverRaw = new Uint32Array(lc.width * lc.height);
      for (let p = 0; p < this.landcoverRaw.length; p++) this.landcoverRaw[p] = lc.data[p * 4]! + 256 * lc.data[p * 4 + 1]! + 65536 * lc.data[p * 4 + 2]!;
      const t = buildTerrain(field, ortho, this.kit, ground);
      const objects = new Objects(doc.placements, this.builder, field);
      objects.groundDrape = t.drape;
      this.view.scene.add(t.group, objects.root);
      // Grass tufts and flowers near the camera (explorer/meadow.ts).
      const meadow = new Meadow(field, ground, photo, pavedMask(2048, manifest.sizeM, doc.placements, this.catalogue, doc.groundWays ?? []));
      t.group.add(meadow.group);
      this.area = { manifest, field, doc, objects, terrain: t.group, ortho, ground, groundByFid, detail: t.detail, overlay: t.overlay, meadow };
      this.showGroundView();
      t.detail.value = $<HTMLInputElement>('detail').checked ? 1 : 0;
      objects.lodScale = Number($<HTMLSelectElement>('lodscale').value);
      $<HTMLSelectElement>('area').value = id;
      $('area-note').textContent = manifest.note ?? '';
      $('attribution').textContent = `${manifest.attribution.join(' · ')} · Designs openSwissWorld (CC BY 4.0)`;
      // A new area glides in from the current view; the first one starts at the overview.
      if (!this.setCamera(cam)) this.overview(hadArea);
      this.startedAt = performance.now();
      this.scheduleHash();
    } catch (e) {
      console.error(e);
      progress.textContent = `Could not load ${id}: ${(e as Error).message}`;
    } finally {
      this.loading = false;
    }
  }

  /** The library layer of each land-cover pixel's ground decision (surface → material). */
  groundLayers(doc: PlacementsDoc, lc: { data: Uint8ClampedArray; width: number; height: number }, byFid: Map<string, number>, sizeM: number): GroundLayers {
    const layerOfSurface = (id: string | undefined): number => {
      if (!id || !this.catalogue.has(id)) return -1;
      const material = this.catalogue.get(id).material;
      return typeof material === 'string' ? this.kit.layer(material) : -1;
    };
    // Open ground: surfaces of grass in the catalogue groups of farmed and open land get the shadow
    // lift, and flowers where their catalogue scatter has flowered parts (`colours` with `chance`).
    const open = new Float32Array(OPEN_SLOTS * OPEN_STRIDE);
    const slotOf = new Map<string, number>();
    const slotOfSurface = (id: string | undefined): number => {
      if (!id || !this.catalogue.has(id)) return 0;
      if (slotOf.has(id)) return slotOf.get(id)!;
      const e = this.catalogue.get(id) as unknown as Record<string, unknown>;
      let slot = 0;
      if (e.material === 'materials/ground/grass' && OPEN_GROUPS.includes(String(e.group)) && slotOf.size + 1 < OPEN_SLOTS) {
        slot = slotOf.size + 1;
        let rate = 0;
        const colours: string[] = [];
        for (const layer of (e.detail as Array<Record<string, unknown>> | undefined) ?? []) {
          if (layer.type !== 'scatter') continue;
          for (const part of (layer.parts as Array<Record<string, unknown>> | undefined) ?? []) {
            if (!Array.isArray(part.colours) || typeof part.chance !== 'number') continue;
            rate += (Number(layer.per100m2) / 100) * part.chance;
            colours.push(...(part.colours as string[]));
          }
        }
        open[slot * OPEN_STRIDE] = rate;
        open[slot * OPEN_STRIDE + 1] = 1;
        for (let k = 0; k < 3; k++) {
          const c = new THREE.Color(colours.length ? colours[k % colours.length]! : '#ffffff');
          open.set([c.r, c.g, c.b, 0], slot * OPEN_STRIDE + 4 + k * 4);
        }
      }
      slotOf.set(id, slot);
      return slot;
    };
    const bg = layerOfSurface(doc.background.id);
    const bgSlot = slotOfSurface(doc.background.id);
    const lut = doc.landcoverIndex.map((fid) => {
      const i = byFid.get(fid);
      const l = i === undefined ? -1 : layerOfSurface(doc.placements[i]!.id);
      return l >= 0 ? l : bg;
    });
    const slut = doc.landcoverIndex.map((fid) => {
      const i = byFid.get(fid);
      return i === undefined ? bgSlot : slotOfSurface(doc.placements[i]!.id);
    });
    const n = lc.width * lc.height;
    const layers = new Uint8Array(n);
    const slots = new Uint8Array(n);
    for (let p = 0; p < n; p++) {
      const v = lc.data[p * 4]! + 256 * lc.data[p * 4 + 1]! + 65536 * lc.data[p * 4 + 2]!;
      const l = v === 0 ? bg : (lut[v - 1] ?? bg);
      layers[p] = l >= 0 ? l + 1 : 0;
      slots[p] = v === 0 ? bgSlot : (slut[v - 1] ?? bgSlot);
    }
    // The ways painted on the ground: their surface's material is the grain there, not open ground;
    // the paved ones (not gravel, dirt or grass) get it at full contrast (explorer/terrain.ts).
    const paved = new Uint8Array(n);
    if (doc.groundWays?.length && lc.width === lc.height) {
      const ways = groundWayRaster(lc.width, sizeM, doc.groundWays, (w) => layerOfSurface(w.surface) + 1);
      // Paved ones as wide as they are painted (explorer/ortho.ts PAVED_MARGIN_M).
      const hard = groundWayRaster(
        lc.width,
        sizeM,
        doc.groundWays,
        (w) => {
          const e = this.catalogue.has(w.surface) ? (this.catalogue.get(w.surface) as unknown as Record<string, unknown>) : undefined;
          return e && e.group !== 'unbound' && e.group !== 'grass' ? layerOfSurface(w.surface) + 1 : 0;
        },
        PAVED_MARGIN_M,
      );
      for (let p = 0; p < n; p++) {
        const v = hard[p] || ways[p];
        if (!v) continue;
        layers[p] = v;
        slots[p] = 0;
        paved[p] = hard[p] ? 255 : 0;
      }
    }
    const ids = this.catalogue.list('materials').filter((e) => this.kit.layer(e.id) >= 0);
    const count = Math.max(1, ...ids.map((e) => this.kit.layer(e.id) + 1));
    // Per layer: 1 / repeat, mean luminance of the colour map (the grain is normalised to it),
    // vegetation flag (from the material's usage).
    const info = new Float32Array(count * 4);
    const tex = this.kit.uniforms.oswColour?.value as THREE.DataArrayTexture | undefined;
    const lib = tex?.image as { data: Uint8Array; width: number; height: number } | undefined;
    for (const e of ids) {
      const l = this.kit.layer(e.id);
      let mean = 0.75;
      if (lib) {
        const n = lib.width * lib.height, o = l * n * 4;
        let sum = 0;
        for (let p = 0; p < n; p++) sum += 0.2126 * lib.data[o + p * 4]! + 0.7152 * lib.data[o + p * 4 + 1]! + 0.0722 * lib.data[o + p * 4 + 2]!;
        mean = Math.max(0.05, sum / n / 255);
      }
      // a: a natural floor (ground, not road, not vegetation: forest floor, rock), whose grain the
      // terrain uses under vegetation pixels too (explorer/terrain.ts).
      const usage = (e.usage as string[] | undefined) ?? [];
      const floor = usage.includes('ground') && !usage.includes('road') && !usage.includes('vegetation') ? 1 : 0;
      info.set([1 / (Number(e.repeatMetres) || 2), mean, usage.includes('vegetation') ? 1 : 0, floor], l * 4);
    }
    // The scanned meadow grass and asphalt (tools/materials/cc0.json) are the grains where the
    // land cover gives no material of its own; the synthesized ones if they are missing.
    const pick = (a: string, b: string) => (this.kit.layer(a) >= 0 ? this.kit.layer(a) : this.kit.layer(b));
    return { layers, slots, open, ways: paved, size: lc.width, info, grass: pick('materials/ground/meadow-grass', 'materials/ground/grass'), grain: pick('materials/road/asphalt-aggregate', 'materials/road/asphalt') };
  }

  /** Cycles the ground view (key B): aerial → land-cover classes → ground surfaces. */
  groundView = 0;
  toggleGroundView(): void {
    this.groundView = (this.groundView + 1) % GROUND_VIEWS.length;
    this.showGroundView();
  }

  /** Paints the current ground view as flat false colours over the terrain, with a legend. */
  showGroundView(): void {
    const legend = $('legend');
    const a = this.area;
    if (!a || this.groundView === 0) {
      a?.overlay(null);
      legend.hidden = true;
      return;
    }
    const { doc, groundByFid } = a;
    const byClass = this.groundView === 1;
    const keyOf = (v: number): string => {
      const i = v > 0 ? groundByFid.get(doc.landcoverIndex[v - 1]!) : undefined;
      const p = i === undefined ? null : doc.placements[i]!;
      if (byClass) return p ? String(p.inputs.landcover ?? 'unclassified') : 'no polygon (background)';
      return (p?.id ?? doc.background.id).replace('surfaces/ground/', '');
    };
    const raw = this.landcoverRaw!;
    const keyOfValue = new Map<number, string>();
    const count = new Map<string, number>();
    for (const v of raw) {
      let k = keyOfValue.get(v);
      if (k === undefined) keyOfValue.set(v, (k = keyOf(v)));
      count.set(k, (count.get(k) ?? 0) + 1);
    }
    const keys = [...count.keys()].sort((x, y) => count.get(y)! - count.get(x)!);
    const colour = new Map<string, THREE.Color>();
    keys.forEach((k, i) => {
      const fixed = byClass ? LANDCOVER_COLOURS[k] : undefined;
      colour.set(k, fixed ? new THREE.Color(fixed) : k.startsWith('no polygon') ? new THREE.Color('#202020') : new THREE.Color().setHSL((i * 0.618034) % 1, 0.7, 0.55));
    });
    const rgba = new Uint8Array(raw.length * 4);
    const bytes = new Map([...colour].map(([k, c]) => {
      const s = c.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
      return [k, [s.r, s.g, s.b].map((x) => Math.round(x * 255))];
    }));
    for (let p = 0; p < raw.length; p++) {
      const c = bytes.get(keyOfValue.get(raw[p]!)!)!;
      rgba.set([c[0]!, c[1]!, c[2]!, 217], p * 4);
    }
    a.overlay(rgba);
    legend.innerHTML =
      `<h2>${byClass ? 'Land cover (rule input <code>landcover</code>)' : 'Ground surface (rule result)'}</h2><table>` +
      keys.map((k) => `<tr><td><span class="swatch" style="background:#${colour.get(k)!.getHexString(THREE.SRGBColorSpace)}"></span></td><td>${esc(k)}</td><td>${((100 * count.get(k)!) / raw.length).toFixed(1)} %</td></tr>`).join('') +
      '</table><p class="muted">B: next view</p>';
    legend.hidden = false;
  }

  pickAt(cx: number, cy: number): void {
    if (!this.area) return;
    const rect = this.view.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.view.camera);
    const hits = ray.intersectObjects(this.area.objects.pickables(), true);
    const ground = this.area.field.raycast(ray.ray);
    const groundD = ground ? ground.distanceTo(this.view.camera.position) : Infinity;
    for (const h of hits) {
      if (h.distance > groundD + 0.5) break;
      const idx = this.area.objects.placementOf(h);
      if (idx !== null) {
        this.select(idx);
        return;
      }
    }
    if (ground) this.selectGround(ground);
  }

  ruleText(table: string, index: number): string {
    const t = this.rules.get(table);
    const r = t?.rules[index];
    if (!r) return '';
    return `when: ${r.when ? JSON.stringify(r.when) : '(always: the default)'}\nthen: ${JSON.stringify(r.then)}`;
  }

  describe(p: Placement, lod: number | string, title = ''): string {
    const r = p.rule;
    const extra = (p.extra ?? [])
      .map((x) => `<p>${esc(x.table)} rule ${x.index + 1} → <code>${esc(x.id)}</code>${x.default ? ' <span class="default">default</span>' : ''}</p><pre>${esc(this.ruleText(x.table, x.index))}</pre>`)
      .join('');
    const also = p.also ? `<h3>Also decided</h3><pre>${esc(JSON.stringify(p.also, null, 1))}</pre>` : '';
    const anchor = p.anchor ? `${p.anchor.type}${p.anchor.type === 'building' ? `, ${p.anchor.footprint.length}-point footprint, eave ${p.anchor.eaveM} m, ridge ${p.anchor.ridgeM} m, roof ${p.anchor.roof}` : p.anchor.type === 'line' ? `, ${p.anchor.points.length} points` : p.anchor.type === 'area' ? `, ${p.anchor.ring.length}-point ring` : ''}` : 'point';
    return (
      `${title}<h2>${esc(p.id)}</h2>` +
      `<p class="muted">${esc(p.domain)} · ${esc(p.fid)} · seed ${p.seed} · LOD ${lod} · ${esc(anchor)}</p>` +
      `<p><a href="/#id=${encodeURIComponent(p.id)}&seed=${p.seed}" target="_blank">Open the type in the viewer</a></p>` +
      `<h3>Rule</h3><p>${esc(r.table)} rule ${r.index + 1}${r.default ? ' <span class="default">(the table default: data missing or unusual)</span>' : ''}</p>` +
      (r.note ? `<p class="muted">${esc(r.note)}</p>` : '') +
      `<pre>${esc(this.ruleText(r.table, r.index))}</pre>${extra}${also}` +
      `<h3>Inputs</h3><pre>${esc(JSON.stringify(p.inputs, null, 1))}</pre>` +
      `<p class="muted">position ${p.at.map((v) => v.toFixed(1)).join(', ')} · yaw ${(p.yaw / DEG).toFixed(0)}°</p>`
    );
  }

  select(index: number | null): void {
    this.selected = index;
    const panel = $('inspect');
    if (index === null || !this.area) {
      panel.hidden = true;
      this.selection.visible = false;
      return;
    }
    const info = this.area.objects.info(index);
    if (!info) return;
    $('inspect-body').innerHTML = this.describe(info.placement, info.lod >= 0 ? info.lod : 'instanced');
    panel.hidden = false;
    const box = this.area.objects.boxOf(index);
    if (box) {
      this.selection.box.copy(box.expandByScalar(0.3));
      this.selection.visible = true;
    } else this.selection.visible = false;
  }

  selectGround(at: THREE.Vector3): void {
    if (!this.area) return;
    const { field, doc, ground, groundByFid } = this.area;
    const size = ground.size;
    const col = Math.floor(((at.x + field.half) / (2 * field.half)) * size);
    const row = Math.floor(((at.z + field.half) / (2 * field.half)) * size);
    this.selected = null;
    this.selection.visible = false;
    const pixel = row >= 0 && row < size && col >= 0 && col < size ? row * size + col : -1;
    const fidIndex = this.landcoverAt(pixel);
    const panel = $('inspect');
    const where = `<p class="muted">ground at ${at.x.toFixed(1)}, ${at.z.toFixed(1)} · ${(at.y + this.area.manifest.baseM).toFixed(1)} m a.s.l.</p>`;
    if (fidIndex !== null) {
      const fid = doc.landcoverIndex[fidIndex]!;
      const i = groundByFid.get(fid);
      if (i !== undefined) {
        $('inspect-body').innerHTML = this.describe(doc.placements[i]!, 'terrain', where);
        panel.hidden = false;
        return;
      }
    }
    const bg = doc.background;
    $('inspect-body').innerHTML =
      `${where}<h2>${esc(bg.id)}</h2><p class="muted">ground without a mapped polygon (area background)</p>` +
      `<h3>Rule</h3><p>${esc(bg.rule.table)} rule ${bg.rule.index + 1}${bg.rule.default ? ' <span class="default">(default)</span>' : ''}</p>` +
      `<pre>${esc(this.ruleText(bg.rule.table, bg.rule.index))}</pre><h3>Inputs</h3><pre>${esc(JSON.stringify(bg.inputs, null, 1))}</pre>`;
    panel.hidden = false;
  }

  landcoverRaw: Uint32Array | null = null;

  /** Index into landcoverIndex of the polygon covering a land-cover pixel, or null. */
  landcoverAt(pixel: number): number | null {
    if (!this.landcoverRaw || pixel < 0) return null;
    const v = this.landcoverRaw[pixel] ?? 0;
    return v > 0 ? v - 1 : null;
  }

  frame(): void {
    const dt = Math.min(0.1, this.clock.getDelta());
    this.frameMs = this.frameMs * 0.9 + dt * 1000 * 0.1;
    this.controls.update(dt);
    const cam = this.view.camera;
    if (this.area) {
      const loadingPhase = performance.now() - this.startedAt < 60000 && this.area.objects.stats.pending > 0;
      const pending = this.area.objects.update(cam.position, this.clock.elapsedTime, loadingPhase ? 60 : 10);
      this.area.meadow.update(cam.position, this.area.detail.value > 0.5 && this.groundView === 0);
      const s = this.area.objects.stats;
      $('progress').textContent = pending > 0 ? `Building… ${pending} waiting · ${s.built} built` : '';
      const focus = this.controls.focus();
      this.view.followShadow(focus, focus.distanceTo(cam.position));
    }
    this.view.render();
    const info = this.view.renderer.info;
    if (this.area) {
      const s = this.area.objects.stats;
      $('stats').textContent =
        `${this.frameMs.toFixed(1)} ms/frame · ${(info.render.triangles / 1e6).toFixed(2)} M triangles · ${info.render.calls} draw calls · ` +
        `${s.unique} objects + ${s.instanced} instances in ${s.sets} sets · built ${s.built} (${(s.buildMs / 1000).toFixed(1)} s)${s.failed ? ` · ${s.failed} failed` : ''}`;
    }
  }
}

const app = new Explorer();
declare global {
  interface Window {
    osw: unknown;
  }
}
window.osw = {
  app,
  /** True when the area is loaded and nothing waits to be built. */
  ready: () => !!app.area && !app.loading && app.area.objects.stats.pending === 0 && app.area.objects.stats.built > 0,
  camera: (cam: string) => app.setCamera(cam),
  /** Camera `above` metres over the ground at x, z, looking along yaw/pitch (degrees). */
  cameraGround: (x: number, z: number, above: number, yaw: number, pitch: number) =>
    app.setCamera([x, (app.area?.field.at(x, z) ?? 0) + above, z, yaw, pitch].join(',')),
  /** Camera at eye, looking at target (each x,z with heights above ground). */
  look: (ex: number, ez: number, eh: number, tx: number, tz: number, th: number) => {
    const f = app.area?.field;
    if (!f) return;
    // Any eye height and view: fly mode (map mode keeps 2 m and looks below the horizon).
    app.controls.setMode('fly');
    app.controls.lookAt(new THREE.Vector3(ex, f.at(ex, ez) + eh, ez), new THREE.Vector3(tx, f.at(tx, tz) + th, tz));
  },
  load: (id: string, cam: string | null = null) => app.load(id, cam),
  /** Buildings for the next load: 'mesh' (the default), 'shell', or null / 'generated' (the generated ones). */
  study: (v: string | null) => (buildingStudy = v === 'generated' ? null : v),
  stats: () => ({ ...(app.area?.objects.stats ?? {}), frameMs: app.frameMs, triangles: app.view.renderer.info.render.triangles, calls: app.view.renderer.info.render.calls, failures: app.area?.objects.failures.slice(0, 20) }),
  pick: (x: number, y: number) => app.pickAt(x, y),
  select: (i: number) => app.select(i),
};
app.start().catch((e) => {
  console.error(e);
  $('loading').textContent = `Could not start: ${(e as Error).message}`;
});
