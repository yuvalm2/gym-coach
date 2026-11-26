// sync.js — optional cloud sync: Google sign-in (Firebase Auth) + Firestore mirror.
//
// Design
//   * IndexedDB (db.js) stays the primary store, so the app works fully offline and never
//     depends on this file. Firestore is a per-user mirror at users/{uid}/{gyms|sessions|exercises}/{id}
//     plus users/{uid}/meta/profile.
//   * Every synced record carries `updatedAt` (ms). Merging is last-write-wins per record;
//     deletes are tombstones ({ _deleted: true }) so they propagate.
//   * On sign-in / every app start: one full two-way reconcile per collection against the
//     server snapshot (cache snapshots are ignored, so an offline start never overwrites newer
//     cloud data). After that, local writes are pushed live and remote changes pulled live.
//   * Device-only data never leaves the device: exercise photos, the Anthropic API key,
//     the current gym, unsaved in-progress sets.
//   * Inert unless firebase-config.js sets window.FIREBASE_CONFIG. Any failure here leaves
//     the app in local-only mode.
const Sync = (() => {
  const SDK_VERSION = '13.4.0';
  const SDK = 'https://www.gstatic.com/firebasejs/' + SDK_VERSION + '/';
  const STORES = ['gyms', 'sessions', 'exercises'];
  const CHANNELS = STORES.concat('meta');          // 'meta' = the profile document
  const LOCAL_ONLY_FIELDS = ['photo'];              // custom-exercise photo blobs stay on device

  // ---------- pure helpers (unit-tested in tests/sync.test.js) ----------
  const ts = (r) => (r && typeof r.updatedAt === 'number' ? r.updatedAt : 0);

  // Which side should win for one record? 'push' = local is newer, 'pull' = remote is newer.
  function decide(local, remote) {
    if (!local && !remote) return 'same';
    if (!remote) return 'push';
    if (!local) return 'pull';
    const l = ts(local), r = ts(remote);
    return l > r ? 'push' : r > l ? 'pull' : 'same';
  }

  function planReconcile(localList, remoteList) {
    const L = new Map((localList || []).map((r) => [r.id, r]));
    const R = new Map((remoteList || []).map((r) => [r.id, r]));
    const push = [], pull = [];
    new Set([...L.keys(), ...R.keys()]).forEach((id) => {
      const d = decide(L.get(id), R.get(id));
      if (d === 'push') push.push(id); else if (d === 'pull') pull.push(id);
    });
    return { push, pull };
  }

  // Firestore can't hold Blobs/undefined; photos are device-only anyway.
  function toRemote(rec) {
    const out = {};
    Object.keys(rec || {}).forEach((k) => {
      const v = rec[k];
      if (LOCAL_ONLY_FIELDS.includes(k) || v === undefined || typeof v === 'function') return;
      if (typeof Blob !== 'undefined' && v instanceof Blob) return;
      out[k] = v;
    });
    return out;
  }

  // Remote copy + any device-only fields we already hold locally.
  function fromRemote(remote, local) {
    const out = Object.assign({}, remote);
    if (local && !remote._deleted) LOCAL_ONLY_FIELDS.forEach((k) => { if (local[k] !== undefined) out[k] = local[k]; });
    return out;
  }

  // Profile: last-write-wins, but the workout-rotation counter never goes backwards
  // (two devices finishing workouts offline must not undo each other's progress).
  // action: 'same' | 'push' | 'pull' | 'rewrite' (merged value differs from both sides).
  function mergeProfile(local, remote) {
    const d = decide(local, remote);
    if (d === 'same') return { action: 'same', value: local || remote };
    if (!local || !remote) return { action: d, value: d === 'push' ? local : remote };
    const winner = d === 'push' ? local : remote, loser = d === 'push' ? remote : local;
    if ((loser.cycleIndex || 0) > (winner.cycleIndex || 0)) {
      return { action: 'rewrite', value: Object.assign({}, winner, { cycleIndex: loser.cycleIndex }) };
    }
    return { action: d, value: winner };
  }

  // ---------- runtime ----------
  let fb = null;                 // { auth, db, A: auth module, F: firestore module }
  let started = false;
  let retryArmed = false;
  let uid = null;
  let unsubs = [];
  const ready = new Set();       // channels whose initial reconcile is done
  const queued = new Map();      // channel -> Set(keys) written locally before it was ready
  let chain = Promise.resolve(); // serialises snapshot handling
  let initStats = { up: 0, down: 0 };
  let changedStores = new Set(), changeTimer = null, changeIsInitial = false;
  const state = { status: 'unconfigured', user: null, pending: 0, lastSync: null, error: null };
  const hooks = { onStatus() {}, onRemoteChange() {}, toast() {} };

  const config = () => (typeof window !== 'undefined' && window.FIREBASE_CONFIG) || null;
  const online = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);
  const errMsg = (e) => (e && (e.code || e.message)) || String(e);

  function setStatus(status, error) {
    state.status = status;
    state.error = error || null;
    try { hooks.onStatus(Object.assign({}, state)); } catch (e) { /* UI hook errors are not sync errors */ }
  }
  function refreshStatus() {
    if (!uid) return;
    if (state.status === 'error') return;               // sticky until "Sync now" / sign-in
    if (ready.size < CHANNELS.length) setStatus(online() ? 'connecting' : 'offline');
    else if (state.pending > 0) setStatus(online() ? 'pending' : 'offline');
    else setStatus('synced');
  }
  function fail(e) {
    console.warn('[sync]', e);
    setStatus('error', errMsg(e));
  }

  async function loadSdk() {
    if (fb) return fb;
    const [appM, A, F] = await Promise.all([
      import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')
    ]);
    const app = appM.initializeApp(config());
    fb = { auth: A.getAuth(app), db: F.initializeFirestore(app, { ignoreUndefinedProperties: true }), A, F };
    return fb;
  }

  async function start(h) {
    if (h) Object.assign(hooks, h);
    if (!config()) { setStatus('unconfigured'); return; }
    if (started) return;
    started = true;
    setStatus('loading');
    try { await loadSdk(); }
    catch (e) {
      // Usually an offline cold start (the SDK comes from the CDN). Stay local-only and retry
      // when the network returns or the app is brought back to the foreground.
      started = false;
      setStatus('offline', 'Sync library unavailable offline');
      if (!retryArmed) {
        retryArmed = true;
        const retry = () => { if (!started && !document.hidden) start(); };
        window.addEventListener('online', retry);
        document.addEventListener('visibilitychange', retry);
      }
      return;
    }
    window.addEventListener('online', refreshStatus);
    window.addEventListener('offline', refreshStatus);
    fb.A.getRedirectResult(fb.auth).catch((e) => { hooks.toast('Sign-in failed: ' + errMsg(e)); });
    fb.A.onAuthStateChanged(fb.auth, (user) => { (user ? onSignedIn(user) : onSignedOut()).catch(fail); });
  }

  async function onSignedIn(user) {
    // Guard against silently merging one Google account's data into another's.
    const lastUid = await DB.getMeta('syncUid', null);
    if (lastUid && lastUid !== user.uid) {
      const ok = typeof confirm === 'function' && confirm('This device holds data synced with a different Google account. Merge it into ' + (user.email || 'this account') + '?');
      if (!ok) { await fb.A.signOut(fb.auth); return; }
    }
    await DB.setMeta('syncUid', user.uid);
    state.user = { uid: user.uid, email: user.email || '', name: user.displayName || '' };
    uid = user.uid;
    subscribe();
  }

  async function onSignedOut() {
    unsubscribe();
    uid = null;
    state.user = null; state.pending = 0;
    setStatus('signedout');
  }

  function unsubscribe() {
    unsubs.forEach((u) => { try { u(); } catch (e) { /* ignore */ } });
    unsubs = [];
    ready.clear();
  }

  function subscribe() {
    unsubscribe();
    initStats = { up: 0, down: 0 };
    setStatus(online() ? 'connecting' : 'offline');
    const { F, db } = fb;
    const opts = { includeMetadataChanges: true };
    STORES.forEach((store) => {
      unsubs.push(F.onSnapshot(F.collection(db, 'users', uid, store), opts,
        (snap) => enqueue(() => onCollectionSnap(store, snap)), fail));
    });
    unsubs.push(F.onSnapshot(F.doc(db, 'users', uid, 'meta', 'profile'), opts,
      (snap) => enqueue(() => onProfileSnap(snap)), fail));
  }

  function enqueue(fn) { chain = chain.then(fn).catch(fail); }

  async function onCollectionSnap(store, snap) {
    if (snap.metadata.fromCache) { refreshStatus(); return; }   // only trust server state
    if (!ready.has(store)) {
      const remote = snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
      const local = await DB._rawGetAll(store);
      const L = new Map(local.map((r) => [r.id, r])), R = new Map(remote.map((r) => [r.id, r]));
      const { push, pull } = planReconcile(local, remote);
      for (const id of pull) await DB._rawPut(store, fromRemote(R.get(id), L.get(id)));
      push.forEach((id) => pushRecord(store, L.get(id)));
      initStats.up += push.length; initStats.down += pull.length;
      if (pull.length) noteChange(store, true);
      markReady(store);
      return;
    }
    let pulled = 0;
    for (const c of snap.docChanges()) {
      if (c.type === 'removed' || c.doc.metadata.hasPendingWrites) continue;  // we only tombstone; skip our own echoes
      const remote = Object.assign({ id: c.doc.id }, c.doc.data());
      const local = await DB._rawGet(store, remote.id);
      const d = decide(local, remote);
      if (d === 'pull') { await DB._rawPut(store, fromRemote(remote, local)); pulled++; }
      else if (d === 'push') pushRecord(store, local);
    }
    if (pulled) noteChange(store, false);
    state.lastSync = Date.now();
    refreshStatus();
  }

  async function onProfileSnap(snap) {
    if (snap.metadata.fromCache) { refreshStatus(); return; }
    if (snap.metadata.hasPendingWrites && ready.has('meta')) return;
    const remote = snap.exists() ? snap.data() : null;
    const local = await DB._rawGet('meta', 'profile');
    const m = mergeProfile(local, remote);
    if (m.action === 'pull') { await DB._rawPut('meta', m.value, 'profile'); noteChange('profile', !ready.has('meta')); initStats.down++; }
    else if (m.action === 'push') { pushRecord('meta', local); initStats.up++; }
    else if (m.action === 'rewrite') { await DB.setMeta('profile', m.value); noteChange('profile', !ready.has('meta')); }
    if (!ready.has('meta')) markReady('meta');
    else { state.lastSync = Date.now(); refreshStatus(); }
  }

  function markReady(channel) {
    ready.add(channel);
    const keys = queued.get(channel);
    queued.delete(channel);
    if (keys) keys.forEach((k) => pushLocal(channel, k));
    if (ready.size === CHANNELS.length) {
      state.lastSync = Date.now();
      if (initStats.up || initStats.down) {
        hooks.toast('Cloud sync: ' + [initStats.down && initStats.down + ' downloaded', initStats.up && initStats.up + ' uploaded'].filter(Boolean).join(', '));
      }
    }
    refreshStatus();
  }

  function pushRecord(channel, rec) {
    if (!uid || !rec) return;
    const { F, db } = fb;
    const ref = channel === 'meta' ? F.doc(db, 'users', uid, 'meta', 'profile') : F.doc(db, 'users', uid, channel, rec.id);
    state.pending++; refreshStatus();
    // With the default memory cache the SDK holds this write until the network is back;
    // if the app is closed first, the next start's reconcile re-sends it (local is newer).
    F.setDoc(ref, toRemote(rec))
      .then(() => { state.lastSync = Date.now(); })
      .catch(fail)
      .finally(() => { state.pending = Math.max(0, state.pending - 1); refreshStatus(); });
  }

  async function pushLocal(channel, key) {
    const rec = channel === 'meta' ? await DB._rawGet('meta', 'profile') : await DB._rawGet(channel, key);
    pushRecord(channel, rec);
  }

  // Called by db.js after every local write to synced data.
  function onLocalWrite(name, key) {
    if (!uid) return;                                   // signed out: next sign-in's reconcile picks it up
    const channel = name === 'meta' ? 'meta' : name;
    if (!ready.has(channel)) {
      if (!queued.has(channel)) queued.set(channel, new Set());
      queued.get(channel).add(key);
      return;
    }
    pushLocal(channel, key).catch(fail);
  }

  // Batch remote changes into one UI refresh.
  function noteChange(store, initial) {
    changedStores.add(store);
    changeIsInitial = changeIsInitial || initial;
    clearTimeout(changeTimer);
    changeTimer = setTimeout(() => {
      const stores = Array.from(changedStores), initialBatch = changeIsInitial;
      changedStores = new Set(); changeIsInitial = false;
      try { hooks.onRemoteChange(stores); } catch (e) { console.warn('[sync] refresh failed', e); }
      if (!initialBatch) hooks.toast('Updated from another device');
    }, 300);
  }

  async function signIn() {
    if (!config()) return;
    if (!fb) { await start(); if (!fb) { hooks.toast('Sync is unavailable offline'); return; } }
    const { A, auth } = fb;
    const provider = new A.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try { await A.signInWithPopup(auth, provider); }
    catch (e) {
      const code = e && e.code;
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment' || code === 'auth/web-storage-unsupported') {
        return A.signInWithRedirect(auth, provider);     // e.g. some installed-PWA contexts
      }
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
      hooks.toast('Sign-in failed: ' + errMsg(e));
      console.warn('[sync] sign-in', e);
    }
  }

  async function signOut() {
    if (!fb) return;
    unsubscribe();
    uid = null;
    await fb.A.signOut(fb.auth);
  }

  // Re-run the full reconcile (also the recovery path after an error).
  function syncNow() {
    if (!uid) return;
    state.error = null; state.status = 'connecting';
    subscribe();
  }

  return {
    start, signIn, signOut, syncNow, onLocalWrite,
    configured: () => !!config(),
    state: () => Object.assign({}, state),
    _test: { decide, planReconcile, toRemote, fromRemote, mergeProfile, useFirebase(x) { fb = x; } }
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Sync;
}
