// Browser check for the question-editing feature, in WebKit (the engine iPhone Safari uses) at iPhone size. Test data only.
//   node tools/e2e/edit-flow.js [pageUrl] [--shots=/dir/prefix-] [--file=/path/notes.pdf] [--proxy] [--stale]
//   --proxy : fetch https resources in node and hand them to the page (for boxes whose WebKit has no TLS stack)
//   --stale : serve the page as an OLD build first and check that the page refreshes itself once
// Needs playwright-core (PLAYWRIGHT_CORE env var or the default path below) with `webkit` installed. Exits 1 on any failure.
const fs = require('fs'), path = require('path');
const { webkit, devices } = require(process.env.PLAYWRIGHT_CORE || '/usr/local/lib/pnpm/5/node_modules/playwright-core');
const fake = require('./fake.js');
const args = process.argv.slice(2);
const opt = n => { const a = args.find(x => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : null; };
const URL_ = args.find(a => !a.startsWith('--')) || 'https://xraysavvy.com/upload.html';
const SHOTS = opt('shots'), FILE = opt('file'), PROXY = args.includes('--proxy'), STALE = args.includes('--stale');
const results = [];
const ok = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' :: ' + extra : '')); };
(async () => {
  const b = await webkit.launch();
  const ctx = await b.newContext({ ...devices['iPhone 14'], viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => { errs.push(e.message); console.log('[pageerror]', e.message); });
  page.on('dialog', d => d.accept());
  await page.route(/workers\.dev/, async route => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Content-Type, Authorization', 'access-control-allow-methods': 'POST, GET, OPTIONS' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (req.method() === 'GET') return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ ok: true, service: 'XRaySavvy quiz worker', model: 'm', keySet: true, actions: ['quiz', 'section', 'learn', 'short'] }) });
    const body = JSON.parse(req.postData() || '{}');
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ questions: fake.QUESTIONS.slice(0, Math.min(body.count || 10, fake.QUESTIONS.length)), filtered: 0, model: 'm' }) });
  });
  const pageHref = new URL(URL_);
  let servedStale = 0;
  if (PROXY || STALE) {
    await page.route(u => /^https?:/.test(u.href) && !/workers\.dev/.test(u.href), async route => {
      const req = route.request(), u = new URL(req.url());
      try {
        const r = await fetch(req.url(), { headers: { 'cache-control': 'no-cache' } });
        let buf = Buffer.from(await r.arrayBuffer());
        const isPage = u.pathname === pageHref.pathname && u.origin === pageHref.origin;
        if (STALE && isPage && !u.searchParams.has('_') && !u.searchParams.has('b')) { servedStale++; buf = Buffer.from(buf.toString('utf8').replace(/<!-- build:\w+ -->/, '<!-- build:19990101a -->')); }
        const h = {}; r.headers.forEach((v, k) => { if (!/^(content-encoding|content-length|transfer-encoding|connection)$/i.test(k)) h[k] = v; });
        h['access-control-allow-origin'] = '*';
        await route.fulfill({ status: r.status, headers: h, body: buf });
      } catch (e) { await route.abort(); }
    });
  }
  await page.goto(URL_, { waitUntil: 'load' });
  await page.waitForTimeout(STALE ? 3000 : 1500);
  if (STALE) {
    ok('stale page was served first', servedStale >= 1);
    ok('stale page refreshed itself onto ?b=<build>', /[?&]b=\w+/.test(page.url()), page.url());
    const mine = await page.evaluate(() => { const w = document.createTreeWalker(document, 128); let m; while (w.nextNode()) if ((m = /build:(\w+)/.exec(w.currentNode.nodeValue))) return m[1]; });
    ok('page now runs the real build, not the stale one', mine && mine !== '19990101a', mine);
  }
  ok('deck-edit.js initialised (window.DeckEdit)', await page.evaluate(() => typeof window.DeckEdit === 'object'));
  await page.setInputFiles('#fileInput', FILE || { name: 'Test notes.txt', mimeType: 'text/plain', buffer: Buffer.from(fake.TEXT) });
  await page.waitForSelector('#cramBtn', { state: 'visible', timeout: 60000 });
  await page.click('#cramBtn');
  await page.click('#countChips .chip[data-v="10"]');
  await page.waitForSelector('#genBtn', { state: 'visible' });
  await page.click('#genBtn');
  let review = true;
  try { await page.waitForSelector('#screen-review:not(.hidden)', { timeout: 30000 }); } catch (e) { review = false; }
  ok('Review screen appears after Cram-only generation', review);
  if (review) {
    await page.waitForTimeout(500);
    if (SHOTS) await page.screenshot({ path: SHOTS + 'review.png' });
    await page.click('#rvGoTop');
  }
  await page.waitForSelector('#screen-quiz:not(.hidden)', { timeout: 30000 });
  await page.waitForTimeout(500);
  const editBtn = () => page.evaluate(() => { const e = document.getElementById('qEditBtn'); if (!e) return null; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { shown: !e.classList.contains('hidden') && cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0, w: Math.round(r.width), h: Math.round(r.height), inView: r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth + 1 }; });
  let e1 = await editBtn();
  ok('Edit button shows in the quiz (classic look), >=44px', e1 && e1.shown && e1.w >= 44 && e1.h >= 44 && e1.inView, JSON.stringify(e1));
  if (SHOTS) await page.screenshot({ path: SHOTS + 'quiz-classic.png' });
  // Study Zen look: the same quiz card with the Study Zen classes switched on (the real feature needs the owner account)
  await page.evaluate(() => { document.body.classList.add('cozy-on'); document.getElementById('screen-quiz').classList.add('cz-view'); });
  await page.waitForTimeout(400);
  let e2 = await editBtn();
  ok('Edit button shows in the quiz (Study Zen look), >=44px', e2 && e2.shown && e2.w >= 44 && e2.h >= 44 && e2.inView, JSON.stringify(e2));
  if (SHOTS) await page.screenshot({ path: SHOTS + 'quiz-zen.png' });
  await page.evaluate(() => { document.body.classList.remove('cozy-on'); document.getElementById('screen-quiz').classList.remove('cz-view'); });
  // open the editor from the quiz
  await page.click('#qEditBtn');
  await page.waitForSelector('.qe-sheet', { timeout: 5000 });
  ok('Edit button opens the editor sheet', true);
  if (SHOTS) await page.screenshot({ path: SHOTS + 'editor.png' });
  await page.locator('.qe-foot .btn-secondary').click();
  // back to the "Study this deck" panel
  await page.click('#quizModesBtn');
  await page.waitForSelector('#screen-upload.deckctx', { timeout: 10000 });
  await page.waitForTimeout(400);
  const names = await page.evaluate(() => Array.from(document.querySelectorAll('#ctxExtras button')).map(x => x.textContent.trim()));
  ok('"Study this deck" panel has an Edit questions button', names.some(n => /Edit questions/.test(n)), JSON.stringify(names));
  if (SHOTS) await page.screenshot({ path: SHOTS + 'study-panel.png' });
  await page.locator('#ctxExtras button', { hasText: 'Edit questions' }).first().click();
  await page.waitForSelector('#screen-review:not(.hidden)', { timeout: 10000 });
  ok('panel button opens the question list', (await page.locator('#rvList .rv-item').count()) >= 5);
  await page.click('#rvGoTop');
  await page.waitForSelector('#screen-upload.deckctx', { timeout: 10000 });
  ok('Done returns to the Study this deck panel', true);
  ok('no JS errors', errs.length === 0, errs.join(' | '));
  await b.close();
  const bad = results.filter(x => !x).length;
  console.log(bad ? bad + ' CHECK(S) FAILED' : 'ALL ' + results.length + ' CHECKS PASSED');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
