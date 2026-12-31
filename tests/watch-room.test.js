const test = require('node:test');
const assert = require('node:assert/strict');
const { parseWatchUrl, normalizeWatchLinks, isWatchLandscape, computeWatchLandscapeLayout } = require('../study-room.js');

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
  const builds = [];
  for (const name of ['index.html', 'upload.html']) {
    const html = fs.readFileSync(path.join(root, name), 'utf8');
    const m = /<!-- build:(\d{8}[a-z]) -->/.exec(html);
    assert.ok(m && m[1] >= '20261230a', name + ' build includes the rainy TV room');
    assert.ok(html.includes('src="./study-room.js?v=' + m[1] + '"') && html.includes('src="./study-zen.js?v=' + m[1] + '"'), name + ' pins match build ' + m[1]);
    builds.push(m[1]);
  }
  assert.equal(builds[0], builds[1], 'index.html and upload.html share the same build');
});

test("Watch Room rain toggle: button, synced rain/thunder audio, stop on Done, owner-only", () => {
  const fs = require('fs');
  const path = require('path');
  const root = path.join(__dirname, '..');
  const sr = fs.readFileSync(path.join(root, 'study-room.js'), 'utf8');
  const zen = fs.readFileSync(path.join(root, 'study-zen.js'), 'utf8');
  // Button sits in the bottom bar between Zoom TV and Open link
  const bar = sr.match(/'<div class="sr-wt-bottom">' \+[\s\S]*?'<\/div>'/);
  assert.ok(bar, 'bottom bar markup found');
  const zi = bar[0].indexOf('id="sr-wt-zoom"'), ai = bar[0].indexOf('id="sr-wt-amb"'), ei = bar[0].indexOf('id="sr-wt-ext"');
  assert.ok(zi !== -1 && ai > zi && ei > ai, 'order is Zoom TV, Rain, Open link');
  assert.ok(bar[0].includes('class="sr-wt-btn" id="sr-wt-amb" aria-pressed="false"'), 'rain button starts off with aria-pressed=false');
  assert.ok(bar[0].includes('>♪ Rain</button>'), 'rain button label is ♪ Rain when off');
  assert.ok(sr.includes("b.textContent = wamb.on ? '♪ Rain on' : '♪ Rain';"), 'label becomes ♪ Rain on');
  assert.ok(sr.includes("b.setAttribute('aria-pressed', wamb.on ? 'true' : 'false');"), 'aria-pressed follows on/off');
  assert.ok(sr.includes('#sr-watch-tv #sr-wt-amb[aria-pressed="true"]{'), 'lit active pill style');
  assert.ok(sr.includes('#sr-watch-tv .sr-wt-bottom{position:static;display:flex;flex-wrap:wrap;') && sr.includes('white-space:nowrap;flex:0 0 auto'), 'bottom bar pills wrap into tidy rows (5 controls) without breaking a pill');
  assert.ok(sr.includes("watchOverlay.querySelector('#sr-wt-amb').onclick = toggleWatchAmb;"), 'rain button wired');
  // Same audio files and cache pin as Study Zen
  assert.ok(sr.includes("ogg: './assets/amb-retro-room.ogg'") && sr.includes("mp3: './assets/amb-retro-room.mp3'"), 'uses the retro rain/thunder files');
  assert.ok(zen.includes("v: '20261230a'") && sr.includes("var WATCH_AMB = {\n    v: '20261230a',"), 'audio pin matches Study Zen AMBIANCE.v');
  assert.ok(fs.existsSync(path.join(root, 'assets/amb-retro-room.ogg')) && fs.existsSync(path.join(root, 'assets/amb-retro-room.mp3')), 'audio files exist');
  // Gapless Web Audio loop + <audio loop> fallback
  assert.ok(sr.includes('src.loop = true; src.loopStart = 0; src.loopEnd = buf.duration;'), 'gapless AudioBufferSourceNode loop');
  assert.ok(sr.includes("var a = new Audio(); a.loop = true;"), 'HTML audio fallback loops');
  // Synced to the Watch Room background video position
  assert.ok(sr.includes("return watchOverlay ? watchOverlay.querySelector('video.sr-wt-bg') : null;"), 'sync reads the Watch Room background video');
  assert.ok(sr.includes('var t = bg.currentTime % dur;'), 'offset is video currentTime modulo audio duration');
  assert.ok(sr.includes('src.start(0, wambOffset(buf.duration));'), 'buffer source starts at the video offset');
  assert.ok(sr.includes('bg.currentTime % d'), 'fallback audio seeks to the video offset');
  // Lifecycle: off on open, stopped and released on Done/close, paused when hidden
  const openFn = sr.slice(sr.indexOf('function openWatchTv('), sr.indexOf('function openWatchTv(') + 600);
  assert.ok(openFn.includes('stopWatchAmb(true);'), 'opening Watch Room resets rain to off');
  const closeFn = sr.slice(sr.indexOf('function closeWatchTv()'), sr.indexOf('function ensureWatchOverlay()'));
  assert.ok(closeFn.includes('stopWatchAmb(true);'), 'Done/close stops and releases rain audio');
  assert.ok(sr.includes("watchOverlay.querySelector('#sr-wt-close').onclick = closeWatchTv;"), 'Done button closes Watch Room');
  assert.ok(sr.includes('if (document.hidden) pauseWatchAmbForHide(); else resumeWatchAmbAfterHide();'), 'pauses when tab hides and resumes re-synced');
  assert.ok(sr.includes('function startWatchAmb() {   // must run inside the tap'), 'audio starts from the tap gesture');
  // Does not touch the CRT TV media
  const ambBlock = sr.slice(sr.indexOf('var WATCH_AMB = {'), sr.indexOf('// ---- Watch Room player controls'));
  assert.ok(!/sr-wt-media|iframe/.test(ambBlock), 'rain audio code does not touch the CRT TV video');
  // Owner-only: overlay only opens for owner, and start/toggle re-check owner
  assert.ok(openFn.includes('if (!isOwner()) return;'), 'Watch Room overlay is owner-only');
  assert.ok(sr.includes('if (!isOwner() || !watchAmbOpen()) return;'), 'rain start is owner-only');
  assert.ok(sr.includes('function toggleWatchAmb(e) {\n    if (e) e.stopPropagation();\n    if (!isOwner()) return;'), 'rain toggle is owner-only');
});


// ---- Round 3: YouTube controls hidden, Play/Pause + tap shield, TV + Rain sound mixer ----
test('Watch Room round 3: YouTube embed hides controls and enables the JS API (youtube-nocookie kept)', () => {
  const { parseWatchUrl } = require('../study-room.js');
  for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/abcDEF12345', 'https://m.youtube.com/shorts/xyz_987-654', 'youtube.com/watch?v=abcDEF12345&list=PL12345']) {
    const r = parseWatchUrl(u);
    assert.equal(r.kind, 'youtube', u);
    assert.match(r.embedUrl, /^https:\/\/www\.youtube-nocookie\.com\/embed\//, u);
    for (const p of ['controls=0', 'enablejsapi=1', 'playsinline=1', 'rel=0', 'iv_load_policy=3', 'disablekb=1']) {
      assert.ok(r.embedUrl.includes(p), u + ' has ' + p);
    }
  }
  const v = parseWatchUrl('https://vimeo.com/123456789');
  assert.ok(!v.embedUrl.includes('controls=0'), 'Vimeo URL unchanged by YouTube params');
});

test('Watch Room round 3: Play/Pause button, tap shield over the TV glass, player commands', () => {
  const sr = fs.readFileSync(path.join(__dirname, '..', 'study-room.js'), 'utf8');
  assert.ok(sr.includes("'<div class=\"sr-wt-media\"><button type=\"button\" class=\"sr-wt-shield\" id=\"sr-wt-shield\""), 'tap shield starts inside .sr-wt-media');
  assert.ok(sr.includes('mediaEl.appendChild(shield); shield.onclick = onWatchShieldTap;'), 'shield stays inside media above the player and toggles play/pause');
  assert.ok(/function onWatchShieldTap\(e\) \{[\s\S]*?toggleWatchPlay\(e\);/.test(sr), 'shield tap handler still toggles play/pause');
  assert.ok(sr.includes('#sr-watch-tv .sr-wt-shield{position:absolute;inset:0;z-index:3;'), 'shield covers the whole TV glass');
  assert.ok(sr.includes('id="sr-wt-play" aria-pressed="true" aria-label="Pause video">⏸ Pause</button>'), 'Play/Pause button in the bar');
  assert.ok(sr.includes("watchOverlay.querySelector('#sr-wt-play').onclick = toggleWatchPlay;"), 'Play/Pause wired');
  assert.ok(sr.includes("ytCmd('pauseVideo')") && sr.includes("ytCmd('playVideo')"), 'YouTube pause/play commands');
  assert.ok(sr.includes("{ event: 'command', func: func, args: args || [] }"), 'YouTube command postMessage shape');
  assert.ok(sr.includes("{ method: 'play' }") === false ? sr.includes("postToFrame({ method: 'play' })") : true, 'Vimeo play');
  assert.ok(sr.includes("postToFrame({ method: 'pause' })"), 'Vimeo pause');
  assert.ok(sr.includes('wplay.video.play()') && sr.includes('wplay.video.pause()'), 'direct video play/pause');
  assert.ok(sr.includes("d.event === 'onStateChange'") && sr.includes("d.event === 'infoDelivery'"), 'YouTube state messages update the button');
  assert.ok(sr.includes("{ event: 'listening', id: 'sr-wt', channel: 'widget' }"), 'asks YouTube to send state events');
  assert.ok(sr.includes("wplay.video.addEventListener('pause'"), 'direct video pause keeps button in sync');
  assert.ok(sr.includes("vid.controls = false;"), 'direct video uses our controls instead of native bar');
  // Zoom stays on its own button; tapping the TV toggles play/pause
  assert.ok(sr.includes('id="sr-wt-zoom"'), 'Zoom TV button kept');
});

test('Watch Room round 3: Sound mixer with TV Video and Rain & Thunder sliders', () => {
  const sr = fs.readFileSync(path.join(__dirname, '..', 'study-room.js'), 'utf8');
  assert.ok(sr.includes('id="sr-wt-sound" aria-expanded="false" aria-controls="sr-wt-sound-panel">🔊 Sound</button>'), 'Sound button');
  assert.ok(sr.includes('id="sr-wt-sound-panel" role="group" aria-label="Sound mixer" hidden'), 'panel starts closed');
  assert.ok(sr.includes('id="sr-wt-tv-vol"') && sr.includes('id="sr-wt-rain-vol"'), 'two sliders');
  assert.ok(sr.includes('id="sr-wt-tv-pct"') && sr.includes('id="sr-wt-rain-pct"'), 'percentage readouts');
  assert.ok(sr.includes('id="sr-wt-tv-mute"') && sr.includes('id="sr-wt-rain-mute"'), 'quick mute icons');
  assert.ok(sr.includes("var TV_VOL_KEY = 'xrs-watch-tv-vol';"), 'TV volume saved separately');
  assert.ok(sr.includes("put('xrs-cozy-live-vol'"), 'rain volume uses Study Zen ambiance volume key');
  assert.ok(sr.includes("ytCmd('setVolume', [pct])") && sr.includes("ytCmd(pct === 0 ? 'mute' : 'unMute')"), 'YouTube volume');
  assert.ok(sr.includes("postToFrame({ method: 'setVolume', value: v })"), 'Vimeo volume');
  assert.ok(sr.includes('wplay.video.volume = v;'), 'direct video volume');
  assert.ok(sr.includes('wamb.master.gain.setTargetAtTime(wambGain()'), 'rain slider updates Web Audio master gain live');
  assert.ok(sr.includes('wamb.el.volume = v;'), 'rain slider updates <audio> fallback volume');
  assert.ok(sr.includes('if (v > 0 && !wamb.on && watchAmbOpen()) startWatchAmb();'), 'dragging rain up turns rain on');
  assert.ok(sr.includes('else if (v === 0 && wamb.on) { stopWatchAmb(false); wamb.on = false; paintWatchAmb(); }'), 'rain 0% turns rain off');
  assert.ok(sr.includes('function toggleSoundPanel(e)'), 'Sound toggles panel');
  assert.ok(sr.includes('if (soundOpen) setSoundOpen(false); else if (tabsHidden) setWatchTabsHidden(false); else closeWatchTv();'), 'Escape closes panel first, then restores hidden tabs, then closes');
  assert.ok(sr.includes('setSoundOpen(false);\n    setWatchTabsHidden(false);\n    stopWatchAmb(true);'), 'Done closes panel and stops rain');
  // owner-only
  assert.ok(sr.includes('function toggleSoundPanel(e) {\n    if (e) e.stopPropagation();\n    if (!isOwner()) return;'), 'sound panel owner-only');
  assert.ok(sr.includes('function toggleWatchPlay(e) {\n    if (e) e.stopPropagation();\n    if (!isOwner() || !wplay.kind) return;'), 'play/pause owner-only');
});


// ---- Round 4: Hide all tabs / Show tabs, CC toggle, scrub / seek bar ----
test('Watch Room round 4: Hide all tabs hides controls and leaves a Study Zen style Show tabs pill', () => {
  const sr = fs.readFileSync(path.join(__dirname, '..', 'study-room.js'), 'utf8');
  const zen = fs.readFileSync(path.join(__dirname, '..', 'study-zen.js'), 'utf8');
  assert.ok(sr.includes('id="sr-wt-hide" aria-pressed="false" aria-label="Hide all tabs"'), 'Hide all tabs pill in the dock');
  assert.ok(sr.includes('id="sr-wt-show" aria-label="Show tabs" title="Show tabs" hidden>'), 'Show tabs pill starts hidden');
  assert.ok(sr.includes('<span>Hide all tabs</span>') && sr.includes('<span>Show tabs</span>'), 'labels');
  const icon = 'M1 2h8.55a1.75 1.75 0 0 1 3.4 0H15v1h-2.05a1.75 1.75 0 0 1-3.4 0H1z';
  assert.ok(zen.includes(icon) && sr.split(icon).length === 3, 'same tiny sliders icon as Study Zen on both pills');
  assert.ok(sr.includes('#sr-watch-tv #sr-wt-show{position:absolute;z-index:7;right:max(10px, env(safe-area-inset-right));bottom:calc(12px + env(safe-area-inset-bottom));'), 'Show tabs pinned bottom-right, safe-area aware');
  assert.ok(sr.includes('background:rgba(10,14,22,.72);color:#e7e9ea;font:inherit;font-size:0.8rem;font-weight:700;') && zen.includes('background:rgba(10,14,22,.72); color:#e7e9ea; font:inherit; font-size:0.8rem; font-weight:700;'), 'Show tabs uses the Study Zen frosted pill look');
  assert.ok(sr.includes('#sr-watch-tv.sr-wt-hidden-ui .sr-wt-top,#sr-watch-tv.sr-wt-hidden-ui .sr-wt-dock{display:none !important}'), 'hidden mode hides title bar, Done, scrub bar, dock and Sound panel');
  assert.ok(sr.includes('if (tabsHidden && soundOpen) setSoundOpen(false);'), 'hiding tabs closes the Sound panel');
  assert.ok(sr.includes("watchOverlay.classList.toggle('sr-wt-hidden-ui', tabsHidden);"), 'toggles hidden class on #sr-watch-tv');
  assert.ok(sr.includes('function setWatchTabsHidden(on) {\n    if (!watchOverlay) return;\n    tabsHidden = !!on && isOwner();'), 'hide tabs is owner-only');
  const closeFn = sr.slice(sr.indexOf('function closeWatchTv()'), sr.indexOf('function ensureWatchOverlay()'));
  assert.ok(closeFn.includes('setWatchTabsHidden(false);'), 'closing resets hidden tabs');
  const openFn = sr.slice(sr.indexOf('function openWatchTv('), sr.indexOf('function openWatchTv(') + 900);
  assert.ok(openFn.includes('setWatchTabsHidden(false);'), 'opening resets hidden tabs');
});

test('Watch Room round 4: CC closed captions toggle for YouTube, Vimeo, and direct video', () => {
  const { parseWatchUrl } = require('../study-room.js');
  const sr = fs.readFileSync(path.join(__dirname, '..', 'study-room.js'), 'utf8');
  assert.ok(sr.includes('id="sr-wt-cc" aria-pressed="false" aria-label="Closed captions" title="Closed captions" hidden>CC</button>'), 'CC pill starts off');
  assert.ok(sr.includes('#sr-watch-tv #sr-wt-cc[aria-pressed="true"]{background:rgba(29,155,240,.9);'), 'CC lights up blue like Rain on');
  assert.ok(parseWatchUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ').embedUrl.includes('cc_load_policy=0'), 'YouTube captions start off');
  assert.ok(sr.includes("ytCmd('loadModule', ['captions']);") && sr.includes("ytCmd('setOption', ['captions', 'track', { languageCode: 'en' }]);"), 'YouTube CC on loads captions + English track');
  assert.ok(sr.includes("ytCmd('unloadModule', ['captions']);") && sr.includes("ytCmd('setOption', ['captions', 'track', {}]);"), 'YouTube CC off unloads captions');
  assert.ok(sr.includes("postToFrame(ccOn ? { method: 'enableTextTrack', value: 'en' } : { method: 'disableTextTrack' });"), 'Vimeo text tracks');
  assert.ok(sr.includes("tt[i].mode = ccOn ? 'showing' : 'hidden';"), 'direct video text tracks');
  assert.ok(sr.includes('function toggleWatchCc(e) {\n    if (e) e.stopPropagation();\n    if (!isOwner() || !wplay.kind) return;'), 'CC owner-only');
  const openFn = sr.slice(sr.indexOf('function openWatchTv('), sr.indexOf('function openWatchTv(') + 900);
  assert.ok(openFn.includes('ccOn = false;'), 'CC resets to off each open');
});

test('Watch Room round 4: scrub bar seeks YouTube, Vimeo, and direct video', () => {
  const sr = fs.readFileSync(path.join(__dirname, '..', 'study-room.js'), 'utf8');
  assert.ok(sr.includes('<div class="sr-wt-scrub" id="sr-wt-scrub-wrap" role="group" aria-label="Video position" hidden>'), 'scrub bar hidden until a video is loaded');
  assert.ok(sr.includes('<input type="range" id="sr-wt-scrub" min="0" max="1000" step="1" value="0" aria-label="Seek video" disabled>'), 'seek slider');
  assert.ok(sr.includes('<span class="sr-wt-time" id="sr-wt-cur">0:00</span>') && sr.includes('<span class="sr-wt-time dur" id="sr-wt-dur">--:--</span>'), 'elapsed and duration labels');
  assert.ok(sr.indexOf('id="sr-wt-scrub-wrap"') < sr.indexOf("'<div class=\"sr-wt-bottom\">'"), 'scrub bar sits above the button dock');
  assert.ok(sr.includes("if (h > 0) return h + ':' + (m < 10 ? '0' : '') + m + ':' + ss;"), 'formats hours for long videos');
  assert.ok(sr.includes("typeof d.info.currentTime === 'number' || typeof d.info.duration === 'number'"), 'reads YouTube infoDelivery time');
  assert.ok(sr.includes("ytCmd('seekTo', [sec, true]);"), 'YouTube seekTo');
  assert.ok(sr.includes("'timeupdate', 'loaded', 'durationchange'"), 'Vimeo time events');
  assert.ok(sr.includes("postToFrame({ method: 'setCurrentTime', value: sec });"), 'Vimeo seek');
  assert.ok(sr.includes("['loadedmetadata', 'durationchange', 'timeupdate', 'seeked']"), 'direct video time events');
  assert.ok(sr.includes('wplay.video.currentTime = sec;'), 'direct video seek');
  assert.ok(sr.includes("inp.addEventListener('pointerdown', startDrag);"), 'dragging pauses live slider overwrite');
  assert.ok(sr.includes('if (!scrub.dragging) {'), 'live updates skip the slider while dragging');
  assert.ok(!/youtube\.com\/iframe_api/.test(sr), 'no external YouTube iframe_api script (offline-safe postMessage)');
  assert.ok(sr.includes("'<span class=\"sr-wt-break\" aria-hidden=\"true\"></span>' +"), 'dock breaks into two tidy rows');
});

const fsL = require('node:fs');
const pathL = require('node:path');
const near = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;

test('Watch Room round 5: landscape detection only when wider than tall', () => {
  assert.equal(isWatchLandscape(844, 390), true);
  assert.equal(isWatchLandscape(932, 430), true);
  assert.equal(isWatchLandscape(667, 375), true);
  assert.equal(isWatchLandscape(390, 844), false);
  assert.equal(isWatchLandscape(500, 500), false);
});

test('Watch Room round 5: landscape fit shows the whole 704x1280 room centered with the video locked to the CRT', () => {
  for (const [vw, vh] of [[844, 390], [932, 430], [667, 375], [1024, 471]]) {
    const L = computeWatchLandscapeLayout(vw, vh, false);
    assert.equal(L.mode, 'fit');
    assert.ok(near(L.room.height, vh), 'room fills the height at ' + vw + 'x' + vh);
    assert.ok(near(L.room.width, vh * 704 / 1280), 'room keeps its aspect');
    assert.ok(near(L.room.top, 0) && L.room.left > 0, 'room fully visible and centered');
    assert.ok(near(L.room.left + L.room.width / 2, vw / 2));
    const s = L.screen;
    assert.ok(near(s.left, L.room.left + L.room.width * 213 / 704));
    assert.ok(near(s.top, L.room.top + L.room.height * 388 / 1280));
    assert.ok(near(s.width, L.room.width * 266 / 704));
    assert.ok(near(s.height, L.room.height * 202 / 1280));
    assert.ok(s.top >= 0 && s.top + s.height < vh * 0.5, 'CRT sits in the upper half, clear of the bottom remote');
  }
});

test('Watch Room round 5: landscape fit keeps the room inside left/right safe-area insets (notch)', () => {
  const L = computeWatchLandscapeLayout(844, 390, false, { left: 47, right: 47, top: 0, bottom: 21 });
  assert.ok(L.room.left >= 47 - 0.01 && L.room.left + L.room.width <= 844 - 47 + 0.01);
  assert.ok(L.room.top >= -0.01 && L.room.top + L.room.height <= 390 - 21 + 0.01);
  assert.ok(near(L.room.height, 390 - 21));
  assert.ok(near(L.screen.left, L.room.left + L.room.width * 213 / 704));
});

test('Watch Room round 5: landscape cinema letterboxes the video 16:9 over the full viewport', () => {
  for (const [vw, vh] of [[844, 390], [932, 430], [667, 375]]) {
    const L = computeWatchLandscapeLayout(vw, vh, true);
    assert.equal(L.mode, 'cinema');
    const s = L.screen;
    assert.ok(near(s.width / s.height, 16 / 9, 0.001));
    assert.ok(near(s.height, vh) && s.width < vw, 'fills height with side bars on phones');
    assert.ok(near(s.left + s.width / 2, vw / 2) && near(s.top, 0));
  }
  const wide = computeWatchLandscapeLayout(2000, 400, true).screen;
  assert.ok(near(wide.width / wide.height, 16 / 9, 0.001) && near(wide.width, 2000 * 0 + 400 * 16 / 9));
});

test('Watch Room round 5: landscape CSS, cinema fade, and portrait layout stays the original cover math', () => {
  const sr = fsL.readFileSync(pathL.join(__dirname, '..', 'study-room.js'), 'utf8');
  assert.ok(sr.includes("'<div class=\"sr-wt-blur\" aria-hidden=\"true\"><img src=\"' + WATCH_SCENE.poster + '"), 'blurred poster fills the sides');
  assert.ok(sr.includes('#sr-watch-tv .sr-wt-blur{display:none}'), 'blur hidden in portrait');
  assert.ok(sr.includes('#sr-watch-tv.sr-wt-land .sr-wt-break{display:none}'), 'landscape remote is one row');
  assert.ok(sr.includes('#sr-watch-tv.sr-wt-land .sr-wt-sound:not([hidden]){'), 'landscape sound panel stays hidden until opened');
  assert.ok(sr.includes('left:calc(env(safe-area-inset-left) + 8px);right:calc(env(safe-area-inset-right) + 8px)'), 'landscape dock respects side safe areas');
  assert.ok(sr.includes('#sr-watch-tv.sr-wt-cinema.sr-wt-idle .sr-wt-top'), 'cinema controls auto-fade');
  assert.ok(sr.includes('}, 3000);'), 'fade after ~3 s idle');
  assert.ok(sr.includes('if (watchCinema && watchIdle) { if (e) e.stopPropagation(); wakeWatchCinema(); return; }'), 'first tap in faded cinema only shows controls');
  assert.ok(sr.includes('var sc = Math.max(vw / natW, vh / natH);'), 'portrait still uses cover scaling');
  assert.ok(sr.includes('scr.style.left = Math.round(sl) + \'px\';'), 'portrait CRT rounding unchanged');
  assert.ok(sr.includes("window.visualViewport.addEventListener('resize', layoutWatchTv);"), 'relayout on visual viewport resize (rotation / Safari toolbar)');
  assert.ok(!/appendChild\(iframe\)|insertBefore\(iframe/.test(sr.slice(sr.indexOf('function layoutWatchTv'), sr.indexOf('function closeWatchTv'))), 'layout never moves the iframe');
});

const { watchErrorReason, watchErrorLinkLabel, computeWatchViewportBox, computeWatchControlInsets } = require('../study-room.js');

test('Watch Room round 6: blocked-video reasons and link labels', () => {
  assert.equal(watchErrorReason('youtube', 150), 'The uploader only allows it on YouTube');
  assert.equal(watchErrorReason('youtube', 101), 'The uploader only allows it on YouTube');
  assert.equal(watchErrorReason('youtube', '150'), 'The uploader only allows it on YouTube');
  assert.equal(watchErrorReason('youtube', 100), 'Video not found');
  assert.ok(watchErrorReason('youtube', 5).length > 0);
  assert.ok(watchErrorReason('vimeo').length > 0);
  assert.ok(watchErrorReason('file', 4).length > 0);
  assert.equal(watchErrorLinkLabel('youtube'), 'Open on YouTube \u2197');
  assert.equal(watchErrorLinkLabel('vimeo'), 'Open on Vimeo \u2197');
});

test('Watch Room round 6: error card markup, postMessage onError, Vimeo error, direct video error', () => {
  const sr = fsL.readFileSync(pathL.join(__dirname, '..', 'study-room.js'), 'utf8');
  assert.ok(sr.includes('id="sr-wt-err" role="alert" hidden'), 'error card exists and starts hidden');
  assert.ok(sr.includes('This video can' + String.fromCharCode(92) + 'u2019t play here'), 'card title');
  assert.ok(sr.includes("if (d.event === 'onError') { showWatchError(d.info); return; }"), 'YouTube onError handled');
  assert.ok(sr.includes("if (d.event === 'error') { showWatchError("), 'Vimeo error handled');
  assert.ok(sr.includes("vEl.addEventListener('error', function () { if (wplay.video === vEl) showWatchError("), 'direct video error handled');
  assert.ok(sr.includes("'#sr-watch-tv.sr-wt-blocked .sr-wt-media iframe,#sr-watch-tv.sr-wt-blocked .sr-wt-media video{visibility:hidden}'"), 'blocked player hidden behind the card');
  assert.ok(sr.includes('var has = !!wplay.kind && !wplay.blocked;\n    wrap.hidden = !has;'), 'seek bar hidden when blocked');
  assert.ok(sr.includes('clearWatchError();'), 'error card resets when a new video opens');
  assert.ok(sr.includes('clip-path:inset(0 round 8% / 10%)'), 'CRT clips the wider 16:9 iframe even on iOS');
  assert.ok(!/youtube\.com\/iframe_api/.test(sr), 'still no iframe_api script');
});

test('Watch Room round 6: overlay pins to the visible viewport (Safari toolbar) and portrait clears landscape styles', () => {
  // Backdrop stays the full layout viewport; the visual viewport only insets the controls.
  assert.deepEqual(computeWatchViewportBox(390, 844, null), { left: 0, top: 0, width: 390, height: 844 });
  assert.deepEqual(computeWatchViewportBox(390, 750, { width: 390, height: 664, offsetLeft: 0, offsetTop: 0, scale: 1 }), { left: 0, top: 0, width: 390, height: 750 });
  assert.deepEqual(computeWatchViewportBox(390, 844, { width: 390, height: 780, offsetLeft: 0, offsetTop: 12, scale: 1 }), { left: 0, top: 0, width: 390, height: 844 });
  assert.deepEqual(computeWatchControlInsets(390, 844, null), { top: 0, bottom: 0, left: 0, right: 0 });
  assert.deepEqual(computeWatchControlInsets(390, 750, { width: 390, height: 664, offsetLeft: 0, offsetTop: 0, scale: 1 }), { top: 0, bottom: 86, left: 0, right: 0 });
  assert.deepEqual(computeWatchControlInsets(390, 844, { width: 390, height: 780, offsetLeft: 0, offsetTop: 12, scale: 1 }), { top: 12, bottom: 52, left: 0, right: 0 });
  assert.deepEqual(computeWatchControlInsets(390, 844, { width: 200, height: 400, offsetLeft: 30, offsetTop: 40, scale: 2 }), { top: 0, bottom: 0, left: 0, right: 0 });
  // Pinch-zoomed: leave the layout alone.
  assert.deepEqual(computeWatchViewportBox(390, 844, { width: 200, height: 400, offsetLeft: 30, offsetTop: 40, scale: 2 }), { left: 0, top: 0, width: 390, height: 844 });
  const sr = fsL.readFileSync(pathL.join(__dirname, '..', 'study-room.js'), 'utf8');
  const layout = sr.slice(sr.indexOf('function layoutWatchTv'), sr.indexOf('function closeWatchTv'));
  assert.ok(layout.includes('var box = pinWatchOverlayToViewport();'), 'layout uses the visible viewport box');
  assert.ok(layout.includes('clearWatchLandscapeStyles();'), 'portrait clears landscape classes and inline sizes');
  assert.ok(sr.includes("window.visualViewport.addEventListener('scroll', layoutWatchTv);"), 'relayout when the visual viewport scrolls');
  assert.ok(sr.includes('bottom:-140px'), 'backdrop bleeds below the layout viewport');
  assert.ok(sr.includes('sr-wt-scroll-lock'), 'page scroll locked while Watch Room is open');
  assert.ok(sr.includes('unlockWatchPageScroll();'), 'scroll lock restored on close');
});
