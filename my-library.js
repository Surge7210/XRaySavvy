/* XRaySavvy "My Library" (owner-only preview of the My Decks tab): a standing-spine bookshelf with custom shelves.
 * - Only the owner account (same public, non-secret OWNER_ID that auth.js / bookshelf.js / admin.html use) sees it.
 *   Everyone else (students, signed out) keeps the classic "My Decks" tab and renderDecks() list, untouched.
 * - Decks are never changed by this file. Shelves and which deck sits on which shelf live in localStorage
 *   (xraysavvy.library.v1), so nothing new goes to Supabase, the deck export, or other devices.
 * - Every deck action runs through window.LibDeckActions (defined in upload.html next to paintDeckRow), so the sheet
 *   uses the exact same handlers as the classic deck row buttons; "More options" shows the classic row itself.
 * Pure helpers (shelf state, grouping, search, spine look) are unit-tested in tests/my-library.test.js. */
(function (root) {
  'use strict';
  var OWNER_ID = 'd08e9b9c-3e14-45f5-8ad0-44df864ff0ee'; // same public id as auth.js / bookshelf.js; only hides/shows UI
  var STATE_KEY = 'xraysavvy.library.v1', VIEW_KEY = 'xraysavvy.library.view';
  var GENERAL = 'general', SHARED = 'shared', NAME_MAX = 30;
  var KINDS = ['navy', 'slate', 'amber', 'teal', 'burg', 'plum', 'char', 'forest'];
  var SHELF_DOTS = ['#1d9bf0', '#00ba7c', '#b07cff', '#ffb547', '#ff6b8a', '#4dd0e1', '#c0ca33', '#ff8a65'];

  // ---------- pure helpers (no DOM) ----------
  function hash(s) { s = String(s == null ? '' : s); var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function cleanName(n) { return String(n == null ? '' : n).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX); }
  function normalizeState(raw) {
    var s = raw && typeof raw === 'object' ? raw : {};
    var shelves = Array.isArray(s.shelves) ? s.shelves.filter(function (x) { return x && typeof x.id === 'string' && x.id && x.id !== GENERAL && x.id !== SHARED && cleanName(x.name); })
      .map(function (x) { return { id: x.id, name: cleanName(x.name) }; }) : [];
    var seen = {}; shelves = shelves.filter(function (x) { if (seen[x.id]) return false; seen[x.id] = 1; return true; });
    var assign = {}, a = s.assign && typeof s.assign === 'object' ? s.assign : {};
    Object.keys(a).forEach(function (k) { if (typeof a[k] === 'string') assign[k] = a[k]; });
    // Shelf order (custom shelves + the two built-in ones). Older saves have no order: keep the old layout
    // (custom shelves, then Shared with me, then General). Shelves missing from a saved order are appended in that layout.
    var ids = shelves.map(function (x) { return x.id; }).concat([SHARED, GENERAL]);
    var order = Array.isArray(s.order) ? s.order.filter(function (id, i, arr) { return typeof id === 'string' && ids.indexOf(id) >= 0 && arr.indexOf(id) === i; }) : [];
    ids.forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); });
    return { v: 1, shelves: shelves, assign: assign, order: order };
  }
  function syncOrder(state) {
    var ids = state.shelves.map(function (x) { return x.id; }).concat([SHARED, GENERAL]);
    state.order = (state.order || []).filter(function (id) { return ids.indexOf(id) >= 0; });
    ids.forEach(function (id) { if (state.order.indexOf(id) < 0) state.order.push(id); });
    return state.order;
  }
  // Visible shelves in display order (what the owner sees right now), used by Move up / Move down.
  function visibleIds(state, decks, q) { return group(state, decks, q).map(function (s) { return s.id; }); }
  // Move a shelf one step up (-1) or down (+1) among the visible shelves; hidden shelves keep their place.
  function moveShelf(state, id, dir, visible) {
    syncOrder(state);
    var vis = visible || state.order, i = vis.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= vis.length) return false;
    var a = state.order.indexOf(id), b = state.order.indexOf(vis[j]);
    if (a < 0 || b < 0) return false;
    state.order[a] = vis[j]; state.order[b] = id; return true;
  }
  function sortShelvesAZ(state) {
    syncOrder(state);
    state.order = state.order.slice().sort(function (a, b) { return shelfName(state, a).localeCompare(shelfName(state, b), undefined, { sensitivity: 'base', numeric: true }); });
    return state.order;
  }
  function shelfExists(state, id) { return id === GENERAL || id === SHARED || state.shelves.some(function (x) { return x.id === id; }); }
  function defaultShelfOf(d) { return d && d.sourceShareId ? SHARED : GENERAL; }
  function shelfOf(state, d) { var id = state.assign[d.id]; return id && shelfExists(state, id) ? id : defaultShelfOf(d); }
  function shelfName(state, id) {
    if (id === GENERAL) return 'General'; if (id === SHARED) return 'Shared with me';
    var x = state.shelves.find(function (s) { return s.id === id; }); return x ? x.name : 'General';
  }
  function nameTaken(state, name, exceptId) {
    var n = cleanName(name).toLowerCase();
    return n === 'general' || n === 'shared with me' || state.shelves.some(function (s) { return s.id !== exceptId && s.name.toLowerCase() === n; });
  }
  function addShelf(state, name, id) {
    var nm = cleanName(name); if (!nm) throw new Error('Give the shelf a name.');
    if (nameTaken(state, nm)) throw new Error('There is already a shelf called "' + nm + '".');
    var sh = { id: id || ('s' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)), name: nm };
    state.shelves.push(sh); syncOrder(state); return sh;
  }
  function renameShelf(state, id, name) {
    var sh = state.shelves.find(function (s) { return s.id === id; }); if (!sh) throw new Error('Only your own shelves can be renamed.');
    var nm = cleanName(name); if (!nm) throw new Error('Give the shelf a name.');
    if (nameTaken(state, nm, id)) throw new Error('There is already a shelf called "' + nm + '".');
    sh.name = nm; return sh;
  }
  // Deleting a shelf never deletes decks: its decks go back to where they started (General, or Shared with me).
  function deleteShelf(state, id) {
    var i = state.shelves.findIndex(function (s) { return s.id === id; }); if (i < 0) return 0;
    state.shelves.splice(i, 1); syncOrder(state); var moved = 0;
    Object.keys(state.assign).forEach(function (k) { if (state.assign[k] === id) { delete state.assign[k]; moved++; } });
    return moved;
  }
  function moveDeck(state, deck, id) {
    if (!shelfExists(state, id)) throw new Error('That shelf no longer exists.');
    if (id === defaultShelfOf(deck)) delete state.assign[deck.id]; else state.assign[deck.id] = id;
  }
  function forgetMissing(state, decks) {
    var ids = {}; decks.forEach(function (d) { ids[d.id] = 1; });
    Object.keys(state.assign).forEach(function (k) { if (!ids[k]) delete state.assign[k]; });
  }
  function matches(d, q) {
    q = String(q || '').trim().toLowerCase(); if (!q) return true;
    var hay = [d.name, d.sourceTitle, d.source && d.source.fileName].filter(Boolean).join(' ').toLowerCase();
    return q.split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; });
  }
  // Shelves in display order (your shelves, then Shared with me, then General), each with its decks (store order kept).
  function group(state, decks, q) {
    var custom = {}; state.shelves.forEach(function (s) { custom[s.id] = s; });
    var order = syncOrder(state).map(function (id) {
      if (custom[id]) return { id: id, name: custom[id].name, custom: true };
      return { id: id, name: id === SHARED ? 'Shared with me' : 'General', custom: false };
    });
    var by = {}; order.forEach(function (s) { s.decks = []; s.total = 0; by[s.id] = s; });
    decks.forEach(function (d) { var s = by[shelfOf(state, d)]; s.total++; if (matches(d, q)) s.decks.push(d); });
    return order.filter(function (s) {
      if (q) return s.decks.length > 0;
      if (s.custom) return true;                       // your empty shelves stay so you can fill them
      if (s.id === SHARED) return s.total > 0;
      return s.total > 0 || order.every(function (o) { return o.id === GENERAL || o.total === 0 && !o.custom; });
    }).map(function (s, i) { s.dot = SHELF_DOTS[i % SHELF_DOTS.length]; return s; });
  }
  function qCount(d) { return d && Array.isArray(d.questions) ? d.questions.length : 0; }
  function badge(d) {
    var n = qCount(d); if (n) return n + 'Q';
    if (d && d.mode === 'learn') return 'LRN';
    var k = d && d.source && (d.source.kind || ''); return k ? String(k).toUpperCase().slice(0, 4) : '0Q';
  }
  // Stable look per deck id: color family, width and height never change between visits.
  function spineLook(d) {
    var h = hash(d && d.id), len = String(d && d.name || '').length;
    return { kind: KINDS[h % KINDS.length], w: 40 + ((h >>> 3) % 9) + Math.min(6, Math.floor(len / 14)) + (len > 42 ? 4 : 0), h: 134 + ((h >>> 7) % 19) };
  }
  // Spine title style, decided only from the title length and the spine size (no DOM measuring, no character chopping).
  // The title box is (spine height - top padding - count badge area) long and (spine width - side padding) wide; 2 lines fit
  // across every spine, 3 on the wider ones.
  var measureCtx = null;
  function textWidth(t, fs) {
    try {
      if (!measureCtx && typeof document !== 'undefined') measureCtx = document.createElement('canvas').getContext('2d');
      if (measureCtx) { measureCtx.font = '650 ' + fs + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'; return measureCtx.measureText(t).width * 1.18; }   // +18%: conservative for iOS SF Pro
    } catch (e) { }
    return t.length * fs * 0.68;
  }
  // Pieces a line can break between: words split on spaces, and also after _ - . (the spine shows <wbr> there), so
  // "Physics_Module_3_Review" wraps like "Physics_ Module_ 3_ Review" instead of staying one unbreakable line.
  function breakPieces(text) {
    var out = [];
    String(text).trim().split(/\s+/).filter(Boolean).forEach(function (w) { (w.match(/[^_\-.]*[_\-.]|[^_\-.]+/g) || [w]).forEach(function (p) { out.push(p); }); });
    return out;
  }
  // Greedy word wrap like the browser: returns the number of lines. A piece wider than the line is broken by the browser
  // (overflow-wrap: break-word), so it counts as the lines it needs, estimated generously.
  function wrapLines(text, fs, len) {
    var words = breakPieces(text), lines = 1, cur = 0, space = textWidth(' ', fs);
    for (var i = 0; i < words.length; i++) {
      var ww = textWidth(words[i], fs);
      if (ww > len) { if (cur > 0) lines++; lines += Math.ceil(ww / len) - 1; cur = ww - (Math.ceil(ww / len) - 1) * len; continue; }
      if (cur === 0) cur = ww; else if (cur + space + ww <= len) cur += space + ww; else { lines++; cur = ww; }
    }
    return lines;
  }
  // Spine title style from the title text and the spine size. Tries the size for the title length first, then smaller sizes
  // (down to 7.5px) and 2 -> 3 -> 4 lines (as many as fit across the spine), until the whole title fits. Never chops the text.
  function titleFit(name, lk) {
    var t = String(name == null ? 'Untitled' : name).trim() || 'Untitled', len = t.length;
    var start = len <= 16 ? 11.5 : len <= 28 ? 10.5 : len <= 42 ? 9.5 : 8.8;
    // .ttl inner height = spine height - 12px top padding - 4px gap - count badge (~15.5px) - 6px badge margin - 7px bottom padding = h - 44.5.
    // The rotated box is 12px shorter than that, so it keeps >= 6px clear at each end; its 3px side padding plus 6px more leave
    // >= 6px between the text and each end of the box (the top/bottom of the spine).
    var ttlH = lk.h - 44.5, tl = ttlH - 12, tw = lk.w - 6;
    var avail = tl - 6 - 6;
    var maxLines = Math.max(2, Math.min(5, Math.floor((tw + 0.5) / (1.15 * 6.5))));
    var sizes = []; for (var fs = start; fs >= 6.5 - 0.01; fs -= 0.5) sizes.push(Math.round(fs * 10) / 10);
    for (var L = 2; L <= maxLines; L++) {
      for (var k = 0; k < sizes.length; k++) {
        var f = sizes[k];
        if (L * 1.15 * f > tw + 0.5) continue;           // that many lines would not fit across the spine
        if (wrapLines(t, f, avail) <= L) return { fs: f, lines: L, tl: tl, tw: tw };
      }
    }
    return { fs: 6.5, lines: maxLines, tl: tl, tw: tw };   // extreme titles only: CSS line clamp ends the last line with an ellipsis
  }
  var api = { OWNER_ID: OWNER_ID, GENERAL: GENERAL, SHARED: SHARED, normalizeState: normalizeState, shelfOf: shelfOf, shelfName: shelfName,
    addShelf: addShelf, renameShelf: renameShelf, deleteShelf: deleteShelf, moveDeck: moveDeck, forgetMissing: forgetMissing,
    matches: matches, group: group, badge: badge, spineLook: spineLook, titleFit: titleFit, wrapLines: wrapLines, breakPieces: breakPieces, moveShelf: moveShelf, sortShelvesAZ: sortShelvesAZ, syncOrder: syncOrder, visibleIds: visibleIds, hash: hash };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---------- browser ----------
  var doc = root.document;
  function isOwner() { return !!(root.XRS && root.XRS.user && root.XRS.user.id === OWNER_ID); }
  function lsGet(k) { try { return root.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { root.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function loadState() { try { return normalizeState(JSON.parse(lsGet(STATE_KEY) || 'null')); } catch (e) { return normalizeState(null); } }
  function saveState(s) { if (!lsSet(STATE_KEY, JSON.stringify(s))) alert('Could not save your shelves (this browser\'s storage is full).'); }
  function h(tag, attrs) {
    var e = doc.createElement(tag), a = attrs || {};
    Object.keys(a).forEach(function (k) {
      if (a[k] == null || a[k] === false) return;
      if (k === 'class') e.className = a[k]; else if (k === 'style') e.style.cssText = a[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), a[k]); else e.setAttribute(k, a[k]);
    });
    for (var i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c == null || c === false) continue; if (Array.isArray(c)) c.forEach(function (x) { if (x != null) e.append(x); }); else e.append(c); }
    return e;
  }
  function svg(paths, cls) { var w = doc.createElement('span'); w.className = cls || ''; w.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>'; return w; }
  var ICONS = {
    review: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
    move: '<path d="M3 7h18M3 12h18M3 17h18"/><path d="M17 4l3 3-3 3"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>',
    rename: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    del: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>'
  };
  var ICON_IMG = './logo-preview/xraysavvy-app-icon-rounded.png?v=20261211c';
  var SUCC = '<svg class="ml-prop ml-succ" viewBox="0 0 40 56" aria-hidden="true"><ellipse cx="20" cy="55" rx="14" ry="1.6" fill="rgba(0,0,0,.45)"/>' +
    '<path d="M20 36 C14 30 12 22 15 14 C18 20 19 28 20 36Z" fill="#56b07e"/><path d="M20 36 C26 30 28 22 25 14 C22 20 21 28 20 36Z" fill="#4fa876"/>' +
    '<path d="M20 36 C12 34 6 28 6 21 C12 23 17 29 20 36Z" fill="#3c9466"/><path d="M20 36 C28 34 34 28 34 21 C28 23 23 29 20 36Z" fill="#6cc08c"/>' +
    '<path d="M20 36 C17 28 18 18 20 8 C22 18 23 28 20 36Z" fill="#8fdca8"/><path d="M20 36 C10 36 4 33 3 29 C9 28 15 31 20 36Z" fill="#357f59"/>' +
    '<path d="M20 36 C30 36 36 33 37 29 C31 28 25 31 20 36Z" fill="#5cb37f"/><path d="M9 38 H31 L29 54 Q29 55 28 55 H12 Q11 55 11 54Z" fill="#a8744a"/>' +
    '<rect x="7.5" y="36" width="25" height="4.5" rx="1.5" fill="#d09a6a"/><rect x="7.5" y="36" width="25" height="1.4" rx=".7" fill="#e6b98a"/></svg>';

  var CSS = [
    '#screen-decks.ml-on > .card{display:none}',
    '.ml-lib{position:relative;border-radius:16px;border:1px solid #2a3544;overflow:hidden;padding:10px 12px 8px;margin-bottom:0.4rem;',
    ' background:repeating-linear-gradient(90deg,rgba(255,255,255,.018) 0 1px,rgba(0,0,0,0) 1px 23px,rgba(0,0,0,.10) 23px 24px,rgba(0,0,0,0) 24px 47px),repeating-linear-gradient(90deg,rgba(120,90,60,.035) 0 2px,rgba(0,0,0,0) 2px 11px),radial-gradient(120% 60% at 50% 0%,#1a2534 0%,#121a26 45%,#0c1118 100%);',
    ' box-shadow:inset 0 1px 0 rgba(255,255,255,.05),0 10px 30px rgba(0,0,0,.35)}',
    '.ml-head{display:flex;align-items:center;gap:6px;margin:0 2px 8px;flex-wrap:wrap}',
    '.ml-head h2{margin:0;font-size:1.08rem;white-space:nowrap}',
    '.ml-head .ml-cnt{color:#9aa7b4;font-size:.76rem;white-space:nowrap}',
    '.ml-grow{flex:1}',
    '.ml-vt{display:flex;flex:none;padding:2px;border-radius:999px;background:rgba(8,12,18,.62);border:1px solid rgba(150,170,195,.22)}',
    '.ml-vt button{font:inherit;font-size:.72rem;font-weight:700;color:#9aa7b4;padding:.34rem .5rem;border-radius:999px;white-space:nowrap;line-height:1.2;background:none;border:none;cursor:pointer;min-height:30px}',
    '.ml-vt button[aria-pressed="true"]{background:#23344a;color:#fff;box-shadow:inset 0 0 0 1px rgba(125,170,220,.35)}',
    '.ml-new{flex:none;font:inherit;font-size:.72rem;font-weight:700;color:#8ecdf7;border:1px dashed rgba(125,190,240,.45);border-radius:999px;padding:.34rem .55rem;white-space:nowrap;line-height:1.2;background:rgba(29,155,240,.07);cursor:pointer;min-height:30px}',
    '.ml-tools{display:flex;align-items:center;gap:6px;margin-bottom:9px}',
    '.ml-search{position:relative;flex:1 1 auto;min-width:0}',
    '.ml-tools .ml-new{min-height:40px;padding:.4rem .7rem;font-size:.78rem}',
    '.ml-search input{width:100%;box-sizing:border-box;margin:0;padding:.55rem 2.4rem .55rem 2rem;font-size:16px;border-radius:10px;background:rgba(8,12,18,.62);border:1px solid rgba(150,170,195,.22);color:var(--text);font-family:inherit}',
    '.ml-search input::placeholder{color:#8b98a5}',
    '.ml-search::before{content:"";position:absolute;left:.75rem;top:50%;width:10px;height:10px;border:2px solid #8b98a5;border-radius:50%;transform:translateY(-62%);pointer-events:none}',
    '.ml-search::after{content:"";position:absolute;left:1.45rem;top:58%;width:6px;height:2px;background:#8b98a5;transform:rotate(45deg);pointer-events:none}',
    '.ml-search input::-webkit-search-cancel-button,.ml-search input::-webkit-search-decoration{-webkit-appearance:none;appearance:none;display:none}',
    '.ml-clear{position:absolute;right:3px;top:50%;transform:translateY(-50%);width:36px;height:36px;border:none;border-radius:50%;background:none;padding:0;display:flex;align-items:center;justify-content:center;cursor:pointer;-webkit-tap-highlight-color:transparent;z-index:2}',
    '.ml-clear[hidden]{display:none}',
    '.ml-clear span{width:20px;height:20px;border-radius:50%;background:rgba(150,170,195,.28);color:#e7e9ea;font-size:12px;line-height:20px;text-align:center;display:block}',
    '.ml-clear:focus-visible{outline:2px solid #7cc4fa;outline-offset:-4px}',
    '.ml-shelf{position:relative}',
    '.ml-bay{position:relative;height:166px;display:flex;align-items:flex-end;padding:0 8px 0 10px;overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;scrollbar-width:none;overscroll-behavior-x:contain}',
    '.ml-bay::-webkit-scrollbar{display:none}',
    '.ml-bay.ml-fade-r{-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 26px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 26px),transparent)}',
    '.ml-bay.ml-fade-l.ml-fade-r{-webkit-mask-image:linear-gradient(90deg,transparent,#000 22px,#000 calc(100% - 26px),transparent);mask-image:linear-gradient(90deg,transparent,#000 22px,#000 calc(100% - 26px),transparent)}',
    '.ml-bay.ml-fade-l:not(.ml-fade-r){-webkit-mask-image:linear-gradient(90deg,transparent,#000 22px);mask-image:linear-gradient(90deg,transparent,#000 22px)}',
    '.ml-books{display:flex;align-items:flex-end;gap:3px;height:100%;flex:none}',
    '.ml-empty{align-self:center;color:#7f8c99;font-size:.78rem;padding:0 4px 30px;white-space:normal}',
    '.ml-sp{-webkit-text-size-adjust:100%;text-size-adjust:100%;position:relative;flex:none;width:var(--w);height:var(--h);border-radius:4px 4px 2px 2px;border:none;margin:0;font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;',
    ' background:linear-gradient(90deg,rgba(0,0,0,.42) 0%,rgba(255,255,255,.16) 9%,rgba(255,255,255,.04) 22%,rgba(0,0,0,0) 55%,rgba(0,0,0,.18) 86%,rgba(0,0,0,.45) 100%),linear-gradient(180deg,var(--c1) 0%,var(--c2) 100%);',
    ' box-shadow:0 2px 3px rgba(0,0,0,.35),2px 0 6px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.22);display:flex;flex-direction:column;align-items:center;padding:12px 0 7px;color:#fff;transition:transform .18s ease,box-shadow .18s ease}',
    '.ml-sp::before,.ml-sp::after{content:"";position:absolute;left:4px;right:4px;height:1.5px;background:var(--g);opacity:.8;border-radius:1px}',
    '.ml-sp::before{top:5.5px;box-shadow:0 3px 0 -.25px var(--g)}',
    '.ml-sp::after{bottom:5px;box-shadow:0 -3px 0 -.25px var(--g)}',
    '.ml-sp:focus-visible{outline:2px solid #7cc4fa;outline-offset:2px}',
    '.ml-ttl{position:relative;flex:1 1 auto;min-height:0;align-self:stretch;overflow:hidden;margin:0 0 4px}',
    /* Normal horizontal text in a box as long as the title area is tall, rotated 90deg clockwise (reads top to bottom, like vertical-rl).
       No writing-mode, so iOS Safari's vertical-text sizing bugs cannot blank or chop titles. The box size comes from the spine's own pixel size. */
    '.ml-ttl span{position:absolute;left:50%;top:50%;box-sizing:border-box;width:var(--tl,96px);max-height:var(--tw,34px);transform:translate(-50%,-50%) rotate(90deg);padding:0 3px;',
    ' display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:var(--ln,2);overflow:hidden;text-align:center;white-space:normal;overflow-wrap:break-word;word-break:normal;',
    ' font-weight:650;font-size:var(--fs,11px);letter-spacing:.01em;line-height:1.15;color:#fbf8f1;text-shadow:0 1px 1px rgba(0,0,0,.55)}',
    '.ml-sp .ml-q{flex:none;font-size:9px;font-weight:800;letter-spacing:.03em;line-height:1;padding:2.5px 4px 2px;border-radius:999px;background:rgba(0,0,0,.32);color:#fff;border:1px solid rgba(255,255,255,.22);margin-bottom:6px;white-space:nowrap}',
    '.ml-sp.ml-pulled{transform:translateY(-9px);box-shadow:0 0 0 2px #7cc4fa,0 10px 18px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.22)}',
    '.k-navy{--c1:#25406e;--c2:#172a4c;--g:#d9b56c}.k-slate{--c1:#3d6d99;--c2:#2a4f75;--g:#e6d3a3}.k-amber{--c1:#c98a36;--c2:#9d6622;--g:#fff0cf}.k-teal{--c1:#1f7068;--c2:#124b46;--g:#e3c98c}',
    '.k-burg{--c1:#8e3142;--c2:#63202e;--g:#e8c98a}.k-plum{--c1:#6b4a86;--c2:#4a315f;--g:#e3c98c}.k-char{--c1:#3b434d;--c2:#262c34;--g:#c9a45e}.k-forest{--c1:#3c6a45;--c2:#274a30;--g:#e3c98c}',
    '.ml-plank{position:relative;height:21px;margin:0 -2px;border-radius:2px 2px 3px 3px;',
    ' background:linear-gradient(180deg,rgba(255,238,205,.75) 0%,rgba(255,230,190,.25) 16%,rgba(255,236,200,0) 24%),repeating-linear-gradient(90deg,rgba(90,50,20,.10) 0 1px,rgba(0,0,0,0) 1px 17px,rgba(255,220,170,.08) 17px 19px,rgba(0,0,0,0) 19px 38px),linear-gradient(180deg,#d29a5e 0%,#c08850 18%,#a06c39 30%,#8a5a2c 70%,#6a431f 100%);',
    ' box-shadow:0 8px 14px rgba(0,0,0,.55),0 2px 3px rgba(0,0,0,.5),inset 0 -1px 0 rgba(0,0,0,.4)}',
    '.ml-plank::before{content:"";position:absolute;left:0;right:0;top:4px;height:1px;background:rgba(70,38,12,.35)}',
    '.ml-plate{position:absolute;right:10px;top:50%;transform:translateY(-40%);display:flex;align-items:center;gap:6px;max-width:calc(100% - 24px);white-space:nowrap;z-index:2;padding:3px 9px 3px 8px;border-radius:999px;background:rgba(20,12,6,.62);border:1px solid rgba(255,225,180,.22);box-shadow:0 2px 6px rgba(0,0,0,.3);font:inherit;font-size:.72rem;font-weight:800;letter-spacing:.09em;text-transform:uppercase;color:#d7dee6}',
    'button.ml-plate{cursor:pointer;-webkit-tap-highlight-color:transparent}',
    '.ml-plate-list{font-size:.72rem}',
    '.ml-plate .ml-grip{flex:none;font-size:.8rem;line-height:1;color:#c9b48f;opacity:.85;margin-left:1px;letter-spacing:0}',
    '.ml-so-head{padding-right:30px}',
    '.ml-cta .ml-mv{background:#223044;color:#e7e9ea;border:1px solid #3a4a5e;display:flex;align-items:center;justify-content:center;gap:6px}',
    '.ml-cta .ml-mv span{font-size:1.1rem;line-height:1}',
    '.ml-cta .ml-mv:disabled{opacity:.35}',
    '.ml-sort{display:block;width:100%;margin-top:8px;min-height:44px;border-radius:12px;font:inherit;font-size:.92rem;font-weight:700;background:rgba(29,155,240,.10);color:#8ecdf7;border:1px dashed rgba(125,190,240,.45);cursor:pointer}',
    '.ml-so-order{margin-top:12px;padding-top:8px;border-top:1px solid rgba(160,185,215,.14)}',
    '.ml-so-row{display:flex;align-items:center;gap:8px;padding:.42rem .5rem;border-radius:9px;font-size:.86rem;color:#c9d3dd}',
    '.ml-so-row.cur{background:#1b2a3d;color:#fff;font-weight:700}',
    '.ml-so-row .ml-dot{width:8px;height:8px;border-radius:50%;background:var(--c);flex:none}',
    '.ml-so-row .ml-so-i{width:1.1rem;color:#7f8c99;font-size:.76rem;text-align:right}',
    '.ml-so-row .ml-so-nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.ml-so-row .ml-n{color:#8e9ba8;font-size:.76rem}',
    '.ml-so-manage{display:flex;gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid rgba(160,185,215,.14)}',
    '.ml-so-manage button{flex:1 1 0;min-height:44px;border-radius:10px;font:inherit;font-size:.88rem;font-weight:650;color:var(--text);background:#1b2636;border:1px solid #2e3d52;cursor:pointer}',
    '.ml-so-manage button.ml-del{color:#ff8a92;border-color:#4a2a30;background:#2a1c22}',
    '.ml-plate .ml-nm{overflow:hidden;text-overflow:ellipsis;min-width:0}',
    '.ml-plate .ml-dot{flex:none;width:7px;height:7px;border-radius:50%;background:var(--c);box-shadow:0 0 8px var(--c)}',
    '.ml-plate .ml-n{flex:none;font-weight:600;letter-spacing:.02em;text-transform:none;color:#8e9ba8;font-size:.7rem}',
    '.ml-brk{position:relative;height:13px}',
    '.ml-brk i{position:absolute;top:0;width:11px;height:9px;background:linear-gradient(90deg,#05070a,#2c323a 50%,#05070a);border-radius:0 0 2px 2px;box-shadow:0 0 0 1px rgba(255,255,255,.05),0 2px 3px rgba(0,0,0,.5)}',
    '.ml-brk i.l{left:34px}.ml-brk i.r{right:34px}',
    '.ml-prop{flex:none;align-self:flex-end;position:relative;margin-left:auto;padding-left:8px}',
    '.ml-succ{width:40px;height:56px;margin-right:2px;box-sizing:content-box}',
    '.ml-frame{width:40px;height:52px;margin-right:4px;filter:drop-shadow(0 3px 3px rgba(0,0,0,.5))}',
    '.ml-frame > div{position:absolute;inset:0;left:8px;border-radius:3px;background:linear-gradient(135deg,#d8b27a,#9a7040 60%,#c79d66);padding:2.5px;box-shadow:inset 0 0 0 1px rgba(0,0,0,.35)}',
    '.ml-frame > div > div{width:100%;height:100%;box-sizing:border-box;background:#efe6d2;padding:3px;border-radius:1.5px}',
    '.ml-frame img{width:100%;height:100%;object-fit:cover;display:block;border-radius:1px}',
    '.ml-none{color:#9aa7b4;text-align:center;padding:1.4rem .5rem;font-size:.9rem}',
    '.ml-list .deck{border-top:1px solid rgba(150,170,195,.16)}',
    '.ml-list .deck-group{margin:.6rem 0 .2rem;display:flex;align-items:center;gap:6px}',
    '.ml-foot{text-align:center;margin:.5rem 0 0;font-size:.78rem;color:var(--muted)}',
    '.ml-foot button{font:inherit;color:var(--muted);text-decoration:underline;background:none;border:none;padding:.35rem .2rem;cursor:pointer}',
    '.ml-foot #deckWhere{margin:.15rem 0 0!important}',
    '.ml-foot #syncBar{justify-content:center;margin:.3rem 0 0!important}',
    '.ml-foot #deckMsg{margin-top:.25rem!important}',
    '.ml-dim{position:fixed;inset:0;background:rgba(4,7,11,.62);z-index:48;opacity:0;transition:opacity .18s}',
    '.ml-dim.in{opacity:1}',
    '.ml-sheet{position:fixed;left:8px;right:8px;bottom:calc(66px + env(safe-area-inset-bottom));z-index:49;max-width:560px;margin:0 auto;border-radius:20px;padding:6px 16px 16px;box-sizing:border-box;',
    ' max-height:calc(100vh - 66px - env(safe-area-inset-bottom) - 20px);max-height:calc(100dvh - 66px - env(safe-area-inset-bottom) - 20px);overflow-y:auto;overscroll-behavior:contain;',
    ' background:linear-gradient(180deg,rgba(255,255,255,.06),rgba(255,255,255,.012)),#16202e;border:1px solid rgba(160,185,215,.22);box-shadow:0 -10px 40px rgba(0,0,0,.6),0 20px 40px rgba(0,0,0,.5);transform:translateY(16px);opacity:0;transition:transform .2s ease,opacity .2s ease}',
    '.ml-sheet.in{transform:none;opacity:1}',
    '.ml-grab{display:block;width:60px;height:20px;margin:0 auto 6px;background:none;border:none;padding:0;cursor:pointer}',
    '.ml-grab::before{content:"";display:block;width:38px;height:4.5px;border-radius:3px;background:rgba(200,212,226,.35);margin:8px auto 0}',
    '.ml-x{position:absolute;right:8px;top:6px;width:36px;height:36px;border-radius:50%;border:none;background:rgba(255,255,255,.06);color:#c9d3dd;font-size:1.3rem;line-height:1;cursor:pointer}',
    '.ml-top{display:flex;gap:14px;align-items:stretch}',
    '.ml-cover{position:relative;flex:none;width:74px;height:104px;box-sizing:border-box;border-radius:3px 7px 7px 3px;overflow:hidden;background:linear-gradient(90deg,rgba(0,0,0,.45) 0%,rgba(255,255,255,.14) 6%,rgba(0,0,0,.05) 12%,rgba(0,0,0,0) 20%),linear-gradient(160deg,var(--c1),var(--c2));',
    ' box-shadow:0 8px 16px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.2);padding:9px 7px 8px 12px;display:flex;flex-direction:column}',
    '.ml-cover::before{content:"";position:absolute;left:7px;top:0;bottom:0;width:1px;background:rgba(255,255,255,.18)}',
    '.ml-cover .ml-ct{font-size:10px;font-weight:750;line-height:1.2;color:#fbf8f1;text-shadow:0 1px 1px rgba(0,0,0,.5);overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow-wrap:anywhere}',
    '.ml-cover img{width:30px;height:30px;border-radius:6px;margin-top:auto;align-self:center;opacity:.95}',
    '.ml-cover .ml-cl{position:absolute;left:12px;right:7px;bottom:44px;height:1.5px;background:var(--g);opacity:.85}',
    '.ml-info{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;padding-right:28px}',
    '.ml-pill{align-self:flex-start;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.68rem;font-weight:800;border-radius:999px;padding:.08rem .5rem;background:#16324a;color:#7cc4fa;letter-spacing:.03em;margin-bottom:5px}',
    '.ml-title{font-size:1.08rem;font-weight:750;line-height:1.22;margin:0 0 4px;overflow-wrap:anywhere}',
    '.ml-meta{color:#9aa7b4;font-size:.78rem;line-height:1.35}',
    '.ml-cta{display:flex;gap:8px;margin-top:14px}',
    '.ml-cta button{flex:1 1 0;min-width:0;min-height:46px;border-radius:12px;font:inherit;font-size:.93rem;font-weight:700;border:none;cursor:pointer;padding:0 .4rem}',
    '.ml-cta .ml-pri{background:var(--accent);color:#fff;box-shadow:0 6px 16px rgba(29,155,240,.3)}',
    '.ml-cta .ml-sec{background:#223044;color:#e7e9ea;border:1px solid #3a4a5e}',
    '.ml-acts{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;margin-top:12px;padding-top:11px;border-top:1px solid rgba(160,185,215,.14)}',
    '.ml-acts button{display:flex;flex-direction:column;align-items:center;gap:4px;font:inherit;font-size:.66rem;font-weight:600;color:#b9c4cf;background:none;border:none;padding:2px 0;cursor:pointer;min-width:0}',
    '.ml-acts button:disabled{opacity:.35;cursor:default}',
    '.ml-acts .ml-ai{width:40px;height:40px;border-radius:12px;background:#1d2a3b;border:1px solid #31425a;display:flex;align-items:center;justify-content:center;color:#cfe0f0}',
    '.ml-acts .ml-ai svg{width:18px;height:18px}',
    '.ml-acts .ml-del,.ml-acts .ml-del .ml-ai{color:#ff8a92}.ml-acts .ml-del .ml-ai{border-color:#4a2a30;background:#2a1c22}',
    '.ml-more{display:block;width:100%;margin-top:10px;font:inherit;font-size:.8rem;color:#8ecdf7;background:none;border:none;padding:.4rem;cursor:pointer}',
    '.ml-more-box .deck{border-top:1px solid rgba(160,185,215,.14);padding:.5rem 0 0}',
    '.ml-more-box .deck > .name,.ml-more-box .deck > .muted{display:none}',
    '.ml-pick{margin-top:10px;padding-top:10px;border-top:1px solid rgba(160,185,215,.14)}',
    '.ml-pick h4{margin:0 0 6px;font-size:.85rem;color:#c9d3dd}',
    '.ml-pick button{display:flex;align-items:center;gap:8px;width:100%;text-align:left;font:inherit;font-size:.92rem;color:var(--text);background:#1b2636;border:1px solid #2e3d52;border-radius:10px;padding:.6rem .7rem;margin-top:6px;cursor:pointer;min-height:44px}',
    '.ml-pick button[aria-checked="true"]{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}',
    '.ml-pick .ml-dot{width:8px;height:8px;border-radius:50%;background:var(--c);flex:none}',
    '.ml-pick .ml-ck{margin-left:auto;color:var(--accent);font-weight:800}',
    '.ml-pick button.ml-add{color:#8ecdf7;border-style:dashed;background:rgba(29,155,240,.06)}',
    '.ml-ok{margin-top:8px;color:#6fe0b0;font-size:.82rem;text-align:center}',
    '.ml-sheet .share-status{margin-top:8px}'
  ].join('\n');

  var state = loadState(), view = lsGet(VIEW_KEY) === 'list' ? 'list' : 'shelf', query = '';
  var rootEl = null, wrapEl = null, countEl = null, homes = null, ro = null, lastDecks = [], sheet = null, on = false, lastPulled = null;
  function A() { return root.LibDeckActions; }

  function ensureStyle() { if (doc.getElementById('ml-style')) return; var s = doc.createElement('style'); s.id = 'ml-style'; s.textContent = CSS; doc.head.appendChild(s); }
  function tabBtn() { return doc.querySelector('.tabs button[data-tab="decks"]'); }
  function applyLabels() {
    var b = tabBtn(); if (b) b.textContent = isOwner() ? 'My Library' : 'My Decks';
    var hd = doc.getElementById('decksHeading'); if (hd) hd.textContent = isOwner() ? 'My Library' : 'My Decks';
  }

  // Move the classic sync / storage / message lines into the library footer (ids kept, so DeckSync and Backup keep working), and back.
  function mount() {
    var scr = doc.getElementById('screen-decks'); if (!scr) return false;
    ensureStyle();
    if (!rootEl) build();
    if (!rootEl.isConnected) scr.insertBefore(rootEl, scr.firstChild);
    if (!homes) {
      homes = ['deckWhere', 'syncBar', 'deckMsg'].map(function (id) { var n = doc.getElementById(id); return n ? { n: n, p: n.parentNode, next: n.nextSibling } : null; }).filter(Boolean);
      var foot = rootEl.querySelector('.ml-foot-extra'); homes.forEach(function (x) { foot.appendChild(x.n); });
    }
    scr.classList.add('ml-on'); on = true; return true;
  }
  function unmount() {
    closeSheet();
    var scr = doc.getElementById('screen-decks');
    if (homes) { homes.forEach(function (x) { if (x.next && x.next.parentNode === x.p) x.p.insertBefore(x.n, x.next); else x.p.appendChild(x.n); }); homes = null; }
    if (rootEl && rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
    if (scr) scr.classList.remove('ml-on'); on = false;
  }

  function build() {
    var vtShelf = h('button', { type: 'button', 'data-view': 'shelf', 'aria-pressed': String(view === 'shelf'), onclick: function () { setView('shelf'); } }, '\uD83D\uDCDA Shelf');
    var vtList = h('button', { type: 'button', 'data-view': 'list', 'aria-pressed': String(view === 'list'), onclick: function () { setView('list'); } }, '\u2630 List');
    countEl = h('span', { class: 'ml-cnt', id: 'mlCount' });
    var input = h('input', { type: 'search', id: 'mlSearch', placeholder: 'Search decks\u2026', 'aria-label': 'Search decks', autocomplete: 'off', enterkeyhint: 'search' });
    var clearBtn = h('button', { type: 'button', class: 'ml-clear', id: 'mlClear', 'aria-label': 'Clear search', hidden: '' }, h('span', { 'aria-hidden': 'true' }, '\u2715'));
    var syncClear = function () { if (input.value) clearBtn.removeAttribute('hidden'); else clearBtn.setAttribute('hidden', ''); };
    input.addEventListener('input', function () { query = input.value; syncClear(); paint(); });
    clearBtn.addEventListener('click', function () { input.value = ''; query = ''; syncClear(); paint(); try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); } });
    input.addEventListener('keydown', function (e) { if (e.key === 'Escape' && input.value) { e.preventDefault(); clearBtn.click(); } });
    wrapEl = h('div', { id: 'mlShelves' });
    rootEl = h('div', { id: 'myLibrary' },
      h('div', { class: 'ml-lib' },
        h('div', { class: 'ml-head' }, h('h2', { id: 'mlHeading' }, 'My Library'), countEl, h('span', { class: 'ml-grow' }),
          h('div', { class: 'ml-vt', role: 'group', 'aria-label': 'View' }, vtShelf, vtList)),
        h('div', { class: 'ml-tools' }, h('div', { class: 'ml-search' }, input, clearBtn),
          h('button', { type: 'button', class: 'ml-new', id: 'mlNewShelf', onclick: newShelfPrompt }, '+ Shelf')),
        wrapEl),
      h('div', { class: 'ml-foot' },
        h('div', null,
          h('button', { type: 'button', id: 'mlExport', onclick: function () { var b = doc.getElementById('exportBtn'); if (b) b.click(); } }, 'Backup & export'),
          ' \u00B7 ',
          h('button', { type: 'button', id: 'mlImport', onclick: function () { var i = doc.getElementById('importInput'); if (i) i.click(); } }, 'Import')),
        h('div', { class: 'ml-foot-extra' })));
    if (root.ResizeObserver) { ro = new root.ResizeObserver(function () { fitAll(); }); ro.observe(wrapEl); }
  }
  function setView(v) {
    view = v; lsSet(VIEW_KEY, v);
    rootEl.querySelectorAll('.ml-vt button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.view === v)); });
    paint();
  }

  // The spine title text, with a <wbr> (line-break opportunity) after each _ - . so joined titles wrap. The text itself is unchanged.
  function titleSpan(full) {
    var span = h('span', { 'data-full': full }), re = /[_\-.](?!$)/g, last = 0, m;
    while ((m = re.exec(full))) { span.append(full.slice(last, m.index + 1), doc.createElement('wbr')); last = m.index + 1; }
    span.append(full.slice(last));
    return span;
  }
  function spine(d, shelfId) {
    var lk = spineLook(d), full = String(d.name || 'Untitled');
    var tf = titleFit(full, lk);
    var sp = h('button', { type: 'button', class: 'ml-sp k-' + lk.kind, 'data-deck': d.id, 'data-lines': String(tf.lines),
      style: '--w:' + lk.w + 'px;--h:' + lk.h + 'px;--tl:' + tf.tl + 'px;--tw:' + tf.tw + 'px;--fs:' + tf.fs + 'px;--ln:' + tf.lines, 'aria-label': full + ', ' + qCount(d) + ' questions. Open', title: full },
      h('div', { class: 'ml-ttl' }, titleSpan(full)), h('div', { class: 'ml-q' }, badge(d)));
    sp.addEventListener('click', function () { openSheet(d.id, sp); });
    return sp;
  }
  function edgeFade(bay) { var more = bay.scrollWidth - bay.clientWidth - bay.scrollLeft > 2; bay.classList.toggle('ml-fade-r', more); bay.classList.toggle('ml-fade-l', bay.scrollLeft > 2); }
  function fitAll() {
    if (!wrapEl || !wrapEl.isConnected) return;
    wrapEl.querySelectorAll('.ml-bay').forEach(function (bay) {
      var prop = bay.querySelector('.ml-prop'), books = bay.querySelector('.ml-books'); if (!prop || !books || !bay.clientWidth) return;
      prop.style.display = (bay.clientWidth - books.offsetWidth - 26 >= 52) ? '' : 'none';
    });
    wrapEl.querySelectorAll('.ml-bay').forEach(edgeFade);
  }

  // Every shelf name plate is a button that opens the shelf options sheet (move up/down, sort A-Z, rename/delete for custom shelves).
  function plateBtn(s, n, listMode) {
    return h('button', { type: 'button', class: 'ml-plate' + (listMode ? ' ml-plate-list' : ''), style: (listMode ? 'position:static;transform:none;' : '') + '--c:' + s.dot, 'data-shelf-plate': s.id,
      'aria-label': 'Shelf ' + s.name + ' options', 'aria-haspopup': 'dialog', onclick: function () { shelfOptions(s.id); } },
      h('span', { class: 'ml-dot' }), h('span', { class: 'ml-nm' }, s.name), h('span', { class: 'ml-n' }, n + (listMode ? '' : (n === 1 ? ' deck' : ' decks'))), h('span', { class: 'ml-grip', 'aria-hidden': 'true' }, '\u21C5'));
  }
  function shelfOptions(id) {
    var body = h('div', { class: 'ml-shelfopt', id: 'mlShelfOpt' });
    showSheet(body, null);
    paintShelfOptions(id);
  }
  function paintShelfOptions(id) {
    var body = doc.getElementById('mlShelfOpt'); if (!body) return;
    var groups = group(state, lastDecks, ''), vis = groups.map(function (g) { return g.id; });
    var g = groups.find(function (x) { return x.id === id; });
    if (!g) { closeSheet(); return; }
    var i = vis.indexOf(id), custom = g.custom;
    var move = function (dir) { if (moveShelf(state, id, dir, vis)) { saveState(state); paint(); paintShelfOptions(id); } };
    var up = h('button', { type: 'button', class: 'ml-mv', id: 'mlShelfUp', onclick: function () { move(-1); }, disabled: i <= 0 ? '' : null }, h('span', { 'aria-hidden': 'true' }, '\u2191'), 'Move up');
    var down = h('button', { type: 'button', class: 'ml-mv', id: 'mlShelfDown', onclick: function () { move(1); }, disabled: i >= vis.length - 1 ? '' : null }, h('span', { 'aria-hidden': 'true' }, '\u2193'), 'Move down');
    var sort = h('button', { type: 'button', class: 'ml-sort', id: 'mlShelfSort', onclick: function () { sortShelvesAZ(state); saveState(state); paint(); paintShelfOptions(id); } }, 'Sort shelves A \u2192 Z');
    body.innerHTML = '';
    body.append(
      h('div', { class: 'ml-so-head' }, h('span', { class: 'ml-pill', style: 'margin:0' }, 'Shelf ' + (i + 1) + ' of ' + vis.length),
        h('h3', { class: 'ml-title', id: 'mlSheetTitle', style: 'margin-top:6px' }, g.name),
        h('div', { class: 'ml-meta' }, g.total + (g.total === 1 ? ' deck' : ' decks'))),
      h('div', { class: 'ml-cta' }, up, down),
      sort,
      h('div', { class: 'ml-so-order', id: 'mlShelfOrder' }, groups.map(function (x, k) {
        return h('div', { class: 'ml-so-row' + (x.id === id ? ' cur' : ''), 'data-shelf': x.id }, h('span', { class: 'ml-so-i' }, String(k + 1)), h('span', { class: 'ml-dot', style: '--c:' + x.dot }), h('span', { class: 'ml-so-nm' }, x.name), h('span', { class: 'ml-n' }, String(x.total)));
      })));
    if (custom) {
      body.append(h('div', { class: 'ml-so-manage' },
        h('button', { type: 'button', id: 'mlShelfRename', onclick: function () { var n = prompt('Rename shelf', g.name); if (n == null) return; try { renameShelf(state, id, n); saveState(state); paint(); paintShelfOptions(id); } catch (e) { alert(e.message); } } }, 'Rename shelf'),
        h('button', { type: 'button', class: 'ml-del', id: 'mlShelfDelete', onclick: function () {
          var n = g.total, msg = n ? 'Delete the "' + g.name + '" shelf? Its ' + n + ' deck' + (n === 1 ? '' : 's') + ' move back to General (shared copies to Shared with me). No decks are deleted.' : 'Delete the empty "' + g.name + '" shelf?';
          if (!confirm(msg)) return; deleteShelf(state, id); saveState(state); closeSheet(); paint(); } }, 'Delete shelf')));
    }
  }
  function shelfEl(s, idx, total) {
    var bay = h('div', { class: 'ml-bay' });
    bay.addEventListener('scroll', function () { edgeFade(bay); }, { passive: true });
    var books = h('div', { class: 'ml-books' }, s.decks.map(function (d) { return spine(d, s.id); }));
    if (!s.decks.length) books.append(h('div', { class: 'ml-empty' }, s.custom ? 'Empty shelf \u2014 open a deck and tap Move shelf.' : 'No decks yet. Upload notes to make one.'));
    bay.append(books);
    if (s.decks.length && idx === 0) { var w = doc.createElement('div'); w.innerHTML = SUCC; bay.append(w.firstChild); }
    else if (s.decks.length && idx === total - 1 && total > 1) bay.append(h('div', { class: 'ml-prop ml-frame', 'aria-hidden': 'true' }, h('div', null, h('div', null, h('img', { src: ICON_IMG, alt: '', width: '32', height: '42', decoding: 'async' })))));
    var plate = plateBtn(s, s.total);
    return h('div', { class: 'ml-shelf', 'data-shelf': s.id }, bay, h('div', { class: 'ml-plank' }, plate), h('div', { class: 'ml-brk' }, h('i', { class: 'l' }), h('i', { class: 'r' })));
  }

  function paint() {
    if (!wrapEl) return;
    var decks = lastDecks, groups = group(state, decks, query);
    countEl.textContent = decks.length + (decks.length === 1 ? ' deck' : ' decks');
    wrapEl.innerHTML = '';
    var a = A();
    if (a && a.tidy) { var t = a.tidy(decks); if (t) wrapEl.append(t); }
    if (!decks.length) { wrapEl.append(h('div', { class: 'ml-none' }, 'No saved decks yet. Upload notes to make one.')); }
    else if (!groups.length) { wrapEl.append(h('div', { class: 'ml-none', id: 'mlNoMatch' }, 'No decks match \u201C' + query.trim() + '\u201D.')); }
    else if (view === 'list') {
      var list = h('div', { class: 'ml-list' });
      groups.forEach(function (s) {
        list.append(h('h3', { class: 'deck-group', 'data-shelf': s.id }, plateBtn(s, s.decks.length, true)));
        if (!s.decks.length) list.append(h('div', { class: 'muted small', style: 'padding:.2rem 0 .5rem' }, 'Empty shelf.'));
        s.decks.forEach(function (d) { a.paintRow(d, list); });
      });
      wrapEl.append(list);
    } else {
      groups.forEach(function (s, i) { wrapEl.append(shelfEl(s, i, groups.length)); });
    }
    fitAll(); if (root.requestAnimationFrame) root.requestAnimationFrame(fitAll);
    if (sheet && sheet.deckId) { var sp = wrapEl.querySelector('.ml-sp[data-deck="' + cssEsc(sheet.deckId) + '"]'); if (sp) { sp.classList.add('ml-pulled'); lastPulled = sp; } }
  }
  function cssEsc(s) { return root.CSS && root.CSS.escape ? root.CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'); }

  async function render() {
    if (!isOwner()) { unmount(); applyLabels(); return false; }
    applyLabels(); mount();
    var decks = await A().list();
    lastDecks = decks;
    forgetMissing(state, decks); saveState(state);
    paint();
    return true;
  }

  function newShelfPrompt(after) {
    var n = prompt('Name your new shelf (for example a class: Physics, Patient Care)', ''); if (n == null) return null;
    try { var sh = addShelf(state, n); saveState(state); paint(); if (typeof after === 'function') after(sh); return sh; } catch (e) { alert(e.message); return null; }
  }

  // ---------- bottom sheet ----------
  var dimEl = null, keyH = null, lastFocus = null;
  function closeSheet() {
    if (lastPulled) { lastPulled.classList.remove('ml-pulled'); lastPulled = null; }
    if (!sheet) return;
    var s = sheet.el, d = dimEl; sheet = null; dimEl = null;
    if (keyH) { doc.removeEventListener('keydown', keyH); keyH = null; }
    s.classList.remove('in'); if (d) d.classList.remove('in');
    setTimeout(function () { s.remove(); if (d) d.remove(); }, 200);
    if (lastFocus && lastFocus.isConnected) { try { lastFocus.focus({ preventScroll: true }); } catch (e) { } }
  }
  function showSheet(body, deckId) {
    closeSheet();
    lastFocus = doc.activeElement;
    dimEl = h('div', { class: 'ml-dim', onclick: closeSheet });
    var x = h('button', { type: 'button', class: 'ml-x', 'aria-label': 'Close', onclick: closeSheet }, '\u00D7');
    var grab = h('button', { type: 'button', class: 'ml-grab', 'aria-label': 'Close', onclick: closeSheet });
    var el = h('div', { class: 'ml-sheet', id: 'mlSheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'mlSheetTitle' }, grab, x, body);
    doc.body.append(dimEl, el);
    sheet = { el: el, deckId: deckId };
    // swipe down to dismiss
    var y0 = null, dy = 0;
    el.addEventListener('touchstart', function (e) { if (el.scrollTop > 0 || e.touches.length !== 1) { y0 = null; return; } y0 = e.touches[0].clientY; dy = 0; el.style.transition = 'none'; }, { passive: true });
    el.addEventListener('touchmove', function (e) { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); el.style.transform = dy ? 'translateY(' + dy + 'px)' : ''; }, { passive: true });
    el.addEventListener('touchend', function () { if (y0 == null) return; el.style.transition = ''; el.style.transform = ''; y0 = null; if (dy > 70) closeSheet(); });
    keyH = function (e) { if (e.key === 'Escape') closeSheet(); }; doc.addEventListener('keydown', keyH);
    root.requestAnimationFrame(function () { if (dimEl) dimEl.classList.add('in'); el.classList.add('in'); });
    try { x.focus({ preventScroll: true }); } catch (e) { }
    return el;
  }
  function relDay(iso) {
    var t = Date.parse(iso || ''); if (isNaN(t)) return '';
    var a = new Date(t), n = new Date(); var days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
    if (days <= 0) return 'today'; if (days === 1) return 'yesterday'; if (days < 7) return days + ' days ago';
    return a.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  function openSheet(deckId, sp) {
    var d = lastDecks.find(function (x) { return x.id === deckId; }); var a = A(); if (!d || !a) return;
    var lk = spineLook(d), shelfId = shelfOf(state, d);
    var last = d.attempts && d.attempts.length ? d.attempts[d.attempts.length - 1] : null;
    var meta = [qCount(d) + ' question' + (qCount(d) === 1 ? '' : 's'), d.mode === 'learn' && d.learn ? 'Learn deck' : 'Cram deck',
      d.missed && d.missed.length ? d.missed.length + ' missed' : '', last ? 'Last ' + last.score + '/' + last.total + (last.date ? ' ' + relDay(last.date) : '') : 'Added ' + relDay(d.createdAt)].filter(Boolean).join(' \u00B7 ');
    var pill = h('span', { class: 'ml-pill', id: 'mlPill' }, shelfName(state, shelfId));
    var act = function (fn) { return function () { closeSheet(); fn(d); }; };
    var startLabel = a.startLabel(d), learnLabel = a.learnLabel(d);
    var pick = h('div', { class: 'ml-pick', id: 'mlMovePick', hidden: '' }), okMsg = h('div', { class: 'ml-ok', hidden: '' });
    var moreBox = h('div', { class: 'ml-more-box', hidden: '' }), moreBtn = h('button', { type: 'button', class: 'ml-more', 'aria-expanded': 'false' }, 'More options \u25BE');
    moreBtn.addEventListener('click', function () {
      var open = moreBox.hasAttribute('hidden');
      if (open && !moreBox.firstChild) {
        var row = a.row(d);
        if (row) { row.addEventListener('click', function (e) { if (e.target.closest('button')) setTimeout(closeSheet, 0); }); moreBox.append(row); }
      }
      if (open) moreBox.removeAttribute('hidden'); else moreBox.setAttribute('hidden', '');
      moreBtn.setAttribute('aria-expanded', String(open)); moreBtn.textContent = open ? 'Fewer options \u25B4' : 'More options \u25BE';
    });
    function paintPick() {
      pick.innerHTML = ''; var cur = shelfOf(state, d);
      pick.append(h('h4', null, 'Move to shelf'));
      var all = state.shelves.map(function (s) { return { id: s.id, name: s.name }; }).concat(d.sourceShareId ? [{ id: SHARED, name: 'Shared with me' }] : [], [{ id: GENERAL, name: 'General' }]);
      all.forEach(function (s, i) {
        pick.append(h('button', { type: 'button', role: 'menuitemradio', 'aria-checked': String(s.id === cur), 'data-shelf': s.id, style: '--c:' + SHELF_DOTS[i % SHELF_DOTS.length], onclick: function () {
          try { moveDeck(state, d, s.id); saveState(state); } catch (e) { alert(e.message); return; }
          pill.textContent = shelfName(state, s.id); okMsg.textContent = 'Moved to ' + shelfName(state, s.id) + ' \u2713'; okMsg.removeAttribute('hidden');
          pick.setAttribute('hidden', ''); paint();
        } }, h('span', { class: 'ml-dot' }), s.name, s.id === cur ? h('span', { class: 'ml-ck' }, '\u2713') : null));
      });
      pick.append(h('button', { type: 'button', class: 'ml-add', id: 'mlPickNew', onclick: function () { newShelfPrompt(function () { paintPick(); }); } }, '+ New shelf\u2026'));
    }
    var actBtn = function (cls, icon, label, fn, ok) { var b = h('button', { type: 'button', class: cls || null, 'data-act': label, onclick: fn, disabled: ok === false ? '' : null }, svg(ICONS[icon], 'ml-ai'), label); return b; };
    var body = h('div', null,
      h('div', { class: 'ml-top' },
        h('div', { class: 'ml-cover k-' + lk.kind, 'aria-hidden': 'true' }, h('div', { class: 'ml-ct' }, d.name), h('div', { class: 'ml-cl' }), h('img', { src: ICON_IMG, alt: '', width: '30', height: '30' })),
        h('div', { class: 'ml-info' }, pill, h('h3', { class: 'ml-title', id: 'mlSheetTitle' }, d.name), h('div', { class: 'ml-meta' }, meta))),
      h('div', { class: 'ml-cta' },
        h('button', { type: 'button', class: 'ml-pri', id: 'mlStart', onclick: act(a.start), disabled: startLabel ? null : '' }, startLabel || '\u25B6 Start Quiz'),
        h('button', { type: 'button', class: 'ml-sec', id: 'mlLearn', onclick: act(a.learn) }, learnLabel)),
      h('div', { class: 'ml-acts' },
        actBtn('', 'review', 'Review Qs', act(a.review), a.canReview(d)),
        actBtn('', 'move', 'Move shelf', function () { if (pick.hasAttribute('hidden')) { paintPick(); pick.removeAttribute('hidden'); okMsg.setAttribute('hidden', ''); } else pick.setAttribute('hidden', ''); }),
        actBtn('', 'share', 'Share', act(a.share), a.canShare(d)),
        actBtn('', 'rename', 'Rename', act(a.rename)),
        actBtn('ml-del', 'del', 'Delete', act(a.remove))),
      pick, okMsg, a.status ? a.status(d) : null, moreBtn, moreBox);
    showSheet(body, d.id);
    if (lastPulled) lastPulled.classList.remove('ml-pulled');
    if (sp) { sp.classList.add('ml-pulled'); lastPulled = sp; }
  }

  // Sign-in / sign-out while on the tab: swap between My Library and the classic list right away.
  function evaluate() {
    applyLabels();
    var scr = doc.getElementById('screen-decks'), visible = scr && !scr.classList.contains('hidden');
    if (isOwner() !== on) { if (!isOwner()) unmount(); if (visible && typeof root.renderDecks === 'function') root.renderDecks(); }
  }
  if (root.XRS && root.XRS.on) root.XRS.on(evaluate);
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', applyLabels); else applyLabels();

  root.MyLibrary = Object.assign({}, api, { isOn: isOwner, render: render, off: unmount, closeSheet: closeSheet, applyLabels: applyLabels, _state: function () { return state; } });
})(typeof window !== 'undefined' ? window : globalThis);
