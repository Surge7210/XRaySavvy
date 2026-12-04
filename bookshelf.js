/* My Room bookshelf (private preview). Owner only. No new tables: books are the saved decks the owner already has.
 * Storage: decks live in this browser (localStorage "xraysavvy.decks.v1") and sync to the Supabase `decks` table.
 * Rename / delete / study all go through a hidden copy of upload.html (the "engine"), so they behave exactly like
 * My Decks and Upload & Quiz (same DeckStore, same account sync, same tombstones). Nothing is written by this file directly. */
(function () {
  'use strict';
  var OWNER_ID = 'd08e9b9c-3e14-45f5-8ad0-44df864ff0ee'; // same public, non-secret id index.html uses for the cozy trial
  var DECKS_KEY = 'xraysavvy.decks.v1';
  var VOL_KEY = 'xrs-cozy-live-vol';
  var AMBIANCE = { v: '20261203b', ogg: './assets/ambiance-cabin-loop.ogg', mp3: './assets/ambiance-cabin-loop.mp3' };
  var POSTER = './assets/bg-cabin-poster.jpg';
  var LEATHERS = [
    ['#7a2e2a', '#e6c27a'], ['#2f5d4a', '#e8d39a'], ['#2b4560', '#e6c27a'], ['#5b3a5e', '#efd9a0'],
    ['#9a5f24', '#fbe3a8'], ['#2f5f66', '#f0dca4'], ['#5d6030', '#f2e2a8']
  ];

  var $ = function (id) { return document.getElementById(id); };
  var gate = $('bs-gate'), app = $('bs-app'), shelves = $('bs-shelves'), statusEl = $('bs-status'), editBtn = $('bs-edit');
  var study = $('bs-study'), host = $('bs-engine-host'), loadingEl = $('bs-loading');
  var engine = null, engineReady = false, editing = false, active = false, syncTimer = 0, openToken = 0;
  var sceneVideo = null, audio = null;

  function isOwner() { return !!(window.XRS && XRS.user && XRS.user.id === OWNER_ID); }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  // ---------- reading decks (read-only) ----------
  function readDecks() {
    var v; try { v = JSON.parse(get(DECKS_KEY) || '[]'); } catch (e) { v = []; }
    if (!Array.isArray(v)) return [];
    return v.filter(function (d) { return d && d.id && Array.isArray(d.questions) && !d.demo; })
      .sort(function (a, b) { return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')); });
  }
  function hash(s) { var h = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
  function sourceName(d) {
    var s = (d.src && d.src.fileName) || (d.source && (d.source.fileName || d.source.name)) || d.sourceTitle || d.name || '';
    return String(s);
  }
  function isLearn(d) { return d.mode === 'learn' && !!d.learn; }

  // ---------- shelf ----------
  function cols() { var w = window.innerWidth; return w < 480 ? 3 : w < 760 ? 4 : 5; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function bookEl(d) {
    var learn = isLearn(d), pal = LEATHERS[hash(sourceName(d)) % LEATHERS.length];
    var wrap = el('div', 'bs-book');
    wrap.style.setProperty('--b', pal[0]); wrap.style.setProperty('--g', pal[1]);
    wrap.style.setProperty('--h', (146 + (hash(d.id) % 5) * 5) + 'px');
    var name = String(d.name || 'Untitled deck');
    var b = el('button', 'bs-book-btn'); b.type = 'button'; b.setAttribute('aria-label', 'Open book: ' + name);
    var c = el('span', 'bs-cover');
    c.appendChild(el('span', 'bs-ribbon'));
    c.appendChild(el('span', 'bs-type', learn ? 'Learn' : 'Cram'));
    c.appendChild(el('span', 'bs-title', name));
    var n = d.questions.length, meta = learn ? (d.learn.sections ? d.learn.sections.length + ' sections' : '') : '';
    c.appendChild(el('span', 'bs-meta', (meta ? meta + ' · ' : '') + n + ' q'));
    b.appendChild(c);
    b.onclick = function () { if (!editing) openBook(d.id); };
    wrap.appendChild(b);
    var tools = el('div', 'bs-tools');
    var r = el('button', 'bs-tool', '✎'); r.type = 'button'; r.setAttribute('aria-label', 'Rename ' + name);
    r.onclick = function () { renameDialog(d); };
    var x = el('button', 'bs-tool del', '🗑'); x.type = 'button'; x.setAttribute('aria-label', 'Delete ' + name);
    x.onclick = function () { deleteDialog(d); };
    tools.appendChild(r); tools.appendChild(x); wrap.appendChild(tools);
    return wrap;
  }

  function renderShelf() {
    if (!isOwner()) return;
    var decks = readDecks(), n = cols(), rows = Math.max(2, Math.ceil(decks.length / n));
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
  function renameDialog(d) {
    dialog(function (box, close) {
      var h = el('h2', null, 'Rename book'); box.appendChild(h);
      box.setAttribute('aria-label', 'Rename book');
      var p = el('p', null, 'Only the title changes. Your questions, progress and notes stay exactly as they are.'); box.appendChild(p);
      var inp = el('input'); inp.type = 'text'; inp.maxLength = 120; inp.value = String(d.name || ''); inp.setAttribute('aria-label', 'Book title'); box.appendChild(inp);
      var msg = el('div', 'bs-msg'); box.appendChild(msg);
      var acts = el('div', 'bs-acts'), cancel = el('button', null, 'Cancel'), save = el('button', 'go', 'Save');
      cancel.type = 'button'; save.type = 'button'; cancel.onclick = close;
      save.onclick = function () {
        var name = inp.value.replace(/\s+/g, ' ').trim().slice(0, 120);
        if (!name) { msg.textContent = 'Give the book a title.'; return; }
        if (name === d.name) { close(); return; }
        save.disabled = true;
        doRename(d, name).then(function () { close(); renderShelf(); }, function () { save.disabled = false; msg.textContent = 'Could not rename. Try again.'; });
      };
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); save.click(); } });
      acts.appendChild(cancel); acts.appendChild(save); box.appendChild(acts);
      setTimeout(function () { inp.focus(); inp.select(); }, 30);
    });
  }
  function backupJson(d) {
    return JSON.stringify({ app: 'XRaySavvy', version: 1, exportedAt: new Date().toISOString(), decks: [d] }, null, 2);
  }
  function deleteDialog(d) {
    dialog(function (box, close) {
      box.setAttribute('aria-label', 'Delete book');
      box.appendChild(el('h2', null, 'Delete this book?'));
      var p = el('p'); p.appendChild(document.createTextNode('“')); p.appendChild(el('span', 'bs-name', d.name || 'Untitled deck')); p.appendChild(document.createTextNode('” will be removed from this device and from your account.'));
      box.appendChild(p);
      box.appendChild(el('p', null, 'This works like Delete in My Decks and can\u2019t be undone. Your original file is not touched.' + (d.sourceShareId ? ' It is a saved shared link, so the Learn and Cram copies of it are removed together. The original stays with whoever shared it.' : '')));
      var msg = el('div', 'bs-msg'); box.appendChild(msg);
      var acts = el('div', 'bs-acts');
      var bk = el('button', null, 'Download backup'), keep = el('button', 'go', 'Keep it'), del = el('button', 'danger', 'Delete');
      bk.type = keep.type = del.type = 'button';
      bk.onclick = function () {
        var a = document.createElement('a'), u = URL.createObjectURL(new Blob([backupJson(d)], { type: 'application/json' }));
        a.href = u; a.download = 'xraysavvy-book-backup-' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 5000);
        msg.textContent = 'Backup saved. On iPhone choose “Save to Files”. You can restore it with Import in My Decks.';
      };
      keep.onclick = close;
      del.onclick = function () {
        del.disabled = true;
        doDelete(d).then(function () { close(); renderShelf(); }, function () { del.disabled = false; msg.textContent = 'Could not delete. Try again.'; });
      };
      acts.appendChild(bk); acts.appendChild(keep); acts.appendChild(del); box.appendChild(acts);
      setTimeout(function () { keep.focus(); }, 30);
    });
  }

  // ---------- rename / delete: the same calls My Decks makes ----------
  function needEngine() { return engineReady && engineOk() ? Promise.resolve() : Promise.reject(new Error('engine not ready')); }
  function doRename(d, name) {
    return needEngine().then(function () {
      if (d.sourceShareId) return evalIn('(function(s,n){return XRS.savedShares.rename(s,n)})')(d.sourceShareId, name);
      return evalIn('(function(i,n){return DeckStore.rename(i,n)})')(d.id, name);
    });
  }
  function doDelete(d) {
    return needEngine().then(function () {
      if (d.sourceShareId) return evalIn('(function(s){return XRS.savedShares.remove(s)})')(d.sourceShareId);
      return evalIn('(function(i){return DeckStore.remove(i)})')(d.id);
    });
  }

  // ---------- cabin study view ----------
  function stillMode() {
    return !!((window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || (navigator.connection && navigator.connection.saveData));
  }
  function buildScene() {
    var sc = $('bs-scene'), poster = sc.querySelector('.bs-poster');
    if (!poster.getAttribute('src')) poster.src = POSTER;
    if (stillMode()) { sc.classList.add('still'); return; }
    if (!sceneVideo) {
      sceneVideo = document.createElement('video');
      sceneVideo.muted = true; sceneVideo.loop = true; sceneVideo.playsInline = true; sceneVideo.autoplay = true;
      sceneVideo.setAttribute('muted', ''); sceneVideo.setAttribute('playsinline', ''); sceneVideo.preload = 'metadata'; sceneVideo.poster = POSTER;
      sceneVideo.innerHTML = '<source src="./assets/bg-cabin-loop.mp4" type="video/mp4"><source src="./assets/bg-cabin-loop.webm" type="video/webm">';
      sc.insertBefore(sceneVideo, poster);
      var pr = sceneVideo.play(); if (pr && pr.catch) pr.catch(function () {});
    }
  }
  function destroyScene() {
    if (sceneVideo) { try { sceneVideo.pause(); sceneVideo.removeAttribute('src'); sceneVideo.innerHTML = ''; sceneVideo.load(); } catch (e) {} sceneVideo.remove(); sceneVideo = null; }
  }
  function openBook(id) {
    if (!isOwner() || !engine) return;
    var tok = ++openToken;
    active = true;
    document.body.style.overflow = 'hidden';
    app.hidden = true; study.hidden = false;
    var d = readDecks().filter(function (x) { return x.id === id; })[0];
    $('bs-study-title').textContent = d ? d.name : '';
    loadingEl.hidden = false; loadingEl.textContent = 'Opening your book…';
    buildScene();
    var tries = 0, t = setInterval(function () {
      if (tok !== openToken) { clearInterval(t); return; }
      if (engineReady && engineOk()) {
        clearInterval(t);
        var go = evalIn('(function(i){return DeckStore.get(i).then(function(d){if(!d)return false;return Promise.resolve(openModes(d)).then(function(){return true;});});})')(id);
        go.then(function (ok) {
          if (tok !== openToken) return;
          if (!ok) { loadingEl.textContent = 'That book isn\u2019t on this device yet. Go back and try again in a moment.'; return; }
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
