// Run with:  node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const SC = require('../share-copies.js');

const q = (id, extra) => Object.assign({ id, type: 'mc', question: 'Q ' + id, choices: ['a', 'b'], answerIndex: 0, answer: 'a', stats: { right: 0, wrong: 0 } }, extra || {});
const copy = (id, createdAt, extra) => Object.assign({ id, name: 'Physics Unit Exam 4', sourceTitle: 'Physics Unit Exam 4', sourceShareId: 'P3sAqnxtF3Zp', sharedFrom: true, deckType: 'cram', createdAt, questions: [q(id + 'a'), q(id + 'b')], missed: [], attempts: [] }, extra || {});

test('a pristine duplicate is proposed for removal; the oldest copy is kept', () => {
  const plan = SC.tidyPlan([copy('d2', '2026-12-07T07:34:20.854Z'), copy('d1', '2026-12-07T07:34:20.803Z')]);
  assert.strictEqual(plan.length, 1);
  assert.deepStrictEqual(plan[0].keep.map(d => d.id), ['d1']);
  assert.deepStrictEqual(plan[0].remove.map(d => d.id), ['d2']);
});
test('the copy with the student\'s progress is kept, even if it is newer', () => {
  const plan = SC.tidyPlan([copy('d1', '2026-12-07T07:00:00Z'), copy('d2', '2026-12-07T07:01:00Z', { attempts: [{ date: 'x', score: 3, total: 5, mode: 'all' }] }), copy('d3', '2026-12-07T07:02:00Z')]);
  assert.deepStrictEqual(plan[0].keep.map(d => d.id), ['d2']);
  assert.deepStrictEqual(plan[0].remove.map(d => d.id).sort(), ['d1', 'd3']);
});
test('a copy with any activity (edits, added questions, missed, answers, a paused run, a rename) is NEVER proposed for removal', () => {
  const base = copy('keep', '2026-12-07T07:00:00Z', { attempts: [{ date: 'x', score: 1, total: 1, mode: 'all' }] });
  const actives = [
    { missed: ['x'] }, { attempts: [{ date: 'x' }] }, { questions: [q('e1', { editedByUser: true })] }, { questions: [q('e1', { addedByUser: true })] },
    { questions: [q('e1', { stats: { right: 1, wrong: 0 } })] }, { cramSession: { v: 1, i: 3 } }, { shareDisplayName: 'My nickname' }, { removedByUser: [{ id: 'z' }] }
  ];
  for (const a of actives) {
    const d = copy('other', '2026-12-07T08:00:00Z', a); d.questions = d.questions.concat(d.questions.length === 2 ? [] : []);
    const nQ = (a.questions || []).length ? a.questions.length : 2;
    base.questions = Array.from({ length: nQ }, (_, i) => q('k' + i));
    d.questions = a.questions || d.questions;
    const plan = SC.tidyPlan([base, d]);
    assert.ok(!plan.some(p => p.remove.some(x => x.id === 'other')), 'removed an active copy: ' + JSON.stringify(a));
  }
});
test('a cleared cram marker (finished run) is not activity', () => {
  assert.strictEqual(SC.activity(copy('d', 'x', { cramSession: { cleared: true, updatedAt: 'x' } })), 0);
});
test('single copies and different links are never touched', () => {
  assert.deepStrictEqual(SC.tidyPlan([copy('a', '2026-12-07T07:00:00Z'), copy('b', '2026-12-07T07:00:00Z', { sourceShareId: 'OtherShare123' })]), []);
  assert.deepStrictEqual(SC.tidyPlan([{ id: 'mine', name: 'My own deck', questions: [q('x')], createdAt: 'x' }]), []);
});
test('copies with a different number of questions (the owner re-shared an updated deck) are not treated as duplicates', () => {
  const a = copy('a', '2026-12-07T07:00:00Z'), b = copy('b', '2026-12-07T08:00:00Z'); b.questions.push(q('extra'));
  assert.deepStrictEqual(SC.tidyPlan([a, b]), []);
});
test('Learn+Cram pairs are handled as one set: both halves of a pristine extra set go, the kept set is whole', () => {
  const L = (id, c, o) => ({ id, mode: 'learn', name: 'Ex', sourceShareId: 'S', sourceTitle: 'Ex', createdAt: '2026-12-07T07:0' + c + ':00Z', cramId: o, questions: [q(id + 'q')], missed: [], attempts: [] });
  const C = (id, c, l) => ({ id, name: 'Ex', sourceShareId: 'S', sourceTitle: 'Ex', createdAt: '2026-12-07T07:0' + c + ':00Z', learnId: l, questions: [q(id + 'q'), q(id + 'r')], missed: [], attempts: [] });
  const plan = SC.tidyPlan([L('l1', 1, 'c1'), C('c1', 1, 'l1'), L('l2', 2, 'c2'), C('c2', 2, 'l2')]);
  assert.strictEqual(plan.length, 1);
  assert.deepStrictEqual(plan[0].keep.map(d => d.id).sort(), ['c1', 'l1']);
  assert.deepStrictEqual(plan[0].remove.map(d => d.id).sort(), ['c2', 'l2']);
});
test('pickCopy reuses the copy with the most work, then the oldest', () => {
  assert.strictEqual(SC.pickCopy([copy('b', '2026-12-07T09:00:00Z'), copy('a', '2026-12-07T08:00:00Z')]).id, 'a');
  assert.strictEqual(SC.pickCopy([copy('a', '2026-12-07T08:00:00Z'), copy('b', '2026-12-07T09:00:00Z', { missed: ['x'] })]).id, 'b');
  assert.strictEqual(SC.pickCopy([]), null);
});
test('the real Exam 4 situation: two identical untouched copies 51 ms apart -> keep the first, offer to remove the second', () => {
  const plan = SC.tidyPlan([copy('mxcyfp8jkn6w36', '2026-12-07T07:34:20.803Z'), copy('mxcyfp9y017y37', '2026-12-07T07:34:20.854Z')]);
  assert.deepStrictEqual([plan[0].keep[0].id, plan[0].remove[0].id], ['mxcyfp8jkn6w36', 'mxcyfp9y017y37']);
});

test('tidyPlan is a planner only: it never mutates the decks and never deletes anything', () => {
  const a = copy('a', '2026-12-07T07:00:00Z'), b = copy('b', '2026-12-07T07:01:00Z');
  const before = JSON.stringify([a, b]);
  const plan = SC.tidyPlan([a, b]);
  assert.ok(plan.length === 1 && plan[0].remove.map(d => d.id).join() === 'b');
  assert.strictEqual(JSON.stringify([a, b]), before, 'the input decks are unchanged');
  assert.strictEqual(a.id, 'a'); assert.strictEqual(b.id, 'b');
});
