/**
 * Environment domain checks: sky light, ground rules, ported GPT entries, shared IDs.
 * Test names start with "sky", "surfaces/ground", "biomes" or "ensembles/…" so the domain's
 * name pattern picks them up.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { decide } from '../core/rules.ts';
import { lightFor, resolveSky, responseFor, roadSnow } from '../generators/environment/sky-model.ts';
import { readCatalogue, readRules, ROOT } from '../scripts/node-catalogue.ts';

const catalogue = readCatalogue();
const ground = readRules().find((t) => t.domain === 'ground')!;
const pick = (input: Record<string, unknown>) => decide(ground, input)?.rule.then;

test('sky: summer afternoon is the Bergün reference light', () => {
  const state = resolveSky(catalogue.get('sky/presets/summer-afternoon'), catalogue);
  const light = lightFor(state);
  assert.deepEqual(light.sun, { elevationDeg: 47, azimuthDeg: 232, color: '#fff1d9', intensity: 2.32 });
  assert.deepEqual(light.ambient, { sky: '#e4efff', ground: '#dac6aa', intensity: 1.71 });
  assert.deepEqual(light.fog, { color: '#d8e6f0', near: 35, far: 4200 });
  assert.equal(state.cloud, 32);
  assert.equal(responseFor(state).snowCover, 0);
});

test('sky: derived light follows the clock and the weather', () => {
  const noon = lightFor(resolveSky(catalogue.get('sky/presets/light/high-sun'), catalogue));
  const evening = lightFor(resolveSky(catalogue.get('sky/presets/light/evening-glow'), catalogue));
  const night = lightFor(resolveSky(catalogue.get('sky/presets/light/village-night'), catalogue));
  const fog = lightFor(resolveSky(catalogue.get('sky/presets/weather/valley-mist'), catalogue));
  assert.ok(noon.sun.elevationDeg > evening.sun.elevationDeg);
  assert.ok(noon.sun.intensity > evening.sun.intensity);
  assert.equal(noon.sun.azimuthDeg, 180);
  assert.ok(night.sun.intensity < 0.2 && night.day === 0);
  assert.ok(fog.fog.far < noon.fog.far / 2, 'valley fog shortens the view');
});

test('sky: snow cover and road clearance (chapter 10)', () => {
  const winter = resolveSky(catalogue.get('sky/presets/snow/partial-clearance'), catalogue);
  assert.equal(responseFor(winter).snowCover, 1);
  assert.equal(winter.clearance, 'partial');
  assert.equal(responseFor(resolveSky(catalogue.get('sky/presets/seasons/summer-pasture'), catalogue)).snowCover, 0);
  // Wheel tracks are bare, the space between keeps 39 % (partial) or more (tracks).
  assert.ok(roadSnow(0.79, 'partial') < 0.01);
  assert.ok(Math.abs(roadSnow(1.55, 'partial') - 0.39) < 0.01);
  assert.ok(roadSnow(0.79, 'tracks') >= 0.28);
  assert.equal(roadSnow(0, 'cleared'), 0);
  assert.equal(roadSnow(3.25, 'cleared'), 1);
});

test('sky: every GPT chapter 10 study and sky preset is ported', () => {
  const gpt10 = [...catalogue.entries.values()].filter((e) => e.origin?.source === 'gpt-chapter-10' && e.kind === 'sky-preset');
  assert.equal(gpt10.length, 23);
  for (const id of ['clear', 'cirrus', 'cumulus', 'overcast', 'valley-fog', 'alpenglow', 'night', 'rain', 'snowfall', 'summer-sun', 'heavy-rain', 'heavy-snow']) assert.ok(catalogue.has(`sky/weather/${id}`), id);
  for (const id of ['summer', 'autumn', 'winter', 'spring', 'late-autumn']) assert.ok(catalogue.has(`sky/seasons/${id}`), id);
});

test('surfaces/ground: all 53 GPT chapter 01 studies are ported', () => {
  const gpt = JSON.parse(readFileSync(join(ROOT, 'docs/gpt-material-layers.json'), 'utf8')) as Record<string, string>;
  const ported = [...catalogue.entries.values()].filter((e) => e.origin?.source === 'gpt-chapter-01' && e.id.startsWith('surfaces/ground/'));
  assert.equal(ported.length, 53);
  // GPT's library layers, or the scanned CC0 materials that replace some of them.
  const cc0 = (JSON.parse(readFileSync(join(ROOT, 'tools/materials/cc0.json'), 'utf8')) as { materials: Array<{ id: string }> }).materials.map((m) => m.id);
  for (const e of ported) {
    assert.ok(Object.values(gpt).includes(e.material as string) || cc0.includes(e.material as string), `${e.id} uses a library material`);
    assert.ok(catalogue.has(e.material as string), `${e.id}: ${e.material} exists`);
  }
});

test('surfaces/ground: shared environment IDs exist', () => {
  const shared = ['sky/presets/summer-afternoon', ...['meadow', 'pasture', 'alpine-meadow', 'forest-floor-conifer', 'forest-floor-broadleaf', 'rock', 'scree', 'gravel', 'sand', 'garden', 'urban-square', 'courtyard', 'parking', 'wetland'].map((n) => `surfaces/ground/${n}`)];
  for (const id of shared) assert.ok(catalogue.has(id), id);
});

test('surfaces/ground: rules follow GPT assign.mjs', () => {
  assert.equal(pick({}), 'surfaces/ground/meadow');
  assert.equal(pick({ elevationM: 2000 }), 'surfaces/ground/alpine-meadow');
  assert.equal(pick({ landcover: 'meadow', elevationM: 900 }), 'surfaces/ground/meadow');
  assert.equal(pick({ landcover: 'meadow', elevationM: 1900 }), 'surfaces/ground/alpine-meadow');
  assert.equal(pick({ landcover: 'pasture', elevationM: 1900 }), 'surfaces/ground/alpine-pasture');
  assert.equal(pick({ landcover: 'field', osm: { crop: 'maize' } }), 'surfaces/ground/field-maize');
  assert.equal(pick({ landcover: 'field', osm: { landuse: 'farmland' } }), 'surfaces/ground/field-fallow');
  assert.equal(pick({ landcover: 'forest', osm: { leaf_type: 'needleleaved' }, elevationM: 600 }), 'surfaces/ground/forest-floor-conifer');
  assert.equal(pick({ landcover: 'forest', elevationM: 600 }), 'surfaces/ground/forest-floor-broadleaf');
  assert.equal(pick({ landcover: 'meadow', slopeDeg: 60 }), 'surfaces/ground/rock');
  assert.equal(pick({ landcover: 'meadow', slopeDeg: 30, aspectDeg: 200, elevationM: 900 }), 'surfaces/ground/slope-sunny');
  assert.equal(pick({ landcover: 'meadow', slopeDeg: 30, aspectDeg: 10, elevationM: 900 }), 'surfaces/ground/slope-shady');
  assert.equal(pick({ landcover: 'sports', osm: { sport: 'tennis' } }), 'surfaces/ground/sports-tennis');
  assert.equal(pick({ landcover: 'urban', urban: 'town-centre' }), 'surfaces/ground/settlement');
  assert.equal(pick({ landcover: 'urban', urban: 'village' }), 'surfaces/ground/settlement');
  assert.equal(pick({ landcover: 'urban', osm: { place: 'square' } }), 'surfaces/ground/urban-square');
  assert.equal(pick({ landcover: 'glacier', elevationM: 3000 }), 'surfaces/ground/glacier');
  for (const r of ground.rules) {
    const targets = typeof r.then === 'string' ? [r.then] : Object.values(r.then);
    for (const t of targets) assert.ok(catalogue.has(t), `rule target ${t} exists`);
  }
});

test('biomes: zones refer to ground classes and sky presets of this domain', () => {
  const biomes = catalogue.list('biomes');
  assert.ok(biomes.length >= 9);
  for (const b of biomes) {
    assert.ok(catalogue.has(b.sky as string), `${b.id} sky`);
    for (const z of b.zones as Array<{ cover: Array<{ surface: string }> }>) for (const c of z.cover) assert.ok(catalogue.has(c.surface), `${b.id}: ${c.surface}`);
  }
});
