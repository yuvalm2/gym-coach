// setlog.js — pure helpers for the tick-a-set workout log (unit-tested under Node).
(function (root) {
  // Most recent logged performance of an exercise at a gym: heaviest set of the latest session containing it.
  function lastEntry(sessions, gymId, exId) {
    const list = (sessions || []).filter((s) => s.gymId === gymId).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    for (const s of list) {
      const e = (s.entries || []).find((x) => x.exerciseId === exId);
      if (!e) continue;
      let best = null;
      (e.sets || []).forEach((st) => { if (st && st.weight != null && (!best || st.weight > best.weight)) best = { weight: st.weight, reps: st.reps }; });
      if (best) return best;
    }
    return null;
  }

  // What a ✓ logs by default: last logged weight, else the routine target; reps from the target/range.
  function setTarget(item, last) {
    const t = item.target || {};
    const weight = last && last.weight != null ? last.weight : (t.weight != null ? t.weight : null);
    const reps = t.reps != null ? t.reps : (item.repLow != null ? item.repLow : null);
    return { weight, reps };
  }

  // Tap ✓: returns the logged set (typed values win, then the target), or null if a weight is still needed.
  function commitSet(current, target, weightOptional) {
    const c = current || {};
    const weight = c.weight != null ? c.weight : target.weight;
    const reps = c.reps != null ? c.reps : target.reps;
    if (weight == null && !weightOptional) return null;
    return { weight: weight == null ? null : weight, reps, done: true };
  }

  // Sets saved at Finish: only ticked sets when any are ticked; otherwise whatever was typed (older behaviour).
  function sessionSets(logged, n) {
    const arr = logged || [];
    const anyDone = arr.some((s) => s && s.done);
    const out = [];
    for (let i = 0; i < n; i++) {
      const l = arr[i] || {};
      const keep = anyDone ? !!l.done : true;
      out.push(keep ? { weight: l.weight != null ? l.weight : null, reps: l.reps != null ? l.reps : null } : { weight: null, reps: null });
    }
    return out;
  }

  const api = { lastEntry, setTarget, commitSet, sessionSets };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SetLog = api;
})(typeof self !== 'undefined' ? self : this);
