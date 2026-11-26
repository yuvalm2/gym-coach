// One-time data seeds, applied per gym record (marked on the record itself so they sync and never repeat).
(function (root) {
  const SEEDS = [{
    id: 'space-v1',
    match: (g) => /^space\s+yigal\s+alon$/i.test(String(g.name || '').trim()),
    add: ['hack-squat', 'sled-leg-press', 'preacher-curl', 'incline-bench-press'],
    // station numbers read from the gym's own labels (photos, Jun–Jul 2026)
    numbers: { 'ab-crunch-machine': '28', 'seated-leg-curl': '47', 'leg-press': '97', 'preacher-curl': '53', 'lat-pulldown': '66' }
  }, {
    id: 'space-routine-v1',
    match: (g) => /^space\s+yigal\s+alon$/i.test(String(g.name || '').trim()),
    add: [],
    numbers: {},
    // two lat pulldown towers (66 and 63) — the user wasn't sure which one they use
    fixNumbers: { 'lat-pulldown': ['66', '66 / 63'] },
    routine: [
      { exerciseId: 'leg-press', sets: 3, reps: 10, weight: 80 },
      { exerciseId: 'bench-press', sets: 3, reps: 10, weight: 45, note: 'bar + 12.5 kg each side (assuming a 20 kg bar)' },
      { exerciseId: 'lat-pulldown', sets: 3, reps: 12, weight: 45 },
      { exerciseId: 'arnold-press', sets: 3, reps: 10, weight: 8, note: 'per hand' },
      { exerciseId: 'ab-crunch-machine', sets: 3, reps: 12, weight: null, note: 'weight not set yet' }
    ]
  }];

  // Returns the gyms that changed (caller saves them).
  function applySeeds(gyms) {
    const changed = [];
    (gyms || []).forEach((g) => {
      SEEDS.forEach((s) => {
        const done = g.seeds || [];
        if (done.includes(s.id) || !s.match(g)) return;
        const ids = new Set(g.machineIds || []);
        s.add.forEach((id) => ids.add(id));
        g.machineIds = Array.from(ids);
        g.machineNumbers = Object.assign({}, s.numbers, g.machineNumbers || {});
        Object.keys(s.fixNumbers || {}).forEach((id) => { if (g.machineNumbers[id] === s.fixNumbers[id][0]) g.machineNumbers[id] = s.fixNumbers[id][1]; });
        if (s.routine && !(g.routine && g.routine.length)) g.routine = s.routine.map((r) => Object.assign({}, r));
        g.seeds = done.concat(s.id);
        if (!changed.includes(g)) changed.push(g);
      });
    });
    return changed;
  }
  const api = { applySeeds, _SEEDS: SEEDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Seeds = api;
})(typeof self !== 'undefined' ? self : this);
