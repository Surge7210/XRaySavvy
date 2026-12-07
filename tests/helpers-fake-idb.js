// Tiny in-memory IndexedDB + localStorage for unit tests (just the parts deck-storage.js uses).
function fakeIDB() {
  const dbs = {};
  const state = { failOpen: false, hang: false, quotaBytes: Infinity, abortWriteTx: new Set(), writeTxCount: 0, corruptWrites: false };
  const size = d => { let n = 0; for (const s of Object.values(d.stores)) for (const v of s.data.values()) n += JSON.stringify(v).length; return n; };
  function makeDB(d) {
    const db = {
      objectStoreNames: { contains: n => !!d.stores[n] },
      createObjectStore(n, o) { d.stores[n] = { keyPath: o.keyPath, data: new Map() }; },
      close() {}, onversionchange: null,
      transaction(names, mode) {
        const tx = { error: null, oncomplete: null, onerror: null, onabort: null }; const writes = []; let aborted = false;
        const isWrite = mode === 'readwrite'; if (isWrite) state.writeTxCount++; const myIdx = state.writeTxCount;
        const rq = fn => { const r = {}; setTimeout(() => { if (aborted) return; r.result = fn(); r.onsuccess && r.onsuccess(); }, 0); return r; };
        tx.abort = () => { aborted = true; };
        tx.objectStore = name => { const st = d.stores[name]; return {
          put(v) { writes.push(() => st.data.set(v[st.keyPath], structuredClone(state.corruptWrites && v.name ? Object.assign({}, v, { name: v.name + '!' }) : v))); return rq(() => v[st.keyPath]); },
          delete(k) { writes.push(() => st.data.delete(k)); return rq(() => undefined); },
          get(k) { return rq(() => { const v = st.data.get(k); return v === undefined ? undefined : structuredClone(v); }); },
          getAll() { return rq(() => [...st.data.values()].map(v => structuredClone(v))); } }; };
        setTimeout(() => {
          if (aborted) return;
          if (isWrite && state.abortWriteTx.has(myIdx)) { tx.error = Object.assign(new Error('forced abort'), { name: 'AbortError' }); tx.onabort && tx.onabort(); return; }
          if (isWrite) {
            const snap = Object.fromEntries(Object.entries(d.stores).map(([k, s]) => [k, new Map(s.data)]));
            writes.forEach(w => w());
            if (size(d) > state.quotaBytes) { for (const [k, m] of Object.entries(snap)) d.stores[k].data = m; tx.error = Object.assign(new Error('quota'), { name: 'QuotaExceededError', code: 22 }); tx.onabort && tx.onabort(); return; }
          }
          tx.oncomplete && tx.oncomplete();
        }, 5);
        return tx;
      }
    };
    return db;
  }
  const idb = { state, dbs, open(name) {
    const r = {};
    setTimeout(() => {
      if (state.hang) return;
      if (state.failOpen) { r.error = new Error('SecurityError: not allowed'); r.onerror && r.onerror(); return; }
      let d = dbs[name]; const isNew = !d; if (!d) d = dbs[name] = { stores: {} };
      r.result = makeDB(d); if (isNew && r.onupgradeneeded) r.onupgradeneeded(); r.onsuccess && r.onsuccess();
    }, 0); return r;
  } };
  return idb;
}
function fakeLS(limitChars) {
  const m = new Map();
  return { m, getItem: k => (m.has(k) ? m.get(k) : null), removeItem: k => { m.delete(k); },
    setItem(k, v) { v = String(v); let n = v.length; for (const [kk, vv] of m) if (kk !== k) n += vv.length; if (n > (limitChars || Infinity)) throw Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError', code: 22 }); m.set(k, v); } };
}
module.exports = { fakeIDB, fakeLS };
