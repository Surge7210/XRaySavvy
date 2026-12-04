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
    var v; try { v = JSON.parse(get(DECKS_KEY) || '[]'); } catch (e) { v = []; }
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

  // GROUPING RULE (conservative; it never changes any deck, it only decides which two decks share one book):
  //  1. A Learn deck and a Cram deck that point at each other (learn.cramId / cram.learnId, which the app sets itself) share a book.
  //  2. Leftovers pair up only when they have the same source file name AND that file has exactly one unpaired Learn deck and
  //     exactly one unpaired Cram deck. Anything ambiguous stays a single-mode book.
  //  Decks from a saved shared link only pair with decks from the same link. A book never holds more than one Learn and one Cram.
  function sameShare(a, b) { return String(a.sourceShareId || '') === String(b.sourceShareId || ''); }
  function buildBooks(decks) {
    var learns = decks.filter(isLearn), crams = decks.filter(function (d) { return !isLearn(d); });
    var used = {}, books = [], loose = [];
    learns.forEach(function (L) {
      var c = L.cramId && crams.filter(function (x) { return x.id === L.cramId && !used[x.id] && sameShare(L, x); })[0];
      if (!c) c = crams.filter(function (x) { return !used[x.id] && x.learnId === L.id && sameShare(L, x); }).sort(function (a, b) { return stamp(b).localeCompare(stamp(a)); })[0];
      if (c) { used[c.id] = 1; books.push({ learn: L, cram: c }); } else loose.push(L);
    });
    var restC = crams.filter(function (x) { return !used[x.id]; });
    var bySrc = {};
    function slot(d, k) { var n = sourceName(d).trim().toLowerCase(); if (!n) return; (bySrc[n] = bySrc[n] || { l: [], c: [] })[k].push(d); }
    loose.forEach(function (d) { slot(d, 'l'); }); restC.forEach(function (d) { slot(d, 'c'); });
    var paired = {};
    Object.keys(bySrc).forEach(function (n) {
      var g = bySrc[n];
      if (g.l.length === 1 && g.c.length === 1 && sameShare(g.l[0], g.c[0])) { books.push({ learn: g.l[0], cram: g.c[0] }); paired[g.l[0].id] = paired[g.c[0].id] = 1; }
    });
    loose.forEach(function (d) { if (!paired[d.id]) books.push({ learn: d, cram: null }); });
    restC.forEach(function (d) { if (!paired[d.id]) books.push({ learn: null, cram: d }); });
    books.forEach(function (b) {
      var m = b.learn || b.cram;
      b.key = (b.learn || b.cram).id;
      b.name = String((b.learn && b.learn.name) || (b.cram && b.cram.name) || 'Untitled deck');
      b.ms = Math.max.apply(null, [b.learn, b.cram].filter(Boolean).map(stampMs));   // combined book: the newer of its two decks
      b.stamp = b.ms ? new Date(b.ms).toISOString() : '';
      b.share = m.sourceShareId || null;
    });
    return books.sort(function (a, b) { return (b.ms - a.ms) || String(a.key).localeCompare(String(b.key)); });   // newest first
  }
  function booksNow() { return buildBooks(readDecks()); }
  function decksOf(b) { return [b.learn, b.cram].filter(Boolean); }

  // ---------- shelf: books lie flat in stacks on wooden boards; tap a spine to open its detail card ----------
  var PER_BOARD = 7, openKey = null, savedScroll = 0;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function normTitle(t) { return String(t || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function kindOf(b) { return b.learn && b.cram ? 'Read + Cram' : b.learn ? 'Read only' : 'Cram only'; }
  function tagOf(b) { return b.learn && b.cram ? 'READ · CRAM' : b.learn ? 'READ' : 'CRAM'; }
  function fmtDate(iso) {
    var t = Date.parse(iso || ''); if (isNaN(t)) return '';
    var d = new Date(t), o = { month: 'short', day: 'numeric' };
    if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
    try { return d.toLocaleDateString(undefined, o); } catch (e) { return d.toDateString(); }
  }
  function doneSections(b) { return b.learn.learn.sections.filter(function (s) { return s.status === 'done'; }).length; }
  function lastScore(d) { var a = d && d.attempts; return a && a.length ? a[a.length - 1] : null; }

  function detailEl(b, sameCount) {
    var d = el('div', 'bs-detail'); d.id = 'bs-d-' + b.key; d.setAttribute('role', 'region'); d.setAttribute('aria-label', 'Details for ' + b.name);
    d.appendChild(el('h3', 'bs-d-title', b.name));
    var qn = b.cram ? b.cram.questions.length : 0;
    d.appendChild(el('div', 'bs-d-sub', [kindOf(b), qn ? qn + ' questions' : '', fmtDate(b.stamp) ? 'updated ' + fmtDate(b.stamp) : ''].filter(Boolean).join(' · ')));
    if (sameCount > 1) d.appendChild(el('div', 'bs-d-note', sameCount === 2 ? 'Another book has this same name.' : (sameCount - 1) + ' other books have this same name.'));
    var rows = el('dl', 'bs-d-rows');
    function row(k, v) { if (!v) return; rows.appendChild(el('dt', null, k)); rows.appendChild(el('dd', null, v)); }
    row('What it is', b.learn && b.cram ? 'Read (Learn) deck + Cram quiz for the same chapter' : b.learn ? 'Read (Learn) deck only, no Cram quiz yet' : 'Cram quiz only, no Read deck');
    if (b.learn) { var n = b.learn.learn.sections.length; row('Read', n + ' sections · ' + doneSections(b) + ' done'); }
    if (b.cram) { var ls = lastScore(b.cram); row('Cram quiz', qn + ' questions' + (ls ? ' · last ' + ls.score + '/' + ls.total : '') + (b.cram.missed && b.cram.missed.length ? ' · ' + b.cram.missed.length + ' missed' : '')); }
    var sl = slidesOf(b);
    row('Slide text', sl ? sl.length + ' slides saved (text only, no pictures)' : '');
    row('Source file', sourceName(b.learn || b.cram));
    d.appendChild(rows);
    var go = el('div', 'bs-d-go');
    if (sl) { var rs = el('button', 'bs-d-btn slides', '📜 Read slides (' + sl.length + ')'); rs.type = 'button'; rs.onclick = function () { openReader(b); }; go.appendChild(rs); }
    function big(cls, text, fn, off) { var x = el('button', 'bs-d-btn ' + cls, text); x.type = 'button'; if (off) x.disabled = true; else x.onclick = fn; go.appendChild(x); return x; }
    if (b.learn) big('read', '📖 Read (Learn)', function () { openBook(b, 'read'); });
    var cb = null;
    if (b.cram) {
      cb = big('cram', '⚡ Cram quiz', function () { openBook(b, 'cram'); }, !qn);
      if (engineReady && qn && cramSessionFor(b.cram)) cb.textContent = '⚡ Resume Cram quiz';
    }
    d.appendChild(go);
    var more = el('button', 'bs-link', 'More study options'); more.type = 'button'; more.onclick = function () { openBook(b, 'modes'); }; d.appendChild(more);
    var ed = el('div', 'bs-d-edit');
    var rn = el('button', 'bs-d-small', '✎ Rename'); rn.type = 'button'; rn.onclick = function () { renameDialog(b); };
    var dl = el('button', 'bs-d-small del', '🗑 Delete'); dl.type = 'button'; dl.onclick = function () { deleteDialog(b); };
    ed.appendChild(rn); ed.appendChild(dl); d.appendChild(ed);
    return d;
  }

  function dimsOf(b) { return { w: 44 + hash(b.key) % 9, h: 158 + hash(b.key + 'h') % 38 }; }
  function spineEl(b) {
    var pal = LEATHERS[hash(sourceName(b.learn || b.cram)) % LEATHERS.length], isOpen = openKey === b.key, dm = dimsOf(b);
    var wrap = el('div', 'bs-book' + (isOpen ? ' sel' : '')); wrap.setAttribute('data-key', b.key);
    wrap.style.setProperty('--b', pal[0]); wrap.style.setProperty('--g', pal[1]);
    wrap.style.setProperty('--bw', dm.w + 'px'); wrap.style.setProperty('--bh', dm.h + 'px');
    var btn = el('button', 'bs-spine'); btn.type = 'button';
    btn.setAttribute('aria-expanded', String(isOpen)); btn.setAttribute('aria-controls', 'bs-d-' + b.key);
    btn.setAttribute('aria-label', b.name + ', ' + kindOf(b) + (isOpen ? ', open' : ''));
    var tag = el('span', 'bs-sp-tag' + (b.learn && b.cram ? ' two' : ''));
    if (b.learn && b.cram) { tag.appendChild(el('span', null, 'READ')); tag.appendChild(el('span', null, 'CRAM')); } else tag.textContent = tagOf(b);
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
    var both = b.learn && b.cram;
    dialog(function (box, close) {
      box.appendChild(el('h2', null, 'Rename book'));
      box.setAttribute('aria-label', 'Rename book');
      box.appendChild(el('p', null, (both ? 'The title changes on both the Read (Learn) deck and the Cram quiz. ' : 'Only the title changes. ') + 'Your questions, progress and notes stay exactly as they are.'));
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
    var both = b.learn && b.cram;
    dialog(function (box, close) {
      box.setAttribute('aria-label', 'Delete book');
      box.appendChild(el('h2', null, 'Delete this book?'));
      var p = el('p'); p.appendChild(document.createTextNode('“')); p.appendChild(el('span', 'bs-name', b.name)); p.appendChild(document.createTextNode('” will be removed from this device and from your account' + (both ? ', both the Read (Learn) deck and the Cram quiz.' : '.')));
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
        msg.textContent = 'Backup saved' + (both ? ' (both decks)' : '') + '. On iPhone choose “Save to Files”. Restore it with Import in My Decks.';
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
    var a = slidesOfDeck(b.learn), c = slidesOfDeck(b.cram);
    if (a && c) return a.length >= c.length ? a : c;
    return a || c;
  }
  var R = { slides: null, i: 0, q: '', key: '' };
  var readerEl = $('bs-reader');
  function readKey(b) { return 'xrs-bs-read-' + b.key; }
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
      o.textContent = 'Slide ' + s.n + (first ? ' · ' + first : ''); sel.appendChild(o);
    });
    $('bs-r-q').value = ''; $('bs-r-hits').hidden = true; $('bs-r-hits').textContent = '';
    readerEl.hidden = false;
    paintSlide(false);
  }
  function paintSlide(focus) {
    var s = R.slides[R.i], n = R.slides.length;
    $('bs-r-label').textContent = 'Slide ' + s.n + (s.unit === 'Page' ? ' (PDF page ' + s.n + ')' : '');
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
      bt.innerHTML = '<b>Slide ' + h.s.n + '</b> ' + marked(snip, R.q);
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
