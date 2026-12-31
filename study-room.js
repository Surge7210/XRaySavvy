/* Study Room bottom tab (live for everyone; Watch Room & Penthouse View remain owner-only).
   Bottom bar for everyone: X-Ray Projections · Quiz · Study Room · Flashcards · Upload.
   Progress stays reachable via the Account menu ("See my progress") and #progress.
   - Signed-out visitors: can view Winter Cabin & Castle artwork; selecting or quizzing prompts a free account.
   - Registered students: Winter Cabin & Castle work fully; Penthouse View & Watch Room show "Coming later" text cards with no images.
   - Owner account (OWNER_ID): full access to Penthouse View, 90's TV Room, saved links (xrs-watch-room-links.v1), and CRT TV player. */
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
          '?controls=0&enablejsapi=1&playsinline=1&rel=0&iv_load_policy=3&disablekb=1&modestbranding=1&autoplay=1&cc_load_policy=0' +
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

  var OWNER_ID = 'd08e9b9c-3e14-45f5-8ad0-44df864ff0ee';
  var PUBLIC_ROOMS = ['cabin', 'rainy'];
  var OWNER_ROOMS = ['cabin', 'rainy', 'penthouse'];

  function getStudyRoomAccess(user) {
    var uid = user && user.id ? String(user.id) : '';
    var owner = uid === OWNER_ID;
    var signedIn = !!uid;
    return {
      signedIn: signedIn,
      isOwner: owner,
      allowedLiveRooms: owner ? OWNER_ROOMS.slice() : PUBLIC_ROOMS.slice(),
      canUseLiveRooms: signedIn,
      canUsePenthouse: owner,
      canUseWatchRoom: owner
    };
  }

  function resolveRoom(savedScene, isOwnerFlag) {
    var allowed = isOwnerFlag ? OWNER_ROOMS : PUBLIC_ROOMS;
    return allowed.indexOf(savedScene) !== -1 ? savedScene : 'cabin';
  }

  // ---- Watch Room landscape layout math (round 5). Pure, also exported for Node unit tests. ----
  // Portrait keeps the original cover math in layoutWatchTv untouched.
  // Landscape: 'fit' = whole 704x1280 room contained inside the safe-area box, centered;
  //            'cinema' = Zoom TV in landscape: pasted video letterboxed 16:9 over the full viewport.
  var WATCH_ROOM_NAT = { w: 704, h: 1280 };
  function isWatchLandscape(vw, vh) { return vw > vh; }
  function computeWatchLandscapeLayout(vw, vh, cinema, safe) {
    safe = safe || {};
    var sl = Math.max(0, +safe.left || 0), sr = Math.max(0, +safe.right || 0);
    var st = Math.max(0, +safe.top || 0), sb = Math.max(0, +safe.bottom || 0);
    var natW = WATCH_ROOM_NAT.w, natH = WATCH_ROOM_NAT.h;
    var boxW = Math.max(1, vw - sl - sr), boxH = Math.max(1, vh - st - sb);
    var sc = Math.min(boxW / natW, boxH / natH);
    var rw = natW * sc, rh = natH * sc;
    var room = { left: sl + (boxW - rw) / 2, top: st + (boxH - rh) / 2, width: rw, height: rh };
    var crt = { x1: 213 / 704, y1: 388 / 1280, x2: 479 / 704, y2: 590 / 1280 };
    var fitScreen = {
      left: room.left + rw * crt.x1,
      top: room.top + rh * crt.y1,
      width: rw * (crt.x2 - crt.x1),
      height: rh * (crt.y2 - crt.y1)
    };
    var screen = fitScreen;
    if (cinema) {
      var cw = Math.min(vw, vh * 16 / 9), ch = cw * 9 / 16;
      screen = { left: (vw - cw) / 2, top: (vh - ch) / 2, width: cw, height: ch };
    }
    return { mode: cinema ? 'cinema' : 'fit', room: room, screen: screen, fitScreen: fitScreen };
  }

  // ---- Watch Room round 6: blocked / unavailable video detection (pure, exported for Node unit tests). ----
  // YouTube IFrame postMessage onError codes: 2 bad id, 5 HTML5 error, 100 removed/private, 101 + 150 embedding disabled by the owner.
  function watchErrorReason(kind, code) {
    code = parseInt(code, 10);
    if (kind === 'youtube') {
      if (code === 101 || code === 150) return 'The uploader only allows it on YouTube';
      if (code === 100) return 'Video not found';
      return 'YouTube could not play this video here';
    }
    if (kind === 'vimeo') return 'The uploader does not allow it on other sites';
    return 'This video file could not be loaded';
  }
  function watchErrorLinkLabel(kind) {
    return kind === 'youtube' ? 'Open on YouTube \u2197' : kind === 'vimeo' ? 'Open on Vimeo \u2197' : 'Open link \u2197';
  }
  // Visible viewport box. On iPhone Safari the layout viewport (innerHeight) can be taller than what is actually
  // visible when the bottom toolbar is showing, and the visual viewport can be offset/zoomed. The overlay is pinned
  // to the visual viewport so the dock always sits above Safari's toolbar.
  // How much of the layout viewport is hidden by Safari's toolbars / visual-viewport offset.
  // The Watch Room backdrop stays on the full layout viewport; only the controls move by these insets.
  function computeWatchControlInsets(innerW, innerH, vv) {
    var top = 0, bottom = 0, left = 0, right = 0;
    if (vv && vv.width > 0 && vv.height > 0) {
      var scale = vv.scale > 0 ? vv.scale : 1;
      if (Math.abs(scale - 1) < 0.01) {
        top = Math.max(0, vv.offsetTop || 0);
        left = Math.max(0, vv.offsetLeft || 0);
        bottom = Math.max(0, innerH - (top + vv.height));
        right = Math.max(0, innerW - (left + vv.width));
        if (top > innerH) top = 0;
        if (left > innerW) left = 0;
      }
    }
    return { top: top, bottom: bottom, left: left, right: right };
  }
  function computeWatchViewportBox(innerW, innerH, vv) {
    // Backdrop box: always the full layout viewport (plus CSS bottom bleed). Kept for callers/tests.
    return { left: 0, top: 0, width: Math.max(1, innerW), height: Math.max(1, innerH) };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      isWatchLandscape: isWatchLandscape,
      computeWatchLandscapeLayout: computeWatchLandscapeLayout,
      watchErrorReason: watchErrorReason,
      watchErrorLinkLabel: watchErrorLinkLabel,
      computeWatchViewportBox: computeWatchViewportBox,
      computeWatchControlInsets: computeWatchControlInsets,
      parseWatchUrl: parseWatchUrl,
      normalizeWatchLinks: normalizeWatchLinks,
      WATCH_LINKS_KEY: WATCH_LINKS_KEY,
      OWNER_ID: OWNER_ID,
      getStudyRoomAccess: getStudyRoomAccess,
      resolveRoom: resolveRoom
    };
  }
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  var ZEN_SCENE = 'xrs-cozy-live-scene', ZEN_BG = 'xrs-cozy-live-bg', ZEN_BG_UID = 'xrs-cozy-live-bg-uid', ZEN_BG_DIRTY = 'xrs-cozy-live-bg-dirty';
  var ROOMS = {
    cabin: { name: 'Winter Cabin', blurb: 'Snowy cabin at night, crackling fire', poster: './assets/bg-cabin-live-moon2-poster.jpg?v=20261204p', webp: './assets/bg-cabin-live-moon2-poster.webp?v=20261204p', video: './assets/bg-cabin-live-moon2.mp4', pos: '4% 50%' },
    rainy: { name: 'Castle', blurb: 'Castle window over the valley', poster: './assets/bg-zen-window-norain-poster.jpg?v=20261204p', webp: './assets/bg-zen-window-norain-poster.webp?v=20261204p', video: './assets/bg-zen-window-norain.mp4', pos: '50% 38%' },
    penthouse: { name: 'Penthouse View', blurb: 'City skyline lounge, sunset or night', poster: './assets/bg-penthouse-night-poster.jpg?v=20261223a', webp: './assets/bg-penthouse-night-poster.webp?v=20261223a', video: './assets/bg-penthouse-night.mp4', pos: '50% 50%' }
  };
  var WATCH_SCENE = {
    name: '90\'s TV Room',
    blurb: 'Retro bedroom with a working CRT TV',
    // Rainy stacked 90s bedroom loop (build 20261230). The old loop assets/bg-retro-room.mp4 is kept in the repo but not used.
    poster: './assets/bg-retro-tv-room-rain-poster.jpg?v=20261230a',
    webp: './assets/bg-retro-tv-room-rain-poster.webp?v=20261230a',
    video: './assets/bg-retro-tv-room-rain.mp4?v=20261230a',
    pos: '50% 50%'
  };

  function access() { return getStudyRoomAccess(window.XRS && XRS.user); }
  function isOwner() { return access().isOwner; }
  function isSignedIn() { return access().signedIn; }
  function viewMode() { var a = access(); return a.isOwner ? 'owner' : a.signedIn ? 'student' : 'out'; }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function currentRoom() { return resolveRoom(get(ZEN_SCENE), isOwner()); }
  function zenOn() { return get(ZEN_BG) === 'cozy' && window.XRS && XRS.user && get(ZEN_BG_UID) === XRS.user.id; }
  function refreshZen() { try { if (window.XRSZen && XRSZen.refresh) XRSZen.refresh(); } catch (e) {} }
  function openSignup() { if (window.XRS && XRS.openAuth) XRS.openAuth('signup'); }
  function openLogin() { if (window.XRS && XRS.openAuth) XRS.openAuth('login'); }

  function selectRoom(id) {
    if (!isSignedIn()) { openSignup(); return; }
    var a = access();
    if (a.allowedLiveRooms.indexOf(id) === -1) return;
    put(ZEN_SCENE, id); refreshZen(); paint();
  }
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
    '#tab-progress{display:none}',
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

    /* ---- Watch Room section & Coming-later text cards ---- */
    '.sr-divider{border:0;border-top:1px solid var(--border);margin:1.35rem 0 0.25rem}',
    '.sr-wr-scene-row{display:grid;grid-template-columns:1fr 1fr;gap:0.7rem;margin-bottom:0.85rem}',
    '.sr-card.sr-wr-soon{cursor:default;border-style:dashed;opacity:0.82}',
    '.sr-wr-soon .sr-thumb{background:linear-gradient(160deg,#1a2333 0%,#121824 55%,#0c1018 100%);display:flex;align-items:center;justify-content:center}',
    '.sr-wr-soon-icon{font-size:2.1rem;opacity:0.75;position:relative;z-index:1}',
    '.sr-wr-soon .sr-badge{background:rgba(56,68,77,0.92);color:#e7e9ea;left:auto;right:8px}',
    '.sr-wr-box{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:0.8rem}',
    '.sr-wr-form{display:flex;flex-direction:column;gap:0.5rem}',
    '.sr-wr-form input{width:100%;min-height:42px;padding:0.5rem 0.7rem;border-radius:10px;border:1px solid var(--border);background:#0f1419;color:var(--text);font:inherit;font-size:0.9rem;box-sizing:border-box}',
    '.sr-wr-form input:focus{outline:2px solid var(--accent);outline-offset:1px;border-color:var(--accent)}',
    '.sr-wr-add{min-height:44px;border-radius:10px;border:none;background:var(--accent);color:#fff;font:inherit;font-weight:700;font-size:0.9rem;cursor:pointer;padding:0.55rem 0.9rem}',
    '.sr-wr-msg{margin:0.55rem 0 0;font-size:0.82rem;line-height:1.35;color:var(--muted)}',
    '.sr-wr-msg.err{color:#ff7b7b}',
    '.sr-wr-list{display:flex;flex-direction:column;gap:0.5rem;margin-top:0.75rem}',
    '.sr-wr-empty{margin:0.15rem 0 0;color:var(--muted);font-size:0.82rem;text-align:center;padding:0.5rem 0.25rem}',
    '.sr-wr-item{display:flex;align-items:center;gap:0.45rem;background:rgba(15,20,25,0.65);border:1px solid var(--border);border-radius:11px;padding:0.55rem 0.6rem}',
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
    '#sr-preview .sr-pv-bottom{position:absolute;left:16px;right:16px;bottom:calc(env(safe-area-inset-bottom) + 20px);display:flex;justify-content:center}',
    '#sr-preview .sr-pv-bottom button{min-height:46px;padding:0 22px;border-radius:12px;border:none;font:inherit;font-weight:700;cursor:pointer}',

    /* ---- Watch Room CRT TV Player overlay (owner-only, no quiz) ---- */
    '#sr-watch-tv{position:fixed;inset:0;z-index:85;background:#0b0d10;display:none;overflow:hidden}',
    '#sr-watch-tv.open{display:block}',
    '#sr-watch-tv img.sr-wt-bg,#sr-watch-tv video.sr-wt-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 50%;transition:transform .38s cubic-bezier(.22,1,.36,1)}',
    '#sr-watch-tv video.sr-wt-bg{opacity:0}',
    '#sr-watch-tv video.sr-wt-bg.on{opacity:1}',
    '#sr-watch-tv .sr-wt-stage{position:absolute;inset:0;transition:transform .38s cubic-bezier(.22,1,.36,1)}',
    '#sr-watch-tv .sr-wt-screen{position:absolute;overflow:hidden;border-radius:8% / 10%;background:#000;box-shadow:inset 0 0 18px rgba(0,0,0,.7),0 0 24px rgba(0,0,0,.55);container-type:size;-webkit-transform:translateZ(0);transform:translateZ(0);-webkit-clip-path:inset(0 round 8% / 10%);clip-path:inset(0 round 8% / 10%)}',
    '#sr-watch-tv .sr-wt-media{position:absolute;inset:0}',
    '#sr-watch-tv .sr-wt-media iframe,#sr-watch-tv .sr-wt-media video{position:absolute;inset:0;width:100%;height:100%;border:0;background:#000;object-fit:contain}',
    '#sr-watch-tv .sr-wt-media video{object-fit:cover;object-position:50% 50%}',
    '#sr-watch-tv .sr-wt-media iframe{inset:auto;top:0;bottom:auto;left:50%;width:auto;height:100%;aspect-ratio:16 / 9;min-width:100%;transform:translateX(-50%)}',
    '#sr-watch-tv .sr-wt-empty{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:12px;color:#d6dde4;font-size:0.78rem;line-height:1.35;background:radial-gradient(ellipse at 50% 45%,#1a2230,#090d14 78%)}',
    '#sr-watch-tv .sr-wt-glass{position:absolute;inset:0;pointer-events:none;background:linear-gradient(135deg,rgba(255,255,255,.11) 0%,transparent 32%,transparent 78%,rgba(0,0,0,.35) 100%)}',
    '#sr-watch-tv .sr-wt-top{position:absolute;z-index:5;top:calc(env(safe-area-inset-top) + 12px);left:14px;right:14px;display:flex;justify-content:space-between;align-items:center;gap:10px}',
    '#sr-watch-tv .sr-wt-title{color:#fff;font-weight:700;font-size:0.95rem;text-shadow:0 1px 4px rgba(0,0,0,.85);background:rgba(15,20,25,.6);padding:6px 12px;border-radius:999px;max-width:68%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#sr-watch-tv .sr-wt-close{min-height:40px;padding:0 16px;border-radius:999px;border:1px solid rgba(255,255,255,.35);background:rgba(15,20,25,.78);color:#fff;font:inherit;font-weight:700;cursor:pointer}',
    '#sr-watch-tv .sr-wt-dock{position:absolute;z-index:6;left:8px;right:8px;bottom:calc(env(safe-area-inset-bottom) + 14px);display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none}',
    '#sr-watch-tv .sr-wt-dock>*{pointer-events:auto}',
    '#sr-watch-tv .sr-wt-bottom{position:static;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:0.4rem 0.38rem;max-width:100%}',
    '#sr-watch-tv .sr-wt-btn{min-height:42px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,.28);background:rgba(15,20,25,.8);color:#fff;font:inherit;font-weight:700;font-size:0.86rem;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;gap:0.35rem;white-space:nowrap;flex:0 0 auto}',
    '#sr-watch-tv #sr-wt-amb[aria-pressed="true"]{background:rgba(29,155,240,.9);border-color:rgba(255,255,255,.6);box-shadow:0 0 0 2px rgba(29,155,240,.35),0 0 16px rgba(29,155,240,.55)}',
    '#sr-watch-tv #sr-wt-sound[aria-expanded="true"]{background:rgba(255,255,255,.22);border-color:rgba(255,255,255,.6)}',
    '@media (max-width:374px){#sr-watch-tv .sr-wt-bottom{gap:0.35rem 0.3rem}#sr-watch-tv .sr-wt-btn{padding:0 9px;font-size:0.8rem}}',
    '#sr-watch-tv .sr-wt-shield{position:absolute;inset:0;z-index:3;border:0;padding:0;margin:0;background:transparent;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}',
    '#sr-watch-tv .sr-wt-shield:focus-visible{outline:2px solid rgba(255,255,255,.8);outline-offset:-3px}',
    '#sr-watch-tv .sr-wt-sound{width:min(330px,100%);box-sizing:border-box;padding:10px 12px 11px;border-radius:16px;border:1px solid rgba(255,255,255,.2);background:rgba(12,16,22,.78);-webkit-backdrop-filter:blur(16px) saturate(1.3);backdrop-filter:blur(16px) saturate(1.3);box-shadow:0 8px 28px rgba(0,0,0,.45);color:#fff;display:flex;flex-direction:column;gap:8px}',
    '#sr-watch-tv .sr-wt-sound[hidden]{display:none}',
    '#sr-watch-tv .sr-wt-snd-row{display:grid;grid-template-columns:36px 1fr auto;grid-template-rows:auto auto;align-items:center;column-gap:8px;row-gap:0}',
    '#sr-watch-tv .sr-wt-snd-mute{grid-row:1 / span 2;width:36px;height:36px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;font-size:1.05rem;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0}',
    '#sr-watch-tv .sr-wt-snd-label{font-size:0.8rem;font-weight:700;white-space:nowrap}',
    '#sr-watch-tv .sr-wt-snd-pct{font-size:0.78rem;font-weight:700;min-width:38px;text-align:right;font-variant-numeric:tabular-nums;color:#d6dde4}',
    '#sr-watch-tv .sr-wt-snd-row input[type=range]{grid-column:2 / span 2;width:100%;height:30px;margin:0;accent-color:#1d9bf0;cursor:pointer;touch-action:pan-y}',
    '#sr-watch-tv .sr-wt-snd-note{margin:0;font-size:0.68rem;line-height:1.3;color:#aab4be;text-align:center}',
    '#sr-watch-tv .sr-wt-btn.primary{background:var(--accent);border-color:transparent}',
    /* ---- Watch Room round 4: scrub bar, CC, Hide all tabs / Show tabs ---- */
    '#sr-watch-tv .sr-wt-scrub{width:min(440px,100%);box-sizing:border-box;display:flex;align-items:center;gap:10px;padding:2px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:rgba(12,16,22,.78);-webkit-backdrop-filter:blur(16px) saturate(1.3);backdrop-filter:blur(16px) saturate(1.3);box-shadow:0 6px 20px rgba(0,0,0,.4);color:#fff}',
    '#sr-watch-tv .sr-wt-scrub[hidden]{display:none}',
    '#sr-watch-tv .sr-wt-time{font-size:0.76rem;font-weight:700;font-variant-numeric:tabular-nums;min-width:34px;text-align:center;color:#e7e9ea;white-space:nowrap}',
    '#sr-watch-tv .sr-wt-time.dur{color:#c3ccd5}',
    '#sr-watch-tv .sr-wt-scrub input[type=range]{-webkit-appearance:none;appearance:none;flex:1 1 auto;min-width:0;height:34px;margin:0;background:transparent;cursor:pointer;touch-action:none}',
    '#sr-watch-tv .sr-wt-scrub input[type=range]::-webkit-slider-runnable-track{height:5px;border-radius:999px;background:linear-gradient(to right,#1d9bf0 0%,#1d9bf0 var(--sr-wt-p,0%),rgba(255,255,255,.28) var(--sr-wt-p,0%),rgba(255,255,255,.28) 100%)}',
    '#sr-watch-tv .sr-wt-scrub input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:18px;height:18px;margin-top:-6.5px;border-radius:50%;background:#fff;border:0;box-shadow:0 1px 4px rgba(0,0,0,.55)}',
    '#sr-watch-tv .sr-wt-scrub input[type=range]:disabled{opacity:.55}',
    '#sr-watch-tv .sr-wt-scrub input[type=range]:focus-visible{outline:2px solid #1d9bf0;outline-offset:2px;border-radius:999px}',
    '#sr-watch-tv .sr-wt-break{flex-basis:100%;width:0;height:0}',
    '#sr-watch-tv #sr-wt-cc[aria-pressed="true"]{background:rgba(29,155,240,.9);border-color:rgba(255,255,255,.6);box-shadow:0 0 0 2px rgba(29,155,240,.35),0 0 16px rgba(29,155,240,.55)}',
    '#sr-watch-tv #sr-wt-cc[hidden]{display:none}',
    '#sr-watch-tv #sr-wt-hide svg,#sr-watch-tv #sr-wt-show svg{display:block;flex:0 0 auto}',
    '#sr-watch-tv #sr-wt-show{position:absolute;z-index:7;right:max(10px, env(safe-area-inset-right));bottom:calc(12px + env(safe-area-inset-bottom));display:inline-flex;align-items:center;gap:0.4rem;min-height:44px;padding:0 0.75rem 0 0.6rem;border-radius:999px;border:1px solid rgba(230,236,245,.35);background:rgba(10,14,22,.72);color:#e7e9ea;font:inherit;font-size:0.8rem;font-weight:700;white-space:nowrap;cursor:pointer;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);box-shadow:0 6px 18px rgba(0,0,0,.32);-webkit-tap-highlight-color:transparent;touch-action:manipulation;opacity:.82}',
    '#sr-watch-tv #sr-wt-show[hidden]{display:none}',
    '#sr-watch-tv #sr-wt-show:hover,#sr-watch-tv #sr-wt-show:active,#sr-watch-tv #sr-wt-show:focus-visible{opacity:1}',
    '#sr-watch-tv #sr-wt-show:focus-visible,#sr-watch-tv #sr-wt-hide:focus-visible{outline:2px solid var(--accent);outline-offset:2px}',
    '#sr-watch-tv.sr-wt-hidden-ui .sr-wt-top,#sr-watch-tv.sr-wt-hidden-ui .sr-wt-dock{display:none !important}',
    '@media (prefers-reduced-motion: reduce){#sr-preview video,#sr-watch-tv video.sr-wt-bg{display:none}}',
    /* ---- Watch Room round 6: blocked-video card + portrait pinned to the visible viewport ---- */
    '#sr-watch-tv{top:0;left:0;right:0;bottom:-140px;width:auto;height:auto;box-sizing:border-box;background:#0b0d10}',
    '#sr-watch-tv .sr-wt-err{position:absolute;inset:0;z-index:4;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3cqh;padding:4cqh 5cqw;box-sizing:border-box;text-align:center;color:#eef2f6;background:radial-gradient(ellipse at 50% 40%,#1d2636,#070a10 80%);font-family:inherit;overflow:hidden}',
    '#sr-watch-tv .sr-wt-err[hidden]{display:none}',
    '#sr-watch-tv #sr-wt-play[hidden]{display:none}',
    '#sr-watch-tv.sr-wt-smallcrt .sr-wt-err{gap:1px;padding:2px 3px}#sr-watch-tv.sr-wt-smallcrt .sr-wt-err-title{font-size:8px}#sr-watch-tv.sr-wt-smallcrt .sr-wt-err-why{font-size:7px;line-height:1.1}#sr-watch-tv.sr-wt-smallcrt .sr-wt-err-link{margin-top:1px;min-height:14px;padding:0 5px;font-size:7.5px}',
    '@container (max-height:100px){#sr-watch-tv .sr-wt-err{gap:1px;padding:2px 3px}#sr-watch-tv .sr-wt-err-title{font-size:8px}#sr-watch-tv .sr-wt-err-why{font-size:7px;line-height:1.1}#sr-watch-tv .sr-wt-err-link{margin-top:1px;min-height:14px;padding:0 5px;font-size:7.5px}}',
    '#sr-watch-tv .sr-wt-err-title{font-weight:800;font-size:clamp(9px,10.5cqh,17px);line-height:1.15}',
    '#sr-watch-tv .sr-wt-err-why{font-size:clamp(8px,8cqh,13px);line-height:1.2;color:#b9c3cd}',
    '#sr-watch-tv .sr-wt-err-link{margin-top:2cqh;display:inline-flex;align-items:center;justify-content:center;min-height:min(30px,22cqh);padding:0 9px;border-radius:999px;background:#fff;color:#0f1419;font-weight:800;font-size:clamp(8px,8.5cqh,13px);text-decoration:none;white-space:nowrap;max-width:100%;box-sizing:border-box}',
    '#sr-watch-tv.sr-wt-blocked .sr-wt-media iframe,#sr-watch-tv.sr-wt-blocked .sr-wt-media video{visibility:hidden}',
    /* ---- Watch Room round 5: landscape fit view, cinema zoom, compact one-row remote ---- */
    '#sr-watch-tv .sr-wt-blur{display:none}',
    '#sr-watch-tv.sr-wt-land{background:#05070a}',
    '#sr-watch-tv.sr-wt-land .sr-wt-blur{display:block;position:absolute;inset:0;overflow:hidden;pointer-events:none;background:#05070a}',
    '#sr-watch-tv.sr-wt-land .sr-wt-blur img{position:absolute;inset:-8%;width:116%;height:116%;object-fit:cover;object-position:50% 50%;filter:blur(26px) brightness(.55) saturate(1.1);-webkit-filter:blur(26px) brightness(.55) saturate(1.1);transform:translateZ(0)}',
    '#sr-watch-tv.sr-wt-land .sr-wt-stage{transition:none}',
    '#sr-watch-tv.sr-wt-land .sr-wt-stage>img.sr-wt-bg,#sr-watch-tv.sr-wt-land .sr-wt-stage>video.sr-wt-bg{inset:auto;object-fit:fill;transition:none;box-shadow:0 0 40px rgba(0,0,0,.55)}',
    '#sr-watch-tv.sr-wt-land .sr-wt-top{top:calc(env(safe-area-inset-top) + 6px);left:calc(env(safe-area-inset-left) + 12px);right:calc(env(safe-area-inset-right) + 12px)}',
    '#sr-watch-tv.sr-wt-land .sr-wt-title{font-size:0.8rem;padding:4px 10px}',
    '#sr-watch-tv.sr-wt-land .sr-wt-close{min-height:32px;padding:0 13px;font-size:0.82rem}',
    '#sr-watch-tv.sr-wt-land .sr-wt-dock{left:calc(env(safe-area-inset-left) + 8px);right:calc(env(safe-area-inset-right) + 8px);bottom:calc(env(safe-area-inset-bottom) + 6px);gap:4px}',
    '#sr-watch-tv.sr-wt-land .sr-wt-bottom{flex-wrap:nowrap;gap:5px}',
    '#sr-watch-tv.sr-wt-land .sr-wt-break{display:none}',
    '#sr-watch-tv.sr-wt-land .sr-wt-btn{min-height:34px;padding:0 10px;font-size:0.76rem;gap:0.25rem}',
    '#sr-watch-tv.sr-wt-land #sr-wt-hide svg{width:14px;height:14px}',
    '#sr-watch-tv.sr-wt-land .sr-wt-scrub{width:min(460px,100%);padding:0 12px;gap:8px}',
    '#sr-watch-tv.sr-wt-land .sr-wt-scrub input[type=range]{height:24px}',
    '#sr-watch-tv.sr-wt-land .sr-wt-time{font-size:0.7rem;min-width:30px}',
    '#sr-watch-tv.sr-wt-land .sr-wt-sound:not([hidden]){width:min(470px,100%);padding:6px 10px 6px;display:grid;grid-template-columns:1fr 1fr;column-gap:14px;row-gap:2px;border-radius:14px}',
    '#sr-watch-tv.sr-wt-land .sr-wt-snd-row{grid-template-columns:30px 1fr auto;column-gap:6px}',
    '#sr-watch-tv.sr-wt-land .sr-wt-snd-mute{width:30px;height:30px;font-size:0.95rem}',
    '#sr-watch-tv.sr-wt-land .sr-wt-snd-row input[type=range]{height:24px}',
    '#sr-watch-tv.sr-wt-land .sr-wt-snd-label,#sr-watch-tv.sr-wt-land .sr-wt-snd-pct{font-size:0.74rem}',
    '#sr-watch-tv.sr-wt-land .sr-wt-snd-note{grid-column:1 / -1;font-size:0.64rem}',
    '#sr-watch-tv.sr-wt-land #sr-wt-show{right:calc(env(safe-area-inset-right) + 10px);bottom:calc(env(safe-area-inset-bottom) + 8px);min-height:36px}',
    '#sr-watch-tv.sr-wt-cinema{background:#000}',
    '#sr-watch-tv.sr-wt-cinema .sr-wt-blur{display:none}',
    '#sr-watch-tv.sr-wt-cinema .sr-wt-stage>img.sr-wt-bg,#sr-watch-tv.sr-wt-cinema .sr-wt-stage>video.sr-wt-bg{visibility:hidden}',
    '#sr-watch-tv.sr-wt-cinema .sr-wt-screen{border-radius:0;box-shadow:none;transition:left .3s ease,top .3s ease,width .3s ease,height .3s ease;-webkit-clip-path:inset(0);clip-path:inset(0)}',
    '#sr-watch-tv.sr-wt-cinema .sr-wt-glass{display:none}',
    '#sr-watch-tv.sr-wt-cinema .sr-wt-media video{object-fit:contain}',
    '#sr-watch-tv.sr-wt-cinema .sr-wt-top,#sr-watch-tv.sr-wt-cinema .sr-wt-dock{transition:opacity .3s ease}',
    '#sr-watch-tv.sr-wt-cinema.sr-wt-idle .sr-wt-top,#sr-watch-tv.sr-wt-cinema.sr-wt-idle .sr-wt-dock{opacity:0;pointer-events:none}',
    '#sr-watch-tv.sr-wt-cinema.sr-wt-idle .sr-wt-dock>*{pointer-events:none}',
    /* ---- Watch Room round 6b: backdrop covers the full layout viewport; only controls follow the visible viewport ---- */
    '#sr-watch-tv .sr-wt-stage{bottom:140px}',
    '#sr-watch-tv .sr-wt-blur{bottom:140px}',
    '#sr-watch-tv .sr-wt-top{top:calc(var(--sr-wt-vv-top, 0px) + env(safe-area-inset-top) + 12px)}',
    '#sr-watch-tv .sr-wt-dock{bottom:calc(140px + var(--sr-wt-vv-bottom, 0px) + env(safe-area-inset-bottom) + 14px)}',
    '#sr-watch-tv #sr-wt-show{bottom:calc(140px + var(--sr-wt-vv-bottom, 0px) + 12px + env(safe-area-inset-bottom))}',
    '#sr-watch-tv.sr-wt-land .sr-wt-top{top:calc(var(--sr-wt-vv-top, 0px) + env(safe-area-inset-top) + 6px)}',
    '#sr-watch-tv.sr-wt-land .sr-wt-dock{bottom:calc(140px + var(--sr-wt-vv-bottom, 0px) + env(safe-area-inset-bottom) + 6px)}',
    '#sr-watch-tv.sr-wt-land #sr-wt-show{bottom:calc(140px + var(--sr-wt-vv-bottom, 0px) + env(safe-area-inset-bottom) + 8px)}',
    'html.sr-wt-scroll-lock,html.sr-wt-scroll-lock body{overflow:hidden !important;overscroll-behavior:none}' 
  ].join('\n');
  document.head.appendChild(css);

  // ---- Bottom bar sync (both index.html and upload.html) ----
  function syncNav() {
    var owner = isOwner();
    document.body.classList.toggle('sr-owner', owner);
    var sr = document.getElementById('tab-studyroom');
    if (sr) sr.removeAttribute('aria-hidden');
    var prog = document.getElementById('tab-progress');
    if (prog) prog.setAttribute('aria-hidden', 'true');
    if (!owner) closeWatchTv();
    if (!isSignedIn()) closePreview();
  }

  var view = document.getElementById('study-room-view');
  var preview = null;
  var watchOverlay = null;
  var watchCurrentItem = null;

  function card(id, r, signedIn) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'sr-card'; b.dataset.room = id;
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = '<span class="sr-thumb"><picture><source type="image/webp" srcset="' + r.webp + '"><img src="' + r.poster + '" alt="" loading="lazy" decoding="async" style="object-position:' + r.pos + '"></picture></span>' +
      (signedIn ? '<span class="sr-check" aria-hidden="true">✓</span><span class="sr-badge sr-selbadge" hidden>Selected</span>' : '') +
      '<span class="sr-meta"><span class="sr-name"></span><span class="sr-blurb"></span></span>';
    b.querySelector('.sr-name').textContent = r.name;
    b.querySelector('.sr-blurb').textContent = r.blurb;
    b.onclick = function () { selectRoom(id); };
    return b;
  }

  function comingLaterCard(key, icon, name, blurb) {
    var d = document.createElement('div');
    d.className = 'sr-card sr-wr-soon';
    d.setAttribute('aria-disabled', 'true');
    d.dataset.comingLater = key;
    d.innerHTML =
      '<span class="sr-thumb"><span class="sr-wr-soon-icon" aria-hidden="true"></span></span>' +
      '<span class="sr-badge">Coming later</span>' +
      '<span class="sr-meta"><span class="sr-name"></span><span class="sr-blurb"></span></span>';
    d.querySelector('.sr-wr-soon-icon').textContent = icon;
    d.querySelector('.sr-name').textContent = name;
    d.querySelector('.sr-blurb').textContent = blurb;
    return d;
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
    if (!isOwner()) return;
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
    if (!view || !view.dataset.built || !isOwner()) return;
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
    if (!view) return;
    var mode = viewMode();
    if (view.dataset.built && view.dataset.mode === mode) return;
    view.dataset.built = '1';
    view.dataset.mode = mode;

    var owner = mode === 'owner';
    var signedIn = mode !== 'out';

    var actionsHtml = signedIn
      ? '<p class="sr-now" id="sr-now"></p>' +
        '<div class="sr-actions">' +
          '<button type="button" class="btn-primary" id="sr-quiz">📝 Quiz on Projections</button>' +
          '<a class="btn-secondary" id="sr-library" href="./upload.html#decks">📚 Quiz on My Uploads</a>' +
          '<button type="button" class="btn-secondary" id="sr-preview-btn">🌙 Preview room</button>' +
        '</div>'
      : '<p class="sr-now" id="sr-now">Create a free account to pick a room and study with Study Zen.</p>' +
        '<div class="sr-actions">' +
          '<button type="button" class="btn-primary" id="sr-signup-btn">Create a free account to study here</button>' +
          '<button type="button" class="btn-secondary" id="sr-login-btn">Log in</button>' +
        '</div>';

    var watchHtml = owner
      ? '<div class="sr-sec" id="sr-watch-heading">Watch Room</div>' +
        '<p class="sr-sec-sub">Save YouTube study videos or links and watch them on the 90\'s TV.</p>' +
        '<div class="sr-wr-scene-row" id="sr-wr-row">' +
          '<button type="button" class="sr-card" id="sr-wr-crt-card">' +
            '<span class="sr-thumb"><picture><source type="image/webp" srcset="' + WATCH_SCENE.webp + '"><img src="' + WATCH_SCENE.poster + '" alt="" loading="lazy" decoding="async" style="object-position:' + WATCH_SCENE.pos + '"></picture></span>' +
            '<span class="sr-meta"><span class="sr-name"></span><span class="sr-blurb"></span></span>' +
          '</button>' +
        '</div>' +
        '<div class="sr-wr-box">' +
          '<form class="sr-wr-form" id="sr-wr-form" novalidate>' +
            '<input type="text" id="sr-wr-title" maxlength="80" autocomplete="off" placeholder="Title (optional, e.g. Chest Positioning)" aria-label="Video title (optional)">' +
            '<input type="url" id="sr-wr-url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste a YouTube or video link" aria-label="Video URL">' +
            '<button type="submit" class="sr-wr-add" id="sr-wr-add-btn">+ Save link</button>' +
          '</form>' +
          '<p class="sr-wr-msg" id="sr-wr-msg" hidden></p>' +
          '<div class="sr-wr-list" id="sr-wr-list"></div>' +
        '</div>'
      : '<div class="sr-sec" id="sr-watch-heading">Watch Room</div>' +
        '<p class="sr-sec-sub">Watch study videos and slides on a retro CRT TV — coming later.</p>' +
        '<div class="sr-wr-scene-row" id="sr-wr-row"></div>';

    view.innerHTML =
      '<div class="sr-head"><h2>My Study Room</h2><p>' +
        (owner ? 'Pick your live scene for quizzes, or watch study videos in the Watch Room.' : 'Pick a live scene to study in while you take quizzes.') +
      '</p></div>' +
      '<div class="sr-sec" id="sr-live-heading">Live Scenes</div>' +
      '<div class="sr-grid" id="sr-live"></div>' +
      actionsHtml +
      '<hr class="sr-divider">' +
      watchHtml;

    var live = view.querySelector('#sr-live');
    live.appendChild(card('cabin', ROOMS.cabin, signedIn));
    live.appendChild(card('rainy', ROOMS.rainy, signedIn));
    if (owner) {
      live.appendChild(card('penthouse', ROOMS.penthouse, true));
    } else {
      live.appendChild(comingLaterCard('penthouse', '🌆', ROOMS.penthouse.name, ROOMS.penthouse.blurb));
    }

    var wrRow = view.querySelector('#sr-wr-row');
    if (owner) {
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
      wrRow.appendChild(comingLaterCard('slides', '🎞️', 'Slides on the TV', 'Upload PowerPoint slides and view them on screen'));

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
    } else {
      wrRow.appendChild(comingLaterCard('retro', '📺', WATCH_SCENE.name, 'Save study videos and watch them on a retro CRT TV'));
      wrRow.appendChild(comingLaterCard('slides', '🎞️', 'Slides on the TV', 'Upload PowerPoint slides and view them on screen'));
    }

    if (signedIn) {
      view.querySelector('#sr-quiz').onclick = function () { turnZenOn(); if (typeof window.showQuizChooser === 'function') window.showQuizChooser(); };
      view.querySelector('#sr-preview-btn').onclick = function () { openPreview(currentRoom()); };
    } else {
      view.querySelector('#sr-signup-btn').onclick = openSignup;
      view.querySelector('#sr-login-btn').onclick = openLogin;
    }
  }

  function paint() {
    if (!view || !view.dataset.built) return;
    if (view.dataset.mode !== viewMode()) { build(); }
    if (!isSignedIn()) return;
    var cur = currentRoom();
    view.querySelectorAll('.sr-card[data-room]').forEach(function (c) {
      var on = c.dataset.room === cur;
      c.classList.toggle('sel', on); c.setAttribute('aria-pressed', String(on));
      var badge = c.querySelector('.sr-selbadge');
      if (badge) badge.hidden = !on;
    });
    var now = view.querySelector('#sr-now');
    if (now) {
      now.innerHTML = '';
      now.appendChild(document.createTextNode('Selected room: '));
      var b = document.createElement('b'); b.textContent = ROOMS[cur].name; now.appendChild(b);
      now.appendChild(document.createTextNode(zenOn() ? ' · Study Zen is on' : ' · "Quiz on Projections" turns Study Zen on'));
    }
    if (isOwner()) paintWatchLinks();
  }

  function closePreview() {
    if (!preview) return;
    preview.classList.remove('open'); preview.setAttribute('aria-hidden', 'true');
  }
  function openPreview(id) {
    if (!isSignedIn()) { openSignup(); return; }
    var safeId = resolveRoom(id, isOwner());
    var r = ROOMS[safeId] || ROOMS.cabin;
    if (!preview) {
      preview = document.createElement('div'); preview.id = 'sr-preview'; preview.setAttribute('role', 'dialog'); preview.setAttribute('aria-modal', 'true');
      preview.innerHTML = '<img alt="" decoding="async"><div class="sr-pv-ov"></div>' +
        '<div class="sr-pv-top"><span class="sr-pv-title"></span><button type="button" class="sr-pv-close">Done</button></div>' +
        '<div class="sr-pv-bottom"><button type="button" class="btn-primary" id="sr-pv-quiz" style="background:var(--accent);color:#fff">📝 Quiz on Projections</button></div>';
      preview.querySelector('.sr-pv-close').onclick = closePreview;
      preview.querySelector('#sr-pv-quiz').onclick = function () { closePreview(); turnZenOn(); if (typeof window.showQuizChooser === 'function') window.showQuizChooser(); };
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && preview && preview.classList.contains('open')) closePreview(); });
      document.body.appendChild(preview);
    }
    var img = preview.querySelector('img');
    img.src = r.poster; img.style.objectPosition = r.pos;
    preview.querySelector('.sr-pv-title').textContent = r.name;
    var oldV = preview.querySelector('video'); if (oldV) oldV.remove();
    if (!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      var v = document.createElement('video');
      v.src = r.video; v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true;
      v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
      v.style.objectPosition = r.pos;
      v.onplaying = function () { v.classList.add('on'); };
      preview.insertBefore(v, preview.querySelector('.sr-pv-ov'));
      var p = v.play(); if (p && p.catch) p.catch(function () {});
    }
    preview.classList.add('open'); preview.setAttribute('aria-hidden', 'false');
    preview.querySelector('.sr-pv-close').focus({ preventScroll: true });
  }

  // ---- Watch Room CRT TV Player overlay (owner-only, no quiz) ----
  // Rainy 90's TV Room loop (704x1280): inner CRT game screen x 213..479, y 388..590 px. Same as #cozy-retro-tv in study-zen.js.
  var CRT_RECT = { x1: 213 / 704, y1: 388 / 1280, x2: 479 / 704, y2: 590 / 1280 };
  var watchZoomed = false;

  var watchLand = false, watchCinema = false;
  var watchSafeProbe = null;
  function watchSafeInsets() {
    // Reads env(safe-area-inset-*) via a hidden probe (0 when there is no notch / no viewport-fit=cover).
    try {
      if (!watchSafeProbe) {
        watchSafeProbe = document.createElement('div');
        watchSafeProbe.setAttribute('aria-hidden', 'true');
        watchSafeProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
          'padding-top:env(safe-area-inset-top);padding-right:env(safe-area-inset-right);padding-bottom:env(safe-area-inset-bottom);padding-left:env(safe-area-inset-left)';
        document.body.appendChild(watchSafeProbe);
      }
      var cs = getComputedStyle(watchSafeProbe);
      return { top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0, bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0 };
    } catch (e) { return { top: 0, right: 0, bottom: 0, left: 0 }; }
  }
  function setBgRect(el, r) {
    if (!el) return;
    if (!r) { el.style.left = el.style.top = el.style.width = el.style.height = ''; return; }
    el.style.left = r.left.toFixed(2) + 'px';
    el.style.top = r.top.toFixed(2) + 'px';
    el.style.width = r.width.toFixed(2) + 'px';
    el.style.height = r.height.toFixed(2) + 'px';
  }
  function paintWatchZoomLabel() {
    if (!watchOverlay) return;
    var zoomBtn = watchOverlay.querySelector('#sr-wt-zoom');
    if (zoomBtn) zoomBtn.textContent = watchZoomed ? '🛋️ Full room' : '🔍 Zoom TV';
  }

  var watchBox = null;
  var watchScrollSaved = null;
  function lockWatchPageScroll() {
    if (watchScrollSaved) return;
    var html = document.documentElement, body = document.body;
    watchScrollSaved = { html: html.style.overflow, body: body ? body.style.overflow : '', x: window.scrollX || 0, y: window.scrollY || 0 };
    html.classList.add('sr-wt-scroll-lock');
    html.style.overflow = 'hidden';
    if (body) body.style.overflow = 'hidden';
    try { if (window.scrollX) window.scrollTo(0, window.scrollY || 0); } catch (e) {}
  }
  function unlockWatchPageScroll() {
    if (!watchScrollSaved) return;
    var html = document.documentElement, body = document.body;
    html.classList.remove('sr-wt-scroll-lock');
    html.style.overflow = watchScrollSaved.html;
    if (body) body.style.overflow = watchScrollSaved.body;
    var y = watchScrollSaved.y;
    watchScrollSaved = null;
    try { window.scrollTo(0, y || 0); } catch (e) {}
  }

  function pinWatchOverlayToViewport() {
    // Backdrop/root covers the full layout viewport (CSS inset + 140px bottom bleed).
    // Clear any earlier inline pin so a rotation cannot leave the overlay short.
    var st = watchOverlay.style;
    st.left = ''; st.top = ''; st.right = ''; st.bottom = ''; st.width = ''; st.height = '';
    var iw = window.innerWidth || 390, ih = window.innerHeight || 844;
    var vv = window.visualViewport;
    var ins = computeWatchControlInsets(iw, ih,
      vv ? { width: vv.width, height: vv.height, offsetLeft: vv.offsetLeft, offsetTop: vv.offsetTop, scale: vv.scale } : null);
    watchOverlay.style.setProperty('--sr-wt-vv-top', ins.top.toFixed(1) + 'px');
    watchOverlay.style.setProperty('--sr-wt-vv-bottom', ins.bottom.toFixed(1) + 'px');
    var box = { left: 0, top: 0, width: iw, height: ih };
    watchBox = box;
    try { if (window.scrollX) window.scrollTo(0, window.scrollY || 0); } catch (e) {}
    return box;
  }
  function clearWatchLandscapeStyles() {
    // Leaving landscape: drop every landscape class and inline size so portrait is exactly the original layout.
    watchOverlay.classList.remove('sr-wt-land', 'sr-wt-cinema', 'sr-wt-idle');
    setBgRect(watchOverlay.querySelector('.sr-wt-stage>img.sr-wt-bg'), null);
    setBgRect(watchOverlay.querySelector('.sr-wt-stage>video.sr-wt-bg'), null);
  }

  function layoutWatchTv() {
    if (!watchOverlay || !watchOverlay.classList.contains('open')) return;
    var box = pinWatchOverlayToViewport();
    var vw = box.width;
    var vh = box.height;
    var scr = watchOverlay.querySelector('.sr-wt-screen');
    var stage = watchOverlay.querySelector('.sr-wt-stage');
    var land = isWatchLandscape(vw, vh);
    var wasCinema = watchCinema;
    watchLand = land;
    watchCinema = land && watchZoomed;
    watchOverlay.classList.toggle('sr-wt-land', land);
    watchOverlay.classList.toggle('sr-wt-cinema', watchCinema);
    paintWatchZoomLabel();

    if (land) {
      // Landscape: contain the whole room (fit) or letterbox the video (cinema). Only inline styles change,
      // so the pasted iframe/video is never moved in the DOM and keeps playing.
      var L = computeWatchLandscapeLayout(vw, vh, watchCinema, watchSafeInsets());
      setBgRect(watchOverlay.querySelector('.sr-wt-stage>img.sr-wt-bg'), L.room);
      setBgRect(watchOverlay.querySelector('.sr-wt-stage>video.sr-wt-bg'), L.room);
      if (scr) {
        scr.style.left = L.screen.left.toFixed(2) + 'px';
        scr.style.top = L.screen.top.toFixed(2) + 'px';
        scr.style.width = L.screen.width.toFixed(2) + 'px';
        scr.style.height = L.screen.height.toFixed(2) + 'px';
      }
      if (stage) stage.style.transform = '';
      if (scr) watchOverlay.classList.toggle('sr-wt-smallcrt', scr.getBoundingClientRect().height < 100);
      if (watchCinema && !wasCinema) wakeWatchCinema();
      else if (!watchCinema) clearWatchIdle();
      return;
    }

    // ---- Portrait (unchanged original cover layout) ----
    clearWatchIdle();
    clearWatchLandscapeStyles();
    var natW = 704, natH = 1280;
    var sc = Math.max(vw / natW, vh / natH);
    var rw = natW * sc, rh = natH * sc;
    var ox = (vw - rw) / 2, oy = (vh - rh) / 2;
    var sl = ox + rw * CRT_RECT.x1, st = oy + rh * CRT_RECT.y1;
    var sw = rw * (CRT_RECT.x2 - CRT_RECT.x1), sh = rh * (CRT_RECT.y2 - CRT_RECT.y1);

    if (scr) {
      scr.style.left = Math.round(sl) + 'px';
      scr.style.top = Math.round(st) + 'px';
      scr.style.width = Math.round(sw) + 'px';
      scr.style.height = Math.round(sh) + 'px';
    }

    var tf = '';
    if (watchZoomed && sw > 0 && sh > 0) {
      var padW = vw * 0.92, padH = vh * 0.64;
      var z = Math.min(padW / sw, padH / sh, 2.35);
      if (z < 1.05) z = 1.05;
      var cx = sl + sw / 2, cy = st + sh / 2;
      var tx = (vw / 2 - cx) * z;
      var ty = (vh * 0.48 - cy) * z;
      tf = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) scale(' + z.toFixed(3) + ')';
    }
    if (stage) stage.style.transform = tf;
    if (scr) watchOverlay.classList.toggle('sr-wt-smallcrt', scr.getBoundingClientRect().height < 100);
  }

  // Cinema mode: fade the controls after ~3 s idle; a tap on the video brings them back (without pausing).
  var watchIdleTimer = null, watchIdle = false;
  function clearWatchIdle() {
    if (watchIdleTimer) { clearTimeout(watchIdleTimer); watchIdleTimer = null; }
    watchIdle = false;
    if (watchOverlay) watchOverlay.classList.remove('sr-wt-idle');
  }
  function wakeWatchCinema() {
    if (watchIdleTimer) { clearTimeout(watchIdleTimer); watchIdleTimer = null; }
    watchIdle = false;
    if (!watchOverlay) return;
    watchOverlay.classList.remove('sr-wt-idle');
    if (!watchCinema || !watchOverlay.classList.contains("open")) return;
    watchIdleTimer = setTimeout(function () {
      watchIdleTimer = null;
      if (!watchCinema || !watchOverlay || !watchOverlay.classList.contains('open') || soundOpen || scrub.dragging) { if (watchCinema) wakeWatchCinema(); return; }
      watchIdle = true;
      watchOverlay.classList.add('sr-wt-idle');
    }, 3000);
  }

  function closeWatchTv() {
    if (!watchOverlay) return;
    watchOverlay.classList.remove('open');
    unlockWatchPageScroll();
    watchOverlay.setAttribute('aria-hidden', 'true');
    watchZoomed = false;
    clearWatchIdle();
    setSoundOpen(false);
    setWatchTabsHidden(false);
    stopWatchAmb(true);
    resetWatchPlayer();
    var media = watchOverlay.querySelector('.sr-wt-media');
    if (media) media.innerHTML = '';
    var bgVid = watchOverlay.querySelector('video.sr-wt-bg');
    if (bgVid) { try { bgVid.pause(); } catch (e) {} }
    watchCurrentItem = null;
  }

  function ensureWatchOverlay() {
    if (watchOverlay) return watchOverlay;
    watchOverlay = document.createElement('div');
    watchOverlay.id = 'sr-watch-tv';
    watchOverlay.setAttribute('role', 'dialog');
    watchOverlay.setAttribute('aria-modal', 'true');
    watchOverlay.setAttribute('aria-label', '90\'s TV Room Watch Room');
    watchOverlay.innerHTML =
      '<div class="sr-wt-blur" aria-hidden="true"><img src="' + WATCH_SCENE.poster + '" alt="" decoding="async"></div>' +
      '<div class="sr-wt-stage">' +
        '<img class="sr-wt-bg" src="' + WATCH_SCENE.poster + '" alt="" decoding="async">' +
        '<div class="sr-wt-screen">' +
          '<div class="sr-wt-media"><button type="button" class="sr-wt-shield" id="sr-wt-shield" aria-label="Pause video" hidden></button></div>' +
          '<div class="sr-wt-err" id="sr-wt-err" role="alert" hidden>' +
            '<div class="sr-wt-err-title">This video can\u2019t play here</div>' +
            '<div class="sr-wt-err-why" id="sr-wt-err-why"></div>' +
            '<a class="sr-wt-err-link" id="sr-wt-err-link" target="_blank" rel="noopener noreferrer">Open on YouTube \u2197</a>' +
          '</div>' +
          '<div class="sr-wt-glass"></div>' +
        '</div>' +
      '</div>' +
      '<div class="sr-wt-top">' +
        '<span class="sr-wt-title" id="sr-wt-title">📺 90\'s TV Room</span>' +
        '<button type="button" class="sr-wt-close" id="sr-wt-close">Done</button>' +
      '</div>' +
      '<div class="sr-wt-dock">' +
        '<div class="sr-wt-sound" id="sr-wt-sound-panel" role="group" aria-label="Sound mixer" hidden>' +
          '<div class="sr-wt-snd-row">' +
            '<button type="button" class="sr-wt-snd-mute" id="sr-wt-tv-mute" aria-label="Mute TV video">📺</button>' +
            '<label class="sr-wt-snd-label" for="sr-wt-tv-vol">📺 TV Video</label>' +
            '<span class="sr-wt-snd-pct" id="sr-wt-tv-pct">80%</span>' +
            '<input type="range" id="sr-wt-tv-vol" min="0" max="100" step="1" value="80" aria-label="TV video volume">' +
          '</div>' +
          '<div class="sr-wt-snd-row">' +
            '<button type="button" class="sr-wt-snd-mute" id="sr-wt-rain-mute" aria-label="Mute rain and thunder">🌧️</button>' +
            '<label class="sr-wt-snd-label" for="sr-wt-rain-vol">🌧️ Rain &amp; Thunder</label>' +
            '<span class="sr-wt-snd-pct" id="sr-wt-rain-pct">35%</span>' +
            '<input type="range" id="sr-wt-rain-vol" min="0" max="100" step="1" value="35" aria-label="Rain and thunder volume">' +
          '</div>' +
        '</div>' +
        '<div class="sr-wt-scrub" id="sr-wt-scrub-wrap" role="group" aria-label="Video position" hidden>' +
          '<span class="sr-wt-time" id="sr-wt-cur">0:00</span>' +
          '<input type="range" id="sr-wt-scrub" min="0" max="1000" step="1" value="0" aria-label="Seek video" disabled>' +
          '<span class="sr-wt-time dur" id="sr-wt-dur">--:--</span>' +
        '</div>' +
        '<div class="sr-wt-bottom">' +
          '<button type="button" class="sr-wt-btn" id="sr-wt-play" aria-pressed="true" aria-label="Pause video">⏸ Pause</button>' +
          '<button type="button" class="sr-wt-btn" id="sr-wt-zoom">🔍 Zoom TV</button>' +
          '<button type="button" class="sr-wt-btn" id="sr-wt-amb" aria-pressed="false" aria-label="Rain and thunder sound">♪ Rain</button>' +
          '<button type="button" class="sr-wt-btn" id="sr-wt-cc" aria-pressed="false" aria-label="Closed captions" title="Closed captions" hidden>CC</button>' +
          '<span class="sr-wt-break" aria-hidden="true"></span>' +
          '<button type="button" class="sr-wt-btn" id="sr-wt-sound" aria-expanded="false" aria-controls="sr-wt-sound-panel">🔊 Sound</button>' +
          '<button type="button" class="sr-wt-btn" id="sr-wt-hide" aria-pressed="false" aria-label="Hide all tabs" title="Hide all tabs"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M1 2h8.55a1.75 1.75 0 0 1 3.4 0H15v1h-2.05a1.75 1.75 0 0 1-3.4 0H1zm0 5.5h5.55a1.75 1.75 0 0 1 3.4 0H15v1H9.95a1.75 1.75 0 0 1-3.4 0H1zm0 5.5h7.05a1.75 1.75 0 0 1 3.4 0H15v1h-3.55a1.75 1.75 0 0 1-3.4 0H1z"/></svg><span>Hide all tabs</span></button>' +
          '<a class="sr-wt-btn" id="sr-wt-ext" target="_blank" rel="noopener noreferrer" hidden>Open link ↗</a>' +
        '</div>' +
      '</div>' +
      '<button type="button" id="sr-wt-show" aria-label="Show tabs" title="Show tabs" hidden><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M1 2h8.55a1.75 1.75 0 0 1 3.4 0H15v1h-2.05a1.75 1.75 0 0 1-3.4 0H1zm0 5.5h5.55a1.75 1.75 0 0 1 3.4 0H15v1H9.95a1.75 1.75 0 0 1-3.4 0H1zm0 5.5h7.05a1.75 1.75 0 0 1 3.4 0H15v1h-3.55a1.75 1.75 0 0 1-3.4 0H1z"/></svg><span>Show tabs</span></button>';
    watchOverlay.querySelector('#sr-wt-close').onclick = closeWatchTv;
    var zoomBtn = watchOverlay.querySelector('#sr-wt-zoom');
    zoomBtn.onclick = function () {
      watchZoomed = !watchZoomed;
      paintWatchZoomLabel();
      layoutWatchTv();
      if (watchCinema) wakeWatchCinema();
    };
    watchOverlay.querySelector('#sr-wt-amb').onclick = toggleWatchAmb;
    watchOverlay.querySelector('#sr-wt-play').onclick = toggleWatchPlay;
    watchOverlay.querySelector('#sr-wt-shield').onclick = onWatchShieldTap;

    watchOverlay.querySelector('#sr-wt-sound').onclick = toggleSoundPanel;
    watchOverlay.querySelector('#sr-wt-cc').onclick = toggleWatchCc;
    watchOverlay.querySelector('#sr-wt-hide').onclick = function (e) { e.stopPropagation(); setWatchTabsHidden(true); };
    watchOverlay.querySelector('#sr-wt-show').onclick = function (e) { e.stopPropagation(); setWatchTabsHidden(false); };
    wireWatchScrub(watchOverlay.querySelector('#sr-wt-scrub'));
    watchOverlay.querySelector('#sr-wt-tv-vol').addEventListener('input', function () { onTvSlider(parseFloat(this.value)); });
    watchOverlay.querySelector('#sr-wt-rain-vol').addEventListener('input', function () { onRainSlider(parseFloat(this.value)); });
    watchOverlay.querySelector('#sr-wt-tv-mute').onclick = function (e) { e.stopPropagation(); toggleTvMute(); };
    watchOverlay.querySelector('#sr-wt-rain-mute').onclick = function (e) { e.stopPropagation(); toggleRainMute(); };
    watchOverlay.querySelector('#sr-wt-sound-panel').addEventListener('click', function (e) { e.stopPropagation(); });
    var wakeIfCinema = function () { if (watchCinema && !watchIdle) wakeWatchCinema(); };
    watchOverlay.addEventListener('pointerdown', wakeIfCinema, true);
    watchOverlay.addEventListener('touchstart', wakeIfCinema, { capture: true, passive: true });
    watchOverlay.addEventListener('keydown', wakeIfCinema, true);
    watchOverlay.addEventListener('click', function (e) {
      if (!soundOpen) return;
      var t = e.target;
      if (t && t.closest && (t.closest('#sr-wt-sound-panel') || t.closest('#sr-wt-sound'))) return;
      setSoundOpen(false);
    });
    window.addEventListener('message', onWatchPlayerMessage);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && watchOverlay && watchOverlay.classList.contains('open')) { if (soundOpen) setSoundOpen(false); else if (tabsHidden) setWatchTabsHidden(false); else closeWatchTv(); }
    });
    document.addEventListener('visibilitychange', function () {
      if (!watchOverlay || !watchOverlay.classList.contains('open')) return;
      if (document.hidden) pauseWatchAmbForHide(); else resumeWatchAmbAfterHide();
    });
    window.addEventListener('pagehide', function () { if (watchOverlay && watchOverlay.classList.contains('open')) pauseWatchAmbForHide(); });
    window.addEventListener('resize', layoutWatchTv);
    window.addEventListener('orientationchange', function () { layoutWatchTv(); setTimeout(layoutWatchTv, 120); setTimeout(layoutWatchTv, 400); setTimeout(layoutWatchTv, 900); });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', layoutWatchTv);
      window.visualViewport.addEventListener('scroll', layoutWatchTv);
    }
    window.addEventListener('pageshow', function () { layoutWatchTv(); });
    document.body.appendChild(watchOverlay);
    return watchOverlay;
  }


  // ---- Watch Room rain + thunder ambiance (owner-only overlay). Same files/pin as Study Zen AMBIANCE (study-zen.js). ----
  var WATCH_AMB = {
    v: '20261230a',
    ogg: './assets/amb-retro-room.ogg',
    mp3: './assets/amb-retro-room.mp3'
  };
  var wamb = { on: false, gen: 0, ctx: null, master: null, src: null, buf: null, loading: null, el: null, ext: null, fallbackOnly: false, hiddenPaused: false };

  function watchBgVideo() { return watchOverlay ? watchOverlay.querySelector('video.sr-wt-bg') : null; }
  function watchAmbOpen() { return !!(watchOverlay && watchOverlay.classList.contains('open')); }
  function wambExt() {
    if (!wamb.ext) {
      var a = document.createElement('audio');
      wamb.ext = (a.canPlayType && /^(maybe|probably)$/.test(a.canPlayType('audio/ogg; codecs="vorbis"'))) ? 'ogg' : 'mp3';
    }
    return wamb.ext;
  }
  function wambUrl(ext) { return WATCH_AMB[ext] + '?v=' + WATCH_AMB.v; }
  function wambVolume() {
    var v = 0.35;   // same default as Study Zen ambiance
    try { var s = parseFloat(localStorage.getItem('xrs-cozy-live-vol')); if (isFinite(s)) v = Math.min(1, Math.max(0, s)); } catch (e) {}
    return v;
  }
  function wambGain() { return Math.min(2, wambVolume() * 2); }   // files are mastered quiet, about -25 LUFS (same as Study Zen)
  // Offset into the 18.17 s audio loop = the background video's position, so the thunder lands on the window lightning.
  function wambOffset(dur) {
    var bg = watchBgVideo();
    if (!bg || !isFinite(bg.currentTime) || !(dur > 0)) return 0;
    var t = bg.currentTime % dur;
    return t < 0 ? 0 : t;
  }
  function wambLive() {
    if (!wamb.on) return false;
    if (wamb.el && !wamb.el.paused && !wamb.el.ended) return true;
    return !!(wamb.ctx && wamb.ctx.state === 'running' && wamb.src);
  }
  function paintWatchAmb() {
    var b = watchOverlay && watchOverlay.querySelector('#sr-wt-amb');
    if (!b) return;
    b.setAttribute('aria-pressed', wamb.on ? 'true' : 'false');
    b.textContent = wamb.on ? '♪ Rain on' : '♪ Rain';
  }
  function wambStopNodes() {
    if (wamb.src) { try { wamb.src.stop(); } catch (e) {} wamb.src = null; }
    if (wamb.el) { try { wamb.el.pause(); } catch (e) {} }
  }
  // release=true (Done / close / reopen): stop everything and free the audio engine. release=false (tab hidden): pause only.
  function stopWatchAmb(release) {
    wamb.gen++;
    wambStopNodes();
    if (release) {
      wamb.on = false; wamb.hiddenPaused = false;
      if (wamb.el) { try { wamb.el.removeAttribute('src'); wamb.el.load(); } catch (e) {} wamb.el = null; }
      if (wamb.ctx) { try { wamb.ctx.close(); } catch (e) {} }
      wamb.ctx = null; wamb.master = null; wamb.buf = null; wamb.loading = null;
    } else if (wamb.ctx && wamb.ctx.state === 'running') {
      try { wamb.ctx.suspend(); } catch (e) {}
    }
    paintWatchAmb();
  }
  function wambDecode(ctx, data) {
    return new Promise(function (res, rej) { var r = ctx.decodeAudioData(data, res, rej); if (r && r.then) r.then(res, rej); });
  }
  function wambFetch(ctx, ext) {
    return fetch(wambUrl(ext)).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
      .then(function (ab) { return wambDecode(ctx, ab); });
  }
  function wambLoad(ctx) {
    if (wamb.buf) return Promise.resolve(wamb.buf);
    if (wamb.loading) return wamb.loading;
    var first = wambExt(), other = first === 'ogg' ? 'mp3' : 'ogg';
    var pr = wambFetch(ctx, first).catch(function () { return wambFetch(ctx, other); })
      .then(function (b) { if (wamb.ctx === ctx) wamb.buf = b; if (wamb.loading === pr) wamb.loading = null; return b; });
    pr.catch(function () { if (wamb.loading === pr) wamb.loading = null; });
    wamb.loading = pr;
    return pr;
  }
  function wambElPlay() {
    if (!wamb.on || !watchAmbOpen() || document.hidden) return;
    if (!wamb.el) {
      var a = new Audio(); a.loop = true; a.preload = 'auto'; a.src = wambUrl(wambExt());
      a.setAttribute('playsinline', '');
      wamb.el = a;
    }
    wamb.el.volume = wambVolume();
    var bg = watchBgVideo();
    var setPos = function () { try { var d = wamb.el.duration; wamb.el.currentTime = (bg && isFinite(bg.currentTime)) ? ((isFinite(d) && d > 0) ? bg.currentTime % d : bg.currentTime) : 0; } catch (e) {} };
    if (wamb.el.readyState >= 1) setPos(); else wamb.el.addEventListener('loadedmetadata', setPos, { once: true });
    var pr = wamb.el.play();
    if (pr && pr.catch) pr.catch(function () { /* needs another tap */ });
  }
  function wambStartBuffer() {
    var gen = wamb.gen, ctx = wamb.ctx;
    if (!ctx) { wamb.fallbackOnly = true; wambElPlay(); return; }
    wambLoad(ctx).then(function (buf) {
      if (gen !== wamb.gen || !wamb.on || !watchAmbOpen() || document.hidden || wamb.ctx !== ctx) return;
      var go = function () {
        if (gen !== wamb.gen || !wamb.on || !watchAmbOpen() || document.hidden || wamb.ctx !== ctx) return;
        if (ctx.state !== 'running') return;   // iOS may need another tap; button stays "on" and a tap restarts it
        if (wamb.src) { try { wamb.src.stop(); } catch (e) {} wamb.src = null; }
        var src = ctx.createBufferSource(), g = ctx.createGain(), now = ctx.currentTime;
        src.buffer = buf; src.loop = true; src.loopStart = 0; src.loopEnd = buf.duration;
        g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(1, now + 0.25);
        src.connect(g); g.connect(wamb.master);
        src.start(0, wambOffset(buf.duration));
        wamb.src = src;
      };
      if (ctx.state !== 'running') { var rp = ctx.resume(); if (rp && rp.then) rp.then(go, function () {}); else go(); }
      else go();
    }, function () {
      if (gen !== wamb.gen || !wamb.on) return;
      wamb.fallbackOnly = true;
      wambElPlay();
    });
  }
  function startWatchAmb() {   // must run inside the tap (iOS Safari gesture rule)
    if (!isOwner() || !watchAmbOpen()) return;
    wamb.on = true; wamb.hiddenPaused = false;
    wamb.gen++;
    paintWatchAmb();
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC && !wamb.fallbackOnly) {
      try {
        if (!wamb.ctx || wamb.ctx.state === 'closed') {
          wamb.ctx = new AC(); wamb.master = wamb.ctx.createGain(); wamb.master.gain.value = wambGain(); wamb.master.connect(wamb.ctx.destination); wamb.buf = null;
        }
        var r = wamb.ctx.resume(); if (r && r.catch) r.catch(function () {});
        var ub = wamb.ctx.createBuffer(1, 1, 22050), us = wamb.ctx.createBufferSource();   // silent blip unlocks audio on iOS
        us.buffer = ub; us.connect(wamb.ctx.destination); us.start(0);
      } catch (e) { wamb.fallbackOnly = true; }
    }
    if (wamb.fallbackOnly || !wamb.ctx) wambElPlay(); else wambStartBuffer();
  }
  function toggleWatchAmb(e) {
    if (e) e.stopPropagation();
    if (!isOwner()) return;
    // If it says On but is silent (iOS interruption), a tap restarts it instead of turning it off.
    if (wamb.on && (wambLive() || (wamb.loading && !document.hidden))) {
      stopWatchAmb(false);
      wamb.on = false;
      paintWatchAmb();
    }
    else {
      if (wambVolume() === 0) { put('xrs-cozy-live-vol', String(rainVolLast || 0.35)); applyRainVolume(); }
      startWatchAmb();
    }
    paintSoundPanel();
  }
  function pauseWatchAmbForHide() {
    if (!wamb.on) return;
    wamb.hiddenPaused = true;
    wamb.gen++;
    wambStopNodes();
    if (wamb.ctx && wamb.ctx.state === 'running') { try { wamb.ctx.suspend(); } catch (e) {} }
  }
  function resumeWatchAmbAfterHide() {
    if (!wamb.on || !wamb.hiddenPaused || !watchAmbOpen()) return;
    wamb.hiddenPaused = false;
    var bg = watchBgVideo();
    if (bg && bg.paused) { var vp = bg.play(); if (vp && vp.catch) vp.catch(function () {}); }
    wamb.gen++;
    if (wamb.fallbackOnly || !wamb.ctx) wambElPlay(); else wambStartBuffer();   // re-synced to the video position
  }

  // ---- Watch Room player controls: Play/Pause, tap shield, Sound mixer (owner-only overlay) ----
  var TV_VOL_KEY = 'xrs-watch-tv-vol';
  var wplay = { kind: null, playing: true, frame: null, video: null, blocked: false, url: null };
  var tvVol = null;          // 0..1, loaded from localStorage on first use
  var tvVolLast = 0.8;       // last non-zero TV volume (for the mute icon)
  var rainVolLast = 0.35;    // last non-zero rain volume (for the mute icon / Rain pill)
  var soundOpen = false;

  function clamp01(v, d) { v = parseFloat(v); return isFinite(v) ? Math.min(1, Math.max(0, v)) : d; }
  function getTvVol() {
    if (tvVol == null) { tvVol = 0.8; try { tvVol = clamp01(localStorage.getItem(TV_VOL_KEY), 0.8); } catch (e) {} if (tvVol > 0) tvVolLast = tvVol; }
    return tvVol;
  }
  function setTvVol(v, save) {
    tvVol = clamp01(v, 0.8);
    if (tvVol > 0) tvVolLast = tvVol;
    if (save) put(TV_VOL_KEY, String(Math.round(tvVol * 100) / 100));
    applyTvVolume();
    paintSoundPanel();
  }

  function postToFrame(msg) {
    var f = wplay.frame;
    if (!f || !f.contentWindow) return;
    try { f.contentWindow.postMessage(JSON.stringify(msg), '*'); } catch (e) {}
  }
  function ytCmd(func, args) { postToFrame({ event: 'command', func: func, args: args || [] }); }
  function ytListen() { postToFrame({ event: 'listening', id: 'sr-wt', channel: 'widget' }); }

  function applyTvVolume() {
    var v = getTvVol(), pct = Math.round(v * 100);
    if (wplay.kind === 'youtube') {
      ytCmd('setVolume', [pct]);
      ytCmd(pct === 0 ? 'mute' : 'unMute');
    } else if (wplay.kind === 'vimeo') {
      postToFrame({ method: 'setVolume', value: v });
    } else if (wplay.kind === 'file' && wplay.video) {
      try { wplay.video.volume = v; } catch (e) {}
      wplay.video.muted = pct === 0;
    }
  }

  function paintPlayBtn() {
    if (!watchOverlay) return;
    var b = watchOverlay.querySelector('#sr-wt-play');
    var sh = watchOverlay.querySelector('#sr-wt-shield');
    var has = !!wplay.kind && !wplay.blocked;
    if (b) {
      b.hidden = !has;
      b.textContent = wplay.playing ? '\u23F8 Pause' : '\u25B6 Play';
      b.setAttribute('aria-pressed', wplay.playing ? 'true' : 'false');
      b.setAttribute('aria-label', wplay.playing ? 'Pause video' : 'Play video');
    }
    if (sh) {
      sh.hidden = !has;
      sh.setAttribute('aria-label', wplay.playing ? 'Pause video' : 'Play video');
    }
  }
  function setPlaying(on) { wplay.playing = !!on; paintPlayBtn(); }

  function watchPlay() {
    if (!isOwner() || !wplay.kind) return;
    if (wplay.kind === 'youtube') ytCmd('playVideo');
    else if (wplay.kind === 'vimeo') postToFrame({ method: 'play' });
    else if (wplay.video) { var p = wplay.video.play(); if (p && p.catch) p.catch(function () {}); }
    setPlaying(true);
  }
  function watchPause() {
    if (!isOwner() || !wplay.kind) return;
    if (wplay.kind === 'youtube') ytCmd('pauseVideo');
    else if (wplay.kind === 'vimeo') postToFrame({ method: 'pause' });
    else if (wplay.video) { try { wplay.video.pause(); } catch (e) {} }
    setPlaying(false);
  }
  function toggleWatchPlay(e) {
    if (e) e.stopPropagation();
    if (!isOwner() || !wplay.kind) return;
    if (wplay.kind === 'file' && wplay.video) { if (wplay.video.paused) watchPlay(); else watchPause(); return; }
    if (wplay.playing) watchPause(); else watchPlay();
  }

  // ---- Round 6: blocked / unavailable video card ----
  function showWatchError(code) {
    if (!watchOverlay || !wplay.kind || wplay.blocked) return;
    wplay.blocked = true;
    watchOverlay.classList.add('sr-wt-blocked');
    var card = watchOverlay.querySelector('#sr-wt-err');
    var why = watchOverlay.querySelector('#sr-wt-err-why');
    var link = watchOverlay.querySelector('#sr-wt-err-link');
    if (why) why.textContent = watchErrorReason(wplay.kind, code);
    if (link) {
      link.textContent = watchErrorLinkLabel(wplay.kind);
      if (wplay.url) { link.href = wplay.url; link.hidden = false; } else link.hidden = true;
    }
    if (card) card.hidden = false;
    var shield = watchOverlay.querySelector('#sr-wt-shield');
    if (shield) shield.hidden = true;
    wplay.playing = false;
    scrub.cur = 0; scrub.dur = 0; scrub.dragging = false; scrub.holdUntil = 0;
    paintPlayBtn();
    paintCc();
    paintScrub();
  }
  function clearWatchError() {
    wplay.blocked = false;
    if (!watchOverlay) return;
    watchOverlay.classList.remove('sr-wt-blocked');
    var card = watchOverlay.querySelector('#sr-wt-err');
    if (card) card.hidden = true;
  }

  // Player -> page messages keep the Play/Pause label honest (YouTube onStateChange, Vimeo play/pause events).
  function onWatchPlayerMessage(e) {
    if (!watchOverlay || !watchOverlay.classList.contains('open') || !wplay.frame) return;
    if (e.source && wplay.frame.contentWindow && e.source !== wplay.frame.contentWindow) return;
    var origin = String(e.origin || '');
    var d = e.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (err) { return; } }
    if (!d || typeof d !== 'object') return;
    if (wplay.kind === 'youtube' && /(^|\.)youtube(-nocookie)?\.com$/.test(origin.replace(/^https?:\/\//, '').split(':')[0])) {
      if (d.event === 'onError') { showWatchError(d.info); return; }
      if (wplay.blocked) return;
      var st = null;
      if (d.event === 'onStateChange') st = d.info;
      else if (d.event === 'infoDelivery' && d.info && typeof d.info.playerState === 'number') st = d.info.playerState;
      if (d.info && typeof d.info === 'object' && (typeof d.info.currentTime === 'number' || typeof d.info.duration === 'number')) {
        onWatchTime(d.info.currentTime, d.info.duration);
      }
      if (d.event === 'onReady' || d.event === 'initialDelivery') { applyTvVolume(); applyWatchCc(); return; }
      if (st === 1 || st === 3) setPlaying(true);
      else if (st === 2 || st === 0 || st === 5) setPlaying(false);
    } else if (wplay.kind === 'vimeo' && /(^|\.)vimeo\.com$/.test(origin.replace(/^https?:\/\//, '').split(':')[0])) {
      if (d.event === 'error') { showWatchError(d.data && (d.data.name || d.data.method)); return; }
      if (wplay.blocked) return;
      if (d.event === 'ready') {
        ['play', 'pause', 'ended', 'playing', 'timeupdate', 'loaded', 'durationchange'].forEach(function (n) { postToFrame({ method: 'addEventListener', value: n }); });
        postToFrame({ method: 'getDuration' });
        applyTvVolume();
        applyWatchCc();
      } else if (d.event === 'play' || d.event === 'playing') setPlaying(true);
      else if (d.event === 'pause' || d.event === 'ended') setPlaying(false);
      if ((d.event === 'timeupdate' || d.event === 'playProgress') && d.data) onWatchTime(d.data.seconds, d.data.duration);
      else if (d.event === 'loaded' && d.data && typeof d.data.duration === 'number') onWatchTime(scrub.cur, d.data.duration);
      else if (d.method === 'getDuration' && typeof d.value === 'number') onWatchTime(scrub.cur, d.value);
    }
  }

  function onWatchShieldTap(e) {
    // Cinema mode with faded controls: the first tap only brings the controls back (does not pause).
    if (watchCinema && watchIdle) { if (e) e.stopPropagation(); wakeWatchCinema(); return; }
    toggleWatchPlay(e);
    if (watchCinema) wakeWatchCinema();
  }

  function setupWatchPlayer(kind, mediaEl) {
    wplay.kind = kind; wplay.playing = true; wplay.frame = null; wplay.video = null;
    if (kind === 'youtube' || kind === 'vimeo') {
      wplay.frame = mediaEl.querySelector('iframe');
      if (wplay.frame) {
        wplay.frame.addEventListener('load', function () {
          if (kind === 'youtube') ytListen();
          setTimeout(applyTvVolume, 400);
          setTimeout(applyTvVolume, 1500);
        });
      }
    } else if (kind === 'file') {
      wplay.video = mediaEl.querySelector('video');
      if (wplay.video) {
        wplay.video.controls = false;   // our Play/Pause + tap shield replace the native bar
        wplay.video.addEventListener('play', function () { setPlaying(true); });
        wplay.video.addEventListener('playing', function () { setPlaying(true); });
        wplay.video.addEventListener('pause', function () { setPlaying(false); });
        wplay.video.addEventListener('ended', function () { setPlaying(false); });
        var vEl = wplay.video;
        vEl.addEventListener('error', function () { if (wplay.video === vEl) showWatchError(vEl.error && vEl.error.code); });
        var readV = function () { if (wplay.video === vEl) onWatchTime(vEl.currentTime, vEl.duration); };
        ['loadedmetadata', 'durationchange', 'timeupdate', 'seeked'].forEach(function (n) { vEl.addEventListener(n, readV); });
        if (vEl.textTracks && vEl.textTracks.addEventListener) vEl.textTracks.addEventListener('addtrack', function () { if (wplay.video === vEl) applyWatchCc(); });
        readV();
        applyWatchCc();
        applyTvVolume();
      }
    }
    // Tap shield lives inside the media box, above the iframe/video, so taps on the TV glass never reach YouTube.
    var shield = watchOverlay.querySelector('#sr-wt-shield');
    if (shield && kind) { mediaEl.appendChild(shield); shield.onclick = onWatchShieldTap; }
    paintPlayBtn();
    paintCc();
    paintScrub();
  }
  function resetWatchPlayer() {
    var shield = watchOverlay && watchOverlay.querySelector('#sr-wt-shield');
    var scr = watchOverlay && watchOverlay.querySelector('.sr-wt-screen');
    if (shield && scr && shield.parentNode !== scr) scr.insertBefore(shield, scr.querySelector('.sr-wt-glass'));
    wplay.kind = null; wplay.frame = null; wplay.video = null; wplay.playing = true; wplay.url = null;
    clearWatchError();
    scrub.cur = 0; scrub.dur = 0; scrub.dragging = false; scrub.holdUntil = 0;
    paintCc();
    paintScrub();
  }

  // ---- Sound mixer ----
  function applyRainVolume() {
    var v = wambVolume();
    if (v > 0) rainVolLast = v;
    if (wamb.master && wamb.ctx) {
      try { wamb.master.gain.cancelScheduledValues(wamb.ctx.currentTime); wamb.master.gain.setTargetAtTime(wambGain(), wamb.ctx.currentTime, 0.02); }
      catch (e) { try { wamb.master.gain.value = wambGain(); } catch (e2) {} }
    }
    if (wamb.el) { try { wamb.el.volume = v; } catch (e) {} }
  }
  function paintSoundPanel() {
    if (!watchOverlay) return;
    var tv = Math.round(getTvVol() * 100), rn = Math.round(wambVolume() * 100);
    var tvS = watchOverlay.querySelector('#sr-wt-tv-vol'), rnS = watchOverlay.querySelector('#sr-wt-rain-vol');
    if (tvS && document.activeElement !== tvS) tvS.value = String(tv);
    if (tvS) { tvS.value = String(tv); tvS.setAttribute('aria-valuetext', tv + '%'); }
    if (rnS) { rnS.value = String(rn); rnS.setAttribute('aria-valuetext', rn + '%'); }
    var tvP = watchOverlay.querySelector('#sr-wt-tv-pct'), rnP = watchOverlay.querySelector('#sr-wt-rain-pct');
    if (tvP) tvP.textContent = tv + '%';
    if (rnP) rnP.textContent = rn + '%';
    var tvM = watchOverlay.querySelector('#sr-wt-tv-mute'), rnM = watchOverlay.querySelector('#sr-wt-rain-mute');
    if (tvM) { tvM.textContent = tv === 0 ? '\uD83D\uDD07' : '\uD83D\uDCFA'; tvM.setAttribute('aria-label', tv === 0 ? 'Unmute TV video' : 'Mute TV video'); tvM.setAttribute('aria-pressed', tv === 0 ? 'true' : 'false'); }
    if (rnM) { var rOff = rn === 0 || !wamb.on; rnM.textContent = rOff ? '\uD83D\uDD07' : '\uD83C\uDF27\uFE0F'; rnM.setAttribute('aria-label', rOff ? 'Turn rain and thunder on' : 'Mute rain and thunder'); rnM.setAttribute('aria-pressed', rOff ? 'true' : 'false'); }
  }
  function setSoundOpen(on) {
    if (!watchOverlay) return;
    soundOpen = !!on && isOwner();
    var p = watchOverlay.querySelector('#sr-wt-sound-panel'), b = watchOverlay.querySelector('#sr-wt-sound');
    if (p) p.hidden = !soundOpen;
    if (b) b.setAttribute('aria-expanded', soundOpen ? 'true' : 'false');
    if (soundOpen) paintSoundPanel();
  }
  function toggleSoundPanel(e) {
    if (e) e.stopPropagation();
    if (!isOwner()) return;
    setSoundOpen(!soundOpen);
  }
  function onRainSlider(val) {
    if (!isOwner()) return;
    var v = clamp01(val / 100, 0.35);
    put('xrs-cozy-live-vol', String(Math.round(v * 100) / 100));   // same saved ambiance volume as Study Zen
    applyRainVolume();
    if (v > 0 && !wamb.on && watchAmbOpen()) startWatchAmb();      // dragging up turns the rain on
    else if (v === 0 && wamb.on) { stopWatchAmb(false); wamb.on = false; paintWatchAmb(); }   // 0% turns it off
    paintSoundPanel();
  }
  function onTvSlider(val) { if (!isOwner()) return; setTvVol(val / 100, true); }
  function toggleTvMute() {
    if (!isOwner()) return;
    setTvVol(getTvVol() > 0 ? 0 : (tvVolLast || 0.8), true);
  }
  function toggleRainMute() {
    if (!isOwner()) return;
    if (wamb.on && wambVolume() > 0) {
      rainVolLast = wambVolume();
      stopWatchAmb(false); wamb.on = false; paintWatchAmb();
    } else {
      if (wambVolume() === 0) put('xrs-cozy-live-vol', String(rainVolLast || 0.35));
      applyRainVolume();
      if (!wamb.on) startWatchAmb();
    }
    paintSoundPanel();
  }

  // ---- Watch Room round 4: scrub / seek bar, closed captions, Hide all tabs (owner-only overlay) ----
  var scrub = { cur: 0, dur: 0, dragging: false, holdUntil: 0, holdTarget: 0, lastSeekSent: 0 };
  var ccOn = false;          // CC starts OFF every time Watch Room opens
  var tabsHidden = false;

  function fmtWatchTime(sec, unknown) {
    sec = parseFloat(sec);
    if (unknown || !isFinite(sec) || sec < 0) return unknown ? '--:--' : '0:00';
    sec = Math.floor(sec);
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s2 = sec % 60;
    var ss = (s2 < 10 ? '0' : '') + s2;
    if (h > 0) return h + ':' + (m < 10 ? '0' : '') + m + ':' + ss;
    return m + ':' + ss;
  }

  function paintScrub() {
    if (!watchOverlay) return;
    var wrap = watchOverlay.querySelector('#sr-wt-scrub-wrap');
    var inp = watchOverlay.querySelector('#sr-wt-scrub');
    var curEl = watchOverlay.querySelector('#sr-wt-cur');
    var durEl = watchOverlay.querySelector('#sr-wt-dur');
    if (!wrap || !inp) return;
    var has = !!wplay.kind && !wplay.blocked;
    wrap.hidden = !has;
    if (!has) {
      if (wplay.blocked) {   // blocked video: reset the seek bar to 0:00 / --:--
        inp.value = '0'; inp.disabled = true; inp.style.setProperty('--sr-wt-p', '0%');
        if (curEl) curEl.textContent = '0:00';
        if (durEl) durEl.textContent = '--:--';
      }
      return;
    }
    var dur = scrub.dur > 0 && isFinite(scrub.dur) ? scrub.dur : 0;
    var cur = Math.max(0, scrub.cur || 0);
    if (dur > 0 && cur > dur) cur = dur;
    inp.disabled = !(dur > 0);
    if (!scrub.dragging) {
      var v = dur > 0 ? Math.round(cur / dur * 1000) : 0;
      inp.value = String(v);
    }
    var shown = parseInt(inp.value, 10) / 1000;
    inp.style.setProperty('--sr-wt-p', (shown * 100).toFixed(2) + '%');
    if (curEl) curEl.textContent = fmtWatchTime(scrub.dragging && dur > 0 ? shown * dur : cur);
    if (durEl) durEl.textContent = dur > 0 ? fmtWatchTime(dur) : '--:--';
    inp.setAttribute('aria-valuetext', (curEl ? curEl.textContent : '') + ' of ' + (durEl ? durEl.textContent : ''));
  }

  function onWatchTime(cur, dur) {
    cur = parseFloat(cur); dur = parseFloat(dur);
    if (isFinite(dur) && dur > 0) scrub.dur = dur;
    if (isFinite(cur) && cur >= 0) {
      // Right after a seek, ignore stale reports until the player catches up to the new spot.
      if (scrub.holdUntil && Date.now() < scrub.holdUntil && Math.abs(cur - scrub.holdTarget) > 1.5) { paintScrub(); return; }
      scrub.holdUntil = 0;
      if (!scrub.dragging) scrub.cur = cur;
    }
    paintScrub();
  }

  function scrubTargetSec() {
    var inp = watchOverlay && watchOverlay.querySelector('#sr-wt-scrub');
    if (!inp || !(scrub.dur > 0)) return null;
    var frac = Math.min(1, Math.max(0, parseInt(inp.value, 10) / 1000));
    return frac * scrub.dur;
  }
  function seekWatchTo(sec) {
    if (!isOwner() || !wplay.kind || !isFinite(sec)) return;
    sec = Math.max(0, sec);
    if (scrub.dur > 0) sec = Math.min(sec, scrub.dur);
    scrub.cur = sec;
    scrub.holdTarget = sec;
    scrub.holdUntil = Date.now() + 1500;
    if (wplay.kind === 'youtube') ytCmd('seekTo', [sec, true]);
    else if (wplay.kind === 'vimeo') postToFrame({ method: 'setCurrentTime', value: sec });
    else if (wplay.kind === 'file' && wplay.video) { try { wplay.video.currentTime = sec; } catch (e) {} }
  }
  function wireWatchScrub(inp) {
    if (!inp) return;
    var startDrag = function () { scrub.dragging = true; };
    var endDrag = function (commit) {
      if (!scrub.dragging && !commit) return;
      var wasDragging = scrub.dragging;
      scrub.dragging = false;
      if (wasDragging || commit) {
        var t = scrubTargetSec();
        if (t != null) seekWatchTo(t);
      }
      paintScrub();
    };
    inp.addEventListener('pointerdown', startDrag);
    inp.addEventListener('touchstart', startDrag, { passive: true });
    inp.addEventListener('input', function () {
      paintScrub();   // live preview timestamp while dragging
      // Keyboard arrows / taps fire input without a drag end on some browsers: seek, throttled.
      var now = Date.now();
      if (!scrub.dragging || now - scrub.lastSeekSent > 250) { scrub.lastSeekSent = now; var t = scrubTargetSec(); if (t != null) seekWatchTo(t); }
    });
    inp.addEventListener('change', function () { endDrag(true); });
    inp.addEventListener('pointerup', function () { endDrag(false); });
    inp.addEventListener('pointercancel', function () { scrub.dragging = false; paintScrub(); });
    inp.addEventListener('touchend', function () { endDrag(false); });
    inp.addEventListener('click', function (e) { e.stopPropagation(); });
  }

  // ---- Closed captions ----
  function paintCc() {
    if (!watchOverlay) return;
    var b = watchOverlay.querySelector('#sr-wt-cc');
    if (!b) return;
    b.hidden = !wplay.kind || !!wplay.blocked;
    b.setAttribute('aria-pressed', ccOn ? 'true' : 'false');
    b.setAttribute('aria-label', ccOn ? 'Closed captions on' : 'Closed captions off');
  }
  function applyWatchCc() {
    if (!wplay.kind) return;
    if (wplay.kind === 'youtube') {
      if (ccOn) {
        ytCmd('loadModule', ['captions']);
        ytCmd('loadModule', ['cc']);
        ytCmd('setOption', ['captions', 'track', { languageCode: 'en' }]);
        ytCmd('setOption', ['cc', 'track', { languageCode: 'en' }]);
      } else {
        ytCmd('setOption', ['captions', 'track', {}]);
        ytCmd('setOption', ['cc', 'track', {}]);
        ytCmd('unloadModule', ['captions']);
        ytCmd('unloadModule', ['cc']);
      }
    } else if (wplay.kind === 'vimeo') {
      postToFrame(ccOn ? { method: 'enableTextTrack', value: 'en' } : { method: 'disableTextTrack' });
    } else if (wplay.kind === 'file' && wplay.video && wplay.video.textTracks) {
      var tt = wplay.video.textTracks;
      for (var i = 0; i < tt.length; i++) { try { tt[i].mode = ccOn ? 'showing' : 'hidden'; } catch (e) {} }
    }
  }
  function toggleWatchCc(e) {
    if (e) e.stopPropagation();
    if (!isOwner() || !wplay.kind) return;
    ccOn = !ccOn;
    applyWatchCc();
    paintCc();
  }

  // ---- Hide all tabs / Show tabs ----
  function setWatchTabsHidden(on) {
    if (!watchOverlay) return;
    tabsHidden = !!on && isOwner();
    if (tabsHidden && soundOpen) setSoundOpen(false);
    watchOverlay.classList.toggle('sr-wt-hidden-ui', tabsHidden);
    var show = watchOverlay.querySelector('#sr-wt-show');
    var hide = watchOverlay.querySelector('#sr-wt-hide');
    if (show) show.hidden = !tabsHidden;
    if (hide) hide.setAttribute('aria-pressed', tabsHidden ? 'true' : 'false');
    if (tabsHidden && show) { try { show.focus({ preventScroll: true }); } catch (e) {} }
    else if (!tabsHidden && on === false && hide && watchOverlay.classList.contains('open')) { try { hide.focus({ preventScroll: true }); } catch (e2) {} }
  }

  function openWatchTv(item, parsed) {
    if (!isOwner()) return;
    ensureWatchOverlay();
    watchCurrentItem = item;
    watchZoomed = false;
    ccOn = false;
    scrub.cur = 0; scrub.dur = 0; scrub.dragging = false; scrub.holdUntil = 0;
    setSoundOpen(false);
    setWatchTabsHidden(false);
    stopWatchAmb(true);   // rain sound always starts OFF; the owner taps ♪ Rain to turn it on
    var zoomBtn = watchOverlay.querySelector('#sr-wt-zoom');
    if (zoomBtn) zoomBtn.textContent = '🔍 Zoom TV';

    var stage = watchOverlay.querySelector('.sr-wt-stage');
    var bgVid = watchOverlay.querySelector('video.sr-wt-bg');
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (WATCH_SCENE.video && !reduce && !bgVid) {
      bgVid = document.createElement('video');
      bgVid.className = 'sr-wt-bg';
      bgVid.src = WATCH_SCENE.video;
      bgVid.muted = true; bgVid.loop = true; bgVid.playsInline = true; bgVid.autoplay = true;
      bgVid.setAttribute('muted', ''); bgVid.setAttribute('playsinline', ''); bgVid.setAttribute('webkit-playsinline', '');
      bgVid.onplaying = function () { bgVid.classList.add('on'); };
      stage.insertBefore(bgVid, watchOverlay.querySelector('.sr-wt-screen'));
    }
    if (WATCH_SCENE.video && bgVid && !reduce) {
      var vp = bgVid.play(); if (vp && vp.catch) vp.catch(function () {});
    }

    var titleEl = watchOverlay.querySelector('#sr-wt-title');
    var extLink = watchOverlay.querySelector('#sr-wt-ext');
    var mediaEl = watchOverlay.querySelector('.sr-wt-media');
    resetWatchPlayer();
    mediaEl.innerHTML = '';
    var playKind = null;
    var playUrl = null;

    if (item && parsed && parsed.ok && parsed.embeddable) {
      var label = item.title || parsed.defaultTitle || 'Study video';
      titleEl.textContent = '📺 ' + label;
      extLink.href = parsed.url;
      extLink.hidden = false;
      playUrl = parsed.url;
      if (parsed.kind === 'youtube' || parsed.kind === 'vimeo') {
        var iframe = document.createElement('iframe');
        iframe.src = parsed.embedUrl;
        iframe.title = label;
        iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
        iframe.setAttribute('allowfullscreen', '');
        iframe.setAttribute('playsinline', '');
        iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        mediaEl.appendChild(iframe);
        playKind = parsed.kind;
      } else if (parsed.kind === 'file') {
        var vid = document.createElement('video');
        vid.src = parsed.embedUrl;
        vid.controls = false;
        vid.autoplay = true;
        vid.playsInline = true;
        vid.setAttribute('playsinline', '');
        vid.setAttribute('webkit-playsinline', '');
        mediaEl.appendChild(vid);
        playKind = 'file';
      }
      setupWatchPlayer(playKind, mediaEl);
      wplay.url = playUrl;
    } else {
      titleEl.textContent = '📺 90\'s TV Room';
      extLink.hidden = true;
      var empty = document.createElement('div');
      empty.className = 'sr-wt-empty';
      empty.textContent = 'Save a YouTube link in Watch Room to play it here.';
      mediaEl.appendChild(empty);
      paintPlayBtn();
    }

    lockWatchPageScroll();
    watchOverlay.classList.add('open');
    watchOverlay.setAttribute('aria-hidden', 'false');
    layoutWatchTv();
    watchOverlay.querySelector('#sr-wt-close').focus({ preventScroll: true });
  }

  window.XRSStudyRoom = {
    isOwner: isOwner,
    isSignedIn: isSignedIn,
    getStudyRoomAccess: getStudyRoomAccess,
    resolveRoom: resolveRoom,
    syncNav: syncNav,
    render: function () { build(); paint(); return true; },
    closePreview: closePreview,
    closeWatchTv: closeWatchTv,
    _watchAmbInfo: function () { return { on: wamb.on, live: wambLive(), ctxState: wamb.ctx ? wamb.ctx.state : null, hasSrc: !!wamb.src, hasEl: !!wamb.el, elPaused: wamb.el ? !!wamb.el.paused : null, fallbackOnly: wamb.fallbackOnly, hiddenPaused: wamb.hiddenPaused }; },
    _watchUiInfo: function () { return { ccOn: ccOn, tabsHidden: tabsHidden, scrubCur: scrub.cur, scrubDur: scrub.dur, dragging: scrub.dragging }; },
    _watchPlayerInfo: function () { return { kind: wplay.kind, playing: wplay.playing, tvVol: getTvVol(), rainVol: wambVolume(), soundOpen: soundOpen, masterGain: wamb.master ? wamb.master.gain.value : null, elVol: wamb.el ? wamb.el.volume : null, videoVol: wplay.video ? wplay.video.volume : null, videoMuted: wplay.video ? wplay.video.muted : null, videoPaused: wplay.video ? wplay.video.paused : null }; },
    _watchLayoutInfo: function () { return { land: watchLand, cinema: watchCinema, zoomed: watchZoomed, idle: watchIdle }; },
    currentRoom: currentRoom,
    parseWatchUrl: parseWatchUrl,
    WATCH_LINKS_KEY: WATCH_LINKS_KEY
  };
  if (window.XRS && XRS.on) XRS.on(function () { syncNav(); if (view && !view.classList.contains('hidden')) { build(); paint(); } });
  syncNav();
})();
