/* XRaySavvy Physics Tutor (admin page; owner-only for now).
 * Upload physics decks (PDF = full slide pictures via pdf.js, PPTX = slide text + pictures inside via JSZip),
 * store compressed slide images in the PRIVATE "tutor-slides" bucket, get an AI picture description per slide,
 * ask questions answered only from the slides (with slide citations), and keep corrections.
 * Security lives on the server: Row Level Security (private.app_admins) and the Worker's JWT + admin check.
 * Rollout: PHYSICS_TUTOR_ALL_REGISTERED here AND the database flag physics_tutor_all_registered must both be on.
 */
(function () {
  'use strict';
  var PHYSICS_TUTOR_ALL_REGISTERED = false; // later: let signed-in classmates ask (read-only). Server flag must match.
  var WORKER_URL = 'https://xraysavvy-ai.opsab10.workers.dev';
  var BUCKET = 'tutor-slides';
  var MAX_W = 1600;                 // slide image max width (px)
  var MAX_IMG_BYTES = 1900000;      // bucket limit is 2 MB per image
  var FREE_STORAGE = 1024 * 1024 * 1024; // Supabase Free: 1 GB file storage
  var DESCRIBE_GAP_MS = 4500;       // ~13 calls/min, under the free per-minute limit
  var MAX_ATTEMPTS = 3;
  var PDFJS_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.4.299/legacy/build/pdf.min.mjs';
  var PDFJS_WORKER_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.4.299/legacy/build/pdf.worker.min.mjs';
  var JSZIP_URL = 'https://cdn.jsdelivr.net/npm/jszip@3.10.2/dist/jszip.min.js';

  // ---------------- tiny DOM helpers ----------------
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(text, cls, onclick) { var b = el('button', cls || 'tt-btn', text); b.type = 'button'; if (onclick) b.onclick = onclick; return b; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function richText(s) { return esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>'); }
  function mb(n) { return (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB'; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function rid() { return Math.random().toString(36).slice(2, 8); }

  // ---------------- data layer (real Supabase, or an in-memory mock for tests/screenshots) ----------------
  var api = null;
  function realApi() {
    async function sb() { return XRS.client(); }
    async function token() { var s = (await (await sb()).auth.getSession()).data.session; if (!s) throw new Error('Please log in again.'); return s.access_token; }
    function chk(r) { if (r.error) throw r.error; return r.data; }
    return {
      decks: async function () { return chk(await (await sb()).from('tutor_decks').select('id,name,source_type,created_at').order('name')); },
      slideStatus: async function () { return chk(await (await sb()).from('tutor_slides').select('id,deck_id,slide_no,desc_status,image_bytes').limit(5000)); },
      slides: async function (deckId) { return chk(await (await sb()).from('tutor_slides').select('id,deck_id,slide_no,image_path,image_bytes,text_content,picture_desc,desc_status,desc_error,desc_attempts,edited').eq('deck_id', deckId).order('slide_no')); },
      slide: async function (id) { return chk(await (await sb()).from('tutor_slides').select('id,deck_id,slide_no,image_path,text_content,picture_desc,desc_status,desc_attempts,tutor_decks(name)').eq('id', id).single()); },
      nextPending: async function () { return chk(await (await sb()).from('tutor_slides').select('id,deck_id,slide_no,image_path,text_content,desc_attempts,tutor_decks(name)').eq('desc_status', 'pending').order('created_at').order('slide_no').limit(1)); },
      stats: async function () { return chk(await (await sb()).rpc('tutor_storage_used')); },
      findDeck: async function (name) { return chk(await (await sb()).from('tutor_decks').select('id,name').ilike('name', name.replace(/[%_\\]/g, '\\$&')).limit(1)); },
      addDeck: async function (name, type) { return chk(await (await sb()).from('tutor_decks').insert({ name: name, source_type: type }).select('id,name').single()); },
      deleteDeck: async function (id) { chk(await (await sb()).from('tutor_decks').delete().eq('id', id)); },
      slideNos: async function (deckId) { return (chk(await (await sb()).from('tutor_slides').select('slide_no').eq('deck_id', deckId)) || []).map(function (r) { return r.slide_no; }); },
      addSlide: async function (row) { return chk(await (await sb()).from('tutor_slides').insert(row).select('id').single()); },
      updateSlide: async function (id, patch) { chk(await (await sb()).from('tutor_slides').update(patch).eq('id', id)); },
      deleteSlide: async function (id) { chk(await (await sb()).from('tutor_slides').delete().eq('id', id)); },
      upload: async function (path, blob) { chk(await (await sb()).storage.from(BUCKET).upload(path, blob, { contentType: blob.type, upsert: true, cacheControl: '3600' })); },
      removeFiles: async function (paths) { for (var i = 0; i < paths.length; i += 100) chk(await (await sb()).storage.from(BUCKET).remove(paths.slice(i, i + 100))); },
      signed: async function (paths) { return chk(await (await sb()).storage.from(BUCKET).createSignedUrls(paths, 3600)); },
      corrections: async function () { return chk(await (await sb()).from('tutor_corrections').select('id,question,topic,wrong_answer,correct_answer,updated_at').order('updated_at', { ascending: false })); },
      addCorrection: async function (row) { chk(await (await sb()).from('tutor_corrections').insert(row)); },
      updateCorrection: async function (id, patch) { chk(await (await sb()).from('tutor_corrections').update(patch).eq('id', id)); },
      deleteCorrection: async function (id) { chk(await (await sb()).from('tutor_corrections').delete().eq('id', id)); },
      worker: async function (body) {
        var t = await token();
        var r = await fetch(WORKER_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify(body) });
        var j = null; try { j = await r.json(); } catch (e) { }
        if (!r.ok) { var err = new Error((j && j.message) || ('Worker error ' + r.status)); err.status = r.status; err.info = j || {}; throw err; }
        return j;
      }
    };
  }
  function mockApi(m) {
    m.decks = m.decks || []; m.slides = m.slides || []; m.corrections = m.corrections || []; m.files = m.files || {};
    function deckName(id) { var d = m.decks.filter(function (x) { return x.id === id; })[0]; return d ? d.name : ''; }
    function withDeck(s) { return Object.assign({}, s, { tutor_decks: { name: deckName(s.deck_id) } }); }
    return {
      decks: async function () { return m.decks.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }); },
      slideStatus: async function () { return m.slides; },
      slides: async function (deckId) { return m.slides.filter(function (s) { return s.deck_id === deckId; }).sort(function (a, b) { return a.slide_no - b.slide_no; }); },
      slide: async function (id) { return withDeck(m.slides.filter(function (s) { return s.id === id; })[0]); },
      nextPending: async function () { return m.slides.filter(function (s) { return s.desc_status === 'pending'; }).slice(0, 1).map(withDeck); },
      stats: async function () { var b = 0; m.slides.forEach(function (s) { b += s.image_bytes || 0; }); return { bytes: b, slides: m.slides.length, images: m.slides.filter(function (s) { return s.image_path; }).length, pending: m.slides.filter(function (s) { return s.desc_status === 'pending'; }).length, errors: m.slides.filter(function (s) { return s.desc_status === 'error'; }).length }; },
      findDeck: async function (name) { return m.decks.filter(function (d) { return d.name.toLowerCase() === name.toLowerCase(); }); },
      addDeck: async function (name, type) { var d = { id: 'd' + rid(), name: name, source_type: type }; m.decks.push(d); return d; },
      deleteDeck: async function (id) { m.decks = m.decks.filter(function (d) { return d.id !== id; }); m.slides = m.slides.filter(function (s) { return s.deck_id !== id; }); },
      slideNos: async function (deckId) { return m.slides.filter(function (s) { return s.deck_id === deckId; }).map(function (s) { return s.slide_no; }); },
      addSlide: async function (row) { var s = Object.assign({ id: 's' + rid(), picture_desc: '', desc_attempts: 0, edited: false }, row); m.slides.push(s); return { id: s.id }; },
      updateSlide: async function (id, patch) { m.slides.forEach(function (s) { if (s.id === id) Object.assign(s, patch); }); },
      deleteSlide: async function (id) { m.slides = m.slides.filter(function (s) { return s.id !== id; }); },
      upload: async function (path, blob) { m.files[path] = blob; m.uploads = (m.uploads || 0) + 1; },
      removeFiles: async function (paths) { paths.forEach(function (p) { delete m.files[p]; }); },
      signed: async function (paths) { return paths.map(function (p) { var f = m.files[p]; return { path: p, signedUrl: f ? (typeof f === 'string' ? f : URL.createObjectURL(f)) : null }; }); },
      corrections: async function () { return m.corrections; },
      addCorrection: async function (row) { m.corrections.unshift(Object.assign({ id: 'c' + rid(), updated_at: new Date().toISOString() }, row)); },
      updateCorrection: async function (id, patch) { m.corrections.forEach(function (c) { if (c.id === id) Object.assign(c, patch); }); },
      deleteCorrection: async function (id) { m.corrections = m.corrections.filter(function (c) { return c.id !== id; }); },
      worker: async function (body) { m.workerCalls = (m.workerCalls || []).concat([body.action]); if (m.worker) return m.worker(body); throw new Error('No worker in mock'); }
    };
  }

  // ---------------- signed URL cache (private bucket) ----------------
  var urlCache = {};
  async function signedUrls(paths) {
    var now = Date.now(), need = [];
    paths.forEach(function (p) { if (p && (!urlCache[p] || urlCache[p].exp < now)) need.push(p); });
    for (var i = 0; i < need.length; i += 100) {
      var res = await api.signed(need.slice(i, i + 100));
      (res || []).forEach(function (r) { if (r && r.signedUrl) urlCache[r.path] = { url: r.signedUrl, exp: now + 50 * 60 * 1000 }; });
    }
    var out = {}; paths.forEach(function (p) { if (urlCache[p]) out[p] = urlCache[p].url; }); return out;
  }

  // ---------------- lightbox ----------------
  function openLightbox(url, caption) {
    var ov = el('div', 'tt-lb'); ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', caption || 'Slide');
    var close = btn('×', 'tt-lb-x'); close.setAttribute('aria-label', 'Close');
    var wrap = el('div', 'tt-lb-img'); var img = el('img'); img.src = url; img.alt = caption || 'Slide'; wrap.appendChild(img);
    ov.appendChild(close); ov.appendChild(wrap); if (caption) ov.appendChild(el('div', 'tt-lb-cap', caption));
    function done() { ov.remove(); document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; }
    function onKey(e) { if (e.key === 'Escape') done(); }
    close.onclick = done; ov.onclick = function (e) { if (e.target === ov) done(); };
    document.addEventListener('keydown', onKey); document.body.appendChild(ov); document.body.style.overflow = 'hidden';
  }

  // ---------------- file reading: PDF (pdf.js) ----------------
  function compat() {
    if (typeof Promise.withResolvers !== 'function') Promise.withResolvers = function () { var a, b; var p = new Promise(function (x, y) { a = x; b = y; }); return { promise: p, resolve: a, reject: b }; };
    if (typeof ReadableStream !== 'undefined' && Symbol.asyncIterator && !ReadableStream.prototype[Symbol.asyncIterator]) {
      ReadableStream.prototype[Symbol.asyncIterator] = function () { var r = this.getReader(); return { next: function () { return r.read(); }, return: function (v) { try { r.releaseLock(); } catch (e) { } return Promise.resolve({ done: true, value: v }); }, [Symbol.asyncIterator]: function () { return this; } }; };
    }
  }
  var pdfjsP = null;
  function loadPdfjs() {
    if (!pdfjsP) {
      compat();
      pdfjsP = (async function () {
        var lib = await import(PDFJS_URL);
        lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
        try { if (!globalThis.pdfjsWorker) globalThis.pdfjsWorker = await import(PDFJS_WORKER_URL); } catch (e) { }
        return lib;
      })();
      pdfjsP.catch(function () { pdfjsP = null; });
    }
    return pdfjsP;
  }
  async function pageText(page) {
    var items = [];
    if (typeof page.streamTextContent === 'function') {
      var reader = page.streamTextContent().getReader();
      while (true) { var x = await reader.read(); if (x.done) break; if (x.value && x.value.items) items = items.concat(x.value.items); }
    } else items = (await page.getTextContent()).items;
    var s = ''; items.forEach(function (it) { s += it.str || ''; s += it.hasEOL ? '\n' : (it.str && !/\s$/.test(it.str) ? ' ' : ''); });
    return s.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  }
  // Calls onSlide({slideNo, canvas, text}) for each page, in order.
  async function readPdf(buf, onSlide, onCount) {
    var lib = await loadPdfjs();
    var task = lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false });
    var pdf = await task.promise;
    onCount(pdf.numPages);
    try {
      for (var i = 1; i <= pdf.numPages; i++) {
        var page = await pdf.getPage(i);
        var v1 = page.getViewport({ scale: 1 });
        var scale = Math.min(MAX_W / v1.width, 4);
        var vp = page.getViewport({ scale: scale });
        var c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        var text = await pageText(page);
        page.cleanup();
        var stop = await onSlide({ slideNo: i, canvas: c, text: text });
        c.width = c.height = 0;
        if (stop === false) break;
      }
    } finally { try { task.destroy(); } catch (e) { } }
  }

  // ---------------- file reading: PPTX (JSZip) ----------------
  var zipP = null;
  function loadJsZip() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    if (!zipP) zipP = new Promise(function (res, rej) { var s = document.createElement('script'); s.src = JSZIP_URL; s.onload = function () { res(window.JSZip); }; s.onerror = function () { zipP = null; rej(new Error('Could not load the PowerPoint reader. Check your internet.')); }; document.head.appendChild(s); });
    return zipP;
  }
  var xmlParser = new DOMParser();
  function xmlText(xml) {
    var doc = xmlParser.parseFromString(xml, 'application/xml'), out = [];
    Array.prototype.forEach.call(doc.getElementsByTagName('a:p'), function (p) {
      var line = '';
      Array.prototype.forEach.call(p.getElementsByTagName('a:t'), function (t) {
        var fld = t.parentNode && t.parentNode.parentNode;
        if (fld && fld.nodeName === 'a:fld' && /slidenum/i.test(fld.getAttribute('type') || '')) return;
        line += t.textContent;
      });
      line = line.replace(/\s+/g, ' ').trim(); if (line) out.push(line);
    });
    return out.join('\n');
  }
  function relTargets(xml) { var map = {}; if (!xml) return map; var doc = xmlParser.parseFromString(xml, 'application/xml'); Array.prototype.forEach.call(doc.getElementsByTagName('Relationship'), function (r) { map[r.getAttribute('Id')] = { target: r.getAttribute('Target'), type: r.getAttribute('Type') || '', mode: r.getAttribute('TargetMode') || '' }; }); return map; }
  function resolvePath(base, rel) { var parts = base.split('/'); parts.pop(); rel.split('/').forEach(function (seg) { if (seg === '..') parts.pop(); else if (seg && seg !== '.') parts.push(seg); }); return parts.join('/'); }
  async function slideOrder(zip) {
    var re = /^ppt\/slides\/slide(\d+)\.xml$/;
    var paths = Object.keys(zip.files).filter(function (p) { return re.test(p); }).sort(function (a, b) { return parseInt(a.match(re)[1], 10) - parseInt(b.match(re)[1], 10); });
    try {
      var pres = await zip.file('ppt/presentation.xml').async('string');
      var rels = relTargets(await zip.file('ppt/_rels/presentation.xml.rels').async('string'));
      var doc = xmlParser.parseFromString(pres, 'application/xml');
      var ordered = Array.prototype.map.call(doc.getElementsByTagName('p:sldId'), function (s) { return rels[s.getAttribute('r:id')]; }).filter(Boolean)
        .map(function (r) { return resolvePath('ppt/presentation.xml', r.target); }).filter(function (p) { return zip.file(p); });
      if (ordered.length) paths = ordered;
    } catch (e) { }
    return paths;
  }
  var IMG_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };
  async function loadBitmap(blob) {
    if (window.createImageBitmap) { try { return await createImageBitmap(blob); } catch (e) { } }
    return new Promise(function (res, rej) { var u = URL.createObjectURL(blob), im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { URL.revokeObjectURL(u); rej(new Error('bad image')); }; im.src = u; });
  }
  // Pictures inside the slide, arranged on one canvas (PowerPoint files can't be drawn as full slides in a browser).
  function composite(bitmaps) {
    if (!bitmaps.length) return null;
    var cols = bitmaps.length === 1 ? 1 : 2, cellW = Math.floor(MAX_W / cols), gap = cols > 1 ? 12 : 0;
    var rows = [], y = 0;
    for (var i = 0; i < bitmaps.length; i += cols) {
      var row = bitmaps.slice(i, i + cols), h = 0;
      row.forEach(function (b) { var w = Math.min(cellW - gap, b.width); h = Math.max(h, Math.round(b.height * w / b.width)); });
      rows.push({ items: row, y: y, h: h }); y += h + gap;
    }
    var c = document.createElement('canvas'); c.width = cols === 1 ? Math.min(MAX_W, bitmaps[0].width) : MAX_W; c.height = Math.max(1, Math.min(y - gap, 4000));
    var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    rows.forEach(function (r) { r.items.forEach(function (b, k) { var w = Math.min((cols === 1 ? c.width : cellW - gap), b.width), h = Math.round(b.height * w / b.width); ctx.drawImage(b, k * cellW + (cols > 1 ? gap / 2 : 0), r.y, w, h); }); });
    return c;
  }
  async function readPptx(buf, onSlide, onCount) {
    var JSZip = await loadJsZip();
    var zip = await JSZip.loadAsync(buf);
    var paths = await slideOrder(zip);
    onCount(paths.length);
    for (var i = 0; i < paths.length; i++) {
      var path = paths[i], text = xmlText(await zip.file(path).async('string')), bitmaps = [];
      var relsFile = zip.file(path.replace(/slides\/(slide\d+\.xml)$/, 'slides/_rels/$1.rels'));
      if (relsFile) {
        var rels = relTargets(await relsFile.async('string'));
        var vals = Object.keys(rels).map(function (k) { return rels[k]; });
        var notes = vals.filter(function (r) { return /\/notesSlide$/.test(r.type); })[0];
        if (notes) { var nf = zip.file(resolvePath(path, notes.target)); if (nf) { var nt = xmlText(await nf.async('string')); if (nt) text += '\n[Speaker notes] ' + nt; } }
        var seen = {};
        for (var k = 0; k < vals.length && bitmaps.length < 6; k++) {
          var r = vals[k]; if (!/\/image$/.test(r.type) || r.mode === 'External') continue;
          var ip = resolvePath(path, r.target); if (seen[ip]) continue; seen[ip] = 1;
          var ext = (ip.split('.').pop() || '').toLowerCase(); if (!IMG_MIME[ext]) continue; // EMF/WMF/TIFF can't be drawn in a browser
          var f = zip.file(ip); if (!f) continue;
          try { var b = await loadBitmap(new Blob([await f.async('arraybuffer')], { type: IMG_MIME[ext] })); if (b.width >= 40 && b.height >= 40) bitmaps.push(b); } catch (e) { }
        }
      }
      var c = composite(bitmaps);
      var stop = await onSlide({ slideNo: i + 1, canvas: c, text: text.trim() });
      bitmaps.forEach(function (b) { if (b.close) b.close(); });
      if (c) c.width = c.height = 0;
      if (stop === false) break;
    }
  }

  // ---------------- image compression ----------------
  function toBlob(c, type, q) { return new Promise(function (res) { c.toBlob(function (b) { res(b); }, type, q); }); }
  async function compress(canvas) {
    var c = canvas;
    for (var attempt = 0; attempt < 4; attempt++) {
      var b = await toBlob(c, 'image/webp', 0.8 - attempt * 0.12);
      if (!b || b.type !== 'image/webp') b = await toBlob(c, 'image/jpeg', 0.82 - attempt * 0.12); // Safari can't make WebP
      if (b && b.size <= MAX_IMG_BYTES) return { blob: b, w: c.width, h: c.height };
      var s = document.createElement('canvas'); s.width = Math.round(c.width * 0.8); s.height = Math.round(c.height * 0.8);
      s.getContext('2d').drawImage(c, 0, 0, s.width, s.height); c = s;
    }
    throw new Error('Slide image is too large even after shrinking.');
  }
  function blobToDataUrl(blob) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(blob); }); }

  // ---------------- state + UI ----------------
  var root, body, tabs = {}, current = 'ask', queue = { running: false, stop: false, wake: null };
  var history = []; // this session's answers

  var CSS = '' +
    '.tt-card .tt-tabs{display:flex;gap:0.35rem;margin:0.55rem 0 0.75rem;flex-wrap:wrap}' +
    '.tt-tab{flex:1 1 auto;min-width:0;min-height:40px;padding:0.4rem 0.55rem;white-space:nowrap;border-radius:999px;border:1px solid var(--border);background:var(--bg);color:var(--text);font:inherit;font-size:0.9rem;font-weight:600;cursor:pointer}' +
    '.tt-tab.on{background:var(--accent);border-color:var(--accent);color:#fff}' +
    '.tt-btn{min-height:44px;padding:0.55rem 1rem;border-radius:10px;border:0;background:var(--accent);color:#fff;font:inherit;font-size:0.95rem;font-weight:600;cursor:pointer}' +
    '.tt-btn.sec{background:transparent;color:var(--accent);border:1px solid var(--border)}' +
    '.tt-btn.danger{background:#3d1a1c;color:#ff8a92;border:1px solid #5a2428}' +
    '.tt-btn.small{min-height:36px;padding:0.35rem 0.75rem;font-size:0.85rem}' +
    '.tt-btn:disabled{opacity:0.55}' +
    '.tt-row{display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;margin-top:0.55rem}' +
    '.tt-in,.tt-ta{display:block;width:100%;background:var(--bg);color:var(--text);border:1px solid var(--border);border-radius:10px;padding:0.6rem 0.7rem;font:inherit;font-size:16px}' +
    '.tt-ta{min-height:5.5rem;resize:vertical;line-height:1.4}' +
    '.tt-lab{display:block;color:var(--muted);font-size:0.8rem;margin:0.6rem 0 0.25rem}' +
    '.tt-note{color:var(--muted);font-size:0.8rem;margin-top:0.5rem;line-height:1.4}' +
    '.tt-msg{margin-top:0.55rem;padding:0.55rem 0.7rem;border-radius:10px;font-size:0.88rem;line-height:1.4}' +
    '.tt-msg.err{background:#3d1a1c;color:#ff8a92}.tt-msg.ok{background:#0d3d2e;color:#4fe0a8}.tt-msg.info{background:rgba(29,155,240,.12);color:var(--text)}' +
    '.tt-ans{border-top:1px solid var(--border);padding:0.8rem 0 0.4rem;margin-top:0.7rem}' +
    '.tt-q{font-weight:700;margin-bottom:0.35rem;overflow-wrap:anywhere}' +
    '.tt-a{font-size:0.95rem;line-height:1.5;overflow-wrap:anywhere}' +
    '.tt-badge{display:inline-block;font-size:0.72rem;font-weight:700;padding:0.12rem 0.5rem;border-radius:999px;margin-bottom:0.35rem}' +
    '.tt-badge.no{color:#ffd400;border:1px solid rgba(255,212,0,.5)}.tt-badge.yes{color:#4fe0a8;border:1px solid rgba(0,186,124,.5)}' +
    '.tt-gen{margin-top:0.6rem;padding:0.55rem 0.7rem;border-radius:10px;border:1px dashed rgba(255,212,0,.55);font-size:0.88rem;line-height:1.45}' +
    '.tt-gen b.l{display:block;color:#ffd400;font-size:0.75rem;letter-spacing:0.03em;margin-bottom:0.15rem}' +
    '.tt-cites{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:0.5rem;margin-top:0.6rem}' +
    '.tt-cite{background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:0;overflow:hidden;cursor:pointer;color:var(--text);font:inherit;text-align:left}' +
    '.tt-cite img,.tt-thumb img{display:block;width:100%;aspect-ratio:16/10;object-fit:contain;background:#fff}' +
    '.tt-cite .noimg,.tt-thumb .noimg{display:flex;align-items:center;justify-content:center;aspect-ratio:16/10;color:var(--muted);font-size:0.75rem;background:#0b0f14}' +
    '.tt-cite span{display:block;padding:0.3rem 0.45rem;font-size:0.75rem;line-height:1.3;overflow-wrap:anywhere}' +
    '.tt-bar{height:9px;background:#0b0f14;border:1px solid var(--border);border-radius:999px;overflow:hidden;margin-top:0.4rem}' +
    '.tt-bar>i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--accent),#4fe0a8);transition:width .3s}' +
    '.tt-deck{display:flex;justify-content:space-between;align-items:center;gap:0.5rem;border-top:1px solid var(--border);padding:0.65rem 0}' +
    '.tt-deck b{display:block;overflow-wrap:anywhere}.tt-deck small{color:var(--muted);font-size:0.78rem}' +
    '.tt-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:0.5rem;margin-top:0.6rem}' +
    '.tt-thumb{position:relative;background:var(--bg);border:1px solid var(--border);border-radius:10px;overflow:hidden;cursor:pointer;padding:0;color:var(--text);font:inherit}' +
    '.tt-thumb span{display:block;font-size:0.72rem;padding:0.2rem 0.35rem;text-align:left}' +
    '.tt-dot{position:absolute;top:5px;right:5px;width:10px;height:10px;border-radius:50%;border:1px solid rgba(0,0,0,.4)}' +
    '.tt-dot.done{background:#00ba7c}.tt-dot.pending{background:#ffd400}.tt-dot.error{background:#f4212e}.tt-dot.skipped{background:#8b98a5}' +
    '.tt-big{display:block;width:100%;border-radius:10px;background:#fff;cursor:zoom-in;margin-top:0.5rem}' +
    '.tt-fix{border-top:1px solid var(--border);padding:0.65rem 0}' +
    '.tt-fix .t{font-size:0.75rem;color:#c9a7ff;font-weight:700}.tt-fix .q{font-weight:600;margin:0.15rem 0;overflow-wrap:anywhere}.tt-fix .a{font-size:0.9rem;overflow-wrap:anywhere}' +
    '.tt-lb{position:fixed;inset:0;z-index:20000;background:rgba(0,0,0,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:max(2.8rem,env(safe-area-inset-top)) 0.5rem 1rem}' +
    '.tt-lb-img{max-width:100%;max-height:85vh;overflow:auto;touch-action:pinch-zoom pan-x pan-y}.tt-lb-img img{display:block;max-width:100%;height:auto;background:#fff}' +
    '.tt-lb-x{position:absolute;top:max(0.4rem,env(safe-area-inset-top));right:0.6rem;width:44px;height:44px;border-radius:50%;border:0;background:rgba(255,255,255,.15);color:#fff;font-size:1.6rem;cursor:pointer}' +
    '.tt-lb-cap{color:#e7e9ea;font-size:0.85rem;margin-top:0.5rem;text-align:center}' +
    '.tt-meter{margin-top:0.2rem;font-size:0.85rem}';

  function addCss() { if (document.getElementById('tt-css')) return; var s = document.createElement('style'); s.id = 'tt-css'; s.textContent = CSS; document.head.appendChild(s); }
  function msg(box, text, kind) { box.textContent = ''; if (!text) { box.style.display = 'none'; return; } box.style.display = ''; box.className = 'tt-msg ' + (kind || 'info'); box.textContent = text; }

  function show(name) {
    current = name;
    Object.keys(tabs).forEach(function (k) { tabs[k].classList.toggle('on', k === name); tabs[k].setAttribute('aria-selected', k === name ? 'true' : 'false'); });
    body.textContent = '';
    ({ ask: renderAsk, upload: renderUpload, slides: renderDecks, fixes: renderFixes })[name]();
  }

  // ---- Ask ----
  function renderAsk() {
    var ta = el('textarea', 'tt-ta'); ta.id = 'tt-question'; ta.placeholder = 'Ask anything about your physics slides… e.g. What does the anode heel effect do?'; ta.maxLength = 500; ta.rows = 3;
    var go = btn('Ask', 'tt-btn'); go.id = 'tt-ask';
    var m = el('div', 'tt-msg'); m.style.display = 'none';
    var list = el('div'); list.id = 'tt-answers';
    body.appendChild(ta); var row = el('div', 'tt-row'); row.appendChild(go); body.appendChild(row); body.appendChild(m); body.appendChild(list);
    body.appendChild(el('div', 'tt-note', 'Answers come only from your uploaded slides, with the deck and slide. Tap a slide picture to see it full size. No patient info.'));
    history.forEach(function (h) { list.appendChild(answerCard(h)); });
    go.onclick = async function () {
      var q = ta.value.trim(); if (q.length < 3) { msg(m, 'Type a question first.', 'err'); return; }
      go.disabled = true; go.textContent = 'Thinking…'; msg(m, '');
      try {
        var r = await api.worker({ action: 'tutor_ask', question: q });
        history.unshift(r); list.insertBefore(answerCard(r), list.firstChild); ta.value = '';
      } catch (e) { msg(m, e.message || String(e), 'err'); }
      finally { go.disabled = false; go.textContent = 'Ask'; }
    };
  }
  function answerCard(r) {
    var c = el('div', 'tt-ans');
    c.appendChild(el('div', 'tt-q', r.question));
    c.appendChild(el('span', 'tt-badge ' + (r.covered ? 'yes' : 'no'), r.covered ? 'From your slides' : 'Not in your slides'));
    var a = el('div', 'tt-a'); a.innerHTML = richText(r.answer); c.appendChild(a);
    if (r.citations && r.citations.length) {
      var g = el('div', 'tt-cites');
      r.citations.forEach(function (ct) {
        var b = el('button', 'tt-cite'); b.type = 'button'; var cap = ct.deck + ' · slide ' + ct.slideNo;
        b.setAttribute('aria-label', 'View ' + cap);
        var ph = el('div', 'noimg', ct.imagePath ? 'Loading…' : 'Text only'); b.appendChild(ph); b.appendChild(el('span', '', cap));
        if (ct.imagePath) signedUrls([ct.imagePath]).then(function (u) { if (u[ct.imagePath]) { var im = el('img'); im.alt = cap; im.loading = 'lazy'; im.src = u[ct.imagePath]; b.replaceChild(im, ph); } });
        b.onclick = function () { if (ct.imagePath) signedUrls([ct.imagePath]).then(function (u) { if (u[ct.imagePath]) openLightbox(u[ct.imagePath], cap); }); else openSlide(ct.id); };
        g.appendChild(b);
      });
      c.appendChild(g);
    }
    if (r.generalNote) { var gn = el('div', 'tt-gen'); gn.innerHTML = '<b class="l">GENERAL KNOWLEDGE — DOUBLE-CHECK</b>' + richText(r.generalNote); c.appendChild(gn); }
    var row = el('div', 'tt-row'), wrong = btn('✗ Mark wrong', 'tt-btn sec small'); row.appendChild(wrong); c.appendChild(row);
    var form = el('div'); form.style.display = 'none'; c.appendChild(form);
    wrong.onclick = function () {
      form.style.display = form.style.display === 'none' ? '' : 'none'; if (form.childNodes.length) return;
      var ca = el('textarea', 'tt-ta'); ca.placeholder = 'Type the correct answer'; ca.maxLength = 4000;
      var tp = el('input', 'tt-in'); tp.value = r.topic || ''; tp.maxLength = 200; tp.placeholder = 'Topic (e.g. inverse square law)';
      var save = btn('Save correction', 'tt-btn small'), fm = el('div', 'tt-msg'); fm.style.display = 'none';
      form.appendChild(el('label', 'tt-lab', 'Correct answer')); form.appendChild(ca); form.appendChild(el('label', 'tt-lab', 'Topic')); form.appendChild(tp);
      var r2 = el('div', 'tt-row'); r2.appendChild(save); form.appendChild(r2); form.appendChild(fm);
      save.onclick = async function () {
        var v = ca.value.trim(); if (!v) { msg(fm, 'Type the correct answer first.', 'err'); return; }
        save.disabled = true;
        try { await api.addCorrection({ question: r.question.slice(0, 1000), topic: tp.value.trim().slice(0, 200), wrong_answer: (r.answer || '').slice(0, 6000), correct_answer: v }); msg(fm, 'Saved. Future answers on this topic will use your correction.', 'ok'); ca.disabled = tp.disabled = true; save.style.display = 'none'; }
        catch (e) { msg(fm, 'Could not save: ' + (e.message || e), 'err'); save.disabled = false; }
      };
      ca.focus();
    };
    return c;
  }

  // ---- Upload + describe queue ----
  async function renderUpload() {
    var meter = el('div', 'tt-meter', 'Storage: …'); meter.id = 'tt-storage';
    var mbar = el('div', 'tt-bar'), mfill = el('i'); mbar.appendChild(mfill);
    var name = el('input', 'tt-in'); name.id = 'tt-deckname'; name.placeholder = 'Deck name (e.g. Physics Ch 5 – X-ray Tube)'; name.maxLength = 120;
    var file = el('input'); file.type = 'file'; file.id = 'tt-file'; file.accept = '.pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation'; file.className = 'tt-in';
    var go = btn('Upload slides', 'tt-btn'); go.id = 'tt-upload';
    var prog = el('div', 'tt-bar'), pfill = el('i'); prog.appendChild(pfill); prog.style.display = 'none';
    var m = el('div', 'tt-msg'); m.style.display = 'none'; m.id = 'tt-upmsg';
    body.appendChild(meter); body.appendChild(mbar);
    body.appendChild(el('label', 'tt-lab', 'Deck name')); body.appendChild(name);
    body.appendChild(el('label', 'tt-lab', 'PowerPoint or PDF file')); body.appendChild(file);
    var row = el('div', 'tt-row'); row.appendChild(go); body.appendChild(row); body.appendChild(prog); body.appendChild(m);
    body.appendChild(el('div', 'tt-note', 'Best: save your PowerPoint as PDF first (PowerPoint → Export or Save As → PDF). A PDF keeps every full slide as a picture with its text. A .pptx keeps the slide text, speaker notes and the pictures inside each slide. Re-uploading the same deck name skips slides already saved, so you can finish an upload that stopped.'));

    var qh = el('div', 'tt-lab', 'Picture descriptions'); qh.style.marginTop = '1.1rem';
    var qinfo = el('div', 'tt-meter'); qinfo.id = 'tt-queue';
    var qbar = el('div', 'tt-bar'), qfill = el('i'); qbar.appendChild(qfill);
    var qbtn = btn('Start describing', 'tt-btn sec'); qbtn.id = 'tt-qbtn';
    var qm = el('div', 'tt-msg'); qm.style.display = 'none'; qm.id = 'tt-qmsg';
    body.appendChild(qh); body.appendChild(qinfo); body.appendChild(qbar); var qr = el('div', 'tt-row'); qr.appendChild(qbtn); body.appendChild(qr); body.appendChild(qm);
    body.appendChild(el('div', 'tt-note', 'The AI looks at each slide picture and writes down the diagrams, charts, labels, formulas and equipment parts, so the tutor can answer from them. It goes slowly (about 13 slides a minute) to stay in the free limit. If you close the page, tap Resume later and it picks up where it stopped.'));

    async function refresh() {
      try {
        var st = await api.stats();
        meter.textContent = 'Storage used: ' + mb(st.bytes) + ' of 1 GB free · ' + st.slides + ' slides (' + st.images + ' with pictures)';
        mfill.style.width = Math.min(100, st.bytes / FREE_STORAGE * 100).toFixed(2) + '%';
        var done = st.slides - st.pending - st.errors;
        qinfo.textContent = st.pending ? st.pending + ' waiting · ' + done + ' done' + (st.errors ? ' · ' + st.errors + ' failed' : '') : (st.slides ? 'All ' + done + ' described' + (st.errors ? ' · ' + st.errors + ' failed (open the slide to re-run)' : ' ✓') : 'Nothing to describe yet.');
        qfill.style.width = st.slides ? Math.round(done / st.slides * 100) + '%' : '0%';
        if (!queue.running) { qbtn.textContent = st.pending ? (done ? 'Resume (' + st.pending + ' left)' : 'Start describing') : 'Start describing'; qbtn.disabled = !st.pending; }
        return st;
      } catch (e) { meter.textContent = 'Storage: unavailable (' + (e.message || e) + ')'; }
    }
    queue.onChange = function (text, kind) { if (current !== 'upload' || !document.body.contains(qm)) return; if (text !== null) msg(qm, text, kind); if (queue.running) qbtn.textContent = queue.stop ? 'Pausing…' : 'Pause'; refresh(); };
    qbtn.onclick = function () { if (queue.running) { queue.stop = true; qbtn.textContent = 'Pausing…'; } else { qbtn.textContent = 'Pause'; runQueue(); } };
    if (queue.running) qbtn.textContent = 'Pause';
    file.onchange = function () { var f = file.files[0]; if (f && !name.value.trim()) name.value = f.name.replace(/\.(pdf|pptx)$/i, '').replace(/[_]+/g, ' ').slice(0, 120); };
    go.onclick = async function () {
      var f = file.files[0], deck = name.value.trim();
      if (!f) { msg(m, 'Pick a .pdf or .pptx file first.', 'err'); return; }
      var type = /\.pptx$/i.test(f.name) ? 'pptx' : /\.pdf$/i.test(f.name) || f.type === 'application/pdf' ? 'pdf' : '';
      if (!type) { msg(m, 'That file type is not supported. Use a PDF or a .pptx PowerPoint.', 'err'); return; }
      if (!deck) { msg(m, 'Type a deck name.', 'err'); return; }
      go.disabled = file.disabled = name.disabled = true; prog.style.display = '';
      var saved = 0, skipped = 0, total = 0;
      try {
        msg(m, 'Opening ' + f.name + '…');
        var d = (await api.findDeck(deck))[0] || await api.addDeck(deck, type);
        var have = {}; (await api.slideNos(d.id)).forEach(function (n) { have[n] = 1; });
        var buf = await f.arrayBuffer();
        var reader = type === 'pdf' ? readPdf : readPptx;
        await reader(buf, async function (s) {
          if (have[s.slideNo]) { skipped++; } else {
            msg(m, 'Slide ' + s.slideNo + ' of ' + total + ': saving…');
            var row = { deck_id: d.id, slide_no: s.slideNo, text_content: (s.text || '').slice(0, 20000), desc_status: s.canvas ? 'pending' : 'skipped' };
            if (s.canvas) {
              var img = await compress(s.canvas);
              var ext = img.blob.type === 'image/webp' ? 'webp' : 'jpg';
              var path = d.id + '/' + String(s.slideNo).padStart(3, '0') + '-' + rid() + '.' + ext;
              await api.upload(path, img.blob);
              row.image_path = path; row.image_bytes = img.blob.size; row.image_w = img.w; row.image_h = img.h;
            }
            await api.addSlide(row); saved++;
          }
          pfill.style.width = Math.round(s.slideNo / Math.max(1, total) * 100) + '%';
        }, function (n) { total = n; });
        msg(m, 'Done: ' + saved + ' slide' + (saved === 1 ? '' : 's') + ' saved' + (skipped ? ', ' + skipped + ' already there (skipped)' : '') + ' in "' + d.name + '". Picture descriptions start now.', 'ok');
        file.value = ''; name.value = '';
        await refresh();
        if (!queue.running) { qbtn.textContent = 'Pause'; runQueue(); }
      } catch (e) {
        msg(m, 'Upload stopped after ' + saved + ' slides: ' + (e.message || e) + '. Pick the same file and deck name again to continue.', 'err');
      } finally { go.disabled = file.disabled = name.disabled = false; refresh(); }
    };
    refresh();
  }
  async function describeOne(s) {
    var deck = (s.tutor_decks && s.tutor_decks.name) || 'Deck';
    var u = await signedUrls([s.image_path]);
    if (!u[s.image_path]) throw new Error('Could not open the slide image.');
    var blob = await (await fetch(u[s.image_path])).blob();
    var data = await blobToDataUrl(blob);
    var r = await api.worker({ action: 'tutor_describe', image: data, mimeType: blob.type || 'image/webp', deck: deck, slideNo: s.slide_no, text: (s.text_content || '').slice(0, 8000) });
    var patch = { picture_desc: r.description || '', desc_status: 'done', desc_error: null, desc_attempts: (s.desc_attempts || 0) + 1 };
    if (!(s.text_content || '').trim() && r.visibleText) patch.text_content = r.visibleText.slice(0, 20000);
    await api.updateSlide(s.id, patch);
    return r;
  }
  async function runQueue() {
    if (queue.running) return; queue.running = true; queue.stop = false;
    try { if (navigator.wakeLock) queue.wake = await navigator.wakeLock.request('screen'); } catch (e) { }
    var note = function (t, k) { if (queue.onChange) queue.onChange(t, k); };
    try {
      while (!queue.stop) {
        var next = (await api.nextPending())[0];
        if (!next) { note('All slides are described ✓', 'ok'); break; }
        if (!next.image_path) { await api.updateSlide(next.id, { desc_status: 'skipped' }); continue; }
        var deck = (next.tutor_decks && next.tutor_decks.name) || '';
        note('Describing ' + deck + ' · slide ' + next.slide_no + '…');
        var t0 = Date.now();
        try { await describeOne(next); }
        catch (e) {
          if (e.status === 429) {
            if (e.info && e.info.perDay) { note("Gemini's free daily limit is used up. Tap Resume tomorrow (after about 2 AM Central). Nothing is lost.", 'err'); break; }
            var wait = Math.min(120, Math.max(20, (e.info && e.info.retryAfterSeconds) || 60));
            for (var w = wait; w > 0 && !queue.stop; w--) { note('Free per-minute limit reached. Waiting ' + w + ' s, then continuing…'); await sleep(1000); }
            continue;
          }
          if (e.status === 401 || e.status === 403) { note(e.message || 'Not allowed.', 'err'); break; }
          var att = (next.desc_attempts || 0) + 1;
          await api.updateSlide(next.id, att >= MAX_ATTEMPTS ? { desc_status: 'error', desc_attempts: att, desc_error: String(e.message || e).slice(0, 480) } : { desc_attempts: att });
          note('Slide ' + next.slide_no + ': ' + (e.message || e) + (att >= MAX_ATTEMPTS ? ' (gave up; you can re-run it from the slide)' : ' (will retry)'), 'err');
          await sleep(3000);
        }
        var gap = DESCRIBE_GAP_MS - (Date.now() - t0); if (gap > 0) await sleep(gap);
      }
      if (queue.stop) note('Paused. Tap Resume to continue.');
    } catch (e) { note('Stopped: ' + (e.message || e), 'err'); }
    finally { queue.running = false; queue.stop = false; try { if (queue.wake) queue.wake.release(); } catch (e) { } queue.wake = null; note(null); }
  }

  // ---- Slides: decks, deck grid, slide editor ----
  async function renderDecks() {
    var m = el('div', 'tt-msg'); m.style.display = 'none'; body.appendChild(m);
    var list = el('div'); list.id = 'tt-decks'; body.appendChild(list);
    try {
      var decks = await api.decks(), stat = await api.slideStatus(), by = {};
      stat.forEach(function (s) { var b = by[s.deck_id] = by[s.deck_id] || { n: 0, done: 0, pending: 0, error: 0, bytes: 0 }; b.n++; b.bytes += s.image_bytes || 0; if (s.desc_status === 'done' || s.desc_status === 'skipped') b.done++; else if (s.desc_status === 'pending') b.pending++; else b.error++; });
      if (!decks.length) { list.appendChild(el('div', 'tt-note', 'No decks yet. Upload one in the Upload tab.')); return; }
      decks.forEach(function (d) {
        var b = by[d.id] || { n: 0, done: 0, pending: 0, error: 0, bytes: 0 };
        var row = el('div', 'tt-deck'), info = el('div');
        info.appendChild(el('b', '', d.name));
        info.appendChild(el('small', '', b.n + ' slides · ' + d.source_type.toUpperCase() + ' · ' + mb(b.bytes) + (b.pending ? ' · ' + b.pending + ' waiting' : '') + (b.error ? ' · ' + b.error + ' failed' : '')));
        var acts = el('div', 'tt-row'); acts.style.marginTop = '0';
        acts.appendChild(btn('Open', 'tt-btn small', function () { renderDeck(d); }));
        acts.appendChild(btn('Delete', 'tt-btn danger small', async function () {
          if (!confirm('Delete the whole deck "' + d.name + '" and its ' + b.n + ' slides? This cannot be undone.')) return;
          try { var sl = await api.slides(d.id); await api.removeFiles(sl.map(function (s) { return s.image_path; }).filter(Boolean)); await api.deleteDeck(d.id); show('slides'); }
          catch (e) { msg(m, 'Could not delete: ' + (e.message || e), 'err'); }
        }));
        row.appendChild(info); row.appendChild(acts); list.appendChild(row);
      });
    } catch (e) { msg(m, 'Could not load decks: ' + (e.message || e), 'err'); }
  }
  async function renderDeck(d) {
    body.textContent = '';
    var top = el('div', 'tt-row'); top.appendChild(btn('← All decks', 'tt-btn sec small', function () { show('slides'); })); body.appendChild(top);
    var h = el('div', 'tt-q', d.name); h.style.marginTop = '0.6rem'; body.appendChild(h);
    body.appendChild(el('div', 'tt-note', 'Dots: green = described, yellow = waiting, red = failed, grey = text only. Tap a slide to edit it.'));
    var grid = el('div', 'tt-grid'); grid.id = 'tt-slidegrid'; body.appendChild(grid);
    var slides = await api.slides(d.id);
    var urls = await signedUrls(slides.map(function (s) { return s.image_path; }).filter(Boolean));
    slides.forEach(function (s) {
      var b = el('button', 'tt-thumb'); b.type = 'button'; b.setAttribute('aria-label', 'Slide ' + s.slide_no);
      if (s.image_path && urls[s.image_path]) { var im = el('img'); im.loading = 'lazy'; im.alt = 'Slide ' + s.slide_no; im.src = urls[s.image_path]; b.appendChild(im); } else b.appendChild(el('div', 'noimg', 'Text only'));
      b.appendChild(el('span', '', 'Slide ' + s.slide_no)); b.appendChild(el('i', 'tt-dot ' + s.desc_status));
      b.onclick = function () { openSlide(s.id, d); };
      grid.appendChild(b);
    });
  }
  async function openSlide(id, deck) {
    if (current !== 'slides') { current = 'slides'; Object.keys(tabs).forEach(function (k) { tabs[k].classList.toggle('on', k === 'slides'); }); }
    body.textContent = '';
    var s = await api.slide(id); var dn = (s.tutor_decks && s.tutor_decks.name) || (deck && deck.name) || '';
    deck = deck || { id: s.deck_id, name: dn };
    var top = el('div', 'tt-row'); top.appendChild(btn('← ' + dn, 'tt-btn sec small', function () { renderDeck(deck); })); body.appendChild(top);
    var h = el('div', 'tt-q', dn + ' · slide ' + s.slide_no); h.style.marginTop = '0.6rem'; body.appendChild(h);
    if (s.image_path) { var u = await signedUrls([s.image_path]); if (u[s.image_path]) { var im = el('img', 'tt-big'); im.alt = 'Slide ' + s.slide_no; im.src = u[s.image_path]; im.onclick = function () { openLightbox(u[s.image_path], dn + ' · slide ' + s.slide_no); }; body.appendChild(im); } }
    var tx = el('textarea', 'tt-ta'); tx.id = 'tt-slidetext'; tx.value = s.text_content || ''; tx.maxLength = 20000;
    var ds = el('textarea', 'tt-ta'); ds.id = 'tt-slidedesc'; ds.value = s.picture_desc || ''; ds.maxLength = 20000; ds.rows = 6;
    body.appendChild(el('label', 'tt-lab', 'Slide text')); body.appendChild(tx);
    body.appendChild(el('label', 'tt-lab', 'Picture description (' + s.desc_status + ')')); body.appendChild(ds);
    var m = el('div', 'tt-msg'); m.style.display = 'none';
    var row = el('div', 'tt-row');
    var save = btn('Save', 'tt-btn small', async function () { save.disabled = true; try { await api.updateSlide(s.id, { text_content: tx.value.slice(0, 20000), picture_desc: ds.value.slice(0, 20000), edited: true, desc_status: ds.value.trim() ? 'done' : s.desc_status }); msg(m, 'Saved.', 'ok'); } catch (e) { msg(m, 'Could not save: ' + (e.message || e), 'err'); } finally { save.disabled = false; } });
    var rerun = btn('↻ Re-run description', 'tt-btn sec small', async function () {
      if (!s.image_path) { msg(m, 'This slide has no picture to describe.', 'err'); return; }
      rerun.disabled = true; msg(m, 'Describing…');
      try { var r = await describeOne(Object.assign({}, s, { tutor_decks: { name: dn }, text_content: tx.value })); ds.value = r.description || ''; msg(m, 'New description saved.', 'ok'); }
      catch (e) { msg(m, (e.message || e), 'err'); } finally { rerun.disabled = false; }
    });
    var del = btn('Delete slide', 'tt-btn danger small', async function () {
      if (!confirm('Delete slide ' + s.slide_no + ' from "' + dn + '"?')) return;
      try { if (s.image_path) await api.removeFiles([s.image_path]); await api.deleteSlide(s.id); renderDeck(deck); } catch (e) { msg(m, 'Could not delete: ' + (e.message || e), 'err'); }
    });
    row.appendChild(save); row.appendChild(rerun); row.appendChild(del); body.appendChild(row); body.appendChild(m);
  }

  // ---- Corrections ----
  async function renderFixes() {
    var m = el('div', 'tt-msg'); m.style.display = 'none'; body.appendChild(m);
    body.appendChild(el('div', 'tt-note', 'Your corrections are treated as the right answer in future questions on the same topic.'));
    var list = el('div'); list.id = 'tt-fixes'; body.appendChild(list);
    try {
      var rows = await api.corrections();
      if (!rows.length) { list.appendChild(el('div', 'tt-note', 'No corrections yet. Use "Mark wrong" on an answer to add one.')); return; }
      rows.forEach(function (c) { list.appendChild(fixRow(c, m)); });
    } catch (e) { msg(m, 'Could not load corrections: ' + (e.message || e), 'err'); }
  }
  function fixRow(c, m) {
    var r = el('div', 'tt-fix');
    function view() {
      r.textContent = '';
      r.appendChild(el('div', 't', (c.topic || 'No topic').toUpperCase()));
      r.appendChild(el('div', 'q', c.question));
      var a = el('div', 'a'); a.innerHTML = '<b>Correct:</b> ' + richText(c.correct_answer); r.appendChild(a);
      var row = el('div', 'tt-row');
      row.appendChild(btn('Edit', 'tt-btn sec small', edit));
      row.appendChild(btn('Delete', 'tt-btn danger small', async function () { if (!confirm('Delete this correction?')) return; try { await api.deleteCorrection(c.id); r.remove(); } catch (e) { msg(m, 'Could not delete: ' + (e.message || e), 'err'); } }));
      r.appendChild(row);
    }
    function edit() {
      r.textContent = '';
      var tp = el('input', 'tt-in'); tp.value = c.topic || ''; tp.maxLength = 200;
      var q = el('textarea', 'tt-ta'); q.value = c.question; q.maxLength = 1000; q.rows = 2;
      var a = el('textarea', 'tt-ta'); a.value = c.correct_answer; a.maxLength = 4000;
      r.appendChild(el('label', 'tt-lab', 'Topic')); r.appendChild(tp); r.appendChild(el('label', 'tt-lab', 'Question')); r.appendChild(q); r.appendChild(el('label', 'tt-lab', 'Correct answer')); r.appendChild(a);
      var row = el('div', 'tt-row');
      row.appendChild(btn('Save', 'tt-btn small', async function () {
        if (!q.value.trim() || !a.value.trim()) { msg(m, 'Question and correct answer can\'t be empty.', 'err'); return; }
        try { var patch = { topic: tp.value.trim(), question: q.value.trim(), correct_answer: a.value.trim() }; await api.updateCorrection(c.id, patch); Object.assign(c, patch); view(); } catch (e) { msg(m, 'Could not save: ' + (e.message || e), 'err'); }
      }));
      row.appendChild(btn('Cancel', 'tt-btn sec small', view)); r.appendChild(row);
    }
    view(); return r;
  }

  // ---------------- mount ----------------
  function eligible(isAdmin) { return !!isAdmin || (PHYSICS_TUTOR_ALL_REGISTERED && !!(window.XRS && XRS.user)); }
  function mount(container, opts) {
    opts = opts || {};
    if (!container || !eligible(opts.isAdmin)) return;
    if (container.querySelector('#physics-tutor')) return; // already mounted (admin page reloads its cards)
    addCss();
    api = opts.mock ? mockApi(opts.mock) : realApi();
    container.textContent = '';
    root = el('section', 'card tt-card'); root.id = 'physics-tutor';
    var head = el('div', 'su-head'); head.appendChild(el('h2', '', '🧠 Physics Tutor')); root.appendChild(head);
    root.appendChild(el('p', 'src', 'Owner only for now. Answers come from your own physics slides.'));
    var tb = el('div', 'tt-tabs'); tb.setAttribute('role', 'tablist');
    [['ask', 'Ask'], ['upload', 'Upload'], ['slides', 'Slides'], ['fixes', 'Corrections']].forEach(function (t) {
      var b = btn(t[1], 'tt-tab', function () { show(t[0]); }); b.id = 'tt-tab-' + t[0]; b.setAttribute('role', 'tab'); tabs[t[0]] = b; tb.appendChild(b);
    });
    root.appendChild(tb); body = el('div'); root.appendChild(body);
    container.appendChild(root);
    show(opts.tab || 'ask');
  }
  window.PhysicsTutor = { mount: mount, show: function (t) { show(t); }, openSlide: openSlide, runQueue: runQueue, _queue: queue, ALL_REGISTERED: PHYSICS_TUTOR_ALL_REGISTERED };
})();
