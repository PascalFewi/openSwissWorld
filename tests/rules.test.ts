import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkTable, decide, type RuleTable } from '../core/rules.ts';
import { idFromPath, isId } from '../core/ids.ts';
import { loadCatalogue } from '../core/catalogue.ts';

const table: RuleTable = {
  domain: 'test',
  file: 'test.yaml',
  rules: [
    { when: { region: ['engadin'], year: { max: 1918 } }, then: 'assets/buildings/engadin/engadin-house' },
    { when: { 'osm.natural': 'water', area: { min: 500 } }, then: 'surfaces/water/lake' },
    { when: { roof: { not: ['flat'] }, floors: { exists: true } }, then: 'assets/buildings/generic/pitched' },
    { then: 'assets/buildings/generic/fallback' },
  ],
};

test('first matching rule wins, missing inputs never match', () => {
  assert.equal(decide(table, { region: 'engadin', year: 1850 })!.rule.then, 'assets/buildings/engadin/engadin-house');
  assert.equal(decide(table, { region: 'engadin' })!.rule.then, 'assets/buildings/generic/fallback');
  assert.equal(decide(table, { osm: { natural: 'water' }, area: 800 })!.rule.then, 'surfaces/water/lake');
  assert.equal(decide(table, { roof: 'gable', floors: 2 })!.rule.then, 'assets/buildings/generic/pitched');
  assert.equal(decide(table, { roof: 'flat', floors: 2 })!.rule.then, 'assets/buildings/generic/fallback');
  assert.deepEqual(checkTable(table), []);
});

test('a table needs a default at the end', () => {
  assert.equal(checkTable({ domain: 'x', file: 'x', rules: [{ when: { a: 1 }, then: 'assets/x/y' }] }).length, 1);
  assert.equal(checkTable({ domain: 'x', file: 'x', rules: [{ then: 'assets/x/y', off: true }] }).length, 1, 'the default cannot be switched off');
});

test('a rule switched off never matches: the rules after it decide', () => {
  const t: RuleTable = { domain: 'x', file: 'x', rules: [{ when: { a: 1 }, then: 'none', off: true }, { when: { a: 1 }, then: 'assets/x/a' }, { then: 'assets/x/y' }] };
  assert.equal(decide(t, { a: 1 })!.rule.then, 'assets/x/a');
  t.rules[0]!.off = false;
  assert.equal(decide(t, { a: 1 })!.rule.then, 'none');
});

test('IDs come from paths', () => {
  assert.equal(idFromPath('assets/vegetation/tree/norway-spruce.yaml'), 'assets/vegetation/tree/norway-spruce');
  assert.equal(idFromPath('materials/wall/plaster-lime/material.yaml'), 'materials/wall/plaster-lime');
  assert.equal(idFromPath('assets/Bad Name.yaml'), null);
  assert.ok(isId('ensembles/water/lake-shore-gravel'));
  assert.ok(!isId('#ffffff'));
});

test('extends merges objects and replaces lists', () => {
  const c = loadCatalogue({
    'assets/x/base.yaml': 'kind: thing\nname: Base\nabstract: true\nroof: { overhangM: 0.5, cover: a }\ncolours: [a, b]',
    'assets/x/child.yaml': 'extends: assets/x/base\nname: Child\nroof: { cover: b }\ncolours: [c]',
  });
  const e = c.get('assets/x/child');
  assert.deepEqual(e.roof, { overhangM: 0.5, cover: 'b' });
  assert.deepEqual(e.colours, ['c']);
  assert.equal(e.abstract, undefined);
  assert.deepEqual([...c.usedBy.get('assets/x/base')!], ['assets/x/child']);
});
