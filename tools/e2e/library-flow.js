// Browser check (WebKit, iPhone user agent) for the owner-only "My Library" bookshelf on upload.html. Test data only; Supabase is
// blocked (so the saved test session stays signed in) and the AI Worker is faked.
//   cd <repo> && python3 -m http.server 8099 &   then   node tools/e2e/library-flow.js http://localhost:8099/upload.html [--shots=/dir/]
// Owner (390, 360, 430 wide): tab says My Library; spine titles never clip; no sideways page scroll; nothing under the bottom tab bar;
// a tapped book lifts and opens the sheet above the tab bar; + Shelf, Move shelf, Search, Shelf/List and Start Quiz work; no page errors.
// Student (not the owner): tab says My Decks and the classic deck list is unchanged. Exits 1 on any failure.
const fs = require('fs');
const { webkit, devices } = require(process.env.PLAYWRIGHT_CORE || '/usr/local/lib/pnpm/5/node_modules/playwright-core');
const args = process.argv.slice(2);
const opt = n => { const a = args.find(x => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : null; };
const URL_ = args.find(a => !a.startsWith('--')) || 'http://localhost:8099/upload.html';
const SHOTS = opt('shots');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const OWNER = 'd08e9b9c-3e14-45f5-8ad0-44df864ff0ee';
const results = [];
const ok = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || extra == null ? '' : ' :: ' + extra)); };

const mcq = (id, n) => ({ id, type: 'mc', question: 'Library test question ' + n + '?', choices: ['Gray (Gy) ' + n, 'Sievert (Sv) ' + n, 'Becquerel ' + n, 'Coulomb per kilogram ' + n], answerIndex: 1, answer: 'Sievert (Sv) ' + n, explanation: '', stats: { right: 0, wrong: 0 } });
const deck = (id, name, n, extra) => Object.assign({ id, name, createdAt: '2026-12-0' + (1 + (n % 9)) + 'T10:00:00.000Z', _mod: '2026-12-10T10:00:00.000Z',
  source: { fileName: name + '.pdf', kind: 'pdf', units: 4, chars: 2000 }, settings: { count: n, type: 'mc' }, deckType: 'cram',
  questions: Array.from({ length: n }, (_, i) => mcq(id + 'q' + i, i)), missed: [], attempts: n > 20 ? [{ date: new Date(Date.now() - 86400000).toISOString(), score: 15, total: n, mode: 'all' }] : [] }, extra || {});
const DECKS = [
  deck('t1', 'X-Ray Tube & Production', 18),
  deck('t2', 'Exposure Factors Ch. 9', 24),
  deck('t3', 'Introduction to Radiographic Positioning and Related Anatomy Chapter 12 Lower Extremity Review', 12),
  deck('t4', 'Vital Signs & Emergencies', 15),
  deck('t5', 'Infection Control', 9),
  deck('t6', 'Upper Extremity Lab', 29),
  deck('t7', 'Chest & Abdomen Review', 20),
  deck('t8', 'Pneumoencephalography', 6),
  deck('t9', 'Bones', 4),
  deck('t10', 'Classmates Midterm Pack', 35, { sourceShareId: 'SHAREtest0001', shareDisplayName: 'Test Classmate', sourceTitle: 'Midterm Pack' })
];

async function open(width, height, owner) {
  const browser = await webkit.launch();
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, userAgent: devices['iPhone 13'].userAgent, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|supabase|net::|blocked/i.test(m.text())) errs.push('console: ' + m.text()); });
  page.on('dialog', d => { if (d.type() === 'alert') errs.push('alert: ' + d.message()); d.accept(d.type() === 'prompt' ? 'Physics' : undefined); });
  await page.addInitScript(([decks, owner, id]) => {
    window.addEventListener('unhandledrejection', e => console.error('unhandledrejection: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
    if (sessionStorage.getItem('__seeded')) return; sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('xraysavvy.decks.v1', JSON.stringify(decks));
    localStorage.setItem('xraysavvy.introSeen', '1');
    if (owner) localStorage.setItem('xraysavvy-auth', JSON.stringify({ access_token: 'x', user: { id, email: 'owner@example.test', user_metadata: {} } }));
  }, [DECKS, owner, OWNER]);
  await page.route(/supabase-js|esm\.sh|supabase\.co/, r => r.abort());
  await page.route(/workers\.dev/, r => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ ok: true, keySet: true, actions: ['quiz'] }) }));
  await page.goto(URL_ + '#decks');
  await page.waitForTimeout(400);
  await page.click('.tabs button[data-tab="decks"]');
  await page.waitForTimeout(500);
  return { browser, page, errs };
}

const measure = page => page.evaluate(() => {
  const tabs = document.querySelector('.bottom-tabs').getBoundingClientRect();
  const clipped = [...document.querySelectorAll('#myLibrary .ml-sp')].filter(sp => {
    // the real glyph box of the title must sit inside the title area (inside the gold bands, above the count badge)
    const box = sp.querySelector('.ml-ttl'), span = box.firstChild, cs = getComputedStyle(box), rg = document.createRange(); rg.selectNodeContents(span);
    const t = rg.getBoundingClientRect(), b = box.getBoundingClientRect();
    return !(t.width > 0 && t.top >= b.top + parseFloat(cs.paddingTop) - 0.5 && t.bottom <= b.bottom - parseFloat(cs.paddingBottom) + 0.5 && t.left >= b.left + parseFloat(cs.paddingLeft) - 0.5 && t.right <= b.right - parseFloat(cs.paddingRight) + 0.5);
  }).map(sp => sp.getAttribute('title'));
  const trimmed = [...document.querySelectorAll('#myLibrary .ml-ttl span')].filter(s => s.textContent !== s.dataset.full).length;
  window.scrollTo(0, document.documentElement.scrollHeight);
  const foot = document.querySelector('#myLibrary .ml-foot').getBoundingClientRect();
  const bays = [...document.querySelectorAll('#myLibrary .ml-bay')].map(b => ({ sw: b.scrollWidth, cw: b.clientWidth }));
  const out = { tab: document.querySelector('.tabs button[data-tab="decks"]').textContent, spines: document.querySelectorAll('#myLibrary .ml-sp').length,
    clipped, trimmed, pageOverflow: document.documentElement.scrollWidth - window.innerWidth, footBottom: foot.bottom, tabsTop: tabs.top, bays,
    fonts: [...document.querySelectorAll('#myLibrary .ml-ttl span')].map(s => parseFloat(s.style.fontSize || '13')) };
  window.scrollTo(0, 0);
  return out;
});

(async () => {
  for (const [w, hgt] of [[390, 844], [360, 780], [430, 932]]) {
    const { browser, page, errs } = await open(w, hgt, true);
    const m = await measure(page);
    ok(w + ': tab says My Library', m.tab === 'My Library', m.tab);
    ok(w + ': every deck is a spine', m.spines === DECKS.length, m.spines);
    ok(w + ': no clipped spine titles', m.clipped.length === 0, JSON.stringify(m.clipped));
    ok(w + ': smallest spine font >= 8.5px', Math.min(...m.fonts) >= 8.5, Math.min(...m.fonts));
    ok(w + ': no sideways page scroll', m.pageOverflow <= 0, m.pageOverflow);
    ok(w + ': footer clears the bottom tab bar', m.footBottom <= m.tabsTop + 0.5, m.footBottom + ' vs ' + m.tabsTop);
    ok(w + ': a full shelf scrolls inside itself', m.bays.some(b => b.sw > b.cw), JSON.stringify(m.bays));
    if (SHOTS) await page.screenshot({ path: SHOTS + 'owner-library-' + w + '.png' });
    if (w === 390 && SHOTS) await page.screenshot({ path: SHOTS + 'owner-library-' + w + '-full.png', fullPage: true });
    // tap a book
    await page.tap('.ml-sp[data-deck="t1"]');
    await page.waitForTimeout(350);
    const sh = await page.evaluate(() => { const s = document.getElementById('mlSheet'), t = document.querySelector('.bottom-tabs').getBoundingClientRect(); if (!s) return null; const r = s.getBoundingClientRect();
      return { bottom: r.bottom, top: r.top, tabsTop: t.top, title: s.querySelector('.ml-title').textContent, pulled: !!document.querySelector('.ml-sp.ml-pulled[data-deck="t1"]'), start: s.querySelector('#mlStart').textContent, acts: [...s.querySelectorAll('.ml-acts button')].map(b => b.textContent) }; });
    ok(w + ': sheet opens above the tab bar', sh && sh.bottom <= sh.tabsTop + 0.5 && sh.top > 0, JSON.stringify(sh));
    ok(w + ': sheet shows the deck and all 5 actions, book lifted', sh && sh.title === 'X-Ray Tube & Production' && sh.pulled && sh.acts.join('|') === 'Review Qs|Move shelf|Share|Rename|Delete', JSON.stringify(sh));
    if (SHOTS) await page.screenshot({ path: SHOTS + 'owner-library-sheet-' + w + '.png' });
    if (w === 390) {
      // More options shows the classic row buttons
      await page.click('#mlSheet .ml-more'); await page.waitForTimeout(150);
      const more = await page.$$eval('#mlSheet .ml-more-box button', b => b.map(x => x.textContent));
      ok('more options keeps every classic deck button', ['Retake', '⇄ Modes', '🔗 Share', 'Rename', 'Delete'].every(t => more.includes(t)), more.join(', '));
      await page.click('#mlSheet .ml-x'); await page.waitForTimeout(300);
      ok('close button dismisses the sheet', !(await page.$('#mlSheet')));
      // backdrop dismiss
      await page.tap('.ml-sp[data-deck="t2"]'); await page.waitForTimeout(300);
      await page.mouse.click(w / 2, 150); await page.waitForTimeout(300);
      ok('tapping the backdrop dismisses the sheet', !(await page.$('#mlSheet')));
      // + Shelf (prompt answers "Physics")
      await page.click('#mlNewShelf'); await page.waitForTimeout(200);
      ok('+ Shelf adds an empty Physics shelf', await page.evaluate(() => [...document.querySelectorAll('.ml-shelf .ml-nm')].some(n => n.textContent === 'Physics')));
      // Move shelf
      await page.tap('.ml-sp[data-deck="t1"]'); await page.waitForTimeout(300);
      await page.click('#mlSheet [data-act="Move shelf"]'); await page.waitForTimeout(150);
      if (SHOTS) await page.screenshot({ path: SHOTS + 'owner-library-move-390.png' });
      await page.click('#mlMovePick button:has-text("Physics")'); await page.waitForTimeout(250);
      const mv = await page.evaluate(() => { const shelf = [...document.querySelectorAll('.ml-shelf')].find(s => s.querySelector('.ml-nm').textContent === 'Physics'); return { inShelf: !!(shelf && shelf.querySelector('.ml-sp[data-deck="t1"]')), pill: document.getElementById('mlPill').textContent, saved: JSON.parse(localStorage.getItem('xraysavvy.library.v1')).assign.t1 }; });
      ok('Move shelf puts the book on Physics and saves it', mv.inShelf && mv.pill === 'Physics' && !!mv.saved, JSON.stringify(mv));
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      ok('Escape dismisses the sheet', !(await page.$('#mlSheet')));
      // after reload the shelf and assignment survive
      await page.reload(); await page.waitForTimeout(400); await page.click('.tabs button[data-tab="decks"]'); await page.waitForTimeout(500);
      ok('shelves survive a reload', await page.evaluate(() => { const shelf = [...document.querySelectorAll('.ml-shelf')].find(s => s.querySelector('.ml-nm').textContent === 'Physics'); return !!(shelf && shelf.querySelector('.ml-sp[data-deck="t1"]')); }));
      const m2 = await measure(page);
      ok('after moving: still no clipped titles or page overflow', m2.clipped.length === 0 && m2.pageOverflow <= 0, JSON.stringify(m2.clipped));
      if (SHOTS) await page.screenshot({ path: SHOTS + 'owner-library-shelves-390.png' });
      // Search
      await page.fill('#mlSearch', 'tube'); await page.waitForTimeout(200);
      ok('search filters live across shelves', (await page.$$('.ml-sp')).length === 1);
      if (SHOTS) await page.screenshot({ path: SHOTS + 'owner-library-search-390.png' });
      await page.fill('#mlSearch', 'zzzz'); await page.waitForTimeout(150);
      ok('search with no match says so', !!(await page.$('#mlNoMatch')));
      await page.fill('#mlSearch', ''); await page.waitForTimeout(150);
      // List view
      await page.click('.ml-vt button[data-view="list"]'); await page.waitForTimeout(250);
      const lst = await page.evaluate(() => ({ rows: document.querySelectorAll('#myLibrary .ml-list .deck').length, spines: document.querySelectorAll('#myLibrary .ml-sp').length, saved: localStorage.getItem('xraysavvy.library.view'), over: document.documentElement.scrollWidth - innerWidth }));
      ok('List view shows the classic rows for every deck', lst.rows === DECKS.length && lst.spines === 0 && lst.saved === 'list' && lst.over <= 0, JSON.stringify(lst));
      if (SHOTS) await page.screenshot({ path: SHOTS + 'owner-library-list-390.png' });
      await page.fill('#mlSearch', 'chest'); await page.waitForTimeout(150);
      ok('search works in List view', (await page.$$('#myLibrary .ml-list .deck')).length === 1);
      await page.fill('#mlSearch', '');
      await page.click('.ml-vt button[data-view="shelf"]'); await page.waitForTimeout(250);
      ok('back to Shelf view', (await page.$$('.ml-sp')).length === DECKS.length);
      // Start Quiz
      await page.tap('.ml-sp[data-deck="t2"]'); await page.waitForTimeout(300);
      await page.click('#mlStart'); await page.waitForTimeout(600);
      const q = await page.evaluate(() => ({ screen: currentScreen, name: document.getElementById('qDeckName').textContent, quiz: !document.getElementById('screen-quiz').classList.contains('hidden'), sheet: !!document.getElementById('mlSheet') }));
      ok('Start Quiz opens the quiz for that deck', q.quiz && !q.sheet && q.name === 'Exposure Factors Ch. 9', JSON.stringify(q));
    }
    ok(w + ': no page or console errors', errs.length === 0, errs.join(' | '));
    await browser.close();
  }
  // student / signed out
  {
    const { browser, page, errs } = await open(390, 844, false);
    const st = await page.evaluate(() => ({ tab: document.querySelector('.tabs button[data-tab="decks"]').textContent, lib: !!document.getElementById('myLibrary'), rows: document.querySelectorAll('#deckList .deck').length, h2: document.querySelector('#screen-decks > .card h2').textContent, cardsShown: [...document.querySelectorAll('#screen-decks > .card')].every(c => getComputedStyle(c).display !== 'none'), style: !!document.getElementById('ml-style') }));
    ok('student: tab says My Decks', st.tab === 'My Decks', st.tab);
    ok('student: classic list, no library, no library styles', !st.lib && !st.style && st.rows === DECKS.length && st.h2 === 'My Decks' && st.cardsShown, JSON.stringify(st));
    if (SHOTS) await page.screenshot({ path: SHOTS + 'non-owner-390.png' });
    ok('student: no page or console errors', errs.length === 0, errs.join(' | '));
    await browser.close();
  }
  const bad = results.filter(x => !x).length;
  console.log(bad ? bad + ' FAILED' : 'ALL ' + results.length + ' PASSED');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
