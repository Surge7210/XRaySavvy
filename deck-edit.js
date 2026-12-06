// Student edits to quiz questions (upload.html). Pure functions over the deck object, so the same code runs in
// the browser and in the Node tests (tests/deck-edit.test.js).
//
// Question shape is the existing one: { id, type:'mc'|'short', question, choices[], answerIndex, answer, explanation, ... }.
// An edited question gets  editedByUser:true, editedAt, and  original:{...}  (the AI's version, kept once) so it can be restored.
// A question the student deletes is moved to deck.removedByUser (newest 100 kept) instead of vanishing.
(function (root) {
  'use strict';
  var MAX_Q = 600, MAX_CHOICE = 300, MAX_ANSWER = 300, MAX_EXPL = 1500, MIN_CHOICES = 2, MAX_CHOICES = 6;

  function one(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max); }
  function multi(v, max) { return String(v == null ? '' : v).replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max); }
  function find(deck, qid) {
    var qs = deck && Array.isArray(deck.questions) ? deck.questions : [];
    for (var i = 0; i < qs.length; i++) if (qs[i] && qs[i].id === qid) return qs[i];
    return null;
  }
  // The fields an edit can change (what gets stored in q.original).
  function plain(q) {
    return {
      type: q.type, question: q.question, choices: Array.isArray(q.choices) ? q.choices.slice() : [],
      answerIndex: typeof q.answerIndex === 'number' ? q.answerIndex : -1, answer: q.answer || '', explanation: q.explanation || ''
    };
  }
  function same(a, b) {
    return a.question === b.question && a.answer === b.answer && a.answerIndex === b.answerIndex && (a.explanation || '') === (b.explanation || '') &&
      a.choices.length === b.choices.length && a.choices.every(function (c, i) { return c === b.choices[i]; });
  }

  // edit = { question, choices[], answerIndex, answer, explanation }. Returns { ok:true, value } or { ok:false, error }.
  function validate(q, edit) {
    if (!q || !edit) return { ok: false, error: 'Nothing to save.' };
    var question = one(edit.question, MAX_Q);
    if (!question) return { ok: false, error: 'The question can\'t be empty.' };
    var value = { type: q.type === 'mc' ? 'mc' : 'short', question: question, explanation: multi(edit.explanation, MAX_EXPL) };
    if (value.type === 'mc') {
      var raw = Array.isArray(edit.choices) ? edit.choices : [];
      if (raw.length < MIN_CHOICES || raw.length > MAX_CHOICES) return { ok: false, error: 'A multiple choice question needs ' + MIN_CHOICES + ' to ' + MAX_CHOICES + ' choices.' };
      var choices = raw.map(function (c) { return one(c, MAX_CHOICE); });
      if (choices.some(function (c) { return !c; })) return { ok: false, error: 'Every answer choice needs some text.' };
      var seen = {};
      for (var i = 0; i < choices.length; i++) {
        var k = choices[i].toLowerCase();
        if (seen[k]) return { ok: false, error: 'Two choices are the same ("' + choices[i] + '"). Make each one different.' };
        seen[k] = 1;
      }
      var ai = Number(edit.answerIndex);
      if (!Number.isInteger(ai) || ai < 0 || ai >= choices.length) return { ok: false, error: 'Pick which choice is correct.' };
      value.choices = choices; value.answerIndex = ai; value.answer = choices[ai];
    } else {
      var ans = one(edit.answer, MAX_ANSWER);
      if (!ans) return { ok: false, error: 'The correct answer can\'t be empty.' };
      value.choices = []; value.answerIndex = -1; value.answer = ans;
    }
    return { ok: true, value: value };
  }

  // Changes the question in place. Returns { ok, changed, question } or { ok:false, error }.
  function applyEdit(deck, qid, edit) {
    var q = find(deck, qid);
    if (!q) return { ok: false, error: 'That question isn\'t in this deck any more.' };
    var v = validate(q, edit);
    if (!v.ok) return v;
    var before = plain(q);
    if (same(before, v.value)) {
      // Saving without changes on a "check this answer" question = the student confirmed it is right.
      if (q.answerUncertain) { delete q.answerUncertain; delete q.uncertainReason; q.answerChecked = true; return { ok: true, changed: true, question: q }; }
      return { ok: true, changed: false, question: q };
    }
    if (!q.original) q.original = before;
    q.question = v.value.question; q.choices = v.value.choices; q.answerIndex = v.value.answerIndex;
    q.answer = v.value.answer; q.explanation = v.value.explanation;
    delete q.requiresVisual; delete q.answerUncertain; delete q.uncertainReason;   // the student has looked at it now
    if (same(plain(q), q.original)) { delete q.original; delete q.editedByUser; delete q.editedAt; }   // edited back to the original
    else { q.editedByUser = true; q.editedAt = new Date().toISOString(); }
    return { ok: true, changed: true, question: q };
  }

  // Puts the AI's original text back.
  function restoreOriginal(deck, qid) {
    var q = find(deck, qid);
    if (!q || !q.original) return { ok: false, error: 'No original to restore.' };
    var o = q.original;
    q.question = o.question; q.choices = o.choices.slice(); q.answerIndex = o.answerIndex; q.answer = o.answer; q.explanation = o.explanation;
    delete q.original; delete q.editedByUser; delete q.editedAt;
    return { ok: true, changed: true, question: q };
  }

  // Removes the question from the deck (and the missed list). The question is kept in deck.removedByUser.
  function deleteQuestion(deck, qid) {
    var q = find(deck, qid);
    if (!q) return { ok: false, error: 'That question isn\'t in this deck any more.' };
    deck.questions = deck.questions.filter(function (x) { return x !== q; });
    if (Array.isArray(deck.missed)) deck.missed = deck.missed.filter(function (id) { return id !== qid; });
    var gone = {}; for (var k in q) gone[k] = q[k];
    gone.removedAt = new Date().toISOString();
    deck.removedByUser = (Array.isArray(deck.removedByUser) ? deck.removedByUser : []).concat([gone]).slice(-100);
    return { ok: true, changed: true, question: q };
  }

  var api = { validate: validate, applyEdit: applyEdit, restoreOriginal: restoreOriginal, deleteQuestion: deleteQuestion, find: find,
    LIMITS: { question: MAX_Q, choice: MAX_CHOICE, answer: MAX_ANSWER, explanation: MAX_EXPL, minChoices: MIN_CHOICES, maxChoices: MAX_CHOICES } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DeckEdit = api;
})(typeof window !== 'undefined' ? window : this);
