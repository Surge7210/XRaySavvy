// Static checks for the Study Zen ambiance resume-after-background fix.
// The engine lives inside study-zen.js (shared by upload.html and index.html).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'study-zen.js'), 'utf8');
const upload = fs.readFileSync(path.join(root, 'upload.html'), 'utf8');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('study-zen.js resumes ambiance when the page becomes visible again', () => {
  assert.match(src, /addEventListener\('visibilitychange'/);
  assert.match(src, /document\.hidden\)\s*ambOnHidden\(\);\s*else\s*ambOnForeground\(\)/);
  assert.match(src, /addEventListener\('pageshow'/);
  assert.match(src, /addEventListener\('focus'/);
  assert.match(src, /addEventListener\('pagehide'/);
});

test('a one-time pointerdown / touchend / keydown listener is armed after returning', () => {
  assert.match(src, /function armGestureResume/);
  assert.match(src, /\['pointerdown',\s*'touchend',\s*'keydown'\]/);
  assert.match(src, /ambOnForeground\(\)\s*\{[\s\S]*armGestureResume\(\)/);
  assert.match(src, /never autoplay if the user had sound off/);
});

test('AudioContext onstatechange and HTMLMediaElement pause are handled', () => {
  assert.match(src, /ctx\.onstatechange\s*=/);
  assert.match(src, /interrupted/);
  assert.match(src, /suspended/);
  assert.match(src, /addEventListener\('pause'/);
});

test('a closed or broken AudioContext is recreated, and BufferSources are not reused after a pause', () => {
  assert.match(src, /function ambCtxBroken/);
  assert.match(src, /function ambResetEngine/);
  assert.match(src, /amb\.ctx\.state === 'closed'/);
  assert.match(src, /function ambPause\(\)[\s\S]*amb\.cur = null/);
  assert.match(src, /if \(amb\.ctx && ambCtxBroken\(\)\) ambResetEngine\(\)/);
});

test('the sound toggle restarts audio when the session is On but nothing is actually playing', () => {
  assert.match(src, /function ambToggle/);
  assert.match(src, /function ambIsLive/);
  assert.match(src, /if \(amb\.session && ambIsLive\(\) && !amb\.needsGesture\) ambStop\(\)/);
  assert.match(src, /else ambStart\(\)/);
  assert.match(src, /onclick = ambToggle/);
});

test('upload.html and index.html share a versioned study-zen.js that matches the page build marker', () => {
  const um = /<!-- build:(\w+) -->/.exec(upload);
  const im = /<!-- build:(\w+) -->/.exec(index);
  const us = /src="\.\/study-zen\.js\?v=([\w.-]+)"/.exec(upload);
  const is_ = /src="\.\/study-zen\.js\?v=([\w.-]+)"/.exec(index);
  assert.ok(um && im && us && is_, 'build marker and study-zen include must exist');
  assert.equal(us[1], is_[1], 'both pages must pin the same study-zen.js version');
  assert.equal(um[1], us[1], 'upload.html build marker should bump with study-zen.js');
  assert.equal(im[1], is_[1], 'index.html build marker should bump with study-zen.js');
});
