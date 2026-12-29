/* XRaySavvy accounts (optional). Shared by index.html and upload.html.
 * - Loads supabase-js v2 lazily from a CDN; if it fails, the site works exactly as before.
 * - Session is kept in localStorage under one key, so both pages share the login (same origin).
 * - window.XRS: { user, client(), log(rows), mark(id, patch), on(cb), openSheet(view), initials() }
 * The publishable key below is PUBLIC by design; Row Level Security limits every user to their own rows.
 */
(function () {
  'use strict';
  var SUPABASE_URL = 'https://fnopntlihakgrydvwdge.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_e59T3yCSuMGmLxunWtdTbw_B1KGGsMs';
  var OWNER_ID = 'd08e9b9c-3e14-45f5-8ad0-44df864ff0ee'; // shows the discreet Usage link; not a secret
  var STORAGE_KEY = 'xraysavvy-auth';
  var QUEUE_KEY = 'xraysavvy.pendingResults.v1';
  var CDNS = [
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/+esm',
    'https://esm.sh/@supabase/supabase-js@2.118.0'
  ];
  var NAME_MAX = 40; // display name length limit in the UI (the database allows up to 60)
  var PRIVACY = 'Accounts store only your email, your decks and your quiz results. Never upload patient info.';

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }

  // Read the saved session synchronously so quizzes can log right away (confirmed once the client loads).
  function storedUser() {
    try {
      var s = JSON.parse(lsGet(STORAGE_KEY) || 'null');
      var u = s && (s.user || (s.currentSession && s.currentSession.user));
      return u && u.id ? { id: u.id, email: u.email, meta: u.user_metadata || {} } : null;
    } catch (e) { return null; }
  }

  // Remember how we arrived (email links) before supabase-js tidies the URL.
  var ARRIVAL = (function () {
    var q = new URLSearchParams(location.search), hsh = new URLSearchParams(location.hash.replace(/^#/, ''));
    function g(k) { return q.get(k) || hsh.get(k) || ''; }
    return { tokenHash: q.get('token_hash') || '', type: g('type'), implicit: !!hsh.get('access_token'),
      error: g('error_description') || g('error'), errorCode: g('error_code') };
  })();

  var listeners = [];
  var XRS = window.XRS = {
    user: storedUser(),
    profileName: '',
    PRIVACY: PRIVACY,
    on: function (cb) { listeners.push(cb); },
    client: loadClient,
    log: log,
    mark: mark,
    openSheet: openSheet,
    initials: initials,
    flush: flush,
    openAuth: openAuth,
    openIdea: openIdea,
    nudge: nudge,
    nudgeAllowed: nudgeAllowed,
    founding: false,
    foundingNumber: null,
    foundingSpots: foundingSpots,
    foundingSpotsCached: foundingSpotsCached
  };
  function emit() { if (XRS.user) { markHasAccount(); hideNudge(); } listeners.slice().forEach(function (cb) { try { cb(XRS.user); } catch (e) { console.error(e); } }); renderButton(); }

  // ---------------- client ----------------
  var clientPromise = null;
  function loadClient() {
    if (clientPromise) return clientPromise;
    clientPromise = (async function () {
      var mod = null, lastErr = null;
      for (var i = 0; i < CDNS.length && !mod; i++) {
        try { mod = await import(CDNS[i]); } catch (e) { lastErr = e; }
      }
      if (!mod) throw lastErr || new Error('Could not load login library');
      var sb = mod.createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: STORAGE_KEY, storage: window.localStorage },
        // keepalive lets small saves finish even if the page is closed or you tap a link right away
        global: { fetch: function (u, o) { o = o || {}; if (o.method && o.method !== 'GET' && typeof o.body === 'string' && o.body.length < 60000) o = Object.assign({}, o, { keepalive: true }); return fetch(u, o); } }
      });
      sb.auth.onAuthStateChange(function (event, session) {
        var prev = XRS.user && XRS.user.id;
        var u = session && session.user;
        XRS.user = u ? { id: u.id, email: u.email, meta: u.user_metadata || {} } : null;
        if (event === 'PASSWORD_RECOVERY') setTimeout(function () { openSheet('newpass'); }, 0);
        if ((XRS.user && XRS.user.id) !== prev || event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
          // Answers given while signed out on this device move to whoever signs in here (sign-up, login, email link).
          if (XRS.user && (event === 'SIGNED_IN' || !prev)) claimSignedOut(XRS.user.id);
          if (XRS.user) { loadProfile(sb); setTimeout(flush, 300); }
          setTimeout(emit, 0);
        }
      });
      handleArrival(sb);
      return sb;
    })();
    clientPromise.catch(function (e) { console.warn('[XRS] login unavailable:', e); clientPromise = null; });
    return clientPromise;
  }
  // Email links: ?token_hash=...&type=signup|recovery|email_change|magiclink|invite|email (preferred, set in the
  // Supabase email templates) or the default #access_token=...&type=... links (handled by supabase-js itself).
  var arrivalDone = false;
  function cleanUrl() {
    try {
      var u = new URL(location.href);
      ['token_hash', 'type', 'error', 'error_code', 'error_description', 'next'].forEach(function (k) { u.searchParams.delete(k); });
      if (/access_token=|error_description=|error=/.test(u.hash)) u.hash = '';
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    } catch (e) { }
  }
  var DONE_MSG = { signup: 'Email confirmed — you\'re logged in! 🎉', email: 'Email confirmed — you\'re logged in! 🎉', invite: 'Welcome — you\'re logged in! 🎉',
    magiclink: 'You\'re logged in! 🎉', email_change: 'Your email address was updated.' };
  async function handleArrival(sb) {
    if (arrivalDone) return; arrivalDone = true;
    var a = ARRIVAL;
    if (a.error) {
      cleanUrl();
      var expired = /expired|invalid|otp_expired/i.test(a.error + ' ' + a.errorCode);
      return notice('Link problem', expired ? 'That email link has expired or was already used. Request a new one below.' : a.error, false, true);
    }
    if (a.tokenHash && a.type) {
      try {
        var r = await sb.auth.verifyOtp({ token_hash: a.tokenHash, type: a.type });
        cleanUrl();
        if (r.error) throw r.error;
        if (a.type === 'recovery') openSheet('newpass');
        else notice('All set', DONE_MSG[a.type] || 'Done — you\'re logged in!', true);
      } catch (err) {
        cleanUrl();
        notice('Link problem', /expired|invalid|otp/i.test((err && (err.code || '')) + ' ' + (err && err.message)) ? 'That email link has expired or was already used. Request a new one below.' : friendly(err), false, true);
      }
      return;
    }
    if (a.implicit) {
      // supabase-js reads the #access_token itself; just greet the user once the session is in.
      try { await sb.auth.getSession(); } catch (e) { }
      if (a.type === 'recovery') { if (!document.getElementById('xrs-newpass')) openSheet('newpass'); }
      else if (DONE_MSG[a.type] && XRS.user) notice('All set', DONE_MSG[a.type], true);
    }
  }
  // Gold pill under the member's name in their own account sheet: "Founding Member #N" (same gold style as the FOUNDING 50 pill).
  // Shown only when the member has a founding number; everyone else sees nothing. Only the signed-in member's own number is ever read.
  function foundingPillText() {
    var n = XRS.foundingNumber;
    return (XRS.founding && typeof n === 'number' && n > 0) ? 'Founding Member #' + n : '';
  }
  function paintFoundingPill() {
    var t = foundingPillText();
    var pill = document.getElementById('xrs-fm-pill');
    if (!t) { if (pill) pill.remove(); return; }
    if (!pill) {
      var anchor = document.getElementById('xrs-email-shown');
      if (!anchor || !anchor.parentNode) return;
      pill = h('div', { class: 'xrs-fm-pill', id: 'xrs-fm-pill' });
      anchor.parentNode.appendChild(pill);
    }
    pill.textContent = t;
  }

  async function loadProfile(sb) {
    try {
      // Own row only (RLS "profiles: read own"); founding_number is readable by the member for their own row.
      var r = await sb.from('profiles').select('display_name, founding_member, founding_number').maybeSingle();
      XRS.profileName = (r.data && r.data.display_name) || (XRS.user && XRS.user.meta.display_name) || '';
      XRS.founding = !!(r.data && r.data.founding_member);
      var fn = r.data && r.data.founding_number;
      XRS.foundingNumber = (typeof fn === 'number' && fn > 0) ? fn : null;
      renderButton();
      var fb = document.getElementById('xrs-founding');
      if (fb) { fb.style.display = XRS.founding ? '' : 'none'; paintFoundingPill(); }
    } catch (e) { }
  }

  // ---------------- Founding 50 (spots left; public count only, no personal data) ----------------
  // One tiny anonymous RPC call (no supabase-js needed). Cached for this session; the last known value is
  // kept so a fast page can show/hide the offer before the network answers. Never throws.
  var FOUNDING_CAP = 50;
  var SPOTS_KEY = 'xraysavvy.foundingSpots.v2', spotsPromise = null;
  function foundingSpotsCached() {
    try { var c = JSON.parse(lsGet(SPOTS_KEY) || 'null'); return c && typeof c.n === 'number' ? c : null; } catch (e) { return null; }
  }
  function foundingSpots() {
    if (spotsPromise) return spotsPromise;
    var c = foundingSpotsCached();
    if (c && Date.now() - c.t < 5 * 60 * 1000) return (spotsPromise = Promise.resolve(c.n));
    spotsPromise = fetch(SUPABASE_URL + '/rest/v1/rpc/founding_spots_left', {
      method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: '{}'
    }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (n) { if (typeof n !== 'number' || !isFinite(n)) throw new Error('bad count'); n = Math.max(0, Math.min(FOUNDING_CAP, Math.floor(n))); lsSet(SPOTS_KEY, JSON.stringify({ n: n, t: Date.now() })); return n; })
      .catch(function () { spotsPromise = null; return c ? c.n : null; });
    return spotsPromise;
  }
  // "Founding 50" banner for the sign-up sheet. Stays hidden until the public count arrives, and hides again
  // if the count is unavailable (offline / RPC error) or no spots are left. Never throws.
  function foundingBanner() {
    var pill = h('span', { class: 'xrs-f50-pill', text: 'FOUNDING 50' });
    var num = h('b', { text: '' });
    var count = h('span', { class: 'xrs-f50-count' }, [num, h('span', { text: ' of ' + FOUNDING_CAP + ' spots left' })]);
    var fill = h('i', {});
    var bar = h('div', { class: 'xrs-f50-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(FOUNDING_CAP), 'aria-label': 'Founding 50 spots taken' }, [fill]);
    var cap = h('div', { class: 'xrs-f50-cap' });
    var box = h('div', { class: 'xrs-f50', id: 'xrs-f50', style: 'display:none' }, [
      h('div', { class: 'xrs-f50-top' }, [pill, count]), bar, cap,
      h('p', { class: 'xrs-f50-sub', text: 'The first ' + FOUNDING_CAP + ' members get Pro free for life. Current Study Zen scenes stay free for registered users.' })]);
    function set(n) {
      if (typeof n !== 'number' || !(n > 0)) { box.style.display = 'none'; return; }
      var taken = FOUNDING_CAP - n;
      num.textContent = String(n);
      fill.style.width = Math.round(taken / FOUNDING_CAP * 100) + '%';
      bar.setAttribute('aria-valuenow', String(taken));
      cap.textContent = taken + ' of ' + FOUNDING_CAP + ' already in';
      box.style.display = '';
    }
    var c = foundingSpotsCached(); if (c) set(c.n);
    try { foundingSpots().then(function (n) { set(n); }, function () { set(null); }); } catch (e) { set(null); }
    return box;
  }

  // ---------------- result logging (async, never blocks the quiz) ----------------
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16); (window.crypto || window.msCrypto).getRandomValues(b);
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function readQ() { try { var q = JSON.parse(lsGet(QUEUE_KEY) || '[]'); return Array.isArray(q) ? q : []; } catch (e) { return []; } }
  function writeQ(q) { lsSet(QUEUE_KEY, JSON.stringify(q.slice(-2000))); }
  var flushTimer = null;
  function cut(v, n) { return v == null ? null : String(v).slice(0, n); }
  // rows: [{source, field, correct, result?, projection?, group_label?, deck_client_id?, deck_name?}]
  // Returns the row ids. Logged out: home-page quiz answers ('projections') are kept here with user_id null
  // (same row shape and timestamp) and are claimed by the account that next signs in on this device.
  // Each row's id is a client-made uuid and the table's primary key, so a resend can never make a duplicate.
  function log(rows) {
    var list = (Array.isArray(rows) ? rows : [rows]);
    if (!XRS.user) list = list.filter(function (r) { return r && r.source === 'projections'; });
    if (!list.length) return [];
    var now = new Date().toISOString();
    var q = readQ(), ids = [], uid = XRS.user ? XRS.user.id : null;
    list.forEach(function (r) {
      var id = uuid(); ids.push(id);
      q.push({ id: id, user_id: uid, source: r.source, field: r.field, correct: !!r.correct, result: r.result || null,
        projection: cut(r.projection, 200), group_label: cut(r.group_label, 200),
        deck_client_id: cut(r.deck_client_id, 100), deck_name: cut(r.deck_name, 200), created_at: now });
    });
    writeQ(q);
    if (uid) { clearTimeout(flushTimer); flushTimer = setTimeout(flush, 1200); }
    return ids;
  }
  function claimSignedOut(uid) {
    if (!uid) return;
    var q = readQ(), n = 0;
    q.forEach(function (r) { if (r && r.user_id == null) { r.user_id = uid; n++; } });
    if (n) writeQ(q);
  }
  // Fix an answer after the fact (e.g. "I was right").
  function mark(id, patch) {
    if (!id || !XRS.user) return;
    var q = readQ(), hit = q.find(function (r) { return r.id === id; });
    if (hit) { Object.assign(hit, patch); writeQ(q); return; }
    loadClient().then(function (sb) { return sb.from('quiz_results').update(patch).eq('id', id); }).catch(function () { });
  }
  var flushing = false;
  async function flush() {
    if (flushing || !XRS.user) return;
    var q = readQ(); if (!q.length) return;
    flushing = true;
    try {
      var sb = await loadClient();
      var s = await sb.auth.getSession();
      var uid = s.data.session && s.data.session.user.id;
      if (!uid) return;
      var mine = q.filter(function (r) { return r.user_id === uid; }).slice(0, 500);
      if (mine.length) {
        // ON CONFLICT (id) DO NOTHING: rows already sent (a retry, or another tab) are skipped, the rest go in.
        var res = await sb.from('quiz_results').upsert(mine, { onConflict: 'id', ignoreDuplicates: true });
        if (res.error && res.error.code !== '23505') throw res.error; // 23505 = already sent
      }
      var sent = {}; mine.forEach(function (r) { sent[r.id] = 1; });
      // keep signed-out answers (user_id null) for whoever signs in next; drop what was sent
      writeQ(readQ().filter(function (r) { return !sent[r.id] && (r.user_id === uid || r.user_id == null); }));
      if (readQ().some(function (r) { return r.user_id === uid; })) setTimeout(flush, 500);
    } catch (e) { console.warn('[XRS] will retry sending results later', e); }
    finally { flushing = false; }
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flush(); });

  // ---------------- UI: account button + sheet ----------------
  var css = '' +
    '.xrs-acct{background:var(--card,#1a2332);border:1px solid var(--border,#38444d);color:var(--text,#e7e9ea);border-radius:999px;padding:0.35rem 0.8rem;font-size:0.85rem;cursor:pointer;font-family:inherit;white-space:nowrap;min-height:34px}' +
    '.xrs-acct.in{background:var(--accent,#1d9bf0);border-color:var(--accent,#1d9bf0);color:#fff;font-weight:700;min-width:34px;padding:0.35rem 0.6rem}' +
    '.xrs-ov{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:10000;display:flex;align-items:flex-end;justify-content:center}' +
    '.xrs-sheet{background:var(--card,#1a2332);color:var(--text,#e7e9ea);width:100%;max-width:480px;border-radius:16px 16px 0 0;border:1px solid var(--border,#38444d);padding:1rem 1rem calc(1rem + env(safe-area-inset-bottom));max-height:92vh;overflow:auto;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;line-height:1.45}' +
    '@media(min-width:600px){.xrs-ov{align-items:center}.xrs-sheet{border-radius:16px}}' +
    '.xrs-sheet h2{margin:0;font-size:1.15rem}.xrs-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:0.6rem}' +
    '.xrs-x{background:none;border:none;color:var(--muted,#8b98a5);font-size:1.5rem;cursor:pointer;line-height:1;padding:0.2rem 0.5rem}' +
    '.xrs-seg{display:flex;gap:0.4rem;margin-bottom:0.7rem}.xrs-seg button{flex:1;border:1px solid var(--border,#38444d);background:var(--bg,#0f1419);color:var(--text,#e7e9ea);border-radius:999px;padding:0.5rem;font-size:0.95rem;cursor:pointer;font-family:inherit}' +
    '.xrs-seg button.on{background:var(--accent,#1d9bf0);border-color:var(--accent,#1d9bf0);color:#fff}' +
    '.xrs-sheet label{display:block;color:var(--muted,#8b98a5);font-size:0.85rem;margin:0.55rem 0 0.25rem}' +
    '.xrs-sheet input{width:100%;padding:0.7rem 0.9rem;border-radius:10px;border:1px solid var(--border,#38444d);background:var(--bg,#0f1419);color:var(--text,#e7e9ea);font-size:16px;font-family:inherit;box-sizing:border-box}' +
    '.xrs-go{width:100%;margin-top:0.9rem;padding:0.75rem;border:none;border-radius:10px;background:var(--accent,#1d9bf0);color:#fff;font-size:1rem;font-weight:600;cursor:pointer;font-family:inherit}' +
    '.xrs-go.sec{background:#38444d}.xrs-go:disabled{opacity:.6}' +
    '.xrs-go.alt{background:transparent;color:var(--accent,#1d9bf0);border:1px solid var(--accent,#1d9bf0)}' +
    '.xrs-link{background:none;border:none;color:var(--accent,#1d9bf0);cursor:pointer;font-size:0.9rem;padding:0.5rem 0;font-family:inherit}' +
    '.xrs-msg{margin-top:0.7rem;padding:0.6rem 0.8rem;border-radius:8px;font-size:0.9rem}.xrs-msg.err{background:#3d1a1c;color:#ff8a92}.xrs-msg.ok{background:#0d3d2e;color:#00ba7c}' +
    '.xrs-note{color:var(--muted,#8b98a5);font-size:0.8rem;margin-top:0.8rem}' +
    '.xrs-sheet textarea{width:100%;min-height:9rem;padding:0.7rem 0.9rem;border-radius:10px;border:1px solid var(--border,#38444d);background:var(--bg,#0f1419);color:var(--text,#e7e9ea);font-size:16px;line-height:1.4;font-family:inherit;box-sizing:border-box;resize:vertical}' +
    '.xrs-sheet textarea:focus{outline:2px solid var(--accent,#1d9bf0);outline-offset:0}' +
    '.xrs-count{text-align:right;color:var(--muted,#8b98a5);font-size:0.78rem;margin-top:0.25rem;font-variant-numeric:tabular-nums}.xrs-count.warn{color:#ffd400}.xrs-count.max{color:#ff8a92}' +
    '.xrs-thanks{text-align:center;padding:1.2rem 0.4rem 0.4rem}.xrs-thanks .xrs-bulb{font-size:2.4rem;line-height:1}.xrs-thanks h3{margin:0.6rem 0 0.3rem;font-size:1.15rem}.xrs-thanks p{margin:0;color:var(--muted,#8b98a5);font-size:0.95rem;line-height:1.4}' +
    '.xrs-nudge{position:relative;margin:0.8rem 0 0;padding:0.8rem 2.2rem 0.8rem 0.9rem;border-radius:12px;background:var(--card,#1a2332);border:1px solid var(--border,#38444d);border-left:4px solid var(--accent,#1d9bf0);color:var(--text,#e7e9ea);font-size:0.95rem;line-height:1.4;text-align:left;animation:xrs-in .25s ease-out}' +
    '.xrs-nudge p{margin:0 0 0.65rem}.xrs-nudge .xrs-nudge-lead{margin:0 0 0.2rem;font-size:0.88rem;color:var(--muted,#8b98a5)}.xrs-nudge .xrs-nudge-head{font-weight:700}.xrs-nudge .xrs-nudge-f50{margin:-0.2rem 0 0.65rem;font-size:0.85rem;color:var(--muted,#8b98a5)}.xrs-nudge .xrs-nudge-f50 b{color:var(--text,#e7e9ea)}.xrs-nudge-row{display:flex;gap:0.5rem;flex-wrap:wrap}' +
    '.xrs-nudge-row button{min-height:40px;padding:0.5rem 1rem;border-radius:999px;font-size:0.92rem;font-weight:600;cursor:pointer;font-family:inherit}' +
    '.xrs-nudge-go{background:var(--accent,#1d9bf0);border:1px solid var(--accent,#1d9bf0);color:#fff}' +
    '.xrs-nudge-later{background:none;border:1px solid var(--border,#38444d);color:var(--muted,#8b98a5)}' +
    '.xrs-nudge-x{position:absolute;top:0.3rem;right:0.35rem;background:none;border:none;color:var(--muted,#8b98a5);font-size:1.3rem;line-height:1;cursor:pointer;padding:0.3rem 0.45rem}' +
    '.xrs-f50{margin:0.85rem 0 0;padding:0.7rem 0.8rem 0.75rem;border-radius:12px;background:var(--bg,#0f1419);border:1px solid rgba(29,155,240,.4)}' +
    '.xrs-f50-top{display:flex;align-items:baseline;justify-content:space-between;gap:0.6rem}' +
    '.xrs-f50-pill{display:inline-block;font-size:0.68rem;font-weight:700;letter-spacing:0.07em;color:#f5d58a;background:rgba(245,197,81,.12);border:1px solid rgba(245,197,81,.35);border-radius:999px;padding:0.18rem 0.5rem}' +
    '.xrs-f50-count{font-size:0.78rem;font-weight:600;color:var(--muted,#8b98a5);white-space:nowrap}.xrs-f50-count b{font-size:1.2rem;font-weight:750;letter-spacing:-0.02em;color:var(--text,#e7e9ea)}' +
    '.xrs-f50-bar{height:7px;margin-top:0.5rem;border-radius:999px;background:rgba(255,255,255,.08);overflow:hidden}' +
    '.xrs-f50-bar i{display:block;height:100%;width:0;border-radius:999px;background:linear-gradient(90deg,var(--accent,#1d9bf0),#4fe0a8)}' +
    '.xrs-f50-cap{margin-top:0.3rem;font-size:0.75rem;color:var(--muted,#8b98a5)}' +
    '.xrs-f50-sub{margin:0.45rem 0 0;font-size:0.82rem;color:var(--muted,#8b98a5);line-height:1.4}' +
    '.xrs-badge{margin-top:0.8rem;padding:0.65rem 0.8rem;border-radius:12px;background:linear-gradient(135deg,rgba(29,155,240,.18),rgba(0,186,124,.12));border:1px solid rgba(29,155,240,.45)}' +
    '.xrs-fm-pill{display:inline-block;margin-top:0.3rem;font-size:0.68rem;font-weight:700;letter-spacing:0.04em;color:#f5d58a;background:rgba(245,197,81,.12);border:1px solid rgba(245,197,81,.35);border-radius:999px;padding:0.18rem 0.5rem;white-space:nowrap}' +
    '.xrs-badge b{display:block;font-size:1rem}.xrs-badge span{display:block;color:var(--muted,#8b98a5);font-size:0.85rem;margin-top:0.15rem}' +
    '.xrs-shares-h{margin:1.1rem 0 0.25rem;font-size:0.95rem;color:var(--muted,#8b98a5)}' +
    '.xrs-share{margin-top:0.55rem;padding:0.75rem 0.8rem;border:1px solid var(--border,#38444d);border-radius:12px;background:var(--bg,#0f1419)}' +
    '.xrs-share-name{font-weight:650;overflow-wrap:anywhere}' +
    '.xrs-share-orig{color:var(--muted,#8b98a5);font-size:0.8rem;margin-top:0.15rem}' +
    '.xrs-share-actions{display:flex;gap:0.45rem;margin-top:0.65rem;flex-wrap:wrap}' +
    '.xrs-share-btn{flex:1 1 5.5rem;min-height:44px;border-radius:10px;border:1px solid var(--border,#38444d);background:var(--card,#1a2332);color:var(--text,#e7e9ea);font:inherit;font-size:0.95rem;font-weight:600;cursor:pointer}' +
    '.xrs-share-btn.danger{background:#3d1a1c;border-color:#5a2428;color:#f4212e}' +
    '.xrs-dlg-ov{position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:10050;display:flex;align-items:flex-end;justify-content:center}' +
    '.xrs-dlg{width:100%;max-width:480px;background:var(--card,#1a2332);color:var(--text,#e7e9ea);border-radius:16px 16px 0 0;border:1px solid var(--border,#38444d);padding:1rem 1rem calc(1rem + env(safe-area-inset-bottom,0px));box-sizing:border-box}' +
    '@media(min-width:600px){.xrs-dlg-ov{align-items:center;padding:1rem}.xrs-dlg{border-radius:16px}}' +
    '.xrs-dlg h3{margin:0 0 0.4rem;font-size:1.12rem;line-height:1.3}' +
    '.xrs-dlg p{margin:0 0 0.75rem;color:var(--muted,#8b98a5);font-size:0.95rem}' +
    '.xrs-dlg-row{display:flex;gap:0.5rem;margin-top:0.85rem}' +
    '.xrs-dlg-row button{flex:1;min-height:46px;margin-top:0}' +
    '@keyframes xrs-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}' +
    '@media (prefers-reduced-motion:reduce){.xrs-nudge{animation:none}}';
  function addCss() { if (document.getElementById('xrs-css')) return; var s = document.createElement('style'); s.id = 'xrs-css'; s.textContent = css; document.head.appendChild(s); }

  function initials() {
    var u = XRS.user; if (!u) return '';
    var n = (XRS.profileName || (u.meta && u.meta.display_name) || '').trim();
    if (n) { var p = n.split(/\s+/); return ((p[0][0] || '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
    return (u.email || '?')[0].toUpperCase();
  }
  function renderButton() {
    var slot = document.getElementById('acct-slot'); if (!slot) return;
    var b = slot.querySelector('.xrs-acct');
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.id = 'acct-btn'; b.className = 'xrs-acct'; b.onclick = function () { openSheet(); }; slot.appendChild(b); }
    if (XRS.user) { b.textContent = initials(); b.classList.add('in'); b.setAttribute('aria-label', 'Account: ' + (XRS.user.email || '')); b.title = XRS.user.email || ''; }
    else { b.textContent = 'Log in'; b.classList.remove('in'); b.setAttribute('aria-label', 'Log in or sign up'); b.title = ''; }
  }

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    for (var k in (attrs || {})) { if (k === 'onclick') e.onclick = attrs[k]; else if (k === 'text') e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  var ov = null;
  function closeSheet() { if (ov) { ov.remove(); ov = null; document.body.style.overflow = ''; } }
  function pageUrl() {
    var u = location.origin + location.pathname;
    var m = String(location.search || '').match(/[?&]share=([A-Za-z0-9]{10,32})/);
    if (m) u += '?share=' + m[1];
    return u;
  }
  function friendly(err) {
    var m = (err && (err.message || err.error_description)) || String(err || 'Something went wrong');
    var code = err && err.code;
    if (/invalid login credentials/i.test(m)) return 'Wrong email or password.';
    if (/email not confirmed/i.test(m) || code === 'email_not_confirmed') return 'Please confirm your email first (check your inbox), then log in.';
    if (/not authorized/i.test(m) || code === 'email_address_not_authorized') return 'We couldn\'t send an email to that address right now. Please try again later.';
    if (code === 'email_address_invalid' || /email address .* is invalid/i.test(m)) return 'That email address can\'t be used — please use your real email.';
    if (/rate limit/i.test(m) || code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') return 'Too many emails sent recently. Please wait a minute and try again.';
    if (/error sending/i.test(m)) return 'We couldn\'t send the email right now. Please try again in a few minutes.';
    if (code === 'same_password' || /should be different/i.test(m)) return 'Pick a password different from your old one.';
    if (/already registered|already been registered|user_already_exists/i.test(m)) return 'That email already has an account — try Log in.';
    if (/password should be|weak_password/i.test(m)) return 'Password is too short — use at least 6 characters.';
    if (/fetch|network|load/i.test(m)) return 'No connection right now. Try again in a moment.';
    return m;
  }

  // My Decks: decks live in this browser's localStorage (synced in when logged in), so the count is cheap.
  // (Decks now live in IndexedDB via deck-storage.js / DeckDB; DeckDB.count() is cheap and works before it has finished loading.)
  function deckCount() {
    if (window.DeckDB) { try { return DeckDB.count(); } catch (e) { return 0; } }
    try { var v = JSON.parse(localStorage.getItem('xraysavvy.decks.v1') || '[]'); return Array.isArray(v) ? v.length : 0; } catch (e) { return 0; }
  }
  // Owner-only preview: the owner account calls this place "My Library" (my-library.js); everyone else keeps "My Decks".
  function decksName() { return XRS.user && XRS.user.id === OWNER_ID ? 'My Library' : 'My Decks'; }
  function openMyDecks() {
    closeSheet();
    if (window.showMyDecks) window.showMyDecks(); // only upload.html defines it
    else location.href = './upload.html#decks';
  }

  // Saved copies of shared links live on THIS user's `decks` rows (own-user RLS).
  // Rename/delete never write to shared_decks (the owner's original file).
  var DECKS_KEY = 'xraysavvy.decks.v1', TOMBS_KEY = 'xraysavvy.deckTombs.v1', SAVED_SHARES_KEY = 'xraysavvy.savedShares';
  // With DeckDB (every page that loads deck-storage.js) these use the live deck list; otherwise the old localStorage list.
  function readUserDecks() {
    if (window.DeckDB) return DeckDB.isReady ? DeckDB.live().slice() : [];
    try { var v = JSON.parse(localStorage.getItem(DECKS_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function writeUserDecks(all) { try { localStorage.setItem(DECKS_KEY, JSON.stringify(all)); } catch (e) { } }
  // Store changed decks / remove decks by id. Resolves only when really stored; throws a clear message when not.
  async function storeDecks(all, changed, removedIds) {
    if (window.DeckDB) { await DeckDB.ready; await DeckDB.commit(changed || [], removedIds || []); return; }
    writeUserDecks(all);
  }
  function listSavedShares() {
    var map = {};
    readUserDecks().forEach(function (d) {
      if (!d || !d.sourceShareId) return;
      (map[d.sourceShareId] = map[d.sourceShareId] || []).push(d);
    });
    return Object.keys(map).map(function (id) {
      var rows = map[id];
      var name = String(rows[0].shareDisplayName || rows[0].name || 'Shared deck').slice(0, 120);
      var orig = rows[0].sourceTitle ? String(rows[0].sourceTitle).slice(0, 200) : '';
      return { shareId: id, name: name, sourceTitle: orig && orig !== name ? orig : '', decks: rows };
    }).sort(function (a, b) { return a.name.localeCompare(b.name); });
  }
  function touchSaved(d) { var now = new Date().toISOString(); d._mod = now; d.updatedAt = now; }
  async function pushSavedDeckRows(rows, deleting) {
    if (!XRS.user || !rows || !rows.length) return;
    try {
      var sb = await loadClient();
      var now = new Date().toISOString();
      for (var i = 0; i < rows.length; i++) {
        var d = rows[i], res;
        if (deleting) res = await sb.from('decks').update({ deleted: true, data: {}, updated_at: now }).eq('client_id', d.id);
        else res = await sb.from('decks').update({ name: String(d.name || '').slice(0, 200), kind: d.mode === 'learn' ? 'learn' : 'cram', data: d, updated_at: d._mod || now, deleted: false }).eq('client_id', d.id);
        if (res && res.error) throw res.error;
      }
    } catch (e) { console.warn('[XRS] saved-share sync later', e); }
  }
  async function renameSavedShare(shareId, name) {
    name = String(name || '').trim().slice(0, 120);
    if (!shareId || !name) return null;
    var all = readUserDecks(), changed = [];
    all.forEach(function (d) {
      if (!d || d.sourceShareId !== shareId) return;
      if (!d.sourceTitle) d.sourceTitle = d.name;
      d.shareDisplayName = name;
      d.name = name;
      touchSaved(d);
      changed.push(d);
    });
    if (!changed.length) return null;
    await storeDecks(all, changed, []);
    if (window.DeckSync) DeckSync.schedule(200);
    else await pushSavedDeckRows(changed, false);
    return name;
  }
  async function removeSavedShare(shareId) {
    if (!shareId) return;
    var all = readUserDecks();
    var gone = all.filter(function (d) { return d && d.sourceShareId === shareId; });
    if (!gone.length) return;
    await storeDecks(all.filter(function (d) { return !d || d.sourceShareId !== shareId; }), [], gone.map(function (d) { return d.id; }));
    var when = new Date().toISOString(), tombs = {};
    try { tombs = JSON.parse(localStorage.getItem(TOMBS_KEY) || '{}') || {}; } catch (e) { tombs = {}; }
    gone.forEach(function (d) {
      tombs[d.id] = when;
      if (window.DeckSync && DeckSync.tombstone) DeckSync.tombstone(d.id);
    });
    try { localStorage.setItem(TOMBS_KEY, JSON.stringify(tombs)); } catch (e) { }
    try {
      var m = JSON.parse(localStorage.getItem(SAVED_SHARES_KEY) || '{}') || {};
      delete m[shareId];
      gone.forEach(function (d) { Object.keys(m).forEach(function (k) { if (m[k] === d.id) delete m[k]; }); });
      localStorage.setItem(SAVED_SHARES_KEY, JSON.stringify(m));
    } catch (e) { }
    if (window.DeckSync) DeckSync.schedule(200);
    else await pushSavedDeckRows(gone, true);
  }
  var shareDlg = null;
  function closeShareDlg() { if (shareDlg) { shareDlg.remove(); shareDlg = null; } }
  function openShareDlg(title, bodyKids, actions) {
    closeShareDlg();
    shareDlg = h('div', { class: 'xrs-dlg-ov', role: 'dialog', 'aria-modal': 'true' });
    shareDlg.addEventListener('click', function (e) { if (e.target === shareDlg) closeShareDlg(); });
    var box = h('div', { class: 'xrs-dlg' }, [h('h3', { text: title })].concat(bodyKids || []).concat([h('div', { class: 'xrs-dlg-row' }, actions)]));
    shareDlg.appendChild(box);
    document.body.appendChild(shareDlg);
    return box;
  }
  function promptRenameShare(shareId, onDone) {
    var g = listSavedShares().filter(function (x) { return x.shareId === shareId; })[0];
    var inp = h('input', { type: 'text', id: 'xrs-share-rename', maxlength: '120', value: (g && g.name) || '' });
    inp.value = (g && g.name) || '';
    var save = h('button', { type: 'button', class: 'xrs-go', text: 'Save' });
    var cancel = h('button', { type: 'button', class: 'xrs-go sec', text: 'Cancel', onclick: closeShareDlg });
    save.onclick = async function () {
      save.disabled = true;
      try { await renameSavedShare(shareId, inp.value); closeShareDlg(); if (onDone) onDone(); } catch (e) { alert((e && e.message) || 'Could not save that change.'); } finally { save.disabled = false; }
    };
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); save.click(); } });
    openShareDlg('Rename saved link', [
      h('p', { text: 'Only you will see this name. The original shared file is unchanged.' }),
      inp
    ], [cancel, save]);
    setTimeout(function () { inp.focus(); inp.select(); }, 50);
  }
  function promptDeleteShare(shareId, onDone) {
    var g = listSavedShares().filter(function (x) { return x.shareId === shareId; })[0];
    var label = (g && g.name) || 'this saved link';
    var extra = g && g.decks && g.decks.length > 1 ? ' This includes your Learn and Cram copies.' : '';
    var go = h('button', { type: 'button', class: 'xrs-go', style: 'background:#c62828', text: 'Remove' });
    var cancel = h('button', { type: 'button', class: 'xrs-go sec', text: 'Cancel', onclick: closeShareDlg });
    go.onclick = async function () {
      go.disabled = true;
      try { await removeSavedShare(shareId); closeShareDlg(); if (onDone) onDone(); } catch (e) { alert((e && e.message) || 'Could not remove that.'); } finally { go.disabled = false; }
    };
    openShareDlg('Remove from your account?', [
      h('p', { text: 'Remove “' + label + '” from your account?' + extra + ' This only deletes your saved copy. The original shared file is not changed.' })
    ], [cancel, go]);
  }
  function renderSavedShareList(sheet, onChange) {
    var shares = listSavedShares();
    if (!shares.length) return;
    sheet.appendChild(h('h3', { class: 'xrs-shares-h', text: 'Shared with me' }));
    sheet.appendChild(h('div', { class: 'xrs-note', style: 'margin-top:0.2rem', text: 'Files you opened from a shared link. Rename or remove them here — the original stays with the owner.' }));
    shares.forEach(function (g) {
      var openBtn = h('button', { type: 'button', class: 'xrs-share-btn', text: 'Open' });
      openBtn.onclick = function () { closeShareDlg(); closeSheet(); if (window.showMyDecks) window.showMyDecks(); else location.href = './upload.html#decks'; };
      var ren = h('button', { type: 'button', class: 'xrs-share-btn', text: 'Rename' });
      ren.onclick = function () { promptRenameShare(g.shareId, function () { if (onChange) onChange(); else openSheet('account'); }); };
      var del = h('button', { type: 'button', class: 'xrs-share-btn danger', text: 'Delete' });
      del.onclick = function () { promptDeleteShare(g.shareId, function () { if (onChange) onChange(); else openSheet('account'); }); };
      var kids = [h('div', { class: 'xrs-share-name', text: g.name })];
      if (g.sourceTitle) kids.push(h('div', { class: 'xrs-share-orig', text: 'Original: ' + g.sourceTitle }));
      kids.push(h('div', { class: 'xrs-share-actions' }, [openBtn, ren, del]));
      sheet.appendChild(h('div', { class: 'xrs-share' }, kids));
    });
  }
  XRS.savedShares = { list: listSavedShares, rename: renameSavedShare, remove: removeSavedShare, promptRename: promptRenameShare, promptDelete: promptDeleteShare };

  function notice(title, text, ok, offerReset) { openSheet('notice', { title: title, text: text, ok: ok, offerReset: offerReset }); }
  function openSheet(view, opts) {
    addCss(); closeSheet();
    view = view || (XRS.user ? 'account' : 'login');
    ov = h('div', { class: 'xrs-ov', role: 'dialog', 'aria-modal': 'true' });
    ov.addEventListener('click', function (e) { if (e.target === ov) closeSheet(); });
    var sheet = h('div', { class: 'xrs-sheet', id: 'xrs-sheet' });
    ov.appendChild(sheet); document.body.appendChild(ov); document.body.style.overflow = 'hidden';
    var titles = { login: 'Log in', signup: 'Create account', forgot: 'Reset password', newpass: 'Set a new password', account: 'Your account', idea: '\uD83D\uDCA1 Suggest an idea', notice: (opts && opts.title) || 'XRaySavvy' };
    sheet.appendChild(h('div', { class: 'xrs-top' }, [h('h2', { text: titles[view] }), h('button', { class: 'xrs-x', 'aria-label': 'Close', onclick: closeSheet, text: '×' })]));
    var msg = h('div', { class: 'xrs-msg hidden', style: 'display:none' });
    function say(t, ok) { msg.textContent = t; msg.className = 'xrs-msg ' + (ok ? 'ok' : 'err'); msg.style.display = t ? 'block' : 'none'; }

    if (view === 'notice') {
      sheet.appendChild(msg); say(opts.text, opts.ok);
      if (opts.offerReset) {
        sheet.appendChild(h('button', { class: 'xrs-go', onclick: function () { openSheet('forgot'); }, text: 'Email me a new reset link' }));
        sheet.appendChild(h('button', { class: 'xrs-go sec', onclick: function () { openSheet('login'); }, text: 'Log in' }));
      } else sheet.appendChild(h('button', { class: 'xrs-go', id: 'xrs-ok', onclick: closeSheet, text: 'OK' }));
      return;
    }
    if (view === 'idea') {
      var IDEA_MAX = 800, IDEA_MIN = 10;
      var types = [['feature', 'Feature'], ['scene', 'New scene'], ['other', 'Other']];
      var ideaType = (opts && opts.type === 'scene') ? 'scene' : (opts && opts.type === 'other') ? 'other' : 'feature';
      var ideaCtx = (opts && opts.context) || null;
      var holders = {
        feature: 'e.g. A timer for quizzes, or flashcards for ...',
        scene: 'e.g. A cozy library with rain on the window, or a beach at sunset ...',
        other: 'Tell us anything you would like to see ...'
      };
      var seg = h('div', { class: 'xrs-seg', id: 'xrs-idea-types', role: 'group', 'aria-label': 'Type of idea' });
      var segBtns = {};
      types.forEach(function (t) {
        var b = h('button', { type: 'button', 'data-type': t[0], text: t[1], 'aria-pressed': String(t[0] === ideaType) });
        if (t[0] === ideaType) b.className = 'on';
        b.onclick = function () {
          ideaType = t[0];
          types.forEach(function (x) { segBtns[x[0]].className = x[0] === ideaType ? 'on' : ''; segBtns[x[0]].setAttribute('aria-pressed', String(x[0] === ideaType)); });
          ta.placeholder = holders[ideaType];
        };
        segBtns[t[0]] = b; seg.appendChild(b);
      });
      var ta = h('textarea', { id: 'xrs-idea-text', maxlength: String(IDEA_MAX), rows: '6', placeholder: holders[ideaType], 'aria-label': 'Your idea' });
      var count = h('div', { class: 'xrs-count', id: 'xrs-idea-count', text: '0 / ' + IDEA_MAX });
      ta.oninput = function () {
        var n = ta.value.length;
        if (msg.style.display === 'block') say('');
        count.textContent = n + ' / ' + IDEA_MAX;
        count.className = 'xrs-count' + (n >= IDEA_MAX ? ' max' : n >= IDEA_MAX - 100 ? ' warn' : '');
      };
      var sendBtn = h('button', { type: 'button', class: 'xrs-go', id: 'xrs-idea-send', text: 'Send idea' });
      sheet.appendChild(h('p', { class: 'xrs-note', style: 'margin:0 0 0.7rem', text: 'What should we build next? New features, new Study Zen scenes, anything. We read every idea.' }));
      sheet.appendChild(seg);
      sheet.appendChild(ta); sheet.appendChild(count);
      sheet.appendChild(sendBtn); sheet.appendChild(msg);
      sheet.appendChild(h('div', { class: 'xrs-note', text: 'Sent with your account so we know who it is from.' }));
      sendBtn.onclick = async function () {
        var text = ta.value.trim();
        if (text.length < IDEA_MIN) { ta.focus(); return say('Please write a little more (at least ' + IDEA_MIN + ' characters).'); }
        say(''); sendBtn.disabled = true; sendBtn.textContent = 'Sending…';
        try {
          var sb = await loadClient();
          var r = await sb.rpc('submit_idea', { p_type: ideaType, p_text: text, p_context: ideaCtx });
          if (r.error) throw r.error;
          sheet.textContent = '';
          sheet.appendChild(h('div', { class: 'xrs-top' }, [h('h2', { text: titles.idea }), h('button', { class: 'xrs-x', 'aria-label': 'Close', onclick: closeSheet, text: '×' })]));
          sheet.appendChild(h('div', { class: 'xrs-thanks', id: 'xrs-idea-thanks', role: 'status' }, [
            h('div', { class: 'xrs-bulb', 'aria-hidden': 'true', text: '\uD83D\uDE4C' }),
            h('h3', { text: 'Thank you!' }),
            h('p', { text: 'Your idea was sent. We read every one, and ideas that get built are made for students like you.' })]));
          sheet.appendChild(h('button', { type: 'button', class: 'xrs-go', id: 'xrs-idea-done', onclick: closeSheet, text: 'Done' }));
        } catch (err) {
          var m = (err && err.message) || '';
          if (/too many ideas/i.test(m)) say('You have sent a lot of ideas today. Please try again tomorrow.');
          else if (/sign in required/i.test(m) || (err && (err.code === '42501' || err.status === 401))) say('Please log in again to send an idea.');
          else say('Could not send your idea. Check your connection and try again.');
          sendBtn.disabled = false; sendBtn.textContent = 'Send idea';
        }
      };
      setTimeout(function () { try { ta.focus(); } catch (e) { } }, 60);
      return;
    }
    if (view === 'login' || view === 'signup') {
      sheet.appendChild(h('div', { class: 'xrs-seg' }, [
        h('button', { class: view === 'login' ? 'on' : '', onclick: function () { openSheet('login'); }, text: 'Log in' }),
        h('button', { class: view === 'signup' ? 'on' : '', onclick: function () { openSheet('signup'); }, text: 'Sign up' })]));
      var form = h('form', { id: 'xrs-form', novalidate: '' });
      var name = null;
      if (view === 'signup') { name = h('input', { type: 'text', id: 'xrs-name', autocomplete: 'nickname', maxlength: String(NAME_MAX), placeholder: 'e.g. Sam', required: '' }); form.appendChild(h('label', { for: 'xrs-name', text: 'Name' })); form.appendChild(name); }
      var email = h('input', { type: 'email', id: 'xrs-email', autocomplete: 'email', inputmode: 'email', autocapitalize: 'off', spellcheck: 'false', required: '' });
      var pass = h('input', { type: 'password', id: 'xrs-pass', autocomplete: view === 'signup' ? 'new-password' : 'current-password', minlength: '6', required: '' });
      form.appendChild(h('label', { for: 'xrs-email', text: 'Email' })); form.appendChild(email);
      form.appendChild(h('label', { for: 'xrs-pass', text: view === 'signup' ? 'Password (at least 6 characters)' : 'Password' })); form.appendChild(pass);
      var go = h('button', { type: 'submit', class: 'xrs-go', id: 'xrs-submit', text: view === 'signup' ? 'Create account' : 'Log in' });
      if (view === 'signup') form.appendChild(foundingBanner());
      form.appendChild(go); form.appendChild(msg);
      form.onsubmit = async function (e) {
        e.preventDefault(); say('');
        if (view === 'signup' && !name.value.trim()) { name.focus(); return say('Please enter your name. It\'s shown as your initials.'); }
        var em = email.value.trim(), pw = pass.value;
        if (!/^\S+@\S+\.\S+$/.test(em)) return say('Enter a valid email.');
        if (pw.length < 6) return say('Password needs at least 6 characters.');
        go.disabled = true; go.textContent = 'Please wait…';
        try {
          var sb = await loadClient(), r;
          if (view === 'signup') {
            r = await sb.auth.signUp({ email: em, password: pw, options: { emailRedirectTo: pageUrl(), data: { display_name: name.value.trim().slice(0, NAME_MAX) } } });
            if (r.error) throw r.error;
            if (r.data.user) markHasAccount();
            if (r.data.session) { say('Account created — you\'re logged in!', true); setTimeout(closeSheet, 900); }
            else if (r.data.user && r.data.user.identities && r.data.user.identities.length === 0) say('That email already has an account — try Log in.');
            else { say('Almost done! We emailed a confirmation link to ' + em + '. Tap it (check spam too) and you\'ll be logged in.', true); form.querySelectorAll('input').forEach(function (i) { i.disabled = true; }); go.style.display = 'none'; }
          } else {
            r = await sb.auth.signInWithPassword({ email: em, password: pw });
            if (r.error && (r.error.code === 'email_not_confirmed' || /email not confirmed/i.test(r.error.message || ''))) {
              say(friendly(r.error));
              var again = h('button', { type: 'button', class: 'xrs-go sec', id: 'xrs-resend', text: 'Resend confirmation email' });
              again.onclick = async function () {
                again.disabled = true;
                try { var rr = await sb.auth.resend({ type: 'signup', email: em, options: { emailRedirectTo: pageUrl() } }); if (rr.error) throw rr.error; say('Sent! Check your inbox (and spam) for the XRaySavvy email.', true); again.remove(); }
                catch (e2) { say(friendly(e2)); again.disabled = false; }
              };
              if (!document.getElementById('xrs-resend')) form.appendChild(again);
              return;
            }
            if (r.error) throw r.error;
            say('Logged in!', true); setTimeout(closeSheet, 600);
          }
        } catch (err) { say(friendly(err)); }
        finally { go.disabled = false; go.textContent = view === 'signup' ? 'Create account' : 'Log in'; }
      };
      sheet.appendChild(form);
      if (view === 'login') sheet.appendChild(h('button', { class: 'xrs-link', id: 'xrs-forgot', onclick: function () { openSheet('forgot'); }, text: 'Forgot password?' }));
      sheet.appendChild(h('div', { class: 'xrs-note', text: 'Optional: log in to sync your decks across devices and track your progress. Accounts store only your email, your decks and your quiz results.' }));
      sheet.appendChild(h('div', { style: 'text-align:center;margin-top:0.25rem' }, [h('button', { type: 'button', class: 'xrs-link', id: 'xrs-progress-out', onclick: function () { closeSheet(); if (onIndex && window.showProgressTab) window.showProgressTab(); else location.href = './index.html#progress'; }, text: '📊 See my progress' })]));
      var dcOut = deckCount();
      if (dcOut) sheet.appendChild(h('div', { style: 'text-align:center' }, [h('button', { class: 'xrs-link', id: 'xrs-mydecks', onclick: openMyDecks, text: '📚 My Decks on this device (' + dcOut + ')' })]));
      setTimeout(function () { (name || email).focus(); }, 50);
    } else if (view === 'forgot') {
      var em2 = h('input', { type: 'email', id: 'xrs-email', autocomplete: 'email', inputmode: 'email', autocapitalize: 'off' });
      var go2 = h('button', { class: 'xrs-go', text: 'Email me a reset link' });
      go2.onclick = async function () {
        var em = em2.value.trim(); if (!/^\S+@\S+\.\S+$/.test(em)) return say('Enter a valid email.');
        go2.disabled = true;
        try { var sb = await loadClient(); var r = await sb.auth.resetPasswordForEmail(em, { redirectTo: pageUrl() }); if (r.error) throw r.error; say('If that email has an account, a reset link is on its way. Check your inbox (and spam), then tap the link.', true); }
        catch (err) { say(friendly(err)); } finally { go2.disabled = false; }
      };
      sheet.appendChild(h('label', { for: 'xrs-email', text: 'Email' })); sheet.appendChild(em2); sheet.appendChild(go2); sheet.appendChild(msg);
      sheet.appendChild(h('button', { class: 'xrs-link', onclick: function () { openSheet('login'); }, text: '← Back to log in' }));
    } else if (view === 'newpass') {
      var np = h('input', { type: 'password', id: 'xrs-pass', autocomplete: 'new-password', minlength: '6' });
      sheet.setAttribute('data-view', 'newpass'); np.id = 'xrs-newpass';
      var go3 = h('button', { class: 'xrs-go', text: 'Save new password' });
      go3.onclick = async function () {
        if (np.value.length < 6) return say('Password needs at least 6 characters.');
        go3.disabled = true;
        try { var sb = await loadClient(); var r = await sb.auth.updateUser({ password: np.value }); if (r.error) throw r.error; say('Password updated. You\'re logged in.', true); setTimeout(closeSheet, 1200); }
        catch (err) { say(friendly(err)); } finally { go3.disabled = false; }
      };
      sheet.appendChild(h('label', { for: 'xrs-newpass', text: 'New password (at least 6 characters)' })); sheet.appendChild(np); sheet.appendChild(go3); sheet.appendChild(msg);
    } else {
      var u = XRS.user || {};
      sheet.appendChild(h('div', { style: 'display:flex;gap:0.7rem;align-items:center' }, [
        h('div', { class: 'xrs-acct in', id: 'xrs-ini', style: 'font-size:1rem;min-width:42px;min-height:42px;display:flex;align-items:center;justify-content:center', text: initials() }),
        h('div', {}, [h('div', { style: 'font-weight:600', id: 'xrs-shown-name', text: XRS.profileName || 'Logged in' }), h('div', { style: 'color:var(--muted,#8b98a5);font-size:0.9rem;word-break:break-all', id: 'xrs-email-shown', text: u.email || '' })])]));
      // Change display name (updates only this user's own profiles row; RLS + column grant allow display_name only).
      var nameIn = h('input', { type: 'text', id: 'xrs-editname', maxlength: String(NAME_MAX), autocomplete: 'nickname', placeholder: 'e.g. Sam', value: XRS.profileName || '' });
      var nameMsg = h('div', { class: 'xrs-msg', id: 'xrs-namemsg', style: 'display:none' });
      function nameSay(t, ok) { nameMsg.textContent = t; nameMsg.className = 'xrs-msg ' + (ok ? 'ok' : 'err'); nameMsg.style.display = t ? 'block' : 'none'; }
      var nameSave = h('button', { type: 'button', class: 'xrs-go alt', id: 'xrs-savename', text: 'Save name' });
      nameSave.onclick = async function () {
        var nm = nameIn.value.trim();
        if (!nm) { nameIn.focus(); return nameSay('Please enter a name. It\'s shown as your initials.'); }
        if (nm.length > NAME_MAX) return nameSay('Please keep your name to ' + NAME_MAX + ' characters or fewer.');
        nameSay(''); nameSave.disabled = true; nameSave.textContent = 'Saving…';
        try {
          var sb = await loadClient();
          var ses = await sb.auth.getSession();
          var uid = ses.data && ses.data.session && ses.data.session.user.id;
          if (!uid) throw new Error('Please log in again to change your name.');
          var r = await sb.from('profiles').update({ display_name: nm }).eq('id', uid).select('display_name');
          if (r.error) throw r.error;
          if (!r.data || !r.data.length) { // no profile row yet: create your own (RLS only allows id = you)
            var ins = await sb.from('profiles').insert({ id: uid, display_name: nm }).select('display_name');
            if (ins.error) throw ins.error;
            r = ins;
          }
          XRS.profileName = (r.data && r.data[0] && r.data[0].display_name) || nm;
          try { sb.auth.updateUser({ data: { display_name: XRS.profileName } }).catch(function () { }); } catch (e) { }
          nameIn.value = XRS.profileName;
          var sn = document.getElementById('xrs-shown-name'); if (sn) sn.textContent = XRS.profileName;
          var si = document.getElementById('xrs-ini'); if (si) si.textContent = initials();
          emit(); // refresh the header button and anything listening (e.g. shared deck names read XRS.profileName)
          nameSay('Name saved!', true);
        } catch (err) { nameSay(friendly(err)); }
        finally { nameSave.disabled = false; nameSave.textContent = 'Save name'; }
      };
      sheet.appendChild(h('label', { for: 'xrs-editname', text: 'Your name (shown as your initials)' })); sheet.appendChild(nameIn);
      sheet.appendChild(nameSave); sheet.appendChild(nameMsg);
      // Founding Member (first 50 accounts). Members with a founding number see a gold "Founding Member #N" pill.
      var badge = h('div', { class: 'xrs-badge', id: 'xrs-founding', style: XRS.founding ? '' : 'display:none' }, [
        h('b', { text: '🎖️ Founding Member' }),
        h('span', { text: 'You\'ll get free lifetime Pro when Pro features launch.' })]);
      sheet.appendChild(badge);
      paintFoundingPill();
      sheet.appendChild(h('div', { class: 'xrs-note', text: 'Your decks sync to this account and every answer counts toward your 📊 Progress.' }));
      var onIndex = /index\.html$|\/$/.test(location.pathname);
      sheet.appendChild(h('button', { class: 'xrs-go', onclick: function () { closeSheet(); if (onIndex && window.showProgressTab) window.showProgressTab(); else location.href = './index.html#progress'; }, text: '📊 See my progress' }));
      var dc = deckCount();
      sheet.appendChild(h('button', { class: 'xrs-go alt', id: 'xrs-mydecks', onclick: openMyDecks, text: '📚 ' + decksName() + (dc ? ' (' + dc + ')' : '') }));
      sheet.appendChild(h('button', { class: 'xrs-go alt', id: 'xrs-idea-open', onclick: function () { openIdea('feature', 'account'); }, text: '\uD83D\uDCA1 Suggest an idea' }));
      renderSavedShareList(sheet);
      var out = h('button', { class: 'xrs-go sec', id: 'xrs-logout', text: 'Log out' });
      out.onclick = async function () {
        out.disabled = true;
        try { await flush(); } catch (e) { }
        try { var sb = await loadClient(); await sb.auth.signOut(); } catch (e) { }
        try { localStorage.removeItem(STORAGE_KEY); } catch (e) { }
        XRS.user = null; XRS.profileName = ''; XRS.founding = false; XRS.foundingNumber = null; emit(); closeSheet();
      };
      sheet.appendChild(out); sheet.appendChild(msg);
      sheet.appendChild(h('div', { class: 'xrs-note', text: 'Logging out keeps the decks saved on this device. ' + PRIVACY }));
      // Owner only (the usage page and its data are also locked server-side).
      if (u.id === OWNER_ID) sheet.appendChild(h('div', { style: 'text-align:center;margin-top:0.4rem' }, [h('a', { href: './admin.html', id: 'xrs-usage', style: 'color:var(--muted,#8b98a5);font-size:0.8rem;text-decoration:none', text: 'Usage' })]));
    }
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });

  // Open the login sheet straight in a mode: openAuth('signup') or openAuth('login').
  function openAuth(mode) { openSheet(mode === 'login' ? 'login' : mode === 'signup' ? 'signup' : undefined); }
  // The idea form is for signed-in users only. type: 'feature' | 'scene' | 'other'; context: where it was opened from (stored with the idea).
  function openIdea(type, context) {
    if (!XRS.user) { openSheet('login'); return; }
    openSheet('idea', { type: type, context: context });
  }

  // ---------------- friendly sign-up nudge (signed-out only; never blocks anything) ----------------
  // At most once per browser session, snoozed 3 days after "Not now", never again once this device has
  // seen an account (logged in here, or signed up here).
  var NUDGE_KEY = 'xraysavvy.signupNudge.v1', HAS_ACCT_KEY = 'xraysavvy.hasAccount', NUDGE_SESSION = 'xraysavvy.signupNudge.shown';
  var SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
  function markHasAccount() { lsSet(HAS_ACCT_KEY, '1'); }
  function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { } }
  function nudgeAllowed() {
    if (XRS.user || storedUser() || lsGet(HAS_ACCT_KEY)) return false;
    if (ssGet(NUDGE_SESSION)) return false;
    try { var st = JSON.parse(lsGet(NUDGE_KEY) || '{}') || {}; if (st.snoozeUntil && Date.now() < st.snoozeUntil) return false; } catch (e) { }
    if (ov || document.getElementById('xrs-nudge')) return false;
    return true;
  }
  function hideNudge() { var n = document.getElementById('xrs-nudge'); if (n) n.remove(); }
  // nudge({ after: element to place the card right after, text: 'Nice, 8 correct! 🎉' }) -> true if shown
  function nudge(opts) {
    try {
      opts = opts || {};
      if (!nudgeAllowed() || !opts.after || !opts.after.parentNode) return false;
      addCss();
      ssSet(NUDGE_SESSION, '1');
      // Small card: what happened (optional), the offer, the live Founding 50 count (only when the public count is known and > 0), then the buttons.
      var spots = h('p', { class: 'xrs-nudge-f50', id: 'xrs-nudge-f50', style: 'display:none' });
      var card = h('div', { class: 'xrs-nudge', id: 'xrs-nudge', role: 'status', 'aria-live': 'polite' }, [
        opts.text ? h('p', { id: 'xrs-nudge-text', class: 'xrs-nudge-lead', text: opts.text }) : null,
        h('p', { class: 'xrs-nudge-head', text: 'Save your score and progress \u2013 free account' }),
        spots,
        h('div', { class: 'xrs-nudge-row' }, [
          h('button', { type: 'button', class: 'xrs-nudge-go', id: 'xrs-nudge-go', text: 'Create free account', onclick: function () { hideNudge(); openAuth('signup'); } }),
          h('button', { type: 'button', class: 'xrs-nudge-later', id: 'xrs-nudge-later', text: 'Not now', onclick: snooze })]),
        h('button', { type: 'button', class: 'xrs-nudge-x', 'aria-label': 'Dismiss', text: '×', onclick: snooze })]);
      opts.after.parentNode.insertBefore(card, opts.after.nextSibling);
      function showSpots(n) {
        if (typeof n !== 'number' || !(n > 0)) { spots.style.display = 'none'; return; }
        spots.textContent = '';
        spots.appendChild(h('span', { class: 'xrs-f50-pill', text: 'FOUNDING ' + FOUNDING_CAP }));
        spots.appendChild(document.createTextNode(' '));
        spots.appendChild(h('b', { text: String(n) }));
        spots.appendChild(document.createTextNode(' of ' + FOUNDING_CAP + ' spots left'));
        spots.style.display = '';
      }
      var c = foundingSpotsCached(); if (c) showSpots(c.n);
      try { foundingSpots().then(showSpots, function () { showSpots(null); }); } catch (e) { }
      return true;
    } catch (e) { return false; }
  }
  function snooze() { lsSet(NUDGE_KEY, JSON.stringify({ snoozeUntil: Date.now() + SNOOZE_MS })); hideNudge(); }

  function boot() {
    addCss(); renderButton();
    if (XRS.user) markHasAccount();
    // Load the library right away only when someone is logged in or arriving from an email link;
    // otherwise wait until the page is idle so logged-out visitors pay nothing up front.
    var fromLink = !!(ARRIVAL.tokenHash || ARRIVAL.implicit || ARRIVAL.error) || /type=recovery|type=signup/.test(location.hash + location.search);
    if (XRS.user || fromLink) loadClient().catch(function () { });
    else setTimeout(function () { loadClient().catch(function () { }); }, 2500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
