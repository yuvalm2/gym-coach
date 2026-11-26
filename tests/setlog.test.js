const test = require('node:test');
const assert = require('node:assert');
const S = require('../setlog.js');

test('lastEntry picks the heaviest set of the latest session at that gym', () => {
  const sessions = [
    { gymId: 'g', date: '2026-11-01', entries: [{ exerciseId: 'x', sets: [{ weight: 70, reps: 10 }] }] },
    { gymId: 'g', date: '2026-11-20', entries: [{ exerciseId: 'x', sets: [{ weight: 80, reps: 10 }, { weight: 85, reps: 8 }, { weight: null, reps: null }] }] },
    { gymId: 'other', date: '2026-11-25', entries: [{ exerciseId: 'x', sets: [{ weight: 999, reps: 1 }] }] }
  ];
  assert.deepStrictEqual(S.lastEntry(sessions, 'g', 'x'), { weight: 85, reps: 8 });
  assert.strictEqual(S.lastEntry(sessions, 'g', 'nope'), null);
});

test('setTarget prefers last weight, then routine target', () => {
  const it = { target: { weight: 80, reps: 10 }, repLow: 10 };
  assert.deepStrictEqual(S.setTarget(it, { weight: 82.5 }), { weight: 82.5, reps: 10 });
  assert.deepStrictEqual(S.setTarget(it, null), { weight: 80, reps: 10 });
  assert.deepStrictEqual(S.setTarget({ repLow: 12, repHigh: 15 }, null), { weight: null, reps: 12 });
});

test('commitSet: typed values win, missing weight blocks unless optional', () => {
  assert.deepStrictEqual(S.commitSet({}, { weight: 80, reps: 10 }), { weight: 80, reps: 10, done: true });
  assert.deepStrictEqual(S.commitSet({ weight: 75, reps: 9 }, { weight: 80, reps: 10 }), { weight: 75, reps: 9, done: true });
  assert.strictEqual(S.commitSet({}, { weight: null, reps: 12 }), null);
  assert.deepStrictEqual(S.commitSet({}, { weight: null, reps: 12 }, true), { weight: null, reps: 12, done: true });
});

test('sessionSets saves only ticked sets when any are ticked', () => {
  const logged = [{ weight: 80, reps: 10, done: true }, { weight: 80, reps: 10 }, { weight: 80, reps: 10, done: true }];
  assert.deepStrictEqual(S.sessionSets(logged, 3), [{ weight: 80, reps: 10 }, { weight: null, reps: null }, { weight: 80, reps: 10 }]);
  assert.deepStrictEqual(S.sessionSets([{ weight: 50, reps: 12 }], 2), [{ weight: 50, reps: 12 }, { weight: null, reps: null }]);
});
