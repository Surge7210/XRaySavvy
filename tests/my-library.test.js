// My Library (owner-only bookshelf preview of My Decks): shelf state, grouping, search and spine look (my-library.js),
// plus guards that students keep the classic My Decks tab and that the page wires the library in safely.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const ML = require('../my-library.js');
const upload = fs.readFileSync(path.join(__dirname, '..', 'upload.html'), 'utf8');
const libSrc = fs.readFileSync(path.join(__dirname, '..', 'my-library.js'), 'utf8');
const auth = fs.readFileSync(path.join(__dirname, '..', 'auth.js'), 'utf8');

const decks = [
  { id: 'a1', name: 'X-Ray Tube & Production', questions: [1, 2, 3] },
  { id: 'b2', name: 'Patient Care Vitals', questions: [] , mode: 'learn', learn: { sections: [] } },
  { id: 'c3', name: 'Classmates Midterm Pack', sourceShareId: 'SHAREabc123', questions: [1] },
  { id: 'd4', name: 'Radiation Protection', questions: [], source: { kind: 'pdf', fileName: 'rp-slides.pdf' } }
];

test('a fresh state puts every deck on a shelf: own decks on General, shared copies on Shared with me', () => {
  const s = ML.normalizeState(null);
  const g = ML.group(s, decks, '');
  assert.deepStrictEqual(g.map(x => x.id), ['shared', 'general']);
  assert.deepStrictEqual(g.find(x => x.id === 'general').decks.map(d => d.id), ['a1', 'b2', 'd4']);
  assert.deepStrictEqual(g.find(x => x.id === 'shared').decks.map(d => d.id), ['c3']);
  const n = g.reduce((k, x) => k + x.decks.length, 0);
  assert.strictEqual(n, decks.length, 'no deck is ever hidden');
});

test('custom shelves: add, move a deck, rename, delete moves its decks back (no deck deleted)', () => {
  const s = ML.normalizeState(null);
  const sh = ML.addShelf(s, '  Physics  ', 'p1');
  assert.strictEqual(sh.name, 'Physics');
  assert.throws(() => ML.addShelf(s, 'physics'), /already/);
  assert.throws(() => ML.addShelf(s, 'General'), /already/);
  assert.throws(() => ML.addShelf(s, '   '), /name/);
  ML.moveDeck(s, decks[0], 'p1'); ML.moveDeck(s, decks[2], 'p1');
  let g = ML.group(s, decks, '');
  assert.deepStrictEqual(g.find(x => x.id === 'p1').decks.map(d => d.id), ['a1', 'c3']);
  assert.deepStrictEqual(g.map(x => x.id), ['general', 'p1'], 'a new shelf is added at the end of the saved order');
  ML.renameShelf(s, 'p1', 'Physics I');
  assert.strictEqual(ML.shelfName(s, 'p1'), 'Physics I');
  assert.strictEqual(ML.deleteShelf(s, 'p1'), 2);
  g = ML.group(s, decks, '');
  assert.strictEqual(ML.shelfOf(s, decks[0]), 'general');
  assert.strictEqual(ML.shelfOf(s, decks[2]), 'shared');
  assert.strictEqual(g.reduce((k, x) => k + x.decks.length, 0), decks.length);
});

test('moving a deck back to its starting shelf clears the stored assignment; unknown shelf ids fall back safely', () => {
  const s = ML.normalizeState({ shelves: [{ id: 'p1', name: 'Physics' }], assign: { a1: 'p1', d4: 'gone', zz: 'p1' } });
  assert.strictEqual(ML.shelfOf(s, decks[3]), 'general');
  ML.moveDeck(s, decks[0], 'general');
  assert.ok(!('a1' in s.assign));
  ML.forgetMissing(s, decks);
  assert.ok(!('zz' in s.assign), 'assignments of deleted decks are forgotten');
  assert.throws(() => ML.moveDeck(s, decks[0], 'nope'), /no longer exists/);
});

test('normalizeState drops junk and duplicate shelves and never lets a custom shelf take a built-in id', () => {
  const s = ML.normalizeState({ shelves: [{ id: 'general', name: 'x' }, { id: 'p', name: 'A' }, { id: 'p', name: 'B' }, { id: 'q', name: '' }, null], assign: { a: 5, b: 'p' } });
  assert.deepStrictEqual(s.shelves, [{ id: 'p', name: 'A' }]);
  assert.deepStrictEqual(s.assign, { b: 'p' });
});

test('search filters across shelves by deck name, original title and file name; empty shelves hide while searching', () => {
  const s = ML.normalizeState(null); ML.addShelf(s, 'Empty one', 'e1');
  assert.ok(ML.group(s, decks, '').some(x => x.id === 'e1'), 'an empty custom shelf shows normally');
  const g = ML.group(s, decks, 'tube');
  assert.deepStrictEqual(g.map(x => x.id), ['general']);
  assert.deepStrictEqual(g[0].decks.map(d => d.id), ['a1']);
  assert.strictEqual(ML.group(s, decks, 'rp-slides')[0].decks[0].id, 'd4');
  assert.strictEqual(ML.group(s, decks, 'zzzz').length, 0);
});

test('spine look and badge are stable per deck id and stay in range', () => {
  for (const d of decks) {
    const a = ML.spineLook(d), b = ML.spineLook(Object.assign({}, d));
    assert.deepStrictEqual(a, b);
    assert.ok(a.w >= 40 && a.w <= 54 && a.h >= 134 && a.h <= 152);
  }
  assert.strictEqual(ML.badge(decks[0]), '3Q');
  assert.strictEqual(ML.badge(decks[1]), 'LRN');
  assert.strictEqual(ML.badge(decks[3]), 'PDF');
});

test('owner-only gate uses the same owner id as auth.js, and renderDecks keeps the classic list for everyone else', () => {
  const id = /OWNER_ID = '([0-9a-f-]{36})'/.exec(auth)[1];
  assert.strictEqual(ML.OWNER_ID, id);
  assert.ok(/XRS\.user\.id === OWNER_ID/.test(libSrc));
  assert.ok(/<button data-tab="decks">My Decks<\/button>/.test(upload), 'the tab still says My Decks in the page itself');
  assert.ok(/<h2 id="decksHeading">My Decks<\/h2>/.test(upload));
  const r = upload.indexOf('async function renderDecks()');
  const body = upload.slice(r, r + 600);
  assert.ok(/if \(window\.MyLibrary && MyLibrary\.isOn\(\)\) \{ await MyLibrary\.render\(\);/.test(body));
  assert.ok(body.indexOf("$('deckList')") > body.indexOf('MyLibrary.off()'));
});

test('upload.html includes a versioned my-library.js after the app script and gives it the deck actions', () => {
  const m = /src="\.\/my-library\.js\?v=(\w+)"/.exec(upload);
  assert.ok(m);
  assert.ok(upload.indexOf('src="./my-library.js') > upload.indexOf('async function renderDecks()'));
  assert.ok(/window\.LibDeckActions = \{/.test(upload));
  for (const k of ['list', 'start', 'learn', 'review', 'share', 'rename', 'remove', 'row', 'paintRow', 'tidy']) assert.ok(new RegExp('\\b' + k + '[(:]').test(upload.slice(upload.indexOf('window.LibDeckActions'))), 'missing action ' + k);
});

test('account sheet: the owner sees "My Library", everyone else "My Decks"', () => {
  assert.ok(/function decksName\(\) \{ return XRS\.user && XRS\.user\.id === OWNER_ID \? 'My Library' : 'My Decks'; \}/.test(auth));
  assert.ok(/id: 'xrs-mydecks', onclick: openMyDecks, text: '📚 ' \+ decksName\(\)/.test(auth));
  assert.ok(!/text: '📚 My Decks'/.test(auth), 'no hard-coded My Decks label on the account button');
});

test('upload.html save buttons and notes name the place "My Library" only for the owner (via LibDeckActions.name)', () => {
  assert.ok(/name: \(\) => window\.MyLibrary && MyLibrary\.isOn\(\) \? 'My Library' : 'My Decks'/.test(upload));
  assert.ok(!/'Save to My Decks'/.test(upload.slice(upload.indexOf('<section id="screen-share"'))), 'no hard-coded Save to My Decks outside the static demo button');
  assert.ok(/hd\.textContent = isOwner\(\) \? 'My Library' : 'My Decks'/.test(libSrc));
});

test('spine titles: rotated horizontal text (no writing-mode), sized from the title and spine, never chopped by JS', () => {
  const lib = fs.readFileSync(path.join(__dirname, '..', 'my-library.js'), 'utf8');
  assert.ok(!/writing-mode:\s*vertical/.test(lib), 'no vertical writing-mode on spines');
  assert.ok(!/span\.textContent = t \+ /.test(lib), 'no JS character-chopping loop');
  assert.ok(/rotate\(90deg\)/.test(lib));
  for (const name of ['Physics Unit Exam 1: Chapters 1 & 2', 'Physics Unit Exam 2: Chapters 3 & 4', 'Urinary System Review', 'Chapter 12 Positioning',
    'Pneumoencephalography', 'Introduction to Radiographic Positioning and Related Anatomy Chapter 12', 'Bones']) {
    for (const id of ['a', 'b2', 'c33', 'd444', 'e5']) {
      const lk = ML.spineLook({ id, name }), tf = ML.titleFit(name, lk);
      assert.ok(tf.fs >= 6.5 && tf.fs <= 11.5, name);
      assert.ok(tf.lines >= 2 && tf.lines <= 5, name);
      assert.ok(tf.lines * 1.15 * tf.fs <= tf.tw + 0.5, name + ' lines fit across the spine');
      assert.ok(ML.wrapLines(name, tf.fs, tf.tl - 12) <= tf.lines, name + ' fits in its lines on spine ' + id);
    }
  }
});

test('underscore/hyphen/dot-joined titles can break after _ - . in the line-fitting helper', () => {
  assert.deepStrictEqual(ML.breakPieces('Physics_Module_3_Review'), ['Physics_', 'Module_', '3_', 'Review']);
  assert.deepStrictEqual(ML.breakPieces('X-Ray Tube'), ['X-', 'Ray', 'Tube']);
  const name = 'Physics_Module_3_Review', lk = ML.spineLook({ id: 'u1', name }), tf = ML.titleFit(name, lk);
  assert.ok(Number.isFinite(ML.wrapLines(name, tf.fs, tf.tl)), 'joined title is not treated as one unbreakable word');
  assert.ok(ML.wrapLines(name, tf.fs, tf.tl) <= tf.lines, 'joined title fits in its lines');
  const lib = fs.readFileSync(path.join(__dirname, '..', 'my-library.js'), 'utf8');
  assert.ok(/doc\.createElement\('wbr'\)/.test(lib), 'spine title gets <wbr> after _ - .');
});

test('search bar has its own clear button and hides the native one', () => {
  const lib = fs.readFileSync(path.join(__dirname, '..', 'my-library.js'), 'utf8');
  assert.ok(/id: 'mlClear', 'aria-label': 'Clear search'/.test(lib));
  assert.ok(/::-webkit-search-cancel-button[^{]*\{[^}]*display:none/.test(lib));
});

test('shelf order: older saves keep the old layout; saved order is kept, cleaned, and completed', () => {
  assert.deepStrictEqual(ML.normalizeState({ shelves: [{ id: 'p', name: 'Physics' }] }).order, ['p', 'shared', 'general']);
  assert.deepStrictEqual(ML.normalizeState({ shelves: [{ id: 'p', name: 'Physics' }, { id: 'c', name: 'Patient Care' }], order: ['general', 'c', 'gone', 'c'] }).order, ['general', 'c', 'p', 'shared']);
});

test('shelf order: move up/down among visible shelves, sort A to Z, and group() follows the saved order', () => {
  const s = ML.normalizeState({ shelves: [{ id: 'p', name: 'Physics' }, { id: 'c', name: 'Patient Care' }, { id: 'o', name: 'Positioning' }] });
  const ds = [{ id: 'a1', name: 'A', questions: [] }, { id: 'c3', name: 'S', sourceShareId: 'SH1', questions: [] }];
  ML.moveDeck(s, ds[0], 'p');
  assert.strictEqual(ML.moveShelf(s, 'p', -1), false, 'first shelf cannot move up');
  assert.strictEqual(ML.moveShelf(s, 'general', 1), false, 'last shelf cannot move down');
  assert.strictEqual(ML.moveShelf(s, 'o', -1), true);
  assert.deepStrictEqual(s.order, ['p', 'o', 'c', 'shared', 'general']);
  assert.strictEqual(ML.moveShelf(s, 'shared', 1), true);
  assert.deepStrictEqual(s.order, ['p', 'o', 'c', 'general', 'shared']);
  ML.sortShelvesAZ(s);
  assert.deepStrictEqual(s.order.map(id => ML.shelfName(s, id)), ['General', 'Patient Care', 'Physics', 'Positioning', 'Shared with me']);
  assert.deepStrictEqual(ML.group(s, ds, '').map(x => x.id), ['c', 'p', 'o', 'shared']);
  ML.deleteShelf(s, 'o');
  assert.ok(!s.order.includes('o'), 'deleted shelves leave the order');
});
