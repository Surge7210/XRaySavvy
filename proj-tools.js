/* XRaySavvy projection helpers shared by the quiz (index.html) and the built-in flashcard decks (flashcards.js).
   Plain functions, no DOM: also loaded by the Node tests. Everything comes from the site's own projection data. */
(function (root) {
  'use strict';

  // ---- Question / card wording: "PA Hand", "AP Pelvis" (not "AP Pelvis Hip"), "PA Chest" (not "PA Chest Abdomen") ----
  var SKIP_WORDS = { and: 1, of: 1, or: 1, the: 1, upper: 1, lower: 1, gi: 1, portable: 1, soft: 1, tissue: 1, leg: 1 };
  var EXTRA_ANATOMY = ['rectum', 'colon', 'esophagus', 'stomach', 'bowel', 'intestine', 'swallow', 'pelvis', 'hip', 'chest', 'rib', 'sternum', 'abdomen', 'spine', 'skull'];
  function words(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean); }
  function stem(w) { return w.length > 3 ? w.replace(/s$/, '') : w; }
  // Words that name a body part, taken from the data's own extremity names (plus a few GI / region words).
  function anatomyWords(data) {
    var set = {};
    EXTRA_ANATOMY.forEach(function (w) { set[stem(w)] = 1; });
    (data || []).forEach(function (p) { words(p.extremity).forEach(function (w) { if (!SKIP_WORDS[w] && w.length > 2) set[stem(w)] = 1; }); });
    return set;
  }
  var anatomyCache = null, anatomyFor = null;
  function anatomy(data) { if (anatomyFor !== data || !anatomyCache) { anatomyCache = anatomyWords(data); anatomyFor = data; } return anatomyCache; }
  // Manual wording for the few projections whose automatic title would read oddly.
  var TITLE_OVERRIDES = {
    'Lateral Hyperflexion and Hyperextension|Cervical Spine': 'Lateral Cervical Spine (Hyperflexion and Hyperextension)',
    'Lateral L5-S1 Spot (Lumbosacral Junction)|Lumbar Spine': 'Lateral L5-S1 Spot, Lumbar Spine (Lumbosacral Junction)'
  };
  function projectionTitle(p, data) {
    var P = String(p.projection || '').trim(), E = String(p.extremity || '').trim();
    var ov = TITLE_OVERRIDES[P + '|' + E]; if (ov) return ov;
    var A = anatomy(data || []);
    var hit = words(P).some(function (w) { return A[stem(w)]; });
    if (hit || !E) return P;
    var m = /^(.*?)(\s+[(\u2014].*)?$/.exec(P);   // base name, then any "(...)" / "— ..." tail
    var base = (m && m[1]) || P, tail = (m && m[2]) || '';
    var ext = tail && /\(/.test(E) ? E.replace(/\s*\(.*\)\s*/, '') : E;   // keep "(Portable)" etc. only when there is no tail
    return base + ' ' + ext + tail;
  }

  // ---- Multiple-choice distractors: real CR locations from other projections, clearly different from each other ----
  function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  var FILLER = { the: 1, a: 1, an: 1, of: 1, at: 1, to: 1, on: 1, in: 1, and: 1, or: 1, with: 1, for: 1, from: 1, msp: 1, entering: 1, enters: 1, level: 1, through: 1, directed: 1, point: 1, include: 1 };
  function tokens(s) { return norm(s).split(' ').filter(function (w) { return w && !FILLER[w]; }).map(stem); }
  // 0..1: share of words in common. Two locations at or above SIMILAR_AT count as "nearly the same".
  function similarity(a, b) {
    var A = tokens(a), B = tokens(b); if (!A.length || !B.length) return 0;
    var sa = {}, sb = {}, i, inter = 0, uni = 0;
    A.forEach(function (w) { sa[w] = 1; }); B.forEach(function (w) { sb[w] = 1; });
    Object.keys(sa).forEach(function (w) { if (sb[w]) inter++; });
    uni = Object.keys(sa).length + Object.keys(sb).length - inter;
    var small = Math.min(Object.keys(sa).length, Object.keys(sb).length);
    // Jaccard, or (for longer answers) almost every word of the shorter answer appearing in the longer one
    // ...or two or more shared landmark words that make up half of the shorter answer (e.g. "iliac crest" + "pubic symphysis")
    return Math.max(uni ? inter / uni : 0, small >= 2 ? inter / small : 0, inter >= 2 && inter / small >= 0.5 ? SIMILAR_AT : 0);
  }
  var SIMILAR_AT = 0.6;
  // Vertebral levels named in an answer ("T7", "C4", "L5-S1"): two answers at the same level read as nearly the same place.
  function levels(s) { return (String(s).toUpperCase().match(/\b[CTL]\d{1,2}\b/g) || []); }
  function tooSimilar(a, b) {
    var na = norm(a), nb = norm(b);
    if (na === nb) return true;
    if (na.indexOf(nb) >= 0 || nb.indexOf(na) >= 0) return true;   // one answer inside the other
    var la = levels(a); if (la.length && levels(b).some(function (x) { return la.indexOf(x) >= 0; })) return true;
    return similarity(a, b) >= SIMILAR_AT;
  }
  function shuffle(a, rnd) { rnd = rnd || Math.random; a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  // Body regions, so distractors come from a believable neighbour (a hand question gets other arm/wrist/elbow answers, not a skull answer).
  var UPPER = ['Hand', 'Wrist', 'Fingers', 'Thumb', 'Forearm', 'Elbow', 'Humerus', 'Shoulder', 'Scapula', 'Clavicle', 'AC Joints'];
  var LOWER = ['Toes', 'Foot', 'Calcaneus', 'Ankle', 'Lower Leg', 'Knee', 'Patella', 'Femur', 'Pelvis', 'Hip'];
  var FLUORO = ['Esophagus (Barium Swallow)', 'Stomach Upper GI', 'Small Bowel', 'Large Intestine (Barium Enema)'];   // same list as the Fluoro filter on the Projections tab
  var REGIONS = {
    upper: UPPER, lower: LOWER,
    spine: ['Cervical Spine', 'Thoracic Spine', 'Thoracolumbar Spine', 'Lumbar Spine', 'SI Joints', 'Sacrum', 'Coccyx', 'Sacrum and Coccyx'],
    thorax: ['Soft Tissue Neck', 'Chest', 'Chest (Portable)', 'Sternum', 'Sternoclavicular Articulations', 'Ribs'],
    abdomen: ['Abdomen'].concat(FLUORO)
  };
  function regionOf(ext) { for (var r in REGIONS) { if (REGIONS[r].indexOf(ext) >= 0) return r; } return ''; }
  // Two-part answers ("Immediate/up to 30 min: ...; Delayed: ...") are graded as two questions elsewhere, so they are not used as single choices.
  function isSplitAnswer(v) { return /immediate\/up to|delayed:/i.test(String(v)); }

  // Returns up to `n` wrong answers (CR location strings). `pool` = projections to draw from; `fallback` = wider list if the pool is too small.
  // Prefers answers from a neighbouring body part (not the same one) and of a similar length, but never an answer that is too
  // like the right one or like each other.
  function pickDistractors(correct, pool, n, rnd, fallback) {
    var want = n == null ? 2 : n, chosen = [], myRegion = regionOf(correct.extremity);
    function lenGap(v) { return Math.abs(String(v).length - String(correct.crLocation).length); }
    function consider(list) {
      var seen = {}, cands = [];
      list.forEach(function (p) {
        var v = p && p.crLocation; if (!v || p === correct || seen[norm(v)] || (isSplitAnswer(v) && !isSplitAnswer(correct.crLocation))) return; seen[norm(v)] = 1;
        cands.push({ v: v, same: p.extremity === correct.extremity ? 1 : 0, region: myRegion && regionOf(p.extremity) === myRegion ? 0 : 1, gap: Math.floor(lenGap(v) / 15), r: (rnd || Math.random)() });
      });
      cands.sort(function (a, b) { return (a.same - b.same) || (a.region - b.region) || (a.gap - b.gap) || (a.r - b.r); });
      for (var i = 0; i < cands.length && chosen.length < want; i++) {
        var v = cands[i].v;
        if (tooSimilar(v, correct.crLocation)) continue;
        if (chosen.some(function (c) { return tooSimilar(c, v); })) continue;
        chosen.push(v);
      }
    }
    consider(pool || []);
    if (chosen.length < want && fallback) consider(fallback);
    return chosen;
  }

  // ---- Built-in flashcard decks (Upper Extremity / Lower Extremity / Fluoro), straight from the projection data ----
  function isNonRoutine(p) { return /Non-Routine|\bTrauma\b|\bAdditional\b/i.test(String(p && p.projection || '')); }
  function cardsFor(data, groups) {
    var cards = [], byTitle = {};
    groups.forEach(function (g) {
      data.forEach(function (p) {
        if (p.extremity !== g || isNonRoutine(p) || !p.crLocation) return;
        var title = projectionTitle(p, data) + ' Central Ray', key = norm(title), back = String(p.crLocation);
        var prev = byTitle[key];
        if (prev) { if (norm(prev.back) === norm(back)) return; title = projectionTitle(p, data) + ' (' + p.extremity + ') Central Ray'; }   // same name, different answer: say which body part
        var card = [title, back, '', 'cr:' + p.extremity + '|' + p.projection];
        byTitle[key] = byTitle[key] || { back: back };
        cards.push(card);
      });
    });
    return cards;
  }
  function buildProjectionDecks(data) {
    if (!Array.isArray(data) || !data.length) return [];
    return [
      { id: 'proj-upper', subject: 'Projections', title: 'Upper Extremity', blurb: 'Central ray location for each routine upper extremity projection', cards: cardsFor(data, UPPER) },
      { id: 'proj-lower', subject: 'Projections', title: 'Lower Extremity', blurb: 'Central ray location for each routine lower extremity projection', cards: cardsFor(data, LOWER) },
      { id: 'proj-fluoro', subject: 'Projections', title: 'Fluoro', blurb: 'Central ray location for each routine fluoro projection', cards: cardsFor(data, FLUORO) }
    ].filter(function (d) { return d.cards.length; });
  }

  // ---- Renamed projections (build 20261226): old names saved before the rename still point at the same projection ----
  // Saved quiz sessions (xraysavvy.quizResume.v1.*), quiz history rows (quiz_results.projection) and any
  // name-keyed progress keep the name that was current when they were saved. Lookups go through canonicalProjection().
  var RENAMED_PROJECTIONS = [
    { extremity: 'Sacrum', from: 'AP Axial (Prone)', to: 'PA Axial (Prone)' },
    { extremity: 'Coccyx', from: 'AP Axial (Prone)', to: 'PA Axial (Prone)' }
  ];
  function canonicalProjection(extremity, projection) {
    var e = String(extremity == null ? '' : extremity), n = String(projection == null ? '' : projection);
    for (var i = 0; i < RENAMED_PROJECTIONS.length; i++) {
      var r = RENAMED_PROJECTIONS[i];
      if (r.extremity === e && r.from === n) return r.to;
    }
    return projection;
  }
  // Earlier names of a projection (so a search for the old name still finds it).
  function formerProjectionNames(extremity, projection) {
    var e = String(extremity == null ? '' : extremity);
    return RENAMED_PROJECTIONS.filter(function (r) { return r.extremity === e && r.to === projection; }).map(function (r) { return r.from; });
  }

  var api = { canonicalProjection: canonicalProjection, formerProjectionNames: formerProjectionNames, projectionTitle: projectionTitle, pickDistractors: pickDistractors, tooSimilar: tooSimilar, similarity: similarity, buildProjectionDecks: buildProjectionDecks, isNonRoutine: isNonRoutine, norm: norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.XRS_PROJ = api;
})(typeof window !== 'undefined' ? window : this);
