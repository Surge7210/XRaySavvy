/* Study Room bottom tab (owner-only preview, branch preview/study-room-tab).
   Owner account only (same public, non-secret OWNER_ID as auth.js / my-library.js): the bottom bar becomes
   X-Ray Projections · Study Room · Quiz · Flashcards · Upload (Progress moves to the Account menu's "See my progress",
   which already opens it). Everyone else keeps the original 5 tabs unchanged.
   The room picker reads/writes the same Study Zen settings study-zen.js uses (scene key + Background = Study Zen),
   then calls XRSZen.refresh(), so the choice is the same one the Study Zen "Display options" menu shows. */
(function () {
  var OWNER_ID = 'd08e9b9c-3e14-45f5-8ad0-44df864ff0ee';
  var ZEN_SCENE = 'xrs-cozy-live-scene', ZEN_BG = 'xrs-cozy-live-bg', ZEN_BG_UID = 'xrs-cozy-live-bg-uid', ZEN_BG_DIRTY = 'xrs-cozy-live-bg-dirty';
  var ROOMS = {
    cabin: { name: 'Winter Cabin', blurb: 'Snowy cabin at night, crackling fire', poster: './assets/bg-cabin-live-moon2-poster.jpg?v=20261204p', webp: './assets/bg-cabin-live-moon2-poster.webp?v=20261204p', video: './assets/bg-cabin-live-moon2.mp4', pos: '4% 50%' },
    rainy: { name: 'Castle', blurb: 'Castle window over the valley', poster: './assets/bg-zen-window-norain-poster.jpg?v=20261204p', webp: './assets/bg-zen-window-norain-poster.webp?v=20261204p', video: './assets/bg-zen-window-norain.mp4', pos: '50% 38%' },
    penthouse: { name: 'Penthouse View', blurb: 'City skyline lounge, sunset or night', poster: './assets/bg-penthouse-night-poster.jpg?v=20261223a', webp: './assets/bg-penthouse-night-poster.webp?v=20261223a', video: './assets/bg-penthouse-night.mp4', pos: '50% 50%' },
    retro: { name: '90s CRT TV Room', blurb: 'Retro bedroom with a working CRT TV', poster: './assets/bg-retro-room-poster.jpg?v=20261224b', webp: './assets/bg-retro-room-poster.webp?v=20261224b', video: './assets/bg-retro-room.mp4', pos: '50% 50%' }
  };
  function isOwner() { return !!(window.XRS && XRS.user && XRS.user.id === OWNER_ID); }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function currentRoom() { var s = get(ZEN_SCENE); return ROOMS[s] ? s : 'cabin'; }
  function zenOn() { return get(ZEN_BG) === 'cozy' && window.XRS && XRS.user && get(ZEN_BG_UID) === XRS.user.id; }
  function refreshZen() { try { if (window.XRSZen && XRSZen.refresh) XRSZen.refresh(); } catch (e) {} }
  function selectRoom(id) { if (!ROOMS[id]) return; put(ZEN_SCENE, id); refreshZen(); paint(); }
  // Same writes study-zen.js setBg('cozy') makes: local mirror + owner id + unsaved flag (saved to the account on next load).
  function turnZenOn() {
    if (!window.XRS || !XRS.user) return;
    put(ZEN_BG, 'cozy'); put(ZEN_BG_UID, XRS.user.id); put(ZEN_BG_DIRTY, '1');
    refreshZen();
  }

  var css = document.createElement('style');
  css.id = 'study-room-css';
  css.textContent = [
    '#tab-studyroom{display:none}',
    'body.sr-owner #tab-studyroom{display:flex}',
    'body.sr-owner #tab-progress{display:none}',
    '#tab-studyroom .bt-label{white-space:nowrap}',
    '#study-room-view{padding-bottom:0.5rem}',
    '.sr-head h2{margin:0.2rem 0 0.2rem;font-size:1.35rem}',
    '.sr-head p{margin:0 0 0.9rem;color:var(--muted);font-size:0.9rem}',
    '.sr-sec{font-size:0.78rem;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:var(--muted);margin:0.9rem 0 0.5rem}',
    '.sr-grid{display:grid;grid-template-columns:1fr 1fr;gap:0.7rem}',
    '.sr-card{position:relative;display:block;width:100%;padding:0;border-radius:14px;overflow:hidden;border:2px solid var(--border);background:var(--card);color:var(--text);font:inherit;text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent}',
    '.sr-card.sel{border-color:var(--accent);box-shadow:0 0 0 2px rgba(29,155,240,0.35)}',
    '.sr-card:focus-visible{outline:2px solid var(--accent);outline-offset:2px}',
    '.sr-thumb{display:block;position:relative;width:100%;aspect-ratio:3/4;background:#0b0d10;overflow:hidden}',
    '.sr-thumb img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}',
    '.sr-thumb::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,transparent 55%,rgba(6,8,12,0.55))}',
    '.sr-meta{padding:0.55rem 0.65rem 0.65rem}',
    '.sr-name{display:block;font-weight:700;font-size:0.95rem}',
    '.sr-blurb{display:block;color:var(--muted);font-size:0.76rem;line-height:1.3;margin-top:0.1rem}',
    '.sr-badge{position:absolute;top:8px;left:8px;z-index:2;font-size:0.68rem;font-weight:700;padding:3px 8px;border-radius:999px;background:rgba(29,155,240,0.92);color:#fff}',
    '.sr-check{position:absolute;top:8px;right:8px;z-index:2;width:24px;height:24px;border-radius:50%;background:var(--accent);color:#fff;display:none;align-items:center;justify-content:center;font-size:0.85rem;font-weight:700}',
    '.sr-card.sel .sr-check{display:flex}',
    '.sr-card.soon{cursor:default;border-style:dashed;opacity:0.92}',
    '.sr-card.soon .sr-badge{background:rgba(56,68,77,0.92);color:#e7e9ea;left:auto;right:8px}',
    '.sr-art-penthouse{background:linear-gradient(180deg,#0b1230 0%,#1d2a5a 45%,#3b2f63 70%,#0d1020 100%)}',
    '.sr-art-penthouse::before{content:"";position:absolute;left:8%;right:8%;bottom:0;height:48%;background:repeating-linear-gradient(90deg,#141a33 0 14px,#1c2447 14px 17px,#0f1428 17px 30px);clip-path:polygon(0 35%,12% 35%,12% 15%,28% 15%,28% 45%,40% 45%,40% 0,55% 0,55% 30%,70% 30%,70% 10%,86% 10%,86% 40%,100% 40%,100% 100%,0 100%);opacity:0.95}',
    '.sr-art-penthouse .sr-stars{position:absolute;inset:0;background-image:radial-gradient(1.2px 1.2px at 20% 18%,#fff,transparent),radial-gradient(1px 1px at 62% 12%,#dfe8ff,transparent),radial-gradient(1.3px 1.3px at 80% 26%,#fff,transparent),radial-gradient(1px 1px at 38% 30%,#cfd9ff,transparent),radial-gradient(1px 1px at 50% 8%,#fff,transparent)}',
    '.sr-art-retro{background:linear-gradient(180deg,#3a2a4d 0%,#4a3456 55%,#2a1e33 100%)}',
    '.sr-art-retro::before{content:"";position:absolute;left:22%;right:22%;top:30%;height:34%;border-radius:10px;background:#1a1a1f;border:5px solid #8a8f99;box-shadow:0 0 18px rgba(120,200,255,0.45),inset 0 0 14px rgba(120,200,255,0.35)}',
    '.sr-art-retro::after{content:"";position:absolute;left:30%;right:30%;top:66%;height:12%;background:#6b4a2e;border-radius:3px}',
    '.sr-actions{display:flex;flex-direction:column;gap:0.55rem;margin-top:1rem}',
    '.sr-actions button,.sr-actions a{display:flex;align-items:center;justify-content:center;gap:0.45rem;min-height:48px;border-radius:12px;border:none;font:inherit;font-weight:700;font-size:0.95rem;cursor:pointer;text-decoration:none;padding:0.6rem 0.8rem}',
    '.sr-actions .btn-primary{background:var(--accent);color:#fff}',
    '.sr-actions .btn-secondary{background:#38444d;color:#fff}',
    '.sr-now{margin:0.9rem 0 0;color:var(--muted);font-size:0.82rem;text-align:center}',
    '.sr-now b{color:var(--text)}',
    '#sr-preview{position:fixed;inset:0;z-index:80;background:#0b0d10;display:none}',
    '#sr-preview.open{display:block}',
    '#sr-preview img,#sr-preview video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}',
    '#sr-preview video{opacity:0;transition:opacity .35s ease}',
    '#sr-preview video.on{opacity:1}',
    '#sr-preview .sr-pv-ov{position:absolute;inset:0;background:linear-gradient(180deg,rgba(6,8,12,.45),transparent 25%,transparent 65%,rgba(6,8,12,.7))}',
    '#sr-preview .sr-pv-top{position:absolute;top:calc(env(safe-area-inset-top) + 14px);left:16px;right:16px;display:flex;justify-content:space-between;align-items:center;gap:10px}',
    '#sr-preview .sr-pv-title{color:#fff;font-weight:700;text-shadow:0 1px 3px rgba(0,0,0,.8)}',
    '#sr-preview .sr-pv-close{min-height:40px;padding:0 16px;border-radius:999px;border:1px solid rgba(255,255,255,.35);background:rgba(15,20,25,.7);color:#fff;font:inherit;font-weight:700;cursor:pointer}',
    '#sr-preview .sr-pv-bottom{position:absolute;left:16px;right:16px;bottom:calc(env(safe-area-inset-bottom) + 22px);display:flex;flex-direction:column;gap:0.55rem}',
    '#sr-preview .sr-pv-bottom button{min-height:48px;border-radius:12px;border:none;font:inherit;font-weight:700;cursor:pointer}',
    '@media (prefers-reduced-motion: reduce){#sr-preview video{display:none}}'
  ].join('\n');
  document.head.appendChild(css);

  // ---- Bottom bar swap (both index.html and upload.html) ----
  function syncNav() {
    var owner = isOwner();
    document.body.classList.toggle('sr-owner', owner);
    var sr = document.getElementById('tab-studyroom');
    if (sr) { if (owner) sr.removeAttribute('aria-hidden'); else sr.setAttribute('aria-hidden', 'true'); }
    if (!owner && view && !view.classList.contains('hidden') && typeof window.__srLeave === 'function') window.__srLeave();
  }

  var view = document.getElementById('study-room-view');
  var preview = null;

  function card(id, r) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'sr-card'; b.dataset.room = id;
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = '<span class="sr-thumb"><picture><source type="image/webp" srcset="' + r.webp + '"><img src="' + r.poster + '" alt="" loading="lazy" decoding="async" style="object-position:' + r.pos + '"></picture></span>' +
      '<span class="sr-check" aria-hidden="true">✓</span><span class="sr-badge sr-selbadge" hidden>Selected</span>' +
      '<span class="sr-meta"><span class="sr-name"></span><span class="sr-blurb"></span></span>';
    b.querySelector('.sr-name').textContent = r.name;
    b.querySelector('.sr-blurb').textContent = r.blurb;
    b.onclick = function () { selectRoom(id); };
    return b;
  }
  function soonCard(s) {
    var d = document.createElement('div');
    d.className = 'sr-card soon'; d.setAttribute('aria-disabled', 'true');
    d.innerHTML = '<span class="sr-thumb ' + s.art + '">' + (s.art === 'sr-art-penthouse' ? '<span class="sr-stars"></span>' : '') + '</span>' +
      '<span class="sr-badge">Coming soon</span><span class="sr-meta"><span class="sr-name"></span><span class="sr-blurb"></span></span>';
    d.querySelector('.sr-name').textContent = s.name;
    d.querySelector('.sr-blurb').textContent = s.blurb;
    return d;
  }
  function build() {
    if (!view || view.dataset.built) return;
    view.dataset.built = '1';
    view.innerHTML = '<div class="sr-head"><h2>My Study Room</h2><p>Pick your room, then settle in and study.</p></div>' +
      '<div class="sr-sec">Your rooms</div><div class="sr-grid" id="sr-live"></div>' +
      '<p class="sr-now" id="sr-now"></p>' +
      '<div class="sr-actions">' +
      '<button type="button" class="btn-primary" id="sr-quiz">📝 Quiz in this room</button>' +
      '<a class="btn-secondary" id="sr-library" href="./upload.html#decks">📚 Study My Library</a>' +
      '<button type="button" class="btn-secondary" id="sr-preview-btn">🌙 Preview room</button>' +
      '</div>';
    var live = view.querySelector('#sr-live');
    Object.keys(ROOMS).forEach(function (id) { live.appendChild(card(id, ROOMS[id])); });
    view.querySelector('#sr-quiz').onclick = function () { turnZenOn(); if (typeof window.showQuizChooser === 'function') window.showQuizChooser(); };
    view.querySelector('#sr-preview-btn').onclick = function () { openPreview(currentRoom()); };
  }
  function paint() {
    if (!view || !view.dataset.built) return;
    var cur = currentRoom();
    view.querySelectorAll('.sr-card[data-room]').forEach(function (c) {
      var on = c.dataset.room === cur;
      c.classList.toggle('sel', on); c.setAttribute('aria-pressed', String(on));
      c.querySelector('.sr-selbadge').hidden = !on;
    });
    var now = view.querySelector('#sr-now');
    now.innerHTML = '';
    now.appendChild(document.createTextNode('Selected room: '));
    var b = document.createElement('b'); b.textContent = ROOMS[cur].name; now.appendChild(b);
    now.appendChild(document.createTextNode(zenOn() ? ' · Study Zen is on' : ' · "Quiz in this room" turns Study Zen on'));
  }

  function closePreview() {
    if (!preview) return;
    preview.classList.remove('open'); preview.setAttribute('aria-hidden', 'true');
  }
  function openPreview(id) {
    var r = ROOMS[id] || ROOMS.cabin;
    if (!preview) {
      preview = document.createElement('div'); preview.id = 'sr-preview'; preview.setAttribute('role', 'dialog'); preview.setAttribute('aria-modal', 'true');
      preview.innerHTML = '<img alt="" decoding="async"><div class="sr-pv-ov"></div>' +
        '<div class="sr-pv-top"><span class="sr-pv-title"></span><button type="button" class="sr-pv-close">Done</button></div>' +
        '<div class="sr-pv-bottom"><button type="button" class="btn-primary" id="sr-pv-quiz" style="background:var(--accent);color:#fff">📝 Quiz in this room</button></div>';
      document.body.appendChild(preview);
      preview.querySelector('.sr-pv-close').onclick = closePreview;
      preview.querySelector('#sr-pv-quiz').onclick = function () { closePreview(); turnZenOn(); if (typeof window.showQuizChooser === 'function') window.showQuizChooser(); };
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePreview(); });
    }
    var img = preview.querySelector('img');
    img.src = r.poster; img.style.objectPosition = r.pos;
    preview.querySelector('.sr-pv-title').textContent = r.name;
    preview.classList.add('open'); preview.setAttribute('aria-hidden', 'false');
    preview.querySelector('.sr-pv-close').focus({ preventScroll: true });
  }

  window.XRSStudyRoom = {
    isOwner: isOwner,
    syncNav: syncNav,
    render: function () { if (!isOwner()) return false; build(); paint(); return true; },
    closePreview: closePreview,
    currentRoom: currentRoom
  };
  if (window.XRS && XRS.on) XRS.on(function () { syncNav(); if (view && !view.classList.contains('hidden')) paint(); });
  syncNav();
})();
