/* Study Zen (Background / cabin / ambiance / Hide all tabs). Shared by index.html and upload.html so the choice cannot drift.
   Live for every signed-in (registered) user; signed-out visitors see the Background teaser. Stored as xrs_bg + localStorage (see flags in the IIFE). */
(function () {
  if (document.getElementById("study-zen-css")) return;
  var st = document.createElement("style"); st.id = "study-zen-css"; st.textContent = "  /* ---- Cozy background trial: owner account only. Inert unless JS adds body.cozy-on after the owner check. ---- */\n  #cozy-scene { position:fixed; inset:0; z-index:0; pointer-events:none; background:#0b0d10; display:none; }\n  body.cozy-on #cozy-scene { display:block; }\n  #cozy-scene .cz-cabin, #cozy-scene .cz-rainy { position:absolute; inset:0; display:none; }\n  #cozy-scene.sc-cabin .cz-cabin, #cozy-scene.sc-rainy .cz-rainy { display:block; }\n  #cozy-scene { --cabin-pos:4% 50%; }\n  #cozy-scene.sc-rainy { --cabin-pos:50% 38%; }\n  #cozy-scene video, #cozy-scene .cz-poster { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; object-position:var(--cabin-pos, 4% 50%); background:#0b0d10; }\n  #cozy-scene .cz-cabin picture, #cozy-scene .cz-rainy picture { display:contents; }\n  #cozy-scene .cz-poster { opacity:1; }\n  #cozy-scene.still video { opacity:0; visibility:hidden; }\n  #cozy-scene .cz-vid { opacity:0; transition:opacity .35s ease; }\n  #cozy-scene:not(.still) .cz-vid.on { opacity:1; }\n  #cozy-scene .cz-cabin-ov { position:absolute; inset:0; background:linear-gradient(180deg, rgba(6,8,12,.50) 0%, rgba(6,8,12,.16) 14%, transparent 28%), radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0) 46%, rgba(0,0,0,.34) 100%); }\n  #cozy-scene .cz-photo { position:absolute; inset:0; background-color:#0b0d10; background-repeat:no-repeat; background-position:center; background-size:cover; }\n  #cozy-scene .cz-photo::after { content:\"\"; position:absolute; inset:0; background:linear-gradient(180deg, rgba(6,8,12,.42) 0%, rgba(6,8,12,.12) 16%, rgba(6,8,12,0) 28%), radial-gradient(ellipse at 50% 42%, rgba(0,0,0,0) 42%, rgba(0,0,0,.32) 100%); }\n  #cozy-scene .cz-rain { position:absolute; inset:0; overflow:hidden; }\n  #cozy-scene .cz-rain span { position:absolute; top:-30px; width:1.25px; height:22px; background:linear-gradient(180deg, transparent, rgba(230,238,248,.15), rgba(230,238,248,.7)); border-radius:1px; animation:czRain 1.35s linear infinite; will-change:transform; }\n  #cozy-scene.still .cz-rain { display:none; }\n  @keyframes czRain { from { transform:translate3d(0,-20px,0); } to { transform:translate3d(6px,110vh,0); } }\n  @media (prefers-reduced-motion: reduce) {\n    #cozy-scene .cz-rain { display:none; }\n    #cozy-scene video { opacity:0; visibility:hidden; }\n  }\n  /* Clear glass (build 20261211a): no frosted blur, lighter tint on the cards and answer buttons/inputs, same for Winter Cabin and Castle. */\n  body.cozy-on { background:#0b0d10; --cz-frac:0.65; --cz-q:0.88rem; --cz-opt:0.82rem; --cz-label:0.75rem; --cz-panel:0.20; --cz-optbg:0.34; --cz-blur:0px; --cz-sat:1.2; --cz-bri:1; }\n  body.cozy-on.cz-s80 { --cz-frac:0.80; --cz-q:0.95rem; --cz-opt:0.88rem; --cz-label:0.78rem; }\n  body.cozy-on.cz-s50 { --cz-frac:0.50; --cz-q:0.8rem; --cz-opt:0.75rem; --cz-label:0.72rem; }\n  body.cozy-on.cz-f-light { --cz-panel:0.52; --cz-optbg:0.72; --cz-blur:10px; --cz-sat:1.12; --cz-bri:0.90; }\n  body.cozy-on.cz-f-medium { --cz-panel:0.44; --cz-optbg:0.64; --cz-blur:8px; --cz-sat:1.16; --cz-bri:0.92; }\n  body.cozy-on header, body.cozy-on main { position:relative; z-index:1; }\n  body.cozy-on header { background:linear-gradient(180deg, rgba(8,10,16,.72), rgba(8,10,16,.18)); border-bottom-color:transparent; }\n  body.cozy-on header h1, body.cozy-on #quiz-mode-bar { text-shadow:0 1px 3px rgba(0,0,0,.75); }\n  body.cozy-on .cz-view { display:flex; flex-direction:column; align-items:center; justify-content:safe center; min-height:var(--cz-h, 60vh); }\n  body.cozy-on .cz-view > .hidden { display:none; }\n  body.cozy-on .cz-card { width:min(calc(100vw * var(--cz-frac)), calc(100vw - 78px), 760px); max-width:100%; transition:width .28s ease; }\n  body.cozy-on .cz-view { --card:rgba(10,16,26,var(--cz-optbg)); --border:rgba(210,222,236,.30); }\n  body.cozy-on .cz-view .quiz-box { background:linear-gradient(180deg, rgba(255,255,255,.07), rgba(255,255,255,.015)), rgba(10,14,22,var(--cz-panel)); border:1px solid rgba(230,236,245,.32); border-radius:16px; padding:1rem 0.95rem; box-shadow:0 18px 40px rgba(0,0,0,.38), inset 0 1px 0 rgba(255,255,255,.08); -webkit-backdrop-filter:blur(var(--cz-blur)) saturate(var(--cz-sat)) brightness(var(--cz-bri)); backdrop-filter:blur(var(--cz-blur)) saturate(var(--cz-sat)) brightness(var(--cz-bri)); }\n  body.cozy-on .cz-view #focus-panel { border-color:rgba(230,236,245,.32); -webkit-backdrop-filter:blur(var(--cz-blur)); backdrop-filter:blur(var(--cz-blur)); }\n  /* Sharp text over bright scene areas (moon, snow, castle windows) on every Study Zen scene. */\n  body.cozy-on .cz-view .quiz-question, body.cozy-on .cz-view #fpn-cur, body.cozy-on .cz-view .fpn-row { text-shadow:0 1px 2px rgba(0,0,0,.92), 0 0 12px rgba(0,0,0,.55); }\n  body.cozy-on .cz-view .quiz-label, body.cozy-on .cz-view #progress, body.cozy-on .cz-view #fpn-ov, body.cozy-on .cz-view #focus-panel { text-shadow:0 1px 2px rgba(0,0,0,.9), 0 0 8px rgba(0,0,0,.5); }\n  body.cozy-on .cz-view .quiz-answer, body.cozy-on .cz-view #qBody textarea, body.cozy-on .cz-view #qBody input[type=text] { border-color:rgba(230,236,245,.34); text-shadow:0 1px 2px rgba(0,0,0,.85); }\n  body.cozy-on .cz-view #qBody input[type=text], body.cozy-on .cz-view #qBody textarea { background:var(--card); }\n  body.cozy-on .cz-view .quiz-answer::placeholder, body.cozy-on .cz-view #qBody textarea::placeholder, body.cozy-on .cz-view #qBody input::placeholder { color:#c9d3dc; opacity:1; }\n  body.cozy-on .cz-view #mc-options button, body.cozy-on .cz-view .fmc-opt, body.cozy-on .cz-view .mc-opt { text-shadow:0 1px 2px rgba(0,0,0,.85); }\n  body.cozy-on .cz-view .quiz-question { font-size:var(--cz-q); color:#f3f5f7; text-shadow:0 1px 3px rgba(0,0,0,.7); }\n  body.cozy-on .cz-view .quiz-label { font-size:var(--cz-label); color:#d6dde4; text-shadow:0 1px 2px rgba(0,0,0,.7); }\n  body.cozy-on .cz-view #mc-options button, body.cozy-on .cz-view .fmc-opt { font-size:var(--cz-opt) !important; padding:0.6rem 0.8rem !important; min-height:44px; text-shadow:0 1px 2px rgba(0,0,0,.6); }\n  body.cozy-on .cz-view .quiz-actions button { min-height:44px; }\n  body.cozy-on .cz-view #progress { color:#c3ccd5 !important; text-shadow:0 1px 2px rgba(0,0,0,.7); }\n  /* Old one-row dock styles (kept, unused while COZY_DOCK_V2 is true): */\n  #cozy-dock:not(.v2) { position:fixed; right:max(10px, env(safe-area-inset-right)); bottom:calc(70px + env(safe-area-inset-bottom)); z-index:60; display:flex; gap:8px; align-items:center; }\n  #cozy-dock[hidden] { display:none !important; }\n  #cozy-pill, #cozy-amb { min-height:40px; padding:0 0.85rem; border-radius:999px; border:1px solid rgba(230,236,245,.35); background:rgba(10,14,22,.62); color:#e7e9ea; font:inherit; font-size:0.82rem; font-weight:600; cursor:pointer; -webkit-backdrop-filter:blur(10px); backdrop-filter:blur(10px); }\n  #cozy-amb[hidden] { display:none; }\n  #cozy-pill[aria-pressed=\"false\"], #cozy-amb[aria-pressed=\"false\"] { color:var(--muted); }\n  #cozy-amb[aria-pressed=\"true\"] { border-color:var(--accent); color:#fff; }\n  /* Dock v2 (from preview-cozy3): row 1 = Ambiance On/Off + volume, row 2 = Cozy settings + Hide all tabs. */\n  #cozy-dock.v2 { position:fixed; right:max(10px, env(safe-area-inset-right)); bottom:calc(72px + env(safe-area-inset-bottom)); z-index:60; display:flex; flex-direction:column; align-items:flex-end; gap:6px; }\n  #cozy-dock.v2 .cz-drow { display:flex; align-items:center; gap:8px; }\n  #cozy-dock.v2 .cz-drow[hidden] { display:none; }\n  #cozy-dock.v2 .cz-drow-amb { padding:0 0.55rem 0 0; border-radius:999px; background:rgba(10,14,22,.62); border:1px solid rgba(230,236,245,.18); -webkit-backdrop-filter:blur(10px); backdrop-filter:blur(10px); }\n  #cozy-dock.v2 #cozy-amb { display:inline-flex; align-items:center; gap:0.36rem; min-height:44px; min-width:44px; padding:0 0.8rem 0 0.62rem; border:1.5px solid rgba(180,198,220,.42); background:transparent; color:#c9d4de; font-size:0.78rem; font-weight:700; white-space:nowrap; -webkit-tap-highlight-color:transparent; touch-action:manipulation; }\n  #cozy-dock.v2 #cozy-amb[aria-pressed=\"true\"] { background:var(--accent); border-color:var(--accent); color:#fff; }\n  #cozy-dock.v2 #cozy-amb svg { display:block; flex:0 0 auto; }\n  #cozy-dock.v2 #cozy-amb .cz-hint { font-size:0.62rem; font-weight:600; opacity:.9; }\n  #cozy-dock.v2 #cozy-amb .cz-hint[hidden] { display:none; }\n  #cozy-dock.v2 #cozy-vol-d { width:96px; height:44px; margin:0; accent-color:var(--accent); background:transparent; }\n  #cozy-dock.v2 .cz-drow-amb.is-off #cozy-vol-d { opacity:0.42; }\n  #cozy-dock.v2 #cozy-pill, #cozy-dock.v2 #cozy-focus { min-height:44px; white-space:nowrap; }\n  #cozy-dock.v2 .cz-drow-main { flex-wrap:nowrap; }\n  #cozy-dock.v2 #cozy-pill { display:inline-flex; align-items:center; gap:0.28rem; padding:0 0.7rem; font-size:0.8rem; font-weight:700; }\n  #cozy-dock.v2 #cozy-pill .cz-onmark { font-weight:800; }\n  #cozy-focus { display:inline-flex; align-items:center; gap:0.4rem; min-height:44px; padding:0 0.75rem 0 0.6rem; border-radius:999px; border:1px solid rgba(230,236,245,.35); background:rgba(10,14,22,.72); color:#e7e9ea; font:inherit; font-size:0.8rem; font-weight:700; white-space:nowrap; cursor:pointer; -webkit-backdrop-filter:blur(12px); backdrop-filter:blur(12px); box-shadow:0 6px 18px rgba(0,0,0,.32); -webkit-tap-highlight-color:transparent; touch-action:manipulation; }\n  #cozy-focus svg { display:block; flex:0 0 auto; }\n  #cozy-focus:focus-visible, #cozy-amb:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }\n  /* Focus mode (\"Hide all tabs\"): owner only, only while the cozy scene is showing. Background + quiz card stay. */\n  body.cozy-on.cz-focus header, body.cozy-on.cz-focus #ref-controls, body.cozy-on.cz-focus #quiz-mode-bar, body.cozy-on.cz-focus .bottom-tabs { display:none !important; }\n  body.cozy-on.cz-focus #cozy-dock.v2 { bottom:calc(12px + env(safe-area-inset-bottom)); }\n  body.cozy-on.cz-focus #cozy-dock.v2 .cz-drow-amb, body.cozy-on.cz-focus #cozy-dock.v2 #cozy-pill, body.cozy-on.cz-focus #cozy-panel { display:none !important; }\n  body.cozy-on.cz-focus #cozy-focus { opacity:.82; }\n  body.cozy-on.cz-focus #cozy-focus:hover, body.cozy-on.cz-focus #cozy-focus:active, body.cozy-on.cz-focus #cozy-focus:focus-visible { opacity:1; }\n  #cozy-panel .cz-vol { display:flex; align-items:center; gap:0.6rem; }\n  #cozy-panel .cz-vol input[type=range] { flex:1; min-width:0; height:40px; accent-color:var(--accent); }\n  #cozy-panel .cz-note { color:#aab6c2; font-size:0.72rem; line-height:1.35; margin-top:0.35rem; }\n  #cozy-panel { position:fixed; right:max(10px, env(safe-area-inset-right)); bottom:calc(172px + env(safe-area-inset-bottom)); z-index:61; width:min(300px, calc(100vw - 20px)); padding:0.75rem; border-radius:14px; border:1px solid rgba(230,236,245,.3); background:rgba(14,19,27,.94); color:#e7e9ea; box-shadow:0 14px 34px rgba(0,0,0,.5); -webkit-backdrop-filter:blur(14px); backdrop-filter:blur(14px); font-size:0.82rem; }\n  #cozy-panel { max-height:calc(100vh - 244px); overflow-y:auto; overscroll-behavior:contain; }\n  #cozy-panel[hidden] { display:none; }\n  #cozy-panel .cz-row { margin:0 0 0.6rem; }\n  #cozy-panel .cz-row:last-child { margin-bottom:0; }\n  #cozy-panel .cz-lab { color:#aab6c2; font-size:0.72rem; font-weight:700; letter-spacing:.04em; text-transform:uppercase; margin-bottom:0.3rem; }\n  #cozy-panel .cz-seg { display:flex; gap:0.35rem; }\n  #cozy-panel .cz-seg button { flex:1; min-height:44px; min-width:44px; padding:0 0.4rem; border-radius:10px; border:1px solid var(--border); background:#1a2332; color:#e7e9ea; font:inherit; font-size:0.8rem; font-weight:600; cursor:pointer; line-height:1.15; }\n  #cozy-panel .cz-seg button[aria-pressed=\"true\"] { background:var(--accent); border-color:var(--accent); color:#fff; }\n  #cozy-panel.cz-off .cz-dep { opacity:0.45; pointer-events:none; }\n  /* Background chooser (opt-in): small button in the quiz mode bar + two-option menu. Present only for eligible accounts. */\n  #cozy-bg { flex:0 0 auto; min-height:44px; padding:0 0.7rem; border-radius:999px; border:1px solid rgba(230,236,245,.35); background:rgba(10,14,22,.62); color:#e7e9ea; font:inherit; font-size:0.8rem; font-weight:600; white-space:nowrap; cursor:pointer; -webkit-tap-highlight-color:transparent; touch-action:manipulation; -webkit-backdrop-filter:blur(10px); backdrop-filter:blur(10px); }\n  #cozy-bg:focus-visible, #cozy-bgmenu button:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }\n  #quiz-mode-bar #quiz-back { flex:0 1 auto; white-space:nowrap; }\n  #quiz-mode-bar #quiz-mode-name { flex:0 1 auto; white-space:nowrap; }\n  #cozy-bgmenu { position:fixed; z-index:70; width:min(240px, calc(100vw - 16px)); padding:6px; border-radius:14px; border:1px solid rgba(230,236,245,.3); background:rgba(14,19,27,.96); box-shadow:0 14px 34px rgba(0,0,0,.5); -webkit-backdrop-filter:blur(14px); backdrop-filter:blur(14px); display:flex; flex-direction:column; gap:4px; }\n  #cozy-bgmenu[hidden] { display:none; }\n  #cozy-bgmenu button { min-height:44px; border-radius:10px; border:1px solid var(--border); background:#1a2332; color:#e7e9ea; font:inherit; font-size:0.9rem; font-weight:600; text-align:left; padding:0 0.8rem; cursor:pointer; }\n  #cozy-bgmenu button[aria-checked=\"true\"] { background:var(--accent); border-color:var(--accent); color:#fff; }\n  #cozy-bgmenu button.cz-locked { display:flex; flex-direction:column; align-items:flex-start; justify-content:center; gap:0.12rem; min-height:52px; padding:0.4rem 0.75rem; background:rgba(26,35,50,.7); color:#d5dde4; }\n  #cozy-bgmenu button.cz-locked .cz-lockrow { display:inline-flex; align-items:center; gap:0.4rem; font-weight:700; }\n  #cozy-bgmenu button.cz-locked .cz-lockrow svg { flex:0 0 auto; display:block; }\n  #cozy-bgmenu button.cz-locked .cz-locksub { font-size:0.72rem; font-weight:650; color:var(--muted); }\n  #cozy-bgmenu.cz-teaser { width:min(332px, calc(100vw - 16px)); }\n  #cozy-bgmenu .cz-locknote { margin:2px 6px 6px; font-size:0.72rem; line-height:1.35; color:var(--muted); }\n  #cozy-bgmenu .cz-locknote .cz-locksignup { color:var(--accent); font-weight:650; text-decoration:underline; text-underline-offset:2px; cursor:pointer; }\n  #cozy-bgmenu .cz-locknote .cz-locksignup:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }\n  #xrs-sheet .cz-zen-note { margin:0 0 0.75rem; font-size:0.88rem; line-height:1.4; color:var(--muted); }\n  #zen-teaser-banner { position:relative; z-index:5; margin:0; padding:0.35rem 0.85rem; font-size:0.75rem; line-height:1.3; color:#aab6c2; background:rgba(29,155,240,.12); border-bottom:1px solid rgba(29,155,240,.28); text-align:center; }\n\n  /* Upload & Quiz page: no bottom tab bar, dock sits just above the home indicator. */\n  body.cz-no-btabs #cozy-dock.v2 { bottom:calc(12px + env(safe-area-inset-bottom)); }\n  body.cz-no-btabs #cozy-panel { bottom:calc(120px + env(safe-area-inset-bottom)); max-height:calc(100vh - 180px); }\n  body.cozy-on.cz-focus #qModebar, body.cozy-on.cz-focus .modebar { display:none !important; }\n  body.cozy-on #qModebar, body.cozy-on .modebar { text-shadow:0 1px 3px rgba(0,0,0,.75); }\n  #qModebar { flex-wrap:wrap; align-items:center; }\n  #qModebar #cozy-bg { flex:0 0 auto; }\n  body.cozy-on .cz-view .mc-opt { font-size:var(--cz-opt) !important; padding:0.6rem 0.8rem !important; min-height:44px; text-shadow:0 1px 2px rgba(0,0,0,.6); }\n\n  /* Castle only: drop the quiz card below the castle/dragons and make the card more see-through. Winter Cabin / Classic unchanged. */\n  body.cozy-on.cz-rainy { --cz-panel:0.20; --cz-optbg:0.34; --cz-blur:0px; --cz-sat:1.2; --cz-bri:1; --cz-q:0.84rem; --cz-opt:0.78rem; --cz-label:0.72rem; }\n  body.cozy-on.cz-rainy.cz-s80 { --cz-q:0.9rem; --cz-opt:0.84rem; --cz-label:0.74rem; }\n  body.cozy-on.cz-rainy.cz-s50 { --cz-q:0.78rem; --cz-opt:0.72rem; --cz-label:0.7rem; }\n  body.cozy-on.cz-rainy.cz-f-light { --cz-panel:0.22; --cz-optbg:0.52; --cz-blur:5px; }\n  body.cozy-on.cz-rainy.cz-f-medium { --cz-panel:0.2; --cz-optbg:0.5; --cz-blur:4px; }\n  body.cozy-on.cz-rainy .cz-view .quiz-box { padding:0.7rem 0.8rem; }\n  body.cozy-on.cz-rainy .cz-view .quiz-question { margin-bottom:0.65rem; text-shadow:0 1px 2px rgba(0,0,0,.92), 0 0 12px rgba(0,0,0,.55); }\n  body.cozy-on.cz-rainy .cz-view .quiz-label, body.cozy-on.cz-rainy .cz-view #progress { text-shadow:0 1px 2px rgba(0,0,0,.9), 0 0 8px rgba(0,0,0,.5); }\n  body.cozy-on.cz-rainy .cz-view #mc-options { gap:0.4rem !important; margin:0.65rem 0 !important; }\n  body.cozy-on.cz-rainy .cz-view .fmc-opts, body.cozy-on.cz-rainy .cz-view .mc-options { gap:0.35rem; margin:0.25rem 0 0.15rem; }\n  body.cozy-on.cz-rainy .cz-view .quiz-actions { margin-top:0.65rem; }\n  body.cozy-on.cz-rainy .cz-view #mc-options button, body.cozy-on.cz-rainy .cz-view .fmc-opt, body.cozy-on.cz-rainy .cz-view .mc-opt { padding:0.45rem 0.7rem !important; min-height:44px; background:rgba(8,12,20,var(--cz-optbg)); text-shadow:0 1px 2px rgba(0,0,0,.85); }\n  body.cozy-on.cz-rainy.cz-castle-pin .cz-view { justify-content:flex-start; }\n  body.cozy-on.cz-rainy.cz-castle-pin .cz-card { margin-top:var(--cz-castle-pad, 0px); max-height:var(--cz-castle-max, none); overflow-y:auto; -webkit-overflow-scrolling:touch; overscroll-behavior:contain; }\n  #cozy-panel .cz-suggest { display:block; width:100%; margin:-0.25rem 0 0; padding:0.3rem 0; background:none; border:0; color:#8fc9ff; font:inherit; font-size:0.8rem; font-weight:600; text-align:left; cursor:pointer; text-decoration:underline; text-underline-offset:2px; }\n  #cozy-panel .cz-suggest:focus-visible { outline:2px solid #8fc9ff; outline-offset:2px; border-radius:4px; }\n";
  document.head.appendChild(st);
// ---- Cozy background trial (owner account only) ----
// Gate: the signed-in Supabase user id must equal the owner id below (the same public, non-secret id auth.js
// already uses for the owner's Usage link). Purely cosmetic. For everyone else this does nothing: no scene DOM,
// no video/image requests, no class changes. Assets are created only after the owner check passes.
(function () {
  var COZY_OWNER_ID = 'd08e9b9c-3e14-45f5-8ad0-44df864ff0ee';
  // ---- AMBIANCE SOUND CONFIG: to change the sound, replace the files in /assets (same names) and bump `v`, or edit paths here. ----
  // Each scene has one loopable file per format (ogg preferred, mp3 fallback). Nothing is downloaded until the owner taps "Add ambiance".
  var AMBIANCE = {
    v: '20261204t',
    volume: 0.35,          // default slider position (0..1); remembered after the owner changes it
    fadeSeconds: 1.5,      // crossfade when the scene changes (not applied to a track's loop seam)
    tracks: {
      cabin: { ogg: './assets/ambiance-fire6-loop.ogg', mp3: './assets/ambiance-fire6-loop.mp3' },   // campfire + crickets + owl (fire6)
      rainy: { ogg: './assets/amb-castle-dragon-valley.ogg', mp3: './assets/amb-castle-dragon-valley.mp3' }   // 84s CC0 dragon-valley loop; old rainy files kept
    }
  };
  // Still-image choice in the Study Zen menu (Motion: Moving / Still). false = hidden, Moving is always used (the saved
  // still=1 pref is kept but ignored, so turning this back to true restores everyone's saved choice). The automatic still
  // fallbacks keep working either way: iOS Low Power Mode autoplay refusal (stillForced) and prefers-reduced-motion.
  const SHOW_STILL_TOGGLE = false;
  var K = { on: 'xrs-cozy-live-on', scene: 'xrs-cozy-live-scene', size: 'xrs-cozy-live-size', frost: 'xrs-cozy-live-frost', still: 'xrs-cozy-live-still', amb: 'xrs-cozy-live-amb', vol: 'xrs-cozy-live-vol', focus: 'xrs-cozy-live-focus', bg: 'xrs-cozy-live-bg', bgUid: 'xrs-cozy-live-bg-uid', bgDirty: 'xrs-cozy-live-bg-dirty', celeb: 'xrs-cozy-live-celeb' };
  // Who may use Study Zen (the Background chooser unlocks it). false = owner account only (same id gate as before).
  // ROLLOUT — flip these two together:
  //   COZY_ALL_REGISTERED = true  → every signed-in user gets Classic / Study Zen
  //   STUDY_ZEN_TEASER = true     → signed-out visitors see the locked "Registered users only" teaser
  // Do not turn on STUDY_ZEN_TEASER alone: registered non-owners would still not get Study Zen, and must not see a "registered only" lock.
  var COZY_ALL_REGISTERED = true;
  var STUDY_ZEN_TEASER = true;
  if (window.__STUDY_ZEN_TEASER_PREVIEW) STUDY_ZEN_TEASER = true;   // preview-zen-teaser.html only
  var BG_META_KEY = 'xrs_bg';   // Supabase auth user_metadata key that carries the choice between devices ('classic' | 'cozy')
  // Switches (keep-code rule: old behaviour stays in the file, turned off here).
  var CABIN_VIDEO = true;        // true: Winter Cabin scene = looping cabin video (moon2) with poster; false: old still image bg-cabin-night
  var RAINY_CASTLE_VIDEO = true; // true: Castle scene = no-rain castle-window loop; false: old rainy still photo + CSS rain (files kept)
  var CABIN_VIDEO_V = '20261204p';
  var SHOW_SEE_THROUGH = false;  // false: See-through row hidden and the card is always Clear (stored frost is ignored)
  var COZY_DOCK_V2 = true;       // true: Ambiance On/Off + volume and "Hide all tabs" in the dock; false: old one-row dock
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function isOwner() { return !!(window.XRS && XRS.user && XRS.user.id && (COZY_ALL_REGISTERED || XRS.user.id === COZY_OWNER_ID)); }   // eligibility gate (name kept)
  var reduce = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var quizView = document.getElementById('quiz-view'), mcView = document.getElementById('mc-view');
  var focusQuiz = document.getElementById('focus-quiz'), focusControls = document.getElementById('focus-controls');
  var mcBox = mcView ? mcView.querySelector('.quiz-box') : null;
  var uploadQuiz = document.getElementById('screen-quiz');
  if (!document.querySelector('.bottom-tabs')) document.body.classList.add('cz-no-btabs');
  function isHidden(el) { return !el || el.classList.contains('hidden'); }
  function bgBar() { return document.getElementById('quiz-mode-bar') || document.getElementById('qModebar'); }
  function cozyViews() { return [quizView, mcView, uploadQuiz].filter(Boolean); }
  function cozyCards() {
    var list = [focusQuiz, mcBox];
    if (uploadQuiz) { var b = uploadQuiz.querySelector('.quiz-box'); if (b) list.push(b); }
    return list.filter(Boolean);
  }
  function cardFor(view) {
    if (view === mcView) return mcBox;
    if (view === quizView) return focusQuiz;
    if (view && view.id === 'screen-quiz') return view.querySelector('.quiz-box');
    return view ? view.querySelector('.quiz-box') : null;
  }
  var scene = null, videos = { cabin: null, rainy: null }, pill = null, ambBtn = null, dock = null, panel = null, mo = null, stillForced = false;
  function sceneVid(sc) { return videos[sc] || null; }
  function eachVid(fn) { if (videos.cabin) fn(videos.cabin, 'cabin'); if (videos.rainy) fn(videos.rainy, 'rainy'); }
  var focusBtn = null, ambRow = null, volD = null, playFails = 0, cardRO = null;
  var bgBtn = null, bgMenu = null, bgSyncedFor = null, globalsWired = false;
  // Background choice: Classic (default) or Study Zen (stored as 'cozy'). Local mirror applies instantly; the account copy follows the user between devices.
  function bgLocal() { return (get(K.bg) === 'cozy' && XRS.user && get(K.bgUid) === XRS.user.id) ? 'cozy' : 'classic'; }
  function saveBgToAccount(v, uid) {
    if (!window.XRS || !XRS.client) return Promise.resolve(false);
    return XRS.client().then(function (sb) { return sb.auth.updateUser({ data: { xrs_bg: v } }); })
      .then(function (r) { if (r && r.error) throw r.error; if (get(K.bg) === v && get(K.bgUid) === uid) put(K.bgDirty, '0'); return true; })
      .catch(function () { return false; });   // keep going on the local copy; dirty flag makes the next page load retry
  }
  function setBg(v) {
    if (!isOwner()) return;
    v = v === 'cozy' ? 'cozy' : 'classic';
    var uid = XRS.user.id;
    put(K.bg, v); put(K.bgUid, uid); put(K.bgDirty, '1');
    if (bgMenu) bgMenu.hidden = true;
    apply();
    saveBgToAccount(v, uid);
  }
  function syncBgFromAccount() {   // once per page load (and per signed-in user): fresh account value wins unless a local change is still unsaved
    if (!isOwner() || bgSyncedFor === XRS.user.id || !XRS.client) return;
    var uid = bgSyncedFor = XRS.user.id;
    XRS.client().then(function (sb) { return sb.auth.getUser(); }).then(function (r) {
      if (!isOwner() || XRS.user.id !== uid) return;
      if (get(K.bgDirty) === '1' && get(K.bgUid) === uid) { saveBgToAccount(bgLocal(), uid); return; }
      var u = r && r.data && r.data.user, acc = u && u.user_metadata && u.user_metadata[BG_META_KEY];
      if (acc !== 'cozy' && acc !== 'classic') return;
      var changed = acc !== bgLocal();
      put(K.bg, acc); put(K.bgUid, uid); put(K.bgDirty, '0');
      if (changed) apply();
    }).catch(function () { });
  }
  function volume() {
    var v = parseFloat(get(K.vol));
    return isFinite(v) ? Math.min(1, Math.max(0, v)) : AMBIANCE.volume;
  }
  function pref() {
    var sc = get(K.scene), sz = get(K.size), fr = get(K.frost), st = get(K.still);
    return {
      on: bgLocal() === 'cozy',
      scene: sc === 'rainy' ? 'rainy' : 'cabin',
      size: sz === '80' || sz === '50' ? sz : '65',
      frost: SHOW_SEE_THROUGH && (fr === 'light' || fr === 'medium') ? fr : 'clear',
      still: st === '1' ? true : st === '0' ? false : !!(navigator.connection && navigator.connection.saveData),
      amb: get(K.amb) === '1',
      vol: volume(),
      focus: get(K.focus) === '1',
      celeb: get(K.celeb) === '1'   // Celebrations (confetti + December Santa sleigh streak): Off by default in Study Zen
    };
  }
  function activeView() {
    if (uploadQuiz && !isHidden(uploadQuiz)) return uploadQuiz;
    if (mcView && !isHidden(mcView)) return mcView;
    if (quizView && !isHidden(quizView) && focusQuiz && !isHidden(focusQuiz) && focusControls && isHidden(focusControls)) return quizView;
    return null;
  }
  function buildScene() {
    if (scene) return;
    scene = document.createElement('div');
    scene.id = 'cozy-scene'; scene.setAttribute('aria-hidden', 'true');
    var vidTag = function (sc) {
      return '<video class="cz-vid" data-scene="' + sc + '" muted loop playsinline webkit-playsinline preload="none" disablepictureinpicture disableremoteplayback aria-hidden="true" tabindex="-1"></video>';
    };
    scene.innerHTML = '<div class="cz-cabin"><picture><source type="image/webp"><img class="cz-poster" alt="" width="' + (CABIN_VIDEO ? 704 : 1152) + '" height="' + (CABIN_VIDEO ? 1280 : 1728) + '" decoding="async"></picture>' +
      (CABIN_VIDEO ? vidTag('cabin') : '') +
      '<div class="cz-cabin-ov"></div></div><div class="cz-rainy">' +
      (RAINY_CASTLE_VIDEO
        ? '<picture><source type="image/webp"><img class="cz-poster" alt="" width="704" height="1280" decoding="async"></picture>' + vidTag('rainy') + '<div class="cz-cabin-ov"></div>'
        : '<div class="cz-photo"></div><div class="cz-rain"></div>') +
      '</div>';
    videos.cabin = scene.querySelector('.cz-cabin .cz-vid');
    videos.rainy = scene.querySelector('.cz-rainy .cz-vid');
    eachVid(function (v) {
      v.muted = true; v.defaultMuted = true; v.playsInline = true;
      v.addEventListener('playing', function () { v.classList.add('on'); playFails = 0; });
      v.addEventListener('error', function () { v.classList.remove('on'); }, true);
    });
    if (!RAINY_CASTLE_VIDEO) {
      var rain = scene.querySelector('.cz-rain'), h = '';
      if (rain) {
        for (var i = 0; i < 22; i++) h += '<span style="left:' + (3 + i * 4.4).toFixed(1) + '%;animation-duration:' + (1.1 + (i * 37 % 50) / 100).toFixed(2) + 's;animation-delay:-' + ((i * 53 % 140) / 100).toFixed(2) + 's;height:' + (14 + i * 7 % 10) + 'px"></span>';
        rain.innerHTML = h;
      }
    }
    document.body.insertBefore(scene, document.body.firstChild);
  }
  function ensureSceneAssets(p, still) {
    if (p.scene === 'cabin' && CABIN_VIDEO) {
      // Winter Cabin: live moon2 cabin loop. Poster first; the video only gets sources once motion is wanted
      // (never in Still / reduced motion / saveData), and only after the owner check.
      var poster2 = scene.querySelector('.cz-cabin .cz-poster');
      if (!poster2.getAttribute('src')) {
        scene.querySelector('.cz-cabin source').srcset = './assets/bg-cabin-live-moon2-poster.webp?v=' + CABIN_VIDEO_V;
        poster2.src = './assets/bg-cabin-live-moon2-poster.jpg?v=' + CABIN_VIDEO_V;
      }
      var vC = videos.cabin;
      if (!still && vC && !vC.querySelector('source')) {
        [['./assets/bg-cabin-live-moon2.mp4', 'video/mp4; codecs="avc1.4d4028"'], ['./assets/bg-cabin-live-moon2.webm', 'video/webm; codecs="vp9"']].forEach(function (a) {
          var s = document.createElement('source'); s.src = a[0] + '?v=' + CABIN_VIDEO_V; s.type = a[1]; vC.appendChild(s);
        });
        vC.preload = 'auto'; vC.load();
      }
    } else if (p.scene === 'cabin') {
      // Old still-image cabin (used when CABIN_VIDEO is false).
      var poster = scene.querySelector('.cz-cabin .cz-poster');
      if (!poster.getAttribute('src')) {
        scene.querySelector('.cz-cabin source').srcset = './assets/bg-cabin-night.webp';
        poster.src = './assets/bg-cabin-night.jpg';
      }
    } else if (p.scene === 'rainy' && RAINY_CASTLE_VIDEO) {
      // Castle: no-rain castle-window loop (replaces the old rainy colonnade still + CSS rain). Old rainy files kept.
      var posterR = scene.querySelector('.cz-rainy .cz-poster');
      if (posterR && !posterR.getAttribute('src')) {
        scene.querySelector('.cz-rainy source').srcset = './assets/bg-zen-window-norain-poster.webp?v=' + CABIN_VIDEO_V;
        posterR.src = './assets/bg-zen-window-norain-poster.jpg?v=' + CABIN_VIDEO_V;
      }
      var vR = videos.rainy;
      if (!still && vR && !vR.querySelector('source')) {
        [['./assets/bg-zen-window-norain.mp4', 'video/mp4; codecs="avc1.640028"']].forEach(function (a) {
          var s = document.createElement('source'); s.src = a[0] + '?v=' + CABIN_VIDEO_V; s.type = a[1]; vR.appendChild(s);
        });
        vR.preload = 'auto'; vR.load();
      }
    } else {
      // Old rainy scene: still photo + CSS rain overlay (RAINY_CASTLE_VIDEO = false).
      var photo = scene.querySelector('.cz-photo');
      if (photo && !photo.style.backgroundImage) photo.style.backgroundImage = 'image-set(url("./assets/bg-rainy-window.webp") type("image/webp"), url("./assets/bg-rainy-window.jpg") type("image/jpeg"))';
      if (photo && !photo.style.backgroundImage) photo.style.backgroundImage = 'url("./assets/bg-rainy-window.jpg")';
    }
  }
  function destroyScene() {
    eachVid(function (v) { try { v.pause(); v.removeAttribute('src'); v.innerHTML = ''; v.load(); } catch (e) {} });
    videos.cabin = videos.rainy = null;
    if (scene) { scene.remove(); scene = null; }
  }
  // Toolbar-stable viewport height. On iPhone Safari the toolbars collapse/expand while the page scrolls and
  // innerHeight changes by ~60-120px each time. Sizing the Zen view (and its bottom room) from that live value
  // moved the card and changed the document height mid-scroll, which showed up as a shake (Cabin: tall card).
  // On touch devices we size from the largest height seen at this width instead; width changes (rotation) reset it.
  var stW = 0, stH = 0, lastVH = 0, lastVW = 0, lastPadKey = '';
  function stableInner() {
    var w = window.innerWidth, ih = window.innerHeight;
    var touch = (typeof isIOS !== 'undefined' && isIOS) || (window.matchMedia && matchMedia('(pointer:coarse)').matches);
    if (!touch || w !== stW) { stW = w; stH = ih; }
    else if (ih > stH) stH = ih;
    return stH;
  }
  function setHeight(view) {
    var ihS = stableInner();
    var top = view.getBoundingClientRect().top + window.scrollY;
    var tabs = document.querySelector('.bottom-tabs');
    var focus = document.body.classList.contains('cz-focus');
    var tb = focus ? 0 : (tabs ? tabs.offsetHeight : 0);
    var reserve = 60;
    if (COZY_DOCK_V2 && dock && !dock.hidden) reserve = dock.offsetHeight + (focus ? 20 : 14);
    var h = Math.max(260, ihS - top - tb - reserve);
    if (document.body.style.getPropertyValue('--cz-h') !== h + 'px') document.body.style.setProperty('--cz-h', h + 'px');
    // Castle only: pin the card just under the castle base when there is enough room above the dock.
    // Video frame: dragons ~25-30%, castle ~30-47%. Pin at ~44% of the viewport (owner red line,
    // just under the castle). Use visualViewport / fallback so Safari toolbars are accounted for.
    // If the remaining band is too short (e.g. a short phone with tabs shown), fall back to the
    // normal centered card; the long-question page-scroll fix below still applies.
    if (document.body.classList.contains('cz-castle-pin')) document.body.classList.remove('cz-castle-pin');
    if (document.body.style.getPropertyValue('--cz-castle-pad')) document.body.style.removeProperty('--cz-castle-pad');
    if (document.body.style.getPropertyValue('--cz-castle-max')) document.body.style.removeProperty('--cz-castle-max');
    if (document.body.classList.contains('cz-rainy')) {
      var vv = window.visualViewport;
      var vhC = (vv && vv.height) ? vv.height : window.innerHeight;
      var line = vhC * 0.44;
      var dockTopVP = (dock && !dock.hidden) ? dock.getBoundingClientRect().top : (vhC - tb - 8);
      var avail = dockTopVP - line - 10;
      var viewTop0 = view.getBoundingClientRect().top + (window.scrollY || 0);
      if (line > viewTop0 + 8 && avail >= 168) {
        // Pin the CARD (not the view) so in-view chrome above the quiz-box (upload progress,
        // mode switch) is not added on top of the castle line. Measure the card's natural
        // top by subtracting any pin margin already applied (ResizeObserver may re-enter).
        var cd = cardFor(view);
        document.body.classList.add('cz-castle-pin');
        var curPad = parseFloat(document.body.style.getPropertyValue('--cz-castle-pad')) || 0;
        var naturalTop = cd ? (cd.getBoundingClientRect().top + (window.scrollY || 0) - curPad) : viewTop0;
        var pad = Math.max(0, line - naturalTop);
        // Recompute avail from the actual pin line so a late layout shift cannot slide the card under the dock.
        avail = dockTopVP - (naturalTop + pad) - 10;
        if (avail >= 168) {
          document.body.style.setProperty('--cz-castle-pad', pad + 'px');
          document.body.style.setProperty('--cz-castle-max', Math.floor(avail) + 'px');
        } else {
          document.body.classList.remove('cz-castle-pin');
          document.body.style.removeProperty('--cz-castle-pad');
          document.body.style.removeProperty('--cz-castle-max');
        }
      }
    }
    // Dock v2: if a long question makes the card taller than the free space, add room below it so the page can
    // scroll the whole card above the fixed dock (no padding when the card fits).
    if (COZY_DOCK_V2) {
      var cd = view.querySelector('.cz-card'), dkH = (dock && !dock.hidden) ? dock.offsetHeight : 0;
      if (cd && dkH) {
        // Only redo the padding when its inputs changed. Clearing and re-adding it shrinks the document for an
        // instant, which clamps the scroll position; doing that on every viewport event made the page shake.
        var padKey = [view.id, ihS, window.innerWidth, Math.round(cd.getBoundingClientRect().height), dkH, Math.round(top), tb, focus ? 1 : 0].join('|');
        if (padKey !== lastPadKey || view.style.paddingBottom === '') {
          lastPadKey = padKey;
          var sy0 = window.scrollY;
          var prevPb = view.style.paddingBottom;
          view.style.paddingBottom = '';
          // dock position as if the toolbar were collapsed, so toolbar-only changes do not change the result
          var dockTop = dock.getBoundingClientRect().top + (ihS - window.innerHeight);
          var over = cd.getBoundingClientRect().bottom + window.scrollY - dockTop;   // card bottom in page coords vs dock at scroll 0
          var pbOut = '';
          if (over > -8) {
            // The page must be able to scroll by `over` + a small gap. Padding can be partly absorbed by min-height, so top up until it is.
            var pb = 0, req = ihS + over + 14;
            for (var k = 0; k < 4; k++) {
              var need = req - document.documentElement.scrollHeight;
              if (need <= 0.5) break;
              pb += Math.ceil(need); view.style.paddingBottom = pb + 'px';
            }
            pbOut = view.style.paddingBottom;
          }
          if (view.style.paddingBottom !== pbOut) view.style.paddingBottom = pbOut;
          if (Math.abs(window.scrollY - sy0) > 0.5) window.scrollTo(0, sy0);   // undo any clamp from the clear above
        }
      } else if (view.style.paddingBottom) { view.style.paddingBottom = ''; lastPadKey = ''; }
      if (!cardRO && window.ResizeObserver) {
        cardRO = new ResizeObserver(function () { schedViewport(true); });
        cozyCards().forEach(function (c) { cardRO.observe(c); });
      }
    }
  }
  function clearMarks() {
    document.body.classList.remove('cz-s80', 'cz-s65', 'cz-s50', 'cz-f-light', 'cz-f-medium', 'cz-f-clear', 'cz-focus', 'cz-rainy', 'cz-castle-pin');
    document.body.style.removeProperty('--cz-h');
    document.body.style.removeProperty('--cz-castle-pad');
    document.body.style.removeProperty('--cz-castle-max');
    cozyViews().forEach(function (v) { v.classList.remove('cz-view'); if (COZY_DOCK_V2) v.style.paddingBottom = ''; });
    cozyCards().forEach(function (c) { c.classList.remove('cz-card'); });
  }
  // ---- Ambiance sound engine (owner only). Muted on every load; starts only from a tap; lazy-loads audio on first start. ----
  // Web Audio (looping AudioBufferSourceNode = gapless) with an <audio loop> fallback.
  var amb = { ctx: null, master: null, bufs: {}, loading: {}, cur: null, el: null, elScene: null, session: false, fallbackOnly: false, desired: null, susT: 0, ext: null };
  function ambExt() {
    if (!amb.ext) {
      var a = document.createElement('audio');
      amb.ext = (a.canPlayType && /^(maybe|probably)$/.test(a.canPlayType('audio/ogg; codecs="vorbis"'))) ? 'ogg' : 'mp3';
    }
    return amb.ext;
  }
  function ambUrl(sc, ext) { return AMBIANCE.tracks[sc][ext] + '?v=' + AMBIANCE.v; }
  function ambGain() { return Math.min(2, volume() * 2); }   // slider 0..1 -> gain 0..2 (files are mastered quiet, about -25 LUFS)
  function ambMark(t) { if (dock) dock.setAttribute('data-amb-track', t || 'none'); }
  // True only when the engine is actually outputting (not just "the user left it On").
  function ambIsLive() {
    if (!amb.session) return false;
    if (amb.el && !amb.el.paused && !amb.el.ended) return true;
    return !!(amb.ctx && amb.ctx.state === 'running' && amb.cur && amb.desired);
  }
  function ambCtxBroken() {
    return !amb.ctx || amb.ctx.state === 'closed' || !amb.master;
  }
  function ambResetEngine() {
    clearTimeout(amb.susT);
    if (amb.cur) { try { amb.cur.src.stop(); } catch (e) {} amb.cur = null; }
    if (amb.ctx) { try { amb.ctx.onstatechange = null; amb.ctx.close(); } catch (e) {} }
    amb.ctx = null; amb.master = null; amb.bufs = {}; amb.loading = {};
  }
  function ambWireCtx(ctx) {
    if (!ctx) return;
    ctx.onstatechange = function () {
      if (!amb.session || amb.ctx !== ctx) return;
      if (ctx.state === 'closed') {
        amb.ctx = null; amb.master = null; amb.cur = null; amb.bufs = {}; amb.loading = {};
        if (!document.hidden) ambOnForeground();
        return;
      }
      // iOS uses "interrupted" as well as "suspended". If we're visible, try to come back.
      if ((ctx.state === 'interrupted' || ctx.state === 'suspended') && !document.hidden) ambOnForeground();
    };
  }
  function ambWireEl(a) {
    if (!a || a.__xrsAmbWired) return;
    a.__xrsAmbWired = true;
    a.addEventListener('pause', function () {
      if (!amb.session || document.hidden || !amb.desired || amb.el !== a) return;
      amb.needsGesture = true; paintAmb(); armGestureResume();
    });
  }
  var ambGestureBound = false, ambFgT = 0;
  function armGestureResume() {
    if (ambGestureBound || !amb.session) return;
    ambGestureBound = true;
    var evs = ['pointerdown', 'touchend', 'keydown'];
    var once = function (e) {
      evs.forEach(function (ev) { document.removeEventListener(ev, once, true); });
      ambGestureBound = false;
      if (!amb.session) { amb.needsGesture = false; return; }
      // Already playing: don't swallow a tap on the toggle (that tap should turn sound off).
      if (ambIsLive() && !amb.needsGesture) return;
      if (ambBtn && e && e.target && ambBtn.contains(e.target) && (e.type === 'pointerdown' || e.type === 'touchend')) {
        amb.ignoreClick = true;
        setTimeout(function () { amb.ignoreClick = false; }, 500);
      }
      ambStart();
    };
    evs.forEach(function (ev) { document.addEventListener(ev, once, true); });
  }
  function ambOnHidden() {
    eachVid(function (v) { try { v.pause(); } catch (e) {} });
    ambPause();
  }
  function zenShowing() {   // Study Zen scene actually on screen (a quiz view is open and the background is Study Zen)
    return !!(document.body.classList.contains('cozy-on') && activeView());
  }
  function ambOnForeground() {
    if (!amb.session || document.hidden) return;   // never autoplay if the user had sound off
    // Tapping another bottom tab (Progress, Flashcards, Projections) fires window blur + focus. That focus must not restart
    // the ambiance once Study Zen is no longer on screen; it resumes when the user comes back to the quiz (applyCore).
    if (!zenShowing()) return;
    armGestureResume();   // iOS often needs one tap after returning, even if resume() looks successful
    if (ambFgT) clearTimeout(ambFgT);
    ambFgT = setTimeout(function () {
      ambFgT = 0;
      if (!amb.session || document.hidden) return;
      if (ambCtxBroken() && !amb.fallbackOnly) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          try {
            ambResetEngine();
            amb.ctx = new AC();
            amb.master = amb.ctx.createGain();
            amb.master.gain.value = 0;
            amb.master.connect(amb.ctx.destination);
            ambWireCtx(amb.ctx);
          } catch (e) { ambToFallback(); }
        } else amb.fallbackOnly = true;
      }
      // BufferSource nodes usually do not survive an iOS interrupt; start a fresh one.
      if (amb.cur) { try { amb.cur.src.stop(); } catch (e2) {} amb.cur = null; }
      ambSync(true, pref().scene);
      if (!ambIsLive()) { amb.needsGesture = true; paintAmb(); }
      else { amb.needsGesture = false; paintAmb(); }
    }, 0);
  }
  function ambToggle(e) {
    if (e) e.stopPropagation();
    if (amb.ignoreClick) { amb.ignoreClick = false; return; }
    // If the button still says On but the audio is actually stopped, a tap must restart it (not turn it off).
    if (amb.session && ambIsLive() && !amb.needsGesture) ambStop();
    else ambStart();
  }
  function ambDecode(ctx, data) {
    return new Promise(function (res, rej) { var r = ctx.decodeAudioData(data, res, rej); if (r && r.then) r.then(res, rej); });
  }
  function ambFetch(sc, ext) {
    return fetch(ambUrl(sc, ext)).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
      .then(function (ab) { return ambDecode(amb.ctx, ab); });
  }
  function ambLoad(sc) {
    if (amb.bufs[sc]) return Promise.resolve(amb.bufs[sc]);
    if (amb.loading[sc]) return amb.loading[sc];
    var first = ambExt(), other = first === 'ogg' ? 'mp3' : 'ogg';
    amb.loading[sc] = ambFetch(sc, first).catch(function () { return ambFetch(sc, other); })
      .then(function (b) { amb.bufs[sc] = b; delete amb.loading[sc]; return b; });
    amb.loading[sc].catch(function () { delete amb.loading[sc]; });
    return amb.loading[sc];
  }
  function ambToFallback() {
    amb.fallbackOnly = true;
    if (amb.cur) { try { amb.cur.src.stop(); } catch (e) {} amb.cur = null; }
    if (amb.ctx) { try { amb.ctx.close(); } catch (e) {} amb.ctx = null; amb.master = null; }
  }
  function ambFail() {
    if (!COZY_DOCK_V2) { amb.session = false; ambMark(null); apply(); return; }
    // Keep the owner's "On" choice; iOS may need one more tap to resume (next tap anywhere resumes).
    if (amb.session) { amb.needsGesture = true; armGestureResume(); }
    ambMark(null); paintAmb();
  }
  function ambElPlay(sc) {
    if (!amb.el || amb.elScene !== sc) {
      if (amb.el) { try { amb.el.pause(); } catch (e) {} }
      var a = new Audio(); a.loop = true; a.preload = 'auto'; a.src = ambUrl(sc, ambExt());
      amb.el = a; amb.elScene = sc; ambWireEl(a);
    }
    amb.el.volume = Math.min(1, volume());
    var pr = amb.el.play();
    if (pr && pr.then) pr.then(function () { amb.needsGesture = false; paintAmb(); }, ambFail);
    else if (pr && pr.catch) pr.catch(ambFail);
    else { amb.needsGesture = false; paintAmb(); }
    ambMark(sc);
  }
  function ambCommit() {
    var sc = amb.desired, c = amb.ctx;
    if (!sc || !c || !amb.master) return;
    if (!amb.bufs[sc]) { ambLoad(sc).then(ambCommit, function () { if (amb.session) { ambToFallback(); ambSync(true, sc); } }); return; }
    clearTimeout(amb.susT);
    var go = function () {
      if (amb.desired !== sc || !amb.ctx) return;
      if (amb.ctx.state !== 'running') { ambFail(); return; }
      var now = amb.ctx.currentTime, fd = AMBIANCE.fadeSeconds;
      if (!amb.cur || amb.cur.scene !== sc) {
        var src = amb.ctx.createBufferSource(), g = amb.ctx.createGain();
        src.buffer = amb.bufs[sc]; src.loop = true; src.loopStart = 0; src.loopEnd = amb.bufs[sc].duration;
        g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(1, now + fd);
        src.connect(g); g.connect(amb.master); src.start(0);
        var old = amb.cur;
        if (old) { try { old.g.gain.cancelScheduledValues(now); old.g.gain.setValueAtTime(old.g.gain.value, now); old.g.gain.linearRampToValueAtTime(0, now + fd); old.src.stop(now + fd + 0.1); } catch (e) {} }
        amb.cur = { scene: sc, src: src, g: g };
      }
      amb.master.gain.setTargetAtTime(ambGain(), now, 0.35);
      ambMark(sc);
      amb.needsGesture = false;
      paintAmb();
    };
    if (c.state !== 'running') {
      var rp = c.resume();
      if (rp && rp.then) {
        amb._commitGen = (amb._commitGen || 0) + 1;
        var gen = amb._commitGen;
        var done = false;
        rp.then(function () { if (gen !== amb._commitGen) return; done = true; go(); }, function () { if (gen !== amb._commitGen) return; done = true; ambFail(); });
        // Some browsers leave resume() pending when a gesture is required; don't stay stuck on "On".
        setTimeout(function () { if (!done && gen === amb._commitGen && (!amb.ctx || amb.ctx.state !== 'running')) ambFail(); }, 800);
      } else go();
    } else go();
  }
  function ambPause() {
    amb.desired = null;
    if (amb.el) { try { amb.el.pause(); } catch (e) {} }
    if (amb.cur) { try { amb.cur.src.stop(); } catch (e) {} amb.cur = null; }
    var c = amb.ctx;
    if (c && (c.state === 'running' || c.state === 'interrupted')) {
      try { if (amb.master) amb.master.gain.setTargetAtTime(0, c.currentTime, 0.12); } catch (e) {}
      clearTimeout(amb.susT);
      var later = function () {
        if (!amb.desired && amb.ctx && (amb.ctx.state === 'running' || amb.ctx.state === 'interrupted')) {
          try { amb.ctx.suspend(); } catch (e) {}
        }
      };
      if (document.hidden) later();
      else amb.susT = setTimeout(later, 700);
    }
    ambMark(null);
  }
  function ambSync(showing, sc) {
    if (!amb.session || !showing || document.hidden) { if (amb.desired || amb.el || amb.ctx) ambPause(); return; }
    amb.desired = sc;
    if (amb.fallbackOnly || !amb.ctx) ambElPlay(sc); else ambCommit();
  }
  function ambStart() {   // must run synchronously inside a tap
    put(K.amb, '1'); amb.session = true; amb.needsGesture = false;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (amb.ctx && ambCtxBroken()) ambResetEngine();
    if (AC && !amb.fallbackOnly) {
      try {
        if (!amb.ctx) { amb.ctx = new AC(); amb.master = amb.ctx.createGain(); amb.master.gain.value = 0; amb.master.connect(amb.ctx.destination); ambWireCtx(amb.ctx); }
        var r = amb.ctx.resume(); if (r && r.catch) r.catch(function () {});
        var ub = amb.ctx.createBuffer(1, 1, 22050), us = amb.ctx.createBufferSource();   // silent blip: unlocks audio on iOS
        us.buffer = ub; us.connect(amb.ctx.destination); us.start(0);
      } catch (e) { ambToFallback(); }
    } else amb.fallbackOnly = true;
    apply();
  }
  function ambStop() { put(K.amb, '0'); amb.session = false; amb.needsGesture = false; ambPause(); apply(); }
  function ambSetVolume(v) {
    put(K.vol, String(v));
    if (amb.ctx && amb.master && amb.desired) { var n = amb.ctx.currentTime; try { amb.master.gain.cancelScheduledValues(n); amb.master.gain.setValueAtTime(ambGain(), n); } catch (e) {} }
    if (amb.el) amb.el.volume = Math.min(1, v);
  }
  function ambDestroy() {
    amb.session = false; amb.needsGesture = false; amb.desired = null; clearTimeout(amb.susT);
    if (amb.el) { try { amb.el.pause(); amb.el.removeAttribute('src'); amb.el.load(); } catch (e) {} amb.el = null; amb.elScene = null; }
    if (amb.ctx) { try { amb.ctx.close(); } catch (e) {} amb.ctx = null; amb.master = null; amb.cur = null; amb.bufs = {}; amb.loading = {}; }
  }
  function ambLabel(p) { return amb.session ? '♪ Ambiance on' : p.amb ? '♪ Resume ambiance' : '♪ Add ambiance'; }
  var isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function paintAmb() {
    if (!COZY_DOCK_V2 || !ambBtn) return;
    var on = !!amb.session, pend = on && (!ambIsLive() || !!amb.needsGesture), lbl = on ? 'Ambiance: On' : 'Ambiance: Off';
    var l = ambBtn.querySelector('.cz-albl'); if (l) l.textContent = lbl;
    var h = ambBtn.querySelector('.cz-hint'); if (h) h.hidden = !pend;
    ambBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    ambBtn.setAttribute('aria-label', pend ? 'Ambiance: On, tap to resume' : lbl);
    ambBtn.title = pend ? 'Ambiance is on, but the sound stopped. Tap to resume.' : on ? 'Ambiance is on. Tap to turn off.' : 'Turn the ambiance sound on. It starts Off each visit.';
    if (ambRow) ambRow.classList.toggle('is-off', !on);
  }
  function paintFocus(on) {
    if (!focusBtn) return;
    var t = on ? 'Show tabs' : 'Hide all tabs';
    var l = focusBtn.querySelector('.cz-flbl'); if (l) l.textContent = t;
    focusBtn.setAttribute('aria-label', t); focusBtn.title = t;
    focusBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function teardownCozy() {   // Classic: no cabin classes, DOM, video, audio or controls
    document.body.classList.remove('cozy-on', 'cz-focus'); clearMarks();
    destroyScene(); ambDestroy();
    if (dock) { dock.remove(); dock = null; pill = null; ambBtn = null; focusBtn = null; ambRow = null; volD = null; }
    if (panel) { panel.remove(); panel = null; }
    if (mo) mo.takeRecords();
  }
  function removeBgUi() {
    if (bgBtn) { bgBtn.remove(); bgBtn = null; }
    if (bgMenu) { bgMenu.remove(); bgMenu = null; }
  }
  var LOCK_SVG = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M8 1.5A3.5 3.5 0 0 0 4.5 5v1.5H4A1.5 1.5 0 0 0 2.5 8v5A1.5 1.5 0 0 0 4 14.5h8A1.5 1.5 0 0 0 13.5 13V8A1.5 1.5 0 0 0 12 6.5h-.5V5A3.5 3.5 0 0 0 8 1.5zm2 5H6V5a2 2 0 1 1 4 0z"/></svg>';
  function showZenTeaser() { return !!(STUDY_ZEN_TEASER && !(window.XRS && XRS.user && XRS.user.id)); }
  function openZenSignup() {
    if (bgMenu) bgMenu.hidden = true;
    if (bgBtn) bgBtn.setAttribute('aria-expanded', 'false');
    if (window.XRS && XRS.openAuth) XRS.openAuth('signup');
    else if (window.XRS && XRS.openSheet) XRS.openSheet('signup');
    else { alert('Login is not available right now. Check your connection and reload.'); return; }
    setTimeout(function () {
      var sheet = document.getElementById('xrs-sheet');
      if (!sheet || sheet.querySelector('.cz-zen-note')) return;
      var n = document.createElement('p');
      n.className = 'cz-zen-note';
      n.textContent = 'Your own study room. Study in a castle or a winter cabin with calming ambiance.';
      var top = sheet.querySelector('.xrs-top');
      sheet.insertBefore(n, top && top.nextSibling ? top.nextSibling : sheet.firstChild);
    }, 0);
  }
  function ensureBgUi(p, teaser) {
    var bar = bgBar(); if (!bar) return;
    if (!bgBtn) {
      bgBtn = document.createElement('button');
      bgBtn.id = 'cozy-bg'; bgBtn.type = 'button'; bgBtn.textContent = 'Background \u25BE';
      bgBtn.setAttribute('aria-haspopup', 'true'); bgBtn.setAttribute('aria-expanded', 'false'); bgBtn.setAttribute('aria-controls', 'cozy-bgmenu');
      bgBtn.onclick = function (e) {
        e.stopPropagation();
        if (!bgMenu.hidden) { bgMenu.hidden = true; bgBtn.setAttribute('aria-expanded', 'false'); return; }
        var r = bgBtn.getBoundingClientRect();
        bgMenu.hidden = false; bgBtn.setAttribute('aria-expanded', 'true');
        bgMenu.style.top = Math.round(r.bottom + 4) + 'px';
        bgMenu.style.left = Math.max(8, Math.min(Math.round(r.right - bgMenu.offsetWidth), window.innerWidth - bgMenu.offsetWidth - 8)) + 'px';
      };
      var nameEl = document.getElementById('quiz-mode-name');
      if (nameEl) bar.insertBefore(bgBtn, nameEl);
      else bar.insertBefore(bgBtn, bar.firstChild);
      bgMenu = document.createElement('div');
      bgMenu.id = 'cozy-bgmenu'; bgMenu.hidden = true; bgMenu.setAttribute('role', 'menu'); bgMenu.setAttribute('aria-label', 'Background');
      bgMenu.onclick = function (e) {
        e.stopPropagation();
        var a = e.target.closest('a.cz-locksignup');
        if (a) { e.preventDefault(); openZenSignup(); return; }
        var t = e.target.closest('button[data-bg]'); if (!t) return;
        bgBtn.setAttribute('aria-expanded', 'false');
        if (t.getAttribute('data-bg') === 'locked') openZenSignup();
        else setBg(t.getAttribute('data-bg'));
      };
      document.body.appendChild(bgMenu);
    }
    if (teaser) {
      bgMenu.classList.add('cz-teaser');
      bgMenu.innerHTML = '<button type="button" role="menuitemradio" data-bg="classic">Classic</button>' +
        '<button type="button" role="menuitem" data-bg="locked" class="cz-locked" aria-label="Study Zen, locked. Opens sign up.">' +
        '<span class="cz-lockrow">' + LOCK_SVG + 'Study Zen</span></button>' +
        '<p class="cz-locknote">Your own study room. Study in a castle or a winter cabin with calming ambiance. <a href="#signup" class="cz-locksignup">Create a free account</a> to unlock it.</p>';
      bgBtn.setAttribute('aria-label', 'Background: Classic. Study Zen is for registered users.');
      var cl = bgMenu.querySelector('button[data-bg=classic]'); if (cl) cl.setAttribute('aria-checked', 'true');
    } else {
      bgMenu.classList.remove('cz-teaser');
      bgMenu.innerHTML = '<button type="button" role="menuitemradio" data-bg="classic">Classic</button><button type="button" role="menuitemradio" data-bg="cozy">Study Zen</button>';
      bgBtn.setAttribute('aria-label', 'Background: ' + (p.on ? 'Study Zen' : 'Classic') + '. Change');
      [].forEach.call(bgMenu.querySelectorAll('button[data-bg]'), function (b) { b.setAttribute('aria-checked', String(b.getAttribute('data-bg') === (p.on ? 'cozy' : 'classic'))); });
    }
    if (!bgBtn.offsetParent) { bgMenu.hidden = true; bgBtn.setAttribute('aria-expanded', 'false'); }
  }
  function wireGlobals() {
    if (globalsWired) return; globalsWired = true;
    // iOS may refuse to resume audio/video without a tap: the next tap anywhere resumes (and keeps "On").
    document.addEventListener('pointerdown', function (e) {
      if (amb.session && amb.needsGesture) {
        if (ambBtn && ambBtn.contains(e.target)) { amb.ignoreClick = true; setTimeout(function () { amb.ignoreClick = false; }, 500); }
        ambStart();
      }
    }, true);
    ['touchend', 'click'].forEach(function (ev) {
      document.addEventListener(ev, function () {
        if (!isOwner() || !scene) return;
        if (stillForced && !(SHOW_STILL_TOGGLE && pref().still) && !reduce.matches) { stillForced = false; playFails = 0; apply(); return; }
        var want = /sc-rainy/.test(scene.className) ? videos.rainy : videos.cabin;
        if (document.body.classList.contains('cozy-on') && want && want.paused && !/still/.test(scene.className)) apply();
      }, { passive: true });
    });
    document.addEventListener('click', function () {
      if (panel && !panel.hidden) { panel.hidden = true; if (pill) pill.setAttribute('aria-expanded', 'false'); }
      if (bgMenu && !bgMenu.hidden) { bgMenu.hidden = true; if (bgBtn) bgBtn.setAttribute('aria-expanded', 'false'); }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && bgMenu && !bgMenu.hidden) { bgMenu.hidden = true; if (bgBtn) { bgBtn.setAttribute('aria-expanded', 'false'); bgBtn.focus(); } } });
  }
  function apply() {   // wrapper: the original apply() is applyCore(); afterwards the Study Zen time tracker re-reads what is on screen
    try { return applyCore(); } finally { try { ztSync(); } catch (e) {} }
  }
  function applyCore() {
    var owner = isOwner(), teaser = showZenTeaser();
    if (!owner && !teaser) { if (!mo && !scene && !pill && !bgBtn) return; teardownCozy(); removeBgUi(); bgSyncedFor = null; return; }
    if (teaser) {
      wireGlobals();
      ensureBgUi({ on: false }, true);
      if (scene || dock || panel || amb.ctx || amb.el || document.body.classList.contains('cozy-on')) teardownCozy();
      return;
    }
    var p = pref();
    wireGlobals();
    ensureBgUi(p, false);
    syncBgFromAccount();
    if (!p.on) {   // Classic (default): make sure nothing of the cabin exists
      if (scene || dock || panel || amb.ctx || amb.el || document.body.classList.contains('cozy-on')) teardownCozy();
      return;
    }
    var view = activeView();
    if (!mo) wire();
    ensureControls(p);
    dock.hidden = !view;
    ambBtn.hidden = !p.on;
    if (COZY_DOCK_V2) { ambBtn.hidden = false; if (ambRow) ambRow.hidden = !p.on; if (focusBtn) focusBtn.hidden = !p.on; }
    if (!view) panel.hidden = true;
    var b = document.body;
    if (!view) {
      b.classList.remove('cozy-on'); clearMarks(); paintFocus(false);
      eachVid(function (v) { try { v.pause(); } catch (e) {} });
      mo.takeRecords();
      ambSync(false);
      return;
    }
    if (!p.celeb) { try { if (window.XRSHoliday) XRSHoliday.clear(); } catch (e3) {} try { if (typeof clearConfetti === 'function') clearConfetti(); } catch (e4) {} }
    var still = (SHOW_STILL_TOGGLE && p.still) || stillForced || reduce.matches;   // saved Still pref only counts while its toggle is shown
    buildScene(); ensureSceneAssets(p, still);
    scene.className = 'sc-' + p.scene + (still ? ' still' : '');
    clearMarks();
    b.classList.add('cozy-on', 'cz-s' + p.size, 'cz-f-' + p.frost);
    if (p.scene === 'rainy') b.classList.add('cz-rainy');
    if (COZY_DOCK_V2 && p.focus) { b.classList.add('cz-focus'); panel.hidden = true; }
    paintFocus(COZY_DOCK_V2 && p.focus);
    view.classList.add('cz-view');
    var card = cardFor(view); if (card) card.classList.add('cz-card');
    setHeight(view);
    mo.takeRecords();
    ambSync(true, p.scene);
    // Returning to the quiz with the ambiance still "On" (it was paused while on another tab): the tap that brought us back
    // is a user gesture, so try now; if iOS still refuses, the next tap restarts it (needsGesture + gesture resume).
    if (amb.session && !ambIsLive()) { amb.needsGesture = true; armGestureResume(); }
    eachVid(function (v, k) {
      if (p.scene !== k || still || document.hidden) { try { v.pause(); } catch (e) {} }
      else if (v.paused) {
        var pr = v.play();
        // Autoplay refused (e.g. iOS Low Power Mode): keep the poster, retry on the next tap; after 3 refusals stay Still until a tap.
        if (pr && pr.catch) pr.catch(function () { playFails++; if (playFails >= 3 && !stillForced) { stillForced = true; apply(); } });
      }
    });
  }
  function seg(label, key, opts, cur, dep) {
    return '<div class="cz-row' + (dep ? ' cz-dep' : '') + '"><div class="cz-lab">' + label + '</div><div class="cz-seg">' +
      opts.map(function (o) { return '<button type="button" data-k="' + key + '" data-v="' + o[0] + '" aria-pressed="' + (o[0] === cur) + '">' + o[1] + '</button>'; }).join('') + '</div></div>';
  }
  function ensureControls(p) {
    if (!pill) {
      pill = document.createElement('button');
      pill.id = 'cozy-pill'; pill.type = 'button'; pill.setAttribute('aria-haspopup', 'true'); pill.setAttribute('aria-controls', 'cozy-panel');
      pill.onclick = function (e) { e.stopPropagation(); panel.hidden = !panel.hidden; pill.setAttribute('aria-expanded', String(!panel.hidden)); };
      ambBtn = document.createElement('button');
      ambBtn.id = 'cozy-amb'; ambBtn.type = 'button';
      ambBtn.onclick = ambToggle;
      dock = document.createElement('div');
      dock.id = 'cozy-dock'; dock.hidden = true;
      if (COZY_DOCK_V2) {
        dock.className = 'v2';
        ambBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M3.5 6.15v3.7A1.35 1.35 0 0 0 4.85 11.2h1.8l2.78 2.28A.6.6 0 0 0 10.4 13V3a.6.6 0 0 0-.97-.48L6.65 4.8h-1.8A1.35 1.35 0 0 0 3.5 6.15z"/><path fill="currentColor" d="M11.15 5.2a.55.55 0 0 0-.78.78 2 2 0 0 1 0 2.84.55.55 0 1 0 .78.78 3.1 3.1 0 0 0 0-4.4z"/><path fill="currentColor" d="M12.55 3.7a.55.55 0 1 0-.78.78 4.15 4.15 0 0 1 0 6.04.55.55 0 1 0 .78.78 5.25 5.25 0 0 0 0-7.6z"/></svg><span class="cz-albl">Ambiance: Off</span><span class="cz-hint" hidden>tap to resume</span>';
        ambBtn.onclick = ambToggle;
        volD = document.createElement('input');
        volD.type = 'range'; volD.id = 'cozy-vol-d'; volD.min = '0'; volD.max = '1'; volD.step = '0.05'; volD.value = String(volume());
        volD.setAttribute('aria-label', 'Ambiance volume');
        volD.addEventListener('input', function () { ambSetVolume(parseFloat(volD.value)); });
        volD.addEventListener('click', function (e) { e.stopPropagation(); });
        ambRow = document.createElement('div'); ambRow.className = 'cz-drow cz-drow-amb is-off';
        ambRow.appendChild(ambBtn); ambRow.appendChild(volD);
        focusBtn = document.createElement('button');
        focusBtn.id = 'cozy-focus'; focusBtn.type = 'button';
        focusBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M1 2h8.55a1.75 1.75 0 0 1 3.4 0H15v1h-2.05a1.75 1.75 0 0 1-3.4 0H1zm0 5.5h5.55a1.75 1.75 0 0 1 3.4 0H15v1H9.95a1.75 1.75 0 0 1-3.4 0H1zm0 5.5h7.05a1.75 1.75 0 0 1 3.4 0H15v1h-3.55a1.75 1.75 0 0 1-3.4 0H1z"/></svg><span class="cz-flbl">Hide all tabs</span>';
        focusBtn.onclick = function (e) { e.stopPropagation(); put(K.focus, get(K.focus) === '1' ? '0' : '1'); if (panel) panel.hidden = true; apply(); if (get(K.focus) === '1') try { window.scrollTo(0, 0); } catch (e2) {} };
        var row2 = document.createElement('div'); row2.className = 'cz-drow cz-drow-main';
        row2.appendChild(pill); row2.appendChild(focusBtn);
        dock.appendChild(ambRow); dock.appendChild(row2);
      } else {
        dock.appendChild(ambBtn); dock.appendChild(pill);
      }
      document.body.appendChild(dock);
      panel = document.createElement('div');
      panel.id = 'cozy-panel'; panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Study Zen settings');
      panel.onclick = function (e) {
        e.stopPropagation();
        var t = e.target.closest('button[data-k]'); if (!t) return;
        var k = t.getAttribute('data-k'), v = t.getAttribute('data-v');
        if (k === 'amb') { if (v === '1') { if (!amb.session || !ambIsLive()) ambStart(); } else if (amb.session || get(K.amb) === '1') ambStop(); return; }
        if (k === 'bg') { setBg(v); return; }
        if (k === 'suggest') { panel.hidden = true; if (pill) pill.setAttribute('aria-expanded', 'false'); if (window.XRS && XRS.openIdea) XRS.openIdea('scene', 'zen-scene'); return; }
        put(K[k], v);
        if (k === 'still' && v === '0') stillForced = false;
        if (k === 'celeb' && v !== '1') { try { if (window.XRSHoliday) XRSHoliday.clear(); } catch (e2) {} }
        apply();
      };
      panel.addEventListener('input', function (e) { if (e.target && e.target.id === 'cozy-vol') ambSetVolume(parseFloat(e.target.value)); });
      document.body.appendChild(panel);
    }
    if (COZY_DOCK_V2) { paintAmb(); if (ambRow) ambRow.hidden = !p.on; if (focusBtn) focusBtn.hidden = !p.on; }
    else {
      ambBtn.textContent = ambLabel(p);
      ambBtn.setAttribute('aria-pressed', String(amb.session));
      ambBtn.setAttribute('aria-label', amb.session ? 'Ambiance sound is on. Tap to mute' : 'Add ambiance sound');
    }
    pill.textContent = '';
    pill.appendChild(document.createTextNode('Display options'));
    if (p.on) {
      var mark = document.createElement('span'); mark.className = 'cz-onmark'; mark.setAttribute('aria-hidden', 'true'); mark.textContent = '✓';
      pill.appendChild(mark);
    }
    pill.setAttribute('aria-pressed', String(p.on));
    pill.setAttribute('title', 'Display options');
    pill.setAttribute('aria-label', 'Display options (' + (p.on ? 'on' : 'off') + ')');
    panel.classList.toggle('cz-off', !p.on);
    panel.innerHTML =
      seg('Background', 'bg', [['classic', 'Classic'], ['cozy', 'Study Zen']], p.on ? 'cozy' : 'classic') +
      seg('Scene', 'scene', [['cabin', 'Winter Cabin'], ['rainy', 'Castle']], p.scene, true) +
      (window.XRS && XRS.openIdea && XRS.user && XRS.user.id ? '<div class="cz-row cz-dep"><button type="button" class="cz-suggest" data-k="suggest" data-v="scene">\uD83D\uDCA1 Suggest a scene</button></div>' : '') +
      (SHOW_STILL_TOGGLE && (p.scene === 'rainy' || (CABIN_VIDEO && COZY_DOCK_V2)) ? seg('Motion', 'still', [['0', 'Moving'], ['1', 'Still']], p.still ? '1' : '0', true) : '') +
      seg('Celebrations (confetti &amp; Santa streak)', 'celeb', [['0', 'Off'], ['1', 'On']], p.celeb ? '1' : '0', true) +
      seg('Card size', 'size', [['80', '80%'], ['65', '65%'], ['50', '50%']], p.size, true) +
      (SHOW_SEE_THROUGH ? seg('See-through', 'frost', [['light', 'Light'], ['medium', 'Medium'], ['clear', 'Clear']], p.frost, true) : '') +
      (COZY_DOCK_V2 ? '<div class="cz-row cz-dep"><div class="cz-note">Ambiance starts Off each visit; use the Ambiance button.' + (isIOS ? ' On iPhone, the silent switch also mutes it.' : '') + '</div></div>' :
      seg('Ambiance sound', 'amb', [['1', amb.session ? 'On' : p.amb ? 'Resume' : 'Add'], ['0', 'Mute']], amb.session ? '1' : '0', true) +
      '<div class="cz-row cz-dep"><div class="cz-lab">Volume</div><div class="cz-vol"><input type="range" id="cozy-vol" min="0" max="1" step="0.05" value="' + p.vol + '" aria-label="Ambiance volume"></div>' +
      '<div class="cz-note">Starts muted each visit; tap to turn on.' + (isIOS ? ' On iPhone, the silent switch also mutes it.' : '') + '</div></div>');
  }
  var vpRaf = 0, vpForce = false, vpBusy = false;
  function schedViewport(force) {
    if (force) vpForce = true;
    if (vpRaf) return;
    vpRaf = requestAnimationFrame(function () {
      vpRaf = 0; var f = vpForce; vpForce = false;
      if (vpBusy) return;
      var v = document.body.classList.contains('cozy-on') && activeView(); if (!v) return;
      var vv = window.visualViewport, vh = (vv && vv.height) ? vv.height : window.innerHeight, w = window.innerWidth;
      // Ignore height changes under 2px (and no width change) unless the card itself resized.
      if (!f && w === lastVW && Math.abs(vh - lastVH) < 2) return;
      lastVW = w; lastVH = vh;
      vpBusy = true;
      try { setHeight(v); } finally { vpBusy = false; }
    });
  }
  function wire() {
    mo = new MutationObserver(function () { apply(); });
    [quizView, mcView, focusQuiz, focusControls, uploadQuiz].forEach(function (el) { if (el) mo.observe(el, { attributes: true, attributeFilter: ['class'] }); });
    // Viewport changes are coalesced to one run per frame, and tiny or toolbar-only height changes are ignored.
    // The visualViewport 'scroll' event is NOT used: nothing in setHeight depends on the visual viewport offset,
    // and iOS fires it constantly while the toolbars settle.
    window.addEventListener('resize', function () { schedViewport(false); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { schedViewport(false); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) ambOnHidden(); else ambOnForeground(); });
    window.addEventListener('pagehide', function () { ambOnHidden(); });
    window.addEventListener('pageshow', function () { if (!document.hidden) ambOnForeground(); });
    window.addEventListener('focus', function () { if (!document.hidden) ambOnForeground(); });
    if (reduce.addEventListener) reduce.addEventListener('change', apply);
  }
  if (window.__STUDY_ZEN_TEASER_PREVIEW && !document.getElementById('zen-teaser-banner')) {
    var ban = document.createElement('div');
    ban.id = 'zen-teaser-banner';
    ban.textContent = 'Preview of the signed-out Study Zen teaser — not the live site.';
    document.body.insertBefore(ban, document.body.firstChild);
  }
  // ---- Study Zen time tracking (first-party, anonymous; see supabase/migrations/20261210130000_zen_sessions.sql) ----
  // A "session" is one stretch on one scene (Winter Cabin / Castle) with the scene on screen and the page in the foreground.
  // Time only counts while both are true. Pausing (tab hidden, leaving the quiz, closing Study Zen) stops the clock; coming back
  // to the same scene within 5 minutes continues the same session, a longer gap or a scene change starts a new one.
  // Sent to the record_zen_session RPC: random session id, the same anonymous visitor id page_views uses, scene id, active seconds,
  // and device size. Nothing else (no names, emails, accounts, IPs). Sessions under 10 s are never sent. The server ignores
  // anything that would grow faster than the wall clock. A heartbeat every 30 s plus a send on pause / pagehide means a
  // closed tab loses at most the last ~30 s. Fails silently; never touches Study Zen itself.
  var ZT_BEAT_MS = 30000, ZT_MIN_S = 10, ZT_JOIN_MS = 5 * 60 * 1000, ZT_MAX_S = 21600;
  var zt = null, ztTimer = null, ztSb = null;
  function ztUuid() {
    try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    var b = new Uint8Array(16);
    try { crypto.getRandomValues(b); } catch (e2) { for (var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256); }
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    var h = [].map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function ztVisitorId() {   // same random browser id track.js uses for page views
    var re = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    try {
      var id = localStorage.getItem('xraysavvy.vid');
      if (id && re.test(id)) return id;
      id = ztUuid(); localStorage.setItem('xraysavvy.vid', id); return id;
    } catch (e) { return ztUuid(); }
  }
  function ztDevice() {
    var w = (window.visualViewport && visualViewport.width) || window.innerWidth || 390;
    return w < 700 ? 'mobile' : w < 1024 ? 'tablet' : 'desktop';
  }
  function ztSeconds(s) {
    var ms = s.active + (s.runStart ? Math.max(0, Date.now() - s.runStart) : 0);
    return Math.min(ZT_MAX_S, Math.floor(ms / 1000));
  }
  function ztSend(s) {
    var secs = ztSeconds(s);
    if (secs < ZT_MIN_S || secs <= s.sent) return;
    var prev = s.sent; s.sent = secs;
    var args = { p_session_id: s.id, p_visitor_id: ztVisitorId(), p_scene: s.scene, p_seconds: secs, p_device: ztDevice() };
    var fail = function () { if (s.sent === secs) s.sent = prev; };   // let the next heartbeat retry
    var go = function (sb) {
      try { sb.rpc('record_zen_session', args).then(function (r) { if (r && r.error) fail(); }, fail); } catch (e) { fail(); }
    };
    if (ztSb) go(ztSb);
    else if (window.XRS && XRS.client) XRS.client().then(function (sb) { ztSb = sb; go(sb); }, fail);
  }
  function ztPause() {   // stop the clock and send what we have
    if (!zt || !zt.runStart) return;
    zt.active += Math.max(0, Date.now() - zt.runStart); zt.runStart = null; zt.lastEnd = Date.now();
    ztSend(zt);
    if (ztTimer) { clearInterval(ztTimer); ztTimer = null; }
  }
  function ztEnd() { ztPause(); zt = null; }
  function ztBeat() { try { ztSync(); if (zt && zt.runStart) ztSend(zt); } catch (e) {} }
  function ztSync() {
    var uid = window.XRS && XRS.user && XRS.user.id;
    if (zt && zt.uid !== uid) { zt = null; if (ztTimer) { clearInterval(ztTimer); ztTimer = null; } }   // logout / other account: drop it (cannot be sent for them anymore)
    var b = document.body;
    var want = (uid && isOwner() && b && b.classList.contains('cozy-on') && !document.hidden) ? (b.classList.contains('cz-rainy') ? 'rainy' : 'cabin') : null;
    if (!want) { ztPause(); return; }
    if (zt && zt.scene !== want) ztEnd();
    if (zt && !zt.runStart && Date.now() - zt.lastEnd > ZT_JOIN_MS) ztEnd();
    if (!zt) {
      zt = { id: ztUuid(), uid: uid, scene: want, active: 0, runStart: null, lastEnd: 0, sent: 0 };
      if (!ztSb && window.XRS && XRS.client) XRS.client().then(function (sb) { ztSb = sb; }, function () {});
    }
    if (!zt.runStart) zt.runStart = Date.now();
    if (!ztTimer) ztTimer = setInterval(ztBeat, ZT_BEAT_MS);
  }
  document.addEventListener('visibilitychange', function () { try { ztSync(); } catch (e) {} });
  window.addEventListener('pagehide', function () { try { ztPause(); } catch (e) {} });
  window.addEventListener('pageshow', function () { try { ztSync(); } catch (e) {} });

  // Celebrations gate: true only for an eligible account in Study Zen with Celebrations left Off. Classic / others: unchanged.
  function quietCelebrations() { return isOwner() && pref().on && !pref().celeb; }
  window.XRSZen = {
    quietCelebrations: quietCelebrations,
    refresh: apply,
    _test: {
      zenTrack: function () { return zt ? { scene: zt.scene, seconds: ztSeconds(zt), running: !!zt.runStart, sent: zt.sent, id: zt.id } : null; },
      info: function () {
        return {
          session: !!amb.session,
          needsGesture: !!amb.needsGesture,
          desired: amb.desired,
          ctxState: amb.ctx ? amb.ctx.state : null,
          hasEl: !!amb.el,
          elPaused: amb.el ? !!amb.el.paused : null,
          playing: ambIsLive(),
          fallbackOnly: !!amb.fallbackOnly,
          track: dock ? dock.getAttribute('data-amb-track') : null,
          gestureArmed: !!ambGestureBound,
          btnPressed: ambBtn ? ambBtn.getAttribute('aria-pressed') : null,
          hintHidden: ambBtn && ambBtn.querySelector('.cz-hint') ? !!ambBtn.querySelector('.cz-hint').hidden : null
        };
      },
      suspend: function () {
        var jobs = [];
        if (amb.cur) { try { amb.cur.src.stop(); } catch (e) {} amb.cur = null; }
        if (amb.ctx && amb.ctx.state === 'running' && amb.ctx.suspend) jobs.push(amb.ctx.suspend());
        if (amb.el && !amb.el.paused) { try { amb.el.pause(); } catch (e2) {} }
        return Promise.all(jobs.map(function (p) { return p && p.then ? p : Promise.resolve(); }));
      }
    }
  };
  if (window.XRSHoliday && !XRSHoliday.__zenWrapped) {
    var hMaybe = XRSHoliday.maybeStreak, hConf = XRSHoliday.launchConfetti, hSleigh = XRSHoliday.launchSleigh;
    XRSHoliday.maybeStreak = function () { return quietCelebrations() ? false : hMaybe.apply(this, arguments); };
    XRSHoliday.launchConfetti = function () { if (quietCelebrations()) return; return hConf.apply(this, arguments); };
    XRSHoliday.launchSleigh = function () { if (quietCelebrations()) return; return hSleigh.apply(this, arguments); };
    XRSHoliday.__zenWrapped = true;
  }
  if (window.XRS && XRS.on) XRS.on(apply);
  apply();

})();
})();
