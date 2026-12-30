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

const fs = require('fs');
const path = require('path');
const { OWNER_ID, getStudyRoomAccess, resolveRoom } = require('../study-room.js');

test('getStudyRoomAccess gates signed-out, registered student, and owner correctly', () => {
  const out = getStudyRoomAccess(null);
  assert.strictEqual(out.signedIn, false);
  assert.strictEqual(out.isOwner, false);
  assert.deepStrictEqual(out.allowedLiveRooms, ['cabin', 'rainy']);
  assert.strictEqual(out.canUseLiveRooms, false);
  assert.strictEqual(out.canUsePenthouse, false);
  assert.strictEqual(out.canUseWatchRoom, false);

  const student = getStudyRoomAccess({ id: 'student-user-123' });
  assert.strictEqual(student.signedIn, true);
  assert.strictEqual(student.isOwner, false);
  assert.deepStrictEqual(student.allowedLiveRooms, ['cabin', 'rainy']);
  assert.strictEqual(student.canUseLiveRooms, true);
  assert.strictEqual(student.canUsePenthouse, false);
  assert.strictEqual(student.canUseWatchRoom, false);

  const owner = getStudyRoomAccess({ id: OWNER_ID });
  assert.strictEqual(owner.signedIn, true);
  assert.strictEqual(owner.isOwner, true);
  assert.deepStrictEqual(owner.allowedLiveRooms, ['cabin', 'rainy', 'penthouse']);
  assert.strictEqual(owner.canUseLiveRooms, true);
  assert.strictEqual(owner.canUsePenthouse, true);
  assert.strictEqual(owner.canUseWatchRoom, true);
});

test('resolveRoom falls back penthouse and retro to cabin for non-owners', () => {
  assert.strictEqual(resolveRoom('cabin', false), 'cabin');
  assert.strictEqual(resolveRoom('rainy', false), 'rainy');
  assert.strictEqual(resolveRoom('penthouse', false), 'cabin');
  assert.strictEqual(resolveRoom('retro', false), 'cabin');
  assert.strictEqual(resolveRoom(null, false), 'cabin');
  assert.strictEqual(resolveRoom('penthouse', true), 'penthouse');
  assert.strictEqual(resolveRoom('retro', true), 'cabin');
});

test('Study Room rollout: everyone gets Study Room tab, Progress hidden from bar but reachable in auth.js (including signed out)', () => {
  const index = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const upload = fs.readFileSync(path.join(__dirname, '..', 'upload.html'), 'utf8');
  const auth = fs.readFileSync(path.join(__dirname, '..', 'auth.js'), 'utf8');
  const sr = fs.readFileSync(path.join(__dirname, '..', 'study-room.js'), 'utf8');

  assert.ok(/#tab-progress\s*\{\s*display:none/.test(index), 'index.html hides #tab-progress');
  assert.ok(/#tab-progress\s*\{\s*display:none/.test(upload), 'upload.html hides #tab-progress');
  assert.ok(!/<button[^>]*id="tab-studyroom"[^>]*aria-hidden="true"/.test(index), 'index.html #tab-studyroom is visible to all');
  assert.ok(!/<a[^>]*id="tab-studyroom"[^>]*aria-hidden="true"/.test(upload), 'upload.html #tab-studyroom is visible to all');
  assert.ok(auth.includes('xrs-progress-out'), 'auth.js exposes Progress link when signed out');
  assert.ok(sr.includes('if (!isOwner()) return;') && sr.includes('Create a free account to study here'), 'study-room.js gates Watch Room and shows signed-out CTA');
});

test('Bottom tabs appear in the same order on index.html and upload.html', () => {
  const fs = require('fs');
  const path = require('path');
  for (const name of ['index.html', 'upload.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
    const nav = html.match(/<nav class="bottom-tabs"[\s\S]*?<\/nav>/);
    assert.ok(nav, name + ' has a bottom tab bar');
    const ids = [...nav[0].matchAll(/<(?:button|a) [^>]* id="(tab-[^"]+)"[^>]*>/g)]
      .filter(m => m[1] !== 'tab-progress').map(m => m[1]);
    assert.deepEqual(ids, ['tab-ref', 'tab-quiz', 'tab-studyroom', 'tab-flash', 'tab-upload'], name);
  }
});

test("90's TV Room: new artwork, new name, and CRT screen geometry match the new TV", () => {
  const fs = require('fs');
  const path = require('path');
  const root = path.join(__dirname, '..');
  const sr = fs.readFileSync(path.join(root, 'study-room.js'), 'utf8');
  const zen = fs.readFileSync(path.join(root, 'study-zen.js'), 'utf8');
  assert.ok(fs.existsSync(path.join(root, 'assets/bg-retro-tv-room-rain-poster.jpg')), 'rainy loop poster jpg exists');
  assert.ok(fs.existsSync(path.join(root, 'assets/bg-retro-tv-room-rain-poster.webp')), 'rainy loop poster webp exists');
  assert.ok(fs.existsSync(path.join(root, 'assets/bg-retro-tv-room-rain.mp4')), 'rainy loop video exists');
  assert.ok(sr.includes("name: '90\\'s TV Room'"), 'Watch Room card is named 90\'s TV Room');
  assert.ok(!/90s CRT TV Room/.test(sr) && !/90s CRT TV Room/.test(zen), 'old name 90s CRT TV Room is gone');
  assert.ok(!/'90s Bedroom'/.test(zen) && zen.includes("'90\\'s TV Room'"), 'Study Zen scene picker says 90\'s TV Room');
  assert.ok(sr.includes('bg-retro-tv-room-rain-poster.jpg') && zen.includes('bg-retro-tv-room-rain-poster.jpg'), 'both use the rainy loop poster');
  assert.ok(sr.includes("video: './assets/bg-retro-tv-room-rain.mp4?v=20261230a'") && zen.includes("st2.src = './assets/bg-retro-tv-room-rain.mp4?v=' + RETRO_VIDEO_V"), 'both load the rainy loop video');
  assert.ok(!/bg-retro-room\.mp4/.test(sr.replace(/\/\/[^\n]*/g, '')) , 'Watch Room does not load the old loop video');
  assert.ok(!/st2\.src = '\.\/assets\/bg-retro-room\.mp4/.test(zen), 'Study Zen does not load the old loop video');
  assert.ok(fs.existsSync(path.join(root, 'assets/bg-retro-room.mp4')), 'old loop video is kept in the repo');
  // Inner CRT game screen on the rainy 704x1280 loop: x 213..479, y 388..590.
  assert.ok(sr.includes('var CRT_RECT = { x1: 213 / 704, y1: 388 / 1280, x2: 479 / 704, y2: 590 / 1280 };'), 'Watch Room CRT_RECT matches the rainy TV screen');
  assert.ok(zen.includes('#cozy-retro-tv { position:absolute; left:30.2557%; top:30.3125%; width:37.7841%; height:15.7813%;'), 'Study Zen TV overlay matches the rainy TV screen');
  assert.ok(zen.includes('var s = Math.max(W / 704, H / 1280)') && sr.includes('var natW = 704, natH = 1280;'), 'TV overlay mapping uses the 704x1280 frame');
  assert.ok(zen.includes('#cozy-retro-tv .rr-media video { object-fit:cover;') && sr.includes('#sr-watch-tv .sr-wt-media video{object-fit:cover;'), 'direct video links fill the CRT screen (cover)');
  assert.ok(zen.includes('#cozy-retro-tv .rr-media iframe { inset:auto; top:0; bottom:auto; left:50%; width:auto; height:100%; aspect-ratio:16 / 9; min-width:100%;') && sr.includes('#sr-watch-tv .sr-wt-media iframe{inset:auto;top:0;bottom:auto;left:50%;width:auto;height:100%;aspect-ratio:16 / 9;min-width:100%;'), 'embedded video links fill the CRT screen (cover)');
  assert.ok(zen.includes("var RETRO_OWNER_ONLY = true;"), '90\'s TV Room stays owner-only');
  for (const name of ['index.html', 'upload.html']) {
    const html = fs.readFileSync(path.join(root, name), 'utf8');
    assert.ok(html.includes('<!-- build:20261230a -->'), name + ' build 20261229i');
    assert.ok(html.includes('study-room.js?v=20261230a') && html.includes('study-zen.js?v=20261230a'), name + ' pins 20261229i');
  }
});
