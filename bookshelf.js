/* My Room bookshelf (private preview). Owner only. No new tables: books are the saved decks the owner already has.
 * Storage: decks live in this browser (localStorage "xraysavvy.decks.v1") and sync to the Supabase `decks` table.
 * Rename / delete / study all go through a hidden copy of upload.html (the "engine"), so they behave exactly like
 * My Decks and Upload & Quiz (same DeckStore, same account sync, same tombstones). Nothing is written by this file directly. */
(function () {
  'use strict';
  var OWNER_ID = 'd08e9b9c-3e14-45f5-8ad0-44df864ff0ee'; // same public, non-secret id index.html uses for the cozy trial
  var DECKS_KEY = 'xraysavvy.decks.v1';
  var VOL_KEY = 'xrs-cozy-live-vol';
  // Moonlit night cabin + its fire loop: same asset paths as preview-cozy2.html (commit 8b36f7e, on main).
  var AMBIANCE = { v: '20261203c', ogg: './assets/ambiance-fire2-loop.ogg', mp3: './assets/ambiance-fire2-loop.mp3' };
  var NIGHT = { webp: './assets/bg-cabin-night.webp', jpg: './assets/bg-cabin-night.jpg' };
  var LEATHERS = [
    ['#7a2e2a', '#e6c27a'], ['#2f5d4a', '#e8d39a'], ['#2b4560', '#e6c27a'], ['#5b3a5e', '#efd9a0'],
    ['#9a5f24', '#fbe3a8'], ['#2f5f66', '#f0dca4'], ['#5d6030', '#f2e2a8']
  ];

  var $ = function (id) { return document.getElementById(id); };
  var gate = $('bs-gate'), app = $('bs-app'), shelves = $('bs-shelves'), statusEl = $('bs-status');
  var study = $('bs-study'), host = $('bs-engine-host'), loadingEl = $('bs-loading');
  var engine = null, engineReady = false, active = false, syncTimer = 0, openToken = 0;
  var audio = null, current = null;

  function isOwner() { return !!(window.XRS && XRS.user && XRS.user.id === OWNER_ID); }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  // ---------- reading decks (read-only) ----------
  function readDecks() {
    var v;
    if (window.DeckDB) v = DeckDB.isReady ? DeckDB.live() : [];   // decks live in IndexedDB now (deck-storage.js)
    else { try { v = JSON.parse(get(DECKS_KEY) || '[]'); } catch (e) { v = []; } }
    if (!Array.isArray(v)) return [];
    return v.filter(function (d) { return d && d.id && Array.isArray(d.questions) && !d.demo; });
  }
  function hash(s) { var h = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
  function sourceName(d) {
    return String((d.src && d.src.fileName) || (d.source && (d.source.fileName || d.source.name)) || d.sourceTitle || '');
  }
  function isLearn(d) { return d.mode === 'learn' && !!d.learn; }
  function stamp(d) { return String(d.updatedAt || d.createdAt || ''); }
  function stampMs(d) { var t = Date.parse(stamp(d)); return isNaN(t) ? 0 : t; }

  // GROUPING RULE: one book per source file (it never changes any deck, it only decides which decks share a book).
  //  - Decks whose saved source file name is the same (case/space-insensitive) share one book.
  //  - Decks the app linked to each other (learn.cramId / cram.learnId) also share a book.
  //  - Decks from a saved shared link only group with decks from the same link.
  //  - A deck with no source file name and no link is its own book.
  //  Inside the card every deck is listed with its own date, counts, Start/Resume, Rename and Delete.
  function sameShare(a, b) { return String(a.sourceShareId || '') === String(b.sourceShareId || ''); }
  function groupKey(d) {
    if (d.sourceShareId) return 'share:' + d.sourceShareId;
    var n = sourceName(d).replace(/\s+/g, ' ').trim().toLowerCase();
    return n ? 'file:' + n : 'deck:' + d.id;
  }
  function buildBooks(decks) {
    var parent = {}, byId = {};
    decks.forEach(function (d) { byId[d.id] = d; parent[d.id] = d.id; });
    function find(x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; }
    function join(a, b) { a = find(a); b = find(b); if (a !== b) parent[b] = a; }
    var firstOf = {};
    decks.forEach(function (d) { var k = groupKey(d); if (firstOf[k]) join(firstOf[k], d.id); else firstOf[k] = d.id; });
    decks.forEach(function (d) {
      [d.cramId, d.learnId].forEach(function (o) { if (o && byId[o] && sameShare(d, byId[o])) join(d.id, o); });
    });
    var groups = {};
    decks.forEach(function (d) { var r = find(d.id); (groups[r] = groups[r] || []).push(d); });
    var books = Object.keys(groups).map(function (r) {
      var list = groups[r].sort(function (a, b) { return (stampMs(b) - stampMs(a)) || String(a.id).localeCompare(String(b.id)); });
      var learns = list.filter(isLearn), crams = list.filter(function (d) { return !isLearn(d); });
      var b = { decks: list, learns: learns, crams: crams, learn: learns[0] || null, cram: crams[0] || null };
      b.key = groupKey(list[list.length - 1]);   // stable: from the oldest deck
      b.name = String(list[0].name || 'Untitled deck');
      b.ms = stampMs(list[0]);                   // newest deck in the book
      b.stamp = b.ms ? new Date(b.ms).toISOString() : '';
      b.share = list[0].sourceShareId || null;
      return b;
    });
    return books.sort(function (a, b) { return (b.ms - a.ms) || String(a.key).localeCompare(String(b.key)); });   // newest first
  }
  function booksNow() { return buildBooks(readDecks()); }
  function decksOf(b) { return b.decks ? b.decks.slice() : [b.learn, b.cram].filter(Boolean); }
  // A one-deck "book" for per-deck actions. Decks from a saved shared link act on the whole link (that is how My Decks works).
  function deckBook(b, d) {
    if (d.sourceShareId) return b;
    return { key: d.id, name: String(d.name || 'Untitled deck'), learn: isLearn(d) ? d : null, cram: isLearn(d) ? null : d, share: null, stamp: stamp(d) };
  }
  function hasText(d) { return !!(d && d.src && Array.isArray(d.src.parts) && d.src.parts.length); }
  // The deck whose saved text is used for a new Learn/Cram (the one with the most saved text, newest on a tie).
  function textDeck(b) {
    var best = null, bl = -1;
    decksOf(b).forEach(function (d) { if (!hasText(d)) return; var l = d.src.parts.length; if (l > bl) { best = d; bl = l; } });
    return best;
  }

  // ---------- shelf: books lie flat in stacks on wooden boards; tap a spine to open its detail card ----------
  var PER_BOARD = 7, openKey = null, savedScroll = 0;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function normTitle(t) { return String(t || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function kindOf(b) { return b.learn && b.cram ? 'Read + Cram' : b.learn ? 'Read only' : 'Cram only'; }
  function cramTag(b) { var n = b.crams ? b.crams.length : (b.cram ? 1 : 0); return 'CRAM' + (n > 1 ? ' ×' + n : ''); }
  function tagOf(b) { return b.learn && b.cram ? 'READ · CRAM' : b.learn ? 'READ' : 'CRAM'; }
  function fmtDate(iso) {
    var t = Date.parse(iso || ''); if (isNaN(t)) return '';
    var d = new Date(t), o = { month: 'short', day: 'numeric' };
    if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
    try { return d.toLocaleDateString(undefined, o); } catch (e) { return d.toDateString(); }
  }
  function doneSections(b) { return b.learn.learn.sections.filter(function (s) { return s.status === 'done'; }).length; }
  function lastScore(d) { var a = d && d.attempts; return a && a.length ? a[a.length - 1] : null; }

  function did(b) { return 'bs-d-' + hash(b.key); }
  function deckRow(b, d) {
    var learn = isLearn(d), row = el('div', 'bs-dk ' + (learn ? 'learn' : 'cram'));
    var info = el('div', 'bs-dk-info');
    var parts = [];
    if (learn) { var n = d.learn.sections.length, dn = d.learn.sections.filter(function (s) { return s.status === 'done'; }).length; parts.push(n + ' sections · ' + dn + ' done'); }
    else { var ls = lastScore(d); parts.push(d.questions.length + ' questions' + (ls ? ' · last ' + ls.score + '/' + ls.total : '') + (d.missed && d.missed.length ? ' · ' + d.missed.length + ' missed' : '')); }
    if (fmtDate(stamp(d))) parts.push(fmtDate(stamp(d)));
    info.appendChild(el('div', 'bs-dk-t', (learn ? '📖 Learn' : '⚡ Cram') + (normTitle(d.name) !== normTitle(b.name) ? ' · ' + d.name : '')));
    info.appendChild(el('div', 'bs-dk-m', parts.join(' · ')));
    row.appendChild(info);
    var acts = el('div', 'bs-dk-acts');
    var go = el('button', 'bs-dk-go', learn ? 'Read' : 'Start'); go.type = 'button';
    if (!learn && !d.questions.length) go.disabled = true;
    if (!learn && engineReady && d.questions.length && cramSessionFor(d)) go.textContent = 'Resume';
    var one = deckBook(b, d);
    go.onclick = function () { openBook(one, learn ? 'read' : 'cram'); };
    var rn = el('button', 'bs-dk-x', 'Rename'); rn.type = 'button'; rn.onclick = function () { renameDialog(one); };
    var dl = el('button', 'bs-dk-x del', 'Delete'); dl.type = 'button'; dl.onclick = function () { deleteDialog(one); };
    acts.appendChild(go); acts.appendChild(rn); acts.appendChild(dl);
    row.appendChild(acts);
    return row;
  }
  function detailEl(b, sameCount) {
    var d = el('div', 'bs-detail'); d.id = did(b); d.setAttribute('role', 'region'); d.setAttribute('aria-label', 'Details for ' + b.name);
    d.appendChild(el('h3', 'bs-d-title', b.name));
    var n = b.decks.length;
    d.appendChild(el('div', 'bs-d-sub', [n + (n === 1 ? ' deck' : ' decks'), b.learns.length ? b.learns.length + ' Learn' : '', b.crams.length ? b.crams.length + ' Cram' : '', fmtDate(b.stamp) ? 'updated ' + fmtDate(b.stamp) : ''].filter(Boolean).join(' · ')));
    if (sameCount > 1) d.appendChild(el('div', 'bs-d-note', sameCount === 2 ? 'Another book has this same name.' : (sameCount - 1) + ' other books have this same name.'));
    var rows = el('dl', 'bs-d-rows');
    function row(k, v) { if (!v) return; rows.appendChild(el('dt', null, k)); rows.appendChild(el('dd', null, v)); }
    row('Source file', sourceName(b.decks[0]) || sourceName(b.decks[b.decks.length - 1]));
    var td = textDeck(b), sl = slidesOf(b);
    row('Saved text', td ? (sl ? sl.length + ' ' + (sl[0].unit === 'Slide' ? 'slides' : 'pages') : 'Yes') + ' (text only)' : '');
    d.appendChild(rows);
    var list = el('div', 'bs-dks');
    b.decks.forEach(function (x) { list.appendChild(deckRow(b, x)); });
    d.appendChild(list);
    if (td) {
      var nw = el('div', 'bs-d-new');
      var nl = el('button', 'bs-d-btn read', '＋ New study (Learn)'); nl.type = 'button'; nl.onclick = function () { newDialog(b, 'learn'); };
      var nc = el('button', 'bs-d-btn cram', '＋ New cram quiz'); nc.type = 'button'; nc.onclick = function () { newDialog(b, 'cram'); };
      nw.appendChild(nl); nw.appendChild(nc); d.appendChild(nw);
    } else {
      d.appendChild(el('div', 'bs-d-note', 'Re-upload this file once to enable new quizzes from it.'));
    }
    var more = el('button', 'bs-link', 'More study options'); more.type = 'button'; more.onclick = function () { openBook(deckBook(b, b.decks[0]), 'modes'); }; d.appendChild(more);
    if (sl) { var vs = el('button', 'bs-link small', 'View source text'); vs.type = 'button'; vs.onclick = function () { openReader(b); }; d.appendChild(vs); }
    return d;
  }

  function dimsOf(b) { return { w: 44 + hash(b.key) % 9, h: 158 + hash(b.key + 'h') % 38 }; }
  function spineEl(b) {
    var pal = LEATHERS[hash(sourceName(b.learn || b.cram)) % LEATHERS.length], isOpen = openKey === b.key, dm = dimsOf(b);
    var wrap = el('div', 'bs-book' + (isOpen ? ' sel' : '')); wrap.setAttribute('data-key', b.key);
    wrap.style.setProperty('--b', pal[0]); wrap.style.setProperty('--g', pal[1]);
    wrap.style.setProperty('--bw', dm.w + 'px'); wrap.style.setProperty('--bh', dm.h + 'px');
    var btn = el('button', 'bs-spine'); btn.type = 'button';
    btn.setAttribute('aria-expanded', String(isOpen)); btn.setAttribute('aria-controls', did(b));
    btn.setAttribute('aria-label', b.name + ', ' + kindOf(b) + (isOpen ? ', open' : ''));
    var tag = el('span', 'bs-sp-tag' + (b.learn && b.cram ? ' two' : ''));
    if (b.learn && b.cram) { tag.appendChild(el('span', null, 'READ')); tag.appendChild(el('span', null, cramTag(b))); } else tag.textContent = b.learn ? 'READ' : cramTag(b);
    btn.appendChild(tag);
    var ttl = el('span', 'bs-sp-title', b.name); ttl.setAttribute('data-full', b.name); btn.appendChild(ttl);
    btn.onclick = function () { toggleBook(b.key); };
    wrap.appendChild(btn);
    return wrap;
  }
  function toggleBook(k) {
    openKey = openKey === k ? null : k;
    renderShelf();
    if (openKey) {
      var e = shelves.querySelector('.bs-detail'), r = e && e.getBoundingClientRect();
      if (r && (r.top < 70 || r.bottom > window.innerHeight)) {
        var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
        var dy = r.top - 110;   // card top near the top of the screen, with the board above it still peeking in
        window.scrollTo({ top: window.scrollY + dy, behavior: reduce ? 'auto' : 'smooth' });
      }
    }
  }

  // Spine titles run top to bottom in up to two columns; the end of the second column gets an ellipsis.
  // Measured with a canvas so it is exact on every device (CSS line-clamp does not work in vertical text).
  var measureCtx = null;
  function fitTitles(root) {
    if (!(window.CSS && CSS.supports && (CSS.supports('writing-mode', 'vertical-rl') || CSS.supports('-webkit-writing-mode', 'vertical-rl')))) return;
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
    [].forEach.call(root.querySelectorAll('.bs-sp-title'), function (t) {
      var full = t.getAttribute('data-full') || t.textContent; t.setAttribute('data-full', full);
      var cs = getComputedStyle(t), len = t.clientHeight - 2;
      measureCtx.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      var m = function (x) { return measureCtx.measureText(x).width; };
      function takeLine(text, last) {
        text = text.replace(/^\s+/, '');
        if (!text) return ['', ''];
        if (m(text) <= len) return [text, ''];
        if (last) { var e = text; while (e.length > 1 && m(e + '\u2026') > len) e = e.slice(0, -1); return [e.replace(/\s+$/, '') + '\u2026', '']; }
        var cut = text.length; while (cut > 1 && m(text.slice(0, cut)) > len) cut--;
        var sp = text.lastIndexOf(' ', cut);
        if (sp > 0 && m(text.slice(0, sp)) <= len && sp > cut * 0.4) cut = sp;
        return [text.slice(0, cut).replace(/\s+$/, ''), text.slice(cut)];
      }
      var l1 = takeLine(full, false), l2 = takeLine(l1[1], true);
      t.textContent = '';
      [l1[0], l2[0]].forEach(function (x) { if (x) { var sp = document.createElement('span'); sp.textContent = x; t.appendChild(sp); } });
    });
  }

  // Pack books left to right into boards: as many per board as fit, then wrap to the next board (no sideways scrolling).
  function renderShelf() {
    if (!isOwner()) return;
    var books = booksNow(), counts = {};
    books.forEach(function (b) { var k = normTitle(b.name); counts[k] = (counts[k] || 0) + 1; });
    if (openKey && !books.some(function (b) { return b.key === openKey; })) openKey = null;
    shelves.textContent = '';
    if (!books.length) {
      var note = el('div', 'bs-empty-note');
      note.appendChild(document.createTextNode('Your shelf is empty. Upload notes in '));
      var a = el('a', null, 'Upload & Quiz'); a.href = './upload.html';
      note.appendChild(a); note.appendChild(document.createTextNode(' and each saved deck becomes a book here.'));
      shelves.appendChild(note);
    }
    var unit = el('div', 'bs-unit'); shelves.appendChild(unit);
    var probe = el('div', 'bs-row'); unit.appendChild(probe);
    var cs = getComputedStyle(probe), avail = probe.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), gap = parseFloat(cs.columnGap) || 5;
    unit.removeChild(probe);
    var rowsOf = [], cur = [], used = 0;
    books.forEach(function (b) {
      var w = dimsOf(b).w, need = cur.length ? w + gap : w;
      if (cur.length && used + need > avail) { rowsOf.push(cur); cur = []; used = 0; need = w; }
      cur.push(b); used += need;
    });
    if (cur.length) rowsOf.push(cur);
    while (rowsOf.length < 2) rowsOf.push([]);
    rowsOf.forEach(function (list) {
      var row = el('div', 'bs-row'), hasOpen = false, selEl = null;
      list.forEach(function (b) { var e = spineEl(b); if (b.key === openKey) { hasOpen = true; selEl = e; } row.appendChild(e); });
      unit.appendChild(row); unit.appendChild(el('div', 'bs-plank'));
      if (hasOpen) {
        var d = detailEl(books.filter(function (b) { return b.key === openKey; })[0], counts[normTitle(books.filter(function (b) { return b.key === openKey; })[0].name)]);
        unit.appendChild(d);
        var ur = unit.getBoundingClientRect(), br = selEl.getBoundingClientRect();
        d.style.setProperty('--cx', Math.round(br.left + br.width / 2 - ur.left - 10) + 'px');   // little pointer under the chosen book
        d.style.setProperty('--b', selEl.style.getPropertyValue('--b'));
      }
    });
    fitTitles(unit);
    $('bs-count').textContent = books.length ? books.length + (books.length === 1 ? ' book' : ' books') : '';
  }

  // ---------- the engine (hidden upload.html) ----------
  function evalIn(src) { return engine.contentWindow.eval(src); }
  function engineOk() {
    try { return !!(engine && engine.contentWindow && evalIn('typeof DeckStore!=="undefined"&&typeof openModes==="function"')); } catch (e) { return false; }
  }
  var EMBED_CSS = 'html,body{background:transparent!important}header{display:none!important}main{padding-top:.7rem!important;padding-bottom:2rem!important}' +
    '.card,.quiz-box{background:rgba(10,14,22,.58)!important;border-color:rgba(230,236,245,.3)!important;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}' +
    '.mode-btn,.range-box{background:rgba(10,14,22,.5)!important}.mc-opt{background:rgba(10,14,22,.55)!important}' +
    '#confetti-canvas{z-index:9999}';
  function startEngine() {
    if (engine) return;
    engine = document.createElement('iframe');
    engine.title = 'Study engine'; engine.setAttribute('aria-hidden', 'true');
    engine.setAttribute('allow', 'autoplay');
    host.className = 'bs-engine-host idle';
    engine.addEventListener('load', function () {
      try {
        var d = engine.contentDocument, s = d.createElement('style'); s.textContent = EMBED_CSS; d.head.appendChild(s);
      } catch (e) {}
      var tries = 0, t = setInterval(function () {
        if (engineOk()) { clearInterval(t); engineReady = true; watchSync(); renderShelf(); }
        else if (++tries > 60) { clearInterval(t); setStatus('Could not start the study view. Reload to try again.'); }
      }, 150);
    });
    engine.src = './upload.html';
    host.appendChild(engine);
    setStatus('Checking your account for decks…');
  }
  function stopEngine() {
    clearInterval(syncTimer);
    if (engine) { engine.remove(); engine = null; }
    engineReady = false; host.className = 'bs-engine-host';
  }
  function setStatus(t) { statusEl.textContent = t || ''; }
  // Show the engine's own sync result (it runs the same DeckSync as My Decks). No account details are shown.
  function watchSync() {
    clearInterval(syncTimer);
    var n = 0;
    syncTimer = setInterval(function () {
      var t = ''; try { t = (engine.contentDocument.getElementById('syncStatus') || {}).textContent || ''; } catch (e) {}
      n++;
      if (/^✓/.test(t)) { setStatus('Synced with your account ✓'); clearInterval(syncTimer); renderShelf(); }
      else if (/^⚠/.test(t)) { setStatus('Couldn\u2019t reach your account. Showing decks saved on this device.'); clearInterval(syncTimer); }
      else if (n > 40) { setStatus(''); clearInterval(syncTimer); }
    }, 600);
  }
  window.addEventListener('storage', function (e) { if (e.key === DECKS_KEY && isOwner() && !active) renderShelf(); });
  if (window.DeckDB) { DeckDB.ready.then(function () { if (isOwner() && !active) renderShelf(); }); DeckDB.onChange(function () { if (isOwner() && !active) renderShelf(); }); }

  // ---------- dialogs ----------
  function dialog(build) {
    var ov = el('div', 'bs-ov'), box = el('div', 'bs-dlg');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    ov.appendChild(box);
    var prev = document.activeElement;
    function close() { ov.remove(); document.removeEventListener('keydown', key); if (prev && prev.focus) try { prev.focus(); } catch (e) {} }
    function key(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', key);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    build(box, close);
    document.body.appendChild(ov);
    return close;
  }
  function renameDialog(b) {
    var both = decksOf(b).length > 1, what = both ? 'shared book' : b.learn ? 'Learn deck' : 'Cram quiz';
    dialog(function (box, close) {
      box.appendChild(el('h2', null, 'Rename ' + what));
      box.setAttribute('aria-label', 'Rename ' + what);
      box.appendChild(el('p', null, (both ? 'This is a saved shared link, so the title changes on all its decks together. ' : 'Only this deck\u2019s title changes. ') + 'Your questions, progress and notes stay exactly as they are.'));
      var inp = el('input'); inp.type = 'text'; inp.maxLength = 120; inp.value = b.name; inp.setAttribute('aria-label', 'Book title'); box.appendChild(inp);
      var msg = el('div', 'bs-msg'); box.appendChild(msg);
      var acts = el('div', 'bs-acts'), cancel = el('button', null, 'Cancel'), save = el('button', 'go', 'Save');
      cancel.type = 'button'; save.type = 'button'; cancel.onclick = close;
      save.onclick = function () {
        var name = inp.value.replace(/\s+/g, ' ').trim().slice(0, 120);
        if (!name) { msg.textContent = 'Give the book a title.'; return; }
        if (decksOf(b).every(function (d) { return d.name === name; })) { close(); return; }
        save.disabled = true;
        doRename(b, name).then(function () { close(); renderShelf(); }, function () { save.disabled = false; msg.textContent = 'Could not rename. Try again.'; });
      };
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); save.click(); } });
      acts.appendChild(cancel); acts.appendChild(save); box.appendChild(acts);
      setTimeout(function () { inp.focus(); inp.select(); }, 30);
    });
  }
  function backupJson(b) {
    return JSON.stringify({ app: 'XRaySavvy', version: 1, exportedAt: new Date().toISOString(), decks: decksOf(b) }, null, 2);
  }
  function deleteDialog(b) {
    var both = decksOf(b).length > 1, what = both ? 'shared book' : b.learn ? 'Learn deck' : 'Cram quiz';
    dialog(function (box, close) {
      box.setAttribute('aria-label', 'Delete ' + what);
      box.appendChild(el('h2', null, 'Delete this ' + what + '?'));
      var p = el('p'); p.appendChild(document.createTextNode('“')); p.appendChild(el('span', 'bs-name', b.name)); p.appendChild(document.createTextNode('” will be removed from this device and from your account' + (both ? ', all ' + decksOf(b).length + ' of its decks.' : '. Other decks on this book stay.')));
      box.appendChild(p);
      box.appendChild(el('p', null, 'This works like Delete in My Decks and can\u2019t be undone. Your original file is not touched.' + (b.share ? ' It is a saved shared link; the original stays with whoever shared it.' : '') + ' Tap Download backup first if you might want it back.'));
      var msg = el('div', 'bs-msg'); box.appendChild(msg);
      var acts = el('div', 'bs-acts');
      var bk = el('button', null, 'Download backup'), keep = el('button', 'go', 'Keep it'), del = el('button', 'danger', 'Delete');
      bk.type = keep.type = del.type = 'button';
      bk.onclick = function () {
        var a = document.createElement('a'), u = URL.createObjectURL(new Blob([backupJson(b)], { type: 'application/json' }));
        a.href = u; a.download = 'xraysavvy-book-backup-' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 5000);
        msg.textContent = 'Backup saved' + (both ? ' (all its decks)' : '') + '. On iPhone choose “Save to Files”. Restore it with Import in My Decks.';
      };
      keep.onclick = close;
      del.onclick = function () {
        del.disabled = true;
        doDelete(b).then(function () { close(); renderShelf(); }, function () { del.disabled = false; msg.textContent = 'Could not delete. Try again.'; });
      };
      acts.appendChild(bk); acts.appendChild(keep); acts.appendChild(del); box.appendChild(acts);
      setTimeout(function () { keep.focus(); }, 30);
    });
  }

  // ---------- rename / delete: the same calls My Decks makes, once per deck (or once per saved shared link) ----------
  function needEngine() { return engineReady && engineOk() ? Promise.resolve() : Promise.reject(new Error('engine not ready')); }
  function seq(list, fn) { return list.reduce(function (p, x) { return p.then(function () { return fn(x); }); }, Promise.resolve()); }
  function doRename(b, name) {
    return needEngine().then(function () {
      if (b.share) return evalIn('(function(s,n){return XRS.savedShares.rename(s,n)})')(b.share, name);   // renames the Learn and Cram copies of that link together
      return seq(decksOf(b), function (d) { return evalIn('(function(i,n){return DeckStore.rename(i,n)})')(d.id, name); });
    });
  }
  function doDelete(b) {
    return needEngine().then(function () {
      if (b.share) return evalIn('(function(s){return XRS.savedShares.remove(s)})')(b.share);
      return seq(decksOf(b), function (d) { return evalIn('(function(i){return DeckStore.remove(i)})')(d.id); });
    });
  }

  // ---------- study helpers ----------
  function cramSessionFor(d) { try { return !!evalIn('(function(i){var x=DeckStore._readAll().filter(function(d){return d.id===i})[0];return !!(x&&CramSave.load(x));})')(d.id); } catch (e) { return false; } }
  // ---------- moonlit cabin study view ----------
  function buildScene() {
    var sc = $('bs-scene');
    if (sc.querySelector('picture')) return;
    var pic = document.createElement('picture'), src = document.createElement('source'), img = document.createElement('img');
    src.srcset = NIGHT.webp; src.type = 'image/webp';
    img.className = 'bs-poster'; img.alt = ''; img.src = NIGHT.jpg; img.width = 1152; img.height = 1728; img.decoding = 'async';
    pic.appendChild(src); pic.appendChild(img); sc.insertBefore(pic, sc.firstChild);
  }
  function destroyScene() { var p = $('bs-scene').querySelector('picture'); if (p) p.remove(); }
  var OPEN = {
    read: '(function(i){return DeckStore.get(i).then(function(x){if(!x||!x.learn)return false;L={deck:x,pending:{}};var o=x.learn.sections.findIndex(function(z){return z.status!=="done"});openLearn(x,o>=0?o:x.learn.current);return true;});})',
    cram: '(function(i){return DeckStore.get(i).then(function(x){if(!x||!x.questions||!x.questions.length)return false;var s=CramSave.load(x);if(s)resumeQuiz(x,s);else startQuiz(x,null,"all",null,true);return true;});})',
    modes: '(function(i){return DeckStore.get(i).then(function(x){if(!x)return false;return Promise.resolve(openModes(x)).then(function(){return true;});});})'
  };
  function openBook(b, mode) {
    if (!isOwner() || !engine) return;
    var tok = ++openToken, deck = mode === 'cram' ? b.cram : (mode === 'read' ? b.learn : (b.learn || b.cram));
    active = true; savedScroll = window.scrollY;
    document.body.style.overflow = 'hidden';
    app.hidden = true; study.hidden = false;
    $('bs-study-title').textContent = b.name;
    closeReader(); loadingEl.hidden = false; loadingEl.textContent = 'Opening your book…';
    buildScene();
    var tries = 0, t = setInterval(function () {
      if (tok !== openToken) { clearInterval(t); return; }
      if (engineReady && engineOk()) {
        clearInterval(t);
        var go = evalIn(OPEN[mode])(deck.id);
        go.then(function (ok) {
          if (tok !== openToken) return;
          if (!ok) { loadingEl.textContent = 'That book isn\u2019t ready on this device yet. Go back and try again in a moment.'; return; }
          loadingEl.hidden = true; host.className = 'bs-engine-host live';
        }, function () { if (tok === openToken) loadingEl.textContent = 'Could not open that book.'; });
      } else if (++tries > 100) { clearInterval(t); loadingEl.textContent = 'Could not start the study view. Go back and try again.'; }
    }, 150);
  }
  function closeBook() {
    openToken++; active = false;
    host.className = 'bs-engine-host idle';
    study.hidden = true; app.hidden = false; document.body.style.overflow = '';
    closeReader(); ambStop(); destroyScene();
    renderShelf(); window.scrollTo(0, savedScroll);
  }

  // ---------- New study (Learn) / New cram quiz from the text saved with the book ----------
  // It drives the SAME code Upload & Quiz runs (its Learn button and its Generate button) inside the hidden upload.html, starting
  // from a fresh copy of the saved text with no links to existing decks, so it only ADDS a deck: no existing deck is changed.
  // Options mirror Upload & Quiz exactly: page/slide range; for Cram also how many (10/25/50/100/Custom 1-200), type and Focus.
  var COUNTS = [10, 25, 50, 100];
  function chips(box, list, cur, onPick) {
    var row = el('div', 'bs-chips'), btns = [];
    list.forEach(function (it) {
      var c = el('button', 'bs-chip' + (it.v === cur ? ' on' : ''), it.t); c.type = 'button'; c.setAttribute('aria-pressed', String(it.v === cur));
      c.onclick = function () { btns.forEach(function (x) { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); }); c.classList.add('on'); c.setAttribute('aria-pressed', 'true'); onPick(it.v); };
      btns.push(c); row.appendChild(c);
    });
    box.appendChild(row); return row;
  }
  function newDialog(b, mode) {
    var td = textDeck(b); if (!td || !isOwner()) return;
    var sl = slidesOfDeck(td), unit = sl ? (sl[0].unit === 'Slide' ? 'slide' : 'page') : '';
    var lo = sl ? Math.min.apply(null, sl.map(function (s) { return s.n; })) : 0, hi = sl ? Math.max.apply(null, sl.map(function (s) { return s.n; })) : 0;
    var opt = { from: lo, to: hi, count: 25, type: 'mix', focus: '' };
    dialog(function (box, close) {
      var title = mode === 'learn' ? 'New study (Learn)' : 'New cram quiz';
      box.classList.add('bs-new'); box.setAttribute('aria-label', title);
      box.appendChild(el('h2', null, title));
      box.appendChild(el('p', null, 'Made from the text saved with “' + b.name + '”. It is added as a new deck in My Decks and on this book. Your other decks stay exactly as they are.'));
      var msg = el('div', 'bs-msg');
      if (sl) {
        box.appendChild(el('div', 'bs-lbl', 'Which ' + unit + 's?'));
        var rg = el('div', 'bs-range');
        var f = el('input'), t = el('input');
        [f, t].forEach(function (x) { x.type = 'number'; x.inputMode = 'numeric'; x.min = lo; x.max = hi; });
        f.value = lo; t.value = hi; f.setAttribute('aria-label', 'From ' + unit); t.setAttribute('aria-label', 'To ' + unit);
        var all = el('button', 'bs-chip on', 'All'); all.type = 'button';
        var cnt = el('div', 'bs-hint');
        function sync() {
          var a = parseInt(f.value, 10), z = parseInt(t.value, 10);
          if (!isFinite(a)) a = lo; if (!isFinite(z)) z = hi;
          a = Math.max(lo, Math.min(hi, a)); z = Math.max(lo, Math.min(hi, z)); if (a > z) { var k = a; a = z; z = k; }
          opt.from = a; opt.to = z;
          var n = sl.filter(function (s) { return s.n >= a && s.n <= z; }).length;
          cnt.textContent = (a === lo && z === hi ? 'All ' : '') + n + ' ' + unit + (n === 1 ? '' : 's') + ' (' + unit + 's ' + a + '–' + z + ' of ' + hi + ')';
          all.classList.toggle('on', a === lo && z === hi);
        }
        f.oninput = t.oninput = sync; f.onchange = t.onchange = function () { sync(); f.value = opt.from; t.value = opt.to; };
        all.onclick = function () { f.value = lo; t.value = hi; sync(); };
        rg.appendChild(el('span', null, 'From')); rg.appendChild(f); rg.appendChild(el('span', null, 'to')); rg.appendChild(t); rg.appendChild(all);
        box.appendChild(rg); box.appendChild(cnt); sync();
      } else {
        box.appendChild(el('div', 'bs-hint', 'This file\u2019s text has no slide or page numbers, so the whole file is used.'));
      }
      if (mode === 'cram') {
        box.appendChild(el('div', 'bs-lbl', 'How many questions?'));
        var cust = el('input'); cust.type = 'number'; cust.inputMode = 'numeric'; cust.min = 1; cust.max = 200; cust.placeholder = '1–200'; cust.className = 'bs-cust'; cust.hidden = true; cust.setAttribute('aria-label', 'Custom number of questions');
        chips(box, COUNTS.map(function (n) { return { v: n, t: String(n) }; }).concat([{ v: 'c', t: 'Custom' }]), 25, function (v) {
          cust.hidden = v !== 'c'; if (v === 'c') { cust.focus(); opt.count = null; } else opt.count = v;
        });
        cust.oninput = function () { var n = parseInt(cust.value, 10); opt.count = isFinite(n) && n >= 1 && n <= 200 ? n : null; };
        box.appendChild(cust);
        box.appendChild(el('div', 'bs-lbl', 'Question type'));
        chips(box, [{ v: 'mix', t: 'Mix' }, { v: 'mc', t: 'Multiple choice' }, { v: 'short', t: 'Short answer' }], 'mix', function (v) { opt.type = v; });
        box.appendChild(el('div', 'bs-lbl', 'Focus on (optional)'));
        var fo = el('textarea'); fo.maxLength = 300; fo.rows = 2; fo.placeholder = 'e.g. positioning, exposure factors'; fo.setAttribute('aria-label', 'Focus on (optional)');
        fo.oninput = function () { opt.focus = fo.value.slice(0, 300); };
        box.appendChild(fo);
      }
      box.appendChild(el('div', 'bs-hint', mode === 'learn' ? 'Uses the AI one section at a time while you study, like Upload & Quiz.' : 'Uses the AI, like Upload & Quiz. Bigger quizzes take a few minutes.'));
      box.appendChild(msg);
      var acts = el('div', 'bs-acts'), cancel = el('button', null, 'Cancel'), go = el('button', 'go', mode === 'learn' ? 'Start Learn' : 'Make quiz');
      cancel.type = go.type = 'button'; cancel.onclick = close;
      go.onclick = function () {
        if (mode === 'cram' && !opt.count) { msg.textContent = 'Pick how many questions (1–200).'; return; }
        close(); generate(b, td, mode, sl ? opt.from : 0, sl ? opt.to : 0, opt);
      };
      acts.appendChild(cancel); acts.appendChild(go); box.appendChild(acts);
    });
  }
  var GEN = '(function(id,name,mode,from,to,count,type,focus){return DeckStore.get(id).then(function(d){' +
    'if(!d||!d.src||!d.src.parts||!d.src.parts.length)return "notext";' +
    'exitDeckCtx();var x=extractedFromDeck(d);if(!x)return "notext";' +
    'x.learnId=null;x.cramId=null;x.deckName=name||null;x.byRange={};' +                       // fresh: no links to existing decks
    'var full=fullRange(x);if(full){x.range=(from&&to)?clampRange(full,from,to).r:full;applyRange(x);}' +
    'extracted=x;studyCtx={learn:null,cram:null,name:deckNameFor(x)};renderDeckCtx();showScreen("upload");' +
    'if(mode==="learn"){$("learnBtn").click();return "ok";}' +
    'pickMode("cram");genOpts.count=count;genOpts.type=type;' +
    'var std=[10,25,50,100].indexOf(count)>=0;' +
    'document.querySelectorAll("#countChips .chip").forEach(function(c){c.classList.toggle("active",std?c.dataset.v===String(count):c.dataset.v==="custom");});' +
    'var cc=$("customCount");if(cc){cc.classList.toggle("hidden",std);if(!std)cc.value=count;}' +
    'document.querySelectorAll("#typeChips .chip").forEach(function(c){c.classList.toggle("active",c.dataset.v===type);});' +
    '$("focus").value=focus||"";updateGenBtn();$("genBtn").click();' +
    'setTimeout(function(){var s=$("genStatus")||$("genBtn");if(s)s.scrollIntoView({block:"center"});},60);return "ok";' +
    '});})';
  function generate(b, td, mode, from, to, opt) {
    if (!isOwner() || !engine) return;
    var tok = ++openToken;
    active = true; savedScroll = window.scrollY;
    document.body.style.overflow = 'hidden';
    app.hidden = true; study.hidden = false;
    $('bs-study-title').textContent = b.name;
    closeReader(); loadingEl.hidden = false; loadingEl.textContent = mode === 'learn' ? 'Setting up your new study…' : 'Getting your new quiz ready…';
    buildScene();
    var tries = 0, t = setInterval(function () {
      if (tok !== openToken) { clearInterval(t); return; }
      if (engineReady && engineOk()) {
        clearInterval(t);
        evalIn(GEN)(td.id, b.name, mode, from, to, opt.count || 25, opt.type || 'mix', opt.focus || '').then(function (r) {
          if (tok !== openToken) return;
          if (r !== 'ok') { loadingEl.textContent = 'This book\u2019s saved text isn\u2019t on this device yet. Go back and try again in a moment.'; return; }
          loadingEl.hidden = true; host.className = 'bs-engine-host live';
        }, function () { if (tok === openToken) loadingEl.textContent = 'Could not start. Go back and try again.'; });
      } else if (++tries > 100) { clearInterval(t); loadingEl.textContent = 'Could not start the study view. Go back and try again.'; }
    }, 150);
  }

  // ---------- Read slides: the slide-by-slide text the app already saves with each deck (deck.src.parts) ----------
  // Upload & Quiz stores every slide/page as one part starting "--- Slide N ---" (PowerPoint) or "--- Page N ---" (PDF).
  // Read-only here: nothing is written to the deck. Pictures and layout are not part of the saved text.
  var MARK = /^--- (Slide|Page) (\d+) ---\n?/;
  function slidesOfDeck(d) {
    var parts = d && d.src && Array.isArray(d.src.parts) ? d.src.parts : null;
    if (!parts || !parts.length) return null;
    var out = [];
    parts.forEach(function (p) {
      var m = typeof p === 'string' && p.match(MARK); if (!m) return;
      var body = p.slice(m[0].length), notes = '', k = body.indexOf('\n[Notes] ');
      if (k >= 0) { notes = body.slice(k + 9).trim(); body = body.slice(0, k); }
      body = body.trim(); if (body === '(no text)') body = '';
      out.push({ n: parseInt(m[2], 10), unit: m[1], text: body, notes: notes });
    });
    return out.length ? out : null;
  }
  function slidesOf(b) {
    var best = null;
    decksOf(b).forEach(function (d) { var s = slidesOfDeck(d); if (s && (!best || s.length > best.length)) best = s; });
    return best;
  }
  var R = { slides: null, i: 0, q: '', key: '' };
  var readerEl = $('bs-reader');
  function readKey(b) { return 'xrs-bs-read-' + hash(b.key); }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function marked(t, q) {
    var h = esc(t); if (!q) return h;
    var re = new RegExp(esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    return h.replace(re, function (x) { return '<mark>' + x + '</mark>'; });
  }
  function openReader(b) {
    var slides = slidesOf(b); if (!slides || !isOwner()) return;
    openToken++; active = true; savedScroll = window.scrollY;
    document.body.style.overflow = 'hidden';
    app.hidden = true; study.hidden = false; loadingEl.hidden = true; host.className = 'bs-engine-host idle';
    $('bs-study-title').textContent = b.name;
    buildScene();
    R.slides = slides; R.q = ''; R.key = readKey(b);
    var last = parseInt(get(R.key), 10);
    R.i = isFinite(last) && last >= 0 && last < slides.length ? last : 0;
    var sel = $('bs-r-jump'); sel.textContent = '';
    slides.forEach(function (s, i) {
      var o = document.createElement('option'); o.value = i;
      var first = (s.text.split('\n')[0] || '').slice(0, 40);
      o.textContent = s.unit + ' ' + s.n + (first ? ' · ' + first : ''); sel.appendChild(o);
    });
    $('bs-r-q').value = ''; $('bs-r-hits').hidden = true; $('bs-r-hits').textContent = '';
    readerEl.hidden = false;
    paintSlide(false);
  }
  function paintSlide(focus) {
    var s = R.slides[R.i], n = R.slides.length;
    $('bs-r-label').textContent = s.unit + ' ' + s.n;
    $('bs-r-pos').textContent = (R.i + 1) + ' / ' + n;
    $('bs-r-text').innerHTML = s.text ? marked(s.text, R.q) : '<span class="bs-r-empty">No text on this slide (it may be a picture).</span>';
    var nt = $('bs-r-notes');
    if (s.notes) { nt.hidden = false; nt.innerHTML = '<b>Speaker notes</b><br>' + marked(s.notes, R.q); } else { nt.hidden = true; nt.textContent = ''; }
    $('bs-r-prev').disabled = R.i === 0; $('bs-r-next').disabled = R.i === n - 1;
    $('bs-r-jump').value = String(R.i);
    try { localStorage.setItem(R.key, String(R.i)); } catch (e) {}
    readerEl.querySelector('.bs-r-scroll').scrollTop = 0;
    if (focus) $('bs-r-card').focus({ preventScroll: true });
  }
  function go(i) { if (!R.slides) return; R.i = Math.max(0, Math.min(R.slides.length - 1, i)); paintSlide(true); }
  function search(q) {
    R.q = q.trim(); var box = $('bs-r-hits'); box.textContent = '';
    if (R.q.length < 2) { box.hidden = true; paintSlide(false); return; }
    var lq = R.q.toLowerCase(), hits = [];
    R.slides.forEach(function (s, i) { var all = s.text + '\n' + s.notes, k = all.toLowerCase().indexOf(lq); if (k >= 0) hits.push({ i: i, s: s, k: k, all: all }); });
    box.hidden = false;
    box.appendChild(el('div', 'bs-r-hcount', hits.length ? hits.length + (hits.length === 1 ? ' slide matches' : ' slides match') : 'No slides match “' + R.q + '”'));
    hits.slice(0, 60).forEach(function (h) {
      var bt = el('button', 'bs-r-hit'); bt.type = 'button';
      var a = Math.max(0, h.k - 30), snip = (a ? '…' : '') + h.all.slice(a, h.k + R.q.length + 50).replace(/\s+/g, ' ') + '…';
      bt.innerHTML = '<b>' + h.s.unit + ' ' + h.s.n + '</b> ' + marked(snip, R.q);
      bt.onclick = function () { box.hidden = true; go(h.i); };
      box.appendChild(bt);
    });
    paintSlide(false);
  }
  function closeReader() { readerEl.hidden = true; R.slides = null; }
  $('bs-r-prev').onclick = function () { go(R.i - 1); };
  $('bs-r-next').onclick = function () { go(R.i + 1); };
  $('bs-r-jump').onchange = function () { go(parseInt(this.value, 10) || 0); };
  var sT = 0;
  $('bs-r-q').addEventListener('input', function () { var v = this.value; clearTimeout(sT); sT = setTimeout(function () { search(v); }, 200); });
  $('bs-r-q').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(sT); search(this.value); this.blur(); } });
  document.addEventListener('keydown', function (e) {
    if (!R.slides || readerEl.hidden || /INPUT|SELECT|TEXTAREA/.test((e.target || {}).tagName || '')) return;
    if (e.key === 'ArrowRight') go(R.i + 1); else if (e.key === 'ArrowLeft') go(R.i - 1);
  });
  // Swipe left/right on the slide to turn pages.
  (function () {
    var x0 = null, y0 = 0, card = $('bs-r-card');
    card.addEventListener('touchstart', function (e) { var t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; }, { passive: true });
    card.addEventListener('touchend', function (e) {
      if (x0 == null) return; var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(R.i + (dx < 0 ? 1 : -1));
    }, { passive: true });
  })();

  // ---------- ambiance (opt-in, muted every load, starts only from a tap) ----------
  var ambBtn = $('bs-amb');
  function vol() { var v = parseFloat(get(VOL_KEY)); return isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.35; }
  function ambStart() {
    if (!audio) {
      audio = new Audio(); audio.loop = true; audio.preload = 'auto';
      var ok = audio.canPlayType && /^(maybe|probably)$/.test(audio.canPlayType('audio/ogg; codecs="vorbis"'));
      audio.src = (ok ? AMBIANCE.ogg : AMBIANCE.mp3) + '?v=' + AMBIANCE.v;
    }
    audio.volume = Math.min(1, vol() * 2);
    var p = audio.play(); if (p && p.catch) p.catch(function () { ambStop(); });
    ambBtn.setAttribute('aria-pressed', 'true'); ambBtn.textContent = '♪ Ambiance on';
  }
  function ambStop() {
    if (audio) { try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e) {} audio = null; }
    ambBtn.setAttribute('aria-pressed', 'false'); ambBtn.textContent = '♪ Add ambiance';
  }
  ambBtn.onclick = function () { if (audio) ambStop(); else ambStart(); };
  document.addEventListener('visibilitychange', function () { if (document.hidden && audio) ambStop(); });

  // ---------- gate ----------
  function unlock() {
    gate.hidden = true; app.hidden = active; if (active) study.hidden = false;
    renderShelf(); startEngine();
  }
  function lock() {
    openToken++; active = false; openKey = null;
    closeReader(); ambStop(); destroyScene(); stopEngine();
    shelves.textContent = ''; statusEl.textContent = ''; $('bs-study-title').textContent = '';
    app.hidden = true; study.hidden = true; document.body.style.overflow = ''; gate.hidden = false;
  }
  function evaluate() { if (isOwner()) { if (!engine) unlock(); } else lock(); }

  $('bs-back').onclick = closeBook;
  var rt = 0; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (!active) renderShelf(); }, 150); });

  evaluate();
  if (window.XRS && XRS.on) XRS.on(function () { evaluate(); });
})();
