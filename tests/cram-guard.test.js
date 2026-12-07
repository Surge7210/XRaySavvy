// Run with:  node --test tests/
// The two pure helpers live in upload.html (no extra asset). This file extracts them so the contract is unit-tested.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'upload.html'), 'utf8');
const block = (html.match(/function cramFileKey\(x\) \{[\s\S]*?\nfunction isRepeatCram\(last, x, count, type\) \{[\s\S]*?\n\}/) || [])[0];
assert.ok(block, 'cramFileKey / isRepeatCram must be in upload.html');
const api = {};
new Function('api', block + '; api.cramFileKey = cramFileKey; api.isRepeatCram = isRepeatCram;')(api);

const file = (o = {}) => Object.assign({ fileName: 'Chapter 1.pdf', kind: 'pdf', text: 'x'.repeat(24716), range: { from: 1, to: 40 } }, o);
const last = (o = {}) => Object.assign({ key: api.cramFileKey(file()), count: 50, type: 'mc', deckId: 'deck1' }, o);

test('same file + same count and type is a repeat (would show the prompt)', () => {
  assert.strictEqual(api.isRepeatCram(last(), file(), 50, 'mc'), true);
});

test('a different file is not a repeat', () => {
  assert.strictEqual(api.isRepeatCram(last(), file({ fileName: 'Chapter 2.pdf' }), 50, 'mc'), false);
  assert.strictEqual(api.isRepeatCram(last(), file({ text: 'y'.repeat(24716) }), 50, 'mc'), false);
  assert.strictEqual(api.isRepeatCram(last(), file({ kind: 'txt' }), 50, 'mc'), false);
});

test('changing the question count or type is not a repeat', () => {
  assert.strictEqual(api.isRepeatCram(last(), file(), 25, 'mc'), false);
  assert.strictEqual(api.isRepeatCram(last(), file(), 50, 'mix'), false);
  assert.strictEqual(api.isRepeatCram(last(), file(), 50, 'short'), false);
});

test('changing the count or type back to the original settings is a repeat again', () => {
  assert.strictEqual(api.isRepeatCram(last(), file(), 50, 'mc'), true);
});

test('no previous run, a missing deck id, or a new page range is not a repeat', () => {
  assert.strictEqual(api.isRepeatCram(null, file(), 50, 'mc'), false);
  assert.strictEqual(api.isRepeatCram(undefined, file(), 50, 'mc'), false);
  assert.strictEqual(api.isRepeatCram(last({ deckId: '' }), file(), 50, 'mc'), false);
  assert.strictEqual(api.isRepeatCram(last(), file({ range: { from: 1, to: 10 } }), 50, 'mc'), false);
  assert.strictEqual(api.isRepeatCram(last(), null, 50, 'mc'), false);
});

test('cramFileKey is stable for the same file and changes when the file or range changes', () => {
  assert.strictEqual(api.cramFileKey(file()), api.cramFileKey(file()));
  assert.notStrictEqual(api.cramFileKey(file()), api.cramFileKey(file({ fileName: 'Other.pdf' })));
  assert.strictEqual(api.cramFileKey(null), '');
});
