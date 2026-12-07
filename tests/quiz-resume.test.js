// Run with:  node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const QR = require('../quiz-resume.js');

const NOW = Date.parse('2026-12-06T20:00:00Z');
const iso = ms => new Date(ms).toISOString();
const ids = n => Array.from({ length: n }, (_, i) => 'q' + (i + 1));
const mkDeck = (n = 10, extra = {}) => Object.assign({ id: 'd1', questions: ids(n).map(id => ({ id, type: 'mc', question: 'Q ' + id, choices: ['a', 'b'], answerIndex: 0, answer: 'a' })) }, extra);
const mkSess = (o = {}) => Object.assign({
  v: 1, deckId: 'd1', shareId: null, mode: 'all', label: null, cram: false, order: ids(10), i: 4, score: 3, missed: ['q2'],
  answers: { q1: 'right', q2: 'wrong', q3: 'right', q4: 'override' }, startedAt: iso(NOW - 600000), updatedAt: iso(NOW - 60000)
}, o);

test('a normal saved run restores exactly: order, position, score, answers, missed', () => {
  const p = QR.restore(mkDeck(), mkSess(), NOW);
  assert.deepStrictEqual(p.ids, ids(10));
  assert.strictEqual(p.next, 4); assert.strictEqual(p.total, 10); assert.strictEqual(p.score, 3);
  assert.deepStrictEqual(p.missed, ['q2']);
  assert.deepStrictEqual(p.answers, { q1: 'right', q2: 'wrong', q3: 'right', q4: 'override' });
  assert.strictEqual(p.done, false); assert.strictEqual(p.mode, 'all');
});

test('button label: "▶ Resume · Q 23 of 50"', () => {
  const order = ids(50), answers = {}; order.slice(0, 22).forEach(id => { answers[id] = 'right'; });
  const p = QR.restore(mkDeck(50), mkSess({ order, i: 22, score: 22, answers, missed: [] }), NOW);
  assert.strictEqual(QR.buttonLabel(p), '\u25B6 Resume \u00B7 Q 23 of 50');
  assert.strictEqual(QR.buttonLabel(Object.assign({}, p, { mode: 'missed' })), '\u25B6 Resume missed \u00B7 Q 23 of 50');
  assert.strictEqual(QR.buttonLabel(Object.assign({}, p, { done: true })), '\u25B6 See results');
});

test('a deleted question is skipped and the counts stay consistent', () => {
  const deck = mkDeck(); deck.questions = deck.questions.filter(q => q.id !== 'q2' && q.id !== 'q7');   // one answered, one still to come
  const p = QR.restore(deck, mkSess(), NOW);
  assert.deepStrictEqual(p.ids, ['q1', 'q3', 'q4', 'q5', 'q6', 'q8', 'q9', 'q10']);
  assert.strictEqual(p.total, 8); assert.strictEqual(p.next, 3);     // q1,q3,q4 are still answered -> next is Q4 of 8
  assert.strictEqual(p.score, 3);                                     // right, right, override
  assert.deepStrictEqual(p.missed, []);                               // the missed one was deleted
  assert.deepStrictEqual(Object.keys(p.answers).sort(), ['q1', 'q3', 'q4']);
  assert.strictEqual(p.droppedCount, 2);
});

test('deleting an answered CORRECT question lowers the score with it', () => {
  const deck = mkDeck(); deck.questions = deck.questions.filter(q => q.id !== 'q1');
  const p = QR.restore(deck, mkSess(), NOW);
  assert.strictEqual(p.next, 3); assert.strictEqual(p.score, 2);
});

test('an edited question keeps its place (same id)', () => {
  const deck = mkDeck(); deck.questions[5] = Object.assign({}, deck.questions[5], { question: 'Fixed wording', editedByUser: true, original: {} });
  const p = QR.restore(deck, mkSess(), NOW);
  assert.deepStrictEqual(p.ids, ids(10)); assert.strictEqual(p.next, 4);
});

test('a question added by the student since the save goes on the end of a full run', () => {
  const deck = mkDeck(); deck.questions.push({ id: 'mine1', type: 'mc', question: 'Mine', choices: ['x', 'y'], answerIndex: 1, answer: 'y', addedByUser: true });
  const p = QR.restore(deck, mkSess(), NOW);
  assert.deepStrictEqual(p.ids, ids(10).concat('mine1'));
  assert.strictEqual(p.total, 11); assert.strictEqual(p.next, 4); assert.strictEqual(p.addedCount, 1);
});

test('...but not onto a "missed only" run, and a question that was already in the run is not added twice', () => {
  const deck = mkDeck(); deck.questions.push({ id: 'mine1', type: 'mc', question: 'Mine', choices: ['x', 'y'], answerIndex: 1, answer: 'y', addedByUser: true });
  const p = QR.restore(deck, mkSess({ mode: 'missed', order: ids(6), i: 2, score: 1, answers: { q1: 'right', q2: 'wrong' }, missed: ['q2'] }), NOW);
  assert.strictEqual(p.total, 6);
  const q = QR.restore(deck, mkSess({ order: ids(10).concat('mine1') }), NOW);
  assert.strictEqual(q.ids.filter(id => id === 'mine1').length, 1);
});

test('every answered question deleted -> nothing to resume (null)', () => {
  const deck = mkDeck(); deck.questions = deck.questions.filter(q => !['q1', 'q2', 'q3', 'q4'].includes(q.id));
  assert.strictEqual(QR.restore(deck, mkSess(), NOW), null);
});

test('all remaining questions answered -> done (shows the summary)', () => {
  const answers = {}; ids(10).forEach(id => { answers[id] = 'right'; });
  const p = QR.restore(mkDeck(), mkSess({ i: 10, score: 10, answers, missed: [] }), NOW);
  assert.strictEqual(p.done, true); assert.strictEqual(p.next, 10);
  const deck = mkDeck(); deck.questions = deck.questions.filter(q => q.id !== 'q10');   // and the unanswered tail was deleted
  const r = QR.restore(deck, mkSess({ i: 9, score: 9, answers: ids(9).reduce((a, id) => (a[id] = 'right', a), {}), missed: [] }), NOW);
  assert.strictEqual(r.done, true); assert.strictEqual(r.total, 9);
});

test('old saves without per-question answers fall back to the saved score (capped)', () => {
  const p = QR.restore(mkDeck(), mkSess({ answers: undefined }), NOW);
  assert.strictEqual(p.score, 3);
  const d = mkDeck(); d.questions = d.questions.filter(q => q.id !== 'q1' && q.id !== 'q2' && q.id !== 'q3');
  assert.ok(QR.restore(d, mkSess({ answers: undefined, score: 4, i: 4 }), NOW).score <= 1);
});

test('corrupt or mismatched saves are rejected (null) instead of throwing', () => {
  const bad = [
    null, undefined, 'x', 42, [], {}, { cleared: true, updatedAt: iso(NOW) },
    mkSess({ order: [] }), mkSess({ order: 'abc' }), mkSess({ order: [1, 2, 3] }), mkSess({ order: ['q1', 'q1', 'q2'], i: 1 }),
    mkSess({ i: 0 }), mkSess({ i: -1 }), mkSess({ i: 2.5 }), mkSess({ i: 11 }), mkSess({ i: '4' }), mkSess({ i: NaN }),
    mkSess({ score: -1 }), mkSess({ score: 99 }), mkSess({ score: '3' }), mkSess({ score: NaN }),
    mkSess({ updatedAt: 'not a date' }), mkSess({ updatedAt: undefined }),
    mkSess({ updatedAt: iso(NOW - 31 * 86400000) }), mkSess({ updatedAt: iso(NOW + 3 * 86400000) }),
    mkSess({ deckId: 'some-other-deck' }), mkSess({ deckId: undefined })
  ];
  bad.forEach((s, k) => assert.strictEqual(QR.restore(mkDeck(), s, NOW), null, 'case ' + k));
  assert.strictEqual(QR.restore(null, mkSess(), NOW), null);
  assert.strictEqual(QR.restore({ id: 'd1' }, mkSess(), NOW), null);
  assert.strictEqual(QR.restore({ id: 'd1', questions: 'nope' }, mkSess(), NOW), null);
});

test('junk inside answers / missed / label / mode is tolerated', () => {
  const p = QR.restore(mkDeck(), mkSess({ answers: 'zzz', missed: 'zzz', label: 7, mode: 'bogus' }), NOW);
  assert.ok(p); assert.strictEqual(p.mode, 'all'); assert.strictEqual(p.label, null); assert.deepStrictEqual(p.missed, []);
  const q = QR.restore(mkDeck(), mkSess({ missed: ['q2', 5, null, 'zz', 'q2'], answers: { q1: 'right', q2: 'wrong', q3: 'huh', q4: 'right' } }), NOW);
  assert.deepStrictEqual(q.missed, ['q2']);
  assert.strictEqual(q.score, 3);    // q3 has an unreadable answer -> not "covered" -> saved score is used, capped
});

test('a shared deck resumes only its own share id; a saved deck never takes a shared run', () => {
  const shared = mkDeck(10, { id: 'whatever', shared: true, shareId: 'AbC123' });
  assert.ok(QR.restore(shared, mkSess({ deckId: null, shareId: 'AbC123' }), NOW));
  assert.strictEqual(QR.restore(shared, mkSess({ deckId: null, shareId: 'other' }), NOW), null);
  assert.strictEqual(QR.restore(mkDeck(), mkSess({ deckId: null, shareId: 'AbC123' }), NOW), null);
});

test('it never mutates the deck or the saved run', () => {
  const deck = mkDeck(), s = mkSess(), a = JSON.stringify(deck), b = JSON.stringify(s);
  QR.restore(deck, s, NOW);
  assert.strictEqual(JSON.stringify(deck), a); assert.strictEqual(JSON.stringify(s), b);
});

test('decks saved before this feature (no resume field) are unaffected: nothing to restore, nothing mutated', () => {
  const legacy = mkDeck(6, { attempts: [{ date: iso(NOW), score: 2, total: 4, mode: 'all' }], missed: ['q1'], futureField: { x: 1 } });
  const before = JSON.stringify(legacy);
  [undefined, null, {}].forEach(s => assert.strictEqual(QR.restore(legacy, s, NOW), null));
  assert.strictEqual(QR.restore(legacy, legacy.cramSession, NOW), null);
  assert.strictEqual(JSON.stringify(legacy), before);
});
