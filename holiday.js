/* December holiday celebrations for the live quiz (red/green/gold confetti, snowflakes, 5-streak sleigh).
   The standalone preview remains at preview-christmas.html and is not loaded by the quiz.
   Flag: window.HOLIDAY_THEME = 'auto' | 'on' | 'off'
     auto = Dec 1–31 in the user's local timezone.
   Tests may set window.__XRS_HOLIDAY_NOW to a Date to mock that local date.
*/
(function (global) {
  'use strict';

  const STREAK_EVERY = 5;

  function holidayNow() {
    const d = global.__XRS_HOLIDAY_NOW;
    if (d instanceof Date && !isNaN(d.getTime())) return d;
    return new Date();
  }
  function themeValue() {
    const t = global.HOLIDAY_THEME;
    return (t === 'on' || t === 'off' || t === 'auto') ? t : 'auto';
  }
  function isOn() {
    const t = themeValue();
    if (t === 'on') return true;
    if (t === 'off') return false;
    return holidayNow().getMonth() === 11; // December
  }

  const CSS = '#confetti-canvas, #sparkle-canvas { position:fixed; top:0; left:0; width:100%; height:100%; pointer-events:none; }\n  #confetti-canvas { z-index:9999; }\n  #sparkle-canvas { z-index:9998; }\n  .sleigh-layer { position:fixed; top:0; left:0; right:0; bottom:0; pointer-events:none; z-index:10000; overflow:visible; }\n  .sleigh-pack { position:absolute; top:0; left:0; width:max-content; will-change:transform; }\n  .sleigh-inner { display:flex; flex-direction:column; align-items:center; gap:6px; }\n  .sleigh-art { width:min(342px, 90vw); height:auto; display:block; filter: drop-shadow(0 6px 10px rgba(0,0,0,0.5)); }\n  .sleigh-banner {\n    background: linear-gradient(180deg, #e31c23 0%, #b91018 100%);\n    border: 1.5px solid #ffd60a;\n    color: #fff8e7;\n    font-weight: 800;\n    font-size: 0.88rem;\n    letter-spacing: 0.02em;\n    padding: 0.32rem 0.85rem 0.34rem;\n    border-radius: 999px;\n    box-shadow: 0 0 14px rgba(255,214,10,0.4), 0 4px 14px rgba(0,0,0,0.45);\n    text-shadow: 0 1px 0 #7a0e14;\n    white-space: nowrap;\n  }\n  .sleigh-banner.pop { animation: bannerPop 2.8s ease-out forwards; }\n  .sleigh-pack.static { left:50%; top:max(12px, env(safe-area-inset-top)); transform:translateX(-50%); }\n  .sleigh-pack.fade { animation: sleighFade 2s ease-in-out forwards; }\n  .sleigh-pack.paused .legs-front, .sleigh-pack.paused .legs-back,\n  .sleigh-pack.paused .rudolph-nose, .sleigh-pack.paused .sleigh-banner { animation-play-state: paused; }\n  .legs-front, .legs-back { transform-box: fill-box; }\n  .legs-front { transform-origin: 50% 0%; animation: gallopF 0.26s ease-in-out infinite; }\n  .legs-back { transform-origin: 50% 0%; animation: gallopB 0.26s ease-in-out infinite; }\n  .deer-2 .legs-front, .deer-2 .legs-back { animation-delay: -0.09s; }\n  .deer-3 .legs-front, .deer-3 .legs-back { animation-delay: -0.17s; }\n  .rudolph-nose { transform-box: fill-box; transform-origin: center; animation: nosePulse 0.7s ease-in-out infinite; }\n  @keyframes gallopF {\n    0%, 100% { transform: rotate(16deg); }\n    50% { transform: rotate(-24deg); }\n  }\n  @keyframes gallopB {\n    0%, 100% { transform: rotate(-18deg); }\n    50% { transform: rotate(20deg); }\n  }\n  @keyframes nosePulse {\n    0%, 100% { opacity: 0.85; }\n    50% { opacity: 1; }\n  }\n  @keyframes bannerPop {\n    0% { opacity:0; transform: scale(0.72) translateY(8px); }\n    10% { opacity:1; transform: scale(1.08) translateY(0); }\n    16% { transform: scale(1); }\n    80% { opacity:1; transform: scale(1); }\n    100% { opacity:0; transform: scale(0.96) translateY(-6px); }\n  }\n  @keyframes sleighFade {\n    0% { opacity:0; }\n    15% { opacity:1; }\n    75% { opacity:1; }\n    100% { opacity:0; }\n  }\n  @media (prefers-reduced-motion: reduce) {\n    .legs-front, .legs-back, .rudolph-nose, .sleigh-banner.pop { animation: none; }\n  }';

  function ensureDOM() {
    if (!document.getElementById('holiday-style')) {
      const st = document.createElement('style');
      st.id = 'holiday-style';
      st.textContent = CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    if (!document.body) return;
    if (!document.getElementById('confetti-canvas')) {
      const c = document.createElement('canvas');
      c.id = 'confetti-canvas';
      document.body.appendChild(c);
    }
    if (!document.getElementById('sparkle-canvas')) {
      const c = document.createElement('canvas');
      c.id = 'sparkle-canvas';
      document.body.appendChild(c);
    }
    if (!document.getElementById('sleighLayer')) {
      const d = document.createElement('div');
      d.className = 'sleigh-layer';
      d.id = 'sleighLayer';
      d.setAttribute('aria-hidden', 'true');
      document.body.appendChild(d);
    }
  }

  const CONFETTI = { pieces: [], raf: 0, last: 0, W: 0, H: 0, ctx: null, canvas: null };
  const SPARK = { bits: [], raf: 0, last: 0, W: 0, H: 0, ctx: null, canvas: null };
  const CONFETTI_LIFE = 1600, CONFETTI_FADE = 450;
  const SNOW_LIFE = 2600, SNOW_FADE = 600;
  const SLEIGH_MS = 2800;
  const COLORS = ['#e31c23', '#c4161d', '#b91c1c', '#1f8a4c', '#178a45', '#0e7a3d', '#ffd60a', '#e8c21a', '#c9a227'];
  let audioCtx = null, sleighTimer = 0, sleighGen = 0, sleighRaf = 0, sleighStart = 0;

  function getAudioCtx() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { audioCtx = null; }
    return audioCtx;
  }
  function playPop(delay, volume) {
    const ac = getAudioCtx();
    if (!ac) return;
    const t = ac.currentTime + delay;
    const len = Math.floor(ac.sampleRate * 0.25);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
    const src = ac.createBufferSource();
    src.buffer = buf;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800 + Math.random() * 1200;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    src.connect(filter); filter.connect(gain); gain.connect(ac.destination);
    src.start(t);
  }
  function reducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function easeInOut(p) {
    return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
  }
  // Quicker entry/exit so the full team is on-screen for more of the ~2.8s flight.
  function sleighEase(p) {
    p = Math.max(0, Math.min(1, p));
    if (p < 0.14) return easeInOut(p / 0.14) * 0.22;
    if (p > 0.86) return 0.78 + easeInOut((p - 0.86) / 0.14) * 0.22;
    return 0.22 + ((p - 0.14) / 0.72) * 0.56;
  }

  function clearConfetti() {
    const C = CONFETTI;
    if (C.raf) cancelAnimationFrame(C.raf);
    C.raf = 0; C.pieces.length = 0;
    if (C.ctx) C.ctx.clearRect(0, 0, C.W, C.H);
  }

  function sizeCanvas(holder, id) {
    holder.canvas = holder.canvas || document.getElementById(id);
    if (!holder.canvas) return holder;
    const W = window.innerWidth, H = window.innerHeight;
    if (holder.W !== W || holder.H !== H || !holder.ctx) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      holder.canvas.width = Math.round(W * dpr);
      holder.canvas.height = Math.round(H * dpr);
      holder.ctx = holder.canvas.getContext('2d');
      holder.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      holder.W = W; holder.H = H;
    }
    return holder;
  }

  function spawnPieces(now, rand) {
    const C = CONFETTI, W = C.W, H = C.H, R = rand || Math.random;
    const pops = [{ x: W * 0.5, y: H * 0.5, delay: 0 }, { x: W * 0.22, y: H * 0.35, delay: 0.03 }, { x: W * 0.78, y: H * 0.35, delay: 0.06 }];
    const per = Math.round(Math.min(64, Math.max(32, (W * H) / 8500)));
    const reach = Math.max(W, H) * 0.5;
    const out = [];
    pops.forEach(b => {
      const nSnow = Math.max(7, Math.round(per * 0.22));
      const nConf = per - nSnow;
      for (let i = 0; i < nConf; i++) {
        const angle = -Math.PI / 2 + (R() - 0.5) * Math.PI * 1.9;
        const speed = reach * 2.6 * (0.3 + R() * 0.7);
        const strip = R() < 0.18;
        out.push({
          kind: strip ? 'strip' : 'rect',
          x: b.x, y: b.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
          w: strip ? 3 + R() * 2 : 7 + R() * 5, h: strip ? 14 + R() * 8 : 5 + R() * 5,
          rot: R() * 6.28, vr: (R() - 0.5) * 12, tilt: R() * 6.28, vt: 4 + R() * 8,
          c: COLORS[(R() * COLORS.length) | 0], born: now + b.delay * 1000, snow: false
        });
      }
      for (let i = 0; i < nSnow; i++) {
        const angle = -Math.PI / 2 + (R() - 0.5) * Math.PI * 1.5;
        const speed = reach * 1.15 * (0.2 + R() * 0.45);
        out.push({
          kind: 'snow',
          x: b.x, y: b.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed * 0.7,
          w: 11 + R() * 6, h: 11, rot: R() * 6.28, vr: (R() - 0.5) * 2.2, tilt: 0, vt: 0,
          phase: R() * 6.28, sway: 18 + R() * 16,
          c: R() < 0.25 ? '#e8f4ff' : '#ffffff', born: now + b.delay * 1000, snow: true
        });
      }
    });
    return out;
  }
  function drawStar(ctx, r) {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 2 / 5, b = a + Math.PI / 5;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.lineTo(Math.cos(b) * r * 0.4, Math.sin(b) * r * 0.4);
    }
    ctx.closePath();
    ctx.fill();
  }
  function drawSnowflake(ctx, r) {
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = Math.max(1.25, r * 0.16);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, c = Math.cos(a), s = Math.sin(a);
      ctx.moveTo(0, 0); ctx.lineTo(c * r, s * r);
      const x1 = c * r * 0.42, y1 = s * r * 0.42;
      const px = -s, py = c;
      ctx.moveTo(x1 + px * r * 0.22, y1 + py * r * 0.22);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x1 - px * r * 0.22, y1 - py * r * 0.22);
      const x2 = c * r * 0.7, y2 = s * r * 0.7;
      ctx.moveTo(x2 + px * r * 0.16, y2 + py * r * 0.16);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2 - px * r * 0.16, y2 - py * r * 0.16);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1.1, r * 0.14), 0, Math.PI * 2);
    ctx.fill();
  }
  function drawPieces(t) {
    const C = CONFETTI, ctx = C.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, C.W, C.H);
    const scale = C.canvas.width / C.W;
    for (let i = 0; i < C.pieces.length; i++) {
      const p = C.pieces[i], age = t - p.born;
      const life = p.snow ? SNOW_LIFE : CONFETTI_LIFE;
      const fade = p.snow ? SNOW_FADE : CONFETTI_FADE;
      if (age < 0 || age > life || p.y > C.H + 40) continue;
      ctx.globalAlpha = age > life - fade ? (life - age) / fade : 1;
      if (p.snow) {
        ctx.setTransform(scale, 0, 0, scale, p.x * scale, p.y * scale);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.c;
        drawSnowflake(ctx, p.w * 0.5);
      } else {
        const c = Math.cos(p.rot), s = Math.sin(p.rot), k = Math.cos(p.tilt);
        ctx.setTransform(c * scale, s * scale, -s * k * scale, c * k * scale, p.x * scale, p.y * scale);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.globalAlpha = 1;
  }
  function stepPhysics(dt, t) {
    const C = CONFETTI;
    const dragC = Math.pow(0.02, dt), dragS = Math.pow(0.08, dt);
    for (let i = C.pieces.length - 1; i >= 0; i--) {
      const p = C.pieces[i], age = t - p.born;
      const life = p.snow ? SNOW_LIFE : CONFETTI_LIFE;
      if (age < 0) continue;
      if (age > life || p.y > C.H + 40) { C.pieces.splice(i, 1); continue; }
      if (p.snow) {
        p.vx *= dragS; p.vy = p.vy * dragS + 420 * dt;
        if (p.vy > 95) p.vy = 95;
        p.x += p.vx * dt + Math.sin(age * 0.0038 + p.phase) * p.sway * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
      } else {
        p.vx *= dragC; p.vy = p.vy * dragC + 1400 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.tilt += p.vt * dt;
      }
    }
  }
  function confettiFrame(t) {
    const C = CONFETTI;
    const dt = Math.min(0.05, Math.max(0, (t - C.last) / 1000)); C.last = t;
    stepPhysics(dt, t);
    drawPieces(t);
    if (C.pieces.length) C.raf = requestAnimationFrame(confettiFrame);
    else { C.raf = 0; C.ctx && C.ctx.clearRect(0, 0, C.W, C.H); }
  }
  function launchHolidayConfetti(opts) {
    opts = opts || {};
    ensureDOM();
    const C = sizeCanvas(CONFETTI, 'confetti-canvas');
    const now = opts.now != null ? opts.now : performance.now();
    if (!opts.silent) [0, 0.03, 0.06].forEach((d, i) => playPop(d, i === 0 ? 0.6 : 0.45));
    if (reducedMotion() && !opts.forceMotion) return;
    const rand = opts.seed != null ? rng(opts.seed) : Math.random;
    if (!opts.append) C.pieces = C.pieces.slice(-40);
    C.pieces = C.pieces.concat(spawnPieces(now, rand));
    if (opts.freezeAt != null) {
      if (C.raf) { cancelAnimationFrame(C.raf); C.raf = 0; }
      const end = opts.absolute ? opts.freezeAt : now + opts.freezeAt;
      const start = Math.min(now, ...C.pieces.map(p => p.born));
      // Reset by respawning is already done; step from earliest birth to end.
      // Pieces already have born times; step from 0-like clock starting at `start`.
      let t = start, last = start;
      while (t < end) {
        t = Math.min(end, t + 16);
        stepPhysics(Math.min(0.05, (t - last) / 1000), t);
        last = t;
      }
      C.last = end;
      drawPieces(end);
      return;
    }
    if (!C.raf) { C.last = now; C.raf = requestAnimationFrame(confettiFrame); }
  }

  function deer(cls, x, y, rudolph) {
    const fill = rudolph ? '#8a4e2a' : '#6d3f22';
    const fillDk = rudolph ? '#5c3018' : '#4a2714';
    const nose = rudolph
      ? '<circle class="rudolph-nose" cx="34" cy="-8" r="3.4" fill="#ff2a2a" filter="url(#noseGlow)"/>' +
        '<circle cx="34.6" cy="-8.7" r="1.1" fill="#ffd0d0" opacity="0.9"/>'
      : '<ellipse cx="33.5" cy="-8.2" rx="1.8" ry="1.5" fill="#2a1a12"/>';
    return '<g class="deer ' + cls + '" transform="translate(' + x + ',' + y + ')">' +
      '<g class="legs-back">' +
        '<path d="M-11 8 Q-13 20 -15 30" fill="none" stroke="' + fillDk + '" stroke-width="2.6" stroke-linecap="round"/>' +
        '<path d="M-3 9 Q-2 20 0 30" fill="none" stroke="' + fill + '" stroke-width="2.6" stroke-linecap="round"/>' +
        '<path d="M-17 30 h4" stroke="#2a1a12" stroke-width="2.2" stroke-linecap="round"/>' +
        '<path d="M-2 30 h4" stroke="#2a1a12" stroke-width="2.2" stroke-linecap="round"/>' +
      '</g>' +
      '<ellipse cx="-2" cy="3" rx="19" ry="11" fill="' + fill + '"/>' +
      '<ellipse cx="-7" cy="8" rx="12" ry="6" fill="#c4956a" opacity="0.35"/>' +
      '<path d="M14 -2 C22 -8, 26 -10, 30 -6 C32 -3, 31 1, 27 3 C22 4, 16 2, 14 -2Z" fill="' + fill + '"/>' +
      '<ellipse cx="28" cy="-7" rx="7.2" ry="5.6" fill="' + fill + '"/>' +
      '<path d="M24 -10 C22 -16, 20 -18, 23 -17" fill="' + fill + '" stroke="' + fillDk + '" stroke-width="0.6"/>' +
      '<g fill="none" stroke="#d9b27a" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M24 -13 L20 -30 L15 -35"/>' +
        '<path d="M20 -26 L25 -32"/>' +
        '<path d="M20 -22 L14 -28"/>' +
        '<path d="M29 -13 L34 -31 L40 -36"/>' +
        '<path d="M34 -26 L30 -33"/>' +
        '<path d="M34 -23 L39 -29"/>' +
      '</g>' +
      '<g class="legs-front">' +
        '<path d="M8 8 Q10 20 8 30" fill="none" stroke="' + fillDk + '" stroke-width="2.6" stroke-linecap="round"/>' +
        '<path d="M16 7 Q20 19 22 30" fill="none" stroke="' + fill + '" stroke-width="2.6" stroke-linecap="round"/>' +
        '<path d="M6 30 h4" stroke="#2a1a12" stroke-width="2.2" stroke-linecap="round"/>' +
        '<path d="M20 30 h4" stroke="#2a1a12" stroke-width="2.2" stroke-linecap="round"/>' +
      '</g>' +
      '<path d="M-18 2 Q-24 -2 -20 2 Q-24 6 -17 6" fill="' + fillDk + '"/>' +
      '<circle cx="30.5" cy="-8.6" r="1.15" fill="#1a1008"/>' +
      '<circle cx="30.9" cy="-9" r="0.4" fill="#fff"/>' +
      nose +
      '<rect x="16" y="0" width="8.5" height="3.2" rx="1.2" fill="#c9a227" stroke="#8a7018" stroke-width="0.5"/>' +
    '</g>';
  }

  const SLEIGH_SVG =
    '<svg class="sleigh-art" viewBox="0 0 540 150" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="sleighRed" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0" stop-color="#ff3b3b"/>' +
          '<stop offset="0.45" stop-color="#e31c23"/>' +
          '<stop offset="1" stop-color="#8e1016"/>' +
        '</linearGradient>' +
        '<linearGradient id="goldRun" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0" stop-color="#ffe889"/>' +
          '<stop offset="0.4" stop-color="#ffd60a"/>' +
          '<stop offset="1" stop-color="#a8861a"/>' +
        '</linearGradient>' +
        '<linearGradient id="sackG" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0" stop-color="#7a2e14"/>' +
          '<stop offset="1" stop-color="#4a1a0c"/>' +
        '</linearGradient>' +
        '<radialGradient id="glowG" cx="50%" cy="50%" r="50%">' +
          '<stop offset="0" stop-color="#ffd60a" stop-opacity="0.55"/>' +
          '<stop offset="1" stop-color="#ffd60a" stop-opacity="0"/>' +
        '</radialGradient>' +
        '<filter id="softGlow" x="-40%" y="-40%" width="180%" height="180%">' +
          '<feGaussianBlur stdDeviation="2.2" result="b"/>' +
          '<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>' +
        '</filter>' +
        '<filter id="noseGlow" x="-120%" y="-120%" width="340%" height="340%">' +
          '<feGaussianBlur stdDeviation="2.8" result="b"/>' +
          '<feColorMatrix in="b" type="matrix" values="1 0 0 0 0.3  0 0.2 0 0 0  0 0 0.2 0 0  0 0 0 0.9 0"/>' +
          '<feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>' +
        '</filter>' +
      '</defs>' +
      '<ellipse cx="270" cy="128" rx="200" ry="8" fill="url(#glowG)" opacity="0.7"/>' +
      '<path d="M148 86 C200 74, 270 76, 350 80" fill="none" stroke="#c9a227" stroke-width="1.8" stroke-linecap="round" opacity="0.95"/>' +
      '<path d="M150 92 C210 86, 290 88, 400 86" fill="none" stroke="#c9a227" stroke-width="1.3" stroke-linecap="round" opacity="0.8"/>' +
      deer('deer-1', 220, 86, false) +
      deer('deer-2', 320, 82, false) +
      deer('deer-3', 422, 78, true) +
      // runners
      '<path d="M22 116 C12 114, 10 104, 22 100 C40 96, 90 104, 132 98 C146 96, 156 90, 160 86" fill="none" stroke="url(#goldRun)" stroke-width="3.4" stroke-linecap="round" filter="url(#softGlow)"/>' +
      '<path d="M24 122 C14 120, 12 110, 24 106 C44 102, 92 110, 134 104 C148 102, 156 98, 158 94" fill="none" stroke="#a8861a" stroke-width="2.2" stroke-linecap="round" opacity="0.85"/>' +
      // sleigh body
      '<path d="M28 58 C26 40, 44 28, 70 30 L118 32 C146 34, 160 46, 156 66 L150 92 C140 100, 80 102, 40 96 C22 92, 20 76, 28 58Z" fill="url(#sleighRed)" stroke="#6a0d12" stroke-width="1.1"/>' +
      '<path d="M34 62 C40 48, 70 42, 120 44 C142 45, 150 54, 148 66" fill="none" stroke="#ff6b6b" stroke-width="1.2" opacity="0.55"/>' +
      '<path d="M30 70 L152 74" fill="none" stroke="#ffd60a" stroke-width="2.1" stroke-linecap="round"/>' +
      '<path d="M38 94 C70 100, 130 98, 150 90 L152 74 L30 70 Z" fill="#9b1218"/>' +
      // sack of gifts
      '<path d="M36 64 C28 50, 36 38, 52 38 C64 26, 84 32, 82 48 C90 54, 84 70, 64 72 C48 74, 38 70, 36 64Z" fill="url(#sackG)" stroke="#3a1408" stroke-width="0.8"/>' +
      '<path d="M50 40 C54 34, 62 34, 66 40" fill="none" stroke="#c9a227" stroke-width="1.6" stroke-linecap="round"/>' +
      '<rect x="44" y="54" width="14" height="11" rx="1.4" fill="#e31c23" stroke="#7a0e14" stroke-width="0.6"/>' +
      '<path d="M51 54 v11 M44 59.5 h14" stroke="#ffd60a" stroke-width="1.1"/>' +
      '<rect x="60" y="56" width="12" height="10" rx="1.3" fill="#1f8a4c" stroke="#0e4f2a" stroke-width="0.6"/>' +
      '<path d="M66 56 v10 M60 61 h12" stroke="#ffd60a" stroke-width="1"/>' +
      // Santa — larger and more readable at 390px
      '<path d="M90 58 C86 78, 102 90, 128 86 C138 74, 132 56, 118 54 Z" fill="#e31c23"/>' +
      '<path d="M94 82 C108 90, 130 88, 132 76" fill="none" stroke="#f7f3ea" stroke-width="2.8" stroke-linecap="round"/>' +
      '<path d="M100 70 h26" stroke="#1a1a1a" stroke-width="3" stroke-linecap="round"/>' +
      '<rect x="109" y="67.5" width="8" height="6" rx="1" fill="#ffd60a" stroke="#8a7018" stroke-width="0.6"/>' +
      '<circle cx="114" cy="46" r="11" fill="#f3c7a8"/>' +
      '<circle cx="109.6" cy="48" r="2.4" fill="#e89a90" opacity="0.75"/>' +
      '<circle cx="119.2" cy="48" r="2.4" fill="#e89a90" opacity="0.75"/>' +
      '<circle cx="110.8" cy="45.4" r="1.35" fill="#2a1a12"/>' +
      '<circle cx="117.8" cy="45.4" r="1.35" fill="#2a1a12"/>' +
      '<circle cx="111.2" cy="45" r="0.45" fill="#fff"/>' +
      '<circle cx="118.2" cy="45" r="0.45" fill="#fff"/>' +
      '<path d="M111.2 50.2 C113.6 52.2, 116.4 52.2, 118.8 50.2" fill="none" stroke="#c47b6a" stroke-width="0.9" stroke-linecap="round"/>' +
      '<path d="M102 50 C104 70, 126 72, 128.5 50 C124 62, 107 62, 102 50Z" fill="#f7f3ea"/>' +
      '<path d="M108 50.2 C112 54.2, 118 54.2, 122 50.2 C119 53.4, 111 53.4, 108 50.2Z" fill="#f7f3ea"/>' +
      '<path d="M102 42 C106 26, 128 25, 132 42 L129 44 C122 36, 110 36, 104 44 Z" fill="#e31c23"/>' +
      '<rect x="101" y="40.5" width="31" height="6.2" rx="3" fill="#f7f3ea"/>' +
      '<circle cx="132.5" cy="30.5" r="4" fill="#f7f3ea"/>' +
      '<path d="M130 68 C142 60, 150 68, 146 80" fill="none" stroke="#e31c23" stroke-width="3.8" stroke-linecap="round"/>' +
      '<circle cx="146" cy="81" r="3.5" fill="#f3c7a8"/>' +
    '</svg>';

  function sleighMarkup(text) {
    const label = text || '5 in a row! 🎅';
    return '<div class="sleigh-pack" id="sleighPack"><div class="sleigh-inner">' + SLEIGH_SVG +
      '<div class="sleigh-banner" id="sleighBanner">' + label + '</div></div></div>';
  }

  function sleighPose(p, packW) {
    const e = sleighEase(p);
    const W = window.innerWidth;
    const x = -packW + e * (W + packW);
    const base = Math.max(14, (window.visualViewport && window.visualViewport.offsetTop) || 0) + 10;
    const arc = Math.sin(e * Math.PI) * -18;
    const bob = Math.sin(p * Math.PI * 7) * 3.2;
    const tilt = Math.cos(e * Math.PI) * -7;
    return { x, y: base + arc + bob, tilt };
  }
  function applyPose(pack, p) {
    const pose = sleighPose(p, pack.offsetWidth || 360);
    pack.style.transform = 'translate3d(' + pose.x + 'px,' + pose.y + 'px,0) rotate(' + pose.tilt + 'deg)';
    return pose;
  }

  function sizeSparkles() { return sizeCanvas(SPARK, 'sparkle-canvas'); }
  function clearSparkles() {
    const S = SPARK;
    if (S.raf) cancelAnimationFrame(S.raf);
    S.raf = 0; S.bits.length = 0;
    if (S.ctx) S.ctx.clearRect(0, 0, S.W, S.H);
  }
  function spawnSparkles(pose, packW, n, t, rand) {
    const R = rand || Math.random;
    const rearX = pose.x + 36, rearY = pose.y + 78;
    for (let i = 0; i < n; i++) {
      SPARK.bits.push({
        x: rearX + R() * 50 - 8, y: rearY + (R() - 0.5) * 28,
        vx: -30 - R() * 50, vy: (R() - 0.4) * 28,
        life: 1, decay: 0.7 + R() * 0.55, size: 1.6 + R() * 2.6,
        rot: R() * 6.28, vr: (R() - 0.5) * 6,
        c: R() < 0.55 ? '#ffd60a' : (R() < 0.5 ? '#fff4c2' : '#ff8a8a'),
        born: t
      });
    }
  }
  function stepSparkles(dt) {
    for (let i = SPARK.bits.length - 1; i >= 0; i--) {
      const b = SPARK.bits[i];
      b.life -= dt * b.decay;
      if (b.life <= 0) { SPARK.bits.splice(i, 1); continue; }
      b.x += b.vx * dt; b.y += b.vy * dt + 12 * dt; b.rot += b.vr * dt;
    }
  }
  function drawSparkles() {
    const S = sizeSparkles(), ctx = S.ctx;
    ctx.clearRect(0, 0, S.W, S.H);
    for (const b of S.bits) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      ctx.globalAlpha = Math.max(0, b.life);
      ctx.fillStyle = b.c;
      drawStar(ctx, b.size * 1.6);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function freezeSleighAt(ms) {
    const pack = document.getElementById('sleighPack');
    if (!pack) return;
    const p = Math.max(0, Math.min(1, ms / SLEIGH_MS));
    pack.classList.add('paused');
    pack.querySelectorAll('.legs-front, .legs-back, .rudolph-nose').forEach(el => {
      el.style.animationDelay = '-' + (ms / 1000) + 's';
    });
    const banner = document.getElementById('sleighBanner');
    banner.classList.add('pop');
    banner.style.animationDelay = '-' + (ms / 1000) + 's';
    banner.style.animationPlayState = 'paused';
    const pose = applyPose(pack, p);
    // Rebuild a sparkle trail as if it had been flying until `ms`
    clearSparkles();
    sizeSparkles();
    const rand = rng(11);
    let t = 0, last = 0;
    while (t < ms) {
      t = Math.min(ms, t + 16);
      const q = t / SLEIGH_MS;
      const pz = sleighPose(q, pack.offsetWidth || 360);
      if (t % 32 < 17) spawnSparkles(pz, pack.offsetWidth, 4, t, rand);
      stepSparkles((t - last) / 1000);
      last = t;
    }
    drawSparkles();
  }

  function clearSleigh() {
    clearTimeout(sleighTimer);
    if (sleighRaf) { cancelAnimationFrame(sleighRaf); sleighRaf = 0; }
    clearSparkles();
    const layer = document.getElementById('sleighLayer');
    if (layer) layer.innerHTML = '';
  }
  function launchSleigh(opts) {
    opts = opts || {};
    ensureDOM();
    clearSleigh();
    const layer = document.getElementById('sleighLayer');
    if (!layer) return;
    layer.innerHTML = sleighMarkup(opts.text);
    const pack = document.getElementById('sleighPack');
    const banner = document.getElementById('sleighBanner');
    const reduce = reducedMotion() && !opts.forceMotion;
    const gen = ++sleighGen;
    if (opts.freezeAt != null) {
      banner.classList.add('pop');
      freezeSleighAt(opts.freezeAt);
      return;
    }
    if (reduce) {
      pack.classList.add('static', 'fade');
      sleighTimer = setTimeout(() => { if (sleighGen === gen) clearSleigh(); }, 2000);
      return;
    }
    banner.classList.add('pop');
    sizeSparkles();
    sleighStart = performance.now();
    let lastSpawn = 0;
    applyPose(pack, 0);
    function frame(now) {
      if (sleighGen !== gen) return;
      const t = now - sleighStart;
      const p = Math.min(1, t / SLEIGH_MS);
      const pose = applyPose(pack, p);
      const dt = Math.min(0.05, (SPARK.last ? now - SPARK.last : 16) / 1000);
      SPARK.last = now;
      if (now - lastSpawn > 28) {
        spawnSparkles(pose, pack.offsetWidth, 4, now);
        lastSpawn = now;
      }
      stepSparkles(dt);
      drawSparkles();
      if (p < 1 || SPARK.bits.length) sleighRaf = requestAnimationFrame(frame);
      else { sleighRaf = 0; clearSleigh(); }
    }
    SPARK.last = 0;
    sleighRaf = requestAnimationFrame(frame);
    sleighTimer = setTimeout(() => { if (sleighGen === gen && pDone()) clearSleigh(); }, SLEIGH_MS + 400);
    function pDone() { return true; }
  }

  function clearAll() {
    clearConfetti();
    clearSleigh();
  }

  function maybeStreak(n, opts) {
    opts = opts || {};
    if (!isOn()) return false;
    const k = n | 0;
    if (k <= 0 || k % STREAK_EVERY !== 0) return false;
    launchSleigh(Object.assign({ text: k + ' in a row! 🎅' }, opts));
    return true;
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) clearAll();
  });

  global.XRSHoliday = {
    STREAK_EVERY: STREAK_EVERY,
    SLEIGH_MS: SLEIGH_MS,
    now: holidayNow,
    theme: themeValue,
    isOn: isOn,
    launchConfetti: launchHolidayConfetti,
    launchSleigh: launchSleigh,
    maybeStreak: maybeStreak,
    clear: clearAll,
    clearConfetti: clearConfetti,
    clearSleigh: clearSleigh,
    ensure: ensureDOM
  };
})(window);
