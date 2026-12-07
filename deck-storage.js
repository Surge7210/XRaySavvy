/* XRaySavvy deck storage: IndexedDB first, localStorage as a fallback.
 *
 * Why: Safari gives each site about 5 MB of localStorage. A student with many decks (or one big shared deck) hits that and
 * "Could not save - this browser's storage is full". IndexedDB holds hundreds of MB, so decks live there now.
 *
 * What this file does (nothing else touches storage directly):
 *  - keeps every deck in one in-memory list (`live()`), loaded once at start-up, so existing code can read it synchronously after `ready`;
 *  - persists changes per deck (one IndexedDB record per deck), `commit(puts, dels)` resolves only after the browser says the write is
 *    durable, and rejects (and rolls the in-memory copy back) when it is not - so nothing is ever reported as saved when it was not;
 *  - one-time, interruption-safe migration of the old localStorage key `xraysavvy.decks.v1`: copy -> verify every deck -> only then remove the old key;
 *  - falls back to localStorage (old behaviour) when IndexedDB is missing, blocked or times out (some private modes), never losing data;
 *  - asks for persistent storage (navigator.storage.persist) so the browser does not evict the decks.
 * Unit-tested in tests/deck-storage.test.js with an in-memory IndexedDB, and in the browser by tools/e2e/storage-flow.js. */
(function (root) {
  'use strict';
  var LS_KEY = 'xraysavvy.decks.v1', DB_NAME = 'xraysavvy-decks', STORE = 'decks', META = 'meta';
  var COUNT_KEY = 'xraysavvy.deckCount', FLAG_KEY = 'xraysavvy.decks.backend', MIG_KEY = 'migratedFromLocalStorage';
  var QUOTA_MSG = 'Could not save \u2014 this browser has no storage space left for your decks, so this change was NOT saved. Export or delete a few old decks and try again.';

  function create(env) {
    env = env || {};
    var idb = env.indexedDB || null, nav = env.navigator || null;
    var ls = null; try { ls = env.localStorage || null; } catch (e) { ls = null; }
    var db = null, mode = 'localStorage', cache = [], isReady = false, degraded = '', info = { migrated: 0, migratedAt: null, persisted: null, openError: '' };
    var listeners = [], bc = null;

    function lsGet(k) { try { return ls ? ls.getItem(k) : null; } catch (e) { return null; } }
    function lsSet(k, v) { try { if (ls) { ls.setItem(k, v); return true; } } catch (e) { } return false; }
    function lsDel(k) { try { if (ls) ls.removeItem(k); } catch (e) { } }
    function clone(x) { return x === undefined ? x : JSON.parse(JSON.stringify(x)); }
    function ms(t) { var n = Date.parse(t || ''); return isNaN(n) ? 0 : n; }
    function modOf(d) { return d && (d._mod || d.updatedAt || d.createdAt); }
    function isQuota(e) { return !!e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014 || /quota|storage is full|disk full/i.test(String(e.message || e))); }
    function writeError(e) {
      var err = new Error(isQuota(e) ? QUOTA_MSG : 'Could not save \u2014 the browser refused to write to its storage' + (e && e.message ? ' (' + e.message + ')' : '') + ', so this change was NOT saved. Please try again.');
      err.code = isQuota(e) ? 'quota' : 'write'; return err;
    }

    // ---- IndexedDB plumbing ----
    function openDB() {
      return new Promise(function (resolve, reject) {
        if (!idb) return reject(new Error('IndexedDB is not available'));
        var done = false, req, t = setTimeout(function () { if (!done) { done = true; reject(new Error('IndexedDB open timed out')); } }, env.openTimeoutMs || 5000);
        function fail(e) { if (!done) { done = true; clearTimeout(t); reject(e instanceof Error ? e : new Error(String(e && e.message || e || 'IndexedDB open failed'))); } }
        try { req = idb.open(DB_NAME, 1); } catch (e) { return fail(e); }
        req.onupgradeneeded = function () {
          var d = req.result;
          if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
          if (!d.objectStoreNames.contains(META)) d.createObjectStore(META, { keyPath: 'key' });
        };
        req.onsuccess = function () {
          if (done) { try { req.result.close(); } catch (e) { } return; }
          done = true; clearTimeout(t);
          req.result.onversionchange = function () { try { req.result.close(); } catch (e) { } db = null; };
          resolve(req.result);
        };
        req.onerror = function () { fail(req.error); };
        req.onblocked = function () { fail(new Error('IndexedDB is blocked by another tab')); };
      });
    }
    // Run fn(store handles) in one transaction; resolves when the transaction COMPLETES (durable), rejects on any error/abort.
    function run(mode_, fn) {
      return new Promise(function (resolve, reject) {
        var tx, out;
        try { tx = db.transaction([STORE, META], mode_); } catch (e) { return reject(e); }
        tx.oncomplete = function () { resolve(out); };
        tx.onerror = function () { reject(tx.error || (tx.error === null && new Error('transaction failed'))); };
        tx.onabort = function () { reject(tx.error || new Error('transaction aborted')); };
        try { out = fn(tx.objectStore(STORE), tx.objectStore(META)); } catch (e) { try { tx.abort(); } catch (e2) { } reject(e); }
      });
    }
    function req(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
    function idbAll() {
      return new Promise(function (resolve, reject) {
        var tx, r; try { tx = db.transaction([STORE], 'readonly'); r = tx.objectStore(STORE).getAll(); } catch (e) { return reject(e); }
        r.onsuccess = function () { resolve(r.result || []); }; r.onerror = function () { reject(r.error); };
      });
    }
    function idbGet(id) {
      return new Promise(function (resolve, reject) {
        var tx, r; try { tx = db.transaction([STORE], 'readonly'); r = tx.objectStore(STORE).get(id); } catch (e) { return reject(e); }
        r.onsuccess = function () { resolve(r.result || null); }; r.onerror = function () { reject(r.error); };
      });
    }

    // ---- localStorage (fallback) ----
    function readLS() {
      try { var v = JSON.parse(lsGet(LS_KEY) || '[]'); return Array.isArray(v) ? v.filter(function (d) { return d && typeof d === 'object'; }) : []; } catch (e) { return []; }
    }

    // ---- one-time migration: localStorage -> IndexedDB (idempotent; the old key is removed only after every deck is verified) ----
    function stableEq(a, b) { try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; } }
    async function migrate() {
      var raw = lsGet(LS_KEY);
      if (raw == null) return { moved: 0 };
      var arr; try { arr = JSON.parse(raw); } catch (e) { return { moved: 0, skipped: 'unreadable' }; }   // keep a key we cannot read; never delete it
      if (!Array.isArray(arr)) return { moved: 0, skipped: 'not a list' };
      var items = arr.filter(function (d) { return d && typeof d === 'object'; });
      var seen = {};
      items.forEach(function (d, i) { if (!d.id || seen[d.id]) d.id = (d.id ? d.id + '-' : 'mig-') + Date.now().toString(36) + i; seen[d.id] = 1; });
      var existing = {}; (await idbAll()).forEach(function (d) { existing[d.id] = d; });
      var toPut = items.filter(function (d) { var e = existing[d.id]; return !e || ms(modOf(d)) > ms(modOf(e)); });
      if (toPut.length) await run('readwrite', function (st) { toPut.forEach(function (d) { st.put(d); }); });
      // verify: everything we copied reads back identical, everything else is already there
      var back = {}; (await idbAll()).forEach(function (d) { back[d.id] = d; });
      var put = {}; toPut.forEach(function (d) { put[d.id] = true; });
      for (var i = 0; i < items.length; i++) {
        var d = items[i], b = back[d.id];
        if (!b) throw new Error('migration check failed: deck "' + (d.name || d.id) + '" is missing after the copy');
        if (put[d.id] && !stableEq(d, b)) throw new Error('migration check failed: deck "' + (d.name || d.id) + '" did not match after the copy');
      }
      info.migrated = items.length; info.migratedAt = new Date().toISOString();
      await run('readwrite', function (st, meta) { meta.put({ key: MIG_KEY, at: info.migratedAt, count: items.length }); });
      lsDel(LS_KEY);
      return { moved: items.length };
    }

    // ---- start-up ----
    function updateCount() { var n = String(cache.length); if (lsGet(COUNT_KEY) !== n) lsSet(COUNT_KEY, n); }
    function listen() {
      try {
        if (env.BroadcastChannel && mode === 'idb') {
          bc = new env.BroadcastChannel('xraysavvy-decks');
          bc.onmessage = function (m) { refreshFromStore(m && m.data && m.data.ids).catch(function () { }); };
        }
      } catch (e) { bc = null; }
    }
    function notify(ids) { listeners.slice().forEach(function (f) { try { f(ids || null); } catch (e) { } }); }
    async function refreshFromStore(ids) {
      if (mode !== 'idb' || !db) return;
      if (!ids || !ids.length) { cache = await idbAll(); }
      else {
        for (var i = 0; i < ids.length; i++) {
          var rec = await idbGet(ids[i]), at = cache.findIndex(function (d) { return d.id === ids[i]; });
          if (rec) { if (at >= 0) cache[at] = rec; else cache.push(rec); } else if (at >= 0) cache.splice(at, 1);
        }
      }
      updateCount(); notify(ids);
    }
    async function init() {
      var hadIdb = lsGet(FLAG_KEY) === 'idb';
      try { db = await openDB(); } catch (e) { db = null; info.openError = String(e && e.message || e); }
      if (db) {
        try {
          await migrate();
          cache = await idbAll(); mode = 'idb'; lsSet(FLAG_KEY, 'idb');
        } catch (e) {
          // Anything unexpected: the old localStorage key is still there (it is only removed after a verified copy), so use it.
          info.openError = String(e && e.message || e); try { db.close(); } catch (e2) { } db = null;
        }
      }
      if (!db) {
        mode = 'localStorage'; cache = readLS();
        if (hadIdb) degraded = 'Your browser is not letting this page open its deck storage right now, so older decks may not show until you reload. They are not deleted.';
      }
      updateCount(); isReady = true; listen();
      if (mode === 'idb') requestPersist();
      else if (idb && (hadIdb || /timed out/.test(info.openError))) retryOpen(0);
    }
    // Safari sometimes needs a moment before IndexedDB opens (first launch after an update). Try again a couple of times; when it opens,
    // anything written to localStorage in the meantime is merged in (migrate) and the full deck list replaces the temporary one.
    function retryOpen(n) {
      var delays = env.retryDelaysMs || [2000, 8000];
      if (n >= delays.length) return;
      var t = setTimeout(function () {
        openDB().then(async function (d) {
          db = d;
          try {
            await migrate(); cache = await idbAll(); mode = 'idb'; degraded = ''; lsSet(FLAG_KEY, 'idb'); updateCount(); listen(); notify(null); requestPersist();
          } catch (e) { try { d.close(); } catch (e2) { } db = null; retryOpen(n + 1); }
        }, function () { retryOpen(n + 1); });
      }, delays[n]);
      if (t && t.unref) t.unref();
    }
    function requestPersist() {
      try {
        var s = nav && nav.storage; if (!s || !s.persist) return;
        var ask = function () { return s.persist().then(function (v) { info.persisted = !!v; }); };
        (s.persisted ? s.persisted().then(function (p) { if (p) info.persisted = true; else return ask(); }) : ask()).catch(function () { });
      } catch (e) { }
    }

    // ---- writes ----
    async function rollback(ids) {
      try {
        if (mode === 'idb' && db) { await refreshFromStore(ids); }
        else { cache = readLS(); updateCount(); notify(ids); }
      } catch (e) { /* keep what we have */ }
    }
    // puts: deck objects (new or already in the list and changed in place); dels: ids to remove. Resolves after the write is durable.
    async function commit(puts, dels) {
      if (!isReady) await ready;
      puts = (puts || []).filter(function (d) { return d && d.id; }); dels = (dels || []).slice();
      var ids = puts.map(function (d) { return d.id; }).concat(dels);
      puts.forEach(function (d) {
        var at = -1; for (var i = 0; i < cache.length; i++) if (cache[i].id === d.id) { at = i; break; }
        if (at >= 0) cache[at] = d; else cache.push(d);
      });
      if (dels.length) cache = cache.filter(function (d) { return dels.indexOf(d.id) < 0; });
      try {
        if (mode === 'idb') {
          if (!db) throw new Error('the deck storage was closed by the browser');
          await run('readwrite', function (st) { puts.forEach(function (d) { st.put(d); }); dels.forEach(function (id) { st.delete(id); }); });
        } else {
          var ok = false, err = null;
          try { ls.setItem(LS_KEY, JSON.stringify(cache)); ok = true; } catch (e) { err = e; }
          if (!ok) throw err || new Error('localStorage is not available');
        }
      } catch (e) {
        await rollback(ids);
        throw writeError(e);
      }
      updateCount();
      try { if (bc) bc.postMessage({ ids: ids }); } catch (e) { }
      return puts.length + dels.length;
    }

    var ready = init().catch(function (e) { info.openError = String(e && e.message || e); mode = 'localStorage'; cache = readLS(); isReady = true; });

    return {
      ready: ready,
      get isReady() { return isReady; },
      get mode() { return mode; },
      get degraded() { return degraded; },
      info: function () { return Object.assign({ mode: mode, degraded: degraded }, info); },
      live: function () { return cache; },                    // the live list: read it; change a deck in place, then commit([deck])
      peekAll: function () { return isReady ? clone(cache) : null; },
      count: function () { if (isReady) return cache.length; var n = parseInt(lsGet(COUNT_KEY), 10); if (!isNaN(n)) return n; return readLS().length; },
      commit: commit,
      reload: function () { return refreshFromStore(null); },
      refresh: function (ids) { return refreshFromStore(ids); },
      onChange: function (f) { listeners.push(f); },
      clone: clone,
      usage: function () { try { return nav && nav.storage && nav.storage.estimate ? nav.storage.estimate() : Promise.resolve(null); } catch (e) { return Promise.resolve(null); } },
      LS_KEY: LS_KEY, DB_NAME: DB_NAME, QUOTA_MSG: QUOTA_MSG
    };
  }

  var api = { create: create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    var env = { navigator: root.navigator, BroadcastChannel: root.BroadcastChannel };
    try { env.indexedDB = root.indexedDB; } catch (e) { env.indexedDB = null; }
    try { env.localStorage = root.localStorage; } catch (e) { env.localStorage = null; }
    root.DeckDB = create(env);
    root.DeckDB.create = create;
  }
})(typeof window !== 'undefined' ? window : this);
