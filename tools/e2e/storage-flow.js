// Browser check (WebKit, iPhone size) for deck storage in IndexedDB and for shared-link copies. Test data only; the AI Worker and Supabase are faked.
//   cd <repo> && python3 -m http.server 8099 &   then   node tools/e2e/storage-flow.js http://localhost:8099/upload.html [--proxy] [--shots=/dir/]
// Covers: a browser full of decks in localStorage is moved to IndexedDB intact (every field, cramSession, edits, added questions) and the old key is removed;
// more than 5 MB of decks saves and survives a reload; no IndexedDB -> the page works from localStorage; sync with a fake Supabase still uploads and downloads;
// opening a shared link while signed in, from several places at once, leaves exactly ONE copy; cram -> retry missed -> Save a copy (twice) -> reopen leaves one;
// a save that fails is shown as NOT saved (never "Saved to your account"); the "Merge duplicates" clean-up only offers untouched extras. Exits 1 on any failure.
const fs = require('fs');
const assert = require('assert');
const { webkit, devices } = require(process.env.PLAYWRIGHT_CORE || '/usr/local/lib/pnpm/5/node_modules/playwright-core');
const fake = require('./fake.js');
const IDB = require('./idb.js');
const args = process.argv.slice(2);
const opt = n => { const a = args.find(x => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : null; };
const URL_ = args.find(a => !a.startsWith('--')) || 'http://localhost:8099/upload.html';
const SHOTS = opt('shots'), PROXY = args.includes('--proxy'), ONLY = opt('only');   // --only=shares runs just the shared-link checks (also usable against the old code)
const want = k => !ONLY || ONLY === k;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
const ok = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || !extra ? '' : ' :: ' + extra)); };
const errs = [];

const mcq = (id, n, extra) => Object.assign({ id, type: 'mc', question: 'Storage test question ' + n + '?', choices: ['A' + n, 'B' + n, 'C' + n, 'D' + n], answerIndex: 1, answer: 'B' + n, explanation: 'Because ' + n, sourceHint: 'Page ' + n, stats: { right: n % 3, wrong: n % 2 } }, extra || {});
const legacy = () => ({
  id: 'legacy1', name: 'Legacy Ch. 4 Review', createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', _mod: '2026-12-01T10:00:00.000Z',
  source: { fileName: 'ch4.pdf', kind: 'pdf', units: 12, chars: 9000 }, settings: { count: 6, type: 'mc' }, deckType: 'cram',
  questions: [mcq('l1', 1), mcq('l2', 2, { editedByUser: true, editedAt: '2026-11-25T10:00:00.000Z', original: { type: 'mc', question: 'Old AI wording', choices: ['x', 'y'], answerIndex: 0, answer: 'x', explanation: '' } }),
    mcq('l3', 3), mcq('l4', 4, { addedByUser: true, addedAt: '2026-11-26T10:00:00.000Z' }), mcq('l5', 5, { answerUncertain: true }), { id: 'l6', type: 'short', question: 'Legacy short question?', choices: [], answerIndex: -1, answer: 'zzz', explanation: '', stats: { right: 1, wrong: 0 } }],
  missed: ['l1', 'l5'], attempts: [{ date: '2026-11-21T10:00:00.000Z', score: 4, total: 6, mode: 'all' }],
  cramSession: { v: 1, deckId: 'legacy1', shareId: null, deckName: 'Legacy Ch. 4 Review', mode: 'all', order: ['l1', 'l2', 'l3', 'l4', 'l5', 'l6'], i: 3, total: 6, score: 2, correct: 2, wrong: 1, close: 0, missed: ['l1'], answers: { l1: 'wrong', l2: 'right', l3: 'right' }, startedAt: '2026-12-01T09:00:00.000Z', updatedAt: '2026-12-01T09:05:00.000Z' },
  removedVisual: [{ id: 'rv1', type: 'mc', question: 'See the slide', choices: ['a', 'b'], answerIndex: 0, answer: 'a', removedReason: 'slide', removedAt: '2026-11-20T10:05:00.000Z' }],
  removedByUser: [{ id: 'rb1', type: 'mc', question: 'Deleted by me', choices: ['a', 'b'], answerIndex: 0, answer: 'a' }],
  futureField: { keep: ['me', 1, true, null] }
});
const bigDeck = (i, kb) => ({ id: 'big' + i, name: 'Big source deck ' + i, createdAt: '2026-11-' + String(10 + i).padStart(2, '0') + 'T10:00:00.000Z', deckType: 'cram', source: { fileName: 'big' + i + '.pdf', kind: 'pdf' },
  src: { kind: 'pdf', units: 40, parts: [('Radiation physics source text ' + i + ' ').repeat(Math.ceil(kb * 1024 / 33)).slice(0, kb * 1024)] }, questions: [mcq('b' + i + 'q1', 1), mcq('b' + i + 'q2', 2)], missed: [], attempts: [] });

async function newPage(b, { noIdb = false, initScripts = [], proxy = PROXY } = {}) {
  const ctx = await b.newContext({ ...devices['iPhone 14'], viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => { if (/audio device/i.test(e.message)) return; errs.push(e.message); console.log('[pageerror]', e.message); });
  page.on('dialog', d => d.accept());
  await page.addInitScript(() => {
    window.__persistCalls = 0;
    try {   // count the persistent-storage request (this WebKit build has no navigator.storage, so a stand-in is used when it is missing)
      if (!navigator.storage) Object.defineProperty(navigator, 'storage', { configurable: true, value: { persist: () => Promise.resolve(true), persisted: () => Promise.resolve(false), estimate: () => Promise.resolve({ usage: 0, quota: 1e9 }) } });
      const s = navigator.storage, o = s.persist.bind(s); s.persist = function () { window.__persistCalls++; return o(); };
    } catch (e) { }
    // let the test fire the sign-in listeners the way auth.js does
    window.__xrsListeners = []; let real;
    Object.defineProperty(window, 'XRS', { configurable: true, get() { return real; }, set(v) { if (v && v.on && !v.__wrapped) { const o = v.on; v.on = function (cb) { window.__xrsListeners.push(cb); return o.call(v, cb); }; v.__wrapped = true; } real = v; } });
  });
  if (noIdb) await page.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { configurable: true, get() { return undefined; } }); });
  for (const s of initScripts) await page.addInitScript(s.fn, s.arg);
  await page.route(/workers\.dev/, async route => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Content-Type, Authorization', 'access-control-allow-methods': 'POST, GET, OPTIONS' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (req.method() === 'GET') return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ ok: true, service: 'XRaySavvy quiz worker', model: 'm', keySet: true, actions: ['quiz', 'section', 'learn', 'short'] }) });
    const body = JSON.parse(req.postData() || '{}');
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ questions: fake.QUESTIONS.slice(0, Math.min(body.count || 10, fake.QUESTIONS.length)), filtered: 0, model: 'm' }) });
  });
  if (proxy) await page.route(u => /^https?:/.test(u.href) && !/workers\.dev|localhost|127\.0\.0\.1/.test(u.href), async route => {
    try { const r = await fetch(route.request().url(), { headers: { 'cache-control': 'no-cache' } }); const h = {}; r.headers.forEach((v, k) => { if (!/^(content-encoding|content-length|transfer-encoding|connection)$/i.test(k)) h[k] = v; }); h['access-control-allow-origin'] = '*'; await route.fulfill({ status: r.status, headers: h, body: Buffer.from(await r.arrayBuffer()) }); } catch (e) { await route.abort(); }
  });
  return { ctx, page };
}
// A fake Supabase kept in the page: auth, the `decks` table (with a little latency, like a real network) and the get_shared_deck RPC.
const installFakeSupabase = (page, shares) => page.evaluate(shares => {
  window.__remote = window.__remote || new Map(); window.__shares = shares || {}; window.__rpcCalls = 0;
  const clone = x => JSON.parse(JSON.stringify(x)), lag = () => new Promise(r => setTimeout(r, 25));
  const sb = {
    auth: { getSession: async () => ({ data: { session: {} } }) },
    rpc: async (name, a) => { await lag(); __rpcCalls++; const p = __shares[a.share_id]; return p ? { data: clone(p), error: null } : { data: null, error: null }; },
    from() {
      const q = { filters: [] };
      const api = {
        select() { q.op = 'select'; return api; },
        insert(row) { return lag().then(() => { __remote.set(row.client_id, clone(row)); return { error: null }; }); },
        update(row) { q.op = 'update'; q.row = row; return api; }, eq(c, v) { if (c === 'deleted') q.deleted = v; else q.eq = v; return api; },
        in(c, v) { q.inn = v; return api; }, lt() { return api; }, limit() { return api; },
        filter(col, op, v) { q.shareFilter = v; return api; },
        then(res, rej) {
          return lag().then(() => {
            if (q.op === 'select') {
              let rows = [...__remote.values()];
              if (q.inn) rows = rows.filter(r => q.inn.includes(r.client_id));
              if (q.shareFilter) rows = rows.filter(r => r.data && r.data.sourceShareId === q.shareFilter && !r.deleted);
              return { data: clone(rows), error: null };
            }
            const r = __remote.get(q.eq); if (r) Object.assign(r, clone(q.row)); return { error: null };
          }).then(res, rej);
        } };
      return api;
    } };
  XRS.client = async () => sb; XRS.log = () => []; XRS.mark = () => {};
  Object.defineProperty(XRS, 'user', { value: { id: 'u1', email: 'student@test.invalid' }, configurable: true });
}, shares);

(async () => {
  const b = await webkit.launch();
  const decksOf = page => IDB.readDecks(page);

  // ================= 1. migration from a browser full of localStorage decks =================
  if (want('storage')) {
    const l = legacy(), others = [1, 2, 3].map(i => bigDeck(i, 600));   // ~1.8 MB of source text: a heavy-but-fits localStorage
    const seedArr = [l, ...others];
    const { ctx, page } = await newPage(b, { initScripts: [{ fn: arr => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('xraysavvy.decks.v1', arr); localStorage.setItem('__seeded', '1'); } }, arg: JSON.stringify(seedArr) }] });
    await page.goto(URL_, { waitUntil: 'load' }); await page.waitForTimeout(2200);
    const info = await page.evaluate(async () => { await DeckDB.ready; return { mode: DeckDB.mode, ls: localStorage.getItem('xraysavvy.decks.v1'), count: localStorage.getItem('xraysavvy.deckCount'), persist: window.__persistCalls }; });
    ok('the page switched to IndexedDB storage', info.mode === 'idb', JSON.stringify(info).slice(0, 200));
    ok('the old localStorage deck list is gone after the migration (space freed)', info.ls === null);
    ok('the cheap deck count (used by the account menu) is right', info.count === '4', info.count);
    const stored = await decksOf(page);
    ok('all 4 decks are in IndexedDB', stored.length === 4, String(stored.length));
    let same = true, why = '';
    for (const d of seedArr) { try { assert.deepStrictEqual(stored.find(x => x.id === d.id), d); } catch (e) { same = false; why += d.id + ': ' + e.message.slice(0, 200); } }
    ok('every deck is byte-for-byte what it was (questions, edits, added question, flags, cramSession, removedVisual/ByUser, attempts, unknown fields, source text)', same, why);
    ok('persistent storage was requested', info.persist >= 1, String(info.persist));
    await page.evaluate(() => window.showMyDecks()); await page.waitForTimeout(600);
    const titles = await page.locator('.deck .deck-name, .deck h3, .deck .name').allTextContents().catch(() => []);
    const body = await page.textContent('#deckList');
    ok('My Decks lists all 4 migrated decks, with the legacy deck\'s details', ['Legacy Ch. 4 Review', 'Big source deck 1', 'Big source deck 2', 'Big source deck 3'].every(t => body.includes(t)) && /2 missed/.test(body), body.slice(0, 200));
    ok('the legacy deck still shows its paused Exam Cram (Resume)', (await page.locator('#deckCramResume').count()) >= 1);
    if (SHOTS) { await page.screenshot({ path: SHOTS + '01-my-decks-after-migration.png' }); }
    // a reload keeps everything, and changing a deck persists
    await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(1500);
    ok('after a reload the decks are all still there (and nothing is re-migrated or duplicated)', (await decksOf(page)).length === 4);
    await page.evaluate(() => DeckStore.rename('legacy1', 'Renamed legacy')); await page.waitForTimeout(200);
    ok('a rename is written to IndexedDB', (await decksOf(page)).find(d => d.id === 'legacy1').name === 'Renamed legacy');

    // ---- 2. more than 5 MB ----
    const more = [4, 5, 6, 7, 8, 9].map(i => bigDeck(i, 900));
    const lsRefuses = await page.evaluate(() => { try { localStorage.setItem('__big', 'x'.repeat(6 * 1024 * 1024)); localStorage.removeItem('__big'); return false; } catch (e) { return true; } });
    for (const d of more) await page.evaluate(x => DeckStore.save(x), d);
    const total = await page.evaluate(async () => (await DeckStore.list()).reduce((n, d) => n + JSON.stringify(d).length, 0));
    ok('decks totalling more than 5 MB save without any storage-full error (' + (total / 1048576).toFixed(1) + ' MB)', total > 5.5 * 1048576 && (await decksOf(page)).length === 10, 'total=' + total);
    ok('(for reference) this browser\'s localStorage really does refuse 6 MB', lsRefuses);
    await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(1500);
    ok('and all 10 decks (> 5 MB) are still there after a reload', (await decksOf(page)).length === 10);
    await page.evaluate(() => window.showMyDecks()); await page.waitForTimeout(800);
    ok('My Decks renders all 10', (await page.locator('#deckList .deck').count()) >= 10, String(await page.locator('#deckList .deck').count()));
    if (SHOTS) await page.screenshot({ path: SHOTS + '02-my-decks-over-5mb.png' });

    // ---- 3. sync with the fake Supabase still works against the IndexedDB store ----
    await installFakeSupabase(page, {});
    await page.evaluate(() => {
      __remote.set('remote1', { client_id: 'remote1', name: 'Remote only', kind: 'cram', deleted: false, updated_at: '2026-12-05T10:00:00.000Z', data: { id: 'remote1', name: 'Remote only', createdAt: '2026-12-04T10:00:00.000Z', deckType: 'cram', futureField: { z: 1 },
        questions: [{ id: 'r1', type: 'mc', question: 'Remote q?', choices: ['a', 'b'], answerIndex: 0, answer: 'a', stats: { right: 2, wrong: 1 }, editedByUser: true, original: { question: 'x' } }], missed: ['r1'], attempts: [{ date: '2026-12-04T11:00:00.000Z', score: 1, total: 1, mode: 'all' }] } });
    });
    const remoteBefore = await page.evaluate(() => JSON.stringify(__remote.get('remote1').data));
    await page.evaluate(() => DeckSync.run()); await page.waitForTimeout(2500);
    const up = await page.evaluate(() => [...__remote.keys()].sort());
    ok('sync uploaded all 10 local decks to the account (and kept the remote one)', up.length === 11 && up.includes('legacy1') && up.includes('big9') && up.includes('remote1'), up.join());
    const upLegacy = await page.evaluate(() => JSON.parse(JSON.stringify(__remote.get('legacy1').data)));
    let upSame = true; try { const exp = (await decksOf(page)).find(d => d.id === 'legacy1'); assert.deepStrictEqual(upLegacy, exp); } catch (e) { upSame = false; }
    ok('the uploaded legacy deck equals the stored one field for field (edits, added question, cramSession included)', upSame);
    const stored2 = await decksOf(page); const rl = stored2.find(d => d.id === 'remote1'); const rlc = rl && Object.assign({}, rl); if (rlc) delete rlc._mod;
    ok('the account-only deck was downloaded into IndexedDB intact', !!rl && JSON.stringify(rlc) === remoteBefore, rl ? JSON.stringify(rlc).slice(0, 160) : 'missing');
    const rows = await page.evaluate(() => JSON.parse(JSON.stringify([...__remote.entries()])));
    await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(1500);
    ok('the downloaded deck survives a reload', (await decksOf(page)).some(d => d.id === 'remote1'));
    // a delete in the account is applied locally and a local delete goes up
    await installFakeSupabase(page, {});
    await page.evaluate(r => r.forEach(([k, v]) => __remote.set(k, v)), rows);
    await page.evaluate(() => { const r = __remote.get('remote1'); r.deleted = true; r.data = {}; r.updated_at = new Date().toISOString(); });
    await page.evaluate(() => DeckSync.run()); await page.waitForTimeout(1500);
    ok('a deck deleted in the account disappears locally', !(await decksOf(page)).some(d => d.id === 'remote1'));
    await page.evaluate(() => DeckStore.remove('big9')); await page.waitForTimeout(300);
    await page.evaluate(() => DeckSync.run()); await page.waitForTimeout(1500);
    ok('a deck deleted here is marked deleted in the account', await page.evaluate(() => __remote.get('big9').deleted === true));
    await ctx.close();
  }

  // ================= 4. no IndexedDB: the old localStorage behaviour, nothing lost =================
  if (want('storage')) {
    const seedArr = [legacy(), bigDeck(1, 200)];
    const { ctx, page } = await newPage(b, { noIdb: true, initScripts: [{ fn: arr => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('xraysavvy.decks.v1', arr); localStorage.setItem('__seeded', '1'); } }, arg: JSON.stringify(seedArr) }] });
    await page.goto(URL_, { waitUntil: 'load' }); await page.waitForTimeout(1800);
    const m = await page.evaluate(async () => { await DeckDB.ready; return { mode: DeckDB.mode, hasIdb: typeof indexedDB !== 'undefined' && !!indexedDB, ls: !!localStorage.getItem('xraysavvy.decks.v1') }; });
    ok('with IndexedDB unavailable the page falls back to localStorage and keeps the decks where they were', m.mode === 'localStorage' && !m.hasIdb && m.ls, JSON.stringify(m));
    await page.evaluate(() => window.showMyDecks()); await page.waitForTimeout(600);
    ok('My Decks shows the decks in fallback mode, with a note about the small storage limit', /Legacy Ch. 4 Review/.test(await page.textContent('#deckList')) && /small amount of deck storage/.test(await page.textContent('#deckWhere')), await page.textContent('#deckWhere'));
    await page.evaluate(() => DeckStore.rename('legacy1', 'Renamed in fallback')); await page.waitForTimeout(200);
    const lsDecks = await page.evaluate(() => JSON.parse(localStorage.getItem('xraysavvy.decks.v1')));
    ok('edits are written to localStorage in fallback mode', lsDecks.length === 2 && lsDecks.find(d => d.id === 'legacy1').name === 'Renamed in fallback');
    const msg = await page.evaluate(async () => { try { await DeckStore.save({ id: 'huge', name: 'Huge', createdAt: new Date().toISOString(), questions: [{ id: 'h1', type: 'mc', question: 'q?', choices: ['a', 'b'], answerIndex: 0, answer: 'a' }], pad: 'x'.repeat(6 * 1024 * 1024) }); return 'saved'; } catch (e) { return e.message; } });
    ok('in fallback mode a deck that does not fit says so plainly and is NOT kept', /NOT saved/.test(msg) && !(await page.evaluate(() => JSON.parse(localStorage.getItem('xraysavvy.decks.v1')).some(d => d.id === 'huge'))), msg);
    await ctx.close();
  }

  // ================= 5. shared links =================
  const SHARE = 'P3sAqnxtF3Zp', SHARE2 = 'Qq9Zr8Yx7Wv6';
  const payload = (title, n) => ({ title, by: 'Nat', updated_at: '2026-12-06T20:00:00.000Z', preview: false, totals: { sections: 0, learnQuestions: 0, cramQuestions: n },
    content: { type: 'cram', title, cramQuestions: Array.from({ length: n }, (_, i) => ({ type: 'mc', question: 'Exam question ' + (i + 1) + ' about momentum?', choices: ['Alpha ' + i, 'Beta ' + i, 'Gamma ' + i, 'Delta ' + i], answerIndex: i % 4, answer: ['Alpha ', 'Beta ', 'Gamma ', 'Delta '][i % 4] + i, explanation: 'Because ' + i, sourceHint: '' })) } });
  if (want('shares')) {
    const { ctx, page } = await newPage(b);
    await page.goto(URL_, { waitUntil: 'load' }); await page.waitForTimeout(1500);
    await installFakeSupabase(page, { [SHARE]: payload('Physics Unit Exam 4: Chapters 7 & 8', 61), [SHARE2]: payload('Physics Unit Exam 5', 12) });
    // the race that made duplicates: the page-open save and the sign-in event(s) all run at the same moment
    await page.evaluate(() => { history.replaceState(null, '', location.pathname + '?share=P3sAqnxtF3Zp'); });
    await page.evaluate(async () => { await Promise.all([SharedView.open('P3sAqnxtF3Zp'), ...__xrsListeners.map(cb => cb(XRS.user)), SharedView.open('P3sAqnxtF3Zp'), ...__xrsListeners.map(cb => cb(XRS.user))]); });
    await page.waitForTimeout(200);
    let copies = (await decksOf(page)).filter(d => d.sourceShareId === SHARE);
    ok('opening a link from several places at once (page open + sign-in events) saves exactly ONE copy', copies.length === 1, 'copies=' + copies.length);
    const sv = await page.textContent('#shareCard');
    ok('the screen shows the 61-question deck', /Physics Unit Exam 4/.test(sv) && /61 questions/.test(sv), sv.slice(0, 160));
    const note1 = await page.textContent('#svSavedNote');   // read right after the open: the sync has not run yet
    ok('before the account sync has happened the page does NOT claim "Saved to your account"', /Saved on this device/.test(note1) && !/Saved to your account/.test(note1), note1);
    await page.evaluate(() => DeckSync.run()); await page.waitForTimeout(1800);
    const note2 = await page.textContent('#svSavedNote');
    ok('after the sync really sent it, the note says "Saved to your account"', /Saved to your account/.test(note2) && (await page.evaluate(() => [...__remote.values()].filter(r => r.data && r.data.sourceShareId === 'P3sAqnxtF3Zp').length)) === 1, note2);
    if (SHOTS) await page.screenshot({ path: SHOTS + '03-shared-deck-saved-once.png' });

    // study: cram 10 -> retry missed -> finish
    await page.click('#svCram .chip[data-count="10"]'); await page.waitForSelector('#screen-quiz:not(.hidden)');
    const answerAll = async () => {
      for (let k = 0; k < 200; k++) {
        if (await page.locator('#screen-results:not(.hidden)').count()) return;
        if (await page.locator('.mc-opt').count()) { await page.locator('.mc-opt').first().click(); await page.waitForSelector('#nextBtn:not(.hidden)'); await page.click('#nextBtn'); }
        else await page.waitForTimeout(100);
      }
    };
    await answerAll(); await page.waitForSelector('#screen-results:not(.hidden)');
    ok('the quiz finished with some missed questions (so Retry missed is offered)', await page.locator('#retryMissedBtn:not(.hidden)').count() === 1);
    if (SHOTS) await page.screenshot({ path: SHOTS + '04-shared-results.png' });
    ok('studying a shared deck did not create a copy', (await decksOf(page)).filter(d => d.sourceShareId === SHARE).length === 1);
    await page.click('#retryMissedBtn'); await page.waitForSelector('#screen-quiz:not(.hidden)');
    await answerAll(); await page.waitForSelector('#screen-results:not(.hidden)');
    ok('retrying the missed questions did not create a copy', (await decksOf(page)).filter(d => d.sourceShareId === SHARE).length === 1);
    // "Save to My Decks" on the results screen, twice -> opens the one copy
    await page.click('#saveDemoBtn'); await page.waitForTimeout(600);
    ok('"Save to My Decks" with a copy already there opens My Decks', await page.locator('#screen-decks:not(.hidden)').count() === 1);
    await page.evaluate(() => { SharedView.show(); }); await page.waitForTimeout(300);
    await page.click('#svSave'); await page.waitForTimeout(600);
    ok('Save a copy tapped twice still leaves exactly one copy', (await decksOf(page)).filter(d => d.sourceShareId === SHARE).length === 1);
    await page.evaluate(async () => { await SharedView.open('P3sAqnxtF3Zp'); }); await page.waitForTimeout(500);
    await page.evaluate(async () => { await SharedView.open('P3sAqnxtF3Zp'); }); await page.waitForTimeout(800);
    await page.evaluate(() => DeckSync.run()); await page.waitForTimeout(1500);
    ok('reopening the link (twice) and syncing still leaves one copy locally and one in the account', (await decksOf(page)).filter(d => d.sourceShareId === SHARE).length === 1 && (await page.evaluate(() => [...__remote.values()].filter(r => r.data && r.data.sourceShareId === 'P3sAqnxtF3Zp' && !r.deleted).length)) === 1);
    // a "second device" (empty local storage) opens the link while the account already has the copy: it adopts it, no new copy
    {
      const { ctx: ctx2, page: p2 } = await newPage(b);
      await p2.goto(URL_, { waitUntil: 'load' }); await p2.waitForTimeout(1200);
      const remoteRows = await page.evaluate(() => JSON.parse(JSON.stringify([...__remote.entries()])));
      await installFakeSupabase(p2, { [SHARE]: payload('Physics Unit Exam 4: Chapters 7 & 8', 61) });
      await p2.evaluate(rows => { rows.forEach(([k, v]) => __remote.set(k, v)); }, remoteRows);
      await p2.evaluate(async () => { await Promise.all([SharedView.open('P3sAqnxtF3Zp'), ...__xrsListeners.map(cb => cb(XRS.user))]); }); await p2.waitForTimeout(1200);
      ok('a second device that opens the link adopts the copy that is already in the account (no new copy)', (await decksOf(p2)).filter(d => d.sourceShareId === SHARE).length === 1 && (await p2.evaluate(() => [...__remote.values()].filter(r => r.data && r.data.sourceShareId === 'P3sAqnxtF3Zp' && !r.deleted).length)) === 1);
      await ctx2.close();
    }

    // ---- a save that fails is shown as NOT saved ----
    await page.evaluate(() => { window.__realCommit = DeckDB.commit; DeckDB.commit = async () => { const e = new Error(DeckDB.QUOTA_MSG); e.code = 'quota'; throw e; }; });
    await page.evaluate(async () => { await SharedView.open('Qq9Zr8Yx7Wv6'); }); await page.waitForTimeout(800);
    const note3 = await page.textContent('#svSavedNote').catch(() => '(no note)');
    ok('when the browser refuses the save, the page says "Not saved" and never "Saved to your account"', /Not saved/.test(note3) && /NOT saved/.test(note3) && !/Saved to your account|Saved on this device/.test(note3), note3);
    ok('nothing was stored, and the link is not remembered as saved', (await decksOf(page)).filter(d => d.sourceShareId === SHARE2).length === 0 && (await page.evaluate(() => !JSON.parse(localStorage.getItem('xraysavvy.savedShares') || '{}')['Qq9Zr8Yx7Wv6'])));
    ok('the button offers a retry', /Save to My Decks|retry/.test(await page.textContent('#svSave')));
    if (SHOTS) await page.screenshot({ path: SHOTS + '05-shared-save-failed.png' });
    await page.evaluate(() => { DeckDB.commit = window.__realCommit; });
    await page.click('#svSave'); await page.waitForTimeout(1500);
    ok('after the problem is gone, tapping Save stores exactly one copy', (await decksOf(page)).filter(d => d.sourceShareId === SHARE2).length === 1);
    await ctx.close();
  }

  // ================= 6. merging the extra copies that older versions left behind =================
  if (want('shares')) {
    const copy = (id, t, extra) => Object.assign({ id, name: 'Physics Unit Exam 1: Chapters 1 & 2', sourceTitle: 'Physics Unit Exam 1: Chapters 1 & 2', sourceShareId: 'Rnm74hCmcEG1', sharedFrom: true, deckType: 'cram', createdAt: t, updatedAt: t, _mod: t, questions: [mcq(id + 'a', 1, { stats: { right: 0, wrong: 0 } }), mcq(id + 'b', 2, { stats: { right: 0, wrong: 0 } })], missed: [], attempts: [] }, extra || {});
    const seed = [copy('c1', '2026-12-07T04:30:47.853Z'), copy('c2', '2026-12-07T04:30:47.891Z'), copy('c3', '2026-12-07T04:30:47.919Z', { attempts: [{ date: '2026-12-07T05:23:19.000Z', score: 1, total: 2, mode: 'all' }] }),
      copy('e1', '2026-12-07T07:34:20.803Z', { sourceShareId: 'P3sAqnxtF3Zp', name: 'Physics Unit Exam 4', sourceTitle: 'Physics Unit Exam 4' }), copy('e2', '2026-12-07T07:34:20.854Z', { sourceShareId: 'P3sAqnxtF3Zp', name: 'Physics Unit Exam 4', sourceTitle: 'Physics Unit Exam 4' }), bigDeck(1, 10)];
    const { ctx, page } = await newPage(b, { initScripts: [{ fn: arr => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('xraysavvy.decks.v1', arr); localStorage.setItem('__seeded', '1'); } }, arg: JSON.stringify(seed) }] });
    const idsOf = async () => (await decksOf(page)).map(d => d.id).sort().join();
    const allSix = 'big1,c1,c2,c3,e1,e2';
    await page.goto(URL_, { waitUntil: 'load' }); await page.waitForTimeout(1500);
    const migrated = await page.evaluate(async () => { await DeckDB.ready; return { mode: DeckDB.mode, ls: localStorage.getItem('xraysavvy.decks.v1') }; });
    ok('existing duplicates were migrated to IndexedDB (old localStorage key gone)', migrated.mode === 'idb' && migrated.ls === null, JSON.stringify(migrated));
    ok('migration left every existing duplicate in place (6 decks, same ids)', (await idsOf()) === allSix, await idsOf());
    // sync uploads them all and must not collapse or delete any of them
    await installFakeSupabase(page, {});
    await page.evaluate(() => DeckSync.run()); await page.waitForTimeout(2000);
    ok('sync left every existing duplicate in place locally', (await idsOf()) === allSix, await idsOf());
    ok('sync uploaded every copy to the account (none marked deleted)', await page.evaluate(() => {
      const rows = [...__remote.values()];
      const ids = rows.filter(r => !r.deleted).map(r => r.client_id).sort().join();
      return ids === 'big1,c1,c2,c3,e1,e2' && rows.every(r => !r.deleted);
    }));
    await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(1500);
    ok('after a reload the duplicates are still all there', (await idsOf()) === allSix, await idsOf());
    await page.evaluate(() => window.showMyDecks()); await page.waitForTimeout(700);
    ok('My Decks offers to merge the extra copies (3 untouched extras: 2 of Exam 1, 1 of Exam 4)', /3 extra copies/.test(await page.textContent('#tidyNote').catch(() => '')), await page.textContent('#tidyNote').catch(() => '(none)'));
    ok('nothing was removed just by showing the offer', (await idsOf()) === allSix);
    if (SHOTS) await page.screenshot({ path: SHOTS + '06-merge-offer.png' });
    // Cancel / dismiss: the confirm is refused, so nothing is written
    let confirmText = '';
    page.removeAllListeners('dialog');
    page.on('dialog', d => { confirmText = d.message(); d.dismiss(); });
    await page.click('#tidyBtn'); await page.waitForTimeout(800);
    ok('Cancel on the merge confirm leaves every deck untouched', (await idsOf()) === allSix, await idsOf());
    ok('the Merge offer is still there after Cancel', (await page.locator('#tidyNote').count()) === 1 && (await page.locator('#tidyBtn').count()) === 1);
    ok('the canceled dialog was the merge confirm', /Merge duplicate copies\?/.test(confirmText), confirmText);
    // now accept
    page.removeAllListeners('dialog');
    page.on('dialog', d => { confirmText = d.message(); d.accept(); });
    await page.click('#tidyBtn'); await page.waitForTimeout(1200);
    const left = await decksOf(page);
    ok('the dialog explains what is kept and removed', /keep 1, remove 2/.test(confirmText) && /keep 1, remove 1/.test(confirmText), confirmText);
    ok('Exam 1: the copy with attempts (c3) is kept, the two untouched copies are removed', ['c1', 'c2'].every(id => !left.some(d => d.id === id)) && left.some(d => d.id === 'c3' && d.attempts.length === 1));
    ok('Exam 4: the first copy (e1) is kept and the identical extra (e2) is removed', left.some(d => d.id === 'e1') && !left.some(d => d.id === 'e2'));
    ok('unrelated decks and the merge offer are gone/untouched', left.some(d => d.id === 'big1') && (await page.locator('#tidyNote').count()) === 0 && left.length === 3, left.map(d => d.id).join());
    await ctx.close();
  }

  ok('no JS errors anywhere in the flow', errs.length === 0, errs.join(' | '));
  await b.close();
  const bad = results.filter(x => !x).length;
  console.log(bad ? bad + ' CHECK(S) FAILED' : 'ALL ' + results.length + ' CHECKS PASSED');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });
