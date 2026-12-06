// Browser check (WebKit, iPhone size) for: >20 photos in one upload, "Add more photos" on a saved deck, and the "check this answer" flag.
// The AI Worker is faked, so this uses only test data and no AI quota.
//   cd <repo> && python3 -m http.server 8099 &   then   node tools/e2e/photos-flow.js http://localhost:8099/upload.html [--proxy]
const { webkit, devices } = require(process.env.PLAYWRIGHT_CORE || '/usr/local/lib/pnpm/5/node_modules/playwright-core');
const args = process.argv.slice(2);
const URL_ = args.find(a => !a.startsWith('--')) || 'http://localhost:8099/upload.html';
const PROXY = args.includes('--proxy');
const results = [];
const ok = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' :: ' + extra : '')); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const photos = (n, p) => Array.from({ length: n }, (_, i) => ({ name: (p || 'p') + i + '.png', mimeType: 'image/png', buffer: PNG }));
(async () => {
  const b = await webkit.launch();
  const ctx = await b.newContext({ ...devices['iPhone 14'], viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => { errs.push(e.message); console.log('[pageerror]', e.message); });
  page.on('dialog', d => d.accept());
  const calls = { ocr: 0, questions: 0 }; let qSeq = 0;
  await page.route(/workers\.dev/, async route => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Content-Type, Authorization', 'access-control-allow-methods': 'POST, GET, OPTIONS' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (req.method() === 'GET') return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ ok: true, service: 'XRaySavvy quiz worker', model: 'm', keySet: true, actions: ['questions', 'section', 'explain', 'ask', 'ocr', 'projections'] }) });
    const body = JSON.parse(req.postData() || '{}');
    if (body.action === 'ocr') { calls.ocr++; return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ text: 'Handout ' + calls.ocr + '\n- The anode is the positive side.\n- Fact number ' + calls.ocr + ' about radiation protection and dose limits for students.', model: 'm' }) }); }
    calls.questions++;
    const n = Math.min(body.count || 5, 50), qs = [];
    for (let i = 0; i < n; i++) {
      const k = ++qSeq;
      const q = { type: 'mc', question: 'Generated question ' + k + '?', choices: ['Alpha ' + k, 'Beta ' + k, 'Gamma ' + k, 'Delta ' + k], answerIndex: 1, answer: 'Beta ' + k, explanation: 'Because.', sourceHint: 'Photo 1' };
      if (k === 2) { q.answerUncertain = true; q.uncertainReason = 'You got this one wrong and no correction was visible on the exam, so the AI picked the answer. Please double-check it.'; }
      qs.push(q);
    }
    if (!global.__dupSent) { global.__dupSent = true; qs.push({ type: 'mc', question: 'Seed question 1?', choices: ['Anode', 'Cathode', 'Filament', 'Window'], answerIndex: 0, answer: 'Anode' }); } // duplicate of the seeded deck: must be skipped
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ questions: qs, filtered: 0, model: 'm' }) });
  });
  if (PROXY) {
    await page.route(u => /^https?:/.test(u.href) && !/workers\.dev|localhost|127\.0\.0\.1/.test(u.href), async route => {
      try {
        const r = await fetch(route.request().url(), { headers: { 'cache-control': 'no-cache' } });
        const h = {}; r.headers.forEach((v, k) => { if (!/^(content-encoding|content-length|transfer-encoding|connection)$/i.test(k)) h[k] = v; });
        h['access-control-allow-origin'] = '*';
        await route.fulfill({ status: r.status, headers: h, body: Buffer.from(await r.arrayBuffer()) });
      } catch (e) { await route.abort(); }
    });
  }
  await page.goto(URL_, { waitUntil: 'load' });
  await page.waitForTimeout(1500);

  // ---- 1) 25 photos in ONE upload (the old limit was 20) ----
  await page.setInputFiles('#photoInput', photos(25));
  await page.waitForFunction(() => /photos found/.test((document.getElementById('fileInfo') || {}).textContent || ''), null, { timeout: 240000 });
  const info = await page.textContent('#fileInfo');
  ok('25 photos all read in one upload', /25 photos found/.test(info) && calls.ocr === 25, 'ocr calls=' + calls.ocr + ' :: ' + info.slice(0, 120));
  ok('no "only the first N photos" warning for 25', !/Only the first/.test(info));

  // ---- 2) seed a saved cram deck, then Add more photos ----
  await page.evaluate(() => {
    const mk = i => ({ id: 'seedq' + i, type: 'mc', question: 'Seed question ' + i + '?', choices: ['Anode', 'Cathode', 'Filament', 'Window'], answerIndex: 0, answer: 'Anode', explanation: '', stats: { right: 0, wrong: 0 } });
    const deck = { id: 'seeddeck', name: 'Seed photo deck', createdAt: new Date().toISOString(), deckType: 'cram', source: { fileName: 'x.jpg', kind: 'photo', units: 1 }, src: { kind: 'photo', units: 1, unitName: 'photos', parts: ['--- Photo 1 ---\nSeed text about the anode and cathode.'] }, settings: { count: 3, type: 'mix' }, questions: [mk(1), mk(2), mk(3)], missed: [], attempts: [] };
    localStorage.setItem('xraysavvy.decks.v1', JSON.stringify([deck]));
  });
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(1200);
  await page.click('.tabs button[data-tab="decks"]');
  await page.waitForSelector('#addPhotosBtn', { timeout: 10000 });
  ok('My Decks shows "Add more photos" on a cram deck', true);
  const before = calls.ocr;
  const chooser = page.waitForEvent('filechooser');
  await page.click('#addPhotosBtn');
  (await chooser).setFiles(photos(3, 'more'));
  await page.waitForSelector('.shr-sheet input[type=number]', { timeout: 10000 });
  ok('sheet offers a question count (default 6 for 3 photos)', (await page.inputValue('.shr-sheet input[type=number]')) === '6');
  await page.click('.shr-sheet .btn-primary');
  await page.waitForSelector('.shr-msg.ok', { timeout: 120000 });
  const msg = await page.textContent('.shr-sheet');
  ok('3 new photos read and questions added', calls.ocr - before === 3 && /Added \d+ new question/.test(msg), msg.replace(/\s+/g, ' ').slice(0, 220));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('xraysavvy.decks.v1')).find(d => d.id === 'seeddeck'));
  ok('old questions kept, new ones appended, duplicate skipped', saved.questions.length === 3 + 6 && saved.questions.slice(0, 3).every((q, i) => q.id === 'seedq' + (i + 1)) && saved.questions.filter(q => q.question === 'Seed question 1?').length === 1, 'n=' + saved.questions.length);
  ok('deck text got the new photos numbered after the old one', saved.src.parts.length === 4 && /^--- Photo 2 ---/.test(saved.src.parts[1]) && /^--- Photo 4 ---/.test(saved.src.parts[3]), saved.src.parts.map(p => p.slice(0, 15)).join(' | '));
  ok('new questions have ids and stats', saved.questions.slice(3).every(q => q.id && q.stats));

  // ---- 3) review screen: the flagged question + "This answer is right" ----
  await page.click('.shr-sheet .btn-primary');   // "Look over the questions"
  await page.waitForSelector('#screen-review:not(.hidden)', { timeout: 10000 });
  const flagged = await page.locator('#rvList .rv-item .q-check-tag').count();
  ok('review screen marks the AI-unsure answer', flagged === 1, 'flagged=' + flagged);
  ok('review intro says how many to double-check', /1 answer to double-check/.test(await page.textContent('#rvIntro')));
  await page.screenshot({ path: '/tmp/photos-review.png', fullPage: false });
  await page.locator('#rvList .rv-check .btn').click();
  await page.waitForTimeout(500);
  ok('"This answer is right" clears the flag and it stays cleared', (await page.locator('#rvList .q-check-tag').count()) === 0 && !(await page.evaluate(() => JSON.parse(localStorage.getItem('xraysavvy.decks.v1'))[0].questions.some(q => q.answerUncertain))));
  ok('no JS errors', errs.length === 0, errs.join(' | '));
  await b.close();
  const bad = results.filter(x => !x).length;
  console.log(bad ? bad + ' CHECK(S) FAILED' : 'ALL ' + results.length + ' CHECKS PASSED');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
