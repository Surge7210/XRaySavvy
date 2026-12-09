// Student edits to quiz questions (upload.html). Pure functions over the deck object, so the same code runs in
// the browser and in the Node tests (tests/deck-edit.test.js).
//
// Question shape is the existing one: { id, type:'mc'|'short', question, choices[], answerIndex, answer, explanation, ... }.
// A "select all that apply" question also has answerIndices:[i,j,...] (2+, see multi-answer.js). Marking 2+ choices correct
// in an edit makes a question select-all; marking one makes it single answer again (answerIndices is removed).
// An edited question gets  editedByUser:true, editedAt, and  original:{...}  (the AI's version, kept once) so it can be restored.
// A question the student writes themselves (addQuestion) is always multiple choice (true/false = 2 choices) and gets
// addedByUser:true, addedAt. It is never filtered by the AI picture/page filters, and editing it later does not create an "original".
// A question the student deletes is moved to deck.removedByUser (newest 100 kept) instead of vanishing.
(function (root) {
  'use strict';
  var MA = typeof module !== 'undefined' && module.exports ? require('./multi-answer.js') : root.MultiAnswer;
  var MAX_Q = 600, MAX_CHOICE = 300, MAX_ANSWER = 300, MAX_EXPL = 1500, MIN_CHOICES = 2, MAX_CHOICES = 6, MAX_DECK = 1000;

  function one(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max); }
  function multi(v, max) { return String(v == null ? '' : v).replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max); }
  function find(deck, qid) {
    var qs = deck && Array.isArray(deck.questions) ? deck.questions : [];
    for (var i = 0; i < qs.length; i++) if (qs[i] && qs[i].id === qid) return qs[i];
    return null;
  }
  // The fields an edit can change (what gets stored in q.original).
  function plain(q) {
    var o = {
      type: q.type, question: q.question, choices: Array.isArray(q.choices) ? q.choices.slice() : [],
      answerIndex: typeof q.answerIndex === 'number' ? q.answerIndex : -1, answer: q.answer || '', explanation: q.explanation || ''
    };
    if (MA.isMulti(q)) o.answerIndices = MA.correct(q);   // only select-all questions carry it
    return o;
  }
  function same(a, b) {
    return a.question === b.question && a.answer === b.answer && a.answerIndex === b.answerIndex && (a.explanation || '') === (b.explanation || '') &&
      (a.answerIndices || []).join() === (b.answerIndices || []).join() &&
      a.choices.length === b.choices.length && a.choices.every(function (c, i) { return c === b.choices[i]; });
  }

  // Copies the correct-answer fields of a validated value onto a question.
  function setAnswer(q, v) {
    q.choices = v.choices; q.answerIndex = v.answerIndex; q.answer = v.answer;
    if (v.answerIndices && v.answerIndices.length >= 2) q.answerIndices = v.answerIndices.slice(); else delete q.answerIndices;
  }
  // edit = { question, choices[], answerIndex, answerIndices?, answer, explanation }. answerIndices (when given) = every choice
  // marked correct; 2+ makes a select-all question. Returns { ok:true, value } or { ok:false, error }.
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
      var set;
      if (Array.isArray(edit.answerIndices)) {
        for (var j = 0; j < edit.answerIndices.length; j++) {
          var x = Number(edit.answerIndices[j]);
          if (!Number.isInteger(x) || x < 0 || x >= choices.length) return { ok: false, error: 'Pick which choice is correct.' };
        }
        set = MA.indexes(edit.answerIndices.map(Number), choices.length);
      } else {
        var ai = Number(edit.answerIndex);
        set = Number.isInteger(ai) && ai >= 0 && ai < choices.length ? [ai] : [];
      }
      if (!set.length) return { ok: false, error: 'Pick which choice is correct.' };
      if (set.length >= 2) {
        for (var m = 0; m < set.length; m++) {
          if (MA.isAllChoice(choices[set[m]])) return { ok: false, error: '"' + choices[set[m]] + '" is a single answer. Mark only that one as correct, or unmark it.' };
          if (MA.isNoneChoice(choices[set[m]])) return { ok: false, error: '"' + choices[set[m]] + '" can\'t be correct together with other answers. Mark only one.' };
        }
        if (set.length >= choices.length) return { ok: false, error: 'Every answer is marked correct. Leave at least one wrong answer.' };
      }
      value.choices = choices; value.answerIndex = set[0];
      if (set.length >= 2) { value.answerIndices = set; value.answer = set.map(function (k) { return choices[k]; }).join('; '); }
      else value.answer = choices[set[0]];
      // "All of the above" / "None of the above" / "Both A and B" typed anywhere else moves to the end; the correct marks follow it.
      var ordered = MA.orderChoices(value);
      value.choices = ordered.choices; value.answerIndex = ordered.answerIndex;
      if (ordered.answerIndices) value.answerIndices = ordered.answerIndices;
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
    if (q.addedByUser) {   // the student's own question: there is no AI version to keep or restore
      if (same(before, v.value)) return { ok: true, changed: false, question: q };
      q.question = v.value.question; setAnswer(q, v.value); q.explanation = v.value.explanation; q.editedAt = new Date().toISOString();
      return { ok: true, changed: true, question: q };
    }
    if (same(before, v.value)) {
      // Saving without changes on a "check this answer" question = the student confirmed it is right.
      if (q.answerUncertain) { delete q.answerUncertain; delete q.uncertainReason; q.answerChecked = true; return { ok: true, changed: true, question: q }; }
      return { ok: true, changed: false, question: q };
    }
    if (!q.original) q.original = before;
    q.question = v.value.question; setAnswer(q, v.value); q.explanation = v.value.explanation;
    delete q.requiresVisual; delete q.answerUncertain; delete q.uncertainReason;   // the student has looked at it now
    if (same(plain(q), q.original)) { delete q.original; delete q.editedByUser; delete q.editedAt; }   // edited back to the original
    else { q.editedByUser = true; q.editedAt = new Date().toISOString(); }
    return { ok: true, changed: true, question: q };
  }

  // input = { question, choices[] (blank ones are dropped), answerIndex or answerIndices[] (indexes in the list as typed), explanation, id? }.
  // Appends a new multiple choice question to the END of deck.questions. Returns { ok:true, changed:true, question } or { ok:false, error }.
  function addQuestion(deck, input) {
    if (!deck || !Array.isArray(deck.questions)) return { ok: false, error: 'There is no deck to add this to.' };
    if (!input) return { ok: false, error: 'Nothing to save.' };
    if (input.id && find(deck, input.id)) return { ok: true, changed: false, question: find(deck, input.id) };   // already added (retry / stored copy)
    if (deck.questions.length >= MAX_DECK) return { ok: false, error: 'This deck is full (' + MAX_DECK + ' questions).' };
    if (!one(input.question, MAX_Q)) return { ok: false, error: 'Write the question first.' };
    var raw = Array.isArray(input.choices) ? input.choices : [];
    var picked = Array.isArray(input.answerIndices) ? input.answerIndices.map(Number) : [Number(input.answerIndex)];
    var keep = [], correct = [], pickedBlank = false;
    raw.forEach(function (c, i) {
      var t = one(c, MAX_CHOICE);
      if (!t) { if (picked.indexOf(i) >= 0) pickedBlank = true; return; }
      if (picked.indexOf(i) >= 0) correct.push(keep.length);
      keep.push(t);
    });
    if (keep.length < MIN_CHOICES) return { ok: false, error: 'Add at least ' + MIN_CHOICES + ' answers.' };
    if (pickedBlank) return { ok: false, error: 'The answer you marked correct is empty. Type it in, or mark a different one.' };
    if (!correct.length) return { ok: false, error: 'Tick the box next to the correct answer.' };
    var v = validate({ type: 'mc' }, { question: input.question, choices: keep, answerIndices: correct, explanation: input.explanation });
    if (!v.ok) return v;
    var q = { id: input.id || ('u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)), type: 'mc', question: v.value.question,
      choices: v.value.choices, answerIndex: v.value.answerIndex, answer: v.value.answer, explanation: v.value.explanation,
      stats: { right: 0, wrong: 0 }, addedByUser: true, addedAt: new Date().toISOString() };
    if (v.value.answerIndices) q.answerIndices = v.value.answerIndices;
    deck.questions.push(q);
    return { ok: true, changed: true, question: q };
  }

  // Puts the AI's original text back.
  function restoreOriginal(deck, qid) {
    var q = find(deck, qid);
    if (!q || !q.original) return { ok: false, error: 'No original to restore.' };
    var o = q.original;
    q.question = o.question; q.choices = o.choices.slice(); q.answerIndex = o.answerIndex; q.answer = o.answer; q.explanation = o.explanation;
    if (Array.isArray(o.answerIndices) && o.answerIndices.length >= 2) q.answerIndices = o.answerIndices.slice(); else delete q.answerIndices;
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

  var api = { validate: validate, applyEdit: applyEdit, addQuestion: addQuestion, restoreOriginal: restoreOriginal, deleteQuestion: deleteQuestion, find: find,
    LIMITS: { question: MAX_Q, choice: MAX_CHOICE, answer: MAX_ANSWER, explanation: MAX_EXPL, minChoices: MIN_CHOICES, maxChoices: MAX_CHOICES } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DeckEdit = api;
})(typeof window !== 'undefined' ? window : this);
