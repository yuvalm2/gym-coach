// One-time data seeds, applied per gym record (marked on the record itself so they sync and never repeat).
(function (root) {
  const SEEDS = [{
    id: 'space-v1',
    match: (g) => /^space\s+yigal\s+alon$/i.test(String(g.name || '').trim()),
    add: ['hack-squat', 'sled-leg-press', 'preacher-curl', 'incline-bench-press'],
    // station numbers read from the gym's own labels (photos, Jun–Jul 2026)
    numbers: { 'ab-crunch-machine': '28', 'seated-leg-curl': '47', 'leg-press': '97', 'preacher-curl': '53', 'lat-pulldown': '66' }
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
        g.seeds = done.concat(s.id);
        changed.push(g);
      });
    });
    return changed;
  }
  const api = { applySeeds, _SEEDS: SEEDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Seeds = api;
})(typeof self !== 'undefined' ? self : this);
