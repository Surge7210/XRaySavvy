'use strict';
// Source-level guards for the guest first-impression work (intro, welcome block, sign-up nudge, upload.html head).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const index = read('index.html'), upload = read('upload.html'), auth = read('auth.js'), welcome = read('welcome.js');

test('intro: no fake loading bar or timer; Enter only; first visit ever only', () => {
  assert.ok(!/sp-load|sp-pct|setTimeout\(hide,\s*4000\)/.test(index), 'old loading bar / 4s timer is gone');
  assert.ok(/class="sp-enter">Enter</.test(index)); assert.ok(!/sp-skip/.test(index), "Skip link removed; Enter is the only way out (plus Esc)"); assert.ok(/function centerLogo/.test(index));
  assert.ok(/role', 'dialog'/.test(index) && /aria-modal/.test(index));
  assert.ok(/localStorage\.getItem\(SEEN_KEY\)/.test(index) && /xraysavvy\.intro\.v1/.test(index), 'first-visit flag lives in localStorage');
  assert.ok(!/xraysavvy\.splash\.shown/.test(index), 'no per-session flag any more');
  assert.ok(/xraysavvy-auth/.test(index.slice(index.indexOf('SEEN_KEY'))), 'signed-in visitors never see it');
  for (const n of [128, 192]) assert.ok(fs.existsSync(path.join(__dirname, '..', `logo-preview/xraysavvy-app-icon-${n}.png`)));
  assert.ok(fs.statSync(path.join(__dirname, '..', 'logo-preview/xraysavvy-app-icon-128.png')).size < 40000);
});

test('welcome block is static in index.html (no layout shift) and welcome.js only wires it', () => {
  assert.ok(/<section id="xrs-welcome"/.test(index));
  assert.ok(index.indexOf('id="xrs-welcome"') < index.indexOf('id="count"'));
  assert.ok(/classList\.add\('xw-off'\)/.test(index) && /classList\.add\('xw-nostrip'\)/.test(index));
  assert.ok(!/insertBefore\(root/.test(welcome) && !/createElement\('section'/.test(welcome));
});

test('guest nudge wording, Founding count and sign-up button', () => {
  assert.ok(auth.includes('Save your score and progress \\u2013 free account'));
  assert.ok(/foundingSpots\(\)\.then\(showSpots/.test(auth));
  assert.ok(/openAuth\('signup'\)|openSheet\('signup'\)|signup/.test(auth.slice(auth.indexOf('xrs-nudge-row'))));
  assert.ok(/Quiz done:/.test(index));
});

test('upload.html has icons and social preview tags', () => {
  for (const re of [/rel="icon"[^>]*favicon/, /rel="apple-touch-icon"/, /property="og:image" content="https:\/\/xraysavvy\.com\/og-image\.png/, /name="twitter:image"/, /name="twitter:card" content="summary_large_image"/, /property="og:title"/, /property="og:description"/])
    assert.ok(re.test(upload), String(re));
});
