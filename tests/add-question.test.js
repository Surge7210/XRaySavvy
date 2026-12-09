// "Add your own question": deck-edit.js addQuestion + the filter exemption + page wiring.   node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const DE = require('../deck-edit.js');
const QF = require('../question-filter.js');
const html = fs.readFileSync(path.join(__dirname, '..', 'upload.html'), 'utf8');

const mkDeck = () => ({ id: 'd1', missed: [], questions: [
  { id: 'q1', type: 'mc', question: 'Unit of absorbed dose?', choices: ['Sievert', 'Gray'], answerIndex: 1, answer: 'Gray', stats: { right: 0, wrong: 0 } }] });
const good = { question: 'What does ALARA stand for?', choices: ['As Low As Reasonably Achievable', 'All Light And Radiation Allowed', '', ''], answerIndex: 0, explanation: 'Dose principle.' };

test('adds an MC question to the END of the deck with addedByUser, id, stats; blank answers are dropped', () => {
  const d = mkDeck();
  const r = DE.addQuestion(d, good);
  assert.ok(r.ok && r.changed);
  assert.strictEqual(d.questions.length, 2);
  const q = d.questions[1];
  assert.strictEqual(q, r.question);
  assert.strictEqual(q.type, 'mc'); assert.strictEqual(q.addedByUser, true); assert.ok(q.addedAt && q.id);
  assert.deepStrictEqual(q.choices, ['As Low As Reasonably Achievable', 'All Light And Radiation Allowed']);
  assert.strictEqual(q.answerIndex, 0); assert.strictEqual(q.answer, 'As Low As Reasonably Achievable');
  assert.strictEqual(q.explanation, 'Dose principle.');
  assert.deepStrictEqual(q.stats, { right: 0, wrong: 0 });
});
test('the correct index follows its answer after blank rows above it are dropped', () => {
  const d = mkDeck();
  DE.addQuestion(d, { question: 'Q?', choices: ['', 'wrong', '', 'right'], answerIndex: 3 });
  const q = d.questions[1];
  assert.deepStrictEqual(q.choices, ['wrong', 'right']); assert.strictEqual(q.answerIndex, 1); assert.strictEqual(q.answer, 'right');
});
test('true/false is just two answers', () => {
  const d = mkDeck();
  const r = DE.addQuestion(d, { question: 'The anode is the positive side.', choices: ['True', 'False'], answerIndex: 0 });
  assert.ok(r.ok); assert.deepStrictEqual(r.question.choices, ['True', 'False']); assert.strictEqual(r.question.answer, 'True');
});
test('up to 6 answers; 7 is refused', () => {
  const d = mkDeck();
  assert.ok(DE.addQuestion(d, { question: 'Q?', choices: ['a', 'b', 'c', 'd', 'e', 'f'], answerIndex: 5 }).ok);
  assert.ok(!DE.addQuestion(d, { question: 'Q?', choices: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], answerIndex: 0 }).ok);
});
test('validation: empty question, <2 answers, no correct chosen, correct one blank, duplicate answers', () => {
  const bad = x => { const d = mkDeck(); const r = DE.addQuestion(d, x); assert.ok(!r.ok, JSON.stringify(x)); assert.ok(r.error); assert.strictEqual(d.questions.length, 1); return r.error; };
  bad({ question: '   ', choices: ['a', 'b'], answerIndex: 0 });
  bad({ question: 'Q?', choices: ['a', '', '', ''], answerIndex: 0 });
  bad({ question: 'Q?', choices: ['a', 'b', '', ''], answerIndex: -1 });
  assert.match(bad({ question: 'Q?', choices: ['a', 'b', '', ''], answerIndex: 2 }), /empty/);
  bad({ question: 'Q?', choices: ['same', 'Same'], answerIndex: 0 });
  bad(null);
});
test('the same id is never added twice (retry / stored copy)', () => {
  const d = mkDeck();
  const r1 = DE.addQuestion(d, Object.assign({ id: 'u1' }, good));
  const r2 = DE.addQuestion(d, Object.assign({ id: 'u1' }, good));
  assert.ok(r1.changed && r2.ok && !r2.changed); assert.strictEqual(d.questions.length, 2);
});
test('added questions survive every picture/page filter (even ones that mention slides)', () => {
  const q = { id: 'x', type: 'mc', question: 'Which of these is on page 5 of the notes?', choices: ['See figure 3', 'Refer to the slide', 'b', 'c'], answerIndex: 0, answer: 'See figure 3', requiresVisual: true };
  assert.ok(QF.reason(q), 'sanity: the filter would drop this');
  assert.strictEqual(QF.reason(Object.assign({}, q, { addedByUser: true })), '');
  assert.strictEqual(QF.reason(Object.assign({}, q, { addedByOwner: true })), '');
  const s = QF.split([q, Object.assign({}, q, { id: 'y', addedByUser: true })], true);
  assert.deepStrictEqual(s.kept.map(x => x.id), ['y']); assert.strictEqual(s.dropped.length, 1);
});
test('editing an added question keeps it "added", makes no original, and it can still be deleted', () => {
  const d = mkDeck(); const r = DE.addQuestion(d, good); const id = r.question.id;
  const e = DE.applyEdit(d, id, { question: 'ALARA means?', choices: ['As Low As Reasonably Achievable', 'Nothing'], answerIndex: 0, explanation: '' });
  assert.ok(e.ok && e.changed);
  const q = DE.find(d, id);
  assert.strictEqual(q.addedByUser, true); assert.strictEqual(q.original, undefined); assert.strictEqual(q.editedByUser, undefined);
  assert.strictEqual(q.question, 'ALARA means?');
  assert.ok(!DE.restoreOriginal(d, id).ok);
  assert.ok(DE.deleteQuestion(d, id).ok);
  assert.strictEqual(d.questions.length, 1); assert.strictEqual(d.removedByUser[0].id, id);
});
test('page wiring: ＋ in the quiz, add rows in the review list, tag, mutate + share flags, versions bumped', () => {
  assert.ok(html.includes('id="qAddBtn"'));
  assert.ok(html.includes('id="rvAddTop"') && html.includes('id="rvAddBottom"'));
  assert.ok(html.includes('function rvAddRows') && html.includes('openAdder') && html.includes("'add'"));
  assert.ok(html.includes('q-added-tag') && html.includes('Added by you'));
  assert.ok(/o\.addedByUser = true/.test(html), 'share snapshot carries the flag');
  assert.ok(/o\.addedByOwner = true/.test(html), 'viewer keeps it so the copy is not filtered');
  assert.ok(Number((/deck-edit\.js\?v=(\d+)/.exec(html) || [])[1]) >= 4 && /question-filter\.js\?v=3/.test(html))   // v=5: select-all answers;
  assert.ok(/<!-- build:\w+ -->/.test(html) && /<!-- build:\w+ -->/.test(html) && html.includes('rv-form-open') && html.includes('function rvSyncBar'));
});
