// Run with:  node --test tests/
// Graded-exam handling in worker/worker.js: the photo reader tags the teacher's marks, and gxApply makes sure the finished
// questions agree with them (a question the student got RIGHT must never be changed; wrong ones use the teacher's correction).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'worker', 'worker.js'), 'utf8');
const A = '// BEGIN GRADED_EXAM_CORE', B = '// END GRADED_EXAM_CORE';
const MA = '// BEGIN MULTI_ANSWER_CORE', MB = '// END MULTI_ANSWER_CORE';   // gxApply uses the select-all helpers
const core = src.slice(src.indexOf(MA), src.indexOf(MB)) + src.slice(src.indexOf(A), src.indexOf(B));
const GX = new Function(core + '\nreturn { gxHasMarks, gxStrip, gxParse, gxTrusted, gxTrustedSet, gxApply };')();

const EXAM = [
  '--- Photo 1 ---',
  'Radiographic Physics Exam 2   Score 18/20',
  '1. Which unit measures exposure in air? [MARKED CORRECT]',
  'A. Gray',
  'B. Roentgen [PICKED]',
  'C. Sievert',
  'D. Becquerel',
  '2. What does kVp mainly control? [MARKED WRONG] [CORRECTION: C]',
  'A. Quantity of photons [PICKED]',
  'B. Image size',
  'C. Quality (penetrating power) of the beam',
  'D. Exposure time',
  '3. The inverse square law relates intensity to what? [MARKED WRONG]',
  'A. Time [PICKED]',
  'B. Distance',
  'C. Filtration',
  'D. Grid ratio',
  '4. Scatter radiation increases with field size.',
  'A. True',
  'B. False'
].join('\n');

const mc = (question, choices, answerIndex, extra) => Object.assign({ type: 'mc', question, choices, answerIndex, answer: choices[answerIndex], explanation: 'x', sourceHint: '' }, extra || {});

test('marks are detected, and plain notes are left alone', () => {
  assert.ok(GX.gxHasMarks(EXAM));
  assert.ok(!GX.gxHasMarks('--- Slide 1 ---\nThe anode is the positive side of the tube.'));
  const qs = [mc('Which unit measures exposure in air?', ['Gray', 'Roentgen', 'Sievert', 'Becquerel'], 0)];
  const r = GX.gxApply(qs, 'plain notes without any marks');
  assert.strictEqual(r.fixed, 0); assert.strictEqual(qs[0].answerIndex, 0);
});

test('parses question blocks with picked / correct / wrong / correction', () => {
  const b = GX.gxParse(EXAM);
  assert.strictEqual(b.length, 4);
  assert.strictEqual(b[0].picked.text, 'Roentgen'); assert.ok(b[0].correct);
  assert.strictEqual(GX.gxTrusted(b[0]), 'Roentgen');
  assert.ok(b[1].wrong); assert.strictEqual(GX.gxTrusted(b[1]), 'Quality (penetrating power) of the beam');
  assert.ok(b[2].wrong); assert.strictEqual(GX.gxTrusted(b[2]), '');
  assert.strictEqual(b[0].stem, 'Which unit measures exposure in air?');
});

test('a question marked CORRECT keeps the answer the student marked, even if the AI picked another', () => {
  const qs = [mc('Which unit measures exposure in air?', ['Gray', 'Roentgen', 'Sievert', 'Becquerel'], 2)];   // AI "fixed" it to Sievert
  const r = GX.gxApply(qs, EXAM);
  assert.strictEqual(r.fixed, 1);
  assert.strictEqual(qs[0].answerIndex, 1); assert.strictEqual(qs[0].answer, 'Roentgen');
  assert.ok(!qs[0].answerUncertain);
});

test('a question marked CORRECT stays put when the AI already agrees (and the AI reshuffled the choices)', () => {
  const qs = [mc('Which unit measures exposure in air?', ['Sievert', 'Becquerel', 'Roentgen', 'Gray'], 2)];
  const r = GX.gxApply(qs, EXAM);
  assert.strictEqual(r.fixed, 0); assert.strictEqual(qs[0].answer, 'Roentgen');
});

test('a wrong question uses the teacher correction (letter resolved to its text)', () => {
  const qs = [mc('What does kVp mainly control?', ['Quantity of photons', 'Image size', 'Quality (penetrating power) of the beam', 'Exposure time'], 0)];
  GX.gxApply(qs, EXAM);
  assert.strictEqual(qs[0].answerIndex, 2);
});

test('a correction written as words works too', () => {
  const t = '1. Which is the unit of dose? [MARKED WRONG] [CORRECTION: Gray]\nA. Roentgen [PICKED]\nB. Gray\nC. Rem\nD. Coulomb';
  const qs = [mc('Which is the unit of dose?', ['Roentgen', 'Gray', 'Rem', 'Coulomb'], 0)];
  GX.gxApply(qs, t);
  assert.strictEqual(qs[0].answer, 'Gray');
});

test('wrong with NO correction is flagged for the student to check, not silently trusted', () => {
  const qs = [mc('The inverse square law relates intensity to what?', ['Time', 'Distance', 'Filtration', 'Grid ratio'], 1)];
  const r = GX.gxApply(qs, EXAM);
  assert.strictEqual(r.flagged, 1);
  assert.strictEqual(qs[0].answerUncertain, true);
  assert.ok(/double-check/i.test(qs[0].uncertainReason));
});

test('True/False questions do not get mixed up with other exam questions', () => {
  const t = '1. Lead absorbs scatter. [MARKED CORRECT]\nA. True [PICKED]\nB. False\n2. Grids increase patient dose. [MARKED WRONG] [CORRECTION: B]\nA. True [PICKED]\nB. False';
  const qs = [mc('Lead absorbs scatter radiation.', ['True', 'False'], 1), mc('Grids increase patient dose.', ['True', 'False'], 0)];
  GX.gxApply(qs, t);
  assert.strictEqual(qs[0].answer, 'True');
  assert.strictEqual(qs[1].answer, 'False');
});

test('questions that are not on the exam are untouched', () => {
  const qs = [mc('What is the anode made of?', ['Copper', 'Tungsten', 'Lead', 'Glass'], 1)];
  const r = GX.gxApply(qs, EXAM);
  assert.strictEqual(r.fixed + r.flagged, 0); assert.strictEqual(qs[0].answerIndex, 1); assert.ok(!qs[0].answerUncertain);
});

test('tags never leak into question text', () => {
  assert.strictEqual(GX.gxStrip('Roentgen [PICKED]'), 'Roentgen');
  assert.strictEqual(GX.gxStrip('Q [MARKED WRONG] [CORRECTION: C] ok'), 'Q ok');
});

test('worker wires it in: photo reader writes the tags, the question prompt gets the rules only for graded text, sanitize strips tags', () => {
  assert.ok(/GRADED TESTS: /.test(src) && /\[PICKED\]/.test(src) && /\[CORRECTION:/.test(src));
  assert.ok(/gxHasMarks\(text\) \? GRADED_EXAM_RULE : ''/.test(src));
  assert.ok(/gxApply\(made, text\)/.test(src));
  assert.ok(/gxStrip\(cleanStr\(q\.question/.test(src));
  assert.ok(/answerUncertain: \{ type: 'BOOLEAN'/.test(src));
  assert.ok(/NEVER write:.*on page 12/.test(src), 'the text-only rule must still be there');
});

// ---- End to end through the real Worker code, with Gemini faked ----
function loadWorker(fakeFetch) {
  const code = src.replace(/^import .*cloudflare:workers.*$/m, 'class DurableObject { constructor(s, e) { this.ctx = s; this.env = e; } }').replace('export class', 'class').replace('export default', 'const __worker =') + '\nreturn __worker;';
  return new Function('fetch', code)(fakeFetch);
}
async function callQuestions(modelQuestions, text) {
  const sent = [];
  const w = loadWorker(async (url, init) => {
    sent.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: modelQuestions }) }] }, finishReason: 'STOP' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  const req = new Request('https://worker.test/', { method: 'POST', headers: { Origin: 'https://xraysavvy.com', 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'questions', text, count: 5, type: 'mc' }) });
  const res = await w.fetch(req, { GEMINI_API_KEY: 'test' }, { waitUntil() {} });
  return { body: await res.json(), prompt: sent[0] && sent[0].contents[0].parts.slice(-1)[0].text, status: res.status };
}

test('Worker end to end: the AI changes a right answer -> the response puts the student\'s marked answer back; tags never reach the student', async () => {
  const model = [
    mc('Which unit measures exposure in air? [MARKED CORRECT]', ['Gray', 'Roentgen [PICKED]', 'Sievert', 'Becquerel'], 2),   // the AI "fixed" a correct answer
    mc('What does kVp mainly control?', ['Quantity of photons', 'Image size', 'Quality (penetrating power) of the beam', 'Exposure time'], 0),   // the AI kept the wrong answer
    mc('The inverse square law relates intensity to what?', ['Time', 'Distance', 'Filtration', 'Grid ratio'], 1)
  ];
  const r = await callQuestions(model, EXAM);
  assert.strictEqual(r.status, 200);
  const [q1, q2, q3] = r.body.questions;
  assert.strictEqual(q1.answer, 'Roentgen'); assert.ok(!/PICKED|MARKED/.test(JSON.stringify(r.body.questions)));
  assert.strictEqual(q2.answer, 'Quality (penetrating power) of the beam');
  assert.strictEqual(q3.answerUncertain, true);
  assert.strictEqual(r.body.gradedFixed, 2); assert.strictEqual(r.body.gradedFlagged, 1);
  assert.ok(/GRADED EXAM RULES/.test(r.prompt), 'graded text gets the trust-the-marks rules');
  assert.ok(/TEXT-ONLY RULE/.test(r.prompt), 'and still the no-picture rules');
});

test('Worker end to end: ordinary notes get no graded-exam rules and are not touched', async () => {
  const notes = 'The anode is the positive side of the x-ray tube and it is made of tungsten for heat resistance. '.repeat(3);
  const r = await callQuestions([mc('What is the anode made of?', ['Copper', 'Tungsten', 'Lead', 'Glass'], 1)], notes);
  assert.ok(!/GRADED EXAM RULES/.test(r.prompt));
  assert.strictEqual(r.body.questions[0].answer, 'Tungsten');
  assert.strictEqual(r.body.gradedFixed, 0);
});
