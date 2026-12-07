// Resume a quiz that was left half-way (upload.html). Pure functions, so the same code runs in the browser and in the Node
// tests (tests/quiz-resume.test.js).
//
// A saved run ("session") is what CramSave in upload.html writes after every answer:
//   { v:1, deckId|shareId, mode, label, cram, order:[question ids], i:<answered so far>, score, missed:[ids],
//     answers:{id:'right'|'wrong'|'close'|'override'}, startedAt, updatedAt }
// restore(deck, session) checks that session against the deck AS IT IS NOW and returns the plan the quiz screen needs,
// or null when the run can't be trusted (corrupt, other deck, expired, nothing answered, nothing left). null = the caller
// quietly falls back to a normal Retake.
//
// Changes since the save:
//  - a question that was deleted (or filtered out) is skipped; the position, "Question X of Y" and score are recomputed
//    from the questions that still exist, so the counts never disagree.
//  - an edited question keeps its place (same id).
//  - a question the student ADDED (addedByUser) since the save goes on the end of a full run (mode 'all').
(function (root) {
  'use strict';
  var MAX_AGE = 30 * 86400000, MAX_ORDER = 5000, SKEW = 86400000;
  var MODES = { all: 1, missed: 1, section: 1, final: 1 };

  function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }
  function ms(t) { var n = Date.parse(t || ''); return isNaN(n) ? 0 : n; }
  function strs(a) { var out = [], seen = {}; for (var i = 0; i < a.length; i++) { var x = a[i]; if (typeof x === 'string' && x && !seen[x]) { seen[x] = 1; out.push(x); } } return out; }

  function restore(deck, s, now) {
    try {
      now = now || Date.now();
      if (!deck || !Array.isArray(deck.questions) || !isObj(s) || s.cleared) return null;
      if (!Array.isArray(s.order) || !s.order.length || s.order.length > MAX_ORDER) return null;
      if (!isFinite(s.i) || Math.floor(s.i) !== s.i || s.i < 1 || s.i > s.order.length) return null;
      if (typeof s.score !== 'number' || !isFinite(s.score) || s.score < 0 || s.score > s.i) return null;
      var at = ms(s.updatedAt);
      if (!at || now - at > MAX_AGE || at - now > SKEW) return null;
      // must be this deck's run
      if (deck.shared) { if (!deck.shareId || s.shareId !== deck.shareId) return null; }
      else if (s.deckId !== deck.id) return null;

      var order = strs(s.order);
      if (order.length !== s.order.length) return null;           // duplicate / non-string ids: corrupt
      var byId = {}, i, q;
      for (i = 0; i < deck.questions.length; i++) { q = deck.questions[i]; if (q && q.id != null) byId[q.id] = q; }
      var mode = typeof s.mode === 'string' && MODES[s.mode] ? s.mode : 'all';
      var answers = isObj(s.answers) ? s.answers : {};

      var doneIds = order.slice(0, s.i).filter(function (id) { return byId[id]; });
      var restIds = order.slice(s.i).filter(function (id) { return byId[id]; });
      var dropped = s.order.length - doneIds.length - restIds.length;
      var added = [];
      if (mode === 'all') {
        var inRun = {}; order.forEach(function (id) { inRun[id] = 1; });
        for (i = 0; i < deck.questions.length; i++) { q = deck.questions[i]; if (q && q.addedByUser && !inRun[q.id]) added.push(q.id); }
      }
      if (!doneIds.length) return null;                           // nothing left that was answered: not a resume
      var ids = doneIds.concat(restIds, added);

      // score: from the per-question answers when they cover every answered question; else the saved score, capped
      var score = 0, covered = true;
      doneIds.forEach(function (id) { var a = answers[id]; if (a === 'right' || a === 'override') score++; else if (a !== 'wrong' && a !== 'close') covered = false; });
      if (!covered) score = Math.min(Math.round(s.score), doneIds.length);
      var keep = {}; doneIds.forEach(function (id) { keep[id] = 1; });
      var kept = {}; Object.keys(answers).forEach(function (id) { if (keep[id]) kept[id] = answers[id]; });
      var missed = strs(Array.isArray(s.missed) ? s.missed : []).filter(function (id) { return keep[id]; });

      return {
        ids: ids, next: doneIds.length, total: ids.length, score: score, missed: missed, answers: kept, mode: mode,
        label: typeof s.label === 'string' && s.label ? s.label : null, cram: !!s.cram,
        startedAt: typeof s.startedAt === 'string' ? s.startedAt : new Date(at).toISOString(), updatedAt: new Date(at).toISOString(),
        done: doneIds.length >= ids.length, droppedCount: dropped, addedCount: added.length
      };
    } catch (e) { return null; }
  }

  // The button text: "▶ Resume · Q 23 of 50" (a finished-but-not-summarised run says "▶ See results").
  function buttonLabel(plan) {
    if (!plan) return 'Resume';
    if (plan.done) return '\u25B6 See results';
    var kind = plan.mode === 'missed' ? ' missed' : '';
    return '\u25B6 Resume' + kind + ' \u00B7 Q ' + (plan.next + 1) + ' of ' + plan.total;
  }

  var api = { restore: restore, buttonLabel: buttonLabel, MAX_AGE: MAX_AGE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.QuizResume = api;
})(typeof window !== 'undefined' ? window : this);
