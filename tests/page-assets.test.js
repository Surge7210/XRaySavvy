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
