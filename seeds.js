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
  }, {
    id: 'space-routine-v2',
    match: (g) => /^space\s+yigal\s+alon$/i.test(String(g.name || '').trim()),
    add: ['seated-leg-curl', 'seated-row'],
    numbers: {},
    routineInsert: [
      { after: 'leg-press', item: { exerciseId: 'seated-leg-curl', sets: 3, reps: 12, weight: null, note: 'start light — find a weight where the last 2 reps are hard' } },
      { after: 'lat-pulldown', item: { exerciseId: 'seated-row', sets: 3, reps: 12, weight: null, note: 'start light — balances the bench and lat pulldown' } }
    ],
    notes: [
      'Trainer notes',
      '• Progression: when you finish every rep of all 3 sets with good form, add the smallest step next time (~2.5 kg on leg press / lat pulldown, a 1 kg plate per side on the bench). If you miss reps, keep the weight.',
      '• Effort: pick a weight where the last 2 reps of each set are hard but your form stays clean.',
      '• Bench press: training alone — set the safety pins just above chest height (or ask for a spot). If unsure, use the machine chest press instead.',
      '• Lat pulldown: two towers (66 and 63) — note which one you use so the weight is comparable.',
      '• Order: leg press → leg curl → bench → lat pulldown → row → Arnold press → abs. Rest 60–90 s between sets.',
      '• Finish with 10–15 min incline walking or the bike if conditioning is a goal.',
      '• Ab crunch weight and the bench bar weight (assumed 20 kg) are still to confirm.'
    ].join('\n')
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
        if (s.routineInsert && g.routine) {
          s.routineInsert.forEach((ins) => {
            if (g.routine.some((r) => r.exerciseId === ins.item.exerciseId)) return;
            const at = g.routine.findIndex((r) => r.exerciseId === ins.after);
            g.routine.splice(at < 0 ? g.routine.length : at + 1, 0, Object.assign({}, ins.item));
          });
        }
        if (s.notes) g.notes = g.notes ? g.notes + '\n\n' + s.notes : s.notes;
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
