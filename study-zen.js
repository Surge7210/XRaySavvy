/* Study Zen (Background / cabin / ambiance / Hide all tabs). Shared by index.html and upload.html so the choice cannot drift.
   Live for every signed-in (registered) user; signed-out visitors see the Background teaser. Stored as xrs_bg + localStorage (see flags in the IIFE). */
(function () {
  if (document.getElementById("study-zen-css")) return;
  var st = document.createElement("style"); st.id = "study-zen-css"; st.textContent = "  /* ---- Cozy background trial: owner account only. Inert unless JS adds body.cozy-on after the owner check. ---- */\n  #cozy-scene { position:fixed; inset:0; z-index:0; pointer-events:none; background:#0b0d10; display:none; }\n  body.cozy-on #cozy-scene { display:block; }\n  #cozy-scene .cz-cabin, #cozy-scene .cz-rainy { position:absolute; inset:0; display:none; }\n  #cozy-scene.sc-cabin .cz-cabin, #cozy-scene.sc-rainy .cz-rainy { display:block; }\n  /* Penthouse View (owner-only preview): Penthouse Lounge, Sunset / Night layers stacked; the inactive one fades out. */\n  #cozy-scene .cz-penthouse { position:absolute; inset:0; display:none; }\n  #cozy-scene.sc-penthouse .cz-penthouse { display:block; }\n  #cozy-scene.sc-penthouse { --cabin-pos:50% 50%; }\n  #cozy-scene .cz-ph-layer { position:absolute; inset:0; opacity:1; transition:opacity .6s ease; }\n  #cozy-scene .cz-penthouse picture { display:contents; }\n  #cozy-scene .cz-penthouse.tod-night .cz-ph-sunset, #cozy-scene .cz-penthouse.tod-sunset .cz-ph-night { opacity:0; }\n  #cozy-scene .cz-ph-ov { position:absolute; inset:0; transition:opacity .6s ease; background:linear-gradient(180deg, rgba(6,8,12,.52) 0%, rgba(6,8,12,.18) 14%, transparent 28%), radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0) 46%, rgba(0,0,0,.36) 100%); }\n  #cozy-scene .cz-ph-ov-sunset { background:linear-gradient(180deg, rgba(6,8,12,.64) 0%, rgba(6,8,12,.30) 16%, rgba(6,8,12,.08) 30%, transparent 40%), radial-gradient(ellipse at 50% 50%, rgba(6,8,12,.26) 0%, rgba(6,8,12,.26) 40%, rgba(6,8,12,.50) 100%); }\n  #cozy-scene .cz-penthouse.tod-night .cz-ph-ov-sunset, #cozy-scene .cz-penthouse.tod-sunset .cz-ph-ov { opacity:0; }\n  #cozy-scene .cz-penthouse.tod-night .cz-ph-ov, #cozy-scene .cz-penthouse.tod-sunset .cz-ph-ov-sunset { opacity:1; }\n  @media (prefers-reduced-motion: reduce) { #cozy-scene .cz-ph-layer, #cozy-scene .cz-ph-ov, #cozy-scene .cz-ph-ov-sunset { transition:none; } }\n  /* Penthouse Sunset / Night pill: top-left under the header, clear of the quiz card and the bottom dock. */\n  #cozy-ph-tod { position:fixed; left:max(10px, env(safe-area-inset-left)); z-index:55; display:flex; gap:2px; padding:3px; border-radius:999px; background:rgba(10,14,22,.66); border:1px solid rgba(230,236,245,.30); -webkit-backdrop-filter:blur(10px); backdrop-filter:blur(10px); box-shadow:0 6px 18px rgba(0,0,0,.32); }\n  #cozy-ph-tod[hidden] { display:none !important; }\n  #cozy-dock #cozy-ph-tod { position:static; align-self:flex-end; }\n  #cozy-ph-tod button { display:inline-flex; align-items:center; gap:4px; min-height:38px; min-width:44px; padding:0 0.7rem; border:0; border-radius:999px; background:transparent; color:#d6dde4; font:inherit; font-size:0.78rem; font-weight:700; cursor:pointer; -webkit-tap-highlight-color:transparent; touch-action:manipulation; }\n  #cozy-ph-tod button[aria-pressed=\"true\"] { background:rgba(255,255,255,.16); color:#fff; box-shadow:inset 0 0 0 1px rgba(255,255,255,.22); }\n  #cozy-ph-tod button:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }\n  #cozy-scene { --cabin-pos:4% 50%; }\n  #cozy-scene.sc-rainy { --cabin-pos:50% 38%; }\n  #cozy-scene video, #cozy-scene .cz-poster { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; object-position:var(--cabin-pos, 4% 50%); background:#0b0d10; }\n  #cozy-scene .cz-cabin picture, #cozy-scene .cz-rainy picture { display:contents; }\n  #cozy-scene .cz-poster { opacity:1; }\n  #cozy-scene.still video { opacity:0; visibility:hidden; }\n  #cozy-scene .cz-vid { opacity:0; transition:opacity .35s ease; }\n  #cozy-scene:not(.still) .cz-vid.on { opacity:1; }\n  #cozy-scene .cz-cabin-ov { position:absolute; inset:0; background:linear-gradient(180deg, rgba(6,8,12,.50) 0%, rgba(6,8,12,.16) 14%, transparent 28%), radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0) 46%, rgba(0,0,0,.34) 100%); }\n  #cozy-scene .cz-photo { position:absolute; inset:0; background-color:#0b0d10; background-repeat:no-repeat; background-position:center; background-size:cover; }\n  #cozy-scene .cz-photo::after { content:\"\"; position:absolute; inset:0; background:linear-gradient(180deg, rgba(6,8,12,.42) 0%, rgba(6,8,12,.12) 16%, rgba(6,8,12,0) 28%), radial-gradient(ellipse at 50% 42%, rgba(0,0,0,0) 42%, rgba(0,0,0,.32) 100%); }\n  #cozy-scene .cz-rain { position:absolute; inset:0; overflow:hidden; }\n  #cozy-scene .cz-rain span { position:absolute; top:-30px; width:1.25px; height:22px; background:linear-gradient(180deg, transparent, rgba(230,238,248,.15), rgba(230,238,248,.7)); border-radius:1px; animation:czRain 1.35s linear infinite; will-change:transform; }\n  #cozy-scene.still .cz-rain { display:none; }\n  @keyframes czRain { from { transform:translate3d(0,-20px,0); } to { transform:translate3d(6px,110vh,0); } }\n  @media (prefers-reduced-motion: reduce) {\n    #cozy-scene .cz-rain { display:none; }\n    #cozy-scene video { opacity:0; visibility:hidden; }\n  }\n  /* Clear glass (build 20261211a): no frosted blur, lighter tint on the cards and answer buttons/inputs, same for Winter Cabin and Castle. */\n  body.cozy-on { background:#0b0d10; --cz-frac:0.65; --cz-q:0.88rem; --cz-opt:0.82rem; --cz-label:0.75rem; --cz-panel:0.20; --cz-optbg:0.34; --cz-blur:0px; --cz-sat:1.2; --cz-bri:1; }\n  body.cozy-on.cz-s80 { --cz-frac:0.80; --cz-q:0.95rem; --cz-opt:0.88rem; --cz-label:0.78rem; }\n  body.cozy-on.cz-s50 { --cz-frac:0.50; --cz-q:0.8rem; --cz-opt:0.75rem; --cz-label:0.72rem; }\n  body.cozy-on.cz-f-light { --cz-panel:0.52; --cz-optbg:0.72; --cz-blur:10px; --cz-sat:1.12; --cz-bri:0.90; }\n  body.cozy-on.cz-f-medium { --cz-panel:0.44; --cz-optbg:0.64; --cz-blur:8px; --cz-sat:1.16; --cz-bri:0.92; }\n  body.cozy-on header, body.cozy-on main { position:relative; z-index:1; }\n  body.cozy-on header { background:linear-gradient(180deg, rgba(8,10,16,.72), rgba(8,10,16,.18)); border-bottom-color:transparent; }\n  body.cozy-on header h1, body.cozy-on #quiz-mode-bar { text-shadow:0 1px 3px rgba(0,0,0,.75); }\n  body.cozy-on .cz-view { display:flex; flex-direction:column; align-items:center; justify-content:safe center; min-height:var(--cz-h, 60vh); }\n  body.cozy-on .cz-view > .hidden { display:none; }\n  body.cozy-on .cz-card { width:min(calc(100vw * var(--cz-frac)), calc(100vw - 78px), 760px); max-width:100%; transition:width .28s ease; }\n  body.cozy-on .cz-view { --card:rgba(10,16,26,var(--cz-optbg)); --border:rgba(210,222,236,.30); }\n  body.cozy-on .cz-view .quiz-box { background:linear-gradient(180deg, rgba(255,255,255,.07), rgba(255,255,255,.015)), rgba(10,14,22,var(--cz-panel)); border:1px solid rgba(230,236,245,.32); border-radius:16px; padding:1rem 0.95rem; box-shadow:0 18px 40px rgba(0,0,0,.38), inset 0 1px 0 rgba(255,255,255,.08); -webkit-backdrop-filter:blur(var(--cz-blur)) saturate(var(--cz-sat)) brightness(var(--cz-bri)); backdrop-filter:blur(var(--cz-blur)) saturate(var(--cz-sat)) brightness(var(--cz-bri)); }\n  body.cozy-on .cz-view #focus-panel { border-color:rgba(230,236,245,.32); -webkit-backdrop-filter:blur(var(--cz-blur)); backdrop-filter:blur(var(--cz-blur)); }\n  /* Sharp text over bright scene areas (moon, snow, castle windows) on every Study Zen scene. */\n  body.cozy-on .cz-view .quiz-question, body.cozy-on .cz-view #fpn-cur, body.cozy-on .cz-view .fpn-row { text-shadow:0 1px 2px rgba(0,0,0,.92), 0 0 12px rgba(0,0,0,.55); }\n  body.cozy-on .cz-view .quiz-label, body.cozy-on .cz-view #progress, body.cozy-on .cz-view #fpn-ov, body.cozy-on .cz-view #focus-panel { text-shadow:0 1px 2px rgba(0,0,0,.9), 0 0 8px rgba(0,0,0,.5); }\n  body.cozy-on .cz-view .quiz-answer, body.cozy-on .cz-view #qBody textarea, body.cozy-on .cz-view #qBody input[type=text] { border-color:rgba(230,236,245,.34); text-shadow:0 1px 2px rgba(0,0,0,.85); }\n  body.cozy-on .cz-view #qBody input[type=text], body.cozy-on .cz-view #qBody textarea { background:var(--card); }\n  body.cozy-on .cz-view .quiz-answer::placeholder, body.cozy-on .cz-view #qBody textarea::placeholder, body.cozy-on .cz-view #qBody input::placeholder { color:#c9d3dc; opacity:1; }\n  body.cozy-on .cz-view #mc-options button, body.cozy-on .cz-view .fmc-opt, body.cozy-on .cz-view .mc-opt { text-shadow:0 1px 2px rgba(0,0,0,.85); }\n  body.cozy-on .cz-view .quiz-question { font-size:var(--cz-q); color:#f3f5f7; text-shadow:0 1px 3px rgba(0,0,0,.7); }\n  body.cozy-on .cz-view .quiz-label { font-size:var(--cz-label); color:#d6dde4; text-shadow:0 1px 2px rgba(0,0,0,.7); }\n  body.cozy-on .cz-view #mc-options button, body.cozy-on .cz-view .fmc-opt { font-size:var(--cz-opt) !important; padding:0.6rem 0.8rem !important; min-height:44px; text-shadow:0 1px 2px rgba(0,0,0,.6); }\n  body.cozy-on .cz-view .quiz-actions button { min-height:44px; }\n  body.cozy-on .cz-view #progress { color:#c3ccd5 !important; text-shadow:0 1px 2px rgba(0,0,0,.7); }\n  /* Old one-row dock styles (kept, unused while COZY_DOCK_V2 is true): */\n  #cozy-dock:not(.v2) { position:fixed; right:max(10px, env(safe-area-inset-right)); bottom:calc(70px + env(safe-area-inset-bottom)); z-index:60; display:flex; gap:8px; align-items:center; }\n  #cozy-dock[hidden] { display:none !important; }\n  #cozy-pill, #cozy-amb { min-height:40px; padding:0 0.85rem; border-radius:999px; border:1px solid rgba(230,236,245,.35); background:rgba(10,14,22,.62); color:#e7e9ea; font:inherit; font-size:0.82rem; font-weight:600; cursor:pointer; -webkit-backdrop-filter:blur(10px); backdrop-filter:blur(10px); }\n  #cozy-amb[hidden] { display:none; }\n  #cozy-pill[aria-pressed=\"false\"], #cozy-amb[aria-pressed=\"false\"] { color:var(--muted); }\n  #cozy-amb[aria-pressed=\"true\"] { border-color:var(--accent); color:#fff; }\n  /* Dock v2 (from preview-cozy3): row 1 = Ambiance On/Off + volume, row 2 = Cozy settings + Hide all tabs. */\n  #cozy-dock.v2 { position:fixed; right:max(10px, env(safe-area-inset-right)); bottom:calc(72px + env(safe-area-inset-bottom)); z-index:60; display:flex; flex-direction:column; align-items:flex-end; gap:6px; }\n  #cozy-dock.v2 .cz-drow { display:flex; align-items:center; gap:8px; }\n  #cozy-dock.v2 .cz-drow[hidden] { display:none; }\n  #cozy-dock.v2 .cz-drow-amb { padding:0 0.55rem 0 0; border-radius:999px; background:rgba(10,14,22,.62); border:1px solid rgba(230,236,245,.18); -webkit-backdrop-filter:blur(10px); backdrop-filter:blur(10px); }\n  #cozy-dock.v2 #cozy-amb { display:inline-flex; align-items:center; gap:0.36rem; min-height:44px; min-width:44px; padding:0 0.8rem 0 0.62rem; border:1.5px solid rgba(180,198,220,.42); background:transparent; color:#c9d4de; font-size:0.78rem; font-weight:700; white-space:nowrap; -webkit-tap-highlight-color:transparent; touch-action:manipulation; }\n  #cozy-dock.v2 #cozy-amb[aria-pressed=\"true\"] { background:var(--accent); border-color:var(--accent); color:#fff; }\n  #cozy-dock.v2 #cozy-amb svg { display:block; flex:0 0 auto; }\n  #cozy-dock.v2 #cozy-amb .cz-hint { font-size:0.62rem; font-weight:600; opacity:.9; }\n  #cozy-dock.v2 #cozy-amb .cz-hint[hidden] { display:none; }\n  #cozy-dock.v2 #cozy-vol-d { width:96px; height:44px; margin:0; accent-color:var(--accent); background:transparent; }\n  #cozy-dock.v2 .cz-drow-amb.is-off #cozy-vol-d { opacity:0.42; }\n  #cozy-dock.v2 #cozy-pill, #cozy-dock.v2 #cozy-focus { min-height:44px; white-space:nowrap; }\n  #cozy-dock.v2 .cz-drow-main { flex-wrap:nowrap; }\n  #cozy-dock.v2 #cozy-pill { display:inline-flex; align-items:center; gap:0.28rem; padding:0 0.7rem; font-size:0.8rem; font-weight:700; }\n  #cozy-dock.v2 #cozy-pill .cz-onmark { font-weight:800; }\n  #cozy-focus { display:inline-flex; align-items:center; gap:0.4rem; min-height:44px; padding:0 0.75rem 0 0.6rem; border-radius:999px; border:1px solid rgba(230,236,245,.35); background:rgba(10,14,22,.72); color:#e7e9ea; font:inherit; font-size:0.8rem; font-weight:700; white-space:nowrap; cursor:pointer; -webkit-backdrop-filter:blur(12px); backdrop-filter:blur(12px); box-shadow:0 6px 18px rgba(0,0,0,.32); -webkit-tap-highlight-color:transparent; touch-action:manipulation; }\n  #cozy-focus svg { display:block; flex:0 0 auto; }\n  #cozy-focus:focus-visible, #cozy-amb:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }\n  /* Focus mode (\"Hide all tabs\"): owner only, only while the cozy scene is showing. Background + quiz card stay. */\n  body.cozy-on.cz-focus header, body.cozy-on.cz-focus #ref-controls, body.cozy-on.cz-focus #quiz-mode-bar, body.cozy-on.cz-focus .bottom-tabs { display:none !important; }\n  body.cozy-on.cz-focus #cozy-dock.v2 { bottom:calc(12px + env(safe-area-inset-bottom)); }\n  body.cozy-on.cz-focus #cozy-dock.v2 .cz-drow-amb, body.cozy-on.cz-focus #cozy-dock.v2 #cozy-pill, body.cozy-on.cz-focus #cozy-panel { display:none !important; }\n  body.cozy-on.cz-focus #cozy-focus { opacity:.82; }\n  body.cozy-on.cz-focus #cozy-focus:hover, body.cozy-on.cz-focus #cozy-focus:active, body.cozy-on.cz-focus #cozy-focus:focus-visible { opacity:1; }\n  #cozy-panel .cz-vol { display:flex; align-items:center; gap:0.6rem; }\n  #cozy-panel .cz-vol input[type=range] { flex:1; min-width:0; height:40px; accent-color:var(--accent); }\n  #cozy-panel .cz-note { color:#aab6c2; font-size:0.72rem; line-height:1.35; margin-top:0.35rem; }\n  #cozy-panel { position:fixed; right:max(10px, env(safe-area-inset-right)); bottom:calc(172px + env(safe-area-inset-bottom)); z-index:61; width:min(300px, calc(100vw - 20px)); padding:0.75rem; border-radius:14px; border:1px solid rgba(230,236,245,.3); background:rgba(14,19,27,.94); color:#e7e9ea; box-shadow:0 14px 34px rgba(0,0,0,.5); -webkit-backdrop-filter:blur(14px); backdrop-filter:blur(14px); font-size:0.82rem; }\n  #cozy-panel { max-height:calc(100vh - 244px); overflow-y:auto; overscroll-behavior:contain; }\n  #cozy-panel[hidden] { display:none; }\n  #cozy-panel .cz-row { margin:0 0 0.6rem; }\n  #cozy-panel .cz-row:last-child { margin-bottom:0; }\n  #cozy-panel .cz-lab { color:#aab6c2; font-size:0.72rem; font-weight:700; letter-spacing:.04em; text-transform:uppercase; margin-bottom:0.3rem; }\n  #cozy-panel .cz-seg { display:flex; gap:0.35rem; }\n  #cozy-panel .cz-seg button { flex:1; min-height:44px; min-width:44px; padding:0 0.4rem; border-radius:10px; border:1px solid var(--border); background:#1a2332; color:#e7e9ea; font:inherit; font-size:0.8rem; font-weight:600; cursor:pointer; line-height:1.15; }\n  #cozy-panel .cz-seg button[aria-pressed=\"true\"] { background:var(--accent); border-color:var(--accent); color:#fff; }\n  #cozy-panel.cz-off .cz-dep { opacity:0.45; pointer-events:none; }\n  /* Background chooser (opt-in): small button in the quiz mode bar + two-option menu. Present only for eligible accounts. */\n  #cozy-bg { flex:0 0 auto; min-height:44px; padding:0 0.7rem; border-radius:999px; border:1px solid rgba(230,236,245,.35); background:rgba(10,14,22,.62); color:#e7e9ea; font:inherit; font-size:0.8rem; font-weight:600; white-space:nowrap; cursor:pointer; -webkit-tap-highlight-color:transparent; touch-action:manipulation; -webkit-backdrop-filter:blur(10px); backdrop-filter:blur(10px); }\n  #cozy-bg:focus-visible, #cozy-bgmenu button:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }\n  #quiz-mode-bar #quiz-back { flex:0 1 auto; white-space:nowrap; }\n  #quiz-mode-bar #quiz-mode-name { flex:0 1 auto; white-space:nowrap; }\n  #cozy-bgmenu { position:fixed; z-index:70; width:min(240px, calc(100vw - 16px)); padding:6px; border-radius:14px; border:1px solid rgba(230,236,245,.3); background:rgba(14,19,27,.96); box-shadow:0 14px 34px rgba(0,0,0,.5); -webkit-backdrop-filter:blur(14px); backdrop-filter:blur(14px); display:flex; flex-direction:column; gap:4px; }\n  #cozy-bgmenu[hidden] { display:none; }\n  #cozy-bgmenu button { min-height:44px; border-radius:10px; border:1px solid var(--border); background:#1a2332; color:#e7e9ea; font:inherit; font-size:0.9rem; font-weight:600; text-align:left; padding:0 0.8rem; cursor:pointer; }\n  #cozy-bgmenu button[aria-checked=\"true\"] { background:var(--accent); border-color:var(--accent); color:#fff; }\n  #cozy-bgmenu button.cz-locked { display:flex; flex-direction:column; align-items:flex-start; justify-content:center; gap:0.12rem; min-height:52px; padding:0.4rem 0.75rem; background:rgba(26,35,50,.7); color:#d5dde4; }\n  #cozy-bgmenu button.cz-locked .cz-lockrow { display:inline-flex; align-items:center; gap:0.4rem; font-weight:700; }\n  #cozy-bgmenu button.cz-locked .cz-lockrow svg { flex:0 0 auto; display:block; }\n  #cozy-bgmenu button.cz-locked .cz-locksub { font-size:0.72rem; font-weight:650; color:var(--muted); }\n  #cozy-bgmenu.cz-teaser { width:min(332px, calc(100vw - 16px)); }\n  #cozy-bgmenu .cz-locknote { margin:2px 6px 6px; font-size:0.72rem; line-height:1.35; color:var(--muted); }\n  #cozy-bgmenu .cz-locknote .cz-locksignup { color:var(--accent); font-weight:650; text-decoration:underline; text-underline-offset:2px; cursor:pointer; }\n  #cozy-bgmenu .cz-locknote .cz-locksignup:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }\n  #xrs-sheet .cz-zen-note { margin:0 0 0.75rem; font-size:0.88rem; line-height:1.4; color:var(--muted); }\n  #zen-teaser-banner { position:relative; z-index:5; margin:0; padding:0.35rem 0.85rem; font-size:0.75rem; line-height:1.3; color:#aab6c2; background:rgba(29,155,240,.12); border-bottom:1px solid rgba(29,155,240,.28); text-align:center; }\n\n  /* Upload & Quiz page: no bottom tab bar, dock sits just above the home indicator. */\n  body.cz-no-btabs #cozy-dock.v2 { bottom:calc(12px + env(safe-area-inset-bottom)); }\n  body.cz-no-btabs #cozy-panel { bottom:calc(120px + env(safe-area-inset-bottom)); max-height:calc(100vh - 180px); }\n  body.cozy-on.cz-focus #qModebar, body.cozy-on.cz-focus .modebar { display:none !important; }\n  body.cozy-on #qModebar, body.cozy-on .modebar { text-shadow:0 1px 3px rgba(0,0,0,.75); }\n  #qModebar { flex-wrap:wrap; align-items:center; }\n  #qModebar #cozy-bg { flex:0 0 auto; }\n  body.cozy-on .cz-view .mc-opt { font-size:var(--cz-opt) !important; padding:0.6rem 0.8rem !important; min-height:44px; text-shadow:0 1px 2px rgba(0,0,0,.6); }\n\n  /* Castle: centered and sized like the Winter Cabin card (build 20261211b; the old below-the-castle pin and its compact sizes are gone). Clear-glass tint from 20261211a kept. */\n  body.cozy-on.cz-rainy.cz-f-light { --cz-panel:0.22; --cz-optbg:0.52; --cz-blur:5px; }\n  body.cozy-on.cz-rainy.cz-f-medium { --cz-panel:0.2; --cz-optbg:0.5; --cz-blur:4px; }\n  body.cozy-on.cz-rainy .cz-view .quiz-question { text-shadow:0 1px 2px rgba(0,0,0,.92), 0 0 12px rgba(0,0,0,.55); }\n  body.cozy-on.cz-rainy .cz-view .quiz-label, body.cozy-on.cz-rainy .cz-view #progress { text-shadow:0 1px 2px rgba(0,0,0,.9), 0 0 8px rgba(0,0,0,.5); }\n  body.cozy-on.cz-rainy .cz-view #mc-options button, body.cozy-on.cz-rainy .cz-view .fmc-opt, body.cozy-on.cz-rainy .cz-view .mc-opt { background:rgba(8,12,20,var(--cz-optbg)); text-shadow:0 1px 2px rgba(0,0,0,.85); }\n  #cozy-panel .cz-suggest { display:block; width:100%; margin:-0.25rem 0 0; padding:0.3rem 0; background:none; border:0; color:#8fc9ff; font:inherit; font-size:0.8rem; font-weight:600; text-align:left; cursor:pointer; text-decoration:underline; text-underline-offset:2px; }\n  #cozy-panel .cz-suggest:focus-visible { outline:2px solid #8fc9ff; outline-offset:2px; border-radius:4px; }\n\n  /* ---- 90s Bedroom CRT TV Room (owner-only preview): watch-only scene, no quiz cards. ---- */\n  #cozy-scene .cz-retro { position:absolute; inset:0; display:none; }\n  #cozy-scene.sc-retro .cz-retro { display:block; }\n  #cozy-scene.sc-retro { --cabin-pos:50% 50%; }\n  #cozy-scene .cz-retro picture { display:contents; }\n  #cozy-scene .cz-retro-ov { position:absolute; inset:0; background:linear-gradient(180deg, rgba(6,8,12,.56) 0%, rgba(6,8,12,.20) 14%, transparent 28%), radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0) 50%, rgba(0,0,0,.34) 100%); }\n  /* Watch-only: hide the quiz / study cards while the 90s Bedroom is on screen (both pages). Other scenes never get cozy-retro-tv. */\n  body.cozy-on.cozy-retro-tv #mc-view > .quiz-box, body.cozy-on.cozy-retro-tv #focus-quiz, body.cozy-on.cozy-retro-tv #focus-done, body.cozy-on.cozy-retro-tv #nr-prompt, body.cozy-on.cozy-retro-tv #screen-quiz > .quiz-box { display:none !important; }\n  body.cozy-on.cozy-retro-tv main, body.cozy-on.cozy-retro-tv #mc-view, body.cozy-on.cozy-retro-tv #quiz-view, body.cozy-on.cozy-retro-tv #screen-quiz { pointer-events:none; }\n  body.cozy-on.cozy-retro-tv #screen-quiz #qModebar, body.cozy-on.cozy-retro-tv #screen-quiz #qModebar * { pointer-events:auto; }\n  /* Stage = the displayed 720x1280 background rectangle (same cover geometry), so % positions match the picture. */\n  #cozy-retro-stage { position:absolute; left:0; top:0; width:704px; height:1280px; pointer-events:none; z-index:1; }\n  #cozy-retro-tv { position:absolute; left:30.2557%; top:30.3125%; width:37.7841%; height:15.7813%; border-radius:8% / 10%; overflow:hidden; background:#0a0c0f; pointer-events:none; box-shadow:0 0 14px rgba(120,170,255,.10); transition:box-shadow .4s ease; }\n  #cozy-retro-tv.on { box-shadow:0 0 18px rgba(140,190,255,.34), 0 0 40px rgba(110,160,255,.16); }\n  #cozy-retro-tv .rr-media { position:absolute; inset:0; overflow:hidden; background:#000; }\n  #cozy-retro-tv .rr-media iframe, #cozy-retro-tv .rr-media video, #cozy-retro-tv .rr-media canvas { position:absolute; inset:0; width:100%; height:100%; border:0; display:block; background:#000; object-fit:contain; }\n  /* Pasted videos fill the CRT screen edge to edge (cover): direct videos crop via object-fit; 16:9 embeds are scaled up and centered inside the overflow:hidden screen. */\n  #cozy-retro-tv .rr-media video { object-fit:cover; object-position:50% 50%; }\n  #cozy-retro-tv .rr-media iframe { inset:auto; top:0; bottom:auto; left:50%; width:auto; height:100%; aspect-ratio:16 / 9; min-width:100%; transform:translateX(-50%); }\n  #cozy-retro-tv .rr-msg { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4px; padding:4px 6px; text-align:center; color:#cfe3ff; font:600 9px/1.25 -apple-system, system-ui, sans-serif; background:radial-gradient(ellipse at 50% 50%, #14203a, #070a12); }\n  #cozy-retro-tv .rr-msg a { color:#9fd0ff; pointer-events:auto; position:relative; z-index:3; }\n  #cozy-retro-tv .rr-glass { position:absolute; inset:0; pointer-events:none; z-index:2; border-radius:inherit; background:repeating-linear-gradient(180deg, rgba(0,0,0,.20) 0px, rgba(0,0,0,.20) 1px, rgba(0,0,0,0) 1px, rgba(0,0,0,0) 3px), radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 58%, rgba(0,0,0,.42) 100%), linear-gradient(125deg, rgba(255,255,255,.13) 0%, rgba(255,255,255,.04) 22%, rgba(255,255,255,0) 40%); box-shadow:inset 0 0 10px rgba(0,0,0,.75); }\n  #cozy-retro-tv .rr-glass::after { content:\"\"; position:absolute; left:9%; top:5%; width:34%; height:22%; border-radius:50%; background:radial-gradient(ellipse at 40% 40%, rgba(255,255,255,.16), rgba(255,255,255,0) 70%); transform:rotate(-12deg); }\n  #cozy-retro-tv .rr-off { position:absolute; inset:0; z-index:4; pointer-events:none; opacity:0; background:radial-gradient(ellipse at 50% 48%, #1b1f25 0%, #12151a 60%, #0a0c0f 100%); }\n  #cozy-retro-tv.off .rr-off { opacity:1; }\n  #cozy-retro-tv.poweroff .rr-off { animation:rrPowerOff .42s ease-out forwards; }\n  #cozy-retro-tv.poweron .rr-media { animation:rrPowerOn .38s ease-out; }\n  @keyframes rrPowerOff { 0% { opacity:0; } 35% { opacity:1; background:radial-gradient(ellipse at 50% 50%, #f4f8ff 0%, #9fb6d8 6%, #1b1f25 14%, #0a0c0f 100%); } 70% { background:radial-gradient(ellipse at 50% 50%, #cdd9ea 0%, #2a3038 3%, #14171c 8%, #0a0c0f 100%); } 100% { opacity:1; background:radial-gradient(ellipse at 50% 48%, #1b1f25 0%, #12151a 60%, #0a0c0f 100%); } }\n  @keyframes rrPowerOn { 0% { opacity:0; transform:scaleY(.02); filter:brightness(3); } 45% { opacity:1; transform:scaleY(.06); filter:brightness(2.2); } 100% { opacity:1; transform:scaleY(1); filter:none; } }\n  #cozy-retro-tv .rr-tap { position:absolute; inset:0; z-index:5; pointer-events:auto; background:transparent; border:0; padding:0; margin:0; cursor:pointer; -webkit-tap-highlight-color:transparent; touch-action:manipulation; }\n  #cozy-retro-tv .rr-tap:focus-visible { outline:2px solid #9fd0ff; outline-offset:-2px; }\n  #cozy-retro-tv.zoom .rr-tap { display:none; }\n  #cozy-retro-tv.zoom { position:fixed; left:var(--rr-zl); top:var(--rr-zt); width:var(--rr-zw); height:var(--rr-zh); border-radius:14px; z-index:72; pointer-events:auto; box-shadow:0 24px 70px rgba(0,0,0,.75), 0 0 0 3px #1a1d22, 0 0 0 5px rgba(220,228,240,.22), 0 0 40px rgba(140,190,255,.25); }\n  #cozy-retro-tv.zoom .rr-media iframe, #cozy-retro-tv.zoom .rr-media video { pointer-events:auto; }\n  #cozy-retro-tv.zoom .rr-msg { font-size:15px; }\n  body.rr-zoomed #cozy-scene { z-index:72; }\n  #rr-zoom-bg { position:fixed; inset:0; z-index:71; background:rgba(4,6,10,.82); -webkit-backdrop-filter:blur(6px); backdrop-filter:blur(6px); }\n  #rr-zoom-bg[hidden], #rr-zoom-bar[hidden] { display:none !important; }\n  #rr-zoom-bar { position:fixed; z-index:73; left:50%; transform:translateX(-50%); display:flex; gap:8px; align-items:center; }\n  #rr-zoom-bar button { min-height:44px; padding:0 1rem; border-radius:999px; border:1px solid rgba(230,236,245,.35); background:rgba(10,14,22,.86); color:#eef2f6; font:inherit; font-size:0.86rem; font-weight:700; cursor:pointer; -webkit-tap-highlight-color:transparent; }\n  /* TV button in the dock (only while the 90s Bedroom is on screen) */\n  #cozy-tv-btn { display:inline-flex; align-items:center; gap:0.36rem; min-height:44px; padding:0 0.8rem; border-radius:999px; border:1px solid rgba(230,236,245,.35); background:rgba(10,14,22,.72); color:#e7e9ea; font:inherit; font-size:0.8rem; font-weight:700; white-space:nowrap; cursor:pointer; -webkit-backdrop-filter:blur(12px); backdrop-filter:blur(12px); box-shadow:0 6px 18px rgba(0,0,0,.32); -webkit-tap-highlight-color:transparent; touch-action:manipulation; }\n  #cozy-tv-btn[hidden] { display:none !important; }\n  #cozy-tv-btn[aria-expanded=\"true\"] { border-color:var(--accent); color:#fff; }\n  #cozy-tv-btn:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }\n  /* TV Remote bottom sheet */\n  #cozy-tv-remote { position:fixed; left:50%; transform:translateX(-50%); bottom:calc(70px + env(safe-area-inset-bottom)); z-index:74; width:min(420px, calc(100vw - 16px)); max-height:min(64vh, 560px); overflow-y:auto; overscroll-behavior:contain; padding:0.8rem 0.85rem 0.9rem; border-radius:18px; border:1px solid rgba(230,236,245,.28); background:rgba(14,19,27,.96); color:#e7e9ea; box-shadow:0 18px 44px rgba(0,0,0,.6); -webkit-backdrop-filter:blur(16px); backdrop-filter:blur(16px); font-size:0.84rem; }\n  body.cz-no-btabs #cozy-tv-remote { bottom:calc(12px + env(safe-area-inset-bottom)); }\n  body.cozy-on.cz-focus #cozy-tv-remote { bottom:calc(66px + env(safe-area-inset-bottom)); }\n  #cozy-tv-remote[hidden] { display:none !important; }\n  #cozy-tv-remote .rr-head { display:flex; align-items:center; justify-content:space-between; margin-bottom:0.55rem; }\n  #cozy-tv-remote .rr-title { font-weight:800; font-size:0.95rem; letter-spacing:.01em; }\n  #cozy-tv-remote .rr-x { min-width:40px; min-height:40px; border-radius:999px; border:1px solid rgba(230,236,245,.25); background:rgba(255,255,255,.06); color:#e7e9ea; font:inherit; font-size:1rem; cursor:pointer; }\n  #cozy-tv-remote .rr-lab { color:#aab6c2; font-size:0.7rem; font-weight:700; letter-spacing:.05em; text-transform:uppercase; margin:0.7rem 0 0.35rem; }\n  #cozy-tv-remote .rr-urlrow { display:flex; gap:6px; }\n  #cozy-tv-remote input[type=url] { flex:1 1 auto; min-width:0; min-height:44px; padding:0 0.7rem; border-radius:12px; border:1px solid rgba(230,236,245,.28); background:rgba(6,9,14,.8); color:#f3f5f7; font:inherit; font-size:16px; }\n  #cozy-tv-remote .rr-btn { min-height:44px; padding:0 0.8rem; border-radius:12px; border:1px solid rgba(230,236,245,.28); background:rgba(255,255,255,.07); color:#e7e9ea; font:inherit; font-size:0.82rem; font-weight:700; cursor:pointer; white-space:nowrap; -webkit-tap-highlight-color:transparent; touch-action:manipulation; }\n  #cozy-tv-remote .rr-btn.primary { background:var(--accent); border-color:var(--accent); color:#fff; }\n  #cozy-tv-remote .rr-btn[aria-pressed=\"true\"] { background:rgba(255,255,255,.18); border-color:rgba(255,255,255,.45); color:#fff; }\n  #cozy-tv-remote .rr-btn:focus-visible, #cozy-tv-remote .rr-x:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }\n  #cozy-tv-remote .rr-grid { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:6px; }\n  #cozy-tv-remote .rr-ch { text-align:left; display:flex; flex-direction:column; gap:2px; padding:0.5rem 0.65rem; line-height:1.2; min-width:0; white-space:normal; overflow:hidden; }\n  #cozy-tv-remote .rr-ch small { white-space:normal; }\n  #cozy-tv-remote .rr-ch small { font-weight:600; color:#aab6c2; font-size:0.68rem; }\n  #cozy-tv-remote .rr-ch[aria-pressed=\"true\"] small { color:#dbe7f5; }\n  #cozy-tv-remote .rr-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }\n  #cozy-tv-remote .rr-row input[type=range] { flex:1 1 120px; min-width:0; height:40px; accent-color:var(--accent); }\n  #cozy-tv-remote .rr-list { display:flex; flex-direction:column; gap:5px; }\n  #cozy-tv-remote .rr-item { display:flex; align-items:center; gap:6px; }\n  #cozy-tv-remote .rr-item .rr-play { flex:1 1 auto; min-width:0; text-align:left; overflow:hidden; text-overflow:ellipsis; }\n  #cozy-tv-remote .rr-item .rr-mini { min-width:44px; padding:0 0.5rem; }\n  #cozy-tv-remote .rr-empty { color:#8e9aa6; font-size:0.78rem; }\n  #cozy-tv-remote .rr-note { color:#aab6c2; font-size:0.72rem; line-height:1.35; margin-top:0.35rem; }\n  #cozy-tv-remote .rr-err { color:#ffb4a8; font-size:0.78rem; margin-top:0.35rem; }\n  #cozy-tv-remote .rr-err[hidden] { display:none; }\n  #cozy-tv-remote .rr- pomo, #cozy-tv-remote .rr-pomo { display:flex; gap:6px; flex-wrap:wrap; }\n  #cozy-tv-remote .rr-pomo[hidden] { display:none; }\n  @media (prefers-reduced-motion: reduce) { #cozy-retro-tv, #cozy-retro-tv.poweroff .rr-off, #cozy-retro-tv.poweron .rr-media { animation:none !important; transition:none !important; } }\n";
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
    v: '20261230a',
    volume: 0.35,          // default slider position (0..1); remembered after the owner changes it
    fadeSeconds: 1.5,      // crossfade when the scene changes (not applied to a track's loop seam)
    tracks: {
      cabin: { ogg: './assets/ambiance-fire6-loop.ogg', mp3: './assets/ambiance-fire6-loop.mp3' },   // campfire + crickets + owl (fire6)
      rainy: { ogg: './assets/amb-castle-dragon-valley.ogg', mp3: './assets/amb-castle-dragon-valley.mp3' },   // 84s CC0 dragon-valley loop; old rainy files kept
      retro: { ogg: './assets/amb-retro-room.ogg', mp3: './assets/amb-retro-room.mp3' }   // 90's TV Room: 18.166667s rain + thunder loop, same length as the background video (thunder follows the window lightning)
    }
  };
  // Still-image choice in the Study Zen menu (Motion: Moving / Still). false = hidden, Moving is always used (the saved
  // still=1 pref is kept but ignored, so turning this back to true restores everyone's saved choice). The automatic still
  // fallbacks keep working either way: iOS Low Power Mode autoplay refusal (stillForced) and prefers-reduced-motion.
  const SHOW_STILL_TOGGLE = false;
  var K = { on: 'xrs-cozy-live-on', scene: 'xrs-cozy-live-scene', size: 'xrs-cozy-live-size', frost: 'xrs-cozy-live-frost', still: 'xrs-cozy-live-still', amb: 'xrs-cozy-live-amb', vol: 'xrs-cozy-live-vol', focus: 'xrs-cozy-live-focus', bg: 'xrs-cozy-live-bg', bgUid: 'xrs-cozy-live-bg-uid', bgDirty: 'xrs-cozy-live-bg-dirty', celeb: 'xrs-cozy-live-celeb', phTod: 'xrs-cozy-live-ph-tod' };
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
  var PENTHOUSE_OWNER_ONLY = true; // Penthouse View (Sunset / Night): true = only the owner account sees it in the Scene picker (students never do)
  var PENTHOUSE_VIDEO_V = '20261229a';   // cache pin for the Penthouse View videos + posters (bump by hand when those files change)
  var RETRO_OWNER_ONLY = true;          // 90s Bedroom CRT TV Room: true = only the owner account sees it in the Scene picker
  var RETRO_VIDEO_V = '20261230a';      // cache pin for the 90s Bedroom video + posters (bump by hand when those files change)
  function canRetro() { return !RETRO_OWNER_ONLY || isZenOwnerAcct(); }   // owner-only gate for the 90s Bedroom scene
  var SHOW_SEE_THROUGH = false;  // false: See-through row hidden and the card is always Clear (stored frost is ignored)
  var COZY_DOCK_V2 = true;       // true: Ambiance On/Off + volume and "Hide all tabs" in the dock; false: old one-row dock
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function isZenOwnerAcct() { return !!(window.XRS && XRS.user && XRS.user.id && XRS.user.id === COZY_OWNER_ID); }
  function canPenthouse() { return !PENTHOUSE_OWNER_ONLY || isZenOwnerAcct(); }   // owner-only gate for the Penthouse View scene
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
  var scene = null, videos = { cabin: null, rainy: null, penthouseSunset: null, penthouseNight: null, retro: null }, phTod = null, pill = null, ambBtn = null, dock = null, panel = null, mo = null, stillForced = false;
  function sceneVid(sc) { return videos[sc] || null; }
  function eachVid(fn) { if (videos.cabin) fn(videos.cabin, 'cabin'); if (videos.rainy) fn(videos.rainy, 'rainy'); if (videos.penthouseSunset) fn(videos.penthouseSunset, 'penthouse', 'sunset'); if (videos.penthouseNight) fn(videos.penthouseNight, 'penthouse', 'night'); if (videos.retro) fn(videos.retro, 'retro'); }
  function phKey(tod) { return tod === 'sunset' ? 'penthouseSunset' : 'penthouseNight'; }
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
      scene: sc === 'rainy' ? 'rainy' : (sc === 'penthouse' && canPenthouse()) ? 'penthouse' : (sc === 'retro' && canRetro()) ? 'retro' : 'cabin',
      tod: get(K.phTod) === 'sunset' ? 'sunset' : 'night',   // Penthouse View time of day (default Night)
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
      '</div>' +
      '<div class="cz-penthouse tod-night">' +
      ['sunset', 'night'].map(function (t) { return '<div class="cz-ph-layer cz-ph-' + t + '"><picture><source type="image/webp"><img class="cz-poster" alt="" width="720" height="1280" decoding="async"></picture>' + vidTag('penthouse') + '</div>'; }).join('') +
      '<div class="cz-ph-ov"></div><div class="cz-ph-ov cz-ph-ov-sunset"></div></div>' +
      '<div class="cz-retro"><picture><source type="image/webp"><img class="cz-poster" alt="" width="704" height="1280" decoding="async"></picture>' + vidTag('retro') + '<div class="cz-retro-ov"></div></div>';
    videos.cabin = scene.querySelector('.cz-cabin .cz-vid');
    videos.rainy = scene.querySelector('.cz-rainy .cz-vid');
    videos.penthouseSunset = scene.querySelector('.cz-ph-sunset .cz-vid');
    videos.penthouseNight = scene.querySelector('.cz-ph-night .cz-vid');
    videos.retro = scene.querySelector('div.cz-retro .cz-vid');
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
    if (p.scene === 'retro') {
      // 90s Bedroom CRT TV Room: poster first; the video only gets its source once motion is wanted.
      var posterT = scene.querySelector('div.cz-retro .cz-poster');   // div: body also gets class cz-retro, so a bare .cz-retro would match the Winter Cabin poster first
      if (posterT && !posterT.getAttribute('src')) {
        scene.querySelector('div.cz-retro source').srcset = './assets/bg-retro-tv-room-rain-poster.webp?v=' + RETRO_VIDEO_V;
        posterT.src = './assets/bg-retro-tv-room-rain-poster.jpg?v=' + RETRO_VIDEO_V;
      }
      // Rainy stacked 90s bedroom loop (704x1280, 18.166667s seamless). The old loop assets/bg-retro-room.mp4 shows the previous room and is not loaded.
      var vT = videos.retro;
      if (!still && vT && !vT.querySelector('source')) {
        var st2 = document.createElement('source'); st2.src = './assets/bg-retro-tv-room-rain.mp4?v=' + RETRO_VIDEO_V; st2.type = 'video/mp4; codecs="avc1.640028"'; vT.appendChild(st2);
        vT.preload = 'auto'; vT.load();
      }
    } else if (p.scene === 'penthouse') {
      // Penthouse View: both posters (so Sunset <-> Night switches never flash), videos only when motion is wanted.
      ['sunset', 'night'].forEach(function (t) {
        var lay = scene.querySelector('.cz-ph-' + t), po = lay.querySelector('.cz-poster');
        if (!po.getAttribute('src')) {
          lay.querySelector('source').srcset = './assets/bg-penthouse-' + t + '-poster.webp?v=' + PENTHOUSE_VIDEO_V;
          po.src = './assets/bg-penthouse-' + t + '-poster.jpg?v=' + PENTHOUSE_VIDEO_V;
        }
        var vP = videos[phKey(t)];
        if (!still && vP && !vP.querySelector('source')) {
          var sp = document.createElement('source'); sp.src = './assets/bg-penthouse-' + t + '.mp4?v=' + PENTHOUSE_VIDEO_V; sp.type = 'video/mp4; codecs="avc1.640028"'; vP.appendChild(sp);
          vP.preload = 'auto'; vP.load();
        }
      });
      var ph = scene.querySelector('.cz-penthouse');
      ph.classList.toggle('tod-sunset', p.tod === 'sunset'); ph.classList.toggle('tod-night', p.tod !== 'sunset');
    } else if (p.scene === 'cabin' && CABIN_VIDEO) {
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
    videos.cabin = videos.rainy = videos.penthouseSunset = videos.penthouseNight = videos.retro = null;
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
    // Castle: no bottom-pinning any more (build 20261211b). The Castle card is centered and sized like the
    // Winter Cabin card, and uses the same toolbar-stable height (--cz-h from stableInner) and dock-room logic.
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
    document.body.classList.remove('cz-s80', 'cz-s65', 'cz-s50', 'cz-f-light', 'cz-f-medium', 'cz-f-clear', 'cz-focus', 'cz-rainy', 'cz-penthouse', 'cz-ph-sunset', 'cz-retro', 'cozy-retro-tv');
    document.body.style.removeProperty('--cz-h');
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
    if (sc === 'retro' && videos.retro && isFinite(videos.retro.currentTime)) { try { var d0 = amb.el.duration; amb.el.currentTime = (isFinite(d0) && d0 > 0) ? videos.retro.currentTime % d0 : videos.retro.currentTime; } catch (e0) {} }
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
        src.connect(g); g.connect(amb.master);
        // 90's TV Room: start the rain/thunder loop at the background video's position so the thunder lands on the window lightning.
        var ambOff = 0;
        if (sc === 'retro' && videos.retro && isFinite(videos.retro.currentTime) && src.buffer && src.buffer.duration > 0) ambOff = videos.retro.currentTime % src.buffer.duration;
        src.start(0, ambOff);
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
    if (!amb.session || !showing || document.hidden || !AMBIANCE.tracks[sc]) { if (amb.desired || amb.el || amb.ctx) ambPause(); return; }   // scenes without a track (Penthouse View, sound pending) stay silent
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
    if (phTod) { phTod.remove(); phTod = null; }
    try { rrLeave(); } catch (eR) {}
    if (rr.btn) { rr.btn.remove(); rr.btn = null; }
    document.body.classList.remove('cozy-retro-tv');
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
        var want = /sc-retro/.test(scene.className) ? videos.retro : /sc-penthouse/.test(scene.className) ? videos[phKey(pref().tod)] : /sc-rainy/.test(scene.className) ? videos.rainy : videos.cabin;
        if (document.body.classList.contains('cozy-on') && want && want.paused && !/still/.test(scene.className)) apply();
      }, { passive: true });
    });
    document.addEventListener('click', function () {
      if (panel && !panel.hidden) { panel.hidden = true; if (pill) pill.setAttribute('aria-expanded', 'false'); }
      if (bgMenu && !bgMenu.hidden) { bgMenu.hidden = true; if (bgBtn) bgBtn.setAttribute('aria-expanded', 'false'); }
      if (rr.remote && !rr.remote.hidden) rrRemoteClose();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && bgMenu && !bgMenu.hidden) { bgMenu.hidden = true; if (bgBtn) { bgBtn.setAttribute('aria-expanded', 'false'); bgBtn.focus(); } } });
  }
  var PH_SUN_SVG = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="9" r="3" fill="currentColor"/><path d="M1.5 13h13" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M8 2.2v1.6M3.6 4.2l1.1 1.1M12.4 4.2l-1.1 1.1" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>';
  var PH_MOON_SVG = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M10.2 1.8a6.2 6.2 0 1 0 4 10.6A5.2 5.2 0 0 1 10.2 1.8z"/></svg>';
  function syncPhTod(p, showing) {   // Sunset / Night pill, only while Penthouse View is on screen for the owner
    var on = !!(showing && p && p.on && p.scene === 'penthouse' && canPenthouse());
    if (!on) { if (phTod) phTod.hidden = true; return; }
    if (!phTod) {
      phTod = document.createElement('div');
      phTod.id = 'cozy-ph-tod'; phTod.setAttribute('role', 'group'); phTod.setAttribute('aria-label', 'Penthouse View time of day');
      phTod.innerHTML = '<button type="button" data-tod="sunset">' + PH_SUN_SVG + 'Sunset</button><button type="button" data-tod="night">' + PH_MOON_SVG + 'Night</button>';
      phTod.addEventListener('click', function (e) {
        e.stopPropagation();
        var t = e.target.closest('button[data-tod]'); if (!t) return;
        var v = t.getAttribute('data-tod');
        if (pref().tod === v) return;
        put(K.phTod, v); apply();
      });
      document.body.appendChild(phTod);
    }
    phTod.hidden = false;
    // index.html: fixed pill, top-left just under the quiz mode bar.
    // upload.html: the quiz view is vertically centered, so a top pill lands on the Background / Switch mode row (or, at 360 wide,
    // on the Upload / My Library row). There the pill sits in the bottom dock instead, as its own row above Ambiance.
    if (uploadQuiz && dock) {
      if (phTod.parentElement !== dock) dock.insertBefore(phTod, dock.firstChild);
      phTod.style.top = ''; phTod.style.left = ''; phTod.style.right = '';
    } else {
      if (phTod.parentElement !== document.body) document.body.appendChild(phTod);
      phTod.style.right = 'auto'; phTod.style.left = 'max(10px, env(safe-area-inset-left))';
      var top = 8, bar = bgBar();
      if (bar && bar.offsetParent) top = Math.round(bar.getBoundingClientRect().bottom + 8);
      else { var hd = document.querySelector('header'); if (hd && hd.offsetParent) top = Math.round(hd.getBoundingClientRect().bottom + 8); }
      phTod.style.top = top + 'px';
    }
    [].forEach.call(phTod.querySelectorAll('button[data-tod]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-tod') === p.tod)); });
  }
  function apply() {   // wrapper: the original apply() is applyCore(); afterwards the Study Zen time tracker re-reads what is on screen
    try { return applyCore(); } finally { try { rrSync(); } catch (e0) {} try { ztSync(); } catch (e) {} }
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
    if (COZY_DOCK_V2) { ambBtn.hidden = false; if (ambRow) ambRow.hidden = !p.on || p.scene === 'penthouse'; if (focusBtn) focusBtn.hidden = !p.on; }   // no Penthouse sound yet: hide the Ambiance row there
    else if (p.scene === 'penthouse') ambBtn.hidden = true;
    if (!view) panel.hidden = true;
    var b = document.body;
    if (!view) {
      b.classList.remove('cozy-on'); clearMarks(); paintFocus(false); syncPhTod(p, false);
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
    if (p.scene === 'penthouse') { b.classList.add('cz-penthouse'); if (p.tod === 'sunset') b.classList.add('cz-ph-sunset'); }
    if (p.scene === 'retro') b.classList.add('cz-retro');
    syncPhTod(p, true);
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
    eachVid(function (v, k, tod) {
      if (p.scene !== k || (k === 'penthouse' && tod !== p.tod) || still || document.hidden) { try { v.pause(); } catch (e) {} }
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
    if (COZY_DOCK_V2) { paintAmb(); if (ambRow) ambRow.hidden = !p.on || p.scene === 'penthouse'; if (focusBtn) focusBtn.hidden = !p.on; }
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
      seg('Scene', 'scene', [['cabin', 'Winter Cabin'], ['rainy', 'Castle']].concat(canPenthouse() ? [['penthouse', 'Penthouse View']] : [], canRetro() ? [['retro', '90\'s TV Room']] : []), p.scene, true) +
      (p.scene === 'penthouse' && canPenthouse() ? seg('Time of day', 'phTod', [['sunset', 'Sunset'], ['night', 'Night']], p.tod, true) : '') +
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
    var want = (uid && isOwner() && b && b.classList.contains('cozy-on') && !document.hidden) ? (b.classList.contains('cz-retro') ? 'retro' : b.classList.contains('cz-penthouse') ? 'penthouse' : b.classList.contains('cz-rainy') ? 'rainy' : 'cabin') : null;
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

  // ======================= 90s Bedroom CRT TV Room (owner-only preview) =======================
  // Watch-only scene: the quiz cards are hidden (body.cozy-retro-tv) and a video player sits inside the CRT screen.
  // Sources: built-in canvas channels (no network), YouTube (youtube-nocookie embed), Vimeo (player embed), direct video files (<video>).
  var RK = { saved: 'xrs-cozy-retro-tv-saved', recent: 'xrs-cozy-retro-tv-recent', state: 'xrs-cozy-retro-tv-state' };
  var RR_CHANNELS = [
    { id: 'lofi', ch: 1, name: 'Rainy Lo-Fi Visualizer', sub: 'Warm animated bars + soft rain glow' },
    { id: 'bars', ch: 2, name: 'Retro Color Bars', sub: 'Late-night test card + gentle static' },
    { id: 'stars', ch: 3, name: 'Starfield Drift', sub: 'Slow starry night screensaver' },
    { id: 'pomo', ch: 4, name: 'Study Pomodoro Clock', sub: 'Amber CRT clock + 25:00 timer' }
  ];
  var rr = {
    active: false, built: false, stage: null, tv: null, media: null, tap: null, btn: null, remote: null, zoomBg: null, zoomBar: null,
    kind: null, src: null, canvas: null, ctx2d: null, raf: 0, vid: null, frame: null, loadT: 0, ytReady: false, lastT: 0,
    zoom: false, pomo: { mode: 'clock', run: false, left: 1500, endAt: 0, flash: 0 }, actx: null, again: null,
    geo: { s: 1, ox: 0, oy: 0 }
  };
  function rrState() {
    var d = { ch: 'lofi', power: true, vol: 0.6, muted: false };
    try { var s = JSON.parse(get(RK.state) || 'null'); if (s && typeof s === 'object') { for (var k in d) if (s[k] !== undefined) d[k] = s[k]; } } catch (e) {}
    d.vol = Math.min(1, Math.max(0, parseFloat(d.vol) || 0));
    return d;
  }
  function rrSaveState(patch) { var s = rrState(); for (var k in patch) s[k] = patch[k]; put(RK.state, JSON.stringify(s)); return s; }
  function rrList(key) { try { var a = JSON.parse(get(key) || '[]'); return Array.isArray(a) ? a.filter(function (x) { return x && x.url; }) : []; } catch (e) { return []; } }
  function rrSaveList(key, a) { put(key, JSON.stringify(a.slice(0, 12))); }
  function rrEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // ---- URL parsing ----
  function rrParse(raw) {
    var u = String(raw || '').trim();
    if (!u) return { type: 'empty' };
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u.replace(/^\/+/, '');
    var a; try { a = new URL(u); } catch (e) { return { type: 'bad' }; }
    if (a.protocol !== 'https:' && a.protocol !== 'http:') return { type: 'bad' };
    var h = a.hostname.toLowerCase().replace(/^(www|m)\./, ''), p = a.pathname, idOk = /^[\w-]{11}$/;
    if (h === 'youtube.com' || h === 'youtube-nocookie.com' || h === 'youtu.be' || h === 'music.youtube.com') {
      var id = null, list = a.searchParams.get('list');
      if (h === 'youtu.be') id = p.split('/')[1];
      else if (p === '/watch') id = a.searchParams.get('v');
      else { var m = /^\/(shorts|embed|live|v)\/([\w-]+)/.exec(p); if (m) id = m[2]; if (m && m[2] === 'videoseries') id = null; }
      if (id && !idOk.test(id)) id = null;
      if (list && !/^[\w-]+$/.test(list)) list = null;
      if (!id && !list) return { type: 'bad', why: 'youtube' };
      var src = 'https://www.youtube-nocookie.com/embed/' + (id || 'videoseries') + '?enablejsapi=1&playsinline=1&rel=0&modestbranding=1&autoplay=1' + (list ? '&list=' + encodeURIComponent(list) : '');
      return { type: 'youtube', id: id, list: list, src: src, url: u, label: 'YouTube ' + (id || 'playlist') };
    }
    if (h === 'vimeo.com' || h === 'player.vimeo.com') {
      var vm = /\/(?:video\/)?(\d+)/.exec(p);
      if (!vm) return { type: 'bad', why: 'vimeo' };
      var hash = a.searchParams.get('h') || ((p.split('/')[3] && /^[0-9a-f]+$/i.test(p.split('/')[3])) ? p.split('/')[3] : '');
      return { type: 'vimeo', id: vm[1], src: 'https://player.vimeo.com/video/' + vm[1] + '?playsinline=1&autoplay=1&title=0&byline=0' + (hash ? '&h=' + hash : ''), url: u, label: 'Vimeo ' + vm[1] };
    }
    if (/\.(mp4|webm|mov|m4v|m3u8|ogv|ogg)(\?.*)?$/i.test(p + (a.search || '')) || /\.(mp4|webm|mov|m4v|m3u8|ogv|ogg)$/i.test(p)) {
      return { type: 'file', src: a.href, url: u, label: decodeURIComponent(p.split('/').pop() || 'Video') };
    }
    return { type: 'unknown', url: u };
  }

  // ---- geometry: match the background's object-fit:cover (object-position 50% 50%) ----
  function rrLayout() {
    if (!rr.stage || !scene) return;
    var W = scene.clientWidth || window.innerWidth, H = scene.clientHeight || window.innerHeight;
    var s = Math.max(W / 704, H / 1280), ox = (704 * s - W) / 2, oy = (1280 * s - H) / 2;   // rainy 90's TV Room art is 704x1280
    rr.geo = { s: s, ox: ox, oy: oy, W: W, H: H };
    // No transform here: a transformed ancestor would trap the position:fixed zoomed TV.
    rr.stage.style.left = (-ox).toFixed(2) + 'px'; rr.stage.style.top = (-oy).toFixed(2) + 'px';
    rr.stage.style.width = (704 * s).toFixed(2) + 'px'; rr.stage.style.height = (1280 * s).toFixed(2) + 'px';
    if (rr.zoom) rrZoomPlace();
    rrCanvasSize();
  }
  function rrZoomPlace() {
    var W = window.innerWidth, H = window.innerHeight;
    var zw = Math.min(W - 16, (H - 150) * 4 / 3, 1100), zh = zw * 3 / 4;
    var top = Math.max(60, (H - zh) / 2 - 10);
    rr.tv.style.setProperty('--rr-zl', ((W - zw) / 2).toFixed(1) + 'px');
    rr.tv.style.setProperty('--rr-zt', top.toFixed(1) + 'px');
    rr.tv.style.setProperty('--rr-zw', zw.toFixed(1) + 'px');
    rr.tv.style.setProperty('--rr-zh', zh.toFixed(1) + 'px');
    rr.zoomBar.style.top = Math.round(top + zh + 14) + 'px';
  }

  // ---- build DOM ----
  function rrBuild() {
    if (rr.built || !scene) return;
    var host = scene.querySelector('div.cz-retro'); if (!host) return;
    rr.stage = document.createElement('div'); rr.stage.id = 'cozy-retro-stage';
    rr.stage.innerHTML = '<div id="cozy-retro-tv" class="off"><div class="rr-media"></div><div class="rr-glass"></div><div class="rr-off"></div>' +
      '<button type="button" class="rr-tap" aria-label="TV: open the TV Remote"></button></div>';
    host.appendChild(rr.stage);
    rr.tv = rr.stage.querySelector('#cozy-retro-tv'); rr.media = rr.tv.querySelector('.rr-media'); rr.tap = rr.tv.querySelector('.rr-tap');
    rr.tap.addEventListener('click', function (e) {
      e.stopPropagation();
      var st = rrState();
      if (!st.power) { rrPower(true); return; }
      if (rr.kind && rr.kind !== 'idle') rrZoomOpen(); else rrRemoteOpen();
    });
    rr.zoomBg = document.createElement('div'); rr.zoomBg.id = 'rr-zoom-bg'; rr.zoomBg.hidden = true;
    rr.zoomBg.addEventListener('click', rrZoomClose);
    rr.zoomBar = document.createElement('div'); rr.zoomBar.id = 'rr-zoom-bar'; rr.zoomBar.hidden = true;
    rr.zoomBar.innerHTML = '<button type="button" data-rr="unzoom">&#x2715; Back to room</button><button type="button" data-rr="remote">&#128250; TV Remote</button>';
    rr.zoomBar.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-rr]'); if (!b) return;
      if (b.getAttribute('data-rr') === 'unzoom') rrZoomClose(); else { rrZoomClose(); rrRemoteOpen(); }
    });
    document.body.appendChild(rr.zoomBg); document.body.appendChild(rr.zoomBar);
    window.addEventListener('resize', rrLayout);
    window.addEventListener('orientationchange', function () { setTimeout(rrLayout, 250); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', rrLayout);
    window.addEventListener('message', rrOnMessage);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (rr.zoom) rrZoomClose(); else if (rr.remote && !rr.remote.hidden) rrRemoteClose(); } });
    rr.built = true;
  }

  // ---- power ----
  function rrPower(on) {
    rrSaveState({ power: !!on });
    if (!rr.tv) return;
    rr.tv.classList.remove('poweroff', 'poweron');
    if (on) {
      rr.tv.classList.remove('off'); void rr.tv.offsetWidth; rr.tv.classList.add('poweron');
      rr.tv.classList.add('on');
      rrTune(rrState().ch, true);
    } else {
      if (rr.zoom) rrZoomClose();
      rrStopMedia();
      rr.tv.classList.add('off'); void rr.tv.offsetWidth; rr.tv.classList.add('poweroff');
      rr.tv.classList.remove('on');
    }
    rrPaintTap(); rrRemotePaint();
  }
  function rrPaintTap() {
    if (!rr.tap) return;
    var st = rrState();
    rr.tap.setAttribute('aria-label', !st.power ? 'TV is off. Tap to turn it on' : (rr.kind && rr.kind !== 'idle' ? 'TV is playing. Tap to zoom in' : 'TV: open the TV Remote'));
  }

  // ---- media ----
  function rrStopMedia() {
    if (rr.raf) { cancelAnimationFrame(rr.raf); rr.raf = 0; }
    clearTimeout(rr.loadT);
    if (rr.vid) { try { rr.vid.pause(); rr.vid.removeAttribute('src'); rr.vid.load(); } catch (e) {} rr.vid = null; }
    if (rr.frame) { try { rr.frame.src = 'about:blank'; } catch (e) {} rr.frame = null; }
    rr.canvas = null; rr.ctx2d = null; rr.ytReady = false;
    if (rr.media) rr.media.innerHTML = '';
    if (rr.again) { try { rr.again.stop(); } catch (e) {} rr.again = null; }
    rr.kind = 'idle';
  }
  function rrTune(ch, noSave) {
    if (!rr.media) return;
    if (!noSave) rrSaveState({ ch: ch, power: true });
    rrStopMedia();
    var st = rrState();
    if (!st.power) { rr.tv.classList.add('off'); return; }
    rr.tv.classList.remove('off'); rr.tv.classList.add('on');
    if (typeof ch === 'string' && ch.indexOf('url:') === 0) {
      var info = rrParse(ch.slice(4));
      rr.src = info;
      if (info.type === 'youtube' || info.type === 'vimeo') rrEmbed(info);
      else if (info.type === 'file') rrFile(info);
      else rrMessage('This link can\'t play inside the TV.', info.url);
      rr.kind = info.type;
    } else {
      var c = RR_CHANNELS.filter(function (x) { return x.id === ch; })[0] || RR_CHANNELS[0];
      rr.src = { type: 'preset', id: c.id, label: 'Ch ' + c.ch + ' · ' + c.name };
      rr.canvas = document.createElement('canvas'); rr.canvas.setAttribute('aria-hidden', 'true');
      rr.media.appendChild(rr.canvas); rr.ctx2d = rr.canvas.getContext('2d');
      rr.kind = 'preset'; rrCanvasSize(); rr.lastT = 0;
      rr.raf = requestAnimationFrame(rrDraw);
    }
    rrPaintTap(); rrRemotePaint();
  }
  function rrEmbed(info) {
    var f = document.createElement('iframe');
    f.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
    f.setAttribute('allowfullscreen', ''); f.setAttribute('playsinline', '');
    f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    f.title = info.label;
    f.src = info.src + (info.type === 'youtube' ? '&origin=' + encodeURIComponent(location.origin) : '');
    rr.frame = f; rr.media.appendChild(f);
    // YouTube only starts sending API messages after the parent says 'listening'; Vimeo needs an 'addEventListener' request.
    // Without this the players never report ready and the watchdog below wrongly shows "didn't start".
    f.addEventListener('load', function () { if (rr.frame !== f) return; rrHandshake(); setTimeout(function () { if (rr.frame === f && !rr.ytReady) rrHandshake(); }, 1500); });
    // If the embed never reports ready (blocked, offline), offer to open it outside.
    clearTimeout(rr.loadT);
    rr.loadT = setTimeout(function () {
      if (rr.frame === f && !rr.ytReady) rrMessage('This video didn\'t start. It may block embedding or you may be offline.', info.url, true);
    }, 9000);
  }
  function rrFile(info) {
    var v = document.createElement('video');
    v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', ''); v.playsInline = true;
    v.controls = !!rr.zoom; v.autoplay = true; v.preload = 'auto';
    var st = rrState(); v.volume = st.vol; v.muted = st.muted;
    v.src = info.src;
    v.addEventListener('error', function () { if (rr.vid === v) rrMessage('This video link couldn\'t be played.', info.url); });
    rr.vid = v; rr.media.appendChild(v);
    var pr = v.play(); if (pr && pr.catch) pr.catch(function () { v.muted = true; var p2 = v.play(); if (p2 && p2.catch) p2.catch(function () {}); });
  }
  function rrMessage(text, url, keep) {
    if (!rr.media) return;
    if (!keep) { if (rr.vid) { try { rr.vid.pause(); } catch (e) {} } rr.media.innerHTML = ''; rr.frame = null; rr.vid = null; }
    var old = rr.media.querySelector('.rr-msg'); if (old) old.remove();
    var d = document.createElement('div'); d.className = 'rr-msg';
    var link = url ? ' <a href="' + rrEsc(url) + '" target="_blank" rel="noopener">Open link &#8599;</a>' : '';
    d.innerHTML = '<span>' + rrEsc(text) + '</span>' + (link ? '<span>' + link + '</span>' : '');
    rr.media.appendChild(d);
  }
  function rrOnMessage(e) {
    if (!rr.frame || e.source !== rr.frame.contentWindow) return;
    var d = e.data; if (typeof d === 'string') { try { d = JSON.parse(d); } catch (x) { return; } }
    if (!d || typeof d !== 'object') return;
    if (d.event === 'onReady' || d.event === 'infoDelivery' || d.event === 'initialDelivery' || d.event === 'ready') {
      clearTimeout(rr.loadT);
      // Apply the TV volume only once per embed. Re-applying on every infoDelivery made YouTube answer with another
      // infoDelivery, which looped forever.
      if (!rr.ytReady) { rr.ytReady = true; rrApplyVolume(); }
    }
    if (d.event === 'onError') { rrMessage('This video can\'t be played here (embedding blocked).', rr.src && rr.src.url); }
  }
  function rrHandshake() {
    if (!rr.frame || !rr.src) return;
    if (rr.src.type === 'youtube') rrPost({ event: 'listening', id: 1 });
    else if (rr.src.type === 'vimeo') {
      ['ready', 'play', 'error', 'loaded'].forEach(function (ev) { rrPost({ method: 'addEventListener', value: ev }); });
    }
  }
  function rrPost(msg) { try { if (rr.frame && rr.frame.contentWindow) rr.frame.contentWindow.postMessage(JSON.stringify(msg), '*'); } catch (e) {} }
  function rrApplyVolume() {
    var st = rrState();
    if (rr.vid) { rr.vid.volume = st.vol; rr.vid.muted = st.muted; }
    if (rr.frame && rr.src) {
      if (rr.src.type === 'youtube') {
        rrPost({ event: 'listening', id: 1 });
        rrPost({ event: 'command', func: 'setVolume', args: [Math.round(st.vol * 100)] });
        rrPost({ event: 'command', func: st.muted ? 'mute' : 'unMute', args: [] });
      } else if (rr.src.type === 'vimeo') {
        rrPost({ method: 'setVolume', value: st.muted ? 0 : st.vol });
      }
    }
  }

  // ---- built-in canvas channels ----
  function rrCanvasSize() {
    if (!rr.canvas || !rr.tv) return;
    var r = rr.tv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr));
    if (rr.canvas.width !== w || rr.canvas.height !== h) { rr.canvas.width = w; rr.canvas.height = h; }
  }
  var rrStars = null;
  function rrDraw(ts) {
    rr.raf = 0;
    if (!rr.canvas || !rr.ctx2d || !rr.active || document.hidden) return;
    rrCanvasSize();
    var t = ts / 1000, c = rr.ctx2d, w = rr.canvas.width, h = rr.canvas.height, id = rr.src && rr.src.id;
    if (id === 'lofi') rrDrawLofi(c, w, h, t);
    else if (id === 'bars') rrDrawBars(c, w, h, t);
    else if (id === 'stars') rrDrawStars(c, w, h, t);
    else rrDrawPomo(c, w, h, t);
    rr.raf = requestAnimationFrame(rrDraw);
  }
  function rrDrawLofi(c, w, h, t) {
    var g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#2a1a3d'); g.addColorStop(0.55, '#4a2545'); g.addColorStop(1, '#1a1024');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // warm moon glow
    var mg = c.createRadialGradient(w * 0.76, h * 0.28, 2, w * 0.76, h * 0.28, h * 0.34);
    mg.addColorStop(0, 'rgba(255,196,130,.85)'); mg.addColorStop(1, 'rgba(255,160,90,0)');
    c.fillStyle = mg; c.fillRect(0, 0, w, h);
    // rain streaks on the "window"
    c.strokeStyle = 'rgba(200,215,240,.22)'; c.lineWidth = Math.max(1, w / 300);
    for (var i = 0; i < 26; i++) {
      var x = ((i * 97) % 100) / 100 * w + Math.sin(i) * 4, y = ((t * (60 + (i * 13) % 50) + i * 41) % (h + 30)) - 15;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - 3, y + h * 0.07); c.stroke();
    }
    // visualizer bars
    var n = 22, bw = w * 0.8 / n, x0 = w * 0.1;
    for (var b = 0; b < n; b++) {
      var v = 0.5 + 0.28 * Math.sin(t * 2.1 + b * 0.55) + 0.16 * Math.sin(t * 3.7 + b * 1.3) + 0.08 * Math.sin(t * 6.3 + b * 0.2);
      var bh = Math.max(h * 0.04, v * h * 0.42), y0 = h * 0.86 - bh;
      var bg = c.createLinearGradient(0, y0, 0, h * 0.86);
      bg.addColorStop(0, '#ffd08a'); bg.addColorStop(1, '#ff7aa2');
      c.fillStyle = bg; c.fillRect(x0 + b * bw + bw * 0.15, y0, bw * 0.7, bh);
      c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(x0 + b * bw + bw * 0.15, h * 0.88, bw * 0.7, bh * 0.25);
    }
    c.fillStyle = 'rgba(255,236,210,.9)'; c.font = '700 ' + Math.round(h * 0.085) + 'px ui-monospace, Menlo, monospace';
    c.fillText('CH 1  LO-FI RAIN', w * 0.06, h * 0.13);
  }
  function rrDrawBars(c, w, h, t) {
    var cols = ['#c8c8c8', '#c8c800', '#00c8c8', '#00c800', '#c800c8', '#c80000', '#0000c8'];
    var top = h * 0.68, bw = w / 7;
    for (var i = 0; i < 7; i++) { c.fillStyle = cols[i]; c.fillRect(i * bw, 0, bw + 1, top); }
    var cols2 = ['#0000c8', '#131313', '#c800c8', '#131313', '#00c8c8', '#131313', '#c8c8c8'];
    for (var j = 0; j < 7; j++) { c.fillStyle = cols2[j]; c.fillRect(j * bw, top, bw + 1, h * 0.08); }
    var cols3 = ['#0a1a3a', '#ffffff', '#2a0a3a', '#131313', '#0d0d0d', '#1d1d1d', '#0d0d0d'];
    var w3 = w / 7 * 1.0;
    c.fillStyle = '#131313'; c.fillRect(0, top + h * 0.08, w, h);
    for (var k = 0; k < 4; k++) { c.fillStyle = cols3[k]; c.fillRect(k * w / 6, top + h * 0.08, w / 6 + 1, h); }
    c.fillStyle = '#131313'; c.fillRect(w * 4 / 6, top + h * 0.08, w / 21, h);
    c.fillStyle = '#ffffff'; c.fillRect(w * 4 / 6 + w / 21, top + h * 0.08, w / 21, h);
    c.fillStyle = '#333333'; c.fillRect(w * 4 / 6 + 2 * w / 21, top + h * 0.08, w / 21, h);
    // gentle static noise band drifting + occasional flicker
    var img = c.getImageData(0, 0, w, h), d = img.data, amt = 10 + 6 * Math.sin(t * 0.7);
    for (var p = 0; p < d.length; p += 16) { var nz = (Math.random() - 0.5) * amt * 2; d[p] += nz; d[p + 1] += nz; d[p + 2] += nz; }
    c.putImageData(img, 0, 0);
    var by = ((t * 40) % (h + 40)) - 20;
    c.fillStyle = 'rgba(255,255,255,.06)'; c.fillRect(0, by, w, h * 0.03);
  }
  function rrDrawStars(c, w, h, t) {
    if (!rrStars) { rrStars = []; for (var i = 0; i < 140; i++) rrStars.push({ x: Math.random(), y: Math.random(), z: 0.2 + Math.random() * 0.8, p: Math.random() * 6.28 }); }
    var g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#04061a'); g.addColorStop(1, '#0c1230');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (var s = 0; s < rrStars.length; s++) {
      var st = rrStars[s], x = ((st.x + t * 0.008 * st.z) % 1) * w, y = st.y * h;
      var a = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * (0.8 + st.z) + st.p));
      c.fillStyle = 'rgba(230,238,255,' + (a * st.z).toFixed(3) + ')';
      var r = Math.max(0.6, st.z * w / 260); c.fillRect(x, y, r, r);
    }
    // a small shooting star every ~9 s
    var cyc = (t % 9) / 9;
    if (cyc < 0.12) { var q = cyc / 0.12, sx = w * (0.15 + q * 0.6), sy = h * (0.12 + q * 0.3); c.strokeStyle = 'rgba(255,255,255,' + (1 - q).toFixed(2) + ')'; c.lineWidth = Math.max(1, w / 300); c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx - w * 0.08, sy - h * 0.04); c.stroke(); }
  }
  function rrPomoLeft() {
    var P = rr.pomo;
    if (P.run) return Math.max(0, (P.endAt - Date.now()) / 1000);
    return P.left;
  }
  function rrDrawPomo(c, w, h, t) {
    var P = rr.pomo;
    c.fillStyle = '#070a08'; c.fillRect(0, 0, w, h);
    var amber = '#ffb43c';
    c.textAlign = 'center';
    if (P.mode === 'clock') {
      var d = new Date(), hh = d.getHours(), mm = d.getMinutes(), ss = d.getSeconds();
      var ap = hh >= 12 ? 'PM' : 'AM', h12 = hh % 12 || 12;
      var blink = ss % 2 === 0 ? ':' : ' ';
      c.fillStyle = amber; c.shadowColor = 'rgba(255,170,60,.7)'; c.shadowBlur = h * 0.06;
      c.font = '700 ' + Math.round(h * 0.42) + 'px ui-monospace, Menlo, monospace';
      c.fillText(h12 + ':' + (mm < 10 ? '0' : '') + mm, w * 0.48, h * 0.58); if (ss % 2 === 0) { c.fillStyle = 'rgba(255,180,60,.9)'; c.beginPath(); c.arc(w * 0.08, h * 0.2, h * 0.018, 0, 6.2832); c.fill(); c.fillStyle = amber; }
      c.font = '700 ' + Math.round(h * 0.12) + 'px ui-monospace, Menlo, monospace';
      c.fillText(ap, w * 0.86, h * 0.56);
      c.shadowBlur = 0;
      c.fillStyle = 'rgba(255,190,100,.75)'; c.font = '600 ' + Math.round(h * 0.08) + 'px ui-monospace, Menlo, monospace';
      c.fillText(d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase(), w * 0.5, h * 0.82);
    } else {
      var left = rrPomoLeft();
      if (P.run && left <= 0) { P.run = false; P.left = 0; P.flash = t; rrChime(); }
      var m = Math.floor(left / 60), s = Math.floor(left % 60);
      var done = !P.run && P.left === 0;
      c.fillStyle = done ? (Math.floor(t * 2) % 2 ? '#ffd27a' : '#ff8a3c') : amber;
      c.shadowColor = 'rgba(255,170,60,.7)'; c.shadowBlur = h * 0.06;
      c.font = '700 ' + Math.round(h * 0.46) + 'px ui-monospace, Menlo, monospace';
      c.fillText((m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s, w * 0.5, h * 0.6);
      c.shadowBlur = 0;
      c.fillStyle = 'rgba(255,190,100,.8)'; c.font = '600 ' + Math.round(h * 0.085) + 'px ui-monospace, Menlo, monospace';
      c.fillText(done ? 'TIME! TAKE A BREAK' : P.run ? 'STUDY TIMER' : 'STUDY TIMER  (PAUSED)', w * 0.5, h * 0.84);
      // progress bar
      c.fillStyle = 'rgba(255,180,60,.18)'; c.fillRect(w * 0.1, h * 0.12, w * 0.8, h * 0.035);
      c.fillStyle = amber; c.fillRect(w * 0.1, h * 0.12, w * 0.8 * (1 - left / 1500), h * 0.035);
    }
    c.textAlign = 'left';
    c.fillStyle = 'rgba(255,190,100,.7)'; c.font = '700 ' + Math.round(h * 0.07) + 'px ui-monospace, Menlo, monospace';
    c.fillText('CH 4', w * 0.05, h * 0.1 + h * 0.02);
  }
  function rrChime() {   // soft two-note chime when the 25:00 timer ends (TV volume applies)
    var st = rrState(); if (st.muted || st.vol <= 0) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      if (!rr.actx) rr.actx = new AC();
      var ctx = rr.actx; if (ctx.state === 'suspended') ctx.resume();
      [880, 1174.7].forEach(function (f, i) {
        var o = ctx.createOscillator(), g = ctx.createGain(), t0 = ctx.currentTime + i * 0.28;
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.18 * st.vol, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
        o.connect(g); g.connect(ctx.destination); o.start(t0); o.stop(t0 + 1);
      });
    } catch (e) {}
  }

  // ---- zoom ----
  function rrZoomOpen() {
    if (!rr.tv || rr.zoom || !rrState().power) return;
    rrRemoteClose();
    rr.zoom = true; rr.tv.classList.add('zoom'); document.body.classList.add('rr-zoomed');   // lifts #cozy-scene (its own stacking context) above the dim backdrop
    rr.zoomBg.hidden = false; rr.zoomBar.hidden = false;
    if (rr.vid) rr.vid.controls = true;
    rrZoomPlace(); rrCanvasSize();
  }
  function rrZoomClose() {
    if (!rr.zoom) return;
    rr.zoom = false; rr.tv.classList.remove('zoom'); document.body.classList.remove('rr-zoomed');
    rr.zoomBg.hidden = true; rr.zoomBar.hidden = true;
    if (rr.vid) rr.vid.controls = false;
    rrCanvasSize();
  }

  // ---- TV Remote bottom sheet ----
  function rrRemoteBuild() {
    if (rr.remote) return;
    rr.remote = document.createElement('div'); rr.remote.id = 'cozy-tv-remote'; rr.remote.hidden = true;
    rr.remote.setAttribute('role', 'dialog'); rr.remote.setAttribute('aria-label', 'TV Remote');
    rr.remote.addEventListener('click', function (e) {
      e.stopPropagation();
      var b = e.target.closest('button[data-rr]'); if (!b) return;
      var a = b.getAttribute('data-rr'), v = b.getAttribute('data-v');
      if (a === 'close') rrRemoteClose();
      else if (a === 'play') rrPlayInput();
      else if (a === 'paste') rrPaste();
      else if (a === 'ch') rrTune(v);
      else if (a === 'power') rrPower(!rrState().power);
      else if (a === 'mute') { rrSaveState({ muted: !rrState().muted }); rrApplyVolume(); rrRemotePaint(); }
      else if (a === 'zoom') { if (rrState().power) { rrRemoteClose(); rrZoomOpen(); } }
      else if (a === 'tune') { rrTune('url:' + v); }
      else if (a === 'save') rrSaveUrl(v);
      else if (a === 'unsave') { rrSaveList(RK.saved, rrList(RK.saved).filter(function (x) { return x.url !== v; })); rrRemotePaint(); }
      else if (a === 'delrecent') { rrSaveList(RK.recent, rrList(RK.recent).filter(function (x) { return x.url !== v; })); rrRemotePaint(); }
      else if (a === 'pomo') rrPomoAction(v);
    });
    rr.remote.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'rr-vol') { rrSaveState({ vol: parseFloat(e.target.value), muted: false }); rrApplyVolume(); rrRemotePaint(true); }
    });
    rr.remote.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target && e.target.id === 'rr-url') { e.preventDefault(); rrPlayInput(); } });
    document.body.appendChild(rr.remote);
  }
  function rrRemoteOpen() {
    if (!rr.active) return;
    rrRemoteBuild();
    if (panel) panel.hidden = true;
    rrRemotePaint(false, true);
    rr.remote.hidden = false;
    if (rr.btn) rr.btn.setAttribute('aria-expanded', 'true');
  }
  function rrRemoteClose() {
    if (rr.remote) rr.remote.hidden = true;
    if (rr.btn) rr.btn.setAttribute('aria-expanded', 'false');
  }
  function rrPaste() {
    var inp = rr.remote.querySelector('#rr-url');
    if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then(function (t) { if (t) { inp.value = t.trim(); rrPlayInput(); } }, function () { inp.focus(); rrErr('Long-press the box and tap Paste.'); });
    } else { inp.focus(); rrErr('Long-press the box and tap Paste.'); }
  }
  function rrErr(msg) { var e = rr.remote && rr.remote.querySelector('.rr-err'); if (e) { e.textContent = msg || ''; e.hidden = !msg; } }
  function rrPlayInput() {
    var inp = rr.remote.querySelector('#rr-url'); if (!inp) return;
    var info = rrParse(inp.value);
    if (info.type === 'empty') { rrErr('Paste a video link first.'); return; }
    if (info.type === 'bad') { rrErr('That doesn\'t look like a video link.'); return; }
    if (info.type === 'unknown') { rrErr('Unsupported link. Try a YouTube, Vimeo, or direct .mp4 / .webm / .mov / .m3u8 link.'); return; }
    rrErr('');
    if (!rrState().power) rrSaveState({ power: true });
    rrTune('url:' + info.url);
    var rec = rrList(RK.recent).filter(function (x) { return x.url !== info.url; });
    rec.unshift({ url: info.url, label: info.label, type: info.type });
    rrSaveList(RK.recent, rec);
    inp.value = '';
    rrRemotePaint();
  }
  function rrSaveUrl(url) {
    var info = rrParse(url); if (!info.url) return;
    var s = rrList(RK.saved);
    if (!s.some(function (x) { return x.url === url; })) { s.unshift({ url: url, label: info.label || url, type: info.type }); rrSaveList(RK.saved, s); }
    rrRemotePaint();
  }
  function rrPomoAction(v) {
    var P = rr.pomo;
    if (v === 'clock') P.mode = 'clock';
    else if (v === 'timer') { P.mode = 'timer'; }
    else if (v === 'toggle') { P.mode = 'timer'; if (P.run) { P.left = rrPomoLeft(); P.run = false; } else { if (P.left <= 0) P.left = 1500; P.endAt = Date.now() + P.left * 1000; P.run = true; } }
    else if (v === 'reset') { P.mode = 'timer'; P.run = false; P.left = 1500; }
    if (rrState().ch !== 'pomo') rrTune('pomo');
    rrRemotePaint();
  }
  function rrRemotePaint(keepVol, rebuild) {
    if (!rr.remote || (rr.remote.hidden && !rebuild)) return;
    var st = rrState(), cur = st.ch;
    var urlVal = ''; var oldInp = rr.remote.querySelector('#rr-url'); if (oldInp) urlVal = oldInp.value;
    var saved = rrList(RK.saved), recent = rrList(RK.recent);
    var curUrl = (typeof cur === 'string' && cur.indexOf('url:') === 0) ? cur.slice(4) : null;
    var isSaved = curUrl && saved.some(function (x) { return x.url === curUrl; });
    var h = '<div class="rr-head"><span class="rr-title">&#128250; TV Remote</span><button type="button" class="rr-x" data-rr="close" aria-label="Close TV Remote">&#10005;</button></div>';
    h += '<div class="rr-urlrow"><input type="url" id="rr-url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste a YouTube, Vimeo or video link" aria-label="Video link" value="' + rrEsc(urlVal) + '">' +
      '<button type="button" class="rr-btn" data-rr="paste">Paste</button><button type="button" class="rr-btn primary" data-rr="play">Play</button></div><div class="rr-err" hidden></div>';
    h += '<div class="rr-lab">Channels</div><div class="rr-grid">' + RR_CHANNELS.map(function (c) {
      return '<button type="button" class="rr-btn rr-ch" data-rr="ch" data-v="' + c.id + '" aria-pressed="' + (cur === c.id) + '"><span>Ch ' + c.ch + ' &middot; ' + rrEsc(c.name) + '</span><small>' + rrEsc(c.sub) + '</small></button>';
    }).join('') + '</div>';
    if (cur === 'pomo') {
      var P = rr.pomo;
      h += '<div class="rr-lab">Ch 4 controls</div><div class="rr-pomo"><button type="button" class="rr-btn" data-rr="pomo" data-v="clock" aria-pressed="' + (P.mode === 'clock') + '">Clock</button>' +
        '<button type="button" class="rr-btn" data-rr="pomo" data-v="toggle" aria-pressed="' + (P.mode === 'timer' && P.run) + '">' + (P.run ? 'Pause timer' : 'Start 25:00') + '</button>' +
        '<button type="button" class="rr-btn" data-rr="pomo" data-v="reset">Reset</button></div>';
    }
    h += '<div class="rr-lab">TV sound</div><div class="rr-row"><button type="button" class="rr-btn" data-rr="mute" aria-pressed="' + st.muted + '">' + (st.muted ? '&#128263; TV muted' : '&#128266; Mute TV') + '</button>' +
      '<input type="range" id="rr-vol" min="0" max="1" step="0.05" value="' + st.vol + '" aria-label="TV volume"></div>' +
      '<div class="rr-note">TV volume is separate from the room Ambiance sound. Built-in channels are silent except the timer chime.</div>';
    h += '<div class="rr-lab">Screen</div><div class="rr-row"><button type="button" class="rr-btn" data-rr="power" aria-pressed="' + (!st.power) + '">' + (st.power ? '&#9211; Turn TV off' : '&#9211; Turn TV on') + '</button>' +
      '<button type="button" class="rr-btn" data-rr="zoom"' + (st.power ? '' : ' disabled') + '>&#9974; Zoom in</button>' +
      (curUrl && !isSaved ? '<button type="button" class="rr-btn" data-rr="save" data-v="' + rrEsc(curUrl) + '">&#9734; Save this video</button>' : '') + '</div>';
    h += '<div class="rr-lab">Saved</div><div class="rr-list">' + (saved.length ? saved.map(function (x) {
      return '<div class="rr-item"><button type="button" class="rr-btn rr-play" data-rr="tune" data-v="' + rrEsc(x.url) + '" aria-pressed="' + (curUrl === x.url) + '">' + rrEsc(x.label || x.url) + '</button><button type="button" class="rr-btn rr-mini" data-rr="unsave" data-v="' + rrEsc(x.url) + '" aria-label="Remove from saved">&#10005;</button></div>';
    }).join('') : '<div class="rr-empty">No saved videos yet. Play a link, then tap "Save this video".</div>') + '</div>';
    h += '<div class="rr-lab">Recent</div><div class="rr-list">' + (recent.length ? recent.map(function (x) {
      return '<div class="rr-item"><button type="button" class="rr-btn rr-play" data-rr="tune" data-v="' + rrEsc(x.url) + '" aria-pressed="' + (curUrl === x.url) + '">' + rrEsc(x.label || x.url) + '</button><button type="button" class="rr-btn rr-mini" data-rr="save" data-v="' + rrEsc(x.url) + '" aria-label="Save">&#9734;</button><button type="button" class="rr-btn rr-mini" data-rr="delrecent" data-v="' + rrEsc(x.url) + '" aria-label="Remove from recent">&#10005;</button></div>';
    }).join('') : '<div class="rr-empty">Links you play show up here.</div>') + '</div>';
    h += '<div class="rr-note">Tip: tap the TV screen to zoom in while something is playing. Some videos block embedding; use "Open link" if one doesn\'t play.</div>';
    rr.remote.innerHTML = h;
  }

  // ---- dock button ----
  function rrEnsureBtn() {
    if (rr.btn || !dock) return;
    rr.btn = document.createElement('button'); rr.btn.id = 'cozy-tv-btn'; rr.btn.type = 'button'; rr.btn.hidden = true;
    rr.btn.innerHTML = '<span aria-hidden="true">&#128250;</span><span>TV</span>';
    rr.btn.setAttribute('aria-haspopup', 'dialog'); rr.btn.setAttribute('aria-expanded', 'false'); rr.btn.setAttribute('aria-label', 'TV Remote');
    rr.btn.addEventListener('click', function (e) { e.stopPropagation(); if (rr.remote && !rr.remote.hidden) rrRemoteClose(); else rrRemoteOpen(); });
    var row = dock.querySelector('.cz-drow-main');
    if (row) row.insertBefore(rr.btn, row.firstChild); else dock.appendChild(rr.btn);
  }

  // ---- lifecycle: called at the end of every applyCore() ----
  function rrSync() {
    var p = pref();
    var showing = !!(document.body.classList.contains('cozy-on') && activeView());
    var on = !!(showing && p.on && p.scene === 'retro' && canRetro() && scene);
    document.body.classList.toggle('cozy-retro-tv', on);
    rrEnsureBtn();
    if (rr.btn) rr.btn.hidden = !on;
    if (!on) { if (rr.active) rrLeave(); return; }
    rrBuild(); rrLayout();
    if (!rr.active) {
      rr.active = true;
      var st = rrState();
      if (st.power) rrTune(st.ch, true); else { rrStopMedia(); rr.tv.classList.add('off'); rr.tv.classList.remove('on'); rrPaintTap(); }
    } else if (document.hidden) {
      rrSuspend();
    } else if (rr.kind === 'preset' && !rr.raf) {
      rr.raf = requestAnimationFrame(rrDraw);
    }
  }
  function rrSuspend() {   // page hidden: stop drawing / pause file video (embeds pause themselves when hidden)
    if (rr.raf) { cancelAnimationFrame(rr.raf); rr.raf = 0; }
    if (rr.vid && !rr.vid.paused) { try { rr.vid.pause(); rr.vidWasPlaying = true; } catch (e) {} }
  }
  function rrLeave() {     // left the retro scene / Study Zen off / Classic: stop everything and restore normal UI
    rr.active = false;
    rrRemoteClose(); rrZoomClose(); rrStopMedia();
    if (rr.zoomBg) rr.zoomBg.hidden = true;
    if (rr.zoomBar) rr.zoomBar.hidden = true;
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) rrSuspend();
    else if (rr.active) { if (rr.kind === 'preset' && !rr.raf) rr.raf = requestAnimationFrame(rrDraw); if (rr.vid && rr.vidWasPlaying) { rr.vidWasPlaying = false; var pr = rr.vid.play(); if (pr && pr.catch) pr.catch(function () {}); } }
  });
  window.addEventListener('pagehide', rrSuspend);
  // ======================= end 90s Bedroom CRT TV Room =======================

  if (window.XRS && XRS.on) XRS.on(apply);
  apply();

})();
})();
