// WebKit / iPhone-size check: Study Zen ambiance must start again after the page
// is backgrounded (visibility hidden → visible), including when a tap is needed.
// Stubs AudioContext so resume() can be forced to fail until a user gesture,
// the way iOS Safari often behaves after switching apps.
//   node tools/e2e/ambience-resume.js [pageUrl] [--shots=/dir/prefix-]
// With no URL, serves this repo locally. Needs playwright-core (PLAYWRIGHT_CORE
// or the default path below) with `webkit` installed. Exits 1 on any failure.
const fs = require('fs'), path = require('path'), http = require('http');
const { webkit, devices } = require(process.env.PLAYWRIGHT_CORE || '/usr/local/lib/pnpm/5/node_modules/playwright-core');
const args = process.argv.slice(2);
const opt = n => { const a = args.find(x => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : null; };
const SHOTS = opt('shots');
const results = [];
const ok = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' :: ' + extra : '')); };

function startServer(root) {
  const mime = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
    '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
    '.mp4': 'video/mp4', '.webm': 'video/webm', '.ico': 'image/x-icon',
    '.woff2': 'font/woff2'
  };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    let p = decodeURIComponent(u.pathname);
    if (p === '/') p = '/upload.html';
    const file = path.normalize(path.join(root, p));
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(err.code === 'ENOENT' ? 404 : 500); return res.end(String(err)); }
      res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(buf);
    });
  });
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, origin: 'http://127.0.0.1:' + server.address().port }));
    server.on('error', reject);
  });
}

const AUDIO_STUB = `(() => {
  function param(v) {
    return {
      value: v,
      setTargetAtTime: function (n) { this.value = n; },
      setValueAtTime: function (n) { this.value = n; },
      cancelScheduledValues: function () {},
      linearRampToValueAtTime: function (n) { this.value = n; }
    };
  }
  function FakeGain() { this.gain = param(0); }
  FakeGain.prototype.connect = function () { return this; };
  function FakeBuffer(ch, len, rate) {
    this.numberOfChannels = ch; this.length = len; this.sampleRate = rate || 22050;
    this.duration = (len || 22050) / this.sampleRate;
  }
  FakeBuffer.prototype.getChannelData = function () { return new Float32Array(this.length); };
  function FakeSource(ctx) {
    this.ctx = ctx; this.buffer = null; this.loop = false; this.loopStart = 0; this.loopEnd = 0; this._started = false;
  }
  FakeSource.prototype.connect = function () { return this; };
  FakeSource.prototype.start = function () { this._started = true; this.ctx._sources.add(this); };
  FakeSource.prototype.stop = function () { this._started = false; this.ctx._sources.delete(this); };
  function FakeCtx() {
    this.state = 'suspended';
    this.currentTime = 0;
    this.destination = {};
    this._sources = new Set();
    this.onstatechange = null;
    var self = this;
    this._tick = setInterval(function () { if (self.state === 'running') self.currentTime += 0.05; }, 50);
  }
  FakeCtx.prototype._set = function (st) {
    this.state = st;
    if (typeof this.onstatechange === 'function') this.onstatechange();
  };
  FakeCtx.prototype.resume = function () {
    if (window.__requireGesture && !window.__inGesture) return Promise.reject(new Error('NotAllowedError'));
    this._set('running');
    return Promise.resolve();
  };
  FakeCtx.prototype.suspend = function () { this._set('suspended'); return Promise.resolve(); };
  FakeCtx.prototype.close = function () { clearInterval(this._tick); this._set('closed'); return Promise.resolve(); };
  FakeCtx.prototype.createGain = function () { return new FakeGain(); };
  FakeCtx.prototype.createBuffer = function (ch, len, rate) { return new FakeBuffer(ch, len, rate); };
  FakeCtx.prototype.createBufferSource = function () { return new FakeSource(this); };
  FakeCtx.prototype.decodeAudioData = function (data, succ) {
    var b = new FakeBuffer(1, 44100, 22050);
    if (succ) succ(b);
    return Promise.resolve(b);
  };
  window.AudioContext = FakeCtx;
  window.webkitAudioContext = FakeCtx;
  window.__requireGesture = false;
  window.__inGesture = false;
  function enter() { window.__inGesture = true; }
  function leave() { setTimeout(function () { window.__inGesture = false; }, 0); }
  document.addEventListener('pointerdown', enter, true);
  document.addEventListener('touchend', enter, true);
  document.addEventListener('keydown', enter, true);
  document.addEventListener('click', leave, true);
  document.addEventListener('keyup', leave, true);
})();`;

(async () => {
  const root = path.resolve(__dirname, '../..');
  let given = args.find(a => !a.startsWith('--'));
  let server;
  if (!given) {
    const s = await startServer(root);
    server = s.server;
    given = s.origin + '/upload.html';
  }
  const b = await webkit.launch();
  const ctx = await b.newContext({ ...devices['iPhone 14'], viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => { errs.push(e.message); console.log('[pageerror]', e.message); });
  await page.addInitScript(AUDIO_STUB);

  await page.goto(given, { waitUntil: 'load' });
  await page.waitForTimeout(800);

  const enabled = await page.evaluate(() => {
    if (!window.XRS || !window.XRSZen || typeof XRSZen.refresh !== 'function' || !XRSZen._test) {
      return { ok: false, reason: 'XRSZen hooks missing' };
    }
    const id = 'e2e-amb-user';
    XRS.user = { id: id, email: 'e2e@example.com', meta: {} };
    try {
      localStorage.setItem('xrs-cozy-live-bg', 'cozy');
      localStorage.setItem('xrs-cozy-live-bg-uid', id);
      localStorage.setItem('xrs-cozy-live-scene', 'cabin');
      localStorage.setItem('xrs-cozy-live-still', '1');
    } catch (e) {}
    const q = document.getElementById('screen-quiz');
    if (q) q.classList.remove('hidden');
    XRSZen.refresh();
    const dock = document.getElementById('cozy-dock');
    const btn = document.getElementById('cozy-amb');
    return { ok: !!(dock && btn && !btn.hidden), dockHidden: !!(dock && dock.hidden), hasBtn: !!btn };
  });
  ok('Study Zen dock and Ambiance button appear for a signed-in user', enabled.ok, JSON.stringify(enabled));

  const ambBtn = page.locator('#cozy-amb');
  await ambBtn.click();
  await page.waitForTimeout(800);
  let info = await page.evaluate(() => XRSZen._test.info());
  ok('tapping Ambiance starts a session that is actually playing', !!(info.session && info.playing), JSON.stringify(info));
  ok('toggle shows pressed / On while playing', info.btnPressed === 'true', JSON.stringify(info));
  if (SHOTS) await page.screenshot({ path: SHOTS + 'playing.png', fullPage: true });

  await page.evaluate(() => {
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return hidden; } });
    window.__setHidden = function (v) { hidden = !!v; document.dispatchEvent(new Event('visibilitychange')); };
  });

  // From here on, resume() requires a user gesture — like iOS after switching apps.
  await page.evaluate(() => { window.__requireGesture = true; });
  await page.evaluate(() => window.__setHidden(true));
  await page.waitForTimeout(200);
  let hid = await page.evaluate(() => XRSZen._test.info());
  ok('hiding the page pauses ambiance (session stays On, not playing)', !!(hid.session && !hid.playing), JSON.stringify(hid));

  // Coming back without a tap: auto-resume should fail, and a one-time tap listener should be armed.
  await page.evaluate(() => window.__setHidden(false));
  await page.waitForTimeout(400);
  // Also fire pageshow + focus, as a real iPhone would.
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pageshow'));
    window.dispatchEvent(new Event('focus'));
  });
  await page.waitForTimeout(400);
  const afterVisible = await page.evaluate(() => XRSZen._test.info());
  ok('coming back without a tap leaves sound off and arms a resume gesture',
    !!(afterVisible.session && !afterVisible.playing && (afterVisible.needsGesture || afterVisible.gestureArmed)),
    JSON.stringify(afterVisible));
  ok('toggle still reports On (pressed) when the session is On but silent', afterVisible.btnPressed === 'true', JSON.stringify(afterVisible));
  ok('button offers a "tap to resume" hint when silent', afterVisible.hintHidden === false, JSON.stringify(afterVisible));
  if (SHOTS) await page.screenshot({ path: SHOTS + 'silent-after-return.png', fullPage: true });

  // First tap anywhere should restart it (not turn the session off).
  await page.mouse.click(40, 80);
  await page.waitForTimeout(800);
  let resumed = await page.evaluate(() => XRSZen._test.info());
  ok('first tap after returning restarts ambiance', !!(resumed.session && resumed.playing), JSON.stringify(resumed));
  ok('toggle stays On after the resume tap (it must not treat that tap as Mute)', resumed.btnPressed === 'true', JSON.stringify(resumed));

  // Toggle: if audio is force-stopped, tapping the On button restarts (does not turn off).
  await page.evaluate(async () => { await XRSZen._test.suspend(); });
  await page.waitForTimeout(400);
  let silent = await page.evaluate(() => XRSZen._test.info());
  ok('forced suspend while On leaves the session on and the sound off', !!(silent.session && !silent.playing), JSON.stringify(silent));
  await ambBtn.click();
  await page.waitForTimeout(800);
  let fromToggle = await page.evaluate(() => XRSZen._test.info());
  ok('tapping the On button while silent restarts sound (does not turn it off)', !!(fromToggle.session && fromToggle.playing), JSON.stringify(fromToggle));

  // Sound-off stays off across a hide/show cycle.
  const offClick = await page.evaluate(() => {
    const before = XRSZen._test.info();
    const btn = document.getElementById('cozy-amb');
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return { before, after: XRSZen._test.info() };
  });
  let off = offClick.after;
  ok('tapping the toggle while actually playing turns sound off', !!(!off.session && !off.playing), JSON.stringify(offClick));
  await page.evaluate(() => window.__setHidden(true));
  await page.evaluate(() => window.__setHidden(false));
  await page.waitForTimeout(400);
  let stillOff = await page.evaluate(() => XRSZen._test.info());
  ok('coming back does not autoplay if the user had sound off', !!(!stillOff.session && !stillOff.playing && !stillOff.gestureArmed), JSON.stringify(stillOff));

  ok('no page errors', errs.length === 0, errs.join(' | '));
  if (SHOTS) await page.screenshot({ path: SHOTS + 'after.png', fullPage: true });

  await b.close();
  if (server) server.close();
  const failed = results.filter(x => !x).length;
  console.log(failed ? ('FAILED ' + failed + ' of ' + results.length) : ('All ' + results.length + ' checks passed'));
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
