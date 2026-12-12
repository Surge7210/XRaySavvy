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
// 31 decks with the owner's real-world long titles (the iPhone bug report had 31 decks), 4 of them shared copies.
const TITLES = [
  ['Physics Unit Exam 1: Chapters 1 & 2', 90, true], ['Physics Unit Exam 2: Chapters 3 & 4', 94, true], ['Physics Module 5 Review', 99, true],
  ['Urinary System (pages 1-101)', 45, true],
  ['Physics Unit Exam 4: Chapters 7 & 8', 10], ['Physics Final Review', 30], ['Urinary System Review', 22], ['Chapter 12 Positioning', 14],
  ['X-Ray Tube & Production', 18], ['Exposure Factors Ch. 9', 24], ['Radiation Protection Slides', 12], ['Vital Signs & Emergencies', 15],
  ['Infection Control Notes', 9], ['Upper Extremity Lab', 29], ['Chest & Abdomen Review', 20], ['Pneumoencephalography', 6], ['Bones', 4],
  ['Introduction to Radiographic Positioning and Related Anatomy Chapter 12', 12], ['Physics Unit Exam 3: Chapters 5 & 6', 88],
  ['Patient Care: Communication and Patient Assessment', 16], ['Radiographic Image Quality Factors', 27], ['Digital Imaging and PACS Basics', 19],
  ['Lower Extremity Positioning Lab Practical', 33], ['Spine, Thorax and Bony Thorax Review', 25], ['Fluoroscopy and Mobile Radiography', 11],
  ['Radiation Biology and Protection Final', 40], ['Cranium and Facial Bones Positioning', 21], ['Contrast Media and Venipuncture', 8],
  ['Radiographic Pathology Chapter 3', 17], ['Medical Terminology Quiz 2', 13], ['Mammography and Bone Densitometry', 7], ['Physics_Module_3_Review', 26],
  ['Chapter 1 - Basic Mathematics - Tagged', 50], ['Chapter 7 - Automatic Exposure Controls Updated 2024 - Tagged', 50]
];
const DECKS = TITLES.map((t, i) => deck('t' + (i + 1), t[0], t[1], t[2] ? { sourceShareId: 'SHAREtest' + String(i).padStart(4, '0'), shareDisplayName: 'Test Classmate', sourceTitle: t[0] } : {}));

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

const EXACT_TITLES = ['Chapter 1 - Basic Mathematics - Tagged', 'Physics Unit Exam 4: Chapters 7 & 8', 'Physics Unit Exam 1: Chapters 1 & 2', 'Physics Final Review', 'Chapter 7 - Automatic Exposure Controls Updated 2024 - Tagged', 'Physics_Module_3_Review'];
const measure = page => page.evaluate(() => {
  const tabs = document.querySelector('.bottom-tabs').getBoundingClientRect();
  const problems = [];
    const EXACT = ['Chapter 1 - Basic Mathematics - Tagged', 'Physics Unit Exam 4: Chapters 7 & 8', 'Physics Unit Exam 1: Chapters 1 & 2', 'Physics Final Review', 'Chapter 7 - Automatic Exposure Controls Updated 2024 - Tagged', 'Physics_Module_3_Review'];
    const seenExact = new Set();
    let minMargin = Infinity;
  for (const sp of document.querySelectorAll('#myLibrary .ml-sp')) {
    const box = sp.querySelector('.ml-ttl'), span = box.firstChild, name = sp.getAttribute('title'), lines = +sp.dataset.lines || 2;
    const why = [];
    // strict: every text glyph (Range over each text node) must sit >= 4px inside .ttl at the top AND bottom of the spine
    {
      const tb = box.getBoundingClientRect(); let top = Infinity, bot = -Infinity;
      const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT); let tn;
      while ((tn = walker.nextNode())) { const g = document.createRange(); g.selectNode(tn); for (const r of g.getClientRects()) { if (r.width < 0.3 || r.height < 0.3) continue; top = Math.min(top, r.top); bot = Math.max(bot, r.bottom); } }
      if (top === Infinity) why.push('no glyph rects');
      else {
        const mt = top - tb.top, mb = tb.bottom - bot; minMargin = Math.min(minMargin, mt, mb);
        if (mt < 4) why.push('top margin ' + mt.toFixed(1) + 'px < 4px');
        if (mb < 4) why.push('bottom margin ' + mb.toFixed(1) + 'px < 4px');
      }
      if (span.scrollWidth > span.clientWidth) why.push('horizontal overflow ' + span.scrollWidth + '>' + span.clientWidth);
      const qb = sp.querySelector('.ml-q').getBoundingClientRect();
      if (bot > qb.top - 2) why.push('glyphs reach the count badge');
      if (EXACT.includes(name)) seenExact.add(name);
    }
    if (span.textContent !== name || !span.textContent.trim()) why.push('text changed/blank: ' + JSON.stringify(span.textContent));
    if (/[_\-.]/.test(name) && !span.querySelector('wbr')) why.push('no <wbr> break after _ - .');
    if (getComputedStyle(span).writingMode !== 'horizontal-tb') why.push('writing-mode');
    // the rotated title box, and the text inside it (unrotated clone), must fit: no line-clamp cut, no word wider than the box
    const s = sp.getBoundingClientRect(), q = sp.querySelector('.ml-q').getBoundingClientRect(), r = span.getBoundingClientRect();
    if (!(r.width > 4 && r.height > 4)) why.push('title box empty');
    if (r.left < s.left + 2 || r.right > s.right - 2 || r.top < s.top + 4 || r.bottom > q.top + 3) why.push('title box outside spine/over badge ' + JSON.stringify([r.left - s.left, s.right - r.right, r.top - s.top, q.top - r.bottom].map(v => Math.round(v))));
    if (Math.abs((r.left + r.right) / 2 - (s.left + s.right) / 2) > 1.5) why.push('not centered across the spine');
    const cs = getComputedStyle(span);
    const probe = span.cloneNode(true); probe.style.cssText = 'position:absolute;left:-9999px;top:0;transform:none;display:block;overflow:visible;max-height:none;width:' + cs.width + ';font-size:' + cs.fontSize + ';line-height:' + cs.lineHeight + ';font-weight:650;overflow-wrap:break-word;letter-spacing:.01em';
    document.body.appendChild(probe); const full = probe.getBoundingClientRect().height;
    let wide = 0; for (const wd of name.trim().split(/\s+/).flatMap(w => w.match(/[^_\-.]*[_\-.]|[^_\-.]+/g) || [w])) { probe.textContent = wd; probe.style.whiteSpace = 'nowrap'; probe.style.width = 'auto'; wide = Math.max(wide, probe.getBoundingClientRect().width); }
    probe.remove();
    const fs = parseFloat(cs.fontSize);
    if (full > lines * fs * 1.15 + 1.5) why.push('title cut by line clamp (' + Math.round(full) + 'px vs ' + lines + ' lines)');
    if (wide > parseFloat(cs.width) + 0.5 && !/break-word|anywhere/.test(cs.overflowWrap)) why.push('a word is wider than the title line');
    if (why.length) problems.push(name + ': ' + why.join(', '));
  }
  for (const t of EXACT) if (!seenExact.has(t)) problems.push('missing exact title: ' + t);
  window.__minTitleMargin = minMargin;
  const trimmed = [...document.querySelectorAll('#myLibrary .ml-ttl span')].filter(s => s.textContent !== s.dataset.full).length;
  window.scrollTo(0, document.documentElement.scrollHeight);
  const foot = document.querySelector('#myLibrary .ml-foot').getBoundingClientRect();
  const bays = [...document.querySelectorAll('#myLibrary .ml-bay')].map(b => ({ sw: b.scrollWidth, cw: b.clientWidth }));
  const out = { tab: document.querySelector('.tabs button[data-tab="decks"]').textContent, spines: document.querySelectorAll('#myLibrary .ml-sp').length,
    problems, pageOverflow: document.documentElement.scrollWidth - window.innerWidth, footBottom: foot.bottom, tabsTop: tabs.top, bays,
    fonts: [...document.querySelectorAll('#myLibrary .ml-ttl span')].map(s => parseFloat(getComputedStyle(s).fontSize)) };
  window.scrollTo(0, 0);
  return out;
});

(async () => {
  for (const [w, hgt] of [[390, 844], [360, 780], [430, 932]]) {
    const { browser, page, errs } = await open(w, hgt, true);
    const m = await measure(page);
    ok(w + ': tab says My Library', m.tab === 'My Library', m.tab);
    ok(w + ': every deck is a spine', m.spines === DECKS.length, m.spines);
    ok(w + ': every spine title is full, visible, centered, inside its spine (never blank or cut)', m.problems.length === 0, JSON.stringify(m.problems));
    const mm = await page.evaluate(() => window.__minTitleMargin);
    ok(w + ': every glyph is >= 4px inside .ttl at the top and bottom (smallest margin ' + (mm && mm.toFixed ? mm.toFixed(1) : mm) + 'px)', mm >= 4, mm);
    if (w === 390 && SHOTS) {
      await page.evaluate((ex) => { document.querySelectorAll('#myLibrary .ml-sp').forEach(sp => { if (!ex.includes(sp.getAttribute('title'))) sp.style.display = 'none'; }); document.querySelectorAll('#myLibrary .ml-prop').forEach(p => p.style.display = 'none'); }, EXACT_TITLES);
      await page.waitForTimeout(200);
      await page.screenshot({ path: SHOTS + 'owner-library-exact-titles-390.png' });
      await page.evaluate(() => { document.querySelectorAll('#myLibrary .ml-sp').forEach(sp => { sp.style.display = ''; }); });
      await page.evaluate(() => window.MyLibrary && null);
      await page.click('.ml-vt button[data-view="list"]'); await page.click('.ml-vt button[data-view="shelf"]'); await page.waitForTimeout(250);
    }
    ok(w + ': smallest spine font >= 6.5px', Math.min(...m.fonts) >= 6.5, Math.min(...m.fonts));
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
    ok(w + ': sheet opens above the tab bar', sh && sh.bottom <= sh.tabsTop + 1.5 && sh.top > 0, JSON.stringify(sh));
    ok(w + ': sheet shows the deck and all 5 actions, book lifted', sh && sh.title === 'Physics Unit Exam 1: Chapters 1 & 2' && sh.pulled && sh.acts.join('|') === 'Review Qs|Move shelf|Share|Rename|Delete', JSON.stringify(sh));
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
      // ---- shelf reordering ----
      const shelfNames = () => page.$$eval('#myLibrary .ml-shelf', els => els.map(e => e.querySelector('.ml-nm').textContent));
      const listNames = () => page.$$eval('#myLibrary .ml-list .deck-group .ml-nm', els => els.map(e => e.textContent));
      await page.evaluate(() => { const st = JSON.parse(localStorage.getItem('xraysavvy.library.v1')); st.shelves.push({ id: 'pc1', name: 'Patient Care' }, { id: 'po1', name: 'Positioning' }); st.order = (st.order || []).concat(['pc1', 'po1']); localStorage.setItem('xraysavvy.library.v1', JSON.stringify(st)); });
      await page.reload(); await page.waitForTimeout(400); await page.click('.tabs button[data-tab="decks"]'); await page.waitForTimeout(500);
      let names = await shelfNames();
      ok('reorder: start order', JSON.stringify(names) === JSON.stringify(['Shared with me', 'General', 'Physics', 'Patient Care', 'Positioning']), JSON.stringify(names));
      ok('reorder: every shelf name plate is a button with the move cue', await page.evaluate(() => { const ps = [...document.querySelectorAll('#myLibrary .ml-shelf .ml-plate')]; return ps.length === 5 && ps.every(p => p.tagName === 'BUTTON' && p.querySelector('.ml-grip')); }));
      await page.click('.ml-plate[data-shelf-plate="general"]'); await page.waitForTimeout(350);
      const so = await page.evaluate(() => { const sh = document.getElementById('mlSheet'), t = document.querySelector('.bottom-tabs').getBoundingClientRect(); if (!sh) return null; const r = sh.getBoundingClientRect();
        return { title: sh.querySelector('#mlSheetTitle') && sh.querySelector('#mlSheetTitle').textContent, bottom: r.bottom, tabsTop: t.top, up: !!sh.querySelector('#mlShelfUp'), down: !!sh.querySelector('#mlShelfDown'), sort: !!sh.querySelector('#mlShelfSort'), rename: !!sh.querySelector('#mlShelfRename'), del: !!sh.querySelector('#mlShelfDelete'), downDisabled: sh.querySelector('#mlShelfDown') && sh.querySelector('#mlShelfDown').disabled }; });
      ok('reorder: tapping a built-in shelf plate opens the shelf options sheet above the tab bar, without Rename/Delete', so && so.title === 'General' && so.bottom <= so.tabsTop + 1.5 && so.up && so.down && so.sort && !so.rename && !so.del, JSON.stringify(so));
      if (SHOTS) await page.screenshot({ path: SHOTS + 'owner-library-reorder-sheet-390.png' });
      await page.click('#mlShelfUp'); await page.waitForTimeout(200);
      names = await shelfNames();
      const st1 = await page.evaluate(() => ({ up: document.getElementById('mlShelfUp').disabled, down: document.getElementById('mlShelfDown').disabled, open: !!document.getElementById('mlShelfOpt') }));
      ok('reorder: Move up moves General above Shared with me, keeps the sheet open, and disables Move up at the top', JSON.stringify(names) === JSON.stringify(['General', 'Shared with me', 'Physics', 'Patient Care', 'Positioning']) && st1.open && st1.up, JSON.stringify(names) + ' ' + JSON.stringify(st1));
      await page.click('#mlShelfDown'); await page.waitForTimeout(200);
      names = await shelfNames();
      ok('reorder: Move down (without reopening) moves General back below Shared with me', JSON.stringify(names) === JSON.stringify(['Shared with me', 'General', 'Physics', 'Patient Care', 'Positioning']), JSON.stringify(names));
      await page.click('#mlShelfDown'); await page.waitForTimeout(200);
      names = await shelfNames();
      ok('reorder: Move down again moves General below Physics', JSON.stringify(names) === JSON.stringify(['Shared with me', 'Physics', 'General', 'Patient Care', 'Positioning']), JSON.stringify(names));
      await page.click('#mlShelfSort'); await page.waitForTimeout(250);
      names = await shelfNames();
      const sorted = JSON.stringify(['General', 'Patient Care', 'Physics', 'Positioning', 'Shared with me']);
      ok('reorder: Sort shelves A to Z', JSON.stringify(names) === sorted, JSON.stringify(names));
      if (SHOTS) await page.screenshot({ path: SHOTS + 'owner-library-reorder-sorted-390.png' });
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      await page.reload(); await page.waitForTimeout(400); await page.click('.tabs button[data-tab="decks"]'); await page.waitForTimeout(500);
      names = await shelfNames();
      ok('reorder: shelf order survives a reload', JSON.stringify(names) === sorted, JSON.stringify(names));
      await page.click('.ml-vt button[data-view="list"]'); await page.waitForTimeout(250);
      const ln = await listNames();
      ok('reorder: List view uses the same shelf order', JSON.stringify(ln) === sorted, JSON.stringify(ln));
      // custom shelf sheet keeps Rename / Delete
      await page.click('.ml-list .ml-plate[data-shelf-plate]:has-text("Physics")'); await page.waitForTimeout(350);
      const cu = await page.evaluate(() => { const sh = document.getElementById('mlSheet'); return sh ? { rename: !!sh.querySelector('#mlShelfRename'), del: !!sh.querySelector('#mlShelfDelete'), title: sh.querySelector('#mlSheetTitle').textContent } : null; });
      ok('reorder: a custom shelf plate in List view opens options with Rename and Delete', cu && cu.rename && cu.del && cu.title === 'Physics', JSON.stringify(cu));
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      await page.click('.ml-vt button[data-view="shelf"]'); await page.waitForTimeout(250);
      const m2 = await measure(page);
      ok('after moving: still every spine title full and no page overflow', m2.problems.length === 0 && m2.pageOverflow <= 0, JSON.stringify(m2.problems));
      if (SHOTS) await page.screenshot({ path: SHOTS + 'owner-library-shelves-390.png' });
      // Search
      await page.fill('#mlSearch', 'tube'); await page.waitForTimeout(200);
      ok('search filters live across shelves', (await page.$$('.ml-sp')).length === 1);
      if (SHOTS) await page.screenshot({ path: SHOTS + 'owner-library-search-390.png' });
      ok('clear button shows while the search has text', await page.$eval('#mlClear', b => !b.hidden));
      const cb = await page.$eval('#mlClear', b => { const r = b.getBoundingClientRect(); return { w: r.width, h: r.height, label: b.getAttribute('aria-label') }; });
      ok('clear button is a 32-36px touch target labelled Clear search', cb.w >= 32 && cb.h >= 32 && cb.label === 'Clear search', JSON.stringify(cb));
      // the underscore-joined title wraps onto 2+ lines with nothing clipped
      await page.fill('#mlSearch', 'Physics_Module'); await page.waitForTimeout(250);
      const us = await page.evaluate(() => {
        const sp = [...document.querySelectorAll('.ml-sp')].find(x => x.getAttribute('title') === 'Physics_Module_3_Review'); if (!sp) return null;
        const span = sp.querySelector('.ml-ttl span'), rg = document.createRange(); rg.selectNodeContents(span);
        const rects = [...rg.getClientRects()].filter(r => r.width > 0.5 && r.height > 0.5), sr = sp.getBoundingClientRect();
        return { text: span.textContent, wbr: span.querySelectorAll('wbr').length, lines: new Set(rects.map(r => Math.round(r.top))).size,
          inside: rects.every(r => r.left >= sr.left + 2 && r.right <= sr.right - 2), fs: getComputedStyle(span).fontSize };
      });
      ok('Physics_Module_3_Review wraps onto 2+ lines, stays inside its spine, keeps its text', us && us.text === 'Physics_Module_3_Review' && us.wbr === 3 && us.lines >= 2 && us.inside, JSON.stringify(us));
      if (SHOTS) await page.screenshot({ path: SHOTS + 'owner-library-search-clear-390.png' });
      await page.click('#mlClear'); await page.waitForTimeout(250);
      const cl = await page.evaluate(() => ({ value: document.getElementById('mlSearch').value, hidden: document.getElementById('mlClear').hidden, spines: document.querySelectorAll('#myLibrary .ml-sp').length, shelves: document.querySelectorAll('#myLibrary .ml-shelf').length, focus: document.activeElement && document.activeElement.id }));
      ok('clear button clears the search, hides itself, and brings back every deck and shelf', cl.value === '' && cl.hidden && cl.spines === DECKS.length && cl.shelves >= 2, JSON.stringify(cl));
      // Safari's own search cancel button is hidden, so there is only one X
      await page.fill('#mlSearch', 'review'); await page.waitForTimeout(150);
      ok('native search cancel button hidden (only one X)', await page.evaluate(() => { const st = document.getElementById('ml-style'); return !!st && /\.ml-search input::-webkit-search-cancel-button[^{]*\{[^}]*display:none/.test(st.textContent); }));
      await page.click('.ml-vt button[data-view="list"]'); await page.waitForTimeout(200);
      await page.click('#mlClear'); await page.waitForTimeout(200);
      ok('clear button also restores the List view', (await page.$$('#myLibrary .ml-list .deck')).length === DECKS.length && (await page.$eval('#mlSearch', i => i.value)) === '');
      await page.click('.ml-vt button[data-view="shelf"]'); await page.waitForTimeout(200);
      await page.fill('#mlSearch', 'zzzz'); await page.waitForTimeout(150);
      ok('search with no match says so', !!(await page.$('#mlNoMatch')));
      await page.fill('#mlSearch', ''); await page.waitForTimeout(150);
      // List view
      await page.click('.ml-vt button[data-view="list"]'); await page.waitForTimeout(250);
      const lst = await page.evaluate(() => ({ rows: document.querySelectorAll('#myLibrary .ml-list .deck').length, spines: document.querySelectorAll('#myLibrary .ml-sp').length, saved: localStorage.getItem('xraysavvy.library.view'), over: document.documentElement.scrollWidth - innerWidth }));
      ok('List view shows the classic rows for every deck', lst.rows === DECKS.length && lst.spines === 0 && lst.saved === 'list' && lst.over <= 0, JSON.stringify(lst));
      if (SHOTS) await page.screenshot({ path: SHOTS + 'owner-library-list-390.png' });
      await page.fill('#mlSearch', 'pneumo'); await page.waitForTimeout(150);
      ok('search works in List view', (await page.$$('#myLibrary .ml-list .deck')).length === 1);
      await page.fill('#mlSearch', '');
      await page.click('.ml-vt button[data-view="shelf"]'); await page.waitForTimeout(250);
      ok('back to Shelf view', (await page.$$('.ml-sp')).length === DECKS.length);
      // Start Quiz
      await page.tap('.ml-sp[data-deck="t2"]'); await page.waitForTimeout(300);
      await page.click('#mlStart'); await page.waitForTimeout(600);
      const q = await page.evaluate(() => ({ screen: currentScreen, name: document.getElementById('qDeckName').textContent, quiz: !document.getElementById('screen-quiz').classList.contains('hidden'), sheet: !!document.getElementById('mlSheet') }));
      ok('Start Quiz opens the quiz for that deck', q.quiz && !q.sheet && q.name === 'Physics Unit Exam 2: Chapters 3 & 4', JSON.stringify(q));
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
