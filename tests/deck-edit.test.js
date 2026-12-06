// Run with:  node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const DE = require('../deck-edit.js');
const QF = require('../question-filter.js');

const mkDeck = () => ({
  id: 'd1', missed: ['q1'],
  questions: [
    { id: 'q1', type: 'mc', question: 'What is the SI unit of absorbed dose?', choices: ['Sievert', 'Gray', 'Becquerel', 'Coulomb/kg'], answerIndex: 0, answer: 'Sievert', explanation: 'Because.', stats: { right: 1, wrong: 2 } },
    { id: 'q2', type: 'short', question: 'What does ALARA stand for?', choices: [], answerIndex: -1, answer: 'As Low As Reasonable', explanation: '' },
    { id: 'q3', type: 'mc', question: 'Pick one', choices: ['a1', 'b1'], answerIndex: 1, answer: 'b1' }
  ]
});
const goodMc = { question: 'What is the SI unit of absorbed dose?', choices: ['Sievert', 'Gray', 'Becquerel', 'Coulomb/kg'], answerIndex: 1, explanation: 'Gray = J/kg.' };

test('edit fixes the correct answer, keeps original, flags editedByUser, keeps stats and id', () => {
  const d = mkDeck();
  const r = DE.applyEdit(d, 'q1', goodMc);
  assert.ok(r.ok && r.changed);
  const q = d.questions[0];
  assert.strictEqual(q.answer, 'Gray'); assert.strictEqual(q.answerIndex, 1);
  assert.strictEqual(q.editedByUser, true); assert.ok(q.editedAt);
  assert.strictEqual(q.original.answer, 'Sievert'); assert.strictEqual(q.original.answerIndex, 0);
  assert.deepStrictEqual(q.stats, { right: 1, wrong: 2 });
  assert.strictEqual(q.id, 'q1');
});
test('second edit keeps the FIRST original', () => {
  const d = mkDeck();
  DE.applyEdit(d, 'q1', goodMc);
  DE.applyEdit(d, 'q1', Object.assign({}, goodMc, { question: 'Absorbed dose unit?' }));
  assert.strictEqual(d.questions[0].original.question, 'What is the SI unit of absorbed dose?');
  assert.strictEqual(d.questions[0].original.answer, 'Sievert');
});
test('an edit that changes nothing is a no-op (no flag)', () => {
  const d = mkDeck();
  const r = DE.applyEdit(d, 'q1', { question: d.questions[0].question, choices: d.questions[0].choices, answerIndex: 0, explanation: 'Because.' });
  assert.ok(r.ok && !r.changed);
  assert.strictEqual(d.questions[0].editedByUser, undefined);
  assert.strictEqual(d.questions[0].original, undefined);
});
test('editing back to the original clears the edited flag', () => {
  const d = mkDeck();
  DE.applyEdit(d, 'q1', goodMc);
  DE.applyEdit(d, 'q1', { question: 'What is the SI unit of absorbed dose?', choices: ['Sievert', 'Gray', 'Becquerel', 'Coulomb/kg'], answerIndex: 0, explanation: 'Because.' });
  assert.strictEqual(d.questions[0].editedByUser, undefined);
  assert.strictEqual(d.questions[0].original, undefined);
});
test('restoreOriginal puts the AI version back', () => {
  const d = mkDeck();
  DE.applyEdit(d, 'q1', goodMc);
  const r = DE.restoreOriginal(d, 'q1');
  assert.ok(r.ok);
  const q = d.questions[0];
  assert.strictEqual(q.answer, 'Sievert'); assert.strictEqual(q.explanation, 'Because.');
  assert.strictEqual(q.editedByUser, undefined); assert.strictEqual(q.original, undefined);
  assert.ok(!DE.restoreOriginal(d, 'q1').ok);
});
test('short answer edit', () => {
  const d = mkDeck();
  const r = DE.applyEdit(d, 'q2', { question: 'What does ALARA stand for?', answer: 'As Low As Reasonably Achievable', explanation: 'Keep dose down.' });
  assert.ok(r.ok && r.changed);
  const q = d.questions[1];
  assert.strictEqual(q.answer, 'As Low As Reasonably Achievable'); assert.deepStrictEqual(q.choices, []); assert.strictEqual(q.answerIndex, -1);
  assert.strictEqual(q.explanation, 'Keep dose down.');
});
test('validation rejects bad edits and leaves the question untouched', () => {
  const d = mkDeck(); const before = JSON.stringify(d);
  const bad = [
    ['q1', Object.assign({}, goodMc, { question: '   ' })],
    ['q1', Object.assign({}, goodMc, { choices: ['Sievert', '', 'Becquerel', 'Coulomb/kg'] })],
    ['q1', Object.assign({}, goodMc, { choices: ['Gray', 'gray', 'Becquerel', 'Coulomb/kg'] })],
    ['q1', Object.assign({}, goodMc, { choices: ['one'] })],
    ['q1', Object.assign({}, goodMc, { answerIndex: 9 })],
    ['q1', Object.assign({}, goodMc, { answerIndex: -1 })],
    ['q2', { question: 'x', answer: '  ' }],
    ['nope', goodMc]
  ];
  for (const [id, e] of bad) { const r = DE.applyEdit(d, id, e); assert.strictEqual(r.ok, false, JSON.stringify(e)); assert.ok(r.error); }
  assert.strictEqual(JSON.stringify(d), before);
});
test('deleteQuestion removes it, clears missed, and keeps a copy in removedByUser', () => {
  const d = mkDeck();
  const r = DE.deleteQuestion(d, 'q1');
  assert.ok(r.ok);
  assert.deepStrictEqual(d.questions.map(q => q.id), ['q2', 'q3']);
  assert.deepStrictEqual(d.missed, []);
  assert.strictEqual(d.removedByUser.length, 1); assert.strictEqual(d.removedByUser[0].id, 'q1'); assert.ok(d.removedByUser[0].removedAt);
  assert.ok(!DE.deleteQuestion(d, 'q1').ok);
});
test('removedByUser keeps only the newest 100', () => {
  const d = { questions: [], missed: [] };
  for (let i = 0; i < 105; i++) d.questions.push({ id: 'x' + i, type: 'short', question: 'q' + i, answer: 'a', choices: [], answerIndex: -1 });
  for (let i = 0; i < 105; i++) DE.deleteQuestion(d, 'x' + i);
  assert.strictEqual(d.removedByUser.length, 100);
  assert.strictEqual(d.removedByUser[99].id, 'x104');
});
test('a user-edited question is exempt from the visual filter; an unedited one with the same text is not', () => {
  const text = 'Which structure is indicated by the arrow?';
  const q = { id: 'v1', type: 'mc', question: text, choices: ['Radius', 'Ulna', 'Humerus', 'Scapula'], answerIndex: 0, answer: 'Radius' };
  assert.ok(QF.reason(q), 'unedited picture question is dropped');
  assert.ok(QF.reason(q, true), 'also in saved-deck (hard) mode');
  const d = { questions: [Object.assign({}, q)], missed: [] };
  DE.applyEdit(d, 'v1', { question: text + ' (the arrow points to the radius)', choices: q.choices, answerIndex: 0, explanation: '' });
  assert.strictEqual(QF.reason(d.questions[0]), '');
  assert.strictEqual(QF.reason(d.questions[0], true), '');
  const r = QF.split([d.questions[0], q]);
  assert.strictEqual(r.kept.length, 1); assert.strictEqual(r.kept[0].editedByUser, true); assert.strictEqual(r.dropped.length, 1);
});
test('editing clears a requiresVisual flag the model left on the question', () => {
  const d = { questions: [{ id: 'r1', type: 'short', question: 'Name it', answer: 'x', choices: [], answerIndex: -1, requiresVisual: true }], missed: [] };
  DE.applyEdit(d, 'r1', { question: 'Name the bone that forms the lateral malleolus', answer: 'Fibula' });
  assert.strictEqual(d.questions[0].requiresVisual, undefined);
  assert.strictEqual(QF.reason(d.questions[0]), '');
});
test('"check this answer" flag: saving unchanged confirms it, and a real edit clears it too', () => {
  const mk = () => ({ questions: [{ id: 'u1', type: 'mc', question: 'Pick one', choices: ['A1', 'B1', 'C1', 'D1'], answerIndex: 1, answer: 'B1', explanation: '', answerUncertain: true, uncertainReason: 'not sure' }], missed: [] });
  const d = mk();
  const same = DE.applyEdit(d, 'u1', { question: 'Pick one', choices: ['A1', 'B1', 'C1', 'D1'], answerIndex: 1, explanation: '' });
  assert.ok(same.ok && same.changed);
  assert.strictEqual(d.questions[0].answerUncertain, undefined); assert.strictEqual(d.questions[0].uncertainReason, undefined);
  assert.strictEqual(d.questions[0].editedByUser, undefined, 'confirming is not an edit');
  const d2 = mk();
  DE.applyEdit(d2, 'u1', { question: 'Pick one', choices: ['A1', 'B1', 'C1', 'D1'], answerIndex: 2, explanation: '' });
  assert.strictEqual(d2.questions[0].answerUncertain, undefined); assert.strictEqual(d2.questions[0].answer, 'C1');
  const d3 = { questions: [{ id: 'u2', type: 'short', question: 'q', answer: 'a', choices: [], answerIndex: -1 }], missed: [] };
  assert.strictEqual(DE.applyEdit(d3, 'u2', { question: 'q', answer: 'a' }).changed, false);
});
