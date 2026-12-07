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
  assert.ok(/if \(!d \|\| d\.demo\) return;/.test(m[1]) && /d\.cramSession = sess; touch\(d\); writeAll\(all\);/.test(m[1]));
  assert.ok(!/d\.(questions|missed|attempts|removedVisual|removedByUser)\s*=/.test(m[1]), 'does not touch questions / missed / attempts');
  // starting a fresh run only clears when a paused run exists (so decks without the field are never rewritten by Retake)
  const f = /function startFresh\(([\s\S]*?)\n}\n/.exec(html)[1];
  assert.ok(/const pl = CramSave\.plan\(deck\);\s*if \(pl\) \{/.test(f) && /CramSave\.clear\(deck\)/.test(f));
});
