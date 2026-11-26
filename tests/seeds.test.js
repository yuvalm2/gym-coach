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
  assert.strictEqual(space.machineNumbers['lat-pulldown'], '66');
  assert.ok(space.machineIds.includes('hack-squat'));
  assert.deepStrictEqual(other, { id: 'b', name: 'Other gym', machineIds: ['leg-press'] });
  assert.strictEqual(Seeds.applySeeds([space]).length, 0);
});

test('every seeded machine id exists in the library', () => {
  const ids = new Set(LIBRARY.map((e) => e.id));
  Seeds._SEEDS.forEach((s) => s.add.concat(Object.keys(s.numbers)).forEach((id) => assert.ok(ids.has(id), id)));
});
