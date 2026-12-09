// "Select all that apply" questions: multi-answer.js (grading, normalizing, compatibility), the Worker copy + parsing,
// graded-exam select-all marks, and the deck-edit.js edit/add paths.   node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const MA = require('../multi-answer.js');
const DE = require('../deck-edit.js');
const QR = require('../quiz-resume.js');
const root = path.join(__dirname, '..');
const worker = fs.readFileSync(path.join(root, 'worker', 'worker.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'upload.html'), 'utf8');
const between = (src, a, b) => src.slice(src.indexOf(a), src.indexOf(b));

const XRAY = ['A source of electrons', 'A way to accelerate the electrons', 'A target to stop the electrons', 'A grid'];
const single = { id: 's1', type: 'mc', question: 'SI unit of absorbed dose?', choices: ['Sievert', 'Gray', 'Becquerel', 'Roentgen'], answerIndex: 1, answer: 'Gray', explanation: '', stats: { right: 2, wrong: 1 } };
const multi = { id: 'm1', type: 'mc', question: 'What is necessary for the production of x-rays?', choices: XRAY.slice(), answerIndex: 0, answerIndices: [0, 1, 2], answer: XRAY.slice(0, 3).join('; '), explanation: '' };
const aota = { id: 'a1', type: 'mc', question: 'What is necessary for the production of x-rays?', choices: ['A source of electrons', 'A way to accelerate them', 'A target', 'All of the above'], answerIndex: 3, answer: 'All of the above', explanation: '' };
const short = { id: 'h1', type: 'short', question: 'ALARA?', choices: [], answerIndex: -1, answer: 'As low as reasonably achievable' };

test('old single-answer questions: one correct index, not select-all, normalize leaves them exactly as they were', () => {
  assert.deepStrictEqual(MA.correct(single), [1]);
  assert.strictEqual(MA.isMulti(single), false);
  assert.strictEqual(MA.answerText(single), 'Gray');
  assert.deepStrictEqual(MA.normalize(single), single);
  assert.deepStrictEqual(MA.normalize(short), Object.assign({}, short));
  assert.deepStrictEqual(MA.correct(short), []);
  assert.ok(!('answerIndices' in MA.normalize(single)), 'no new field is added to single-answer questions');
});

test('select-all questions: the correct set, the answer text', () => {
  assert.deepStrictEqual(MA.correct(multi), [0, 1, 2]);
  assert.ok(MA.isMulti(multi));
  assert.strictEqual(MA.answerText(multi), XRAY.slice(0, 3).join('; '));
  // answerIndices with only one valid index = single answer
  assert.deepStrictEqual(MA.correct(Object.assign({}, single, { answerIndices: [1] })), [1]);
  assert.deepStrictEqual(MA.correct(Object.assign({}, single, { answerIndices: [1, 9, -1, 'x'] })), [1]);
});

test('grading is all-or-nothing and reports right / wrong / missed picks', () => {
  let g = MA.grade(multi, [2, 0, 1]);
  assert.ok(g.ok); assert.deepStrictEqual(g.right, [0, 1, 2]); assert.deepStrictEqual(g.wrong, []); assert.deepStrictEqual(g.missed, []);
  g = MA.grade(multi, [0, 1]);   // partial
  assert.ok(!g.ok); assert.deepStrictEqual(g.missed, [2]); assert.deepStrictEqual(g.wrong, []);
  g = MA.grade(multi, [0, 1, 2, 3]);   // one extra
  assert.ok(!g.ok); assert.deepStrictEqual(g.wrong, [3]);
  g = MA.grade(multi, [3]);
  assert.ok(!g.ok); assert.deepStrictEqual(g.right, []); assert.deepStrictEqual(g.missed, [0, 1, 2]);
  assert.ok(!MA.grade(multi, []).ok, 'no picks is never right');
  assert.ok(MA.grade(multi, [0, 0, 1, 2]).ok, 'duplicate picks are ignored');
  // single-answer questions grade the same way they always did
  assert.ok(MA.grade(single, [1]).ok); assert.ok(!MA.grade(single, [0]).ok); assert.ok(!MA.grade(single, [1, 0]).ok);
});

test('"All of the above" is single answer: only that choice is right; A + B + C is wrong', () => {
  assert.ok(!MA.isMulti(aota));
  assert.ok(MA.grade(aota, [3]).ok);
  assert.ok(!MA.grade(aota, [0, 1, 2]).ok);
  assert.ok(MA.isAllChoice('All of the above')); assert.ok(MA.isAllChoice('D. all of the above.')); assert.ok(MA.isAllChoice('Both of the above'));
  assert.ok(!MA.isAllChoice('All of the above are false statements about scatter'));
  assert.ok(MA.isNoneChoice('None of the above'));
});

test('normalize: AI select-all sets that mean "All of the above" collapse to that one answer', () => {
  // the AI marked A, B, C and D (= All of the above) as correct
  let n = MA.normalize(Object.assign({}, aota, { answerIndex: 0, answerIndices: [0, 1, 2, 3] }));
  assert.strictEqual(n.answerIndex, 3); assert.strictEqual(n.answer, 'All of the above'); assert.ok(!('answerIndices' in n));
  // the AI marked A, B, C (every other choice) when D is "All of the above"
  n = MA.normalize(Object.assign({}, aota, { answerIndex: 0, answerIndices: [0, 1, 2] }));
  assert.strictEqual(n.answerIndex, 3); assert.ok(!MA.isMulti(n));
  // "None of the above" can't be one of several
  n = MA.normalize({ type: 'mc', question: 'q', choices: ['a', 'b', 'c', 'None of the above'], answerIndex: 0, answerIndices: [0, 3], answer: 'x' });
  assert.ok(!MA.isMulti(n)); assert.strictEqual(n.answerIndex, 0); assert.strictEqual(n.answer, 'a');
  // every choice "correct" is not a question: falls back to the single answerIndex
  n = MA.normalize({ type: 'mc', question: 'q', choices: ['a', 'b'], answerIndex: 1, answerIndices: [0, 1], answer: 'b' });
  assert.ok(!MA.isMulti(n)); assert.strictEqual(n.answerIndex, 1);
});

test('normalize: a real select-all set is kept, sorted, de-duplicated; answerIndex/answer follow it', () => {
  const n = MA.normalize({ type: 'mc', question: 'q', choices: XRAY, answerIndex: 3, answerIndices: [2, '0', 2, 7], answer: 'whatever' });
  assert.deepStrictEqual(n.answerIndices, [0, 2]); assert.strictEqual(n.answerIndex, 0); assert.strictEqual(n.answer, XRAY[0] + '; ' + XRAY[2]);
  assert.ok(MA.normalizeAll(null).length === 0);
  const bad = MA.normalize({ type: 'short', question: 'q', choices: [], answerIndex: -1, answerIndices: [0, 1], answer: 'x' });
  assert.ok(!('answerIndices' in bad), 'short answer never carries answerIndices');
});

test('Worker: MULTI_ANSWER_CORE is an exact copy of multi-answer.js (run tools/sync-question-filter.js)', () => {
  const A = '// BEGIN MULTI_ANSWER_CORE', B = '// END MULTI_ANSWER_CORE';
  const mine = between(fs.readFileSync(path.join(root, 'multi-answer.js'), 'utf8'), A, B);
  assert.ok(mine.length > 200);
  assert.strictEqual(between(worker, A, B), mine);
});

// The Worker's sanitize() (AI output -> questions), run on its own with the cores it needs.
const sanitize = new Function(
  between(worker, '// BEGIN QUESTION_FILTER_CORE', '// END QUESTION_FILTER_CORE') +
  between(worker, '// BEGIN MULTI_ANSWER_CORE', '// END MULTI_ANSWER_CORE') +
  between(worker, '// BEGIN GRADED_EXAM_CORE', '// END GRADED_EXAM_CORE') +
  between(worker, 'function cleanStr(', '// Same question object as above') + '\nreturn sanitize;')();

test('Worker parsing: old-shape responses are unchanged; select-all answers are kept; All-of-the-above collapses', () => {
  const old = sanitize([{ type: 'mc', question: 'Unit of absorbed dose?', choices: ['Sievert', 'Gray', 'Becquerel', 'Roentgen'], answerIndex: 1, answer: 'Gray', explanation: 'e', sourceHint: 'Slide 2', requiresVisual: false }], 'mix');
  assert.strictEqual(old.length, 1); assert.ok(!('answerIndices' in old[0])); assert.strictEqual(old[0].answerIndex, 1);
  const out = sanitize([
    { type: 'mc', question: 'What is necessary for the production of x-rays?', choices: XRAY, answerIndex: 0, answerIndices: [0, 1, 2], answer: 'x', explanation: 'e', sourceHint: '', requiresVisual: false },
    { type: 'mc', question: 'Which are needed to make x-rays in the tube?', choices: ['Electrons', 'Acceleration', 'A target', 'All of the above'], answerIndex: 0, answerIndices: [0, 1, 2], answer: 'x', explanation: 'e', sourceHint: '', requiresVisual: false },
    { type: 'mc', question: 'Empty indices list stays single?', choices: ['Lead', 'Copper', 'Tungsten', 'Iron'], answerIndex: 2, answerIndices: [], answer: 'Tungsten', explanation: '', sourceHint: '', requiresVisual: false },
    { type: 'mc', question: 'Bad answerIndex but good set?', choices: ['Lead', 'Copper', 'Tungsten', 'Iron'], answerIndex: 9, answerIndices: [1, 3], answer: '', explanation: '', sourceHint: '', requiresVisual: false }
  ], 'mix');
  assert.strictEqual(out.length, 4);
  assert.deepStrictEqual(out[0].answerIndices, [0, 1, 2]); assert.strictEqual(out[0].answer, XRAY.slice(0, 3).join('; '));
  assert.ok(!('answerIndices' in out[1])); assert.strictEqual(out[1].answerIndex, 3); assert.strictEqual(out[1].answer, 'All of the above');
  assert.ok(!('answerIndices' in out[2])); assert.strictEqual(out[2].answer, 'Tungsten');
  assert.deepStrictEqual(out[3].answerIndices, [1, 3]); assert.strictEqual(out[3].answerIndex, 1);
});

test('Worker prompt + schema: select-all rule for mc/mix only; answerIndices is optional so old behaviour still validates', () => {
  assert.ok(/const SELECT_ALL_RULE = \[/.test(worker));
  assert.strictEqual((worker.match(/type === 'short' \? '' : SELECT_ALL_RULE/g) || []).length, 2, 'Exam Cram + Learn prompts');
  assert.ok(/All of the above" questions are SINGLE answer/.test(worker));
  assert.ok(/answerIndices: \{ type: 'ARRAY', items: \{ type: 'INTEGER' \}/.test(worker));
  const req = /required: \['type', 'question', 'choices', 'answerIndex', 'answer', 'explanation', 'sourceHint', 'requiresVisual'\]/;
  assert.ok(req.test(worker), 'required list unchanged (answerIndices not required)');
  assert.ok(/TEXT_ONLY_RULE/.test(worker) && /requiresVisual/.test(worker), 'picture rule still in place');
  assert.ok(/write \[PICKED\] on EACH chosen line/.test(worker), 'photo reader keeps several marked answers');
});

const GX = new Function(between(worker, '// BEGIN MULTI_ANSWER_CORE', '// END MULTI_ANSWER_CORE') + between(worker, '// BEGIN GRADED_EXAM_CORE', '// END GRADED_EXAM_CORE') + '\nreturn { gxParse, gxTrustedSet, gxApply };')();
const EXAM = [
  '--- Photo 1 ---',
  '1. What is necessary for the production of x-rays? (Select all that apply) [MARKED CORRECT]',
  'A. A source of electrons [PICKED]',
  'B. A way to accelerate the electrons [PICKED]',
  'C. A target to stop the electrons [PICKED]',
  'D. A grid',
  '2. Which of these lower patient dose? [MARKED WRONG] [CORRECTION: A, C]',
  'A. Collimation [PICKED]',
  'B. Lower mAs only on large patients',
  'C. Shielding',
  'D. Longer exposure time',
  '3. What does kVp control? [MARKED CORRECT]',
  'A. Quantity',
  'B. Quality [PICKED]',
  'C. Size',
  'D. Time'
].join('\n');
const mcq = (question, choices, answerIndex) => ({ type: 'mc', question, choices, answerIndex, answer: choices[answerIndex], explanation: '', sourceHint: '' });

test('graded exams: several [PICKED] marks (or a correction like "A, C") make a select-all question with every marked answer', () => {
  const b = GX.gxParse(EXAM);
  assert.strictEqual(b[0].picks.length, 3); assert.strictEqual(b[0].picked.letter, 'A', 'first pick still in .picked (old code path)');
  assert.deepStrictEqual(GX.gxTrustedSet(b[1]), ['Collimation', 'Shielding']);
  assert.deepStrictEqual(GX.gxTrustedSet(b[2]), ['Quality']);
  const qs = [
    mcq('What is necessary for the production of x-rays?', XRAY, 0),                                     // AI kept one answer
    mcq('Which of these lower patient dose?', ['Collimation', 'Lower mAs only on large patients', 'Shielding', 'Longer exposure time'], 0),
    Object.assign(mcq('What does kVp control?', ['Quantity', 'Quality', 'Size', 'Time'], 1), { answerIndices: [0, 1] })   // AI wrongly made it select-all
  ];
  const r = GX.gxApply(qs, EXAM);
  assert.deepStrictEqual(qs[0].answerIndices, [0, 1, 2]); assert.strictEqual(qs[0].gradedFrom, 'marked');
  assert.deepStrictEqual(qs[1].answerIndices, [0, 2]); assert.strictEqual(qs[1].gradedFrom, 'correction');
  assert.ok(!('answerIndices' in qs[2]), 'a single marked answer stays single'); assert.strictEqual(qs[2].answerIndex, 1);
  assert.strictEqual(r.fixed, 3);
});

const mkDeck = () => ({ id: 'd', questions: [Object.assign({}, single, { choices: single.choices.slice() }), Object.assign({}, multi, { choices: XRAY.slice(), answerIndices: [0, 1, 2] })], missed: [] });

test('edit: marking 2+ correct makes it select-all; back to 1 makes it single; restore brings the AI version back', () => {
  const d = mkDeck();
  let r = DE.applyEdit(d, 's1', { question: single.question, choices: single.choices, answerIndices: [1, 0], explanation: '' });
  assert.ok(r.ok);
  let q = d.questions[0];
  assert.deepStrictEqual(q.answerIndices, [0, 1]); assert.strictEqual(q.answerIndex, 0); assert.strictEqual(q.answer, 'Sievert; Gray'); assert.ok(q.editedByUser);
  assert.ok(!('answerIndices' in q.original), 'the original (single) is kept without the new field');
  r = DE.applyEdit(d, 's1', { question: single.question, choices: single.choices, answerIndices: [1], explanation: '' });
  assert.ok(r.ok); assert.ok(!('answerIndices' in q)); assert.strictEqual(q.answerIndex, 1); assert.ok(!q.editedByUser, 'edited back to the original');
  // multi -> edit -> restore
  r = DE.applyEdit(d, 'm1', { question: multi.question, choices: XRAY, answerIndices: [0, 1], explanation: '' });
  q = d.questions[1]; assert.deepStrictEqual(q.answerIndices, [0, 1]); assert.deepStrictEqual(q.original.answerIndices, [0, 1, 2]);
  assert.ok(DE.restoreOriginal(d, 'm1').ok); assert.deepStrictEqual(q.answerIndices, [0, 1, 2]);
  // saving a select-all question unchanged is "no change"
  assert.strictEqual(DE.applyEdit(d, 'm1', { question: multi.question, choices: XRAY, answerIndices: [0, 1, 2], explanation: '' }).changed, false);
  // old callers that send only answerIndex still work (single answer)
  assert.ok(DE.applyEdit(d, 's1', { question: single.question, choices: single.choices, answerIndex: 2, explanation: '' }).ok);
  assert.strictEqual(d.questions[0].answer, 'Becquerel');
});

test('edit: deleting a choice that was marked correct updates the correct set; add/delete stays within 2-6 choices', () => {
  const d = mkDeck();
  // the form sends the remaining choices and the boxes still ticked: C (index 2) was deleted, A and B stay correct
  let r = DE.applyEdit(d, 'm1', { question: multi.question, choices: [XRAY[0], XRAY[1], XRAY[3]], answerIndices: [0, 1], explanation: '' });
  assert.ok(r.ok); let q = d.questions[1];
  assert.deepStrictEqual(q.choices, [XRAY[0], XRAY[1], XRAY[3]]); assert.deepStrictEqual(q.answerIndices, [0, 1]); assert.strictEqual(q.answer, XRAY[0] + '; ' + XRAY[1]);
  // deleting down to one correct answer makes it single answer
  r = DE.applyEdit(d, 'm1', { question: multi.question, choices: [XRAY[0], XRAY[3]], answerIndices: [0], explanation: '' });
  assert.ok(r.ok); assert.ok(!('answerIndices' in q)); assert.strictEqual(q.answerIndex, 0);
  // add choices: 6 is the most, 2 the fewest
  assert.ok(DE.applyEdit(d, 'm1', { question: multi.question, choices: ['a', 'b', 'c', 'd', 'e', 'f'], answerIndices: [0, 5], explanation: '' }).ok);
  assert.ok(!DE.applyEdit(d, 'm1', { question: multi.question, choices: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], answerIndices: [0], explanation: '' }).ok);
  assert.ok(!DE.applyEdit(d, 'm1', { question: multi.question, choices: ['a'], answerIndices: [0], explanation: '' }).ok);
});

test('edit: refusals (nothing marked, "All of the above" with others, every choice correct, out of range)', () => {
  const d = mkDeck();
  const tryEdit = (choices, answerIndices) => DE.applyEdit(d, 'm1', { question: 'q?', choices, answerIndices, explanation: '' });
  assert.match(tryEdit(XRAY, []).error, /correct/i);
  assert.match(tryEdit(['a', 'b', 'c', 'All of the above'], [0, 3]).error, /single answer/i);
  assert.ok(tryEdit(['a', 'b', 'c', 'All of the above'], [3]).ok, '"All of the above" alone is fine');
  assert.match(tryEdit(['a', 'b'], [0, 1]).error, /every answer/i);
  assert.ok(!tryEdit(XRAY, [0, 9]).ok);
});

test('add your own: two marked answers make a select-all question; blank answers are dropped and the marks follow', () => {
  const d = { questions: [], missed: [] };
  const r = DE.addQuestion(d, { question: 'What is necessary for the production of x-rays?', choices: [XRAY[0], '', XRAY[1], XRAY[3], XRAY[2]], answerIndices: [0, 2, 4], explanation: '' });
  assert.ok(r.ok, r.error);
  assert.deepStrictEqual(r.question.choices, [XRAY[0], XRAY[1], XRAY[3], XRAY[2]]);
  assert.deepStrictEqual(r.question.answerIndices, [0, 1, 3]); assert.strictEqual(r.question.answerIndex, 0); assert.ok(r.question.addedByUser);
  // one mark = a normal single-answer question with no answerIndices field
  const r2 = DE.addQuestion(d, { question: 'Unit?', choices: ['Gray', 'Sievert'], answerIndices: [0], explanation: '' });
  assert.ok(r2.ok); assert.ok(!('answerIndices' in r2.question));
  assert.match(DE.addQuestion(d, { question: 'Q?', choices: ['a', 'b', ''], answerIndices: [0, 2] }).error, /empty/);
  assert.match(DE.addQuestion(d, { question: 'Q?', choices: ['a', 'b'], answerIndices: [] }).error, /correct/);
});

test('resume: a saved run on a deck with select-all questions restores exactly like before (state shape unchanged)', () => {
  const deck = { id: 'd1', questions: [single, multi, aota, short].map(q => Object.assign({}, q)) };
  const now = Date.now();
  const s = { v: 1, deckId: 'd1', mode: 'all', order: ['s1', 'm1', 'a1', 'h1'], i: 2, score: 1, missed: ['m1'], answers: { s1: 'right', m1: 'wrong' }, startedAt: new Date(now - 6e4).toISOString(), updatedAt: new Date(now - 1e3).toISOString() };
  const p = QR.restore(deck, s, now);
  assert.ok(p); assert.strictEqual(p.next, 2); assert.strictEqual(p.score, 1); assert.deepStrictEqual(p.missed, ['m1']);
});

test('page wiring: multi-answer.js loads before deck-edit.js; quiz, review, results, share and AI parsing use it', () => {
  const m = html.indexOf('src="./multi-answer.js?v='), e = html.indexOf('src="./deck-edit.js?v=');
  assert.ok(m > 0 && m < e, 'multi-answer.js before deck-edit.js');
  assert.ok(html.includes('function renderMulti') && html.includes('function answerMulti') && html.includes('Select all that apply'));
  assert.ok(/QuestionFilter\.split\(MultiAnswer\.orderAll\(MultiAnswer\.normalizeAll\(data\.questions\)\)\)/.test(html), 'AI responses are normalized + meta choices moved last');
  assert.ok(/if \(MultiAnswer\.isMulti\(q\)\) o\.answerIndices = MultiAnswer\.correct\(q\)/.test(html), 'share copies keep the correct set');
  assert.ok(/o\.answerIndices = q\.answerIndices\.slice\(0, 12\); o = MultiAnswer\.normalize\(o\)/.test(html), 'opening a share link keeps it');
  assert.ok(/answerIndices: MultiAnswer\.correct\(q\)/.test(html), '"This answer is right" keeps a select-all set');
});

// ---- "All of the above" / "None of the above" / "Both A and B" always LAST ----
test('meta choices are recognised loosely: case, punctuation, wording, letter combos; normal choices are not', () => {
  for (const s of ['All of the above', 'all of the above.', 'ALL OF THESE', 'All the above', 'D. All of the above', '(d) all of the above!', 'Both of the above']) assert.ok(MA.isMetaChoice(s), s);
  for (const s of ['None of the above', 'neither of these', 'None of the above are correct']) assert.strictEqual(MA.metaRank(s), 2, s);
  for (const s of ['Both A and B', 'A and C', 'A, B, and C', 'A & D', 'A and B only', 'Choices A and B', 'a and c.']) assert.ok(MA.isComboChoice(s), s);
  for (const s of ['Time', 'A and C fibers', 'A', 'Both hands', 'All light', 'None', 'All of the above are false statements', 'A and A']) assert.ok(!MA.isMetaChoice(s), s);
});

test('display order: meta choices go last after any shuffle; stored indexes are untouched', () => {
  const ch = ['Time', 'All of the above', 'Shielding', 'Distance'];
  for (let k = 0; k < 40; k++) {
    const sh = ch.map((c, i) => ({ c, i })).sort(() => Math.random() - 0.5);
    const d = MA.orderForDisplay(sh);
    assert.strictEqual(d[d.length - 1].c, 'All of the above');
    assert.deepStrictEqual(d.map(o => o.i).sort(), [0, 1, 2, 3]);
    assert.deepStrictEqual(d.slice(0, 3), sh.filter(o => o.c !== 'All of the above'), 'normal choices keep the shuffled order');
  }
  const two = MA.orderForDisplay([{ c: 'None of the above', i: 0 }, { c: 'x', i: 1 }, { c: 'All of the above', i: 2 }, { c: 'y', i: 3 }]);
  assert.deepStrictEqual(two.map(o => o.c), ['x', 'y', 'All of the above', 'None of the above']);
  assert.deepStrictEqual(MA.orderForDisplay([]), []);
});

test('old deck with "All of the above" stored in the middle: reordering moves it last and remaps answerIndex (grading still right)', () => {
  const old = { id: 'o1', type: 'mc', question: 'Which are cardinal principles of radiation protection?', choices: ['Time', 'All of the above', 'Shielding', 'Distance'], answerIndex: 1, answer: 'All of the above' };
  const n = MA.orderChoices(old);
  assert.deepStrictEqual(n.choices, ['Time', 'Shielding', 'Distance', 'All of the above']);
  assert.strictEqual(n.answerIndex, 3); assert.strictEqual(n.choices[n.answerIndex], 'All of the above');
  assert.ok(MA.grade(n, [3]).ok); assert.ok(!MA.grade(n, [0]).ok);
  assert.ok(MA.grade(old, [1]).ok, 'the stored (un-reordered) question still grades the same by index');
  assert.strictEqual(old.choices[1], 'All of the above', 'input not mutated');
  // a normal correct answer that sat after the meta choice moves up one
  const o2 = MA.orderChoices({ type: 'mc', choices: ['All of the above', 'Time', 'Shielding'], answerIndex: 2, answer: 'Shielding' });
  assert.deepStrictEqual(o2.choices, ['Time', 'Shielding', 'All of the above']); assert.strictEqual(o2.answerIndex, 1);
  // already last: same object back (nothing rewritten)
  const ok = { type: 'mc', choices: ['Time', 'Shielding', 'All of the above'], answerIndex: 2 };
  assert.strictEqual(MA.orderChoices(ok), ok);
  assert.strictEqual(MA.orderChoices(short), short);
});

test('select-all questions: answerIndices remapped when a meta choice moves; original (AI version) reordered too', () => {
  const m = MA.orderChoices({ type: 'mc', choices: ['A1', 'None of the above', 'B2', 'C3'], answerIndex: 0, answerIndices: [0, 3], answer: 'A1; C3' });
  assert.deepStrictEqual(m.choices, ['A1', 'B2', 'C3', 'None of the above']); assert.deepStrictEqual(m.answerIndices, [0, 2]); assert.strictEqual(m.answerIndex, 0);
  const e = MA.orderChoices({ type: 'mc', choices: ['x', 'y', 'z'], answerIndex: 0,
    original: { type: 'mc', choices: ['All of the above', 'x', 'y'], answerIndex: 0 } });
  assert.deepStrictEqual(e.choices, ['x', 'y', 'z'], 'current choices unchanged');
  assert.deepStrictEqual(e.original.choices, ['x', 'y', 'All of the above']); assert.strictEqual(e.original.answerIndex, 2);
});

test('Worker: generated questions get meta choices moved last (orderChoices after sanitize)', () => {
  assert.ok(/for \(let i = 0; i < made\.length; i\+\+\) made\[i\] = maOrderChoices\(made\[i\]\)/.test(worker));
  assert.ok(/sanitize\(p\.questions, type\)\.slice\(0, count\)\.map\(maOrderChoices\)/.test(worker));
  assert.ok(/ALWAYS put "All of the above", "None of the above"/.test(worker), 'prompt tells the AI');
});

test('edit + add your own: a typed "All of the above" that is not last is moved last on save, correct marks follow', () => {
  const d = { questions: [{ id: 'q1', type: 'mc', question: 'Cardinal principles?', choices: ['Time', 'Distance', 'Shielding', 'kVp'], answerIndex: 0, answer: 'Time' }], missed: [] };
  let r = DE.applyEdit(d, 'q1', { question: 'Cardinal principles?', choices: ['Time', 'All of the above', 'Distance', 'Shielding'], answerIndices: [1], explanation: '' });
  assert.ok(r.ok, r.error); let q = d.questions[0];
  assert.deepStrictEqual(q.choices, ['Time', 'Distance', 'Shielding', 'All of the above']); assert.strictEqual(q.answerIndex, 3); assert.strictEqual(q.answer, 'All of the above');
  const d2 = { questions: [] };
  r = DE.addQuestion(d2, { question: 'Which are parts of the tube?', choices: ['Cathode', 'Both A and B', 'Anode', 'Grid'], answerIndices: [0, 2], explanation: '' });
  assert.ok(r.ok, r.error);
  assert.deepStrictEqual(r.question.choices, ['Cathode', 'Anode', 'Grid', 'Both A and B']); assert.deepStrictEqual(r.question.answerIndices, [0, 1]);
});
