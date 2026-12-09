// Browser check for "add your own question", in WebKit (iPhone Safari's engine) at iPhone size. Test data only; the AI Worker is faked.
//   cd <repo> && python3 -m http.server 8099 &   then   node tools/e2e/addq-flow.js http://localhost:8099/upload.html [--proxy] [--shots=/dir/]
// Covers: add row in the review/editor list, blank card + validation, saved question + "Added by you" tag, survives the filter and a reload,
// "+ answer" / remove / True-False, the + button in the quiz (classic + Study Zen look) opening the add sheet without resetting the quiz,
// the top add row on long decks, and the flag going into share snapshots. Exits 1 on any failure.
const fs = require('fs');
const { webkit, devices } = require(process.env.PLAYWRIGHT_CORE || '/usr/local/lib/pnpm/5/node_modules/playwright-core');
const fake = require('./fake.js');
const IDB = require('./idb.js');
const args = process.argv.slice(2);
const opt = n => { const a = args.find(x => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : null; };
const URL_ = args.find(a => !a.startsWith('--')) || 'http://localhost:8099/upload.html';
const SHOTS = opt('shots'), PROXY = args.includes('--proxy');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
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
  const shot = async n => { await page.waitForSelector('.qa-toast', { state: 'detached', timeout: 5000 }).catch(() => {}); if (SHOTS) await page.screenshot({ path: SHOTS + n + '.png' }); };
  const decks = () => IDB.readDecks(page);
  const cramDeck = async () => (await decks()).find(d => d.questions && d.questions.length) || null;
  const card = () => page.locator('.rv-addcard');
  const fill = async (root, o) => {
    if (o.q != null) await root.locator('textarea[aria-label="Question text"]').fill(o.q);
    for (let i = 0; i < (o.a || []).length; i++) if (o.a[i] != null) await root.locator('textarea[aria-label="Answer ' + (i + 1) + '"]').fill(o.a[i]);
    if (o.correct) {   // the correct-answer marks are checkboxes now (2+ = select all that apply): mark exactly this one
      const boxes = root.locator('.qe-chrow input[type=checkbox]');
      for (let k = 0; k < await boxes.count(); k++) await boxes.nth(k).setChecked(k + 1 === o.correct);
    }
    if (o.ex != null) await root.locator('textarea[aria-label="Explanation (optional)"]').fill(o.ex);
  };
  const errText = async root => (await root.locator('.qe-err:not(.hidden)').count()) ? (await root.locator('.qe-err:not(.hidden)').first().textContent()) : '';

  await page.goto(URL_, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  ok('deck-edit.js has addQuestion', await page.evaluate(() => typeof window.DeckEdit.addQuestion === 'function'));

  // ---- make a 10-question cram, land on the review screen ----
  await page.setInputFiles('#fileInput', { name: 'Test notes.txt', mimeType: 'text/plain', buffer: Buffer.from(fake.TEXT) });
  await page.waitForSelector('#cramBtn', { state: 'visible', timeout: 60000 });
  await page.click('#cramBtn');
  await page.click('#countChips .chip[data-v="10"]');
  await page.waitForSelector('#genBtn', { state: 'visible' });
  await page.click('#genBtn');
  await page.waitForSelector('#screen-review:not(.hidden)', { timeout: 30000 });
  await page.waitForTimeout(500);
  const n0 = await page.locator('#rvList .rv-item').count();
  ok('review lists the generated questions', n0 >= 5, 'n=' + n0);
  ok('slim "＋ Add a question" row at the bottom of the list', (await page.locator('#rvAddBottom .rv-addrow').count()) === 1);
  ok('no top add row on a deck of 10 or fewer', n0 > 10 || (await page.locator('#rvAddTop .rv-addrow').count()) === 0);
  const rowBox = await page.locator('#rvAddBottom .rv-addrow').boundingBox();
  ok('add row is slim but tappable (44px tall, fits 390px)', rowBox && rowBox.height >= 44 && rowBox.height <= 52 && rowBox.x >= 0 && rowBox.x + rowBox.width <= 390, JSON.stringify(rowBox));
  await page.addStyleTag({ content: '.rv-item{content-visibility:visible!important}' });   // screenshots only: WebKit paints lazy cards late
  for (let i = 0; i < 2; i++) { await page.evaluate(() => document.querySelector('#rvAddBottom .rv-addrow').scrollIntoView({ block: 'center' })); await page.waitForTimeout(400); }
  await shot('01-add-question-row');

  // ---- open the blank card, check validation ----
  await page.click('#rvAddBottom .rv-addrow');
  await page.waitForSelector('.rv-addcard', { timeout: 5000 });
  ok('tapping the row opens a blank card inline (question + 4 answers + explanation)', (await card().locator('textarea').count()) === 6 && (await card().locator('input[type=checkbox]').count()) === 4);
  ok('the row itself is replaced by the card', !(await page.locator('#rvAddBottom .rv-addrow').isVisible()));
  await page.waitForFunction(() => document.getElementById('screen-review').classList.contains('rv-form-open'));
  await page.evaluate(() => { const f = document.querySelector('.rv-addcard .qa-foot'); if (f) f.scrollIntoView({ block: 'end' }); });
  await page.waitForTimeout(400);
  const vis = await page.evaluate(() => {
    const foot = document.querySelector('.rv-addcard .qa-foot');
    const save = foot && foot.querySelector('.btn-primary');
    const cancel = foot && foot.querySelector('.btn-secondary');
    const bar = document.querySelector('.rv-bar');
    const cs = bar && getComputedStyle(bar);
    const box = el => { const r = el.getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) }; };
    return { formOpen: document.getElementById('screen-review').classList.contains('rv-form-open'), barDisplay: cs && cs.display, save: save && box(save), cancel: cancel && box(cancel), vh: innerHeight, vw: innerWidth };
  });
  ok('sticky start/Done bar is hidden while the add form is open', vis.formOpen && vis.barDisplay === 'none', JSON.stringify(vis));
  const fully = b => b && b.h >= 44 && b.t >= 0 && b.b <= vis.vh && b.l >= 0 && b.r <= vis.vw + 1;
  ok('Save and Cancel are fully on screen, not covered by the sticky bar', fully(vis.save) && fully(vis.cancel), JSON.stringify(vis));
  await shot('02-add-form-open');
  await shot('10-add-form-save-visible');
  const countNow = () => page.locator('#rvList .rv-item').count();
  await card().locator('.qa-foot .btn-primary').click();
  ok('blank form is refused: "write the question"', /question/i.test(await errText(card())) && (await countNow()) === n0, await errText(card()));
  await shot('08-validation-error');
  await fill(card(), { q: 'Which unit measures absorbed dose?', a: ['Gray', '', '', ''] });
  await card().locator('.qa-foot .btn-primary').click();
  ok('only one answer is refused', /at least 2/i.test(await errText(card())) && (await countNow()) === n0, await errText(card()));
  await fill(card(), { a: ['Gray', 'Sievert'] });
  await card().locator('.qa-foot .btn-primary').click();
  ok('no correct answer chosen is refused', /circle|correct/i.test(await errText(card())) && (await countNow()) === n0, await errText(card()));
  await fill(card(), { correct: 3 });
  await card().locator('.qa-foot .btn-primary').click();
  ok('marking a blank answer as correct is refused', /empty/i.test(await errText(card())) && (await countNow()) === n0, await errText(card()));
  ok('nothing was stored by the refused saves', ((await cramDeck()).questions || []).every(q => !q.addedByUser));

  // + answer / remove / True-False
  for (let i = 0; i < 4; i++) { const a = card().locator('.qa-links button', { hasText: 'answer' }); if (await a.isEnabled()) await a.click(); }
  ok('"＋ answer" goes up to 6 answers and then stops', (await card().locator('input[type=checkbox]').count()) === 6 && !(await card().locator('.qa-links button', { hasText: 'answer' }).isEnabled()));
  await card().locator('.qa-x').nth(5).click(); await card().locator('.qa-x').nth(4).click();
  ok('empty answers can be removed (down to 4 again)', (await card().locator('input[type=checkbox]').count()) === 4);
  await fill(card(), { correct: 1 });
  await card().locator('.qa-foot .btn-primary').click();
  await page.waitForTimeout(500);
  ok('valid form saves: new card is at the END of the list with the "Added by you" tag', (await countNow()) === n0 + 1 && /Added by you/.test(await page.locator('#rvList .rv-item').last().textContent()));
  ok('the blank card closes and the add row is back', (await card().count()) === 0 && (await page.locator('#rvAddBottom .rv-addrow').isVisible()));
  ok('sticky start button returns after the form closes', await page.evaluate(() => {
    const bar = document.querySelector('.rv-bar'), cs = getComputedStyle(bar);
    return !document.getElementById('screen-review').classList.contains('rv-form-open') && cs.display !== 'none' && bar.getBoundingClientRect().height > 0;
  }));
  await page.waitForTimeout(700);
  await shot('03-added-by-you-tag');
  let d = await cramDeck(); let aq = d.questions[d.questions.length - 1];
  ok('stored in the deck as MC with addedByUser, answer index mapped, empty answers dropped', aq.addedByUser === true && aq.type === 'mc' && aq.question === 'Which unit measures absorbed dose?' && aq.choices.length === 2 && aq.answerIndex === 0 && aq.answer === 'Gray' && !aq.original, JSON.stringify(aq));
  ok('deck marked changed for account sync (_mod)', !!d._mod);

  // ---- True/False + a question the AI filters would drop (mentions a slide and a page) ----
  await page.click('#rvAddBottom .rv-addrow');
  await page.locator('.qa-links button', { hasText: 'True / False' }).click();
  ok('True / False fills two answers', (await card().locator('input[type=checkbox]').count()) === 2 && (await card().locator('textarea[aria-label="Answer 2"]').inputValue()) === 'False');
  await fill(card(), { q: 'On page 5 of the slide deck, the anode is the positive side.', correct: 1, ex: 'Anode = positive.' });
  await card().locator('.qa-foot .btn-primary').click();
  await page.waitForTimeout(400);
  ok('true/false question added', (await countNow()) === n0 + 2);
  d = await cramDeck(); const trap = d.questions[d.questions.length - 1];
  ok('the page/slide question was kept (the filter would have dropped it)', trap.addedByUser && trap.question.startsWith('On page 5') && trap.choices.join() === 'True,False' && !(d.removedVisual || []).length, 'removedVisual=' + (d.removedVisual || []).length);
  ok('long deck (>10) now also has a top add row', (n0 + 2 <= 10) || (await page.locator('#rvAddTop .rv-addrow').count()) === 1);
  ok('(sanity) without the flag the filter really would drop that page/slide question', await page.evaluate(q => !!QuestionFilter.reason(Object.assign({}, q, { addedByUser: false }), true), trap), trap.question);
  const filtered = await page.evaluate(() => { const q = { id: 't', type: 'mc', question: 'See the slide on page 3', choices: ['a', 'b'], answerIndex: 0, answer: 'a', requiresVisual: true }; return [QuestionFilter.reason(q), QuestionFilter.reason(Object.assign({ addedByUser: true }, q))]; });
  ok('QuestionFilter drops an ordinary slide question but not an added one', filtered[0] && filtered[1] === '', JSON.stringify(filtered));

  // ---- start the quiz; the + button ----
  await page.click('#rvGoTop');
  await page.waitForSelector('#screen-quiz:not(.hidden)', { timeout: 30000 });
  await page.waitForTimeout(500);
  const btn = id => page.evaluate(id => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { shown: !e.classList.contains('hidden') && cs.display !== 'none' && r.width > 0, w: Math.round(r.width), h: Math.round(r.height), inView: r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth + 1 && r.left >= 0 }; }, id);
  const progress = () => page.textContent('#qProgress');
  const qBefore = await page.textContent('#qText'), pBefore = await progress();
  const total0 = Number(/of (\d+)/.exec(pBefore)[1]);
  const b1 = await btn('qAddBtn'), e1 = await btn('qEditBtn');
  ok('＋ button shows in the quiz next to Edit (classic look), tappable and on screen', b1 && b1.shown && b1.w >= 36 && b1.h >= 44 && b1.inView && e1.shown, JSON.stringify([b1, e1]));
  await shot('04-quiz-classic-plus-button');
  await page.click('#qAddBtn');
  await page.waitForSelector('.qe-sheet', { timeout: 5000 });
  ok('＋ opens the compact add sheet (classic)', (await page.locator('.qe-sheet').locator('input[type=checkbox]').count()) === 4 && /Add a question/.test(await page.locator('.qe-sheet .qe-head').textContent()));
  const sb = await page.locator('.qe-sheet').boundingBox();
  ok('sheet fits the 390px screen', sb && sb.width <= 390 && sb.x >= 0 && sb.y >= 0 && sb.y + sb.height <= 844, JSON.stringify(sb));
  const sheet = page.locator('.qe-sheet');
  await fill(sheet, { q: 'Quiz-time question: what is the unit of exposure?', a: ['Roentgen', 'Gray'] });
  await shot('05-quiz-classic-add-sheet');
  await sheet.locator('.qe-foot .btn-primary').click();
  ok('sheet refuses a form with no correct answer (stays open)', (await page.locator('.qe-sheet').count()) === 1 && /circle|correct/i.test(await errText(sheet)), await errText(sheet));
  await fill(sheet, { correct: 1 });
  await sheet.locator('.qe-foot .btn-primary').click();
  await page.waitForTimeout(500);
  ok('sheet closes after saving', (await page.locator('.qe-sheet').count()) === 0);
  ok('quiz was not reset: same question on screen, progress kept', (await page.textContent('#qText')) === qBefore && /^Question 1 /.test(await progress()), await progress());
  ok('the new question joins this run (total +1)', Number(/of (\d+)/.exec(await progress())[1]) === total0 + 1, await progress());
  d = await cramDeck();
  ok('it was appended to the END of the saved deck', d.questions[d.questions.length - 1].question.startsWith('Quiz-time question') && d.questions[d.questions.length - 1].addedByUser === true);

  // Study Zen look
  await page.evaluate(() => { document.body.classList.add('cozy-on'); document.getElementById('screen-quiz').classList.add('cz-view'); });
  await page.waitForTimeout(400);
  const b2 = await btn('qAddBtn');
  ok('＋ button shows in the quiz (Study Zen look)', b2 && b2.shown && b2.w >= 36 && b2.h >= 44 && b2.inView, JSON.stringify(b2));
  await shot('06-quiz-zen-plus-button');
  await page.click('#qAddBtn');
  await page.waitForSelector('.qe-sheet', { timeout: 5000 });
  ok('＋ opens the add sheet (Study Zen look)', (await page.locator('.qe-sheet input[type=checkbox]').count()) === 4);
  await shot('07-quiz-zen-add-sheet');
  await page.locator('.qe-sheet .qe-foot .btn-secondary').click();
  ok('Cancel closes the sheet and adds nothing', (await page.locator('.qe-sheet').count()) === 0 && (await cramDeck()).questions.length === d.questions.length);
  await page.evaluate(() => { document.body.classList.remove('cozy-on'); document.getElementById('screen-quiz').classList.remove('cz-view'); });

  // ---- reload: persistence + filter survival + Edit questions in My Decks ----
  const total = d.questions.length;
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1500);
  d = await cramDeck();
  ok('after reload all added questions are still in the deck (the load-time filter clean kept them)', d.questions.length === total && d.questions.filter(q => q.addedByUser).length === 3 && !(d.removedVisual || []).length, 'n=' + d.questions.length);
  await page.click('.tabs button[data-tab="decks"]');
  await page.locator('.deck .btn.ed', { hasText: 'Edit questions' }).first().click();
  await page.waitForSelector('#screen-review:not(.hidden)', { timeout: 10000 });
  const tags = await page.locator('#rvList .q-added-tag').count();
  ok('Edit questions (My Decks) shows the "Added by you" tags after reload', tags === 3, 'tags=' + tags);
  ok('long deck: add row at the top AND bottom', (await page.locator('#rvAddTop .rv-addrow').count()) === 1 && (await page.locator('#rvAddBottom .rv-addrow').count()) === 1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  await shot('09-top-add-row-long-deck');
  // add from the TOP row: still lands at the end
  await page.click('#rvAddTop .rv-addrow');
  await fill(page.locator('#rvAddTop .rv-addcard'), { q: 'Added from the top row?', a: ['Yes', 'No'], correct: 1 });
  await page.locator('#rvAddTop .rv-addcard .qa-foot .btn-primary').click();
  await page.waitForTimeout(500);
  ok('adding from the top row appends at the end', /Added from the top row/.test(await page.locator('#rvList .rv-item').last().textContent()) && (await page.locator('#rvList .q-added-tag').count()) === 4, (await errText(page.locator('#rvAddTop'))) + ' | last=' + (await page.locator('#rvList .rv-item').last().textContent()).slice(0, 80));
  // edit + delete an added question with the existing tools
  await page.locator('#rvList .rv-item').last().locator('.rv-actions .btn-secondary').click();
  await page.waitForSelector('.qe-sheet');
  ok('an added question opens in the normal editor with no "restore original" link', (await page.locator('.qe-sheet .qe-link', { hasText: 'Restore' }).count()) === 0);
  await page.locator('.qe-sheet textarea[aria-label="Question text"]').fill('Edited my own question?');
  await page.locator('.qe-sheet .qe-foot .btn-primary').click();
  await page.waitForTimeout(400);
  ok('edit keeps the tag and saves', /Edited my own question/.test(await page.locator('#rvList .rv-item').last().textContent()) && /Added by you/.test(await page.locator('#rvList .rv-item').last().textContent()));
  await page.locator('#rvList .rv-item').last().locator('.rv-actions .btn-danger').click();
  await page.locator('.qe-confirm-actions .btn-danger').click();
  await page.waitForTimeout(400);
  d = await cramDeck();
  ok('delete removes it (kept in removedByUser)', d.questions.length === total && (d.removedByUser || []).some(q => /Edited my own/.test(q.question)));

  // ---- share snapshot + viewer keep the flag ----
  const sh = await page.evaluate(() => {
    const a = shareQ({ type: 'mc', question: 'Q', choices: ['a', 'b'], answerIndex: 0, answer: 'a', addedByUser: true });
    const n = shareQ({ type: 'mc', question: 'Q', choices: ['a', 'b'], answerIndex: 0, answer: 'a' });
    return { a: a.addedByUser, n: n.addedByUser };
  });
  ok('share snapshot carries addedByUser only on the student\'s own questions', sh.a === true && sh.n === undefined, JSON.stringify(sh));
  ok('no JS errors', errs.length === 0, errs.join(' | '));
  await b.close();
  const bad = results.filter(x => !x).length;
  console.log(bad ? bad + ' CHECK(S) FAILED' : 'ALL ' + results.length + ' CHECKS PASSED');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
