import { DurableObject } from 'cloudflare:workers';
// XRaySavvy study helper - Cloudflare Worker (module syntax)
// Receives study-note text from upload.html and asks Google Gemini (free tier)
// to write quiz questions, section summaries and explanations from it.
// Actions (POST JSON field "action"):
//   'questions' (default) {text, count, type, focus}      -> {questions[]}
//   'section'   {text, title, count, type}               -> {title, summary, keyPoints[], questions[]}
//   'explain'   {text, style:'simple'|'detail', summary} -> {explanation}
//   'ask'       {text, question, context}                -> {fromNotes, beyondNotes, masterList, unsure, blocked, answer, inNotes}
//               (notes first; general rad tech knowledge and the class master list in separate, labeled fields)
//   'ocr'       {images:[{data, mimeType}]}  (base64, 1-4) -> {text, pages[]}  reads photos/screenshots
//   'projections' {text}                                 -> {projections[]}  positioning projections found in the notes
//                 (every field is copied from the notes; anything not stated is exactly "not on slides")
// GET ?action=usage (Authorization: Bearer <Supabase access token>) -> owner-only usage counts.
//   Every request is counted in the UsageCounter Durable Object (SQLite, hourly UTC buckets, one row write per request).
// Question quality: questions that point at a picture, a label, a slide/page number or "the notes" are unanswerable in
//   a quiz (the student can't see the slides), so the prompts forbid them, the model flags them with requiresVisual,
//   and a deterministic filter (QUESTION_FILTER_CORE below, kept identical to question-filter.js) drops any that slip by.
// The Gemini key lives ONLY in the Worker
// secret GEMINI_API_KEY (Settings > Variables and Secrets). Never paste it here.

// ---- Settings you might change ----
// Free-tier Flash-Lite model (see https://ai.google.dev/gemini-api/docs/models).
// If Google retires it, swap in another free-tier model id, e.g. 'gemini-3.1-flash-lite'.
const MODEL = 'gemini-3.5-flash-lite';
const ALLOWED_ORIGINS = ['https://surge7210.github.io', 'https://xraysavvy.com', 'https://www.xraysavvy.com'];
const LOCALHOST_RE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const MAX_BODY_BYTES = 300 * 1024;  // whole request body
const MAX_TEXT_CHARS = 60000;       // text per request (the page sends ~25-40k chunks)
const MIN_TEXT_CHARS = 40;
const MAX_COUNT = 50;               // questions per request (the page splits bigger jobs)
const MAX_FOCUS_CHARS = 300;
const MAX_QUESTION_CHARS = 500;     // 'ask' question length
const MAX_SUMMARY_CHARS = 4000;     // summary sent back with 'explain'
const MAX_SECTION_QUESTIONS = 6;
const MAX_EXTRA = 6;                // spare questions requested per call to cover ones the picture filter drops
// Photo reading ('ocr'): the page shrinks each photo to ~1600px JPEG (~150-600 KB) before sending.
const MAX_OCR_BODY_BYTES = 8 * 1024 * 1024;   // whole 'ocr' request body
const MAX_OCR_IMAGES = 4;                     // photos per request (the page sends 1 at a time)
const MAX_IMAGE_B64_CHARS = 4 * 1024 * 1024;  // ~3 MB per photo after base64
const OCR_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const ACTIONS = ['questions', 'section', 'explain', 'ask', 'ocr', 'projections', 'tutor_describe', 'tutor_ask'];
// Tried when MODEL is overloaded/unavailable (HTTP 5xx or 404) or out of quota (HTTP 429).
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';
// Usage dashboard (admin.html). These are public values: the publishable key is already in auth.js.
const SUPABASE_URL = 'https://fnopntlihakgrydvwdge.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_e59T3yCSuMGmLxunWtdTbw_B1KGGsMs';
const OWNER_ID = 'd08e9b9c-3e14-45f5-8ad0-44df864ff0ee';
const geminiUrl = m => 'https://generativelanguage.googleapis.com/v1beta/models/' + m + ':generateContent';

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: { type: 'STRING', enum: ['mc', 'short'], description: "'mc' = multiple choice, 'short' = short answer" },
          question: { type: 'STRING' },
          choices: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Exactly 4 options for mc; empty array for short' },
          answerIndex: { type: 'INTEGER', description: 'Index (0-3) of the correct choice for mc (for a select-all question: the first correct index); -1 for short' },
          answerIndices: { type: 'ARRAY', items: { type: 'INTEGER' }, description: 'ONLY for a "select all that apply" question: the indexes of EVERY correct choice (2 or more). Empty array for every other question, including "All of the above" questions.' },
          answer: { type: 'STRING', description: 'The correct answer in a few words (select-all: the correct choices joined with "; ")' },
          explanation: { type: 'STRING', description: '1-3 sentences explaining why the answer is correct (mechanism or reasoning), based only on the provided text; not a restatement of the answer' },
          sourceHint: { type: 'STRING', description: 'Where in the notes this came from, e.g. "Slide 12" or "Page 3"' },
          answerUncertain: { type: 'BOOLEAN', description: 'true if you are NOT sure the answer you chose is right (for a graded exam: the question was marked wrong and no correction is visible, or the marks were unclear). false when the answer is clear from the text or from the marks on a graded exam.' },
          requiresVisual: { type: 'BOOLEAN', description: 'true if answering needs to SEE a picture, figure, diagram, photo, radiograph, label, arrow or slide (such a question should not be written at all). false if the question and its choices are fully answerable from words alone.' }
        },
        required: ['type', 'question', 'choices', 'answerIndex', 'answer', 'explanation', 'sourceHint', 'requiresVisual'],
        propertyOrdering: ['type', 'question', 'choices', 'answerIndex', 'answerIndices', 'answer', 'explanation', 'sourceHint', 'requiresVisual', 'answerUncertain']
      }
    }
  },
  required: ['questions']
};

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

function corsHeaders(origin) {
  const ok = origin && (ALLOWED_ORIGINS.includes(origin) || LOCALHOST_RE.test(origin));
  const h = {
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
  if (ok) h['Access-Control-Allow-Origin'] = origin;
  return { ok, headers: h };
}

function json(data, status, cors) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, cors.headers)
  });
}

// BEGIN MULTI_ANSWER_CORE
const MA_ALL_RE = /^\s*(?:\(?[a-h][.)]\s*)?(?:all|both)\s+(?:of\s+)?(?:the\s+)?(?:above|choices|answers|options|of these)(?:\s+(?:are\s+)?(?:correct|true))?\s*[.!]?\s*$/i;
const MA_NONE_RE = /^\s*(?:\(?[a-h][.)]\s*)?(?:none|neither)\s+of\s+(?:the\s+)?(?:above|choices|answers|options|these)(?:\s+(?:is|are)\s+(?:correct|true))?\s*[.!]?\s*$/i;
function maIsAllChoice(c) { return MA_ALL_RE.test(String(c == null ? '' : c)); }
function maIsNoneChoice(c) { return MA_NONE_RE.test(String(c == null ? '' : c)); }
// Letter combos that point at other choices: "Both A and B", "A and C", "A, B, and C", "A & D", "A and B only", "Choices A and B".
const MA_COMBO_RE = /^\s*(?:(?:choices?|options?|answers?)\s+)?(?:both\s+)?\(?([a-h])\)?(?:\s*(?:,\s*(?:and\s+)?|\s+and\s+|\s*&\s*|\s*\+\s*|\s*\/\s*|\s+or\s+)\(?([a-h])\)?)+(?:\s+only)?(?:\s+(?:are\s+)?(?:correct|true))?\s*[.!]?\s*$/i;
function maIsComboChoice(c) {
  const t = String(c == null ? '' : c), m = MA_COMBO_RE.exec(t);
  if (!m) return false;
  const letters = t.toUpperCase().replace(/\b(?:BOTH|AND|OR|ONLY|ARE|CORRECT|TRUE|CHOICES?|OPTIONS?|ANSWERS?)\b/g, ' ').match(/[A-H]/g) || [];
  return new Set(letters).size >= 2;
}
// A "meta" choice that talks about the other choices and so belongs LAST: All/Both/None/Neither of the above, letter combos.
// 0 = normal choice, 1 = all/both of the above or a letter combo, 2 = none/neither of the above (after the others).
function maMetaRank(c) { return maIsNoneChoice(c) ? 2 : (maIsAllChoice(c) || maIsComboChoice(c)) ? 1 : 0; }
function maIsMetaChoice(c) { return maMetaRank(c) > 0; }
// Display order for a list of choices: [{ c, i }] (i = stored index), already in the order to show (e.g. shuffled).
// Normal choices keep their order; meta choices move to the end (none-of-the-above after the others). Stable.
function maOrderForDisplay(list) {
  const l = Array.isArray(list) ? list : [], text = o => (o && typeof o === 'object' && 'c' in o) ? o.c : o;
  const normal = [], meta1 = [], meta2 = [];
  for (const o of l) { const r = maMetaRank(text(o)); (r === 2 ? meta2 : r === 1 ? meta1 : normal).push(o); }
  return normal.concat(meta1, meta2);
}
// Stored order: returns the new order as a list of OLD indexes, e.g. [0, 2, 3, 1]. Unchanged order = [0, 1, 2, ...].
function maStoredOrder(choices) {
  const idx = (Array.isArray(choices) ? choices : []).map((c, i) => i);
  return maOrderForDisplay(idx.map(i => ({ c: choices[i], i }))).map(o => o.i);
}
// Moves meta choices to the end of ONE question and remaps answerIndex / answerIndices (and original.*, if present) so the
// same choices stay correct. Everything else is kept. Returns the SAME object when nothing moves.
function maOrderChoices(q) {
  if (!q || typeof q !== 'object' || q.type !== 'mc' || !Array.isArray(q.choices) || q.choices.length < 2) return q;
  // Reorders one { choices, answerIndex, answerIndices } in place (on a copy); true if it moved anything.
  const fix = f => {
    if (!f || !Array.isArray(f.choices) || f.choices.length < 2) return false;
    const order = maStoredOrder(f.choices);
    if (order.every((old, k) => old === k)) return false;
    const map = {}; order.forEach((old, k) => { map[old] = k; });
    const remap = i => (Number.isInteger(i) && map[i] != null) ? map[i] : i;
    f.choices = order.map(old => f.choices[old]);
    if (Number.isInteger(f.answerIndex)) f.answerIndex = remap(f.answerIndex);
    if (Array.isArray(f.answerIndices)) f.answerIndices = f.answerIndices.map(remap).sort((a, b) => a - b);
    return true;
  };
  const o = Object.assign({}, q);
  const moved = fix(o);
  let origMoved = false;
  if (q.original && typeof q.original === 'object') {   // the AI's version gets the same treatment, so "restore" shows meta choices last too
    o.original = Object.assign({}, q.original);
    origMoved = fix(o.original);
    if (!origMoved) o.original = q.original;
  }
  return (moved || origMoved) ? o : q;
}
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

// BEGIN GRADED_EXAM_CORE
// Photos of a GRADED exam: the photo reader (OCR_PROMPT) writes the teacher's marks as tags next to the text:
//   "[PICKED]" after the choice the student chose, "[MARKED CORRECT]" / "[MARKED WRONG]" on the question line, and
//   "[CORRECTION: C]" or "[CORRECTION: text]" when the teacher wrote or circled the right answer.
// These helpers (1) tell the question writer to trust the marks and (2) double-check its answers against them afterwards,
// so a question the student got RIGHT can never be silently changed. Pure functions, unit-tested in tests/graded-exam.test.js.
const GRADED_TAG_RE = /\[(?:PICKED|MARKED CORRECT|MARKED WRONG|CORRECTION:[^\]]*)\]/gi;
function gxHasMarks(text) { return /\[(?:PICKED|MARKED CORRECT|MARKED WRONG|CORRECTION:)/i.test(String(text || '')); }
function gxStrip(s) { return String(s == null ? '' : s).replace(GRADED_TAG_RE, ' ').replace(/\s+/g, ' ').trim(); }
function gxNorm(s) { return gxStrip(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
function gxWords(s) { return new Set(gxNorm(s).split(' ').filter(w => w.length > 2)); }
function gxSim(a, b) {
  const A = gxWords(a), B = gxWords(b); if (!A.size || !B.size) return 0;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}
// Splits the exam text into question blocks and reads the marks in each: [{ stem, choices:[{letter,text}], picked, correct, wrong, correction }]
function gxParse(text) {
  const blocks = []; let cur = null;
  const startRe = /^\s*(?:Q(?:uestion)?\.?\s*)?\d{1,3}\s*[.)]\s+(.*)$/i, choiceRe = /^\s*(?:[-•*]\s*)?\(?([A-Ha-h])[.)]\s+(.*)$/;
  for (const line of String(text || '').split(/\r?\n/)) {
    const s = startRe.exec(line);
    if (s) { cur = { stem: gxStrip(s[1]), choices: [], picked: null, picks: [], correct: false, wrong: false, correction: '' }; blocks.push(cur); }
    else if (/^\s*---\s*(?:Photo|Slide|Page)\s*\d+\s*---\s*$/i.test(line)) { cur = null; continue; }
    if (!cur) continue;
    const c = !s && choiceRe.exec(line);
    if (c) {
      const ch = { letter: c[1].toUpperCase(), text: gxStrip(c[2]) };
      cur.choices.push(ch);
      if (/\[PICKED\]/i.test(line)) { cur.picks.push(ch); if (!cur.picked) cur.picked = ch; }   // select-all exams: several picks
    } else if (!s && !cur.choices.length && line.trim() && !/\[(?:MARKED|CORRECTION)/i.test(line)) {
      cur.stem = (cur.stem + ' ' + gxStrip(line)).trim();   // a stem that wraps onto a second line
    }
    if (/\[MARKED CORRECT\]/i.test(line)) cur.correct = true;
    if (/\[MARKED WRONG\]/i.test(line)) cur.wrong = true;
    const k = /\[CORRECTION:\s*([^\]]*)\]/i.exec(line); if (k) cur.correction = k[1].trim();
  }
  return blocks.filter(b => b.choices.length >= 2 || b.correct || b.wrong);
}
// The choice text the exam says is right, or '' if the marks don't say.
function gxTrusted(b) {
  if (b.correction) {
    const m = /^\(?([A-Ha-h])\)?(?:[.):]\s*(.*))?$/.exec(b.correction.trim());
    if (m) { const ch = b.choices.find(c => c.letter === m[1].toUpperCase()); if (ch) return ch.text; if (m[2]) return gxStrip(m[2]); }
    return gxStrip(b.correction);
  }
  if (b.correct && !b.wrong && b.picked) return b.picked.text;
  return '';
}
// Every choice text the exam says is right: 2+ for a select-all question (several [PICKED] choices on a question marked
// correct, or a correction listing several letters such as "A, C" / "A and C"); otherwise [gxTrusted(b)] or [].
function gxTrustedSet(b) {
  if (b.correction) {
    const t = b.correction.trim();
    if (/^\(?[A-Ha-h]\)?(?:\s*(?:,|&|and|\+|\/)\s*\(?[A-Ha-h]\)?)+\.?$/i.test(t)) {
      const letters = t.toUpperCase().replace(/AND/g, ' ').match(/[A-H]/g) || [];
      const texts = [];
      for (const L of letters) { const ch = b.choices.find(c => c.letter === L); if (!ch) return [gxStrip(t)]; if (texts.indexOf(ch.text) < 0) texts.push(ch.text); }
      if (texts.length >= 2) return texts;
    }
  } else if (b.correct && !b.wrong && b.picks && b.picks.length >= 2) return b.picks.map(c => c.text);
  const one = gxTrusted(b);
  return one ? [one] : [];
}
// Checks the AI's finished questions against the marks. Changes only multiple choice questions that match an exam question.
// Returns { questions, fixed, flagged }.
function gxApply(questions, text) {
  const out = { questions, fixed: 0, flagged: 0 };
  if (!gxHasMarks(text)) return out;
  const blocks = gxParse(text);
  for (const q of questions) {
    if (!q || q.type !== 'mc' || !Array.isArray(q.choices) || q.choices.length < 2) continue;
    const qn = q.choices.map(gxNorm);
    let best = null, bestScore = 0;
    for (const b of blocks) {
      const bn = new Set(b.choices.map(c => gxNorm(c.text)));
      let n = 0; for (const c of qn) if (bn.has(c)) n++;
      if (n < Math.max(2, Math.ceil(qn.length * 0.75))) continue;
      const stem = gxSim(q.question, b.stem);
      if (qn.length < 3 && stem < 0.5) continue;           // True/False style choices match everything: the stem must match too
      const score = n + stem;
      if (score > bestScore) { best = b; bestScore = score; }
    }
    if (!best) continue;
    const tset = gxTrustedSet(best);
    if (tset.length >= 2) {
      // Select-all exam question: keep EVERY marked answer.
      const at = tset.map(t => qn.indexOf(gxNorm(t)));
      if (at.some(i => i < 0)) { q.answerUncertain = true; q.uncertainReason = 'The AI reworded this question and could not match it to the answers marked on your exam.'; out.flagged++; continue; }
      const set = at.slice().sort((a, b) => a - b), before = maCorrect(q).join();
      q.answerIndices = set; q.answerIndex = set[0]; q.answer = set.map(i => q.choices[i]).join('; ');
      if (before !== set.join()) out.fixed++;
      q.answerUncertain = false; delete q.uncertainReason;
      q.gradedFrom = best.correction ? 'correction' : 'marked';
      continue;
    }
    const trusted = tset[0] || '', tn = gxNorm(trusted);
    if (tn) {
      const at = qn.indexOf(tn);
      if (at < 0) { q.answerUncertain = true; q.uncertainReason = 'The AI reworded this question and could not match it to the answer marked on your exam.'; out.flagged++; continue; }
      if (at !== q.answerIndex || maIsMulti(q)) { q.answerIndex = at; q.answer = q.choices[at]; out.fixed++; }
      delete q.answerIndices;
      q.answerUncertain = false; delete q.uncertainReason;
      q.gradedFrom = best.correction ? 'correction' : 'marked';
    } else if (best.wrong) {
      // Marked wrong and no correction visible: the AI's pick is a guess, so say so (and never keep the answer the teacher marked wrong).
      const pick = best.picked ? gxNorm(best.picked.text) : '';
      q.answerUncertain = true;
      q.uncertainReason = q.uncertainReason || 'You got this one wrong and no correction was visible on the exam, so the AI picked the answer. Please double-check it.';
      out.flagged++;
    }
  }
  return out;
}
// END GRADED_EXAM_CORE

const GRADED_EXAM_RULE = [
  'GRADED EXAM RULES (the notes contain a graded exam; the teacher\'s marks were written as tags: [PICKED] after the choice the student chose, [MARKED CORRECT] or [MARKED WRONG] on the question line, [CORRECTION: ...] for the teacher\'s right answer):',
  '- A question tagged [MARKED CORRECT]: the correct answer is the choice tagged [PICKED]. Keep that exact choice as the answer even if you would have chosen another. Never change or "fix" it.',
  '- A question tagged [MARKED WRONG] with a [CORRECTION: ...]: the correct answer is the teacher\'s correction (a letter means that choice).',
  '- A question tagged [MARKED WRONG] with no correction: the [PICKED] choice is wrong. Choose among the other choices only if the notes make it clear; if you are not sure, still give your best pick but set answerUncertain to true.',
  '- A question with no tags: only write it if the answer is clear from the text; otherwise skip it. Set answerUncertain to true whenever you are not sure the answer is right.',
  '- A select-all-that-apply exam question (several choices tagged [PICKED] on a question tagged [MARKED CORRECT], or a correction listing several letters such as [CORRECTION: A, C]): every one of those choices is correct. Put ALL their indexes in answerIndices (answerIndex = the first of them).',
  '- Keep each exam question and its choices as written (you may tidy spelling). Never put the tags, "PICKED", "MARKED" or "CORRECTION" in any question, choice or explanation.'
].join('\n');

// "Select all that apply" (several correct choices) vs "All of the above" (ONE correct choice), the way rad tech exams use them.
const SELECT_ALL_RULE = [
  'SELECT-ALL QUESTIONS (multiple choice only): most multiple choice questions have exactly ONE correct choice and answerIndices = [].',
  '- When the notes list several items that together answer one question (e.g. what is necessary for the production of x-rays), you MAY write a "select all that apply" question: 4 choices, 2 or 3 of them correct, answerIndices = the indexes of every correct choice, answerIndex = the first of them, answer = the correct choices joined with "; ". Keep these rare: at most about 1 in 6 multiple choice questions, and none if the notes do not fit.',
  '- Never put "All of the above" or "None of the above" in a select-all question. Do not write "select all that apply" in the question text; the app adds that label.',
  '- ALWAYS put "All of the above", "None of the above" and letter combinations such as "Both A and B" or "A and C" as the LAST choice (if both an "All" and a "None" choice appear, "None of the above" goes last), so the student can see that it refers to the choices above it.',
  '- "All of the above" questions are SINGLE answer: when every listed item is correct you may instead make the last choice "All of the above" and make it the one correct choice (answerIndex = its index, answerIndices = []). Use this occasionally too.'
].join('\n');

// The student takes the quiz WITHOUT the slides/pictures in front of them. Used by every question prompt.
const TEXT_ONLY_RULE = [
  'TEXT-ONLY RULE (very important): the student answers on their own, with NO access to the slides, pages, pictures or the notes. Every question and every answer choice must be fully answerable from words alone.',
  '- The notes are extracted TEXT only. Pictures, photos, radiographs, anatomy drawings, diagrams, charts and logos on the slides are NOT visible to you or to the student. Never write a question about what a picture looks like or shows, and never guess what a picture contains.',
  '- NEVER write: "what is shown in the image", "identify the structure labeled A / indicated by the arrow / circled", "which projection is pictured", "this radiograph / this image / the figure / the diagram / the chart above", "as shown", "in the picture below", "on slide 5", "on page 12", "Figure 3-2", "according to the notes/slides", or a choice list that is just letters or numbers ("A, B, C, D") that refer to labels on a picture.',
  '- If a fact in the text is only a caption, label, figure number or heading with no explanation, skip it. If the text of a slide is mostly labels for a picture, do not make questions from those labels unless the text itself explains the fact.',
  '- Name the anatomy, structure, projection or concept directly in the question ("Which bone forms the lateral malleolus?"), never "this" or "the one shown". Conceptual imaging questions (image receptor, image quality, contrast, density, exposure factors, positioning rules) are fine because they need no picture.',
  '- Do not ask about slide or page numbers, titles of slides, file names, copyright or publication notices, course numbers or textbook editions.',
  '- Set requiresVisual to false for every question you return. If you cannot write a question that is answerable without seeing a picture, write a different question instead.'
].join('\n');

function buildPrompt(text, count, type, focus) {
  const typeRule = type === 'mc'
    ? 'Every question must be multiple choice (type "mc") with exactly 4 choices.'
    : type === 'short'
      ? 'Every question must be short answer (type "short"): choices = [] and answerIndex = -1. The answer should be a short phrase (1-6 words) a student could type.'
      : 'Mix the types: about half multiple choice (type "mc", exactly 4 choices) and half short answer (type "short", choices = [], answerIndex = -1, answer of 1-6 words).';
  const focusRule = focus
    ? 'The student wants extra focus on: "' + focus + '". Prefer questions about that if the notes cover it; otherwise use the most important facts.'
    : 'Cover the most important, testable facts spread across the whole text.';
  return [
    'You are writing study quiz questions for a radiologic technology student.',
    'Write exactly ' + count + ' questions from the study notes below.',
    'IMPORTANT: Use ONLY facts stated in the provided text. Do not add outside knowledge. If the text does not support a question, do not ask it.',
    typeRule,
    focusRule,
    'For multiple choice: wrong choices must be plausible but clearly wrong according to the text; vary the position of the correct answer; answer must equal choices[answerIndex] (except select-all questions, see below).',
    type === 'short' ? '' : SELECT_ALL_RULE,
    'Each explanation: 1-3 sentences that explain WHY the answer is correct (the mechanism, cause, or reasoning), not just a restatement of the answer. Use only facts stated in the text (e.g. if the text says the K-shell binding energy of tungsten is 69.5 keV, explain that about 70 kVp is needed so the incoming electron has enough energy to eject a K-shell electron). If the text gives no reason, add the closest supporting context from the text (what it relates to, what it affects, or how it is used) and never invent facts or numbers. Do not include page or slide labels in the explanation. sourceHint: the slide or page label (e.g. "Slide 12", "Page 3") from the markers in the text if present, otherwise a short topic name.',
    TERM_LIST_RULE,
    'No duplicate questions. Do not ask about file names or formatting.',
    TEXT_ONLY_RULE,
    gxHasMarks(text) ? GRADED_EXAM_RULE : '',
    '',
    '=== STUDY NOTES START ===',
    text,
    '=== STUDY NOTES END ==='
  ].join('\n');
}

function cleanStr(v, max) {
  return (typeof v === 'string' ? v : v == null ? '' : String(v)).replace(/\s+/g, ' ').trim().slice(0, max);
}

function sanitize(list, wantType, stats) {
  const out = [];
  const seen = new Set();
  for (const q of Array.isArray(list) ? list : []) {
    if (!q || typeof q !== 'object') continue;
    const question = gxStrip(cleanStr(q.question, 700)).slice(0, 600);
    if (!question) continue;
    const key = question.toLowerCase();
    if (seen.has(key)) continue;
    let choices = Array.isArray(q.choices) ? q.choices.map(c => gxStrip(cleanStr(c, 400)).slice(0, 300)).filter(Boolean).slice(0, 6) : [];
    let type = q.type === 'mc' || q.type === 'short' ? q.type : (choices.length >= 2 ? 'mc' : 'short');
    if (wantType === 'mc') type = 'mc';
    let answer = cleanStr(q.answer, 300);
    let answerIndex = Number.isInteger(q.answerIndex) ? q.answerIndex : -1;
    let answerIndices = null;
    if (type === 'mc') {
      if (choices.length < 2) {
        if (wantType === 'mc') continue;
        type = 'short'; choices = []; answerIndex = -1;
      } else {
        const multi = q.answerIndices !== undefined ? maIdx(q.answerIndices, choices.length) : [];
        if ((answerIndex < 0 || answerIndex >= choices.length) && multi.length >= 2) answerIndex = multi[0];
        if (answerIndex < 0 || answerIndex >= choices.length) {
          answerIndex = choices.findIndex(c => c.toLowerCase() === answer.toLowerCase());
          if (answerIndex < 0) continue;
        }
        answer = choices[answerIndex];
        if (multi.length >= 2) {   // select-all: keep every correct index ("All of the above" sets collapse to one answer)
          const m = maNormalize({ type, choices, answerIndex, answer, answerIndices: multi });
          answerIndex = m.answerIndex; answer = m.answer; answerIndices = m.answerIndices || null;
        }
      }
    } else {
      choices = []; answerIndex = -1;
    }
    if (!answer) continue;
    // Drop anything that needs a picture / label / slide the student can't see (see QUESTION_FILTER_CORE).
    if (qfVisualReason({ question, choices, answer, requiresVisual: q.requiresVisual })) { if (stats) stats.dropped = (stats.dropped || 0) + 1; continue; }
    seen.add(key);
    const item = {
      type, question, choices, answerIndex, answer,
      explanation: gxStrip(cleanStr(q.explanation, 900)).slice(0, 800),
      sourceHint: cleanStr(q.sourceHint, 80)
    };
    if (answerIndices && answerIndices.length >= 2) item.answerIndices = answerIndices;
    if (q.answerUncertain === true) { item.answerUncertain = true; item.uncertainReason = cleanStr(q.uncertainReason, 200) || 'The AI was not sure of this answer. Please double-check it.'; }
    out.push(item);
  }
  return out;
}

// Same question object as above, reused inside the section schema.
const QUESTION_ITEM = RESPONSE_SCHEMA.properties.questions.items;

const SECTION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING', description: 'Short section title (2-8 words) taken from the notes headings' },
    summary: { type: 'STRING', description: '80-150 words. Plain sentences. Wrap the most important key terms in **double asterisks**.' },
    keyPoints: { type: 'ARRAY', items: { type: 'STRING' }, description: '3-5 short bullet facts to remember' },
    questions: { type: 'ARRAY', items: QUESTION_ITEM }
  },
  required: ['title', 'summary', 'keyPoints', 'questions'],
  propertyOrdering: ['title', 'summary', 'keyPoints', 'questions']
};

const EXPLAIN_SCHEMA = {
  type: 'OBJECT',
  properties: { explanation: { type: 'STRING' } },
  required: ['explanation']
};

const ASK_SCHEMA = {
  type: 'OBJECT',
  properties: {
    blocked: { type: 'BOOLEAN', description: 'true only if the question contains or asks about a real patient\'s identifying or medical details' },
    fromNotes: { type: 'STRING', description: 'What the notes say that answers the question (1-5 short sentences, may cite the slide/page). Empty string if the notes do not cover it.' },
    beyondNotes: { type: 'STRING', description: 'Extra answer from general radiologic technology knowledge, only when the notes do not fully answer it. Empty string if not needed.' },
    masterList: { type: 'STRING', description: 'The matching class master list values, copied exactly, only when the question is about one of those projections. Empty string otherwise.' },
    unsure: { type: 'BOOLEAN', description: 'true if the general-knowledge part is uncertain' }
  },
  required: ['blocked', 'fromNotes', 'beyondNotes', 'masterList', 'unsure'],
  propertyOrdering: ['blocked', 'fromNotes', 'beyondNotes', 'masterList', 'unsure']
};
// Compact copy of the class master projection list (radiographic-projections/projections.json).
const CLASS_MASTER_LIST = "Hand PA | CR Perpendicular (0°) | at 3rd MCP joint | rot none\nHand PA Oblique | CR Perpendicular (0°) | at 3rd MCP joint | rot 45°\nHand Lateral | CR Perpendicular (0°) | at 2nd MCP joint | rot none\nWrist PA | CR Perpendicular (0°) | at Midcarpal area | rot none\nWrist PA Oblique | CR Perpendicular (0°) | at Midcarpal area | rot 45°\nWrist Lateral | CR Perpendicular (0°) | at Wrist joint | rot none\nWrist PA Ulnar Deviation | CR Perpendicular (0°) | at Scaphoid | rot none\nFingers PA | CR Perpendicular (0°) | at PIP joint | rot none\nFingers PA Oblique | CR Perpendicular (0°) | at PIP joint | rot 45°\nFingers Lateral | CR Perpendicular (0°) | at PIP joint | rot none\nThumb AP | CR Perpendicular (0°) | at 1st MCP joint | rot none\nThumb PA Oblique | CR Perpendicular (0°) | at 1st MCP joint | rot 45°\nThumb Lateral | CR Perpendicular (0°) | at 1st MCP joint | rot none\nForearm AP | CR Perpendicular (0°) | at Mid-forearm | rot none\nForearm Lateral | CR Perpendicular (0°) | at Mid-forearm | rot none\nElbow AP | CR Perpendicular (0°) | at Elbow joint | rot none\nElbow AP Oblique (Medial Rotation) | CR Perpendicular (0°) | at Elbow joint | rot 45° medial\nElbow AP Oblique (Lateral Rotation) | CR Perpendicular (0°) | at Elbow joint | rot 45° lateral\nElbow Lateral | CR Perpendicular (0°) | at Elbow joint | rot none\nHumerus AP | CR Perpendicular (0°) | at Mid-humerus | rot none\nHumerus Lateral | CR Perpendicular (0°) | at Mid-humerus | rot none\nShoulder AP (External Rotation) | CR Perpendicular (0°) | at 1 inch inferior to coracoid process | rot none\nShoulder AP Oblique (Grashey Method) | CR Perpendicular (0°) | at 2 inches medial and 2 inches inferior to the superolateral border | rot 35–45°\nShoulder Inferosuperior Axial | CR 15–30° cephalic | at Through the axilla to the AC joint | rot none\nScapula AP | CR Perpendicular (0°) | at Mid-scapula (2 inches inferior to coracoid process) | rot none\nScapula Lateral | CR Perpendicular (0°) | at Mid-medial scapular border | rot 45–60°\nClavicle AP | CR Perpendicular (0°) | at Midshaft | rot none\nClavicle AP Axial | CR 15–30° cephalic | at Midshaft | rot none\nAC Joint AP (Pearson Method) | CR Perpendicular (0°) | at MSP at the level of the AC joint | rot none\nToes AP Axial | CR 15° posteriorly (toward the heel) | at 3rd MTP joint | rot none\nToes AP Oblique (Medial Rotation) | CR Perpendicular (0°) | at 3rd MTP joint | rot 30–45°\nToes Lateral | CR Perpendicular (0°) | at IP joint of the great toe / PIP joint of the lesser toes | rot none\nFoot AP Axial | CR 10° toward the heel (posteriorly) | at Base of the third metatarsal | rot none\nFoot AP Oblique (Medial Rotation) | CR Perpendicular (0°) | at Base of the third metatarsal | rot 30°\nFoot Lateral (Mediolateral) | CR Perpendicular (0°) | at Base of the first metatarsal | rot none\nCalcaneus Axial (Plantodorsal) | CR 40° cephalic (toward the heel) | at Entering the base of the third metatarsal | rot none\nCalcaneus Lateral (Mediolateral) | CR Perpendicular (0°) | at 1 inch distal to the medial malleolus | rot none\nAnkle AP | CR Perpendicular (0°) | at Ankle joint, midway between the malleoli | rot none\nAnkle AP Oblique (Medial Rotation) Mortise | CR Perpendicular (0°) | at Ankle joint, midway between the malleoli | rot 15–20° internal\nAnkle AP Oblique (Lateral Rotation) | CR Perpendicular (0°) | at Ankle joint, midway between the malleoli | rot 45° lateral\nAnkle Lateral (Mediolateral) | CR Perpendicular (0°) | at Medial malleolus | rot none\nLower Leg AP | CR Perpendicular (0°) | at Midpoint of lower leg/tib/fib | rot none\nLower Leg Lateral | CR Perpendicular (0°) | at Midpoint of lower leg/tib/fib | rot none\nKnee AP | CR Based on ASIS-to-tabletop measurement: <19 cm = 3–5° caudal; 19–24 cm = perpendicular; >24 cm = 3–5° cephalic | at 1/2 inch inferior to the patellar apex | rot none\nKnee AP Oblique (Medial Rotation) | CR Based on ASIS-to-tabletop measurement: <19 cm = 3–5° caudal; 19–24 cm = perpendicular; >24 cm = 3–5° cephalic (same ASIS rules as Knee AP) | at 1/2 inch inferior to the patellar apex | rot 45° medial | CR given in source as 'same ASIS rules'; written out from Knee AP\nKnee AP Oblique (Lateral Rotation) | CR Based on ASIS-to-tabletop measurement: <19 cm = 3–5° caudal; 19–24 cm = perpendicular; >24 cm = 3–5° cephalic (same ASIS rules as Knee AP) | at 1/2 inch inferior to the patellar apex | rot 45° lateral | CR given in source as 'same ASIS rules'; written out from Knee AP\nKnee Lateral | CR 5–7° cephalic | at 1 inch distal to the medial femoral epicondyle | rot none\nKnee Tangential (Settegast/Sunrise) | CR 15–20° cephalic | at Patellofemoral joint space | rot none\nPatella PA | CR Perpendicular (0°) | at Mid-popliteal area, exiting the patella | rot Usually 5–10° lateral rotation of the heel\nPatella Lateral | CR Perpendicular (0°) | at Mid-patellofemoral joint | rot none\nPatella Tangential (Settegast/Sunrise) | CR 15–20° cephalic | at Patellofemoral joint space | rot none\nFemur AP | CR Perpendicular (0°) | at Mid-femur | rot none\nFemur Lateral | CR Perpendicular (0°) | at Mid-femur | rot none\nPelvis AP | CR Perpendicular (0°) | at Midway between ASIS and pubic symphysis (2 inches inferior to ASIS / 2 inches superior to pubic symphysis) on MSP | rot Medially rotate feet 15–20°\nPelvis AP Oblique (Modified Cleaves / Bilateral Frog Leg) | CR Perpendicular (0°) | at Bilateral: 1 inch superior to pubic symphysis on MSP; Unilateral: femoral neck | rot Abduct thighs 45° if possible | non-routine/trauma\nHip AP Pelvis | CR Perpendicular (0°) | at Midway between ASIS and pubic symphysis (2 inches inferior to ASIS / 2 inches superior to pubic symphysis) on MSP | rot Medially rotate feet 15–20° | Source: 'same as Pelvis AP'; values copied from Pelvis AP\nHip AP Oblique (Modified Cleaves / Frog Leg) | CR Perpendicular (0°) | at Bilateral: 1 inch superior to pubic symphysis on MSP; Unilateral: femoral neck | rot Abduct thighs 45° if possible | non-routine/trauma | Source: 'same as above'; values copied from Pelvis AP Oblique (Modified Cleaves / Bilateral Frog Leg)\nHip AP | CR Perpendicular (0°) | at 2.5 inches distal on line perpendicular to midpoint of ASIS–pubic symphysis line (femoral neck) | rot Medially rotate 15–20°\nHip Lateral (Lauenstein) | CR Perpendicular (0°) | at Through hip joint, midway between ASIS and pubic symphysis | rot none\nHip Axiolateral (Danelius-Miller / X-table) | CR Horizontal, perpendicular to long axis of femoral neck | at Enters groin midway, 2.5 inches below localization lines | rot none | non-routine/trauma\nHip Modified Axiolateral (Clements-Nakayama) | CR Perpendicular (0°); tube angled 15° posteriorly | at Femoral neck | rot Neutral or external rotation | non-routine/trauma | v1.1: CR and location corrected per user\nSoft Tissue Neck AP | CR Perpendicular (0°) | at MSP at laryngeal prominence (C4) or manubrium | rot none\nSoft Tissue Neck Lateral | CR Horizontal and perpendicular (0°) | at MCP at laryngeal prominence (C4) or jugular notch level | rot none\nChest PA | CR Perpendicular (0°) | at MSP at T7 (inferior angle of scapula) | rot none\nChest Lateral (Left preferred) | CR Perpendicular (0°) | at MCP at T7 | rot none\nChest Portable AP | CR Perpendicular (0°) | at MSP at T7 (3 inches below jugular notch) | rot none\nSternum PA Oblique (RAO) | CR Perpendicular (0°) | at Elevated side at T7, ~1 inch lateral to MSP | rot RAO 15–20°\nSternum Lateral | CR Perpendicular (0°) | at Lateral border of mid-sternum | rot none\nSternoclavicular Articulations PA | CR Perpendicular (0°) | at MSP at T3 | rot none\nSternoclavicular Articulations PA Oblique | CR Perpendicular (0°) | at T2–T3 level, 1–2 inches lateral to MSP toward side up | rot RAO/LAO 10–15°\nRibs PA Chest | CR Perpendicular (0°) | at MSP at T7 | rot none\nRibs AP/PA above diaphragm | CR Perpendicular (0°) | at MSP ~T7 | rot none\nRibs AP/PA below diaphragm | CR Perpendicular (0°) | at MSP halfway between xiphoid and lower rib margin | rot none\nRibs AP Oblique | CR Perpendicular (0°) | at Halfway between MSP and lateral surface of body side up (T7 upper / xiphoid–lower margin lower) | rot 45° RPO/LPO\nCervical Spine Lateral (Grandy) | CR Horizontal and perpendicular (0°) | at Coronal plane through mastoid tip at C4 | rot none\nCervical Spine AP Axial | CR 15–20° cephalad | at Through C4 (near thyroid cartilage) | rot none\nCervical Spine AP Open Mouth | CR Perpendicular (0°) | at Midpoint of open mouth at axis level | rot none\nCervical Spine AP Axial Oblique | CR 15–20° cephalic | at To C4 | rot 45° RPO/LPO\nCervical Spine Swimmer’s | CR Perpendicular (0°) (or 3–5° caudal) | at C7–T1 disk space | rot none | non-routine/trauma\nCervical Spine AP Dens (Fuchs) | CR Perpendicular (0°) | at MSP at mastoid tips just distal to chin tip | rot none | non-routine/trauma\nCervical Spine Lateral Hyperflexion/Hyperextension | CR Horizontal and perpendicular (0°) | at To C4 | rot none | non-routine/trauma\nThoracic Spine AP | CR Perpendicular (0°) | at MSP halfway between jugular notch and xiphoid (~T7) | rot none\nThoracic Spine Lateral | CR Perpendicular (0°) if spine is horizontal; if the vertebral column is not elevated to a horizontal plane in the recumbent position, 10° cephalic for females / 15° cephalic for males | at Posterior half of thorax at T7 | rot none\nThoracic Spine Cervicothoracic Region Lateral (Swimmer's Technique) | CR Perpendicular (0°) (or 3–5° caudal) | at C7–T1 disk space | rot none | Routine for thoracic spine; values copied from Cervical Swimmer’s\nThoracic Spine AP Oblique | CR Perpendicular (0°) | at Exiting T7 | rot 20° posterior | non-routine/trauma\nScoliosis Series PA | CR Perpendicular (0°) | at Midpoint of IR | rot none\nLumbar Spine AP | CR Perpendicular (0°) | at Iliac crest (lumbosacral) or 1.5 inches above (lumbar only) | rot none\nLumbar Spine Left Lateral | CR Perpendicular (0°) | at Same as AP | rot none\nLumbar Spine Lateral L5-S1 Spot | CR Perpendicular (0°) if horizontal; else 8° caudal women / 5° caudal men | at 2 inches posterior to ASIS and 1.5 inches inferior to iliac crest | rot none\nLumbar Spine AP Oblique | CR Perpendicular (0°) | at 2 inches medial to elevated ASIS + 1.5 inches above crest (or midway for L5-S1) | rot 45° RPO/LPO | non-routine/trauma\nSI Joints AP Axial (Ferguson) | CR 30° cephalic male / 35° female | at MSP 2–2.5 inches inferior to ASIS | rot none\nSI Joints AP Oblique | CR Perpendicular (0°) | at 1 inch medial to elevated ASIS | rot RPO/LPO 25–30°\nSacrum/Coccyx Sacrum AP Axial Supine | CR 15° cephalic | at MSP 2 inches superior to pubic symphysis | rot none\nSacrum/Coccyx Sacrum AP Axial Prone | CR 15° caudal | at Level of sacral curve | rot none\nSacrum/Coccyx Coccyx AP Axial Supine | CR 10° caudal | at MSP 2 inches superior to pubic symphysis | rot none\nSacrum/Coccyx Coccyx AP Axial Prone | CR 10° cephalic | at Level of palpable coccyx | rot none\nSacrum/Coccyx Sacrum Lateral | CR Perpendicular (0°) | at 3.5 inches posterior to ASIS | rot none\nSacrum/Coccyx Coccyx Lateral | CR Perpendicular (0°) | at 3.5 inches posterior and 2 inches inferior to ASIS | rot none\nSacrum/Coccyx Both Lateral | CR Perpendicular (0°) | at 3.5 inches posterior to ASIS and 1 inch inferior to ASIS | rot none\nAbdomen PA Chest | CR Perpendicular (0°) | at MSP at T7 | rot none\nAbdomen AP Upright | CR Horizontal and perpendicular (0°) | at 2 inches above iliac crest on MSP | rot none\nAbdomen AP Supine KUB | CR Perpendicular (0°) | at Iliac crest on MSP | rot none\nAbdomen PA/AP High Transverse | CR Perpendicular (0°) | at Halfway between xiphoid and lower rib margin on MSP | rot none\nEsophagus PA/AP Oblique Swallow | CR Perpendicular (0°) | at 2 inches lateral to MSP at T5–T6 on elevated side | rot RAO/LPO 35–40°\nEsophagus Lateral Swallow | CR Perpendicular (0°) | at MCP at T5–T6 | rot none\nEsophagus AP/PA Swallow | CR Perpendicular (0°) | at MSP at T5–T6 | rot none | non-routine/trauma\nUGI PA/AP | CR Perpendicular (0°) | at 1–2 inches above lower rib margin, midway between vertebral column and left lateral abdomen | rot none\nUGI Lateral (Right) | CR Perpendicular (0°) | at 1–2 inches above lower rib margin, midway between MCP and anterior abdomen | rot none\nUGI PA Oblique (RAO) | CR Perpendicular (0°) | at 1–2 inches above lower rib margin on elevated side | rot RAO 40–70°\nUGI AP Oblique (LPO) | CR Perpendicular (0°) | at Midway between xiphoid and lower rib margin on elevated side | rot LPO 30–60° | non-routine/trauma";
const POSITIONING_RE = /\b(projections?|views?|position(ing|ed)?|cr\b|central ray|angle[ds]?|cephal\w*|caud\w*|rotat\w*|obliques?|lateral|\bap\b|\bpa\b|axial|tangential|center(ed|ing)?|centr\w*|perpendicular|degrees?|°|hand|wrist|finger|thumb|forearm|elbow|humerus|shoulder|scapula|clavicle|ac joint|toes?|foot|feet|calcaneus|ankle|leg|knee|patella|femur|pelvis|hip|chest|sternum|sternoclavicular|ribs?|spine|cervical|thoracic|lumbar|sacrum|coccyx|si joints?|abdomen|kub|esophag\w*|stomach|ugi|small bowel|barium|enema)\b/i;

// Extra guidance for vocabulary handouts (e.g. "Term -- definition" lines from a photographed handout).
const TERM_LIST_RULE = 'If the notes are (or include) a terminology/vocabulary list of term-definition pairs, quiz the pairs in both directions: "Which term means <definition>?" and "What does <term> mean?" / "Define <term>". For those multiple choice questions, take the wrong choices from OTHER terms (or other definitions) on the same list so they are plausible. Short answer questions on a term list must give the definition and ask for the term (answer = just the term); never make a short answer question whose answer is a whole definition. Spread questions across different terms instead of repeating a term.';

const NOTES_ONLY = 'IMPORTANT: Use ONLY facts stated in the provided notes. Do not add outside knowledge or invent numbers, angles or steps. Keep medical and technical accuracy: never change a fact to make it simpler.';

function notesBlock(text, label) {
  return ['', '=== ' + (label || 'STUDY NOTES') + ' START ===', text, '=== ' + (label || 'STUDY NOTES') + ' END ==='].join('\n');
}

function buildSectionPrompt(text, title, count, type) {
  const typeRule = type === 'mc'
    ? 'Every question is multiple choice (type "mc") with exactly 4 choices.'
    : type === 'short'
      ? 'Every question is short answer (type "short"): choices = [], answerIndex = -1, answer of 1-6 words.'
      : 'Mix multiple choice (type "mc", exactly 4 choices) and short answer (type "short", choices = [], answerIndex = -1, answer of 1-6 words).';
  return [
    'You are a friendly tutor helping a radiologic technology student learn one section of their class notes.',
    title ? 'The section is probably about: "' + title + '".' : '',
    NOTES_ONLY,
    'Return:',
    '- title: a short, clear title for this section (2-8 words) based on its headings.',
    '- summary: a smart summary of 80-150 words that teaches the main ideas in order, in plain sentences. Wrap the most important key terms in **double asterisks** (about 3-8 terms).',
    '- keyPoints: 3-5 short bullet facts worth memorizing (no asterisks).',
    '- questions: exactly ' + count + ' quiz questions covering the most testable facts in THIS section only. ' + typeRule,
    'For multiple choice: wrong choices must be plausible but clearly wrong according to the notes; vary the position of the correct answer; answer must equal choices[answerIndex] (except select-all questions, see below).',
    type === 'short' ? '' : SELECT_ALL_RULE,
    'Each explanation: 1-3 sentences that explain WHY the answer is correct (the mechanism, cause, or reasoning), not just a restatement of the answer. Use only facts stated in the text (e.g. if the text says the K-shell binding energy of tungsten is 69.5 keV, explain that about 70 kVp is needed so the incoming electron has enough energy to eject a K-shell electron). If the text gives no reason, add the closest supporting context from the text (what it relates to, what it affects, or how it is used) and never invent facts or numbers. Do not include page or slide labels in the explanation. sourceHint: the slide or page label (e.g. "Slide 12", "Page 3") from the markers in the notes if present.',
    TERM_LIST_RULE,
    'Do not ask about file names or formatting.',
    TEXT_ONLY_RULE,
    notesBlock(text, 'SECTION NOTES')
  ].filter(Boolean).join('\n');
}

function buildExplainPrompt(text, style, summary) {
  const how = style === 'simple'
    ? [
      'The student said "um dumb it down pls.." - they are confused. Re-explain this section so a beginner gets it.',
      'Use very simple, everyday words and short sentences. Define any unavoidable technical term in plain words right after it.',
      'Include exactly ONE everyday analogy (e.g. comparing something to a flashlight, a garden hose, a camera). Label it with "Think of it like:".',
      'Keep it to about 80-160 words. You may use **double asterisks** for 2-4 key terms. Still keep every fact correct.'
    ]
    : [
      'The student wants MORE DETAIL on this section. Go deeper than the summary: explain the why/how, list specifics (numbers, angles, positions, relationships) and how the ideas connect.',
      'Only use details that are actually in the notes. If the notes do not go deeper on something, do not make it up.',
      'Use short paragraphs or "- " bullet lines, about 150-300 words. Use **double asterisks** for key terms.'
    ];
  return [
    'You are a friendly tutor helping a radiologic technology student with one section of their class notes.',
    NOTES_ONLY,
    ...how,
    summary ? '\nThe student already read this summary:\n' + summary : '',
    notesBlock(text, 'SECTION NOTES')
  ].filter(Boolean).join('\n');
}

function buildAskPrompt(text, question, context) {
  const master = POSITIONING_RE.test(question);
  return [
    'You are a friendly tutor answering a radiologic technology student\'s question about their class notes. Keep everything short and in simple words.',
    'Fill three separate parts and never mix them:',
    '1) fromNotes: answer from the SECTION NOTES first (and the OTHER NOTES FROM THE SAME FILE if given). Use only what the notes say; you may mention the slide/page. Never change a fact. If the notes do not cover it, use an empty string.',
    '2) beyondNotes: only if the notes do not cover the question, or only partly cover it (or the student explicitly asks beyond the notes), give a short answer (1-4 sentences) from standard radiologic technology knowledge: positioning, anatomy, physiology, physics, procedures, patient care, textbook-level facts. Otherwise use an empty string. Do not repeat what fromNotes says.',
    master ? '3) masterList: if the question is about one of the projections in the CLASS MASTER LIST below, copy its values exactly (projection, CR angle/direction, CR location, rotation). Otherwise use an empty string. Never put master list values in fromNotes.' : '3) masterList: use an empty string.',
    'Rules: Do NOT invent citations, book or article titles, authors, page numbers of books, or URLs, and do not claim to have searched anything. Do not invent numbers or angles. If you are not sure about the general-knowledge part, say so plainly in beyondNotes and set unsure to true. You may use **double asterisks** for key terms.',
    'If the question includes or asks about a real patient (names, dates of birth, MRNs, a specific person\'s case or images), set blocked to true, leave fromNotes and masterList empty, and in beyondNotes say kindly that you can\'t help with patient information and they should ask about the topic in general instead.',
    '',
    'STUDENT QUESTION: ' + question,
    notesBlock(text, 'SECTION NOTES'),
    context ? notesBlock(context, 'OTHER NOTES FROM THE SAME FILE') : '',
    master ? notesBlock('Columns: body part + projection | CR angle/direction | CR location | body part rotation | flags/notes\n' + CLASS_MASTER_LIST, 'CLASS MASTER LIST') : ''
  ].filter(Boolean).join('\n');
}

const OCR_PROMPT = [
  'You are transcribing a photo or screenshot of a radiologic technology student\'s study material (handout, slide, notes or textbook page).',
  'Transcribe ALL of the readable text faithfully, in normal reading order (top to bottom; for multiple columns, finish the left column before the right).',
  'Copy the words exactly as written: keep medical spelling, numbers, units, abbreviations and symbols. Do not summarize, explain, correct, translate or add anything (the only additions allowed are the grading tags below).',
  'Keep the structure with plain-text lines: titles/headings on their own line, list items on their own line starting with "- ", and paragraphs as paragraphs.',
  'For a terminology/vocabulary list or a table of term + definition, write each pair on ONE line as "Term -- definition" (even if the original uses a colon, dash, columns or bold), in the original order.',
  'For other tables, write one row per line with cells separated by " | ".',
  'GRADED TESTS: if the page is a test or quiz that has been graded (you can see a teacher\'s marks such as check marks, X marks, red ink, points or a score), also copy the marks as tags, only where you can really see them, and never guess:',
  '- Write [PICKED] at the end of the line of the answer choice the student chose (circled, bubbled, checked or written in). If the student chose more than one choice on a question (select all that apply), write [PICKED] on EACH chosen line.',
  '- Write [MARKED CORRECT] at the end of the question line when the teacher marked it right (check mark, full points), or when the page only marks wrong answers and this one has no mark.',
  '- Write [MARKED WRONG] at the end of the question line when the teacher marked it wrong (X, slash, points taken off).',
  '- If the teacher wrote or circled the right answer on a wrong question, write [CORRECTION: C] with the choice letter (several letters for a select-all question, e.g. [CORRECTION: A, C]), or [CORRECTION: the words they wrote].',
  '- If you cannot tell whether a question was marked right or wrong, add NO tag to it. On pages that are not graded tests, add no tags at all.',
  'If a word is truly unreadable write [illegible]. Ignore phone status bars, app buttons and other screen chrome that is not part of the material.',
  'If the image has no readable study text at all, reply with exactly: NO_TEXT',
  'Reply with only the transcription (no preamble, no markdown code fences).'
].join('\n');

// Validates body.images (or a single body.image) -> {images} or {error}.
function readImages(body) {
  let list = Array.isArray(body.images) ? body.images : body.image ? [{ data: body.image, mimeType: body.mimeType }] : [];
  if (!list.length) return { error: ['no_image', 'No photo was sent.'] };
  if (list.length > MAX_OCR_IMAGES) return { error: ['too_many', 'Send at most ' + MAX_OCR_IMAGES + ' photos per request.'] };
  const out = [];
  for (const it of list) {
    let data = typeof it === 'string' ? it : it && typeof it.data === 'string' ? it.data : '';
    let mime = (it && typeof it.mimeType === 'string' ? it.mimeType : '').toLowerCase();
    const m = /^data:([^;,]+);base64,/.exec(data);
    if (m) { if (!mime) mime = m[1].toLowerCase(); data = data.slice(m[0].length); }
    data = data.replace(/\s+/g, '');
    if (!mime) mime = 'image/jpeg';
    if (mime === 'image/jpg') mime = 'image/jpeg';
    if (!OCR_MIME.includes(mime)) return { error: ['bad_image', 'That photo type (' + cleanStr(mime, 40) + ') is not supported. Use a JPEG, PNG or screenshot.'] };
    if (data.length < 100 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return { error: ['bad_image', 'The photo data was empty or damaged. Try picking it again.'] };
    if (data.length > MAX_IMAGE_B64_CHARS) return { error: ['too_large', 'That photo is too big (over ~3 MB after shrinking). Try a screenshot or a smaller photo.'] };
    out.push({ inline_data: { mime_type: mime, data } });
  }
  return { images: out };
}

// Multi-line text cleanup (keeps paragraph breaks and "- " bullets).
function cleanText(v, max) {
  return (typeof v === 'string' ? v : v == null ? '' : String(v))
    .replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}

// Calls Gemini and returns either {parsed} or {error: Response}.
async function callGemini(env, cors, prompt, schema, opts) {
  opts = opts || {};
  const models = [MODEL, FALLBACK_MODEL].filter((m, i, a) => m && a.indexOf(m) === i);
  let gRes;
  for (let mi = 0; mi < models.length; mi++) {
  const last = mi === models.length - 1;
  if (cors.tally) cors.tally.push('gemini:' + models[mi]); // per-request list, counted after the response
  try {
    gRes = await fetch(geminiUrl(models[mi]), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: (opts.parts || []).concat([{ text: prompt }]) }],
        generationConfig: Object.assign(schema ? { responseMimeType: 'application/json', responseSchema: schema } : { responseMimeType: 'text/plain' }, {
          temperature: opts.temperature == null ? 0.4 : opts.temperature,
          maxOutputTokens: opts.maxOutputTokens || 16384
        })
      })
    });
  } catch (e) {
    if (!last) continue;
    return { error: json({ error: 'network', message: 'Could not reach Google Gemini. Try again in a moment.' }, 502, cors) };
  }
  if (!last && (gRes.status >= 500 || gRes.status === 404 || gRes.status === 429)) continue; // overloaded, retired, or over its daily/minute limit: try the fallback model (it has its own separate quota)
  break;
  }

  if (gRes.status === 429) {
    let retryAfterSeconds = null, perDay = false;
    try {
      const err = await gRes.json();
      const details = (err.error && err.error.details) || [];
      for (const d of details) {
        if (d['@type'] && d['@type'].includes('RetryInfo') && d.retryDelay) retryAfterSeconds = Math.ceil(parseFloat(d.retryDelay));
        if (d['@type'] && d['@type'].includes('QuotaFailure')) {
          for (const v of d.violations || []) {
            if (/PerDay/i.test(v.quotaId || '')) perDay = true;
            // Google puts the real limit in the 429 ("quotaValue"); keep it for the usage page.
            if (cors.quota && v.quotaId && v.quotaValue) cors.quota.push({ model: (v.quotaDimensions && v.quotaDimensions.model) || '', id: String(v.quotaId).slice(0, 120), value: String(v.quotaValue).slice(0, 20) });
          }
        }
      }
    } catch (e) { /* ignore */ }
    return {
      error: json({
        error: 'rate_limit',
        perDay,
        retryAfterSeconds,
        message: perDay
          ? "Gemini's free daily limit is used up. It resets at midnight Pacific time. Your progress so far is kept."
          : "Gemini's free tier is busy (too many requests per minute). Wait about a minute and try again."
      }, 429, cors)
    };
  }

  if (!gRes.ok) {
    let detail = '';
    try { const e = await gRes.json(); detail = (e.error && e.error.message) || ''; } catch (e) { /* ignore */ }
    const keyProblem = gRes.status === 400 && /api key/i.test(detail) || gRes.status === 401 || gRes.status === 403;
    return {
      error: json({
        error: keyProblem ? 'bad_key' : 'gemini_error',
        status: gRes.status,
        message: keyProblem
          ? 'Google rejected the API key. Check the GEMINI_API_KEY secret in the Worker settings.'
          : gRes.status === 503 || /high demand|overloaded/i.test(detail)
            ? "Google's Gemini AI is overloaded right now (on Google's side). Wait a minute and try again."
            : 'Gemini returned an error (' + gRes.status + '). ' + detail.slice(0, 200)
      }, 502, cors)
    };
  }

  let data;
  try { data = await gRes.json(); } catch (e) {
    return { error: json({ error: 'bad_response', message: 'Gemini sent back something unreadable. Try again.' }, 502, cors) };
  }
  const cand = data.candidates && data.candidates[0];
  const out = cand && cand.content && Array.isArray(cand.content.parts)
    ? cand.content.parts.filter(p => typeof p.text === 'string' && !p.thought).map(p => p.text).join('') : '';
  if (!schema) {
    const reason = cand && cand.finishReason;
    if (!out.trim() && (reason === 'SAFETY' || reason === 'PROHIBITED_CONTENT' || (data.promptFeedback && data.promptFeedback.blockReason))) {
      return { error: json({ error: 'blocked', message: 'Gemini refused to read this image (safety filter). Try a different photo.' }, 422, cors) };
    }
    return { raw: out, finishReason: reason };
  }
  try { return { parsed: JSON.parse(out) }; } catch (e) {
    const reason = cand && cand.finishReason;
    return {
      error: json({
        error: 'bad_response',
        message: reason === 'MAX_TOKENS' ? 'Gemini ran out of room. Try a smaller request.'
          : reason === 'SAFETY' ? 'Gemini blocked this text for safety reasons.'
          : 'Gemini did not return a usable answer. Try again.'
      }, 502, cors)
    };
  }
}

// ---- 'projections': positioning projections described in the notes (no outside knowledge) ----
const NOS = 'not on slides';
const MAX_PROJECTIONS = 60;
const PROJ_SCHEMA = {
  type: 'OBJECT',
  properties: {
    projections: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING', description: 'Projection name as the notes say it, e.g. "AP Ankle", "Lateral L-spine"' },
          bodyPart: { type: 'STRING', description: 'Body part / exam, e.g. "Ankle", or "not on slides"' },
          crAngleDirection: { type: 'STRING', description: 'Central ray angle and direction exactly as stated, e.g. "Perpendicular" or "15° cephalad", or "not on slides"' },
          crLocation: { type: 'STRING', description: 'Where the central ray is centered / enters, as stated, or "not on slides"' },
          rotation: { type: 'STRING', description: 'Body part / patient rotation or obliquity as stated, e.g. "15–20° medial rotation", or "not on slides"' },
          notes: { type: 'STRING', description: 'Optional short extra detail stated in the notes (under 120 characters), or ""' },
          sourceHint: { type: 'STRING', description: 'Slide/page it came from, e.g. "Slide 12" or "Slides 3, 7"; "" if the notes have no slide markers' },
          nonRoutine: { type: 'BOOLEAN', description: 'true ONLY if the notes call it trauma, non-routine, special, optional or supplemental' }
        },
        required: ['name', 'bodyPart', 'crAngleDirection', 'crLocation', 'rotation', 'notes', 'sourceHint', 'nonRoutine'],
        propertyOrdering: ['name', 'bodyPart', 'crAngleDirection', 'crLocation', 'rotation', 'notes', 'sourceHint', 'nonRoutine']
      }
    }
  },
  required: ['projections']
};

function buildProjectionsPrompt(text) {
  return [
    'You read a radiologic technology student\'s class notes (slide text). Each slide starts with a marker like "--- Slide 12 ---" (or "--- Page 3 ---" / "--- Photo 2 ---"). List every radiographic PROJECTION (a named positioning view of a body part, e.g. "AP ankle", "PA oblique hand", "lateral L-spine") that the notes describe.',
    'STRICT RULES:',
    '- Copy ONLY what the notes state. Never fill in a field from your own knowledge, a textbook, or what is "usually" done, even if you are sure. If a field is not stated in the notes, write exactly "not on slides".',
    '- Keep the notes\' own wording, numbers and units (inches, cm, degrees). Never invent, convert or round a measurement or angle.',
    '- crAngleDirection = the central ray (CR) angle and its direction (e.g. "Perpendicular", "15° cephalad", "10° caudal"). crLocation = where the CR is centered or enters. rotation = how much the body part or patient is rotated/obliqued (e.g. "45° medial rotation"); if the notes say there is no rotation, write what they say; if rotation is not mentioned, "not on slides".',
    '- A slide that names a projection but gives no CR details still counts: list it with "not on slides" for the missing fields.',
    '- The same projection on several slides is ONE entry: merge the fields and list all its slides in sourceHint. Treat cephalic = cephalad and caudal = caudad as the same.',
    '- nonRoutine is true ONLY when the notes call the projection trauma, non-routine, special, optional or supplemental; otherwise false.',
    '- notes: optional, a short fact from the notes about this projection (e.g. what it shows); "" if none. Do not repeat the other fields.',
    '- If the notes contain no projections (vocabulary, terminology, anatomy, physics, patient care, etc.), return an empty list. Do not turn anatomy terms or general rules into projections.',
    '',
    'NOTES:',
    '"""',
    text,
    '"""'
  ].join('\n');
}

// Numbers stated in the notes ("third" counts as 3), so the Worker can drop any value with a number the notes never mention.
const NUM_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, half: 2 };
function numbersIn(str) {
  const s = String(str || '').toLowerCase();
  const out = new Set((s.match(/\d+(?:\.\d+)?/g) || []).map(n => String(Number(n))));
  s.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth|half)\b/g, w => { out.add(String(NUM_WORDS[w])); if (w === 'half') out.add('1'); return w; });
  return out;
}
function isNos(v) { return !v || /^(not (on|in) (the )?(slides?|notes)|not stated|not given|n\/?a|unknown|none given)\.?$/i.test(String(v).trim()); }
const PROJ_STOP = new Set(['projection', 'projections', 'view', 'views', 'the', 'of', 'and', 'a', 'an', 'for', 'position', 'method']);
function projWords(str) {
  return String(str || '').toLowerCase()
    .replace(/\bceph(?:alic|alad)\b/g, 'cephalad').replace(/\bcaud(?:al|ad)\b/g, 'caudad')
    .replace(/\blat\b/g, 'lateral').replace(/\bobl\b/g, 'oblique')
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w && !PROJ_STOP.has(w));
}
function projKey(p) {
  const nm = projWords(p.name), bp = isNos(p.bodyPart) ? [] : projWords(p.bodyPart);
  const words = new Set(nm);
  for (const w of bp) words.add(w);
  return [...words].sort().join(' ');
}
function slideNums(h) { return (String(h || '').match(/\d+/g) || []).map(Number); }
function mergeHints(a, b) {
  const word = (/\b(page|photo)s?\b/i.exec(a + ' ' + b) || [null, 'slide'])[1].toLowerCase();
  const nums = [...new Set(slideNums(a).concat(slideNums(b)))].sort((x, y) => x - y);
  if (!nums.length) return cleanStr(a || b, 80);
  const W = word[0].toUpperCase() + word.slice(1);
  return nums.length === 1 ? W + ' ' + nums[0] : W + 's ' + nums.join(', ');
}
function sanitizeProjections(list, text) {
  if (!Array.isArray(list)) return [];
  const textNums = numbersIn(text);
  const perp = /perpendicular|\bperp\b/i.test(text);
  const lowText = ' ' + projWords(text).join(' ') + ' ';
  const grounded = v => [...numbersIn(v)].every(n => textNums.has(n) || ((n === '0' || n === '90') && perp));
  const field = (v, max) => { const t = cleanStr(v, max); return isNos(t) || !grounded(t) ? NOS : t; };
  const byKey = new Map();
  for (const raw of list.slice(0, MAX_PROJECTIONS * 2)) {
    if (!raw || typeof raw !== 'object') continue;
    const name = cleanStr(raw.name, 120);
    if (!name || isNos(name)) continue;
    // The projection's own words must be in the notes (stops a "standard" view the notes never mention).
    const nw = projWords(name).filter(w => w.length > 1);
    const found = nw.filter(w => lowText.includes(' ' + w + ' ')).length;
    if (!nw.length || found / nw.length < 0.5) continue;
    let notes = cleanStr(raw.notes, 200);
    if (isNos(notes) || !grounded(notes)) notes = '';
    const p = {
      name,
      bodyPart: field(raw.bodyPart, 80),
      crAngleDirection: field(raw.crAngleDirection, 200),
      crLocation: field(raw.crLocation, 240),
      rotation: field(raw.rotation, 160),
      notes,
      sourceHint: cleanStr(raw.sourceHint, 80).replace(/^(not on slides|n\/a)$/i, ''),
      nonRoutine: raw.nonRoutine === true
    };
    const k = projKey(p);
    const prev = byKey.get(k);
    if (!prev) { byKey.set(k, p); continue; }
    for (const f of ['bodyPart', 'crAngleDirection', 'crLocation', 'rotation']) if (prev[f] === NOS && p[f] !== NOS) prev[f] = p[f];
    if (p.notes && !prev.notes.toLowerCase().includes(p.notes.toLowerCase())) prev.notes = cleanStr(prev.notes ? prev.notes + ' ' + p.notes : p.notes, 200);
    prev.sourceHint = mergeHints(prev.sourceHint, p.sourceHint);
    prev.nonRoutine = prev.nonRoutine || p.nonRoutine;
  }
  return [...byKey.values()].slice(0, MAX_PROJECTIONS);
}

// ---------------- Physics Tutor (admin page; owner-only for now) ----------------
// Every tutor call checks the caller's Supabase JWT with the tutor_access() RPC BEFORE any Gemini call.
// tutor_describe needs an admin (private.app_admins); tutor_ask needs can_use (admin now; signed-in users
// only if the physics_tutor_all_registered flag is turned on in the database). Slide search runs with the
// caller's own JWT, so Row Level Security decides which slides the Worker can see.
const TUTOR_MAX_SOURCES = 8;
const TUTOR_SOURCE_CHARS = 2600;
async function tutorAuth(request) {
  const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization') || '');
  if (!m) return { error: ['unauthorized', 'Please log in first.', 401] };
  let r;
  try {
    r = await fetch(SUPABASE_URL + '/rest/v1/rpc/tutor_access', {
      method: 'POST', headers: { Authorization: 'Bearer ' + m[1], apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' }, body: '{}'
    });
  } catch (e) { return { error: ['auth_unavailable', 'Could not check your login right now. Try again.', 502] }; }
  if (r.status === 401 || r.status === 403) return { error: ['unauthorized', 'Your login expired. Log in again.', 401] };
  if (!r.ok) return { error: ['auth_unavailable', 'Could not check your login right now. Try again.', 502] };
  let a = null; try { a = await r.json(); } catch (e) { /* ignore */ }
  return { token: m[1], admin: !!(a && a.admin === true), canUse: !!(a && a.can_use === true) };
}
async function tutorRpc(token, fn, args) {
  const r = await fetch(SUPABASE_URL + '/rest/v1/rpc/' + fn, {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args)
  });
  if (!r.ok) throw new Error(fn + ' HTTP ' + r.status);
  return r.json();
}
const TUTOR_DESCRIBE_SCHEMA = {
  type: 'object',
  properties: {
    visibleText: { type: 'string' },
    description: { type: 'string' },
    topics: { type: 'array', items: { type: 'string' } }
  },
  required: ['visibleText', 'description', 'topics']
};
function buildTutorDescribePrompt(deck, slideNo, text) {
  return [
    'You are indexing one slide from a radiologic technology PHYSICS class deck so a tutor can search and explain it later.',
    'Look at the slide image carefully. Fill three fields:',
    '1) visibleText: transcribe the readable words on the slide in reading order (titles, bullets, labels, table cells as "a | b"). Copy numbers, units and symbols exactly. Use an empty string if there is no text.',
    '2) description: describe everything visual that carries information, in plain sentences: diagrams (what is drawn, every label and what its arrow/line points to), charts and graphs (axes, units, curve shapes, trends, key values), formulas (write them in plain text, e.g. I1/I2 = (D2/D1)^2, and say what each symbol means if the slide says it), tables, equipment and its parts (x-ray tube, cathode, filament, anode, rotor, stator, focal spot, collimator, grid, image receptor, etc.) and how they connect. Say which details are important for a test. Do not describe decoration, logos or backgrounds. Do not invent anything that is not on the slide. Distances: if the slide shows centimeters, keep the slide value and add the inches equivalent in parentheses.',
    '3) topics: 1-6 short physics topic names for this slide (e.g. "inverse square law", "anode heel effect").',
    'Never transcribe patient names, dates of birth, record numbers or other identifying details; write [patient info removed] instead.',
    'DECK: ' + deck + ' | SLIDE: ' + slideNo,
    text ? notesBlock(text, 'TEXT ALREADY EXTRACTED FROM THIS SLIDE (may be incomplete)') : ''
  ].filter(Boolean).join('\n');
}
const TUTOR_ASK_SCHEMA = {
  type: 'object',
  properties: {
    covered: { type: 'boolean' },
    answer: { type: 'string' },
    citations: { type: 'array', items: { type: 'integer' } },
    generalNote: { type: 'string' },
    topic: { type: 'string' }
  },
  required: ['covered', 'answer', 'citations', 'generalNote', 'topic']
};
function buildTutorAskPrompt(question, sources, corrections) {
  const src = sources.map((s, i) => '[S' + (i + 1) + '] Deck "' + s.deck_name + '", slide ' + s.slide_no + '\nSlide text: ' + (s.text_content || '(none)').slice(0, TUTOR_SOURCE_CHARS) +
    (s.picture_desc ? '\nPicture description: ' + s.picture_desc.slice(0, TUTOR_SOURCE_CHARS) : '')).join('\n\n');
  const cor = corrections.map((c, i) => '[C' + (i + 1) + '] Topic: ' + (c.topic || '-') + ' | Question: ' + c.question + '\nCorrect answer (from the instructor\'s student, authoritative): ' + c.correct_answer).join('\n\n');
  return [
    'You are a friendly physics tutor for a radiologic technology student. Answer ONLY from the student\'s own class slides (SOURCES) and CORRECTIONS below.',
    'Rules:',
    '- CORRECTIONS are authoritative. If a correction applies to the question, follow it even if a slide or your own knowledge says otherwise.',
    '- In "answer", use only facts from the SOURCES and CORRECTIONS. After each fact, cite the source like [S2] (or [C1] for a correction). Never cite a source that does not support the fact. Keep it short and clear, in simple words; use **double asterisks** for key terms; short lists are fine.',
    '- Use inches for distances (e.g. SID 40 inches). If a source gives centimeters, convert to inches.',
    '- Set covered to true only if the SOURCES/CORRECTIONS actually answer the question. If they do not (or only barely), set covered to false and make "answer" one plain sentence saying the uploaded slides do not cover this.',
    '- "citations": the numbers of the S sources you used (e.g. [2, 5]); empty if none.',
    '- "generalNote": only when covered is false or the answer is incomplete, give 1-3 sentences of standard radiologic physics knowledge that may help; the page labels it "General knowledge — double-check". Otherwise an empty string. Never invent numbers you are not sure about.',
    '- "topic": a short physics topic name for this question (e.g. "inverse square law").',
    '- If the question is about a real patient (names, dates of birth, record numbers, a specific person\'s case), do not answer it; set covered to false and say kindly in "answer" that patient information can\'t be used.',
    '',
    'QUESTION: ' + question,
    '',
    sources.length ? 'SOURCES:\n' + src : 'SOURCES: (no matching slides were found)',
    corrections.length ? '\nCORRECTIONS:\n' + cor : ''
  ].filter(Boolean).join('\n');
}
async function tutorRoute(action, body, request, env, cors) {
  const auth = await tutorAuth(request);
  if (auth.error) return json({ error: auth.error[0], message: auth.error[1] }, auth.error[2], cors);
  if (action === 'tutor_describe') {
    if (!auth.admin) return json({ error: 'forbidden', message: 'Only the owner can add tutor material.' }, 403, cors);
    const im = readImages(body);
    if (im.error) return json({ error: im.error[0], message: im.error[1] }, im.error[0] === 'too_large' ? 413 : 400, cors);
    const deck = cleanStr(body.deck, 120) || 'Deck';
    const slideNo = Math.max(1, Math.min(2000, parseInt(body.slideNo, 10) || 1));
    const text = cleanText(body.text, 8000);
    const r = await callGemini(env, cors, buildTutorDescribePrompt(deck, slideNo, text), TUTOR_DESCRIBE_SCHEMA, { parts: im.images.slice(0, 1), temperature: 0.1, maxOutputTokens: 4096 });
    if (r.error) return r.error;
    const p = r.parsed || {};
    const description = cleanText(p.description, 8000);
    const topics = (Array.isArray(p.topics) ? p.topics : []).map(t => cleanStr(t, 80)).filter(Boolean).slice(0, 6);
    if (!description) return json({ error: 'empty', message: 'Gemini did not describe this slide. Try again.' }, 502, cors);
    return json({ description: description + (topics.length ? '\nTopics: ' + topics.join(', ') : ''), visibleText: cleanText(p.visibleText, 8000), topics, model: MODEL }, 200, cors);
  }
  // tutor_ask
  if (!auth.canUse) return json({ error: 'forbidden', message: 'The Physics Tutor is not available for this account yet.' }, 403, cors);
  const question = cleanStr(body.question, MAX_QUESTION_CHARS);
  if (question.length < 3) return json({ error: 'no_question', message: 'Type a question first.' }, 400, cors);
  let sources = [], corrections = [];
  try {
    [sources, corrections] = await Promise.all([
      tutorRpc(auth.token, 'tutor_search', { q: question, n: TUTOR_MAX_SOURCES }),
      tutorRpc(auth.token, 'tutor_match_corrections', { q: question, n: 5 })
    ]);
  } catch (e) { return json({ error: 'search_failed', message: 'Could not search your slides right now. Try again.' }, 502, cors); }
  sources = Array.isArray(sources) ? sources.slice(0, TUTOR_MAX_SOURCES) : [];
  corrections = Array.isArray(corrections) ? corrections.slice(0, 5) : [];
  const r = await callGemini(env, cors, buildTutorAskPrompt(question, sources, corrections), TUTOR_ASK_SCHEMA, { temperature: 0.2, maxOutputTokens: 4096 });
  if (r.error) return r.error;
  const p = r.parsed || {};
  const used = [...new Set((Array.isArray(p.citations) ? p.citations : []).map(n => parseInt(n, 10)).filter(n => n >= 1 && n <= sources.length))];
  let answer = cleanText(p.answer, 6000);
  const citedCorr = [];
  // Inline [S2] markers become readable "(Deck, slide 4)" labels; unknown markers are dropped.
  answer = answer.replace(/\[S(\d+)\]/g, (m, n) => { const s = sources[parseInt(n, 10) - 1]; if (!s) return ''; if (!used.includes(parseInt(n, 10))) used.push(parseInt(n, 10)); return '(' + s.deck_name + ', slide ' + s.slide_no + ')'; })
    .replace(/\[C(\d+)\]/g, (m, n) => { const c = corrections[parseInt(n, 10) - 1]; if (!c) return ''; if (!citedCorr.includes(c.id)) citedCorr.push(c.id); return '(your correction)'; })
    .replace(/\)\(/g, ') (').replace(/[ \t]+([.,;:!?])/g, '$1').replace(/[ \t]{2,}/g, ' ').trim();
  const covered = p.covered === true && (used.length > 0 || /your correction/.test(answer));
  if (!answer) return json({ error: 'empty', message: 'Gemini did not send an answer. Try again.' }, 502, cors);
  return json({
    question, covered, answer,
    generalNote: cleanText(p.generalNote, 1500),
    topic: cleanStr(p.topic, 120),
    citations: used.map(n => { const s = sources[n - 1]; return { id: s.id, deck: s.deck_name, slideNo: s.slide_no, imagePath: s.image_path || null }; }),
    correctionsUsed: citedCorr,
    sourcesSearched: sources.length,
    model: MODEL
  }, 200, cors);
}

// ---------------- Usage counting ----------------
// One Durable Object instance ("global") holds a tiny SQLite table: (hour bucket UTC, key) -> count.
// Each Worker request = 1 DO call + 1 upsert per key (usually 2-3 small rows). Atomic, no lost increments.
export class UsageCounter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS counts (hour TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (hour, k)) WITHOUT ROWID');
    // Limits Google reported in 429 responses (quotaId + model -> value), newest wins.
    this.sql.exec('CREATE TABLE IF NOT EXISTS quotas (model TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, seen TEXT NOT NULL, PRIMARY KEY (model, id)) WITHOUT ROWID');
  }
  add(hour, keys, quotas) {
    for (const k of keys) this.sql.exec('INSERT INTO counts (hour, k, n) VALUES (?, ?, 1) ON CONFLICT (hour, k) DO UPDATE SET n = n + 1', hour, k);
    for (const q of quotas || []) this.sql.exec('INSERT INTO quotas (model, id, value, seen) VALUES (?, ?, ?, ?) ON CONFLICT (model, id) DO UPDATE SET value = excluded.value, seen = excluded.seen', q.model, q.id, q.value, new Date().toISOString());
  }
  // Sums per key over [fromHour, now]. Hour strings are 'YYYY-MM-DDTHH' (UTC), so they sort as text.
  sums(fromHour) {
    const out = {};
    for (const r of this.sql.exec('SELECT k, SUM(n) AS n FROM counts WHERE hour >= ? GROUP BY k', fromHour)) out[r.k] = r.n;
    return out;
  }
  report(bounds) {
    const out = {};
    for (const name of Object.keys(bounds)) out[name] = this.sums(bounds[name]);
    const first = [...this.sql.exec('SELECT MIN(hour) AS h FROM counts')][0];
    out.countingSince = first && first.h ? first.h + ':00Z' : null;
    out.googleQuotas = [...this.sql.exec('SELECT model, id, value, seen FROM quotas ORDER BY model, id')].map(r => ({ model: r.model, id: r.id, value: r.value, seen: r.seen }));
    return out;
  }
}

const hourKey = d => d.toISOString().slice(0, 13);
// Start of "today" in America/Los_Angeles (Gemini's daily quota resets at midnight Pacific), as a UTC hour key.
function pacificMidnightHour(now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' })
    .formatToParts(now).map(p => [p.type, p.value]));
  const hoursSinceMidnight = parseInt(parts.hour, 10) % 24;
  return hourKey(new Date(Math.floor(now.getTime() / 3600000) * 3600000 - hoursSinceMidnight * 3600000));
}

function counter(env) {
  return env.USAGE ? env.USAGE.get(env.USAGE.idFromName('global')) : null;
}

function recordUsage(env, ctx, keys, quotas) {
  const c = counter(env);
  if (!c || !ctx) return;
  ctx.waitUntil(c.add(hourKey(new Date()), keys, quotas).catch(() => { /* counting must never break the app */ }));
}

async function usageResponse(request, env, cors) {
  const auth = request.headers.get('Authorization') || '';
  const token = /^Bearer\s+(\S+)$/i.exec(auth);
  if (!token) return json({ error: 'unauthorized', message: 'This page is private.' }, 401, cors);
  let user = null;
  try {
    const r = await fetch(SUPABASE_URL + '/auth/v1/user', { headers: { Authorization: 'Bearer ' + token[1], apikey: SUPABASE_PUBLISHABLE_KEY } });
    if (r.ok) user = await r.json();
  } catch (e) { /* treated as unauthorized */ }
  if (!user || !user.id) return json({ error: 'unauthorized', message: 'This page is private.' }, 401, cors);
  if (user.id !== OWNER_ID) return json({ error: 'forbidden', message: 'This page is private.' }, 403, cors);
  const c = counter(env);
  if (!c) return json({ error: 'no_counter', message: 'Usage counter is not bound to this Worker.' }, 500, cors);
  const now = new Date();
  const utcDay = now.toISOString().slice(0, 10) + 'T00';
  const utcMonth = now.toISOString().slice(0, 7) + '-01T00';
  const data = await c.report({ todayUtc: utcDay, todayPacific: pacificMidnightHour(now), monthUtc: utcMonth, last30d: hourKey(new Date(now.getTime() - 30 * 86400000)) });
  return json(Object.assign({ ok: true, now: now.toISOString(), model: MODEL, fallbackModel: FALLBACK_MODEL }, data), 200, Object.assign({}, cors, { headers: Object.assign({ 'Cache-Control': 'no-store' }, cors.headers) }));
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || '';
    const cors = corsHeaders(origin);
    cors.tally = []; cors.quota = [];
    let res, label = 'other';
    try {
      const r = await handle(request, env, cors);
      res = r.res; label = r.label || label;
    } catch (e) {
      console.error('worker error', e && e.stack || e);
      label = 'error';
      res = json({ error: 'server', message: 'Something went wrong in the Worker. Try again.' }, 500, cors);
    }
    recordUsage(env, ctx, ['req:' + label, ...cors.tally], cors.quota);
    return res;
  }
};

async function handle(request, env, cors) {
  const r = await route(request, env, cors);
  return r instanceof Response ? { res: r, label: cors.label } : r;
}

async function route(request, env, cors) {
    const origin = request.headers.get('Origin') || '';
    cors.label = request.method.toLowerCase();
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: cors.ok ? 204 : 403, headers: cors.headers });
    }
    if (request.method === 'GET' && new URL(request.url).searchParams.get('action') === 'usage') {
      cors.label = 'usage';
      return usageResponse(request, env, cors);
    }
    if (request.method === 'GET') {
      return json({ ok: true, service: 'XRaySavvy quiz worker', model: MODEL, keySet: !!env.GEMINI_API_KEY, actions: ACTIONS }, 200, cors);
    }
    if (request.method !== 'POST') return json({ error: 'method', message: 'Use POST.' }, 405, cors);
    if (origin && !cors.ok) return json({ error: 'origin', message: 'This site is not allowed to use this Worker.' }, 403, cors);

    if (!env.GEMINI_API_KEY) {
      return json({ error: 'no_key', message: 'The Worker is missing its GEMINI_API_KEY secret. Add it under Settings > Variables and Secrets, then Deploy.' }, 500, cors);
    }

    // Photos ('ocr') may be up to MAX_OCR_BODY_BYTES; every other action keeps the small text limit (checked below).
    const len = Number(request.headers.get('Content-Length') || 0);
    if (len > MAX_OCR_BODY_BYTES) return json({ error: 'too_large', message: 'That upload is too big. Send fewer or smaller photos at a time.' }, 413, cors);

    let body, rawLen = 0;
    try {
      const raw = await request.text();
      rawLen = raw.length;
      if (rawLen > MAX_OCR_BODY_BYTES) return json({ error: 'too_large', message: 'That upload is too big. Send fewer or smaller photos at a time.' }, 413, cors);
      body = JSON.parse(raw);
    } catch (e) {
      return json({ error: 'bad_json', message: 'Request was not valid JSON.' }, 400, cors);
    }
    if (!body || typeof body !== 'object') return json({ error: 'bad_json', message: 'Request was not valid JSON.' }, 400, cors);

    const action = body.action == null || body.action === '' ? 'questions' : body.action;
    if (ACTIONS.includes(action)) cors.label = action === 'explain' ? (body.style === 'detail' ? 'explain:detail' : 'explain:simple') : action;
    else cors.label = 'bad_action';
    if (!ACTIONS.includes(action)) {
      return json({ error: 'bad_action', message: 'Unknown action "' + cleanStr(action, 40) + '".' }, 400, cors);
    }

    // ---- Photo / screenshot reading: returns the text, which the page then treats like a slide ----
    if (action === 'ocr') {
      const im = readImages(body);
      if (im.error) return json({ error: im.error[0], message: im.error[1] }, im.error[0] === 'too_large' ? 413 : 400, cors);
      const r = await callGemini(env, cors, OCR_PROMPT, null, { parts: im.images, temperature: 0, maxOutputTokens: 8192 });
      if (r.error) return r.error;
      let out = cleanText(r.raw.replace(/^```[a-z]*\n?|\n?```\s*$/gi, ''), MAX_TEXT_CHARS);
      if (!out || /^NO_TEXT\.?$/i.test(out) || out.replace(/\[illegible\]|NO_TEXT/gi, '').replace(/[^a-z0-9]/gi, '').length < 10) {
        return json({ error: 'no_text', message: 'No readable text was found in that photo. Make sure the words are in focus and not too small.' }, 422, cors);
      }
      return json({ text: out, truncated: r.finishReason === 'MAX_TOKENS', model: MODEL }, 200, cors);
    }
    // ---- Physics Tutor (JWT + admin/flag check happens inside, before any Gemini call) ----
    if (action === 'tutor_describe' || action === 'tutor_ask') return tutorRoute(action, body, request, env, cors);
    if (rawLen > MAX_BODY_BYTES) return json({ error: 'too_large', message: 'That chunk is too big. Try a smaller file.' }, 413, cors);

    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (text.length < MIN_TEXT_CHARS) return json({ error: 'too_short', message: 'Not enough text to work with.' }, 400, cors);
    if (text.length > MAX_TEXT_CHARS) return json({ error: 'too_large', message: 'Text chunk is over ' + MAX_TEXT_CHARS + ' characters.' }, 413, cors);
    const type = ['mc', 'short', 'mix'].includes(body.type) ? body.type : 'mix';

    // ---- Quiz questions (Exam Cram) ----
    if (action === 'questions') {
      const count = Math.max(1, Math.min(MAX_COUNT, parseInt(body.count, 10) || 10));
      const focus = cleanStr(body.focus, MAX_FOCUS_CHARS);
      // Ask for a few extra: some get dropped by the picture filter, and we still want to hand back `count`.
      const ask = Math.min(MAX_COUNT + MAX_EXTRA, count + Math.max(2, Math.ceil(count * 0.25)));
      const r = await callGemini(env, cors, buildPrompt(text, ask, type, focus), RESPONSE_SCHEMA);
      if (r.error) return r.error;
      const stats = { dropped: 0 };
      const made = sanitize(Array.isArray(r.parsed) ? r.parsed : r.parsed.questions, type, stats);
      const graded = gxApply(made, text);   // graded exam: marks beat the AI's own pick (no-op when the text has no marks)
      for (let i = 0; i < made.length; i++) made[i] = maOrderChoices(made[i]);   // "All/None of the above" last (after the graded-exam check, which matches by text)
      const questions = made.slice(0, count);
      if (!questions.length) return json({ error: 'empty', message: stats.dropped ? 'Every question the AI wrote needed a picture from the slides, so none were kept. Try again, or upload a file with more text.' : 'Gemini could not make questions from this text.' }, 502, cors);
      return json({ questions, filtered: stats.dropped, gradedFixed: graded.fixed, gradedFlagged: graded.flagged, short: questions.length < count ? count - questions.length : 0, model: MODEL }, 200, cors);
    }

    // ---- Learn mode: one section's summary + questions ----
    if (action === 'section') {
      const count = Math.max(1, Math.min(MAX_SECTION_QUESTIONS, parseInt(body.count, 10) || 3));
      const title = cleanStr(body.title, 120);
      const r = await callGemini(env, cors, buildSectionPrompt(text, title, Math.min(MAX_SECTION_QUESTIONS + 2, count + 2), type), SECTION_SCHEMA);
      if (r.error) return r.error;
      const p = r.parsed || {};
      const summary = cleanText(p.summary, 2500);
      if (!summary) return json({ error: 'empty', message: 'Gemini could not summarize this section. Try again.' }, 502, cors);
      return json({
        title: cleanStr(p.title, 120) || title || 'Section',
        summary,
        keyPoints: (Array.isArray(p.keyPoints) ? p.keyPoints : []).map(k => cleanStr(k, 300).replace(/\*\*/g, '')).filter(Boolean).slice(0, 6),
        questions: sanitize(p.questions, type).slice(0, count).map(maOrderChoices),
        model: MODEL
      }, 200, cors);
    }

    // ---- Learn mode: "um dumb it down pls.." / "More detail" ----
    if (action === 'explain') {
      const style = body.style === 'detail' ? 'detail' : 'simple';
      const summary = cleanText(body.summary, MAX_SUMMARY_CHARS);
      const r = await callGemini(env, cors, buildExplainPrompt(text, style, summary), EXPLAIN_SCHEMA, { temperature: style === 'simple' ? 0.6 : 0.4, maxOutputTokens: 8192 });
      if (r.error) return r.error;
      const explanation = cleanText(r.parsed && r.parsed.explanation, 5000);
      if (!explanation) return json({ error: 'empty', message: 'Gemini did not send an explanation. Try again.' }, 502, cors);
      return json({ style, explanation, model: MODEL }, 200, cors);
    }

    // ---- Projections: positioning facts copied from the notes (temperature 0, nothing filled in) ----
    if (action === 'projections') {
      const r = await callGemini(env, cors, buildProjectionsPrompt(text), PROJ_SCHEMA, { temperature: 0, maxOutputTokens: 16384 });
      if (r.error) return r.error;
      const projections = sanitizeProjections(r.parsed && (Array.isArray(r.parsed) ? r.parsed : r.parsed.projections), text);
      return json({ projections, model: MODEL }, 200, cors);
    }

    // ---- Learn mode: "Ask a question" (notes first, then labeled general knowledge / class master list) ----
    const question = cleanStr(body.question, MAX_QUESTION_CHARS);
    if (question.length < 2) return json({ error: 'no_question', message: 'Type a question first.' }, 400, cors);
    let context = typeof body.context === 'string' ? body.context.trim() : '';
    if (text.length + context.length > MAX_TEXT_CHARS) context = context.slice(0, Math.max(0, MAX_TEXT_CHARS - text.length));
    const r = await callGemini(env, cors, buildAskPrompt(text, question, context), ASK_SCHEMA, { temperature: 0.3, maxOutputTokens: 4096 });
    if (r.error) return r.error;
    const pr = r.parsed || {};
    const blocked = pr.blocked === true;
    let fromNotes = blocked ? '' : cleanText(pr.fromNotes, 3000);
    if (fromNotes.length < 200 && /\b(not|isn'?t|aren'?t|doesn'?t|don'?t)\b[^.]*\b(covered|mentioned|discussed|included|say|stated|cover)\b/i.test(fromNotes) && !/\bslide|page\b/i.test(fromNotes)) fromNotes = ''; // "not in your notes" is not an answer
    const beyondNotes = cleanText(pr.beyondNotes, 3000);
    const masterList = blocked ? '' : cleanText(pr.masterList, 1500);
    if (!fromNotes && !beyondNotes && !masterList) return json({ error: 'empty', message: 'Gemini did not send an answer. Try again.' }, 502, cors);
    // 'answer' + 'inNotes' kept for older pages.
    const answer = fromNotes || beyondNotes || masterList;
    return json({ question, fromNotes, beyondNotes, masterList, unsure: pr.unsure === true, blocked, answer, inNotes: !!fromNotes, model: MODEL }, 200, cors);
}
