// Browser check for the "you already made a deck from this file" guard, in WebKit at iPhone size. Test data only; the AI Worker is faked.
//   node tools/e2e/dup-flow.js http://localhost:8099/upload.html [--proxy] [--shots=/dir/]
// Covers: a double-tap starts only one deck; tapping Make again with the same file and settings shows the prompt;
// Cancel leaves one deck; Go to deck opens the existing one; Make another creates a second; a different count or type,
// or a different file, does not prompt. Exits 1 on any failure.
const fs = require('fs');
const { webkit, devices } = require(process.env.PLAYWRIGHT_CORE || '/usr/local/lib/pnpm/5/node_modules/playwright-core');
const fake = require('./fake.js');
const args = process.argv.slice(2);
const opt = n => { const a = args.find(x => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : null; };
const URL_ = args.find(a => !a.startsWith('--')) || 'http://localhost:8099/upload.html';
const SHOTS = opt('shots'), PROXY = args.includes('--proxy');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
const ok = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || !extra ? '' : ' :: ' + extra)); };
(async () => {
  const b = await webkit.launch();
  const ctx = await b.newContext({ ...devices['iPhone 14'], viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => { if (/audio device/i.test(e.message)) return; errs.push(e.message); console.log('[pageerror]', e.message); });
  page.on('dialog', d => d.accept());
  await page.route(/workers\.dev/, async route => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Content-Type, Authorization', 'access-control-allow-methods': 'POST, GET, OPTIONS' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (req.method() === 'GET') return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ ok: true, service: 'XRaySavvy quiz worker', model: 'm', keySet: true, actions: ['quiz', 'section', 'learn', 'short'] }) });
    const body = JSON.parse(req.postData() || '{}');
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ questions: fake.QUESTIONS.slice(0, Math.min(body.count || 10, fake.QUESTIONS.length)), filtered: 0, model: 'm' }) });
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
  const shot = async n => { if (SHOTS) { await page.waitForTimeout(250); await page.screenshot({ path: SHOTS + n + '.png' }); } };
  const decks = () => page.evaluate(() => JSON.parse(localStorage.getItem('xraysavvy.decks.v1') || '[]'));
  const nDecks = async () => (await decks()).length;
  const uploadTab = () => page.locator('.tabs button[data-tab="upload"]');
  const setupFile = async (name, text) => {
    await page.setInputFiles('#fileInput', { name, mimeType: 'text/plain', buffer: Buffer.from(text) });
    await page.waitForSelector('#cramBtn', { state: 'visible', timeout: 60000 });
    await page.click('#cramBtn');
  };
  const pickCount = async v => { await page.click('#countChips .chip[data-v="' + v + '"]'); };
  const waitReview = () => page.waitForSelector('#screen-review:not(.hidden)', { timeout: 30000 });

  await page.goto(URL_, { waitUntil: 'load' }); await page.waitForTimeout(1200);
  await setupFile('Test notes.txt', fake.TEXT);
  await pickCount('10');
  await page.waitForSelector('#genBtn', { state: 'visible' });
  ok('Make button is enabled before the first tap', await page.evaluate(() => { const b = document.getElementById('genBtn'); return !b.disabled && /Make 10/.test(b.textContent); }));

  // ---- double-tap: both clicks in the same turn, before any await in the handler can finish ----
  const taps = await page.evaluate(() => {
    const b = document.getElementById('genBtn');
    let started = 0;
    const orig = b.onclick;
    b.click();
    const disabledAfterFirst = b.disabled;
    b.click();
    return { disabledAfterFirst, disabledNow: b.disabled, busy: window.genBusy === true || b.disabled };
  });
  ok('the first tap disables the button immediately (before any network wait)', taps.disabledAfterFirst === true, JSON.stringify(taps));
  await waitReview();
  ok('a double-tap starts only one deck', (await nDecks()) === 1, 'n=' + (await nDecks()));
  ok('the first make does not show the already-made prompt', (await page.locator('#dupCram').count()) === 0);

  // ---- same file + same settings: prompt ----
  await uploadTab().click();
  await page.waitForSelector('#screen-upload:not(.hidden)');
  await page.waitForTimeout(400);
  await page.waitForFunction(() => { const b = document.getElementById('genBtn'); return b && !b.disabled; });
  await page.click('#genBtn');
  await page.waitForSelector('#dupCram', { timeout: 5000 });
  ok('tapping Make again with the same file and settings shows the prompt', /You already made a deck from this file/.test(await page.textContent('#dupCramMsg')));
  ok('the prompt has Make another, Go to deck, and Cancel', (await page.locator('#dupMakeBtn').count()) === 1 && (await page.locator('#dupGoBtn').count()) === 1 && (await page.locator('#dupCancelBtn').count()) === 1);
  await shot('08-duplicate-prompt');

  await page.click('#dupCancelBtn');
  await page.waitForSelector('#dupCram', { state: 'detached' });
  ok('Cancel closes the prompt and does not make a second deck', (await nDecks()) === 1 && (await page.locator('#dupCram').count()) === 0);
  ok('the Make button is usable again after Cancel', await page.evaluate(() => !document.getElementById('genBtn').disabled));

  await page.click('#genBtn');
  await page.waitForSelector('#dupCram');
  await page.click('#dupGoBtn');
  await page.waitForSelector('#screen-review:not(.hidden)', { timeout: 5000 });
  ok('Go to deck opens the existing deck (review) and still only one deck exists', (await nDecks()) === 1 && /Test notes/.test(await page.textContent('#rvTitle') + (await page.textContent('#rvIntro') || '') + (await page.locator('#screen-review').textContent())));

  await uploadTab().click();
  await page.waitForSelector('#genBtn');
  await page.waitForFunction(() => !document.getElementById('genBtn').disabled);
  await page.click('#genBtn');
  await page.waitForSelector('#dupCram');
  await page.click('#dupMakeBtn');
  await waitReview();
  ok('Make another creates a second deck and does not leave the prompt open', (await nDecks()) === 2 && (await page.locator('#dupCram').count()) === 0, 'n=' + (await nDecks()));

  // ---- same file, different count: no prompt ----
  await uploadTab().click();
  await page.waitForFunction(() => !document.getElementById('genBtn').disabled);
  await pickCount('25');
  await page.click('#genBtn');
  const appeared25 = await page.waitForSelector('#dupCram', { timeout: 1500 }).then(() => true).catch(() => false);
  if (appeared25) await page.click('#dupCancelBtn');
  ok('changing the question count does not show the prompt', !appeared25);
  if (!appeared25) {
    await waitReview();
    ok('a different count makes a new deck (3 total)', (await nDecks()) === 3, 'n=' + (await nDecks()));
  }

  // ---- same file, different type: no prompt ----
  await uploadTab().click();
  await page.waitForFunction(() => !document.getElementById('genBtn').disabled);
  await pickCount('10');   // back to 10, but switch type
  await page.click('#typeChips .chip[data-v="mc"]');
  await page.click('#genBtn');
  const appearedMc = await page.waitForSelector('#dupCram', { timeout: 1500 }).then(() => true).catch(() => false);
  if (appearedMc) await page.click('#dupCancelBtn');
  ok('changing the question type does not show the prompt', !appearedMc);
  if (!appearedMc) {
    await waitReview();
    ok('a different type makes a new deck', (await nDecks()) === 4, 'n=' + (await nDecks()));
  }

  // ---- a different file: no prompt ----
  await uploadTab().click();
  const other = fake.TEXT.replace(/gray/gi, 'GRAY').replace(/ALARA/g, 'ALARA (as low as reasonably achievable)') + '\nThe half-value layer is the thickness of a material that cuts beam intensity in half.\n';
  await setupFile('Other notes.txt', other);
  await pickCount('10');
  await page.waitForFunction(() => !document.getElementById('genBtn').disabled);
  await page.click('#genBtn');
  const appearedFile = await page.waitForSelector('#dupCram', { timeout: 1500 }).then(() => true).catch(() => false);
  if (appearedFile) await page.click('#dupCancelBtn');
  ok('loading a different file does not show the prompt', !appearedFile);
  if (!appearedFile) {
    await waitReview();
    ok('a different file makes a new deck', (await nDecks()) === 5, 'n=' + (await nDecks()));
  }

  ok('no JS errors', errs.length === 0, errs.join(' | '));
  await b.close();
  const bad = results.filter(x => !x).length;
  console.log(bad ? bad + ' CHECK(S) FAILED' : 'ALL ' + results.length + ' CHECKS PASSED');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
