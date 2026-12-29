/* Study Room bottom tab (owner-only preview).
   Owner account only (same public, non-secret OWNER_ID as auth.js / my-library.js): the bottom bar becomes
   X-Ray Projections · Study Room · Quiz · Flashcards · Upload (Progress moves to the Account menu's "See my progress",
   which already opens it). Everyone else keeps the original 5 tabs unchanged.
   Live Scenes (Winter Cabin, Castle, Penthouse View) read/write the same Study Zen settings study-zen.js uses
   (scene key + Background = Study Zen), then call XRSZen.refresh().
   Watch Room is a separate section below Live Scenes where the owner can save video links (per device in localStorage
   key "xrs-watch-room-links.v1") and watch embeddable videos on the 90s CRT TV without starting a quiz. */
(function () {
  var WATCH_LINKS_KEY = 'xrs-watch-room-links.v1';
  var MAX_WATCH_LINKS = 50;

  // ---- Watch Room URL parsing & validation (also exported for Node unit tests) ----
  function parseWatchUrl(raw) {
    var u = String(raw == null ? '' : raw).trim();
    if (!u) return { ok: false, error: 'Paste a video link first.' };
    if (/\s/.test(u)) return { ok: false, error: 'That does not look like a valid link.' };
    if (/^[a-z][a-z0-9+.-]*:/i.test(u)) {
      if (!/^https?:\/\//i.test(u)) return { ok: false, error: 'Only http:// and https:// links are supported.' };
    } else {
      u = 'https://' + u.replace(/^\/+/, '');
    }
    var a;
    try { a = new URL(u); } catch (e) { return { ok: false, error: 'That does not look like a valid link.' }; }
    if (a.protocol !== 'https:' && a.protocol !== 'http:') return { ok: false, error: 'Only http:// and https:// links are supported.' };
    var host = (a.hostname || '').toLowerCase();
    if (!host || host.indexOf('.') === -1 || host.startsWith('.') || host.endsWith('.')) {
      return { ok: false, error: 'Enter a full website address (for example, youtube.com/watch?v=...).' };
    }
    var h = host.replace(/^(www|m)\./, '');
    var p = a.pathname || '/';
    var idOk = /^[\w-]{11}$/;

    if (h === 'youtube.com' || h === 'youtube-nocookie.com' || h === 'youtu.be' || h === 'music.youtube.com') {
      var id = null;
      var list = a.searchParams.get('list');
      if (h === 'youtu.be') {
        id = (p.split('/')[1] || '').trim() || null;
      } else if (p === '/watch' || p === '/watch/') {
        id = a.searchParams.get('v');
      } else {
        var m = /^\/(shorts|embed|live|v)\/([\w-]+)/.exec(p);
        if (m) id = m[2];
        if (m && m[2] === 'videoseries') id = null;
      }
      if (id && !idOk.test(id)) id = null;
      if (list && !/^[\w-]+$/.test(list)) list = null;
      if (id || list) {
        var embedUrl = 'https://www.youtube-nocookie.com/embed/' + (id || 'videoseries') +
          '?playsinline=1&rel=0&modestbranding=1&autoplay=1' +
          (list ? '&list=' + encodeURIComponent(list) : '');
        return {
          ok: true,
          embeddable: true,
          kind: 'youtube',
          id: id,
          list: list,
          url: a.href,
          embedUrl: embedUrl,
          host: 'YouTube',
          defaultTitle: id ? 'YouTube video' : 'YouTube playlist'
        };
      }
      return {
        ok: true,
        embeddable: false,
        kind: 'external',
        url: a.href,
        embedUrl: null,
        host: h,
        defaultTitle: 'YouTube link'
      };
    }

    if (h === 'vimeo.com' || h === 'player.vimeo.com') {
      var vm = /\/(?:video\/)?(\d+)/.exec(p);
      if (vm) {
        var hash = a.searchParams.get('h') || ((p.split('/')[3] && /^[0-9a-f]+$/i.test(p.split('/')[3])) ? p.split('/')[3] : '');
        return {
          ok: true,
          embeddable: true,
          kind: 'vimeo',
          id: vm[1],
          url: a.href,
          embedUrl: 'https://player.vimeo.com/video/' + vm[1] + '?playsinline=1&autoplay=1&title=0&byline=0' + (hash ? '&h=' + encodeURIComponent(hash) : ''),
          host: 'Vimeo',
          defaultTitle: 'Vimeo video'
        };
      }
    }

    if (/\.(mp4|webm|mov|m4v|ogv|ogg)$/i.test(p)) {
      var fname = '';
      try { fname = decodeURIComponent(p.split('/').pop() || ''); } catch (e2) { fname = p.split('/').pop() || ''; }
      return {
        ok: true,
        embeddable: true,
        kind: 'file',
        url: a.href,
        embedUrl: a.href,
        host: h,
        defaultTitle: fname || 'Video'
      };
    }

    return {
      ok: true,
      embeddable: false,
      kind: 'external',
      url: a.href,
      embedUrl: null,
      host: h,
      defaultTitle: h
    };
  }

  function normalizeWatchLinks(rawList) {
    if (!Array.isArray(rawList)) return [];
    var out = [];
    for (var i = 0; i < rawList.length && out.length < MAX_WATCH_LINKS; i++) {
      var item = rawList[i];
      if (!item || typeof item !== 'object' || !item.url) continue;
      var parsed = parseWatchUrl(item.url);
      if (!parsed.ok) continue;
      var title = String(item.title == null ? '' : item.title).trim();
      out.push({
        id: String(item.id || ('wl-' + i + '-' + (item.addedAt || 0))),
        title: title,
        url: parsed.url,
        addedAt: Number(item.addedAt) || 0
      });
    }
    return out;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { parseWatchUrl: parseWatchUrl, normalizeWatchLinks: normalizeWatchLinks, WATCH_LINKS_KEY: WATCH_LINKS_KEY };
  }
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  var OWNER_ID = 'd08e9b9c-3e14-45f5-8ad0-44df864ff0ee';
  var ZEN_SCENE = 'xrs-cozy-live-scene', ZEN_BG = 'xrs-cozy-live-bg', ZEN_BG_UID = 'xrs-cozy-live-bg-uid', ZEN_BG_DIRTY = 'xrs-cozy-live-bg-dirty';
  var ROOMS = {
    cabin: { name: 'Winter Cabin', blurb: 'Snowy cabin at night, crackling fire', poster: './assets/bg-cabin-live-moon2-poster.jpg?v=20261204p', webp: './assets/bg-cabin-live-moon2-poster.webp?v=20261204p', video: './assets/bg-cabin-live-moon2.mp4', pos: '4% 50%' },
    rainy: { name: 'Castle', blurb: 'Castle window over the valley', poster: './assets/bg-zen-window-norain-poster.jpg?v=20261204p', webp: './assets/bg-zen-window-norain-poster.webp?v=20261204p', video: './assets/bg-zen-window-norain.mp4', pos: '50% 38%' },
    penthouse: { name: 'Penthouse View', blurb: 'City skyline lounge, sunset or night', poster: './assets/bg-penthouse-night-poster.jpg?v=20261223a', webp: './assets/bg-penthouse-night-poster.webp?v=20261223a', video: './assets/bg-penthouse-night.mp4', pos: '50% 50%' }
  };
  var WATCH_SCENE = {
    name: '90s CRT TV Room',
    blurb: 'Retro bedroom with a working CRT TV',
    poster: './assets/bg-retro-room-poster.jpg?v=20261224b',
    webp: './assets/bg-retro-room-poster.webp?v=20261224b',
    video: './assets/bg-retro-room.mp4?v=20261224b',
    pos: '50% 50%'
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
    put(ZEN_SCENE, currentRoom());
    put(ZEN_BG, 'cozy'); put(ZEN_BG_UID, XRS.user.id); put(ZEN_BG_DIRTY, '1');
    refreshZen();
  }

  function loadWatchLinks() {
    try {
      var parsed = JSON.parse(get(WATCH_LINKS_KEY) || '[]');
      return normalizeWatchLinks(parsed);
    } catch (e) { return []; }
  }
  function saveWatchLinks(list) {
    put(WATCH_LINKS_KEY, JSON.stringify(normalizeWatchLinks(list)));
  }

  var css = document.createElement('style');
  css.id = 'study-room-css';
  css.textContent = [
    '#tab-studyroom{display:none}',
    'body.sr-owner #tab-studyroom{display:flex}',
    'body.sr-owner #tab-progress{display:none}',
    '#tab-studyroom .bt-label{white-space:nowrap}',
    '#study-room-view{padding-bottom:1.25rem}',
    '.sr-head h2{margin:0.2rem 0 0.2rem;font-size:1.35rem}',
    '.sr-head p{margin:0 0 0.9rem;color:var(--muted);font-size:0.9rem}',
    '.sr-sec{font-size:0.78rem;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:var(--muted);margin:1.1rem 0 0.5rem}',
    '#sr-live-heading{font-weight:700;color:var(--text)}',
    '#sr-watch-heading{font-size:1rem;font-weight:700;color:var(--text)}',
    '.sr-sec-sub{margin:-0.2rem 0 0.7rem;color:var(--muted);font-size:0.84rem;line-height:1.35}',
    '.sr-grid{display:grid;grid-template-columns:1fr 1fr;gap:0.7rem}',
    '.sr-card{position:relative;display:flex;flex-direction:column;width:100%;padding:0;border-radius:14px;overflow:hidden;border:2px solid var(--border);background:var(--card);color:var(--text);font:inherit;text-align:center;cursor:pointer;-webkit-tap-highlight-color:transparent}',
    '.sr-card.sel{border-color:var(--accent);box-shadow:0 0 0 2px rgba(29,155,240,0.35)}',
    '.sr-card:focus-visible{outline:2px solid var(--accent);outline-offset:2px}',
    '.sr-thumb{display:block;position:relative;width:100%;aspect-ratio:3/4;background:#0b0d10;overflow:hidden}',
    '.sr-thumb img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}',
    '.sr-thumb::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,transparent 55%,rgba(6,8,12,0.55))}',
    '.sr-meta{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0.6rem 0.6rem 0.7rem;flex:1}',
    '.sr-name{display:block;font-weight:700;font-size:0.95rem;text-align:center}',
    '.sr-blurb{display:block;color:var(--muted);font-size:0.76rem;line-height:1.3;margin-top:0.15rem;text-align:center}',
    '.sr-badge{position:absolute;top:8px;left:8px;z-index:2;font-size:0.68rem;font-weight:700;padding:3px 8px;border-radius:999px;background:rgba(29,155,240,0.92);color:#fff}',
    '.sr-check{position:absolute;top:8px;right:8px;z-index:2;width:24px;height:24px;border-radius:50%;background:var(--accent);color:#fff;display:none;align-items:center;justify-content:center;font-size:0.85rem;font-weight:700}',
    '.sr-card.sel .sr-check{display:flex}',
    '.sr-actions{display:flex;flex-direction:column;gap:0.55rem;margin-top:0.9rem}',
    '.sr-actions button,.sr-actions a{display:flex;align-items:center;justify-content:center;gap:0.45rem;min-height:48px;border-radius:12px;border:none;font:inherit;font-weight:700;font-size:0.95rem;cursor:pointer;text-decoration:none;padding:0.6rem 0.8rem}',
    '.sr-actions .btn-primary{background:var(--accent);color:#fff}',
    '.sr-actions .btn-secondary{background:#38444d;color:#fff}',
    '.sr-now{margin:0.85rem 0 0;color:var(--muted);font-size:0.82rem;text-align:center}',
    '.sr-now b{color:var(--text)}',

    /* ---- Watch Room section ---- */
    '.sr-divider{border:0;border-top:1px solid var(--border);margin:1.35rem 0 0.25rem}',
    '.sr-wr-scene-row{display:grid;grid-template-columns:1fr 1fr;gap:0.7rem;margin-bottom:0.85rem}',
    '.sr-card.sr-wr-soon{cursor:default;border-style:dashed;opacity:0.82}',
    '.sr-wr-soon .sr-thumb{background:linear-gradient(160deg,#1a2333 0%,#121824 55%,#0c1018 100%);display:flex;align-items:center;justify-content:center}',
    '.sr-wr-soon-icon{font-size:2.1rem;opacity:0.75;position:relative;z-index:1}',
    '.sr-wr-soon .sr-badge{background:rgba(56,68,77,0.92);color:#e7e9ea;left:auto;right:8px}',
    '.sr-wr-box{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:0.8rem}',
    '.sr-wr-form{display:flex;flex-direction:column;gap:0.5rem}',
    '.sr-wr-form input{width:100%;box-sizing:border-box;min-height:42px;padding:0.5rem 0.7rem;border-radius:10px;border:1px solid var(--border);background:var(--bg,#0f1419);color:var(--text);font:inherit;font-size:0.9rem}',
    '.sr-wr-form input:focus{outline:2px solid var(--accent);outline-offset:1px}',
    '.sr-wr-add{min-height:44px;border-radius:10px;border:none;background:var(--accent);color:#fff;font:inherit;font-weight:700;font-size:0.92rem;cursor:pointer;padding:0.5rem 0.9rem}',
    '.sr-wr-msg{margin:0.45rem 0 0;font-size:0.82rem;line-height:1.35;color:#ffd166}',
    '.sr-wr-msg.err{color:#ff7b7b}',
    '.sr-wr-list{display:flex;flex-direction:column;gap:0.5rem;margin-top:0.8rem}',
    '.sr-wr-empty{margin:0.2rem 0 0;font-size:0.82rem;color:var(--muted);text-align:center;padding:0.45rem 0.25rem}',
    '.sr-wr-item{display:flex;align-items:center;gap:0.5rem;padding:0.55rem 0.65rem;border-radius:11px;border:1px solid var(--border);background:rgba(255,255,255,0.03)}',
    '.sr-wr-info{flex:1;min-width:0}',
    '.sr-wr-title{display:block;font-weight:700;font-size:0.88rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.sr-wr-sub{display:block;font-size:0.74rem;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:0.08rem}',
    '.sr-wr-play{min-height:36px;padding:0 0.7rem;border-radius:9px;border:none;background:var(--accent);color:#fff;font:inherit;font-weight:700;font-size:0.8rem;cursor:pointer;white-space:nowrap;flex-shrink:0}',
    '.sr-wr-play.ext{background:#38444d}',
    '.sr-wr-del{min-width:34px;min-height:36px;padding:0 0.45rem;border-radius:9px;border:1px solid var(--border);background:transparent;color:var(--muted);font:inherit;font-weight:700;font-size:0.82rem;cursor:pointer;flex-shrink:0}',
    '.sr-wr-del:hover,.sr-wr-del:focus-visible{color:#ff7b7b;border-color:#ff7b7b}',

    /* ---- Room Preview overlay (live scenes) ---- */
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

    /* ---- Watch Room 90s CRT TV overlay ---- */
    '#sr-watch-tv{position:fixed;inset:0;z-index:85;background:#0b0d10;display:none;overflow:hidden}',
    '#sr-watch-tv.open{display:block}',
    '#sr-watch-tv .sr-wt-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 50%;pointer-events:none}',
    '#sr-watch-tv .sr-wt-stage{position:absolute;left:0;top:0;width:720px;height:1280px;pointer-events:none;z-index:1}',
    '#sr-watch-tv .sr-wt-screen{position:absolute;left:30.2778%;top:32.3438%;width:27.7778%;height:11.875%;border-radius:8% / 10%;overflow:hidden;background:#0a0c0f;pointer-events:auto;box-shadow:0 0 18px rgba(140,190,255,.34),0 0 40px rgba(110,160,255,.16);transition:left .25s ease,top .25s ease,width .25s ease,height .25s ease,border-radius .25s ease}',
    '#sr-watch-tv.zoomed .sr-wt-screen{position:fixed;left:var(--wt-zl,12px);top:var(--wt-zt,120px);width:var(--wt-zw,360px);height:var(--wt-zh,270px);border-radius:14px;z-index:4;box-shadow:0 12px 44px rgba(0,0,0,.78),0 0 26px rgba(140,190,255,.28)}',
    '#sr-watch-tv .sr-wt-zoombg{position:fixed;inset:0;z-index:3;background:rgba(5,7,11,.76);display:none}',
    '#sr-watch-tv.zoomed .sr-wt-zoombg{display:block}',
    '#sr-watch-tv .sr-wt-media{position:absolute;inset:0;background:#000}',
    '#sr-watch-tv .sr-wt-media iframe,#sr-watch-tv .sr-wt-media video{position:absolute;inset:0;width:100%;height:100%;border:0;display:block;background:#000;object-fit:contain}',
    '#sr-watch-tv .sr-wt-empty{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:6px;color:#cfe3ff;font:600 10px/1.3 -apple-system,system-ui,sans-serif;background:radial-gradient(ellipse at 50% 50%,#14203a,#070a12)}',
    '#sr-watch-tv .sr-wt-glass{position:absolute;inset:0;pointer-events:none;z-index:2;border-radius:inherit;background:repeating-linear-gradient(180deg,rgba(0,0,0,.18) 0px,rgba(0,0,0,.18) 1px,rgba(0,0,0,0) 1px,rgba(0,0,0,0) 3px),radial-gradient(ellipse at 50% 50%,rgba(0,0,0,0) 58%,rgba(0,0,0,.4) 100%),linear-gradient(125deg,rgba(255,255,255,.12) 0%,rgba(255,255,255,.04) 22%,rgba(255,255,255,0) 40%);box-shadow:inset 0 0 10px rgba(0,0,0,.72)}',
    '#sr-watch-tv.zoomed .sr-wt-glass{display:none}',
    '#sr-watch-tv .sr-wt-top{position:absolute;z-index:5;top:calc(env(safe-area-inset-top) + 12px);left:14px;right:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;pointer-events:none}',
    '#sr-watch-tv .sr-wt-top>*{pointer-events:auto}',
    '#sr-watch-tv .sr-wt-title{color:#fff;font-weight:700;font-size:0.95rem;text-shadow:0 1px 4px rgba(0,0,0,.85);background:rgba(15,20,25,.6);padding:6px 12px;border-radius:999px;max-width:68%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#sr-watch-tv .sr-wt-close{min-height:40px;padding:0 16px;border-radius:999px;border:1px solid rgba(255,255,255,.35);background:rgba(15,20,25,.78);color:#fff;font:inherit;font-weight:700;cursor:pointer}',
    '#sr-watch-tv .sr-wt-bottom{position:absolute;z-index:5;left:14px;right:14px;bottom:calc(env(safe-area-inset-bottom) + 16px);display:flex;flex-wrap:wrap;justify-content:center;gap:0.5rem}',
    '#sr-watch-tv .sr-wt-btn{min-height:42px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.28);background:rgba(15,20,25,.8);color:#fff;font:inherit;font-weight:700;font-size:0.86rem;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;gap:0.35rem}',
    '#sr-watch-tv .sr-wt-btn.primary{background:var(--accent);border-color:transparent}',
    '@media (prefers-reduced-motion: reduce){#sr-preview video,#sr-watch-tv video.sr-wt-bg{display:none}}'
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
  var watchOverlay = null;
  var watchCurrentItem = null;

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

  function showWatchMsg(text, isErr) {
    if (!view) return;
    var el = view.querySelector('#sr-wr-msg');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'sr-wr-msg' + (isErr ? ' err' : '');
    el.hidden = !text;
  }

  function playWatchItem(item) {
    var parsed = parseWatchUrl(item.url);
    if (!parsed.ok) {
      showWatchMsg(parsed.error, true);
      return;
    }
    if (!parsed.embeddable) {
      try { window.open(parsed.url, '_blank', 'noopener,noreferrer'); } catch (e) {}
      showWatchMsg('This link cannot play inside the CRT TV — opened in a new tab.', false);
      return;
    }
    showWatchMsg('', false);
    openWatchTv(item, parsed);
  }

  function paintWatchLinks() {
    if (!view || !view.dataset.built) return;
    var listEl = view.querySelector('#sr-wr-list');
    if (!listEl) return;
    var links = loadWatchLinks();
    listEl.innerHTML = '';
    if (!links.length) {
      var empty = document.createElement('p');
      empty.className = 'sr-wr-empty';
      empty.textContent = 'No saved links yet. Add a YouTube study video above to watch it on the CRT TV.';
      listEl.appendChild(empty);
      return;
    }
    links.forEach(function (item) {
      var parsed = parseWatchUrl(item.url);
      var row = document.createElement('div');
      row.className = 'sr-wr-item';
      row.dataset.watchId = item.id;

      var info = document.createElement('div');
      info.className = 'sr-wr-info';
      var t = document.createElement('span');
      t.className = 'sr-wr-title';
      t.textContent = item.title || (parsed.ok ? parsed.defaultTitle : item.url);
      var sub = document.createElement('span');
      sub.className = 'sr-wr-sub';
      sub.textContent = parsed.ok
        ? (parsed.embeddable ? (parsed.host + ' · plays on CRT TV') : (parsed.host + ' · opens in new tab'))
        : item.url;
      info.appendChild(t);
      info.appendChild(sub);

      var playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'sr-wr-play' + (parsed.ok && !parsed.embeddable ? ' ext' : '');
      playBtn.textContent = (parsed.ok && !parsed.embeddable) ? 'Open ↗' : '▶ Play';
      playBtn.onclick = function () { playWatchItem(item); };

      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'sr-wr-del';
      delBtn.textContent = '✕';
      delBtn.setAttribute('aria-label', 'Delete ' + t.textContent);
      delBtn.onclick = function () {
        var next = loadWatchLinks().filter(function (x) { return x.id !== item.id; });
        saveWatchLinks(next);
        paintWatchLinks();
      };

      row.appendChild(info);
      row.appendChild(playBtn);
      row.appendChild(delBtn);
      listEl.appendChild(row);
    });
  }

  function build() {
    if (!view || view.dataset.built) return;
    view.dataset.built = '1';
    view.innerHTML =
      '<div class="sr-head"><h2>My Study Room</h2><p>Pick your live scene for quizzes, or watch study videos in the Watch Room.</p></div>' +
      '<div class="sr-sec" id="sr-live-heading">Live Scenes</div>' +
      '<div class="sr-grid" id="sr-live"></div>' +
      '<p class="sr-now" id="sr-now"></p>' +
      '<div class="sr-actions">' +
      '<button type="button" class="btn-primary" id="sr-quiz">📝 Quiz on Projections</button>' +
      '<a class="btn-secondary" id="sr-library" href="./upload.html#decks">📚 Quiz on My Uploads</a>' +
      '<button type="button" class="btn-secondary" id="sr-preview-btn">🌙 Preview room</button>' +
      '</div>' +
      '<hr class="sr-divider">' +
      '<div class="sr-sec" id="sr-watch-heading">Watch Room</div>' +
      '<p class="sr-sec-sub">Save YouTube study videos or links and watch them on the 90s CRT TV.</p>' +
      '<div class="sr-wr-scene-row">' +
        '<button type="button" class="sr-card" id="sr-wr-crt-card">' +
          '<span class="sr-thumb"><picture><source type="image/webp" srcset="' + WATCH_SCENE.webp + '"><img src="' + WATCH_SCENE.poster + '" alt="" loading="lazy" decoding="async" style="object-position:' + WATCH_SCENE.pos + '"></picture></span>' +
          '<span class="sr-meta"><span class="sr-name"></span><span class="sr-blurb"></span></span>' +
        '</button>' +
        '<div class="sr-card sr-wr-soon" aria-disabled="true">' +
          '<span class="sr-thumb"><span class="sr-wr-soon-icon" aria-hidden="true">🎞️</span></span>' +
          '<span class="sr-badge">Coming later</span>' +
          '<span class="sr-meta"><span class="sr-name">Slides on the TV</span><span class="sr-blurb">Upload PowerPoint slides and view them on screen</span></span>' +
        '</div>' +
      '</div>' +
      '<div class="sr-wr-box">' +
        '<form class="sr-wr-form" id="sr-wr-form" novalidate>' +
          '<input type="text" id="sr-wr-title" maxlength="80" autocomplete="off" placeholder="Title (optional, e.g. Chest Positioning)" aria-label="Video title (optional)">' +
          '<input type="url" id="sr-wr-url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste a YouTube or video link" aria-label="Video URL">' +
          '<button type="submit" class="sr-wr-add" id="sr-wr-add-btn">+ Save link</button>' +
        '</form>' +
        '<p class="sr-wr-msg" id="sr-wr-msg" hidden></p>' +
        '<div class="sr-wr-list" id="sr-wr-list"></div>' +
      '</div>';

    var live = view.querySelector('#sr-live');
    Object.keys(ROOMS).forEach(function (id) { live.appendChild(card(id, ROOMS[id])); });
    view.querySelector('#sr-quiz').onclick = function () { turnZenOn(); if (typeof window.showQuizChooser === 'function') window.showQuizChooser(); };
    view.querySelector('#sr-preview-btn').onclick = function () { openPreview(currentRoom()); };

    var crtCard = view.querySelector('#sr-wr-crt-card');
    crtCard.querySelector('.sr-name').textContent = WATCH_SCENE.name;
    crtCard.querySelector('.sr-blurb').textContent = WATCH_SCENE.blurb;
    crtCard.onclick = function () {
      var links = loadWatchLinks();
      var firstEmbed = null;
      for (var i = 0; i < links.length; i++) {
        var p = parseWatchUrl(links[i].url);
        if (p.ok && p.embeddable) { firstEmbed = { item: links[i], parsed: p }; break; }
      }
      if (firstEmbed) openWatchTv(firstEmbed.item, firstEmbed.parsed);
      else openWatchTv(null, null);
    };

    var form = view.querySelector('#sr-wr-form');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var titleInp = view.querySelector('#sr-wr-title');
      var urlInp = view.querySelector('#sr-wr-url');
      var parsed = parseWatchUrl(urlInp.value);
      if (!parsed.ok) {
        showWatchMsg(parsed.error, true);
        urlInp.focus();
        return;
      }
      var links = loadWatchLinks();
      var title = String(titleInp.value || '').trim();
      var item = {
        id: 'wl-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
        title: title,
        url: parsed.url,
        addedAt: Date.now()
      };
      links.unshift(item);
      saveWatchLinks(links);
      titleInp.value = '';
      urlInp.value = '';
      if (!parsed.embeddable) {
        showWatchMsg('Saved! This site cannot embed inside the CRT TV, so tapping Open will launch it in a new tab.', false);
      } else {
        showWatchMsg('', false);
      }
      paintWatchLinks();
    });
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
    now.appendChild(document.createTextNode(zenOn() ? ' · Study Zen is on' : ' · "Quiz on Projections" turns Study Zen on'));
    paintWatchLinks();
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
        '<div class="sr-pv-bottom"><button type="button" class="btn-primary" id="sr-pv-quiz" style="background:var(--accent);color:#fff">📝 Quiz on Projections</button></div>';
      document.body.appendChild(preview);
      preview.querySelector('.sr-pv-close').onclick = closePreview;
      preview.querySelector('#sr-pv-quiz').onclick = function () { closePreview(); turnZenOn(); if (typeof window.showQuizChooser === 'function') window.showQuizChooser(); };
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closePreview(); closeWatchTv(); } });
    }
    var img = preview.querySelector('img');
    img.src = r.poster; img.style.objectPosition = r.pos;
    preview.querySelector('.sr-pv-title').textContent = r.name;
    preview.classList.add('open'); preview.setAttribute('aria-hidden', 'false');
    preview.querySelector('.sr-pv-close').focus({ preventScroll: true });
  }

  // ---- Watch Room 90s CRT TV overlay ----
  function layoutWatchTv() {
    if (!watchOverlay || !watchOverlay.classList.contains('open')) return;
    var stage = watchOverlay.querySelector('.sr-wt-stage');
    var W = window.innerWidth, H = window.innerHeight;
    var s = Math.max(W / 720, H / 1280);
    var ox = (720 * s - W) / 2;
    var oy = (1280 * s - H) / 2;
    stage.style.left = (-ox).toFixed(2) + 'px';
    stage.style.top = (-oy).toFixed(2) + 'px';
    stage.style.width = (720 * s).toFixed(2) + 'px';
    stage.style.height = (1280 * s).toFixed(2) + 'px';

    var zw = Math.min(W - 20, (H - 160) * 16 / 9, 960);
    var zh = Math.min(H - 160, zw * 9 / 16);
    var top = Math.max(66, (H - zh) / 2 - 6);
    watchOverlay.style.setProperty('--wt-zl', ((W - zw) / 2).toFixed(1) + 'px');
    watchOverlay.style.setProperty('--wt-zt', top.toFixed(1) + 'px');
    watchOverlay.style.setProperty('--wt-zw', zw.toFixed(1) + 'px');
    watchOverlay.style.setProperty('--wt-zh', zh.toFixed(1) + 'px');
  }

  function closeWatchTv() {
    if (!watchOverlay) return;
    var media = watchOverlay.querySelector('.sr-wt-media');
    if (media) {
      var f = media.querySelector('iframe');
      if (f) { try { f.src = 'about:blank'; } catch (e) {} }
      var v = media.querySelector('video');
      if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e2) {} }
      media.innerHTML = '';
    }
    var bgVid = watchOverlay.querySelector('video.sr-wt-bg');
    if (bgVid) { try { bgVid.pause(); } catch (e3) {} }
    watchOverlay.classList.remove('open', 'zoomed');
    watchOverlay.setAttribute('aria-hidden', 'true');
    watchCurrentItem = null;
  }

  function openWatchTv(item, parsed) {
    if (!watchOverlay) {
      watchOverlay = document.createElement('div');
      watchOverlay.id = 'sr-watch-tv';
      watchOverlay.setAttribute('role', 'dialog');
      watchOverlay.setAttribute('aria-modal', 'true');
      watchOverlay.setAttribute('aria-label', '90s CRT TV Room');
      watchOverlay.innerHTML =
        '<picture><source type="image/webp" srcset="' + WATCH_SCENE.webp + '"><img class="sr-wt-bg" src="' + WATCH_SCENE.poster + '" alt="" decoding="async"></picture>' +
        '<div class="sr-wt-zoombg"></div>' +
        '<div class="sr-wt-stage">' +
          '<div class="sr-wt-screen" id="sr-wt-screen">' +
            '<div class="sr-wt-media" id="sr-wt-media"></div>' +
            '<div class="sr-wt-glass" aria-hidden="true"></div>' +
          '</div>' +
        '</div>' +
        '<div class="sr-wt-top">' +
          '<span class="sr-wt-title" id="sr-wt-title"></span>' +
          '<button type="button" class="sr-wt-close" id="sr-wt-close">Done</button>' +
        '</div>' +
        '<div class="sr-wt-bottom">' +
          '<button type="button" class="sr-wt-btn primary" id="sr-wt-zoom">🔍 Zoom TV</button>' +
          '<a class="sr-wt-btn" id="sr-wt-ext" target="_blank" rel="noopener noreferrer" hidden>Open link ↗</a>' +
        '</div>';
      document.body.appendChild(watchOverlay);
      watchOverlay.querySelector('#sr-wt-close').onclick = closeWatchTv;
      watchOverlay.querySelector('.sr-wt-zoombg').onclick = function () {
        watchOverlay.classList.remove('zoomed');
        watchOverlay.querySelector('#sr-wt-zoom').textContent = '🔍 Zoom TV';
      };
      watchOverlay.querySelector('#sr-wt-zoom').onclick = function () {
        var z = watchOverlay.classList.toggle('zoomed');
        this.textContent = z ? '📺 Room view' : '🔍 Zoom TV';
        layoutWatchTv();
      };
      window.addEventListener('resize', layoutWatchTv);
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeWatchTv(); });
    }

    watchCurrentItem = item;
    var titleEl = watchOverlay.querySelector('#sr-wt-title');
    var mediaEl = watchOverlay.querySelector('#sr-wt-media');
    var extLink = watchOverlay.querySelector('#sr-wt-ext');
    var zoomBtn = watchOverlay.querySelector('#sr-wt-zoom');

    watchOverlay.classList.remove('zoomed');
    zoomBtn.textContent = '🔍 Zoom TV';
    mediaEl.innerHTML = '';

    if (item && parsed && parsed.ok && parsed.embeddable) {
      var label = item.title || parsed.defaultTitle || '90s CRT TV Room';
      titleEl.textContent = '📺 ' + label;
      extLink.href = parsed.url;
      extLink.hidden = false;
      if (parsed.kind === 'youtube' || parsed.kind === 'vimeo') {
        var iframe = document.createElement('iframe');
        iframe.src = parsed.embedUrl;
        iframe.title = label;
        iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
        iframe.setAttribute('allowfullscreen', '');
        iframe.setAttribute('playsinline', '');
        iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        mediaEl.appendChild(iframe);
      } else if (parsed.kind === 'file') {
        var vid = document.createElement('video');
        vid.src = parsed.embedUrl;
        vid.controls = true;
        vid.autoplay = true;
        vid.playsInline = true;
        vid.setAttribute('playsinline', '');
        vid.setAttribute('webkit-playsinline', '');
        mediaEl.appendChild(vid);
      }
    } else {
      titleEl.textContent = '📺 90s CRT TV Room';
      extLink.hidden = true;
      var empty = document.createElement('div');
      empty.className = 'sr-wt-empty';
      empty.textContent = 'Save a YouTube link in Watch Room to play it here.';
      mediaEl.appendChild(empty);
    }

    watchOverlay.classList.add('open');
    watchOverlay.setAttribute('aria-hidden', 'false');
    layoutWatchTv();
    watchOverlay.querySelector('#sr-wt-close').focus({ preventScroll: true });
  }

  window.XRSStudyRoom = {
    isOwner: isOwner,
    syncNav: syncNav,
    render: function () { if (!isOwner()) return false; build(); paint(); return true; },
    closePreview: closePreview,
    closeWatchTv: closeWatchTv,
    currentRoom: currentRoom,
    parseWatchUrl: parseWatchUrl,
    WATCH_LINKS_KEY: WATCH_LINKS_KEY
  };
  if (window.XRS && XRS.on) XRS.on(function () { syncNav(); if (view && !view.classList.contains('hidden')) paint(); });
  syncNav();
})();
