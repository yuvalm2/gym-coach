const test = require('node:test');
const assert = require('node:assert');
const Seeds = require('../seeds.js');
const { LIBRARY } = require('../library.js');

test('space seed applies once, only to that gym, and keeps existing data', () => {
  const space = { id: 'a', name: 'Space yigal alon', machineIds: ['leg-press'], machineNumbers: { 'leg-press': '5' } };
  const other = { id: 'b', name: 'Other gym', machineIds: ['leg-press'] };
  const changed = Seeds.applySeeds([space, other]);
  assert.deepStrictEqual(changed, [space]);
  assert.strictEqual(space.machineNumbers['leg-press'], '5');
  assert.strictEqual(space.machineNumbers['lat-pulldown'], '66 / 63');
  assert.ok(space.machineIds.includes('hack-squat'));
  assert.deepStrictEqual(other, { id: 'b', name: 'Other gym', machineIds: ['leg-press'] });
  assert.strictEqual(Seeds.applySeeds([space]).length, 0);
});

test('every seeded machine id exists in the library', () => {
  const ids = new Set(LIBRARY.map((e) => e.id));
  Seeds._SEEDS.forEach((s) => s.add.concat(Object.keys(s.numbers)).forEach((id) => assert.ok(ids.has(id), id)));
});

test('routine seed gives the Space gym its saved routine and widens the lat number', () => {
  const g = { id: 'a', name: 'Space yigal alon', machineIds: [], machineNumbers: { 'lat-pulldown': '66' }, seeds: ['space-v1'] };
  Seeds.applySeeds([g]);
  assert.strictEqual(g.routine.length, 7);
  assert.strictEqual(g.machineNumbers['lat-pulldown'], '66 / 63');
  const ids = new Set(LIBRARY.map((e) => e.id));
  g.routine.forEach((r) => assert.ok(ids.has(r.exerciseId), r.exerciseId));
});

test('v2 seed inserts leg curl and row into the routine and adds notes once', () => {
  const g = { id: 'a', name: 'Space yigal alon', machineIds: [] };
  Seeds.applySeeds([g]);
  const order = g.routine.map((r) => r.exerciseId);
  assert.deepStrictEqual(order, ['leg-press', 'seated-leg-curl', 'bench-press', 'lat-pulldown', 'seated-row', 'arnold-press', 'ab-crunch-machine']);
  assert.ok(g.notes.includes('Bench press'));
  const n = g.notes; Seeds.applySeeds([g]); assert.strictEqual(g.notes, n);
});
