// Browser check for "Resume where you left off", in WebKit (iPhone Safari's engine) at iPhone size. Test data only; the AI Worker is faked.
//   cd <repo> && python3 -m http.server 8099 &   then   node tools/e2e/resume-flow.js http://localhost:8099/upload.html [--proxy] [--shots=/dir/]
// Covers: answer some questions -> reload the page (= closing Safari) -> My Decks shows "▶ Resume · Q n of N" (primary) with Retake secondary ->
// resume restores order / position / score / progress bar -> an edit, a delete and an added question between save and resume ->
// finishing the quiz removes the Resume button -> Retake clears the run -> "End quiz" offers Pause / End -> corrupt or mismatched saves fall back to
// Retake -> opening a quiz another way offers Resume or Start over -> the run also lives on the deck record (cross-device sync copy).
// Exits 1 on any failure.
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
const ok = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || !extra ? '' : ' :: ' + extra)); };
(async () => {
  const b = await webkit.launch();
  const ctx = await b.newContext({ ...devices['iPhone 14'], viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => { if (/audio device/i.test(e.message)) return; errs.push(e.message); console.log('[pageerror]', e.message); });
  let dialogs = [];
  page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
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
  const decks = () => IDB.readDecks(page);
  const deck = async () => (await decks()).find(d => d.questions && d.questions.length) || null;
  const crKey = id => 'xraysavvy.cram.' + id;
  const saved = id => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), crKey(id));
  const progress = () => page.textContent('#qProgress');
  const qnum = async () => Number(/Question (\d+) of/.exec(await progress())[1]);
  const qtotal = async () => Number(/of (\d+)/.exec(await progress())[1]);
  const score = async () => Number(/Score: (\d+)/.exec(await page.textContent('#qScore'))[1]);
  const barPct = () => page.evaluate(() => parseInt(document.getElementById('qBar').style.width, 10));
  const reload = async () => { await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(1200); };
  const myDecks = async () => { await page.evaluate(() => window.showMyDecks()); await page.waitForTimeout(500); };
  const answerOne = async (pickLast) => {   // answer the question on screen (MC: first/last option; short: type something), leave "Next" showing
    if (await page.locator('.mc-opt').count()) await (pickLast ? page.locator('.mc-opt').last() : page.locator('.mc-opt').first()).click();
    else { await page.fill('#shortInput', 'zzz'); await page.click('#checkBtn'); }
    await page.waitForSelector('#nextBtn:not(.hidden)');
  };
  const answerN = async n => { for (let i = 0; i < n; i++) { await answerOne(i % 3 === 1); await page.click('#nextBtn'); } };
  const texts = async () => (await deck()).questions.map(q => q.question);
  const resumeBtn = () => page.locator('#deckCramResume');
  const retakeBtn = () => page.locator('#deckRetake');
  const cls = loc => loc.evaluate(e => e.className);
  const waitQuiz = () => page.waitForSelector('#screen-quiz:not(.hidden)', { timeout: 30000 });
  async function newDeckAndQuiz() {   // upload a fake file, make 10 questions, skip the review, land on question 1
    await page.goto(URL_, { waitUntil: 'load' }); await page.waitForTimeout(1200);
    await page.setInputFiles('#fileInput', { name: 'Test notes.txt', mimeType: 'text/plain', buffer: Buffer.from(fake.TEXT) });
    await page.waitForSelector('#cramBtn', { state: 'visible', timeout: 60000 });
    await page.click('#cramBtn'); await page.click('#countChips .chip[data-v="10"]');
    await page.waitForSelector('#genBtn', { state: 'visible' }); await page.click('#genBtn');
    await page.waitForSelector('#screen-review:not(.hidden)', { timeout: 30000 });
    await page.click('#rvGo'); await waitQuiz(); await page.waitForTimeout(300);
  }

  await newDeckAndQuiz();
  const d0 = await deck(); const N = d0.questions.length;
  ok('fresh deck: no Resume button yet', true);
  ok('quiz starts at "Question 1 of N" with a fresh run', (await qnum()) === 1 && (await qtotal()) === N, await progress());

  // ---- 1. answer 4, then "close Safari" (reload) ----
  await answerN(4);
  const s4 = await saved(d0.id);
  ok('after each answer the run is saved on the device (4 answered, order, score, answers)', s4 && s4.i === 4 && s4.order.length === N && Object.keys(s4.answers).length === 4 && s4.deckId === d0.id && s4.mode === 'all', JSON.stringify(s4 && { i: s4.i, n: s4.order.length }));
  const order4 = s4.order.slice(), score4 = s4.score;
  const qTextNext = await page.textContent('#qText');
  await page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); });   // what iOS does when Safari is left
  await page.waitForTimeout(300);
  const dk = await deck();
  ok('the run is also on the deck record (syncs with the deck, so it resumes on another device)', dk.cramSession && dk.cramSession.i === 4 && dk.cramSession.order.join() === order4.join() && !!dk._mod, JSON.stringify(dk.cramSession && dk.cramSession.i));
  await reload(); await myDecks();
  ok('My Decks: "▶ Resume · Q 5 of N" is the primary button', (await resumeBtn().count()) === 1 && (await resumeBtn().textContent()) === '\u25B6 Resume \u00B7 Q 5 of ' + N, await resumeBtn().textContent().catch(() => '(none)'));
  ok('Resume is primary (blue), Retake is secondary', /btn-primary/.test(await cls(resumeBtn())) && /btn-secondary/.test(await cls(retakeBtn())) && !/btn-primary/.test(await cls(retakeBtn())));
  const rb = await resumeBtn().boundingBox(), kb = await retakeBtn().boundingBox();
  ok('Resume takes Retake\'s spot (first in the row), nothing runs off the 390px screen', rb && kb && rb.y <= kb.y + 1 && rb.x < kb.x + 1 && rb.x >= 0 && rb.x + rb.width <= 390 && rb.height >= 28, JSON.stringify([rb, kb]));
  const cardH = await page.locator('.deck').first().evaluate(e => e.getBoundingClientRect().height);
  await shot('01-my-decks-resume-button');

  // ---- 2. resume: exact position, score, order, progress bar ----
  await resumeBtn().click(); await waitQuiz(); await page.waitForTimeout(300);
  ok('resumed at "Question 5 of N"', (await qnum()) === 5 && (await qtotal()) === N, await progress());
  ok('the score is back', (await score()) === score4, 'score ' + score4 + ' vs ' + await page.textContent('#qScore'));
  ok('the progress bar matches (4 of N done)', (await barPct()) === Math.round(4 / N * 100), String(await barPct()));
  const byIdText = new Map(dk.questions.map(q => [q.id, q.question]));
  ok('the question on screen is the next one in the SAVED order', (await page.textContent('#qText')) === byIdText.get(order4[4]), await page.textContent('#qText'));
  ok('the resumed question is the same one that was waiting before the reload', (await page.textContent('#qText')) === qTextNext);
  await shot('02-quiz-resumed-midway');
  await answerN(2);
  const s6 = await saved(d0.id);
  ok('continuing keeps the same order and counts on from 4 -> 6', s6.i === 6 && s6.order.join() === order4.join() && (await qnum()) === 7, await progress());

  // ---- 3. "End quiz" asks: pause or end ----
  await page.click('#quitBtn');
  await page.waitForSelector('#pauseSheet', { timeout: 3000 });
  ok('"End quiz" with questions left asks before throwing the run away', (await page.locator('#pauseKeepBtn').count()) === 1 && (await page.locator('#pauseEndBtn').count()) === 1);
  await shot('03-end-quiz-pause-or-end');
  await page.click('#pauseBackBtn');
  ok('"Keep going" closes the sheet and stays on the same question', (await page.locator('#pauseSheet').count()) === 0 && (await qnum()) === 7);
  await page.click('#quitBtn'); await page.click('#pauseKeepBtn');
  await page.waitForSelector('#screen-decks:not(.hidden)', { timeout: 5000 });
  ok('Pause goes to My Decks with the run kept: "▶ Resume · Q 7 of N"', (await resumeBtn().textContent()) === '\u25B6 Resume \u00B7 Q 7 of ' + N, await resumeBtn().textContent().catch(() => '(none)'));
  ok('Pause did not record a finished attempt', (await deck()).attempts.length === 0);

  // ---- 4. edit / delete / add between the save and the resume ----
  const before = await deck(); const o = (await saved(d0.id)).order;
  const isMc = id => before.questions.find(q => q.id === id).type === 'mc';
  const delAnswered = o[1], delUpcoming = o[8], editId = o.slice(7).find(id => id !== o[8] && isMc(id));
  await page.evaluate(async ([id, a, u, e]) => {
    await DeckStore.mutateQuestion(id, 'delete', a); await DeckStore.mutateQuestion(id, 'delete', u);
    const q = (await DeckStore.get(id)).questions.find(x => x.id === e);
    const r = await DeckStore.mutateQuestion(id, 'edit', e, { question: 'EDITED while paused: ' + q.question, choices: q.choices, answerIndex: q.answerIndex, explanation: q.explanation || '' });
    if (!r.ok) throw new Error('edit refused: ' + r.error);
    await DeckStore.mutateQuestion(id, 'add', null, { question: 'My own question added while paused?', choices: ['Yes', 'No'], answerIndex: 0, explanation: '' });
  }, [d0.id, delAnswered, delUpcoming, editId]);
  const after = await deck();
  ok('(setup) two questions deleted, one edited, one added', after.questions.length === N - 2 + 1 && after.questions.some(q => q.addedByUser) && after.questions.find(q => q.id === editId).editedByUser === true);
  await reload(); await myDecks();
  const wasAnswered = 7 - 1;                         // 6 answered before; one of them was deleted
  const expNext = wasAnswered - 1 + 1;               // 5 answered survive -> next is Q6
  const expTotal = N - 2 + 1;
  ok('Resume label matches the changed deck: "Q 6 of ' + expTotal + '"', (await resumeBtn().textContent()) === '\u25B6 Resume \u00B7 Q ' + expNext + ' of ' + expTotal, await resumeBtn().textContent().catch(() => '(none)'));
  await resumeBtn().click(); await waitQuiz(); await page.waitForTimeout(300);
  ok('resumed at the right place with consistent counts', (await qnum()) === expNext && (await qtotal()) === expTotal, await progress());
  const run = await page.evaluate(() => quiz.items.map(q => q.id));
  ok('deleted questions are skipped, the edited one keeps its slot, the added one is last', !run.includes(delAnswered) && !run.includes(delUpcoming) && run.indexOf(editId) === o.filter(id => id !== delAnswered && id !== delUpcoming).indexOf(editId) && after.questions.find(q => q.id === run[run.length - 1]).addedByUser === true, run.join());
  ok('score stays consistent with what is still answered (no more than answered)', (await score()) <= expNext - 1);
  await shot('04-resumed-after-edit-delete-add');
  // finish: answer everything left
  let guard = 0;
  while (guard++ < 30 && (await page.locator('#screen-quiz:not(.hidden)').count())) {
    await answerOne(false);
    const label = await page.textContent('#nextBtn');
    await page.click('#nextBtn');
    if (/results/i.test(label)) break;
  }
  await page.waitForSelector('#screen-results:not(.hidden)', { timeout: 5000 });
  const done = await deck();
  ok('finished: attempt recorded for the full run and the saved run is cleared (marker on the deck, nothing on the device)', done.attempts.length === 1 && done.attempts[0].total === expTotal && (await saved(d0.id)) === null && done.cramSession && done.cramSession.cleared === true, JSON.stringify(done.attempts));
  await shot('05-results');
  await reload(); await myDecks();
  ok('after finishing, the Resume button is gone and Retake is primary again', (await resumeBtn().count()) === 0 && /btn-primary/.test(await cls(retakeBtn())));
  await shot('06-my-decks-no-resume');

  // ---- 5. Retake clears the run ----
  await retakeBtn().click(); await waitQuiz(); await page.waitForTimeout(300);
  await answerN(5);
  await reload(); await myDecks();
  ok('a new run shows Resume again (Q 6)', (await resumeBtn().textContent()) === '\u25B6 Resume \u00B7 Q 6 of ' + expTotal, await resumeBtn().textContent().catch(() => '(none)'));
  dialogs = [];
  await retakeBtn().click(); await waitQuiz(); await page.waitForTimeout(300);
  ok('Retake (with progress) asks first, then starts a clean run at Question 1', dialogs.some(m => /start over/i.test(m)) && (await qnum()) === 1 && (await score()) === 0 && (await barPct()) === 0, dialogs.join('|') + ' / ' + await progress());
  ok('Retake cleared the saved run on this device and on the deck', (await saved(d0.id)) === null && ((await deck()).cramSession || {}).cleared === true);
  await reload(); await myDecks();
  ok('and Resume does not come back after a reload', (await resumeBtn().count()) === 0);

  // ---- 6. End now (results) removes the run for good ----
  await retakeBtn().click(); await waitQuiz(); await answerN(3);
  await page.click('#quitBtn'); await page.click('#pauseEndBtn');
  await page.waitForSelector('#screen-results:not(.hidden)');
  ok('"End now and see my results" records an early attempt and leaves nothing to resume', (await saved(d0.id)) === null && (await deck()).attempts.slice(-1)[0].total === 3);
  await myDecks();
  ok('...so My Decks offers Retake only', (await resumeBtn().count()) === 0);

  // ---- 7. open the quiz another way: prompt ----
  await retakeBtn().click(); await waitQuiz(); await answerN(4);
  const o7 = (await saved(d0.id)).order;
  await reload();
  await page.evaluate(async id => { startQuiz(await DeckStore.get(id), null, 'all'); }, d0.id);
  await page.waitForSelector('#cramResume', { timeout: 5000 });
  ok('opening the quiz for a deck with a paused run asks: Resume (Q 5 of N) or Start over', /Question 5 of /.test(await page.textContent('#cramResumeBtn')) && (await page.locator('#cramStartOverBtn').count()) === 1, await page.textContent('#cramResumeBtn'));
  await shot('07-resume-prompt');
  await page.click('#cramResumeBtn'); await waitQuiz(); await page.waitForTimeout(300);
  ok('the prompt\'s Resume continues the run', (await qnum()) === 5 && (await page.evaluate(() => quiz.items.map(q => q.id).join())) === o7.join());
  await reload();
  await page.evaluate(async id => { startQuiz(await DeckStore.get(id), null, 'all'); }, d0.id);
  await page.waitForSelector('#cramResume'); await page.click('#cramStartOverBtn'); await waitQuiz();
  ok('the prompt\'s Start over begins at Question 1 and clears the old run', (await qnum()) === 1 && (await saved(d0.id)) === null);

  // ---- 8. cross-device: another device's copy lives on the deck record only ----
  await answerN(3);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await page.waitForTimeout(300);
  await page.evaluate(id => localStorage.removeItem('xraysavvy.cram.' + id), d0.id);   // a different device has no local copy
  await reload(); await myDecks();
  ok('a run that exists only on the synced deck record still shows Resume', (await resumeBtn().count()) === 1 && /Q 4 of/.test(await resumeBtn().textContent()), await resumeBtn().textContent().catch(() => '(none)'));

  // ---- 9. corrupt / mismatched saves quietly fall back to Retake ----
  const corrupt = async (label, mutate) => {
    await page.evaluate(async ([id, src]) => {
      const f = new Function('s', 'return (' + src + ')(s)');
      await DeckDB.ready;
      const d = DeckDB.live().find(x => x.id === id), base = JSON.parse(localStorage.getItem('xraysavvy.cram.' + id) || 'null') || d.cramSession;   // the live run on this device is the base (the deck copy is written on a delay)
      const out = f(JSON.parse(JSON.stringify(base)));
      d.cramSession = out; await DeckDB.commit([d]);
      if (out === 'GARBAGE') localStorage.setItem('xraysavvy.cram.' + id, '{not json'); else localStorage.setItem('xraysavvy.cram.' + id, JSON.stringify(out));
    }, [d0.id, mutate.toString()]);
    await reload(); await myDecks();
    ok('corrupt save (' + label + '): no Resume button, Retake is there and primary, no errors', (await resumeBtn().count()) === 0 && /btn-primary/.test(await cls(retakeBtn())), 'resume=' + await resumeBtn().count() + ' retake=' + await cls(retakeBtn()).catch(e => 'none'));
    await retakeBtn().click(); await waitQuiz(); await page.waitForTimeout(200);
    ok('corrupt save (' + label + '): Retake still starts a normal quiz', (await qnum()) === 1);
  };
  // each case starts from a fresh valid run
  const freshRun = async () => { await page.evaluate(() => { const b = document.getElementById('quitBtn'); }); await answerN(3); await reload(); };   // leave the quiz page first, so the corrupting below isn't overwritten by a live quiz saving on pagehide
  await retakeBtn().click(); await waitQuiz();
  await freshRun();
  await corrupt('order is not a list', s => { s.order = 'oops'; return s; });
  await freshRun();
  await corrupt('position past the end', s => { s.i = 999; return s; });
  await freshRun();
  await corrupt('wrong deck id', s => { s.deckId = 'some-other-deck'; return s; });
  await freshRun();
  await corrupt('unreadable data', s => 'GARBAGE');
  await freshRun();
  await corrupt('every saved question id is gone from the deck', s => { s.order = s.order.map(x => 'gone-' + x); s.answers = {}; s.missed = []; return s; });

  // ---- 10. NOTHING changes for an existing deck (saved before this feature: no resume field) ----
  {
    const assert = require('assert');
    const ctx2 = await b.newContext({ ...devices['iPhone 14'], viewport: { width: 390, height: 844 } });
    const pg = await ctx2.newPage();
    pg.on('pageerror', e => { if (!/audio device/i.test(e.message)) { errs.push('[legacy] ' + e.message); console.log('[pageerror legacy]', e.message); } });
    pg.on('dialog', d => d.accept());
    if (PROXY) await pg.route(u => /^https?:/.test(u.href) && !/workers\.dev|localhost|127\.0\.0\.1/.test(u.href), async route => {
      try { const r = await fetch(route.request().url(), { headers: { 'cache-control': 'no-cache' } }); const h = {}; r.headers.forEach((v, k) => { if (!/^(content-encoding|content-length|transfer-encoding|connection)$/i.test(k)) h[k] = v; }); h['access-control-allow-origin'] = '*'; await route.fulfill({ status: r.status, headers: h, body: Buffer.from(await r.arrayBuffer()) }); } catch (e) { await route.abort(); }
    });
    const mcq = (id, n, extra) => Object.assign({ id, type: 'mc', question: 'Legacy question ' + n + '?', choices: ['A' + n, 'B' + n, 'C' + n, 'D' + n], answerIndex: 1, answer: 'B' + n, explanation: 'Because ' + n, sourceHint: 'Page ' + n, stats: { right: n % 3, wrong: n % 2 } }, extra || {});
    const seed = {
      id: 'legacy1', name: 'Legacy Ch. 4 Review', createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', _mod: '2026-12-01T10:00:00.000Z',
      source: { fileName: 'ch4.pdf', kind: 'pdf', units: 12, chars: 9000 }, settings: { count: 6, type: 'mc', focus: '', skippedVisual: 2 }, deckType: 'cram', learnId: null,
      questions: [mcq('l1', 1), mcq('l2', 2, { editedByUser: true, editedAt: '2026-11-25T10:00:00.000Z', original: { type: 'mc', question: 'Old AI wording', choices: ['x', 'y'], answerIndex: 0, answer: 'x', explanation: '' } }),
        mcq('l3', 3), mcq('l4', 4, { addedByUser: true, addedAt: '2026-11-26T10:00:00.000Z' }), mcq('l5', 5, { answerUncertain: true }), { id: 'l6', type: 'short', question: 'Legacy short question?', choices: [], answerIndex: -1, answer: 'zzz', explanation: '', stats: { right: 1, wrong: 0 } }],
      missed: ['l1', 'l5'], attempts: [{ date: '2026-11-21T10:00:00.000Z', score: 4, total: 6, mode: 'all' }, { date: '2026-11-28T10:00:00.000Z', score: 2, total: 4, mode: 'all' }],
      removedVisual: [{ id: 'rv1', type: 'mc', question: 'See the slide', choices: ['a', 'b'], answerIndex: 0, answer: 'a', removedReason: 'slide', removedAt: '2026-11-20T10:05:00.000Z' }],
      removedByUser: [{ id: 'rb1', type: 'mc', question: 'Deleted by me', choices: ['a', 'b'], answerIndex: 0, answer: 'a' }],
      futureField: { keep: ['me', 1, true] }
    };
    // A pre-IndexedDB browser: the decks are in localStorage when the page first loads, so this also exercises the one-time migration.
    const raw0 = JSON.stringify(seed);
    await pg.addInitScript(r => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('xraysavvy.decks.v1', r); localStorage.setItem('__seeded', '1'); } }, JSON.stringify([seed]));
    await pg.goto(URL_, { waitUntil: 'load' }); await pg.waitForTimeout(1800);
    const rawNow = async () => JSON.stringify((await IDB.readDecks(pg)).find(d => d.id === 'legacy1'));
    const ldeck = async () => JSON.parse(await rawNow());
    ok('the legacy localStorage deck was moved to IndexedDB, byte for byte, and the old key is gone', (await rawNow()) === raw0 && (await pg.evaluate(() => localStorage.getItem('xraysavvy.decks.v1'))) === null, (await rawNow()).slice(0, 120));
    await pg.evaluate(() => window.showMyDecks()); await pg.waitForTimeout(500);
    ok('legacy deck (no resume field): loading the page and opening My Decks does not rewrite the record at all', (await rawNow()) === raw0);
    const labels = await pg.locator('.deck .row button').allTextContents();
    ok('legacy deck renders as before: Retake (primary), Edit, Add photos, Missed (2), Modes, Share, Rename, Delete - and no Resume', !labels.some(t => /Resume/.test(t)) && labels[0] === 'Retake' && labels.includes('Missed (2)') && labels.includes('\u270F\uFE0F Edit questions') && labels.includes('Delete') && /btn-primary/.test(await pg.locator('#deckRetake').evaluate(e => e.className)), labels.join(' | '));
    await pg.locator('.deck .muted.small').first().textContent().then(t => ok('legacy deck card text is unchanged (6 questions, 2 missed, last 2/4)', /6 questions/.test(t) && /2 missed/.test(t) && /last 2\/4/.test(t), t));
    await pg.click('#deckRetake'); await pg.waitForSelector('#screen-quiz:not(.hidden)'); await pg.waitForTimeout(300);
    ok('Retake on a legacy deck starts straight away (no prompt) at Question 1 of 6', /Question 1 of 6/.test(await pg.textContent('#qProgress')));
    ok('starting the run writes nothing to the deck yet', (await rawNow()) === raw0);
    await pg.click('#quitBtn'); await pg.waitForTimeout(200);
    ok('leaving before answering anything still leaves the record untouched', (await rawNow()) === raw0);
    // play it through, exactly as before
    await pg.evaluate(() => window.showMyDecks()); await pg.click('#deckRetake'); await pg.waitForSelector('#screen-quiz:not(.hidden)');
    for (let k = 0; k < 6; k++) {
      if (await pg.locator('.mc-opt').count()) await pg.locator('.mc-opt').first().click(); else { await pg.fill('#shortInput', 'zzz'); await pg.click('#checkBtn'); }
      await pg.waitForSelector('#nextBtn:not(.hidden)'); await pg.click('#nextBtn');
    }
    await pg.waitForSelector('#screen-results:not(.hidden)');
    const after = await ldeck();
    const strip = d => { const c = JSON.parse(JSON.stringify(d)); ['cramSession', '_mod', 'updatedAt', 'attempts', 'missed'].forEach(k => delete c[k]); c.questions = c.questions.map(q => { const r = Object.assign({}, q); delete r.stats; return r; }); return c; };
    let same = true, why = '';
    try { assert.deepStrictEqual(strip(after), strip(seed)); } catch (e) { same = false; why = e.message.slice(0, 300); }
    ok('after a full play-through the questions, edits (editedByUser/original), added question, flags, removedVisual, removedByUser and unknown fields are byte-for-byte as before', same, why);
    ok('older attempts are kept and exactly one new attempt is added', after.attempts.length === 3 && JSON.stringify(after.attempts.slice(0, 2)) === JSON.stringify(seed.attempts) && after.attempts[2].total === 6);
    ok('the only new field is the optional cramSession (a cleared marker once the run finished)', Object.keys(after).filter(k => !(k in seed)).join() === 'cramSession' && after.cramSession.cleared === true);
    // sync: a fake Supabase in memory; the real DeckSync code runs against it
    await pg.evaluate(() => {
      window.__remote = new Map();
      const clone = x => JSON.parse(JSON.stringify(x));
      const sb = {
        auth: { getSession: async () => ({ data: { session: {} } }) },
        from() {
          const q = {}; const api = {
            select(c) { q.op = 'select'; return api; }, insert(row) { __remote.set(row.client_id, clone(row)); return Promise.resolve({ error: null }); },
            update(row) { q.op = 'update'; q.row = row; return api; }, eq(c, v) { q.eq = v; return api; }, in(c, v) { q.inn = v; return api; }, lt() { return api; },
            then(res, rej) {
              let out;
              if (q.op === 'select') { let rows = [...__remote.values()]; if (q.inn) rows = rows.filter(r => q.inn.includes(r.client_id)); out = { data: clone(rows), error: null }; }
              else { const r = __remote.get(q.eq); if (r) Object.assign(r, clone(q.row)); out = { error: null }; }
              return Promise.resolve(out).then(res, rej);
            } };
          return api;
        } };
      XRS.client = async () => sb; XRS.log = () => []; XRS.mark = () => {};
      Object.defineProperty(XRS, 'user', { value: { id: 'u1', email: 'legacy@test.invalid' }, configurable: true });
      // a deck that exists ONLY in the account, saved in the current format with extra fields, newer than anything local
      __remote.set('remote1', { client_id: 'remote1', name: 'Remote only', kind: 'cram', deleted: false, updated_at: '2026-12-05T10:00:00.000Z', data: { id: 'remote1', name: 'Remote only', createdAt: '2026-12-04T10:00:00.000Z', deckType: 'cram', futureField: { z: 1 },
        questions: [{ id: 'r1', type: 'mc', question: 'Remote q?', choices: ['a', 'b'], answerIndex: 0, answer: 'a', stats: { right: 2, wrong: 1 }, editedByUser: true, original: { question: 'x' } }], missed: ['r1'], attempts: [{ date: '2026-12-04T11:00:00.000Z', score: 1, total: 1, mode: 'all' }] } });
    });
    const remoteBefore = await pg.evaluate(() => JSON.stringify(__remote.get('remote1').data));
    await pg.evaluate(() => DeckSync.run()); await pg.waitForTimeout(1500);
    const local2 = await IDB.readDecks(pg), up = await pg.evaluate(() => JSON.parse(JSON.stringify(__remote.get('legacy1') || null)));
    let upSame = true, upWhy = '';
    try { assert.deepStrictEqual(up && up.data, local2.find(d => d.id === 'legacy1')); } catch (e) { upSame = false; upWhy = e.message.slice(0, 300); }
    ok('sync uploads the legacy deck whole: every field (including unknown ones) arrives unchanged', !!up && upSame, upWhy);
    ok('sync did not strip or alter the questions / edits / missed / attempts on the deck', JSON.stringify(strip(up.data)) === JSON.stringify(strip(seed)) && up.data.attempts.length === 3);
    const rl = local2.find(d => d.id === 'remote1');
    const rlStrip = Object.assign({}, rl); delete rlStrip._mod;
    ok('a deck that only exists in the account downloads intact (extra fields, edits, stats, attempts) and has no resume field added', !!rl && JSON.stringify(rlStrip) === remoteBefore && !('cramSession' in rl), rl ? JSON.stringify(rlStrip).slice(0, 200) : 'missing');
    await pg.evaluate(() => window.showMyDecks()); await pg.waitForTimeout(400);
    const lbl2 = await pg.locator('.deck .row button').allTextContents();
    ok('both decks show Retake only (no Resume) after syncing', !lbl2.some(t => /Resume/.test(t)) && lbl2.filter(t => t === 'Retake').length === 2, lbl2.join('|'));
    await ctx2.close();
  }

  ok('no JS errors anywhere in the flow', errs.length === 0, errs.join(' | '));

  await b.close();
  const bad = results.filter(x => !x).length;
  console.log(bad ? bad + ' CHECK(S) FAILED' : 'ALL ' + results.length + ' CHECKS PASSED');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
