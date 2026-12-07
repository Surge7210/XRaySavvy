// Run with:  node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const { create } = require('../deck-storage.js');
const { fakeIDB, fakeLS } = require('./helpers-fake-idb.js');

const LS_KEY = 'xraysavvy.decks.v1';
const mcq = (id, n, extra) => Object.assign({ id, type: 'mc', question: 'Q' + n + '?', choices: ['A' + n, 'B' + n, 'C' + n, 'D' + n], answerIndex: 1, answer: 'B' + n, explanation: 'Because ' + n, sourceHint: 'Page ' + n, stats: { right: n % 3, wrong: n % 2 } }, extra || {});
function seedDecks() {
  const legacy = {
    id: 'legacy1', name: 'Legacy Ch. 4 Review', createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', _mod: '2026-12-01T10:00:00.000Z',
    source: { fileName: 'ch4.pdf', kind: 'pdf', units: 12 }, settings: { count: 6, type: 'mc' }, deckType: 'cram',
    questions: [mcq('l1', 1), mcq('l2', 2, { editedByUser: true, editedAt: '2026-11-25T10:00:00.000Z', original: { type: 'mc', question: 'Old AI wording', choices: ['x', 'y'], answerIndex: 0, answer: 'x' } }),
      mcq('l3', 3, { addedByUser: true, addedAt: '2026-11-26T10:00:00.000Z' }), mcq('l4', 4, { answerUncertain: true }), { id: 'l5', type: 'short', question: 'Short?', choices: [], answerIndex: -1, answer: 'zzz', explanation: '' }],
    missed: ['l1'], attempts: [{ date: '2026-11-21T10:00:00.000Z', score: 4, total: 6, mode: 'all' }],
    cramSession: { v: 1, deckId: 'legacy1', mode: 'all', order: ['l1', 'l2', 'l3'], i: 2, score: 1, missed: ['l1'], answers: { l1: 'wrong', l2: 'right' }, startedAt: '2026-12-02T10:00:00.000Z', updatedAt: '2026-12-02T10:05:00.000Z' },
    removedVisual: [{ id: 'rv1', type: 'mc', question: 'See the slide', removedReason: 'slide' }], removedByUser: [{ id: 'rb1', type: 'mc', question: 'Deleted by me' }],
    futureField: { keep: ['me', 1, true, null] }
  };
  const shared = { id: 'sh1', name: 'Shared exam', createdAt: '2026-12-03T10:00:00.000Z', sourceShareId: 'P3sAqnxtF3Zp', sharedFrom: true, questions: [mcq('s1', 1)], missed: [], attempts: [] };
  return [legacy, shared];
}
const setup = (o = {}) => {
  const idb = o.idb === null ? null : (o.idb || fakeIDB()), localStorage = o.ls || fakeLS(o.lsLimit);
  const navigator = { storage: { persist: async () => true, persisted: async () => false, estimate: async () => ({ usage: 1, quota: 100 }) } };
  const db = create({ indexedDB: idb, localStorage, navigator, openTimeoutMs: o.openTimeoutMs || 200 });
  return { idb, localStorage, db, navigator };
};

test('migration: every deck and every field (cramSession, edits, added questions, unknown fields) arrives intact, then the old key is removed', async () => {
  const decks = seedDecks();
  const ls = fakeLS(); ls.setItem(LS_KEY, JSON.stringify(decks));
  const { db, idb } = setup({ ls });
  await db.ready;
  assert.strictEqual(db.mode, 'idb');
  assert.deepStrictEqual(db.live().sort((a, b) => a.id.localeCompare(b.id)), decks.slice().sort((a, b) => a.id.localeCompare(b.id)));
  const stored = [...idb.dbs['xraysavvy-decks'].stores.decks.data.values()];
  assert.strictEqual(stored.length, 2);
  assert.deepStrictEqual(stored.find(d => d.id === 'legacy1'), decks[0], 'what is stored in IndexedDB equals what was in localStorage');
  assert.strictEqual(ls.getItem(LS_KEY), null, 'old key removed after the verified copy');
  assert.strictEqual(ls.getItem('xraysavvy.deckCount'), '2');
  assert.ok(idb.dbs['xraysavvy-decks'].stores.meta.data.get('migratedFromLocalStorage').count === 2, 'marker written');
  assert.strictEqual(db.info().migrated, 2);
});

test('migration is idempotent: running again on a second page load changes nothing', async () => {
  const decks = seedDecks(); const ls = fakeLS(); ls.setItem(LS_KEY, JSON.stringify(decks)); const idb = fakeIDB();
  await setup({ ls, idb }).db.ready;
  const again = setup({ ls, idb }); await again.db.ready;
  assert.strictEqual(again.db.live().length, 2);
  assert.deepStrictEqual(again.db.live().find(d => d.id === 'legacy1'), decks[0]);
});

test('interrupted migration never loses data: the old key stays until the copy is verified, and a later run finishes cleanly with no duplicates', async () => {
  const decks = seedDecks(); const ls = fakeLS(); ls.setItem(LS_KEY, JSON.stringify(decks)); const idb = fakeIDB();
  idb.state.abortWriteTx.add(2);   // the 1st write (the copy) works, the 2nd (the marker) dies: "the page was killed" half way
  const first = setup({ ls, idb }); await first.db.ready;
  assert.strictEqual(first.db.mode, 'localStorage', 'falls back to the intact old storage for this session');
  assert.ok(ls.getItem(LS_KEY), 'old key was NOT removed');
  assert.deepStrictEqual(first.db.live().map(d => d.id).sort(), ['legacy1', 'sh1']);
  idb.state.abortWriteTx.clear();
  const second = setup({ ls, idb }); await second.db.ready;
  assert.strictEqual(second.db.mode, 'idb');
  assert.strictEqual(second.db.live().length, 2, 'no duplicates');
  assert.deepStrictEqual(second.db.live().find(d => d.id === 'legacy1'), decks[0]);
  assert.strictEqual(ls.getItem(LS_KEY), null);
});

test('a copy that does not read back identical is caught: old key kept, localStorage used', async () => {
  const decks = seedDecks(); const ls = fakeLS(); ls.setItem(LS_KEY, JSON.stringify(decks)); const idb = fakeIDB();
  idb.state.corruptWrites = true;
  const s = setup({ ls, idb }); await s.db.ready;
  assert.strictEqual(s.db.mode, 'localStorage');
  assert.ok(ls.getItem(LS_KEY));
  assert.match(s.db.info().openError, /migration check failed/);
  assert.strictEqual(s.db.live().length, 2);
});

test('an unreadable old key is left alone (never deleted)', async () => {
  const ls = fakeLS(); ls.setItem(LS_KEY, '{not json');
  const s = setup({ ls }); await s.db.ready;
  assert.strictEqual(ls.getItem(LS_KEY), '{not json');
  assert.strictEqual(s.db.live().length, 0);
});

test('leftover decks written to localStorage by a stale page after migration are merged in (newest wins), then removed', async () => {
  const decks = seedDecks(); const ls = fakeLS(); ls.setItem(LS_KEY, JSON.stringify(decks)); const idb = fakeIDB();
  await setup({ ls, idb }).db.ready;
  const stale = JSON.parse(JSON.stringify(decks));
  stale[0].name = 'Renamed on the stale page'; stale[0]._mod = '2026-12-06T10:00:00.000Z';   // newer than IndexedDB's copy
  stale[1].name = 'OLDER copy'; stale[1]._mod = '2020-01-01T00:00:00.000Z';                      // older: must not win
  stale.push({ id: 'new1', name: 'Made on the stale page', createdAt: '2026-12-06T11:00:00.000Z', questions: [mcq('n1', 1)], missed: [], attempts: [] });
  ls.setItem(LS_KEY, JSON.stringify(stale));
  const s = setup({ ls, idb }); await s.db.ready;
  const by = id => s.db.live().find(d => d.id === id);
  assert.strictEqual(by('legacy1').name, 'Renamed on the stale page');
  assert.strictEqual(by('sh1').name, 'Shared exam');
  assert.ok(by('new1'));
  assert.strictEqual(ls.getItem(LS_KEY), null);
});

test('saving far more than 5 MB works (localStorage would throw)', async () => {
  const LIMIT = 5 * 1024 * 1024;
  const big = n => ({ id: 'big' + n, name: 'Big ' + n, createdAt: '2026-12-01T00:00:00.000Z', questions: [mcq('q' + n, n)], src: { parts: ['x'.repeat(1024 * 1024)] }, missed: [], attempts: [] });
  const s = setup({ lsLimit: LIMIT });
  await s.db.ready;
  const decks = Array.from({ length: 8 }, (_, i) => big(i));   // ~8 MB of text
  await s.db.commit(decks);
  assert.strictEqual(s.db.live().length, 8);
  const total = JSON.stringify(s.db.live()).length;
  assert.ok(total > LIMIT, 'dataset really is bigger than the 5 MB localStorage budget: ' + total);
  const s2 = setup({ ls: s.localStorage, idb: s.idb }); await s2.db.ready;
  assert.strictEqual(s2.db.live().length, 8, 'and it is all still there after a reload');
  assert.throws(() => s.localStorage.setItem('x', JSON.stringify(decks)), /quota/i, 'the fake localStorage really does refuse that much');
});

test('falling back: no IndexedDB at all -> localStorage is used exactly like before, including reads and writes', async () => {
  const decks = seedDecks(); const ls = fakeLS(); ls.setItem(LS_KEY, JSON.stringify(decks));
  const s = setup({ ls, idb: null }); await s.db.ready;
  assert.strictEqual(s.db.mode, 'localStorage');
  assert.deepStrictEqual(s.db.live(), decks);
  const d = s.db.live()[0]; d.name = 'Edited'; await s.db.commit([d]);
  assert.strictEqual(JSON.parse(ls.getItem(LS_KEY))[0].name, 'Edited');
  await s.db.commit([], ['sh1']);
  assert.deepStrictEqual(JSON.parse(ls.getItem(LS_KEY)).map(x => x.id), ['legacy1']);
});

test('falling back: IndexedDB that errors or never answers (private mode / Safari hang) falls back without losing anything', async () => {
  for (const how of ['failOpen', 'hang']) {
    const decks = seedDecks(); const ls = fakeLS(); ls.setItem(LS_KEY, JSON.stringify(decks)); const idb = fakeIDB(); idb.state[how] = true;
    const s = setup({ ls, idb, openTimeoutMs: 50 }); await s.db.ready;
    assert.strictEqual(s.db.mode, 'localStorage', how);
    assert.strictEqual(s.db.live().length, 2, how);
    assert.ok(ls.getItem(LS_KEY), how + ': old data untouched');
  }
});

test('IndexedDB that worked before but is unavailable now: says so (decks are not deleted) and later merges back', async () => {
  const decks = seedDecks(); const ls = fakeLS(); ls.setItem(LS_KEY, JSON.stringify(decks)); const idb = fakeIDB();
  await setup({ ls, idb }).db.ready;
  idb.state.failOpen = true;
  const s = setup({ ls, idb }); await s.db.ready;
  assert.strictEqual(s.db.mode, 'localStorage');
  assert.ok(/not deleted/.test(s.db.degraded));
  await s.db.commit([{ id: 'while-down', name: 'Made while IDB was down', createdAt: '2026-12-07T00:00:00.000Z', questions: [mcq('w', 1)], missed: [], attempts: [] }]);
  idb.state.failOpen = false;
  const back = setup({ ls, idb }); await back.db.ready;
  assert.strictEqual(back.db.mode, 'idb');
  assert.deepStrictEqual(back.db.live().map(d => d.id).sort(), ['legacy1', 'sh1', 'while-down']);
});

test('a write that does not go through is reported, never silently "saved", and the in-memory copy rolls back (IndexedDB quota)', async () => {
  const s = setup(); await s.db.ready;
  const a = { id: 'a', name: 'A', createdAt: '2026-12-01T00:00:00.000Z', questions: [mcq('a1', 1)], missed: [], attempts: [] };
  await s.db.commit([a]);
  s.idb.state.quotaBytes = 100;   // the browser says: no more room
  const live = s.db.live().find(d => d.id === 'a'); live.name = 'A changed';
  const nd = { id: 'b', name: 'B', createdAt: '2026-12-01T00:00:00.000Z', questions: [mcq('b1', 1)], missed: [], attempts: [] };
  await assert.rejects(s.db.commit([live, nd]), e => e.code === 'quota' && /NOT saved/.test(e.message));
  assert.deepStrictEqual(s.db.live().map(d => [d.id, d.name]), [['a', 'A']], 'rolled back to what is really stored');
  s.idb.state.quotaBytes = Infinity;
  await s.db.commit([nd]); assert.strictEqual(s.db.live().length, 2);
});

test('a write that does not go through is reported in localStorage mode too, and rolls back', async () => {
  const ls = fakeLS(3000);
  const s = setup({ ls, idb: null }); await s.db.ready;
  const small = { id: 's', name: 'S', createdAt: '2026-12-01T00:00:00.000Z', questions: [mcq('s1', 1)], missed: [], attempts: [] };
  await s.db.commit([small]);
  const huge = { id: 'h', name: 'H', createdAt: '2026-12-01T00:00:00.000Z', questions: [mcq('h1', 1)], pad: 'x'.repeat(5000), missed: [], attempts: [] };
  await assert.rejects(s.db.commit([huge]), e => e.code === 'quota');
  assert.deepStrictEqual(s.db.live().map(d => d.id), ['s']);
  assert.strictEqual(JSON.parse(ls.getItem(LS_KEY)).length, 1);
});

test('asks the browser for persistent storage (IndexedDB mode only)', async () => {
  let asked = 0; const idb = fakeIDB(), nav = { storage: { persist: async () => { asked++; return true; } } };
  const db = create({ indexedDB: idb, localStorage: fakeLS(), navigator: nav }); await db.ready; await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(asked, 1); assert.strictEqual(db.info().persisted, true);
  const asked2 = { n: 0 }; const nav2 = { storage: { persist: async () => { asked2.n++; return true; } } };
  const db2 = create({ indexedDB: null, localStorage: fakeLS(), navigator: nav2 }); await db2.ready; assert.strictEqual(asked2.n, 0);
});

test('delete + count: removing a deck persists, and the cheap count used by the account menu follows', async () => {
  const decks = seedDecks(); const ls = fakeLS(); ls.setItem(LS_KEY, JSON.stringify(decks)); const idb = fakeIDB();
  const s = setup({ ls, idb }); await s.db.ready;
  await s.db.commit([], ['sh1']);
  assert.strictEqual(s.db.count(), 1); assert.strictEqual(ls.getItem('xraysavvy.deckCount'), '1');
  const s2 = setup({ ls, idb }); await s2.db.ready; assert.deepStrictEqual(s2.db.live().map(d => d.id), ['legacy1']);
});

test('a slow-to-open IndexedDB (Safari right after an update) is picked up by a retry: temporary decks are merged, full list restored', async () => {
  const decks = seedDecks(); const ls = fakeLS(); ls.setItem(LS_KEY, JSON.stringify(decks)); const idb = fakeIDB();
  await setup({ ls, idb }).db.ready;                 // 1st load: migrated
  idb.state.hang = true;                              // 2nd load: IndexedDB does not answer in time
  const db = create({ indexedDB: idb, localStorage: ls, navigator: null, openTimeoutMs: 30, retryDelaysMs: [60] });
  await db.ready;
  assert.strictEqual(db.mode, 'localStorage'); assert.ok(db.degraded);
  await db.commit([{ id: 'temp', name: 'Made while waiting', createdAt: '2026-12-07T00:00:00.000Z', questions: [mcq('t', 1)], missed: [], attempts: [] }]);
  let changed = 0; db.onChange(() => changed++);
  idb.state.hang = false;
  await new Promise(r => setTimeout(r, 200));
  assert.strictEqual(db.mode, 'idb'); assert.strictEqual(db.degraded, '');
  assert.deepStrictEqual(db.live().map(d => d.id).sort(), ['legacy1', 'sh1', 'temp']);
  assert.ok(changed >= 1); assert.strictEqual(ls.getItem(LS_KEY), null);
});
