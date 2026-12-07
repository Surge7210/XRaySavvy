/* Which of a student's saved copies of a shared link are the "real" one, and which are accidental extras.
 * Pure logic (no browser), unit-tested in tests/share-copies.test.js.
 * Background: opening a share link used to save the copy from several places at once (page open + sign-in event), so one link could
 * leave 2-3 identical copies in My Decks. These helpers (1) pick the copy to reuse and (2) plan a SAFE clean-up the student confirms:
 * only copies with no activity at all are ever proposed for removal, and one copy is always kept. */
(function (root) {
  'use strict';
  function stats(d) { var r = 0; (d.questions || []).forEach(function (q) { if (q && q.stats) r += (q.stats.right || 0) + (q.stats.wrong || 0); }); return r; }
  // How much of the student's own work is in a deck (0 = a pristine, untouched copy).
  function activity(d) {
    if (!d) return 0;
    var n = 0;
    n += (d.attempts || []).length * 10;
    n += (d.missed || []).length;
    n += stats(d);
    (d.questions || []).forEach(function (q) { if (q && (q.editedByUser || q.addedByUser || q.answerChecked)) n += 5; });
    n += (d.removedByUser || []).length * 5;
    n += d.photosAdded ? 5 : 0;
    if (d.cramSession && typeof d.cramSession === 'object' && !d.cramSession.cleared) n += 5;
    if (d.shareDisplayName && d.shareDisplayName !== d.sourceTitle) n += 5;   // the student renamed it
    return n;
  }
  function ms(t) { var n = Date.parse(t || ''); return isNaN(n) ? 0 : n; }
  // Best copy to reuse: the one with the most of the student's work, then the oldest, then the lowest id (stable everywhere).
  function pickCopy(decks) {
    return (decks || []).slice().sort(function (a, b) {
      return (activity(b) - activity(a)) || (ms(a.createdAt) - ms(b.createdAt)) || String(a.id).localeCompare(String(b.id));
    })[0] || null;
  }
  // A "copy set" is the Learn deck + Cram deck made together from one link (linked by cramId / learnId), or one lone deck.
  function copySets(decks) {
    var byId = {}; decks.forEach(function (d) { byId[d.id] = d; });
    var seen = {}, sets = [];
    decks.forEach(function (d) {
      if (seen[d.id]) return;
      var set = [d]; seen[d.id] = 1;
      [d.cramId, d.learnId].forEach(function (o) { if (o && byId[o] && !seen[o] && byId[o].sourceShareId === d.sourceShareId) { set.push(byId[o]); seen[o] = 1; } });
      sets.push(set);
    });
    return sets;
  }
  // -> [{ shareId, name, keep: [decks], remove: [decks], leftAlone: [sets] }] only for links that have more than one copy.
  function tidyPlan(decks) {
    var by = {};
    (decks || []).filter(function (d) { return d && d.id && d.sourceShareId && !d.deleted; }).forEach(function (d) { (by[d.sourceShareId] = by[d.sourceShareId] || []).push(d); });
    var out = [];
    Object.keys(by).forEach(function (shareId) {
      var sets = copySets(by[shareId]).filter(function (s) { return s.length; });
      // two sets only count as copies of each other when they are the same kind (same deck types and the same question count)
      var kinds = {};
      sets.forEach(function (s) {
        var kind = s.map(function (d) { return (d.mode === 'learn' ? 'L' : 'C') + (d.questions || []).length; }).sort().join('+');
        (kinds[kind] = kinds[kind] || []).push(s);
      });
      Object.keys(kinds).forEach(function (k) {
        var group = kinds[k]; if (group.length < 2) return;
        var score = function (s) { return s.reduce(function (n, d) { return n + activity(d); }, 0); };
        group.sort(function (a, b) { return (score(b) - score(a)) || (ms(a[0].createdAt) - ms(b[0].createdAt)) || String(a[0].id).localeCompare(String(b[0].id)); });
        var keep = group[0], remove = [], left = [];
        group.slice(1).forEach(function (s) { if (score(s) === 0) remove = remove.concat(s); else left.push(s); });
        if (remove.length) out.push({ shareId: shareId, name: keep[0].shareDisplayName || keep[0].name || 'Shared deck', keep: keep, remove: remove, leftAlone: left });
      });
    });
    return out;
  }
  var api = { activity: activity, pickCopy: pickCopy, tidyPlan: tidyPlan, copySets: copySets };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ShareCopies = api;
})(typeof window !== 'undefined' ? window : this);
