// Unit tests for the pure merge helpers in sync.js (the Firebase runtime isn't loaded here).
// Run: node --test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decide, planReconcile, toRemote, fromRemote, mergeProfile } = require('../sync.js')._test;

test('decide: newer side wins, ties and absences are handled', () => {
  assert.equal(decide(null, null), 'same');
  assert.equal(decide({ id: 'a', updatedAt: 1 }, null), 'push');
  assert.equal(decide(null, { id: 'a', updatedAt: 1 }), 'pull');
  assert.equal(decide({ updatedAt: 5 }, { updatedAt: 3 }), 'push');
  assert.equal(decide({ updatedAt: 3 }, { updatedAt: 5 }), 'pull');
  assert.equal(decide({ updatedAt: 4 }, { updatedAt: 4 }), 'same');
  // legacy records written before sync existed have no stamp: any stamped copy wins
  assert.equal(decide({ id: 'a' }, { id: 'a', updatedAt: 1 }), 'pull');
});

test('planReconcile: union by id, each record goes the right way', () => {
  const local = [{ id: 'onlyLocal', updatedAt: 1 }, { id: 'localNewer', updatedAt: 9 }, { id: 'remoteNewer', updatedAt: 1 }, { id: 'equal', updatedAt: 5 }];
  const remote = [{ id: 'onlyRemote', updatedAt: 1 }, { id: 'localNewer', updatedAt: 2 }, { id: 'remoteNewer', updatedAt: 8 }, { id: 'equal', updatedAt: 5 }];
  const { push, pull } = planReconcile(local, remote);
  assert.deepEqual(push.sort(), ['localNewer', 'onlyLocal']);
  assert.deepEqual(pull.sort(), ['onlyRemote', 'remoteNewer']);
});

test('planReconcile: a newer remote tombstone deletes; a newer local edit resurrects', () => {
  const r1 = planReconcile([{ id: 'g1', name: 'Home', updatedAt: 1 }], [{ id: 'g1', _deleted: true, updatedAt: 2 }]);
  assert.deepEqual(r1, { push: [], pull: ['g1'] });
  const r2 = planReconcile([{ id: 'g1', name: 'Home', updatedAt: 3 }], [{ id: 'g1', _deleted: true, updatedAt: 2 }]);
  assert.deepEqual(r2, { push: ['g1'], pull: [] });
});

test('toRemote strips device-only and non-storable fields', () => {
  const photo = new Blob(['x']);
  const out = toRemote({ id: 'ex1', name: 'Row', photo, other: undefined, fn() {}, nested: { a: 1 }, list: [1, 2] });
  assert.deepEqual(out, { id: 'ex1', name: 'Row', nested: { a: 1 }, list: [1, 2] });
});

test('fromRemote keeps the local photo, but not on a tombstone', () => {
  const photo = new Blob(['x']);
  assert.equal(fromRemote({ id: 'ex1', name: 'New', updatedAt: 2 }, { id: 'ex1', photo, updatedAt: 1 }).photo, photo);
  assert.equal(fromRemote({ id: 'ex1', _deleted: true, updatedAt: 2 }, { id: 'ex1', photo }).photo, undefined);
});

test('mergeProfile: last write wins, rotation counter never goes backwards', () => {
  assert.equal(mergeProfile({ goal: 'a', updatedAt: 2 }, { goal: 'b', updatedAt: 1 }).action, 'push');
  assert.equal(mergeProfile(null, { goal: 'b', updatedAt: 1 }).action, 'pull');
  assert.equal(mergeProfile({ goal: 'a', updatedAt: 1 }, null).action, 'push');
  // remote newer settings, but local finished more workouts offline
  const m = mergeProfile({ goal: 'a', cycleIndex: 7, updatedAt: 1 }, { goal: 'b', cycleIndex: 5, updatedAt: 2 });
  assert.equal(m.action, 'rewrite');
  assert.equal(m.value.goal, 'b');
  assert.equal(m.value.cycleIndex, 7);
});
