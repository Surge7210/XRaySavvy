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
  var gate = $('bs-gate'), app = $('bs-app'), shelves = $('bs-shelves'), statusEl = $('bs-status'), editBtn = $('bs-edit');
  var study = $('bs-study'), host = $('bs-engine-host'), loadingEl = $('bs-loading');
  var engine = null, engineReady = false, editing = false, active = false, syncTimer = 0, openToken = 0;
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
      b.stamp = [b.learn, b.cram].filter(Boolean).map(stamp).sort().pop() || '';
      b.share = m.sourceShareId || null;
    });
    return books.sort(function (a, b) { return b.stamp.localeCompare(a.stamp); });
  }
  function booksNow() { return buildBooks(readDecks()); }
  function decksOf(b) { return [b.learn, b.cram].filter(Boolean); }

  // ---------- shelf ----------
  function cols() { var w = window.innerWidth; return w < 480 ? 3 : w < 760 ? 4 : 5; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function bookEl(b) {
    var pal = LEATHERS[hash(sourceName(b.learn || b.cram)) % LEATHERS.length];
    var wrap = el('div', 'bs-book');
    wrap.style.setProperty('--b', pal[0]); wrap.style.setProperty('--g', pal[1]);
    wrap.style.setProperty('--h', (146 + (hash(b.key) % 5) * 5) + 'px');
    var both = b.learn && b.cram;
    var btn = el('button', 'bs-book-btn'); btn.type = 'button';
    btn.setAttribute('aria-label', 'Open book: ' + b.name + (both ? ' (Read or Cram quiz)' : b.learn ? ' (Read)' : ' (Cram quiz)'));
    var c = el('span', 'bs-cover');
    c.appendChild(el('span', 'bs-ribbon'));
    c.appendChild(el('span', 'bs-type', both ? 'Read · Cram' : b.learn ? 'Read' : 'Cram'));
    c.appendChild(el('span', 'bs-title', b.name));
    var parts = [];
    if (b.learn) parts.push(b.learn.learn.sections.length + ' sections');
    if (b.cram) parts.push(b.cram.questions.length + ' q');
    c.appendChild(el('span', 'bs-meta', parts.join(' · ')));
    btn.appendChild(c);
    btn.onclick = function () { if (!editing) tapBook(b.key); };
    wrap.appendChild(btn);
    var tools = el('div', 'bs-tools');
    var r = el('button', 'bs-tool', '✎'); r.type = 'button'; r.setAttribute('aria-label', 'Rename ' + b.name);
    r.onclick = function () { renameDialog(b); };
    var x = el('button', 'bs-tool del', '🗑'); x.type = 'button'; x.setAttribute('aria-label', 'Delete ' + b.name);
    x.onclick = function () { deleteDialog(b); };
    tools.appendChild(r); tools.appendChild(x); wrap.appendChild(tools);
    return wrap;
  }

  function renderShelf() {
    if (!isOwner()) return;
    var decks = booksNow(), n = cols(), rows = Math.max(2, Math.ceil(decks.length / n));
    shelves.textContent = '';
    if (!decks.length) {
      var note = el('div', 'bs-empty-note');
      note.appendChild(document.createTextNode('Your shelf is empty. Upload notes in '));
      var a = el('a', null, 'Upload & Quiz'); a.href = './upload.html';
      note.appendChild(a); note.appendChild(document.createTextNode(' and each saved deck becomes a book here.'));
      shelves.appendChild(note);
    }
    var unit = el('div', 'bs-unit');
    for (var r = 0; r < rows; r++) {
      var row = el('div', 'bs-row'); row.style.setProperty('--cols', n);
      decks.slice(r * n, r * n + n).forEach(function (d) { row.appendChild(bookEl(d)); });
      unit.appendChild(row); unit.appendChild(el('div', 'bs-plank'));
    }
    shelves.appendChild(unit);
    editBtn.hidden = !decks.length;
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

  // ---------- tapping a book ----------
  // Single-mode book: goes straight in. Combined book: a small chooser first (Read or Cram quiz).
  function byKey(k) { return booksNow().filter(function (x) { return x.key === k; })[0]; }
  function tapBook(k) {
    var b = byKey(k); if (!b || !engineReady) return;
    if (b.learn && !b.cram) return openBook(b, 'read');
    if (b.cram && !b.learn) return openBook(b, 'cram');
    chooser(b);
  }
  function cramSessionFor(d) { try { return !!evalIn('(function(i){var x=DeckStore._readAll().filter(function(d){return d.id===i})[0];return !!(x&&CramSave.load(x));})')(d.id); } catch (e) { return false; } }
  function chooser(b) {
    dialog(function (box, close) {
      box.setAttribute('aria-label', 'Choose how to study');
      box.appendChild(el('h2', null, b.name));
      box.appendChild(el('p', null, 'How do you want to study this book?'));
      var done = b.learn.learn.sections.filter(function (s) { return s.status === 'done'; }).length, n = b.learn.learn.sections.length;
      var resume = cramSessionFor(b.cram), nq = b.cram.questions.length;
      var last = b.cram.attempts && b.cram.attempts.length ? b.cram.attempts[b.cram.attempts.length - 1] : null;
      function choice(cls, title, sub, fn, off) {
        var x = el('button', 'bs-choice ' + cls); x.type = 'button';
        x.appendChild(el('span', 'bs-choice-t', title)); x.appendChild(el('span', 'bs-choice-s', sub));
        if (off) x.disabled = true; else x.onclick = function () { close(); fn(); };
        box.appendChild(x);
      }
      choice('read', '📖 Read (Learn)', done >= n ? 'All ' + n + ' sections done. Review any section.' : done + ' of ' + n + ' sections done. Pick up where you left off.', function () { openBook(b, 'read'); });
      choice('cram', '⚡ Cram quiz', (resume ? 'Resume your quiz. ' : '') + nq + ' questions' + (last ? ' · last ' + last.score + '/' + last.total : ''), function () { openBook(b, 'cram'); }, !nq);
      var more = el('button', 'bs-link', 'More study options'); more.type = 'button';
      more.onclick = function () { close(); openBook(b, 'modes'); };
      box.appendChild(more);
      var acts = el('div', 'bs-acts'), cancel = el('button', null, 'Cancel'); cancel.type = 'button'; cancel.onclick = close; acts.appendChild(cancel); box.appendChild(acts);
    });
  }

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
    active = true;
    document.body.style.overflow = 'hidden';
    app.hidden = true; study.hidden = false;
    $('bs-study-title').textContent = b.name;
    loadingEl.hidden = false; loadingEl.textContent = 'Opening your book…';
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
    ambStop(); destroyScene();
    renderShelf(); window.scrollTo(0, 0);
  }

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
    openToken++; active = false; editing = false; document.body.classList.remove('bs-editing');
    ambStop(); destroyScene(); stopEngine();
    shelves.textContent = ''; statusEl.textContent = ''; $('bs-study-title').textContent = '';
    app.hidden = true; study.hidden = true; document.body.style.overflow = ''; gate.hidden = false;
  }
  function evaluate() { if (isOwner()) { if (!engine) unlock(); } else lock(); }

  editBtn.onclick = function () {
    editing = !editing;
    document.body.classList.toggle('bs-editing', editing);
    editBtn.setAttribute('aria-pressed', String(editing));
    editBtn.textContent = editing ? '✓ Done' : '✎ Edit books';
  };
  $('bs-back').onclick = closeBook;
  var rt = 0; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (!active) renderShelf(); }, 150); });

  evaluate();
  if (window.XRS && XRS.on) XRS.on(function () { evaluate(); });
})();
