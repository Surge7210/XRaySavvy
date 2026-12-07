// Guards against the "student still sees the old page after a deploy" problem:
// every local script include must carry a ?v= version, the page must carry a build marker, and the stale-page guard must be present.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'upload.html'), 'utf8');

test('upload.html has a build marker near the top (the stale-page guard compares it)', () => {
  assert.ok(/^[\s\S]{0,400}<!-- build:\w+ -->/.test(html), 'build marker must be within the first 400 bytes');
});

test('every local script include is versioned (?v=) so a changed file is never served stale', () => {
  const tags = html.match(/<script[^>]+src="\.\/[^"]+"/g) || [];
  assert.ok(tags.length >= 5);
  for (const t of tags) assert.ok(/src="\.\/[^"?]+\.js\?v=[\w.-]+"/.test(t), 'unversioned include: ' + t);
});

test('deck-edit.js and question-filter.js are included (edit feature + filter exemption)', () => {
  assert.ok(/src="\.\/deck-edit\.js\?v=\w+"/.test(html));
  assert.ok(/src="\.\/question-filter\.js\?v=\w+"/.test(html));
});

test('stale-page guard script is in the head, before the app scripts', () => {
  const g = html.indexOf('Stale-page guard');
  assert.ok(g > 0 && g < html.indexOf('<script src="./auth.js'));
});

test('edit entry points exist: quiz button, review screen, Study-this-deck panel, My Decks', () => {
  assert.ok(html.includes('id="qEditBtn"'));
  assert.ok(html.includes('id="screen-review"'));
  assert.ok(/openReview\(.*'study'\)/.test(html), 'Study this deck panel button');
  assert.ok(/openReview\(.*'saved'\)/.test(html), 'My Decks button');
  assert.ok(/openReview\(deck, 'new'\)/.test(html), 'after generation');
});

test('photo limit is above the old 20, and "Add more photos" + the check-answer flag are wired in', () => {
  const m = /const PHOTO_MAX = (\d+);/.exec(html);
  assert.ok(m && Number(m[1]) > 20, 'PHOTO_MAX must be raised above 20');
  assert.ok(html.includes('function addPhotosSheet') && html.includes('id="addPhotosBtn"') || html.includes("id: 'addPhotosBtn'"));
  assert.ok(/async function ocrPhotoFiles/.test(html), 'one shared photo reader');
  assert.ok(html.includes('q-check-tag') && html.includes('rvConfirm'));
});

test('quiz-resume.js is included, and the Resume button / pause sheet / fresh-start are wired in', () => {
  assert.ok(/src="\.\/quiz-resume\.js\?v=\w+"/.test(html));
  assert.ok(html.indexOf('quiz-resume.js') < html.indexOf('const CramSave'), 'loaded before the page script that uses it');
  assert.ok(html.includes("id: 'deckCramResume'") && html.includes('QuizResume.buttonLabel'), 'My Decks Resume button');
  assert.ok(html.includes('function pauseSheet') && html.includes("id: 'pauseKeepBtn'"), 'End quiz asks pause vs end');
  assert.ok(html.includes('function startFresh') && /startFresh\(await DeckStore\.get\(d\.id\), null, 'all'\)/.test(html), 'Retake clears the paused run');
  assert.ok(html.includes('PROMPT_ON_START = true'), 'opening a quiz another way offers Resume');
});

test('resume state is additive: the only deck field written for it is the optional cramSession', () => {
  const m = /setCramSession\(id, sess\) \{([\s\S]*?)\n    \},/.exec(html);
  assert.ok(m, 'setCramSession found');
  assert.ok(/if \(!d \|\| d\.demo\) return Promise\.resolve\(false\);/.test(m[1]) && /d\.cramSession = sess; touch\(d\);\s*return commit\(\[d\]\)/.test(m[1]));
  assert.ok(!/d\.(questions|missed|attempts|removedVisual|removedByUser)\s*=/.test(m[1]), 'does not touch questions / missed / attempts');
  // starting a fresh run only clears when a paused run exists (so decks without the field are never rewritten by Retake)
  const f = /function startFresh\(([\s\S]*?)\n}\n/.exec(html)[1];
  assert.ok(/const pl = CramSave\.plan\(deck\);\s*if \(pl\) \{/.test(f) && /CramSave\.clear\(deck\)/.test(f));
});

test('duplicate-upload guard: confirm prompt, sync disable before any await, and a changed file/count/type is not asked about', () => {
  assert.ok(html.includes("id: 'dupCram'") && html.includes('function confirmAnotherCram') && html.includes('You already made a deck from this file \u2014 make another?'));
  assert.ok(html.includes('Make another') && html.includes("id: 'dupGoBtn'") && html.includes('Go to deck') && html.includes("id: 'dupCancelBtn'"));
  const click = /\$\('genBtn'\)\.addEventListener\('click', async \(\) => \{([\s\S]*?)genBusy = true;/;
  const m = click.exec(html);
  assert.ok(m, 'click handler sets genBusy');
  const before = m[1];
  assert.ok(!/\bawait\b/.test(before), 'no await before genBusy is set: ' + before.slice(0, 200));
  assert.ok(/if \(genBusy \|\| !extracted\) return;\s*genBusy = true;/.test(html));
  assert.ok(html.includes('function cramFileKey') && html.includes('function isRepeatCram') && /extracted\.lastCram = \{ key: cramFileKey\(extracted\), count: total, type, deckId: deck\.id \}/.test(html));
  assert.ok(/if \(isRepeatCram\(extracted\.lastCram, extracted, total, type\)\)/.test(html));
});

test('deck storage: deck-storage.js loads before auth.js on every page that loads auth.js, versioned; share-copies.js is on upload.html', () => {
  for (const f of ['upload.html', 'index.html', 'admin.html']) {
    const h = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    const a = h.indexOf('<script src="./deck-storage.js?v='), b = h.indexOf('<script src="./auth.js?v=');
    assert.ok(a > 0 && b > a, f + ': deck-storage.js must come before auth.js');
  }
  assert.ok(/src="\.\/share-copies\.js\?v=\w+"/.test(html) && html.indexOf('share-copies.js') < html.indexOf('const DeckStore'));
});

test('upload.html no longer touches the deck list in localStorage; everything goes through DeckDB', () => {
  assert.ok(!html.includes('xraysavvy.decks.v1'), 'the localStorage key lives only in deck-storage.js (migration + fallback)');
  assert.ok(/const DeckStore = \(\(\) => \{[\s\S]*?DeckDB\.commit/.test(html));
  assert.ok(!/localStorage\.(get|set)Item\(KEY/.test(html));
  // the sync, the shared-link code and the page start-up wait for the store before reading decks
  assert.ok(/await DeckStore\.ready;\s*\/\/ decks are loaded/.test(html));
  assert.ok(/DeckStore\.ready\.then\(\(\) => \{ try \{ DeckStore\.cleanAllVisual\(\)/.test(html));
});

test('shared links: one save per link at a time, a failed save is never "saved", the account claim is only made after a real sync', () => {
  assert.ok(html.includes('function oneSavePerLink') && /oneSavePerLink\(id, async \(\) =>/.test(html));
  const doSave = /function doSave\(id, c\) \{([\s\S]*?)\n  \}\n/.exec(html);
  assert.ok(doSave && !/saveDeckSafe/.test(doSave[1]) && /DeckStore\.save\(b\.cram\)/.test(doSave[1]), 'doSave must not swallow save errors');
  assert.ok(/ShareCopies\.pickCopy/.test(html), 'an existing copy is reused');
  assert.ok(html.includes("where === 'account' ? 'Saved to your account.") && html.includes("'Not saved. '"));
  assert.ok(html.includes('id="tidyNote"') || html.includes("id: 'tidyNote'"));
});

test('existing duplicate shared decks are only removed after the Merge button and its confirm; Cancel does nothing', () => {
  // tidyPlan is used only to decide whether to show the offer, never to write
  assert.ok(/const tidy = ShareCopies\.tidyPlan\(shared\);\s*if \(tidy\.length\) list\.append\(tidyNote\(tidy\)\)/.test(html));
  const tidy = /function tidyNote\(plan\) \{([\s\S]*?)\n\}\nasync function renderDecks/.exec(html);
  assert.ok(tidy, 'tidyNote found');
  const body = tidy[1];
  assert.ok(/if \(!confirm\('Merge duplicate copies\?/.test(body), 'Merge must ask first');
  assert.ok(/if \(!confirm\([\s\S]*?\)\) return;/.test(body), 'Cancel / dismiss returns before any write');
  const parts = body.split(/if \(!confirm\([\s\S]*?\)\) return;/);
  assert.ok(!/DeckStore\.remove/.test(parts[0]), 'nothing is removed before the confirm');
  assert.ok(/for \(const d of p\.remove\) await DeckStore\.remove\(d\.id\)/.test(parts[1] || ''), 'removes happen only after confirm');
});
