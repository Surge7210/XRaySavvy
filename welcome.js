/* First-time-visitor welcome on the Projections tab (home page). Signed-out visitors only. */
(function () {
  var DISMISS_KEY = 'xraysavvy.welcomeStrip.v1';
  var A = './assets/welcome/';

  var css = '' +
  /* welcome block */
  '#xrs-welcome{margin:0 0 0.9rem}' +
  '.xw-strip{position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:0.4rem 0.6rem;padding:0.5rem 1.9rem 0.5rem 0.75rem;border-radius:14px;border:1px solid rgba(29,155,240,.45);background:linear-gradient(135deg, rgba(29,155,240,.16), var(--card) 60%);margin-bottom:0.6rem}' +
  '.xw-strip p{margin:0;flex:1 1 7.5rem;min-width:0;font-size:0.84rem;font-weight:600;line-height:1.3}' +
  '.xw-try{flex:none;min-height:36px;padding:0.35rem 0.85rem;border-radius:999px;border:none;background:var(--accent);color:#fff;font:inherit;font-size:0.88rem;font-weight:700;cursor:pointer;white-space:nowrap}' +
  '.xw-x{position:absolute;top:0.05rem;right:0.05rem;width:34px;height:34px;border-radius:50%;border:none;background:transparent;color:var(--muted);font-size:1.25rem;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center}' +
  '.xw-x:hover,.xw-x:focus-visible{color:var(--text);background:rgba(255,255,255,.06)}' +
  '.xw-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0.45rem}' +
  '.xw-card{display:flex;flex-direction:column;align-items:stretch;gap:0;min-width:0;padding:0;background:var(--card);border:1px solid var(--border);border-radius:12px;overflow:hidden;color:var(--text);text-decoration:none;-webkit-tap-highlight-color:transparent}' +
  '.xw-card:hover,.xw-card:focus-visible{border-color:var(--accent);outline:none}' +
  '.xw-thumb{display:block;width:100%;height:auto;aspect-ratio:2/1;object-fit:cover;object-position:top center;background:#0b1016;border:none;border-bottom:1px solid var(--border);border-radius:0}' +
  '.xw-go{display:none}' +
  '.xw-body{min-width:0;padding:0.35rem 0.45rem 0.45rem}' +
  '.xw-title{display:block;font-size:0.82rem;font-weight:700;line-height:1.25}' +
  '.xw-desc{display:block;margin-top:0.1rem;font-size:0.72rem;line-height:1.3;color:var(--muted)}' +
  '.xw-proof{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:0.15rem 0.3rem;margin:0.4rem 0 0;font-size:0.68rem;color:var(--muted)}' +
  '.xw-proof > span{white-space:nowrap}' +
  '.xw-proof .xw-dot{opacity:.6}' +
  '.xw-f50{display:inline-flex;align-items:center;gap:0.35rem}' +
  '.xw-f50-pill{display:inline-block;font-size:0.62rem;font-weight:700;letter-spacing:0.07em;color:#f5d58a;background:rgba(245,197,81,.12);border:1px solid rgba(245,197,81,.35);border-radius:999px;padding:0.1rem 0.42rem}' +
  '.xw-f50 b{color:var(--text)}' +
  '@media (max-width:340px){.xw-title{font-size:0.74rem}.xw-desc{font-size:0.68rem}}';
  var st = document.createElement('style'); st.id = 'xrs-welcome-css'; st.textContent = css; document.head.appendChild(st);

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  var refView = document.getElementById('ref-view');
  var count = document.getElementById('count');
  if (!refView) return;

  var root = el('section', ''); root.id = 'xrs-welcome'; root.setAttribute('aria-label', 'Welcome to XRaySavvy');

  // 1. Welcome strip
  var strip = el('div', 'xw-strip');
  strip.appendChild(el('p', '', 'Free study tools built by current students, for students.'));
  var tryBtn = el('button', 'xw-try', 'Try a quiz, no sign-up'); tryBtn.type = 'button';
  tryBtn.onclick = function () { var t = document.getElementById('tab-quiz'); if (t) t.click(); window.scrollTo(0, 0); };
  strip.appendChild(tryBtn);
  var x = el('button', 'xw-x', '\u00D7'); x.type = 'button'; x.setAttribute('aria-label', 'Hide welcome message');
  x.onclick = function () { lsSet(DISMISS_KEY, '1'); strip.remove(); };
  strip.appendChild(x);
  if (lsGet(DISMISS_KEY) !== '1') root.appendChild(strip);

  // 2. Three compact feature cards
  var cards = [
    { img: 'feat-quiz.webp?v=20261210h', alt: 'A multiple-choice projections quiz question on XRaySavvy', title: 'Projections quizzes and flashcards', desc: 'Practice CR angle and location.', action: 'quiz' },
    { img: 'feat-upload.webp', alt: 'The Upload & Quiz page with a Tap to choose a file box', title: 'Upload & Cram', desc: 'Turn your personal notes or class PowerPoint slides into a quiz', href: './upload.html' },
    { img: 'feat-zen-fire-wide.webp', alt: 'The Study Zen winter cabin with its fireplace, window, mug and book', title: 'Study Zen', desc: 'Your own study room with live backgrounds and white noise.', action: 'zen' }
  ];
  var grid = el('div', 'xw-cards');
  cards.forEach(function (c) {
    var a = el(c.href ? 'a' : 'button', 'xw-card');
    if (c.href) a.href = c.href; else { a.type = 'button'; }
    var img = el('img', 'xw-thumb'); img.src = A + c.img; img.alt = c.alt; img.width = 480; img.height = 333; img.loading = 'lazy'; img.decoding = 'async';
    a.appendChild(img);
    var body = el('span', 'xw-body');
    body.appendChild(el('span', 'xw-title', c.title));
    body.appendChild(el('span', 'xw-desc', c.desc));
    a.appendChild(body);
    var go = el('span', 'xw-go'); go.setAttribute('aria-hidden', 'true'); go.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
    a.appendChild(go);
    if (c.action === 'zen') a.onclick = openZen;
    if (c.action === 'quiz') a.onclick = function () { var t = document.getElementById('tab-quiz'); if (t) t.click(); window.scrollTo(0, 0); };
    grid.appendChild(a);
  });
  root.appendChild(grid);

  // 4. Light social proof + live Founding 50 counter
  var proof = el('p', 'xw-proof');
  var f50 = el('span', 'xw-f50'); f50.hidden = true;
  var dot = el('span', 'xw-dot', '\u00B7');
  var built = el('span', '', 'Built in a real rad tech program'); built.appendChild(document.createTextNode(' ')); built.appendChild(dot); proof.appendChild(built);
    f50.appendChild(el('span', 'xw-f50-pill', 'FOUNDING 50'));
  var fnum = el('b', ''); var ftxt = el('span', '');
  f50.appendChild(fnum); f50.appendChild(ftxt);
  proof.appendChild(f50);
  root.appendChild(proof);

  function setSpots(n) {
    if (typeof n !== 'number' || !isFinite(n) || !(n > 0)) { f50.hidden = true; return; }
    n = Math.min(50, Math.floor(n));
    fnum.textContent = String(n);
    ftxt.textContent = ' of 50 spots left';
    f50.hidden = false;
  }
  if (window.XRS && XRS.foundingSpots) { try { XRS.foundingSpots().then(setSpots, function () { setSpots(null); }); } catch (e) { setSpots(null); } }

  function openZen() {
    // The Background chooser (Study Zen) lives on the quiz mode bar: open Multiple Choice, then the chooser.
    var mc = document.getElementById('tab-mc'); if (mc) mc.click();
    var tries = 0;
    (function wait() {
      var b = document.getElementById('cozy-bg');
      if (b && b.offsetParent !== null) { setTimeout(function () { b.click(); }, 0); return; }   // after the card's own click has finished bubbling (the menu closes on outside clicks)
      if (++tries < 30) setTimeout(wait, 100);
    })();
  }

  refView.insertBefore(root, count || refView.firstChild);

  // Signed-out only
  function sync() {
    var signedIn = !!(window.XRS && XRS.user && XRS.user.id);
    root.hidden = signedIn;
    root.style.display = signedIn ? 'none' : '';
  }
  sync();
  if (window.XRS && XRS.on) XRS.on(sync);

})();
