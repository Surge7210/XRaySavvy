// "Select all that apply" questions (upload.html, deck-edit.js and the Worker). Pure functions, unit-tested in tests/multi-answer.test.js.
//
// Data shape (backward compatible): a multiple choice question keeps   answerIndex  (one index) and  answer  (text) exactly as before.
// A select-all question ALSO has   answerIndices: [i, j, ...]   (2 or more, sorted). Then answerIndex = answerIndices[0] and
// answer = the correct choices joined with "; ". A question without answerIndices (every deck made before this) is single answer.
// Older pages that don't know answerIndices still open such a deck; they just treat it as single answer (answerIndex).
//
// "All of the above" questions are SINGLE answer: only that choice is right, and picking A + B + C instead is wrong.
// normalize() enforces it for AI questions (a select-all set that includes "All of the above", or that is every other
// choice, becomes "All of the above" only). Grading is all-or-nothing: the picks must match the correct set exactly.
//
// The block between BEGIN/END is copied verbatim into worker/worker.js (node tools/sync-question-filter.js copies it too);
// tests/multi-answer.test.js fails if the two differ.
(function (root) {
  'use strict';
// BEGIN MULTI_ANSWER_CORE
const MA_ALL_RE = /^\s*(?:\(?[a-h][.)]\s*)?(?:all|both)\s+(?:of\s+)?(?:the\s+)?(?:above|choices|answers|options|of these)(?:\s+(?:are\s+)?(?:correct|true))?\s*[.!]?\s*$/i;
const MA_NONE_RE = /^\s*(?:\(?[a-h][.)]\s*)?(?:none|neither)\s+of\s+(?:the\s+)?(?:above|choices|answers|options|these)(?:\s+(?:is|are)\s+(?:correct|true))?\s*[.!]?\s*$/i;
function maIsAllChoice(c) { return MA_ALL_RE.test(String(c == null ? '' : c)); }
function maIsNoneChoice(c) { return MA_NONE_RE.test(String(c == null ? '' : c)); }
// Valid, unique, sorted indexes into a list of n choices.
function maIdx(list, n) {
  const out = [];
  for (const v of Array.isArray(list) ? list : []) {
    const k = typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : v;
    if (Number.isInteger(k) && k >= 0 && k < n && out.indexOf(k) < 0) out.push(k);
  }
  return out.sort((a, b) => a - b);
}
// The correct choice indexes of a question: [] for short answer, [answerIndex] for single answer, 2+ for select-all.
function maCorrect(q) {
  if (!q || q.type !== 'mc' || !Array.isArray(q.choices)) return [];
  const n = q.choices.length, set = maIdx(q.answerIndices, n);
  if (set.length >= 2) return set;
  return Number.isInteger(q.answerIndex) && q.answerIndex >= 0 && q.answerIndex < n ? [q.answerIndex] : [];
}
function maIsMulti(q) { return maCorrect(q).length >= 2; }
// The correct answer as text ("Tube; Filament; High voltage" for select-all).
function maAnswerText(q) {
  const set = maCorrect(q);
  return set.length ? set.map(i => q.choices[i]).join('; ') : String((q && q.answer) || '');
}
// Cleans the correct-answer fields of one question (AI output, a shared copy, an import). Returns a NEW object.
// Single-answer questions come back unchanged (apart from a stray answerIndices being removed).
function maNormalize(q) {
  if (!q || typeof q !== 'object') return q;
  const o = Object.assign({}, q);
  if (o.type !== 'mc' || !Array.isArray(o.choices)) { delete o.answerIndices; return o; }
  const n = o.choices.length;
  let set = maIdx(o.answerIndices, n);
  if (set.length >= 2) {
    const all = o.choices.findIndex(maIsAllChoice);
    if (all >= 0 && (set.indexOf(all) >= 0 || set.length === n - 1)) set = [all];          // "All of the above" = one answer
    else if (set.some(i => maIsNoneChoice(o.choices[i]))) set = set.filter(i => !maIsNoneChoice(o.choices[i])).slice(0, 1);  // "None" can't be one of several
    else if (set.length >= n) set = [];                                                     // every choice "correct": not a real question
  }
  if (set.length >= 2) {
    o.answerIndices = set; o.answerIndex = set[0]; o.answer = set.map(i => o.choices[i]).join('; ');
  } else {
    delete o.answerIndices;
    if (set.length === 1 && Array.isArray(q.answerIndices) && maIdx(q.answerIndices, n).length >= 2) { o.answerIndex = set[0]; o.answer = o.choices[set[0]]; }
  }
  return o;
}
// All-or-nothing grading. picks = the choice indexes the student selected.
// Returns { ok, right:[picked and correct], wrong:[picked, not correct], missed:[correct, not picked], correct:[...] }.
function maGrade(q, picks) {
  const correct = maCorrect(q), p = maIdx(picks, Array.isArray(q && q.choices) ? q.choices.length : 0);
  const right = p.filter(i => correct.indexOf(i) >= 0), wrong = p.filter(i => correct.indexOf(i) < 0), missed = correct.filter(i => p.indexOf(i) < 0);
  return { ok: correct.length > 0 && p.length > 0 && !wrong.length && !missed.length, right, wrong, missed, correct };
}
// END MULTI_ANSWER_CORE

  var api = { correct: maCorrect, isMulti: maIsMulti, answerText: maAnswerText, normalize: maNormalize, grade: maGrade,
    isAllChoice: maIsAllChoice, isNoneChoice: maIsNoneChoice, indexes: maIdx,
    normalizeAll: function (list) { return (Array.isArray(list) ? list : []).map(maNormalize); } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MultiAnswer = api;
})(typeof window !== 'undefined' ? window : this);
