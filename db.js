// db.js — tiny Promise-based IndexedDB wrapper. No dependencies.
// Stores:
//   meta      key-value (profile, schema version, etc.)
//   gyms      { id, name, machineIds[] }
//   sessions  { id, date, gymId, ... , entries[] }
//   exercises custom user-added exercises (the built-in library lives in library.js)
//
// Cloud sync (sync.js) support — IndexedDB stays the primary store; the cloud is a mirror:
//   * Records in SYNCED_STORES and meta keys in SYNCED_META get an `updatedAt` (ms) stamp on
//     every write, used for last-write-wins merging across devices.
//   * Deleting from a synced store writes a tombstone { id, _deleted: true, updatedAt } so the
//     delete reaches other devices. get/getAll hide tombstones; the _raw* methods don't.
//   * After every local write to synced data, Sync.onLocalWrite(store, key) is called (if loaded).
const DB = (() => {
  const DB_NAME = 'gym-coach';
  const DB_VERSION = 1;
  const SYNCED_STORES = ['gyms', 'sessions', 'exercises'];
  const SYNCED_META = ['profile'];
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
        if (!db.objectStoreNames.contains('gyms')) db.createObjectStore('gyms', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('exercises')) db.createObjectStore('exercises', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function store(name, mode) {
    return open().then((db) => db.transaction(name, mode).objectStore(name));
  }

  function p(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  const isSynced = (name, key) => SYNCED_STORES.includes(name) || (name === 'meta' && SYNCED_META.includes(key));
  const live = (v) => (v && v._deleted ? undefined : v);
  function notify(name, key) {
    try { if (typeof Sync !== 'undefined' && Sync.onLocalWrite) Sync.onLocalWrite(name, key); } catch (e) { /* sync must never break local saves */ }
  }
  async function rawPut(name, value, key) {
    const os = await store(name, 'readwrite');
    return p(key === undefined ? os.put(value) : os.put(value, key));
  }

  return {
    SYNCED_STORES, SYNCED_META,
    async get(name, key) { return live(await p((await store(name, 'readonly')).get(key))); },
    async getAll(name) { return (await p((await store(name, 'readonly')).getAll())).filter((v) => !(v && v._deleted)); },
    async put(name, value, key) {
      const k = key === undefined ? value && value.id : key;
      if (!isSynced(name, k) || !value || typeof value !== 'object') return rawPut(name, value, key);
      const res = await rawPut(name, Object.assign({}, value, { updatedAt: Date.now() }), key);
      notify(name, k);
      return res;
    },
    async delete(name, key) {
      if (!isSynced(name, key)) return p((await store(name, 'readwrite')).delete(key));
      if (name === 'meta') { await p((await store(name, 'readwrite')).delete(key)); return; }
      await rawPut(name, { id: key, _deleted: true, updatedAt: Date.now() });
      notify(name, key);
    },
    async clear(name) {
      if (!SYNCED_STORES.includes(name)) return p((await store(name, 'readwrite')).clear());
      // Tombstone everything so a "replace all" (backup import) also replaces the cloud copy.
      const all = await this.getAll(name);
      for (const v of all) await this.delete(name, v.id);
    },
    async getMeta(key, fallback) {
      const v = await this.get('meta', key);
      return v === undefined ? fallback : v;
    },
    async setMeta(key, value) { return this.put('meta', value, key); },

    // --- used by sync.js only: no stamping, no notify, tombstones included ---
    async _rawGet(name, key) { return p((await store(name, 'readonly')).get(key)); },
    async _rawGetAll(name) { return p((await store(name, 'readonly')).getAll()); },
    _rawPut: rawPut
  };
})();
