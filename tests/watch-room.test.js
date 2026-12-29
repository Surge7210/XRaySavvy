const test = require('node:test');
const assert = require('node:assert/strict');
const { parseWatchUrl, normalizeWatchLinks } = require('../study-room.js');

test('parseWatchUrl converts standard YouTube watch URLs to youtube-nocookie embed', () => {
  const r = parseWatchUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(r.ok, true);
  assert.equal(r.embeddable, true);
  assert.equal(r.kind, 'youtube');
  assert.equal(r.id, 'dQw4w9WgXcQ');
  assert.match(r.embedUrl, /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
});

test('parseWatchUrl handles youtu.be short links, mobile links, shorts, and playlists', () => {
  const a = parseWatchUrl('https://youtu.be/abcDEF12345?t=42');
  assert.equal(a.ok, true);
  assert.equal(a.embeddable, true);
  assert.equal(a.id, 'abcDEF12345');
  assert.match(a.embedUrl, /\/embed\/abcDEF12345\?/);

  const b = parseWatchUrl('https://m.youtube.com/shorts/xyz_987-654');
  assert.equal(b.ok, true);
  assert.equal(b.embeddable, true);
  assert.equal(b.id, 'xyz_987-654');
  assert.match(b.embedUrl, /\/embed\/xyz_987-654\?/);

  const c = parseWatchUrl('youtube.com/watch?v=abcDEF12345&list=PL12345');
  assert.equal(c.ok, true);
  assert.equal(c.embeddable, true);
  assert.equal(c.list, 'PL12345');
  assert.match(c.embedUrl, /list=PL12345/);
});

test('parseWatchUrl marks non-embeddable links as external so they open in a new tab', () => {
  const r = parseWatchUrl('https://radiopaedia.org/articles/chest-radiograph');
  assert.equal(r.ok, true);
  assert.equal(r.embeddable, false);
  assert.equal(r.kind, 'external');
  assert.equal(r.embedUrl, null);

  const ytChan = parseWatchUrl('https://www.youtube.com/@xraysavvy');
  assert.equal(ytChan.ok, true);
  assert.equal(ytChan.embeddable, false);
  assert.equal(ytChan.kind, 'external');
});

test('parseWatchUrl rejects empty, malformed, and unsafe protocols', () => {
  assert.equal(parseWatchUrl('').ok, false);
  assert.equal(parseWatchUrl('   ').ok, false);
  assert.equal(parseWatchUrl('not a url').ok, false);
  assert.equal(parseWatchUrl('localhost').ok, false);
  assert.equal(parseWatchUrl('javascript:alert(1)').ok, false);
  assert.equal(parseWatchUrl('data:text/html,hi').ok, false);
});

test('parseWatchUrl supports Vimeo and direct video file URLs', () => {
  const v = parseWatchUrl('https://vimeo.com/123456789');
  assert.equal(v.ok, true);
  assert.equal(v.embeddable, true);
  assert.equal(v.kind, 'vimeo');
  assert.match(v.embedUrl, /^https:\/\/player\.vimeo\.com\/video\/123456789\?/);

  const f = parseWatchUrl('https://example.com/videos/chest-pa.mp4');
  assert.equal(f.ok, true);
  assert.equal(f.embeddable, true);
  assert.equal(f.kind, 'file');
});

test('normalizeWatchLinks filters invalid items and preserves valid saved links', () => {
  const out = normalizeWatchLinks([
    { id: '1', title: 'Chest PA', url: 'https://youtu.be/abcDEF12345', addedAt: 100 },
    { id: '2', title: 'Bad', url: 'javascript:alert(1)', addedAt: 200 },
    null,
    { id: '3', title: '', url: 'https://radiopaedia.org/cases/1', addedAt: 300 }
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0].title, 'Chest PA');
  assert.equal(out[1].url, 'https://radiopaedia.org/cases/1');
});
