// Browser check for "Select all that apply" questions, in WebKit (iPhone Safari's engine) at iPhone size. Test data only; the AI Worker is faked.
//   cd <repo> && python3 -m http.server 8099 &   then   node tools/e2e/sata-flow.js http://localhost:8099/upload.html [--shots=/dir/]
// Covers: AI select-all questions are parsed (and an AI "A+B+C" set with "All of the above" becomes that one answer) -> quiz shows
// "Select all that apply" with checkbox choices + Check -> right / partial-wrong feedback (right, wrong, missed marks) -> an
// "All of the above" question stays single answer -> leaving mid-question on a select-all question and resuming -> results +
// retrying missed -> edit form: add / delete choices (deleting a correct one updates the set), 2+ marks = select-all ->
// "Add your own question" with two answers marked -> share copy keeps the set -> an old single-answer deck plays exactly as before.
// Exits 1 on any failure.
const fs = require('fs');
const { webkit, devices } = require(process.env.PLAYWRIGHT_CORE || '/usr/local/lib/pnpm/5/node_modules/playwright-core');
const fake = require('./fake.js');
const IDB = require('./idb.js');
const args = process.argv.slice(2);
const opt = n => { const a = args.find(x => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : null; };
const URL_ = args.find(a => !a.startsWith('--')) || 'http://localhost:8099/upload.html';
const SHOTS = opt('shots');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
const ok = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || !extra ? '' : ' :: ' + extra)); };

const mc = (q, ch, a, extra) => Object.assign({ type: 'mc', question: q, choices: ch, answerIndex: a, answer: ch[a], explanation: '', sourceHint: 'Page 2', requiresVisual: false }, extra || {});
const T = {
  single: 'What is the SI unit of absorbed dose?',
  a: 'What is necessary for the production of x-rays?',
  b: 'Which of these lower patient dose?',
  aota: 'Which are cardinal principles of radiation protection?',
  aiAota: 'Which happen at the anode when x-rays are made?',
  c: 'Which units measure radiation dose to people?'
};
const XRAY = ['A source of electrons', 'A way to accelerate the electrons', 'A target to stop the electrons', 'A grid to absorb scatter'];
const QUESTIONS = [
  mc(T.single, ['Sievert (Sv)', 'Gray (Gy)', 'Becquerel (Bq)', 'Coulomb per kilogram'], 1, { explanation: 'Absorbed dose is energy deposited per kilogram of tissue.' }),
  mc(T.a, XRAY, 0, { answerIndices: [0, 1, 2], answer: XRAY.slice(0, 3).join('; '), explanation: 'X-rays need electrons, a high voltage to speed them up, and a target (the anode) to stop them suddenly.' }),
  mc(T.b, ['Collimation', 'Using a longer exposure time', 'Gonadal shielding', 'Repeating the exposure'], 0, { answerIndices: [0, 2], explanation: 'Collimation and shielding both cut the dose; longer times and repeats add dose.' }),
  mc(T.aota, ['Time', 'Distance', 'Shielding', 'All of the above'], 3, { explanation: 'Time, distance and shielding are the three cardinal principles.' }),
  mc(T.aiAota, ['Heat is produced', 'X-rays are produced', 'Electrons are stopped', 'All of the above'], 0, { answerIndices: [0, 1, 2] }),   // AI marked A+B+C: must become "All of the above" only
  mc(T.c, ['Gray (Gy)', 'Sievert (Sv)', 'Becquerel (Bq)', 'Hertz (Hz)'], 0, { answerIndices: [0, 1] }),
  fake.QUESTIONS[1], fake.QUESTIONS[3], fake.QUESTIONS[4], fake.QUESTIONS[9]
];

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
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ questions: QUESTIONS.slice(0, Math.min(body.count || 10, QUESTIONS.length)), filtered: 0, model: 'm' }) });
  });
  const shot = async (n, full) => { if (SHOTS) { await page.waitForTimeout(300); await page.screenshot({ path: SHOTS + n + '.png', fullPage: !!full }); } };
  const deck = async () => (await IDB.readDecks(page)).find(d => d.questions && !/^legacy/.test(d.id) && d.questions.some(q => q.question === T.a)) || null;
  const byText = (d, t) => d.questions.find(q => q.question === t);
  const waitQuiz = () => page.waitForSelector('#screen-quiz:not(.hidden)', { timeout: 30000 });
  const qText = () => page.textContent('#qText');
  const fb = () => page.textContent('#qFeedback');
  const opt_ = t => page.locator('#qBody .mc-opt', { hasText: t }).first();
  const cls = loc => loc.evaluate(e => e.className);
  const reload = async () => { await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(1200); };
  const myDecks = async () => { await page.evaluate(() => window.showMyDecks()); await page.waitForTimeout(500); };
  const topOfQuiz = () => page.evaluate(() => {   // quiz card just under the sticky header
    const b = document.querySelector('#screen-quiz .quiz-box'), h = document.querySelector('header');
    const off = h && /sticky|fixed/.test(getComputedStyle(h).position) ? h.getBoundingClientRect().height : 0;
    window.scrollTo(0, Math.max(0, b.getBoundingClientRect().top + window.scrollY - off - 8));
  });
  const settle = () => page.waitForTimeout(SHOTS ? 3500 : 0);   // let the confetti finish before a screenshot
  // nothing in the quiz card sticks out of the 390px screen
  const fits = () => page.evaluate(() => Array.from(document.querySelectorAll('#qBody .mc-opt, #qBody .sata-hint, #checkBtn, #nextBtn, #qFeedback')).filter(e => e.offsetParent).every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5 && r.width > 0; }));
  const shownChoices = () => page.locator('#qBody .mc-opt').allTextContents();
  const metaLast = async () => { const l = (await shownChoices()).map(t => t.replace(/^[\u2610\u2611\u2713\u2715\s]+/, '').trim()); return l.length > 1 && /all of the above/i.test(l[l.length - 1]); };
  const answerAny = async () => {   // generic answer for the filler questions
    if (await page.locator('#qBody .sata-opt').count()) { await page.locator('#qBody .sata-opt').first().click(); await page.click('#checkBtn'); }
    else if (await page.locator('#qBody .mc-opt').count()) await page.locator('#qBody .mc-opt').first().click();
    else { await page.fill('#shortInput', 'zzz'); await page.click('#checkBtn'); }
    await page.waitForSelector('#nextBtn:not(.hidden)');
  };

  // ---- 1. make a deck from a file (fake AI), check the parsed questions on the review screen ----
  await page.goto(URL_, { waitUntil: 'load' }); await page.waitForTimeout(1200);
  await page.setInputFiles('#fileInput', { name: 'Physics notes.txt', mimeType: 'text/plain', buffer: Buffer.from(fake.TEXT) });
  await page.waitForSelector('#cramBtn', { state: 'visible', timeout: 60000 });
  await page.click('#cramBtn'); await page.click('#countChips .chip[data-v="10"]');
  await page.waitForSelector('#genBtn', { state: 'visible' }); await page.click('#genBtn');
  await page.waitForSelector('#screen-review:not(.hidden)', { timeout: 30000 });
  let d = await deck();
  ok('AI select-all questions are stored with every correct index', d && JSON.stringify(byText(d, T.a).answerIndices) === '[0,1,2]' && JSON.stringify(byText(d, T.b).answerIndices) === '[0,2]', d && JSON.stringify(byText(d, T.a)));
  ok('an AI "A + B + C" set on an "All of the above" question becomes "All of the above" only (single answer)', !('answerIndices' in byText(d, T.aiAota)) && byText(d, T.aiAota).answerIndex === 3 && byText(d, T.aiAota).answer === 'All of the above', JSON.stringify(byText(d, T.aiAota)));
  ok('old-style single-answer questions are stored exactly as the AI sent them (no new field)', !('answerIndices' in byText(d, T.single)) && !('answerIndices' in byText(d, T.aota)) && d.questions.filter(q => q.type === 'short').every(q => !('answerIndices' in q)));
  const cardA = page.locator('#rvList .rv-item', { hasText: T.a });
  ok('review card: "Select all that apply" tag and a ✓ on all 3 correct choices', (await cardA.locator('.q-sata-tag').count()) === 1 && (await cardA.locator('.rv-ch li.ok').count()) === 3);
  ok('review card for "All of the above": no tag, one ✓', (await page.locator('#rvList .rv-item', { hasText: T.aota }).locator('.q-sata-tag').count()) === 0 && (await page.locator('#rvList .rv-item', { hasText: T.aota }).locator('.rv-ch li.ok').count()) === 1);
  await page.click('#rvGo'); await waitQuiz(); await page.waitForTimeout(300);
  // a fixed order so the checks (and screenshots) are repeatable; nothing has been answered or saved yet
  await page.evaluate(order => { quiz.items.sort((x, y) => { const a = order.indexOf(x.question), b = order.indexOf(y.question); return (a < 0 ? 99 : a) - (b < 0 ? 99 : b); }); quiz.i = 0; renderQuestion(); }, [T.single, T.a, T.b, T.aota, T.aiAota, T.c]);
  const N = d.questions.length;

  // ---- 2. a normal single-answer question works exactly as before ----
  ok('single answer: no "Select all" label, no Check button, tapping grades at once', (await qText()) === T.single && (await page.locator('.sata-hint').count()) === 0 && await page.locator('#checkBtn').isHidden());
  await opt_('Gray (Gy)').click();
  ok('single answer graded right on tap', /Correct/.test(await fb()) && /right/.test(await cls(opt_('Gray (Gy)'))) && await page.locator('#nextBtn').isVisible());
  await page.click('#nextBtn');

  // ---- 3. select-all, answered right ----
  ok('select-all question shows the "Select all that apply" label + checkbox choices', (await qText()) === T.a && await page.locator('#sataHint').isVisible() && (await page.locator('#qBody .sata-opt[role=checkbox]').count()) === 4);
  ok('Check button is shown but disabled until something is ticked', await page.locator('#checkBtn').isVisible() && await page.locator('#checkBtn').isDisabled() && /Check/.test(await page.textContent('#checkBtn')));
  await opt_(XRAY[0]).click(); await opt_(XRAY[3]).click(); await opt_(XRAY[3]).click();   // tick, tick, untick
  ok('tapping ticks / unticks without grading', (await page.locator('#qBody .sata-opt.picked').count()) === 1 && await page.locator('#nextBtn').isHidden() && (await opt_(XRAY[3]).getAttribute('aria-checked')) === 'false' && !(await page.locator('#checkBtn').isDisabled()));
  await opt_(XRAY[1]).click(); await opt_(XRAY[2]).click();
  ok('everything fits the 390px screen (before answering)', await fits());
  await page.evaluate(() => window.scrollTo(0, 0)); await shot('01-select-all-before-answering');
  await page.click('#checkBtn');
  ok('all 3 right: "Correct!" and every pick marked right', /Correct! You got all 3/.test(await fb()) && (await page.locator('#qBody .sata-opt.right').count()) === 3 && (await page.locator('#qBody .sata-opt.wrong, #qBody .sata-opt.missed').count()) === 0, await fb());
  ok('score went up (2)', /Score: 2/.test(await page.textContent('#qScore')));
  ok('everything fits the 390px screen (feedback)', await fits());
  await settle(); await topOfQuiz(); await shot('02-select-all-right');
  await page.click('#nextBtn');

  // ---- 4. select-all, partial = wrong (one right, one wrong, one missed) ----
  ok('second select-all question', (await qText()) === T.b);
  await opt_('Collimation').click(); await opt_('Using a longer exposure time').click(); await page.click('#checkBtn');
  const f4 = await fb();
  ok('partial answer is wrong (all-or-nothing) and says what happened', /Not quite/.test(f4) && /1 of 2 right/.test(f4) && /1 wrong pick/.test(f4) && /1 missed/.test(f4), f4);
  ok('right / wrong / missed marks on the right choices', /right/.test(await cls(opt_('Collimation'))) && /wrong/.test(await cls(opt_('longer exposure'))) && /missed/.test(await cls(opt_('Gonadal shielding'))) && !/right|wrong|missed/.test(await cls(opt_('Repeating'))));
  ok('feedback lists the correct answers', /Correct answers: Collimation; Gonadal shielding/.test(f4), f4);
  ok('score unchanged (2), question counted as missed', /Score: 2/.test(await page.textContent('#qScore')) && (await page.evaluate(() => quiz.missed.length)) === 1);
  await topOfQuiz(); await shot('03-select-all-partial-wrong');
  await page.click('#nextBtn');

  // ---- 5. "All of the above" stays single answer ----
  ok('"All of the above" question: normal single-answer choices (no label, no Check)', (await qText()) === T.aota && (await page.locator('.sata-hint').count()) === 0 && await page.locator('#checkBtn').isHidden() && (await page.locator('#qBody .sata-opt').count()) === 0);
  await topOfQuiz(); await shot('04-all-of-the-above-question');
  await opt_('All of the above').click();
  ok('"All of the above" is the one right answer', /Correct/.test(await fb()) && /Score: 3/.test(await page.textContent('#qScore')));
  ok('"All of the above" is the LAST choice on screen', await metaLast(), JSON.stringify(await shownChoices()));
  await page.click('#nextBtn');
  ok('the AI\'s A+B+C question plays as single answer too', (await qText()) === T.aiAota && (await page.locator('.sata-hint').count()) === 0);
  await opt_('Heat is produced').click();
  ok('picking one of A/B/C instead of "All of the above" is wrong', /Not quite/.test(await fb()) && /right/.test(await cls(opt_('All of the above'))));
  await page.click('#nextBtn');

  // ---- 6. leave Safari in the middle of a select-all question, resume ----
  ok('third select-all question is up (Q6)', (await qText()) === T.c && /Question 6 of/.test(await page.textContent('#qProgress')));
  await opt_('Gray (Gy)').click();   // ticked one, not checked yet
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.waitForTimeout(300);
  await reload(); await myDecks();
  const resumeBtn = page.locator('#deckCramResume');
  ok('My Decks offers "▶ Resume · Q 6 of N"', (await resumeBtn.count()) === 1 && (await resumeBtn.textContent()) === '\u25B6 Resume \u00B7 Q 6 of ' + N, await resumeBtn.textContent().catch(() => '(none)'));
  await resumeBtn.click(); await waitQuiz(); await page.waitForTimeout(300);
  ok('resumed on the select-all question, with its label + checkboxes, nothing ticked yet', (await qText()) === T.c && await page.locator('#sataHint').isVisible() && (await page.locator('#qBody .sata-opt.picked').count()) === 0 && await page.locator('#checkBtn').isDisabled());
  ok('score came back (3)', /Score: 3/.test(await page.textContent('#qScore')));
  await opt_('Gray (Gy)').click(); await opt_('Sievert (Sv)').click(); await page.click('#checkBtn');
  ok('answering it after the resume grades it right (score 4)', /Correct/.test(await fb()) && /Score: 4/.test(await page.textContent('#qScore')));
  await page.click('#nextBtn');
  let guard = 0;
  while (guard++ < 20 && (await page.locator('#screen-quiz:not(.hidden)').count())) {
    await answerAny(); const label = await page.textContent('#nextBtn'); await page.click('#nextBtn'); if (/results/i.test(label)) break;
  }
  await page.waitForSelector('#screen-results:not(.hidden)', { timeout: 5000 });
  const miss = await page.textContent('#missedList');
  ok('results: the missed select-all question lists all its correct answers', miss.includes(T.b) && /Correct answers: Collimation; Gonadal shielding/.test(miss), miss.slice(0, 300));
  d = await deck();
  ok('attempt recorded with the right total', d.attempts.length === 1 && d.attempts[0].total === N && d.attempts[0].score >= 4, JSON.stringify(d.attempts));
  ok('per-question stats: select-all right/wrong recorded', byText(d, T.a).stats.right === 1 && byText(d, T.b).stats.wrong === 1 && (d.missed || []).includes(byText(d, T.b).id));
  await page.click('#retryMissedBtn'); await waitQuiz(); await page.waitForTimeout(300);
  let found = false;
  for (let k = 0; k < 10 && (await page.locator('#screen-quiz:not(.hidden)').count()); k++) {
    if ((await qText()) === T.b) {
      found = await page.locator('#sataHint').isVisible();
      await opt_('Collimation').click(); await opt_('Gonadal shielding').click(); await page.click('#checkBtn');
      found = found && /Correct/.test(await fb());
      break;
    }
    await answerAny(); await page.click('#nextBtn');
  }
  ok('retrying missed: the select-all question comes back as select-all and can be answered right', found);
  await page.click('#quitBtn').catch(() => {});
  if (await page.locator('#pauseEndBtn').count()) await page.click('#pauseEndBtn');

  // ---- 7. edit form: add / delete choices, more than one correct ----
  await myDecks();
  await page.locator('.deck .btn.ed', { hasText: 'Edit questions' }).first().click();
  await page.waitForSelector('#screen-review:not(.hidden)', { timeout: 10000 });
  const sheet = page.locator('.qe-sheet');
  const rowsN = () => sheet.locator('.qe-chrow').count();
  const checkedN = () => sheet.locator('.qe-chrow input[type=checkbox]:checked').count();
  await page.locator('#rvList .rv-item', { hasText: T.a }).locator('.rv-actions .btn-secondary').click();
  await page.waitForSelector('.qe-sheet');
  ok('editor: 4 choices with ✓ boxes, the 3 correct ones ticked, header says "Select all that apply"', (await rowsN()) === 4 && (await checkedN()) === 3 && /Select all that apply/.test(await sheet.locator('.qe-head').textContent()));
  ok('editor: × on every choice and a "＋ answer" button', (await sheet.locator('.qa-x:visible').count()) === 4 && (await sheet.locator('.qa-links button', { hasText: 'answer' }).isEnabled()));
  await sheet.locator('.qa-links button', { hasText: 'answer' }).click();
  await sheet.locator('textarea[aria-label="Choice 5"]').fill('A lead apron');
  ok('"＋ answer" adds an empty, unticked choice', (await rowsN()) === 5 && (await checkedN()) === 3);
  await sheet.locator('textarea[aria-label="Choice 5"]').blur();
  await page.evaluate(() => { const b = document.querySelector('.qe-sheet .qe-body'); b.scrollTop = 0; });
  await shot('05-edit-form-add-delete-choices');
  ok('editor sheet fits the 390px screen; × and boxes are >= 36px touch targets', await page.evaluate(() => {
    const s = document.querySelector('.qe-sheet').getBoundingClientRect();
    const xs = Array.from(document.querySelectorAll('.qe-sheet .qa-x')).map(e => e.getBoundingClientRect());
    const picks = Array.from(document.querySelectorAll('.qe-sheet .qe-pick')).map(e => e.getBoundingClientRect());
    return s.left >= 0 && s.right <= innerWidth + 0.5 && xs.every(r => r.width >= 36 && r.height >= 36 && r.right <= innerWidth) && picks.every(r => r.width >= 44 && r.height >= 44);
  }));
  await sheet.locator('.qa-x[aria-label="Remove choice 3"]').click();   // "A target to stop the electrons" (was correct)
  ok('deleting a choice that was marked correct removes it from the correct set', (await rowsN()) === 4 && (await checkedN()) === 2);
  await sheet.locator('.qe-foot .btn-primary').click(); await page.waitForTimeout(500);
  d = await deck(); let qa = byText(d, T.a);
  ok('saved: choices updated, correct set [0,1], answer text follows', JSON.stringify(qa.choices) === JSON.stringify([XRAY[0], XRAY[1], XRAY[3], 'A lead apron']) && JSON.stringify(qa.answerIndices) === '[0,1]' && qa.answer === XRAY[0] + '; ' + XRAY[1] && qa.editedByUser === true, JSON.stringify(qa));
  ok('the review card shows the new set (2 ✓, still select-all)', (await page.locator('#rvList .rv-item', { hasText: T.a }).locator('.rv-ch li.ok').count()) === 2);
  // single question: limits + making it select-all
  await page.locator('#rvList .rv-item', { hasText: T.single }).locator('.rv-actions .btn-secondary').click();
  await page.waitForSelector('.qe-sheet');
  ok('single-answer question opens with one box ticked, header "Multiple choice"', (await checkedN()) === 1 && /Multiple choice/.test(await sheet.locator('.qe-head').textContent()) && await sheet.locator('.qe-sata-note').isHidden());
  await sheet.locator('.qe-chrow input[type=checkbox]').nth(0).check();
  ok('ticking a 2nd correct answer turns it into "Select all that apply" right away', /Select all that apply/.test(await sheet.locator('.qe-head').textContent()) && await sheet.locator('.qe-sata-note').isVisible());
  await sheet.locator('.qe-chrow input[type=checkbox]').nth(0).uncheck();
  ok('unticking goes back to "Multiple choice"', /Multiple choice/.test(await sheet.locator('.qe-head').textContent()));
  await sheet.locator('.qa-x').nth(3).click(); await sheet.locator('.qa-x').nth(2).click();
  ok('choices can go down to 2, then × hides', (await rowsN()) === 2 && (await sheet.locator('.qa-x:visible').count()) === 0);
  for (let k = 0; k < 5; k++) { const a = sheet.locator('.qa-links button', { hasText: 'answer' }); if (await a.isEnabled()) await a.click(); }
  ok('and up to 6, then "＋ answer" is disabled', (await rowsN()) === 6 && !(await sheet.locator('.qa-links button', { hasText: 'answer' }).isEnabled()));
  await sheet.locator('.qe-foot .btn-secondary').click(); await page.waitForTimeout(300);
  d = await deck();
  ok('Cancel keeps the stored single-answer question unchanged', byText(d, T.single).choices.length === 4 && byText(d, T.single).answerIndex === 1 && !('answerIndices' in byText(d, T.single)));
  // "All of the above" + another answer is refused
  await page.locator('#rvList .rv-item', { hasText: T.aota }).locator('.rv-actions .btn-secondary').click();
  await page.waitForSelector('.qe-sheet');
  await sheet.locator('.qe-chrow input[type=checkbox]').nth(0).check();
  await sheet.locator('.qe-foot .btn-primary').click(); await page.waitForTimeout(300);
  ok('marking "All of the above" together with another answer is refused with a clear message', /single answer/i.test(await sheet.locator('.qe-err').textContent()) && (await sheet.count()) === 1, await sheet.locator('.qe-err').textContent());
  await sheet.locator('.qe-foot .btn-secondary').click(); await page.waitForTimeout(300);

  // ---- 8. "Add your own question" with two answers marked correct ----
  for (let t = 0; t < 3 && !(await page.locator('.rv-addcard').count()); t++) {   // retry the tap: the review list re-renders right after the editor closes
    await page.waitForTimeout(500);
    await page.locator('#rvAddBottom .rv-addrow').click({ timeout: 5000 }).catch(() => {});
  }
  await page.waitForSelector('.rv-addcard', { timeout: 5000 });
  const card = page.locator('.rv-addcard');
  await card.locator('textarea[aria-label="Question text"]').fill('Which are parts of the x-ray tube?');
  const ans = ['Cathode', 'Anode', 'Grid', 'Image receptor'];
  for (let i = 0; i < 4; i++) await card.locator('textarea[aria-label="Answer ' + (i + 1) + '"]').fill(ans[i]);
  await card.locator('input[aria-label="Answer 1 is correct"]').check(); await card.locator('input[aria-label="Answer 2 is correct"]').check();
  ok('add form: two ticks show the "select all that apply" note', await card.locator('.qe-sata-note').isVisible() && (await card.locator('.qe-chrow.on').count()) === 2);
  await card.locator('textarea[aria-label="Answer 4"]').blur();
  await page.evaluate(() => { const c = document.querySelector('.rv-addcard'); window.scrollTo(0, c.getBoundingClientRect().top + window.scrollY - 70); });
  await shot('06-add-your-own-two-correct');
  ok('add form fits the 390px screen', await page.evaluate(() => { const r = document.querySelector('.rv-addcard').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5; }));
  await card.locator('.qa-foot .btn-primary').click(); await page.waitForTimeout(500);
  d = await deck(); const mine = d.questions[d.questions.length - 1];
  ok('saved as a select-all question of the student\'s own', mine.addedByUser === true && JSON.stringify(mine.answerIndices) === '[0,1]' && mine.answer === 'Cathode; Anode', JSON.stringify(mine));
  ok('its review card has the "Select all that apply" tag', (await page.locator('#rvList .rv-item').last().locator('.q-sata-tag').count()) === 1);

  // ---- 9. share copy keeps the correct set; single questions are shared exactly as before ----
  const sh = await page.evaluate(async t => { const dd = (await DeckStore.list()).find(x => x.questions.some(q => q.question === t)); return dd.questions.map(q => shareQ(q)); }, T.a);
  const shA = sh.find(q => q.question === T.a), shS = sh.find(q => q.question === T.single);
  ok('share copy: select-all keeps answerIndices, single has no new field', JSON.stringify(shA.answerIndices) === '[0,1]' && !('answerIndices' in shS) && shS.answerIndex === 1);

  // ---- 10. an old single-answer deck (made before this change) plays exactly as before ----
  const legacy = { id: 'legacy1', name: 'Old deck', createdAt: '2026-11-01T10:00:00.000Z', missed: [], attempts: [{ score: 2, total: 3, date: '2026-11-02T10:00:00.000Z', mode: 'all' }],
    questions: [
      { id: 'L1', type: 'mc', question: 'Which unit expresses radioactivity?', choices: ['Becquerel', 'Gray', 'Sievert', 'Roentgen'], answerIndex: 0, answer: 'Becquerel', explanation: '', stats: { right: 1, wrong: 0 } },
      { id: 'L2', type: 'mc', question: 'What are the cardinal principles?', choices: ['Time', 'Distance', 'Shielding', 'All of the above'], answerIndex: 3, answer: 'All of the above', explanation: '', stats: { right: 0, wrong: 1 } },
      { id: 'L3', type: 'short', question: 'What does ALARA stand for?', choices: [], answerIndex: -1, answer: 'As Low As Reasonably Achievable', explanation: '', stats: { right: 1, wrong: 0 } }
    ] };
  await page.evaluate(async j => DeckStore.importJSON(j), JSON.stringify([legacy]));
  await reload();
  await page.evaluate(async () => { startQuiz(await DeckStore.get('legacy1'), null, 'all', null, true); }); await waitQuiz(); await page.waitForTimeout(300);
  let legacyOk = true;
  for (let k = 0; k < 3; k++) {
    const t = await qText();
    legacyOk = legacyOk && (await page.locator('.sata-hint').count()) === 0 && (await page.locator('#qBody .sata-opt').count()) === 0;
    if (t === 'What are the cardinal principles?') { await opt_('Time').click(); legacyOk = legacyOk && /Not quite/.test(await fb()); }
    else if (t === 'Which unit expresses radioactivity?') { await opt_('Becquerel').click(); legacyOk = legacyOk && /Correct/.test(await fb()); }
    else { await page.fill('#shortInput', 'As low as reasonably achievable'); await page.click('#checkBtn'); legacyOk = legacyOk && /Correct/.test(await fb()); }
    await page.waitForSelector('#nextBtn:not(.hidden)'); await page.click('#nextBtn');
  }
  await page.waitForSelector('#screen-results:not(.hidden)', { timeout: 5000 });
  const ld = (await IDB.readDecks(page)).find(x => x.id === 'legacy1');
  ok('old deck: single-answer play, grading and scores unchanged (2 of 3)', legacyOk && ld.attempts.length === 2 && ld.attempts[1].score === 2 && ld.attempts[1].total === 3, JSON.stringify(ld.attempts));
  ok('old deck: stored questions gained no new fields', ld.questions.every(q => !('answerIndices' in q)) && ld.questions[1].answerIndex === 3);

  // ---- 11. old deck with "All of the above" stored in the MIDDLE: shown last on every shuffle, on resume; picking it is right ----
  const mid = { id: 'legacy2', name: 'Old deck, All of the above in the middle', createdAt: '2026-11-01T10:00:00.000Z', missed: [], attempts: [],
    questions: [
      { id: 'M1', type: 'mc', question: 'What is necessary for the production of x-rays?', choices: ['Time', 'All of the above', 'Shielding', 'Distance'], answerIndex: 1, answer: 'All of the above', explanation: '', stats: { right: 0, wrong: 0 } },
      { id: 'M2', type: 'mc', question: 'Which unit expresses radioactivity?', choices: ['Becquerel', 'Gray', 'Sievert', 'Roentgen'], answerIndex: 0, answer: 'Becquerel', explanation: '', stats: { right: 0, wrong: 0 } },
      { id: 'M3', type: 'mc', question: 'Which of these lower patient dose?', choices: ['None of the above', 'Collimation', 'Both A and B', 'Shielding'], answerIndex: 1, answer: 'Collimation', explanation: '', stats: { right: 0, wrong: 0 } }
    ] };
  await page.evaluate(async j => DeckStore.importJSON(j), JSON.stringify([mid]));
  await reload();
  const openMid = async () => { await page.evaluate(async () => { startQuiz(await DeckStore.get('legacy2'), null, 'all', null, true); }); await waitQuiz(); await page.waitForTimeout(300); };
  await openMid();
  // run order: M2 (answer it, so the run is saved), then M1 = the All-of-the-above question, then M3
  await page.evaluate(() => { const o = { M2: 0, M1: 1, M3: 2 }; quiz.items.sort((a, b) => o[a.id] - o[b.id]); quiz.i = 0; renderQuestion(); });
  await answerAny(); await page.click('#nextBtn');
  let lastEvery = true, orders = new Set();
  for (let k = 0; k < 25; k++) {
    await page.evaluate(() => renderQuestion());
    lastEvery = lastEvery && (await metaLast());
    orders.add((await shownChoices()).slice(0, 3).sort().join('|') + '#' + (await shownChoices()).slice(0, 3).join('|'));
  }
  ok('old deck (All of the above stored 2nd): shown LAST on all 25 re-shuffles', lastEvery, JSON.stringify(await shownChoices()));
  ok('the other choices are still shuffled', orders.size > 1, String(orders.size));
  await page.evaluate(() => { const b = document.querySelector('#screen-quiz .quiz-box'), h = document.querySelector('header'); const off = h && /sticky|fixed/.test(getComputedStyle(h).position) ? h.getBoundingClientRect().height : 0; window.scrollTo(0, Math.max(0, b.getBoundingClientRect().top + window.scrollY - off - 8)); });
  await shot('04-all-of-the-above-question');
  // leave on this question, reload, resume
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await page.waitForTimeout(300);
  await reload(); await myDecks();
  const deckCard2 = page.locator('.deck', { hasText: 'Old deck, All of the above in the middle' });
  await deckCard2.locator('button', { hasText: 'Resume' }).first().click(); await waitQuiz(); await page.waitForTimeout(300);
  ok('resume: back on the All-of-the-above question, still shown last', (await qText()) === mid.questions[0].question && (await metaLast()), (await qText()) + ' ' + JSON.stringify(await shownChoices()));
  await opt_('All of the above').click();
  ok('resume: picking "All of the above" is graded correct (stored answerIndex 1)', /Correct/.test(await fb()), (await fb()) + ' | ' + (await page.textContent('#qScore')));
  await page.click('#nextBtn');
  // other meta choices: None of the above last, "Both A and B" just above it; review list too
  let noneLast = false, comboBefore = false;
  for (let k = 0; k < 6 && (await page.locator('#screen-quiz:not(.hidden)').count()); k++) {
    if ((await qText()) === mid.questions[2].question) {
      const l = await shownChoices();
      noneLast = /none of the above/i.test(l[l.length - 1]); comboBefore = /both a and b/i.test(l[l.length - 2]);
      break;
    }
    await answerAny(); if (await page.locator('#nextBtn:visible').count()) await page.click('#nextBtn');
  }
  ok('"None of the above" is last and "Both A and B" is just above it', noneLast && comboBefore, JSON.stringify(await shownChoices()));
  const stored = (await IDB.readDecks(page)).find(x => x.id === 'legacy2');
  ok('the stored old deck was NOT rewritten (choices still in the saved order, answerIndex 1)', JSON.stringify(stored.questions[0].choices) === JSON.stringify(mid.questions[0].choices) && stored.questions[0].answerIndex === 1, JSON.stringify(stored.questions[0]));
  await myDecks();
  await deckCard2.locator('.btn.ed', { hasText: 'Edit questions' }).first().click();
  await page.waitForSelector('#screen-review:not(.hidden)', { timeout: 10000 });
  const rvLast = await page.locator('#rvList .rv-item', { hasText: mid.questions[0].question }).locator('.rv-ch li').allTextContents();
  ok('review list: "All of the above" listed last (with its ✓)', /all of the above/i.test(rvLast[rvLast.length - 1]) && /\u2713/.test(rvLast[rvLast.length - 1]), JSON.stringify(rvLast));

  ok('no JS errors', errs.length === 0, errs.join(' | '));
  await b.close();
  const failed = results.filter(r => !r).length;
  console.log(failed ? failed + ' CHECK(S) FAILED' : 'ALL ' + results.length + ' CHECKS PASSED');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
