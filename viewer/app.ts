/**
 * The openSwissWorld viewer: browse every type, see what it uses and what uses it, compare
 * seeds and levels of detail, edit its YAML live, test the rules and stress the renderer.
 */
import * as THREE from 'three';
import { stringify } from 'yaml';
import { danglingReferences, loadCatalogue, type Catalogue, type Entry } from '../core/catalogue.ts';
import { LODS, type Built, type Lod } from '../core/generator.ts';
import { disposeGeometries } from '../core/geometry.ts';
import { createMaterialKit, type DecodedLibrary, type MaterialKit } from '../core/materials.ts';
import { mix } from '../core/random.ts';
import { createBuilder, createRegistry, measure, type Builder, type Registry } from '../core/registry.ts';
import { decide, parseRules, type RuleTable } from '../core/rules.ts';
import { catalogueFiles, generators, ruleTexts } from './load.ts';
import { Stage, type View } from './stage.ts';
import { decodeLibrary } from './textures.ts';

type Mode = 'single' | 'seeds' | 'lods' | 'stress';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const ROOT_LABELS: Record<string, string> = {
  palettes: 'Palettes',
  materials: 'Materials',
  surfaces: 'Surfaces',
  profiles: 'Profiles',
  parts: 'Parts',
  assets: 'Assets',
  ensembles: 'Ensembles',
  biomes: 'Biomes',
  sky: 'Sky',
};

class App {
  files = catalogueFiles();
  catalogue: Catalogue = loadCatalogue(this.files);
  registry: Registry = createRegistry(generators());
  library!: DecodedLibrary;
  kit!: MaterialKit;
  builder!: Builder;
  rules: RuleTable[] = [];
  stage = new Stage($('stage'));
  selected = '';
  seed = 1;
  lod: Lod = 0;
  mode: Mode = 'single';
  stressCount = 100;
  showGround = true;
  skyId = '';
  built: Built[] = [];
  open = new Set<string>();
  filter = '';
  priority = '';

  async start(): Promise<void> {
    this.library = await decodeLibrary(this.catalogue);
    this.rebuildKit();
    for (const [file, text] of Object.entries(ruleTexts())) {
      try {
        this.rules.push(parseRules(text, file));
      } catch (e) {
        console.error(e);
      }
    }
    this.readHash();
    this.bindControls();
    this.renderSkyOptions();
    this.renderTree();
    this.renderRules();
    this.renderIssues();
    if (!this.selected || !this.catalogue.has(this.selected)) this.selected = this.firstEntry();
    this.applySky();
    this.select(this.selected);
    this.stage.onFrame = () => this.renderStats();
    $('loading').remove();
  }

  rebuildKit(): void {
    this.kit?.dispose();
    this.kit = createMaterialKit(this.catalogue, this.library);
    this.builder = createBuilder(this.catalogue, this.kit, this.registry);
  }

  firstEntry(): string {
    return this.catalogue.list('assets')[0]?.id ?? this.catalogue.list()[0]?.id ?? '';
  }

  // ————— URL state —————

  readHash(): void {
    const p = new URLSearchParams(location.hash.slice(1));
    this.selected = p.get('id') ?? '';
    this.seed = Number(p.get('seed') ?? 1) || 1;
    this.lod = Math.min(3, Number(p.get('lod') ?? 0)) as Lod;
    this.mode = (p.get('mode') as Mode) ?? 'single';
    this.stage.view = (p.get('view') as View) ?? 'orbit';
    this.skyId = p.get('sky') ?? '';
  }

  writeHash(): void {
    const p = new URLSearchParams({ id: this.selected, seed: String(this.seed), lod: String(this.lod), mode: this.mode, view: this.stage.view });
    if (this.skyId) p.set('sky', this.skyId);
    history.replaceState(null, '', '#' + p.toString());
  }

  // ————— Controls —————

  bindControls(): void {
    const seed = $<HTMLInputElement>('seed');
    seed.value = String(this.seed);
    seed.onchange = () => { this.seed = Number(seed.value) || 1; this.rebuild(); };
    $('seed-next').onclick = () => { this.seed++; seed.value = String(this.seed); this.rebuild(); };
    const lod = $<HTMLSelectElement>('lod');
    lod.value = String(this.lod);
    lod.onchange = () => { this.lod = Number(lod.value) as Lod; this.rebuild(); };
    const mode = $<HTMLSelectElement>('mode');
    mode.value = this.mode;
    mode.onchange = () => { this.mode = mode.value as Mode; $('stress-box').hidden = this.mode !== 'stress'; this.rebuild(true); };
    $('stress-box').hidden = this.mode !== 'stress';
    const count = $<HTMLInputElement>('stress-count');
    count.oninput = () => { this.stressCount = Number(count.value); $('stress-value').textContent = count.value; };
    count.onchange = () => this.rebuild(true);
    const view = $<HTMLSelectElement>('view');
    view.value = this.stage.view;
    view.onchange = () => { this.stage.view = view.value as View; this.stage.frameContent(this.built[0]?.size); this.writeHash(); };
    const ground = $<HTMLInputElement>('ground');
    ground.onchange = () => { this.showGround = ground.checked; this.applyGround(); };
    $<HTMLSelectElement>('sky').onchange = (e) => { this.skyId = (e.target as HTMLSelectElement).value; this.applySky(); this.writeHash(); };
    $('shot').onclick = () => this.stage.screenshot(`${this.selected}-s${this.seed}-l${this.lod}`);
    const search = $<HTMLInputElement>('search');
    search.oninput = () => { this.filter = search.value.toLowerCase(); this.renderTree(); };
    $<HTMLSelectElement>('priority').onchange = (e) => { this.priority = (e.target as HTMLSelectElement).value; this.renderTree(); };
    $('expand').onclick = () => { for (const g of this.groups().keys()) this.open.add(g); this.renderTree(); };
    $('collapse').onclick = () => { this.open.clear(); this.renderTree(); };
    $('apply').onclick = () => this.applyEdit();
    $('save').onclick = () => this.saveEdit();
    $('download').onclick = () => this.downloadEdit();
    $('revert').onclick = () => this.renderEditor();
    for (const tab of document.querySelectorAll<HTMLButtonElement>('.tabs button')) {
      tab.onclick = () => {
        document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b === tab));
        document.querySelectorAll<HTMLElement>('.panel').forEach((p) => (p.hidden = p.id !== tab.dataset.panel));
      };
    }
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { this.step(e.key === 'ArrowDown' ? 1 : -1); e.preventDefault(); }
      else if (e.key === 'v') $('seed-next').click();
      else if (e.key === 'l') { this.lod = ((this.lod + 1) % 4) as Lod; lod.value = String(this.lod); this.rebuild(); }
      else if (e.key === 'c') { view.value = this.stage.view === 'orbit' ? 'cyclist' : 'orbit'; view.onchange!(new Event('change')); }
      else if (e.key === 'g') { ground.checked = !ground.checked; ground.onchange!(new Event('change')); }
      else if (e.key === 'p') $('shot').click();
    });
  }

  /** Visible entries in tree order, for arrow-key browsing. */
  visibleIds(): string[] {
    return [...this.groups().values()].flat().map((e) => e.id);
  }

  step(d: number): void {
    const ids = this.visibleIds();
    const i = ids.indexOf(this.selected);
    const next = ids[(i + d + ids.length) % ids.length];
    if (next) {
      this.open.add(this.catalogue.group(next));
      this.select(next);
      this.renderTree();
    }
  }

  // ————— Tree —————

  groups(): Map<string, Entry[]> {
    const out = new Map<string, Entry[]>();
    const f = this.filter;
    for (const e of [...this.catalogue.entries.values()].sort((a, b) => a.id.localeCompare(b.id))) {
      if (e.abstract) continue;
      if (this.priority && e.priority !== this.priority) continue;
      if (f && !(e.id.includes(f) || e.name.toLowerCase().includes(f) || (e.tags ?? []).some((t) => t.includes(f)))) continue;
      const g = this.catalogue.group(e.id);
      if (!out.has(g)) out.set(g, []);
      out.get(g)!.push(e);
    }
    return out;
  }

  renderTree(): void {
    const groups = this.groups();
    const byRoot = new Map<string, string[]>();
    for (const g of groups.keys()) {
      const root = g.split('/')[0]!;
      if (!byRoot.has(root)) byRoot.set(root, []);
      byRoot.get(root)!.push(g);
    }
    let total = 0;
    const html: string[] = [];
    for (const root of Object.keys(ROOT_LABELS)) {
      const gs = byRoot.get(root);
      if (!gs) continue;
      const n = gs.reduce((a, g) => a + groups.get(g)!.length, 0);
      total += n;
      html.push(`<div class="root">${ROOT_LABELS[root]} <span>${n}</span></div>`);
      for (const g of gs) {
        const items = groups.get(g)!;
        const open = this.open.has(g) || !!this.filter || items.some((e) => e.id === this.selected);
        html.push(`<details ${open ? 'open' : ''} data-group="${g}"><summary>${esc(g.split('/').slice(1).join(' / ') || g)} <span>${items.length}</span></summary>`);
        for (const e of items) {
          const pr = e.priority ? `<i class="${e.priority}">${e.priority}</i>` : '';
          html.push(`<a href="#" data-id="${e.id}" class="${e.id === this.selected ? 'on' : ''}" title="${e.id}">${esc(e.name)}${pr}</a>`);
        }
        html.push('</details>');
      }
    }
    const tree = $('tree');
    tree.innerHTML = html.join('');
    $('count').textContent = `${total} types`;
    tree.querySelectorAll<HTMLAnchorElement>('a[data-id]').forEach((a) => (a.onclick = (ev) => { ev.preventDefault(); this.select(a.dataset.id!); this.renderTree(); }));
    tree.querySelectorAll<HTMLDetailsElement>('details').forEach((d) => (d.ontoggle = () => { if (d.open) this.open.add(d.dataset.group!); else this.open.delete(d.dataset.group!); }));
    tree.querySelector('a.on')?.scrollIntoView({ block: 'nearest' });
  }

  // ————— Selection and building —————

  select(id: string): void {
    if (!this.catalogue.has(id)) return;
    this.selected = id;
    this.open.add(this.catalogue.group(id));
    this.renderInspector();
    this.renderEditor();
    this.rebuild(true);
  }

  rebuild(frame = false): void {
    for (const b of this.built) {
      b.dispose?.();
      disposeGeometries(b.object);
    }
    this.built = [];
    const id = this.selected;
    if (!id) return;
    const entry = this.catalogue.get(id);
    const t0 = performance.now();
    try {
      if (!this.registry.for(entry.kind)) throw new Error(`No generator for kind "${entry.kind}"`);
      this.built = this.layout(id);
      this.stage.show(this.built);
      $('error').hidden = true;
    } catch (e) {
      console.error(e);
      this.stage.show([]);
      $('error').hidden = false;
      $('error').textContent = `Could not build ${id}: ${(e as Error).message}`;
    }
    $('build-ms').textContent = `${(performance.now() - t0).toFixed(0)} ms`;
    this.applyGround();
    if (frame) this.stage.frameContent(this.mode === 'single' ? this.built[0]?.size : undefined);
    this.renderLodStats();
    this.writeHash();
  }

  /** Builds the selection according to the mode, placed side by side. */
  layout(id: string): Built[] {
    const one = (seed: number, lod: Lod) => this.builder.build(id, { seed, lod, showroom: true });
    if (this.mode === 'single') return [one(this.seed, this.lod)];
    const first = one(this.seed, this.mode === 'lods' ? 0 : this.lod);
    const s = first.size ?? { width: 10, depth: 10, height: 5 };
    const gap = Math.max(s.width, s.depth) * 1.25 + 1;
    const items: Built[] = [first];
    if (this.mode === 'lods') {
      for (const lod of LODS.slice(1)) items.push(one(this.seed, lod));
      items.forEach((b, i) => b.object.position.x += (i - 1.5) * gap);
      return items;
    }
    const n = this.mode === 'seeds' ? 16 : this.stressCount;
    for (let i = 1; i < n; i++) items.push(one(this.mode === 'seeds' ? this.seed + i : mix(this.seed, i), this.lod));
    const cols = Math.ceil(Math.sqrt(n));
    items.forEach((b, i) => b.object.position.add(new THREE.Vector3((i % cols - (cols - 1) / 2) * gap, 0, (Math.floor(i / cols) - (cols - 1) / 2) * gap)));
    return items;
  }

  applyGround(): void {
    const entry = this.catalogue.entries.get(this.selected);
    const isGround = entry && (entry.kind === 'surface' || entry.id.startsWith('surfaces/') || entry.id.startsWith('sky/') || entry.id.startsWith('biomes/'));
    if (!this.showGround || isGround || this.built.some((b) => b.ownGround)) {
      this.stage.setGround(null);
      return;
    }
    const g = new THREE.Mesh(
      new THREE.CircleGeometry(4000, 64).rotateX(-Math.PI / 2),
      this.catalogue.has('materials/ground/grass')
        ? this.kit.surface('materials/ground/grass', { tint: '#98af60', projection: 'top' })
        : this.kit.plain('#98af60'),
    );
    g.position.y = -0.03;
    g.receiveShadow = true;
    this.stage.setGround(g);
  }

  // ————— Sky —————

  skyEntries(): Entry[] {
    return this.catalogue.list('sky').filter((e) => this.registry.for(e.kind));
  }

  renderSkyOptions(): void {
    const sel = $<HTMLSelectElement>('sky');
    const skies = this.skyEntries();
    if (!this.skyId && this.catalogue.has('sky/presets/summer-afternoon')) this.skyId = 'sky/presets/summer-afternoon';
    sel.innerHTML = `<option value="">Neutral studio light</option>` + skies.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join('');
    sel.value = this.skyId;
  }

  applySky(): void {
    if (!this.skyId || !this.catalogue.has(this.skyId)) {
      this.stage.applyEnvironment(null);
      return;
    }
    try {
      const built = this.builder.build(this.skyId, { seed: 1 });
      this.stage.applyEnvironment(built.environment ?? null);
    } catch (e) {
      console.error(e);
      this.stage.applyEnvironment(null);
    }
  }

  // ————— Inspector —————

  link(id: string): string {
    const known = this.catalogue.has(id);
    return `<a href="#" data-goto="${id}" class="${known ? '' : 'missing'}" title="${known ? id : 'missing: ' + id}">${esc(known ? this.catalogue.get(id).name : id)}</a><small>${id}</small>`;
  }

  renderInspector(): void {
    const e = this.catalogue.get(this.selected);
    const uses = [...(this.catalogue.uses.get(e.id) ?? [])].sort();
    const usedBy = [...(this.catalogue.usedBy.get(e.id) ?? [])].sort();
    const origin = e.origin ? `${e.origin.source}${e.origin.version ? ' ' + e.origin.version : ''}${e.origin.entry !== undefined ? ' · ' + e.origin.entry : ''}` : '—';
    const rulesUsing = this.rules.filter((t) => JSON.stringify(t.rules).includes(`"${e.id}"`)).map((t) => t.file);
    $('info').innerHTML = `
      <h2>${esc(e.name)}</h2>
      <p class="id">${e.id}</p>
      <dl>
        <dt>Kind</dt><dd>${esc(e.kind)}${this.registry.for(e.kind) ? '' : ' <b class="bad">no generator</b>'}</dd>
        <dt>Priority</dt><dd>${e.priority ?? '—'}</dd>
        <dt>Origin</dt><dd>${esc(origin)}</dd>
        ${e.extends ? `<dt>Extends</dt><dd>${this.link(e.extends)}</dd>` : ''}
        ${e.note ? `<dt>Note</dt><dd>${esc(e.note)}</dd>` : ''}
        ${rulesUsing.length ? `<dt>Rules</dt><dd>${rulesUsing.join(', ')}</dd>` : ''}
      </dl>
      <h3>Uses <span>${uses.length}</span></h3>
      <ul class="links">${uses.map((u) => `<li>${this.link(u)}</li>`).join('') || '<li class="none">nothing</li>'}</ul>
      <h3>Used by <span>${usedBy.length}</span></h3>
      <ul class="links">${usedBy.map((u) => `<li>${this.link(u)}</li>`).join('') || '<li class="none">nothing</li>'}</ul>
      <h3>Levels of detail</h3>
      <table id="lod-table"></table>`;
    $('info').querySelectorAll<HTMLAnchorElement>('a[data-goto]').forEach((a) => (a.onclick = (ev) => { ev.preventDefault(); if (this.catalogue.has(a.dataset.goto!)) { this.select(a.dataset.goto!); this.renderTree(); } }));
  }

  renderLodStats(): void {
    const table = document.getElementById('lod-table');
    if (!table) return;
    const rows: string[] = ['<tr><th>LOD</th><th>Triangles</th><th>Meshes</th><th>Materials</th></tr>'];
    try {
      for (const lod of LODS) {
        const b = this.builder.build(this.selected, { seed: this.seed, lod });
        const s = measure(b.object);
        rows.push(`<tr class="${lod === this.lod ? 'on' : ''}"><td>${lod}</td><td>${s.triangles.toLocaleString()}</td><td>${s.meshes}</td><td>${s.materials}</td></tr>`);
        b.dispose?.();
        disposeGeometries(b.object);
      }
    } catch {
      rows.push('<tr><td colspan="4">—</td></tr>');
    }
    table.innerHTML = rows.join('');
  }

  renderStats(): void {
    const info = this.stage.renderer.info;
    $('stats').textContent = `${this.stage.fps.toFixed(0)} fps · ${info.render.calls} draw calls · ${info.render.triangles.toLocaleString()} triangles · ${info.memory.geometries} geometries · ${info.memory.textures} textures`;
  }

  // ————— YAML editor —————

  renderEditor(): void {
    const path = this.catalogue.files.get(this.selected) ?? '';
    $('file').textContent = `catalogue/${path}`;
    $<HTMLTextAreaElement>('yaml').value = this.files[path] ?? '';
    const resolved = { ...this.catalogue.get(this.selected) };
    $('resolved').textContent = stringify(resolved);
    $('edit-msg').textContent = '';
  }

  applyEdit(): void {
    const path = this.catalogue.files.get(this.selected)!;
    const files = { ...this.files, [path]: $<HTMLTextAreaElement>('yaml').value };
    const next = loadCatalogue(files);
    const problems = next.errors.filter((e) => e.startsWith(path));
    if (problems.length) {
      $('edit-msg').textContent = problems.join('\n');
      return;
    }
    this.files = files;
    this.catalogue = next;
    this.rebuildKit();
    this.renderInspector();
    $('resolved').textContent = stringify(this.catalogue.get(this.selected));
    this.rebuild();
    this.renderIssues();
    $('edit-msg').textContent = 'Applied (not saved).';
  }

  async saveEdit(): Promise<void> {
    this.applyEdit();
    const path = this.catalogue.files.get(this.selected)!;
    const res = await fetch('/__osw/save', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path, text: this.files[path] }) }).catch(() => null);
    $('edit-msg').textContent = res?.ok ? `Saved to catalogue/${path}.` : 'Saving needs the dev server (npm run dev). Use Download instead.';
  }

  downloadEdit(): void {
    const path = this.catalogue.files.get(this.selected)!;
    const a = document.createElement('a');
    a.download = path.split('/').pop()!;
    a.href = URL.createObjectURL(new Blob([$<HTMLTextAreaElement>('yaml').value], { type: 'text/yaml' }));
    a.click();
  }

  // ————— Rules —————

  renderRules(): void {
    const sel = $<HTMLSelectElement>('rule-table');
    sel.innerHTML = this.rules.map((t, i) => `<option value="${i}">${esc(t.file ?? t.domain)}</option>`).join('');
    const input = $<HTMLTextAreaElement>('rule-input');
    const show = () => {
      const t = this.rules[Number(sel.value)];
      if (!t) {
        $('rule-fields').innerHTML = '<p class="none">No rules yet.</p>';
        return;
      }
      $('rule-fields').innerHTML = `<dl>${Object.entries(t.input ?? {}).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(String(v))}</dd>`).join('')}</dl><p>${t.rules.length} rules</p>`;
    };
    const run = () => {
      const t = this.rules[Number(sel.value)];
      if (!t) return;
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(input.value || '{}');
      } catch (e) {
        $('rule-result').textContent = `Input is not JSON: ${(e as Error).message}`;
        return;
      }
      const hit = decide(t, data);
      if (!hit) {
        $('rule-result').textContent = 'No rule matched (the table has no default).';
        return;
      }
      const targets = typeof hit.rule.then === 'string' ? { then: hit.rule.then } : hit.rule.then;
      $('rule-result').innerHTML = `Rule ${hit.index + 1}${hit.rule.note ? ` — ${esc(hit.rule.note)}` : ''}<ul class="links">${Object.entries(targets).map(([k, v]) => `<li>${k}: ${this.link(v)}</li>`).join('')}</ul>`;
      $('rule-result').querySelectorAll<HTMLAnchorElement>('a[data-goto]').forEach((a) => (a.onclick = (ev) => { ev.preventDefault(); if (this.catalogue.has(a.dataset.goto!)) { this.select(a.dataset.goto!); this.renderTree(); } }));
    };
    sel.onchange = () => { show(); run(); };
    $('rule-run').onclick = run;
    input.value = '{\n  "region": "engadin",\n  "use": "house",\n  "year": 1820,\n  "floors": 3\n}';
    show();
  }

  // ————— Issues —————

  renderIssues(): void {
    const issues = [...this.catalogue.errors];
    for (const [id, missing] of danglingReferences(this.catalogue)) issues.push(`${id}: refers to unknown ${missing}`);
    for (const e of this.catalogue.list()) if (!this.registry.for(e.kind)) issues.push(`${e.id}: no generator for kind "${e.kind}"`);
    for (const k of this.registry.conflicts) issues.push(`kind "${k}" has more than one generator`);
    $('issue-count').textContent = String(issues.length);
    $('issue-count').classList.toggle('bad', issues.length > 0);
    $('issues').innerHTML = issues.length ? `<ul>${issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '<p class="none">No issues.</p>';
  }
}

new App().start().catch((e) => {
  console.error(e);
  $('loading').textContent = `Failed to start: ${(e as Error).message}`;
});
