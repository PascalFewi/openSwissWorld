/**
 * Pages build (scripts/pages.ts, docs/PUBLISHING.md): only the files the Explorer loads are
 * published; the measured building meshes and features.json never are, and an area without
 * attribution is refused.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { NEVER_PUBLISHED, publishable } from '../scripts/pages.ts';

const manifest = () => ({
  id: 'bergun',
  terrain: { file: 'terrain.bin' },
  ortho: { file: 'ortho.jpg' },
  landcover: { file: 'landcover.png' },
  placements: 'placements.json',
  features: 'features.json',
  meshes: { file: 'meshes.bin' },
  attribution: ['© swisstopo', '© OpenStreetMap contributors, ODbL'],
});

test('pages: an area publishes its terrain, photo, land cover and placements only', () => {
  const { manifest: m, files } = publishable(manifest());
  assert.deepEqual(files, ['terrain.bin', 'ortho.jpg', 'landcover.png', 'placements.json']);
  assert.ok(!('meshes' in m) && !('features' in m));
  assert.deepEqual(m.attribution, manifest().attribution);
  for (const f of ['meshes.bin', 'meshes.json', 'ground.bin', 'links.json', 'features.json']) assert.ok(NEVER_PUBLISHED.includes(f));
});

test('pages: never-published or outside files and missing attribution are refused', () => {
  assert.throws(() => publishable({ ...manifest(), placements: 'meshes.json' }));
  assert.throws(() => publishable({ ...manifest(), ortho: { file: '../secret.jpg' } }));
  assert.throws(() => publishable({ ...manifest(), attribution: [] }));
});

test('pages: the workflow runs by hand only and deploys the assembled build', () => {
  const wf = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
  const on = wf.slice(wf.indexOf('\non:'), wf.indexOf('\npermissions:'));
  assert.match(on, /workflow_dispatch/);
  assert.doesNotMatch(on, /\b(push|pull_request|schedule|release)\b/);
  assert.match(wf, /node scripts\/pages\.ts/);
});
