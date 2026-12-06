// Picture-dependent question filter for the Upload quiz / Exam Cram (upload.html) and the Worker (worker/worker.js).
// A student answers these quizzes without the slides, so a question that points at a specific picture, a labeled
// structure, a slide/page number or "the notes" can never be answered. This file decides which ones to drop.
// Deterministic, no network. Conceptual imaging questions ("image receptor", "image quality", "radiographic image
// contrast", "which structures are best seen on a lateral projection") must survive; only questions that point at
// one specific picture are dropped.
//
// The block between BEGIN/END is copied verbatim into worker/worker.js (the Worker is pasted into Cloudflare as one
// file). Edit it HERE, then run `node tools/sync-question-filter.js`; tests/question-filter.test.js fails if the two differ.
(function (root) {
  'use strict';
// BEGIN QUESTION_FILTER_CORE
const QF_VERSION = 1;

// Picture words that always mean "a picture" ("the figure", "in the diagram").
const QF_STRICT = '(?:figures?|diagrams?|pictures?|photos?|photographs?|illustrations?|screenshots?|drawings?|slides?|clip ?art|animations?)';
// Ambiguous picture words ("image", "radiograph", "film" can be a concept or a picture): they only count after a pointing word.
const QF_LOOSE = '(?:images?|radiographs?|films?|scans?|graphs?|charts?|tables?|x-?rays? (?:images?|pictures?|films?|photos?|radiographs?))';
// A concept noun after the picture word means the question is about the concept ("this image receptor", "this film speed").
const QF_CONCEPT = '(?!\\s+(?:receptors?|quality|contrast|density|noise|sharpness|resolution|formation|acquisition|processing|display|artifacts?|intensifiers?|plates?|matrix|brightness|distortion|detail|production|data|capture|analysis|recording|reader|signal|layer|size|magnification|criteria|characteristics|properties|features?|evaluation|critique|appearance|geometry|labeling|identification|markers?|orientation|annotation|techniques?|factors?|principles?|protection|intensity|chains?|systems?|dose|safety|equipment|speed|latitude|types?|modalit(?:y|ies)|parameters|settings|badges?|emulsion|base|cassettes?|storage|handling|library|archiving|post-?processing|histograms?|index))';
const QF_END = '(?![\\w-])';

const QF_RULES = [
  // "this image", "these radiographs", "the above chart", "the image shown" ... (not "this image receptor")
  ['pointer + picture', new RegExp('\\b(?:this|that|these|those|above|below|shown|pictured|depicted|displayed|accompanying|attached|adjacent)\\s+(?:[a-z-]+\\s+){0,2}(?:' + QF_STRICT + '|' + QF_LOOSE + ')' + QF_END + QF_CONCEPT, 'i')],
  // "Which of the following radiographs shows ...", "the following images are ..."
  ['following images', /\bfollowing\s+(?:[a-z-]+\s+)?(?:images?|radiographs?|films?|scans?|x-?rays? (?:images?|pictures?|films?)|figures?|diagrams?|pictures?|photos?|illustrations?)\s+(?:show|shows|demonstrate|demonstrates|depict|depicts|represent|represents|illustrate|illustrates|display|displays|exhibit|exhibits|is|are|has|have|best|most|would|can|could|appears?)\b/i],
  // "in/on/from the figure|diagram|picture|photo|illustration|slide|screenshot" (needs an article)
  ['in the figure', new RegExp('\\b(?:in|on|from|within|using|use|see|refer to|look at|examine|view|study|review|observe|notice|based on|according to)\\s+(?:the|this|that|these|those|each|every|an?)\\s+(?:[a-z-]+\\s+)?' + QF_STRICT + QF_END, 'i')],
  ['picture shown', new RegExp('\\b(?:' + QF_STRICT + '|images?|radiographs?|films?|scans?|graphs?|charts?|tables?)\\s+(?:below|above|here|shown|pictured|depicted|displayed|provided|presented|given|at (?:the )?(?:left|right|top|bottom)|on (?:the )?(?:left|right|top|bottom))' + QF_END, 'i')],
  // "the image shows ...", "shown in the image" (the bare noun "image"/"picture"/"photo", with "the")
  ['the image shows', /\b(?:what|which|where|who|how many)\s+(?:does|do|is|are)\s+the\s+(?:image|picture|photo)\s+(?:show|depict|demonstrate|display|represent|illustrate)|\b(?:shown|demonstrated|depicted|visible|seen|displayed|identified|labeled|labelled)\s+(?:in|on)\s+the\s+(?:image|picture|photo)\b/i],
  ['side of the image', new RegExp('\\b(?:left|right|top|bottom|upper|lower|center|middle)\\s+(?:side\\s+|half\\s+|corner\\s+|portion\\s+|part\\s+)?of\\s+(?:the|this)\\s+(?:' + QF_STRICT + '|images?|radiographs?|films?|scans?|graphs?|charts?)' + QF_END, 'i')],
  // "Figure 3", "Fig. 2-4"
  ['figure number', /\bfig(?:ure)?s?\.?\s*#?\d/i],
  // slide / page numbers and the deck itself
  ['slide/page number', /\b(?:slides?|pages?|pgs?\.?|p\.)\s*#?\d+/i],
  ['slide', /\bslides?\b|\bslide ?deck\b|\bpowerpoint\b|\bppt\b/i],
  ['the notes', /\b(?:in|on|from|of|to|per|by)\s+(?:the|these|your|our|this|that)\s+(?:class\s+|lecture\s+|study\s+)?(?:notes|handout|handouts|presentation|document|pdf|worksheet|study guide)\b|\baccording to (?:the|these|your|this)\s+(?:class\s+|lecture\s+|study\s+)?(?:notes|handout|presentation|document|pdf|worksheet|study guide)\b/i],
  // shown / pictured / depicted
  ['shown here', /\b(?:shown|pictured|depicted|displayed|illustrated|seen|visible)\s+(?:here|below|above|at (?:the )?(?:left|right|top|bottom))\b|\b(?:as|is|are)\s+(?:shown|pictured|depicted|displayed)\b(?!\s+(?:to|by|that|when|with|entirely|best|clearly|only|typically|usually|well|fully|partially|(?:on|in)\s+(?:a|an|the)\s+(?!(?:image|picture|photo|figure|diagram|illustration|slide)\b)))|\b(?:pictured|depicted)\b/i],
  ['shown in this', /\b(?:shown|displayed|illustrated|indicated|marked|seen|visible)\s+(?:in|on)\s+(?:this|that|these|those|the following|the above|the below)\b/i],
  // arrows, circles and colors that exist only on the picture
  ['arrow', /\b(?:arrows?|arrowheads?|asterisks?|circled|encircled)\b/i],
  ['color pointer', /\bthe\s+(?:red|blue|green|yellow|orange|purple|pink|white|black|dotted|dashed)\s+(?:line|lines|arrow|arrows|area|areas|region|regions|structure|structures|box|circle|dot|portion|section|part)\b/i],
  // "labeled A", "numbered 3"  (letters are case-sensitive so "marked a significant ..." is not a label)
  ['labeled', /\b(?:[Ll]abel(?:l)?ed|[Nn]umbered|[Ll]ettered|[Mm]arked|[Dd]esignated|[Pp]ointed to|[Pp]ointing to)\s+(?:(?:as|with|by)\s+)?(?:(?:letter|number|no\.?)\s*|#\s*)?["'(\[]?(?:[A-H]|\d{1,2})["')\]]?(?=[\s,.?:;)!]|$)/],
  // "structure A", "Label B", "arrow 3"
  ['structure A', /\b(?:[Ss]tructures?|[Ll]abel|[Ll]etter|[Aa]rrow|[Ii]tem|[Pp]oint|[Aa]rea|[Rr]egion|[Ss]ite|[Ll]ine|[Oo]bject|[Mm]arker)\s+(?:#\s*)?[A-H]\b(?!\s*(?:-|\/|\.\d|%|(?:cm|mm|kv|kvp|ma|mas|degrees?|inches|inch|rem|sv|gy|hz|kev)\b))|\b(?:[Ss]tructures?|[Ll]abel|[Ll]etter|[Aa]rrow|[Ii]tem|[Mm]arker)\s+(?:#\s*)?\d{1,2}\b(?!\s*(?:-|\/|\.\d|%))/],
  // "What is this structure?", "Identify this projection."  (a bare "this" with nothing in the stem to point at)
  ['identify this', /^\W*(?:what|which|identify|name|label|locate|describe|state)\b[^?.:;]{0,30}\b(?:this|these)\s+(?:structures?|bones?|organs?|muscles?|vessels?|projections?|views?|positions?|anatomy|parts?|conditions?|pathology|pathologies|fractures?|artifacts?|devices?|equipment|markers?|lesions?|abnormalit(?:y|ies)|findings?|areas?|regions?|landmarks?|joints?|images?|radiographs?|x-?rays?)\b/i],
  // Questions about the document, not the subject
  ['document boilerplate', /\b(?:publication rights|all rights reserved|copyright|isbn|course number|course code|instructor(?:'s)? name|textbook (?:is )?(?:cited|referenced|listed)|edition (?:of|is|was)\b[^?]{0,140}\b(?:cited|referenced|listed|used))\b/i]
];
// "Soft" reasons are not about a picture: the question is still sort of answerable ("... in the notes", a textbook edition).
// New questions are dropped for them too (the Worker just asks for replacements), but when cleaning a student's
// SAVED decks only the hard reasons are applied (hardOnly = true), so nothing borderline vanishes from an old deck.
const QF_SOFT = ['the notes', 'document boilerplate'];
// An MC whose choices are just letters ("A", "B", "C", "D" / "Structure B") can only be answered from a labeled picture.
const QF_BARE_CHOICE = /^(?:(?:structure|label|letter|arrow|item|point)\s+)?(?:[A-H]|[A-H]\s*(?:and|&|,)\s*[A-H])$/i;

// Returns the reason a question points at something the student cannot see, or '' if it is fine.
function qfVisualReason(q, hardOnly) {
  if (!q || typeof q !== 'object') return '';
  if (q.requiresVisual === true) return 'model flagged requiresVisual';
  const stem = String(q.question == null ? '' : q.question).replace(/\s+/g, ' ');
  const choices = (Array.isArray(q.choices) ? q.choices : []).map(c => String(c == null ? '' : c).replace(/\s+/g, ' ').trim());
  const hay = [stem].concat(choices, [String(q.answer == null ? '' : q.answer)]);
  for (const [name, re] of QF_RULES) {
    if (hardOnly && QF_SOFT.includes(name)) continue;
    for (const s of hay) if (s && re.test(s)) return name;
  }
  if (choices.length >= 3 && choices.every(c => QF_BARE_CHOICE.test(c))) return 'letter-only choices';
  return '';
}

// Splits a list of questions into {kept, dropped:[{q, reason}]}.
function qfSplit(list, hardOnly) {
  const kept = [], dropped = [];
  for (const q of Array.isArray(list) ? list : []) {
    const reason = qfVisualReason(q, hardOnly);
    if (reason) dropped.push({ q, reason }); else kept.push(q);
  }
  return { kept, dropped };
}
// END QUESTION_FILTER_CORE

  // A question the student edited (editedByUser) or wrote themselves (addedByUser; addedByOwner = written by whoever shared the deck)
  // was written or approved on purpose: never filter it.
  // (Kept outside the block above, which is copied into the Worker; the Worker never sees edited questions.)
  function reason(q, hardOnly) { return q && (q.editedByUser === true || q.addedByUser === true || q.addedByOwner === true) ? '' : qfVisualReason(q, hardOnly); }
  function split(list, hardOnly) {
    var kept = [], dropped = [];
    (Array.isArray(list) ? list : []).forEach(function (q) { var r = reason(q, hardOnly); if (r) dropped.push({ q: q, reason: r }); else kept.push(q); });
    return { kept: kept, dropped: dropped };
  }
  var api = { VERSION: QF_VERSION, reason: reason, split: split, RULES: QF_RULES.map(function (r) { return r[0]; }) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.QuestionFilter = api;
})(typeof window !== 'undefined' ? window : this);
