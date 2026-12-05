// Run with:  node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const QF = require('../question-filter.js');

const mc = (question, choices, answer) => ({ type: 'mc', question, choices: choices || ['One', 'Two', 'Three', 'Four'], answer: answer || (choices || ['One'])[0] });
const sh = (question, answer) => ({ type: 'short', question, choices: [], answer: answer || 'x' });

// Questions that point at a picture, a label, a slide or the notes: the student can't answer them.
const DROP = [
  mc('What is shown in the image on slide 12?'),
  mc('Which structure is indicated by the arrow?'),
  mc('Identify the structure labeled A.'),
  mc('The structure labeled 3 on this radiograph is the:'),
  mc('Which projection is pictured?'),
  mc('What does this image demonstrate?'),
  mc('Which of the following radiographs shows a proper lateral hand?'),
  mc('In the diagram, which part is the anode?'),
  mc('Refer to the figure. What is the CR angle?'),
  mc('According to Figure 3-4, the central ray enters at:'),
  mc('What is the name of the bone shown below?'),
  mc('Which topic is specified on Page 13 of the notes?'),
  mc('Page 23 continues which topic from Page 22?'),
  mc('What topic is on slide 5?'),
  mc('What does the picture on the left side of the slide show?'),
  mc('Which anatomical structure is circled?'),
  mc('The red line in the image represents what?'),
  mc('Identify this projection.'),
  mc('What is this structure?'),
  mc('Which part of the tube is structure B?'),
  mc('Which letter marks the scaphoid?', ['A', 'B', 'C', 'D']),
  mc('According to the notes, what is the SID for a chest?'),
  mc('In the PowerPoint, what is the CR location?'),
  mc('Which of the following images demonstrates the best contrast?'),
  mc('Name the structure marked with an asterisk.'),
  mc('The anatomy seen in this radiograph is best described as:'),
  mc('Which is the correct answer for the picture above?'),
  mc('What does the diagram below show?'),
  mc('According to the publication rights notice, what may not be done with the textbook?'),
  mc('In what year is the copyright date listed?'),
  sh('What is the structure pointed to by the arrowhead?'),
  mc('Which part is structure 4?', ['Anode', 'Cathode', 'Window', 'Housing']),
  // answer/choices that point at a picture
  mc('Which is correct?', ['The image shown above', 'None of the above', 'Both', 'Neither']),
  { type: 'mc', question: 'Which line is the OML?', choices: ['A', 'B', 'C', 'D'], answer: 'B' },
  { type: 'mc', question: 'Anything', choices: ['x', 'y', 'z', 'w'], answer: 'x', requiresVisual: true }
];

// Legit conceptual questions (imaging physics, positioning, charts the text itself describes) must survive.
const KEEP = [
  mc('What is the function of the image receptor?'),
  mc('Which factor most affects radiographic image contrast?'),
  mc('Which of the following describes image quality?'),
  mc('How does increasing kVp affect the radiographic image?'),
  mc('What does a tube rating chart provide a guide to?'),
  mc('When reading an anode cooling curve, where do you read after the heat units on the vertical scale?'),
  mc('Which structures are best seen on a lateral projection of the ankle?'),
  mc('Which of the following image artifacts is caused by a grid error?'),
  mc('Which of the following image receptor types is used in CR?'),
  mc('Where is the CR centered for a PA chest?'),
  mc('Which topic is associated with the inverse square law?'),
  mc('What is the rectification constant for a three-phase, 12-pulse x-ray unit?'),
  mc('In the power formula, what does I represent?'),
  mc('What kind of generator corresponds to a rectification type with 4% ripple?'),
  mc('The image receptor should be placed:'),
  mc('Which of the following x-ray interactions produces contrast?'),
  mc('A properly exposed radiograph demonstrates which of the following?'),
  mc('Which of the following affects the film speed?'),
  mc('Which of the following projections best demonstrates the intercondylar fossa?'),
  mc('Which vitamin is essential for blood clotting?', ['Vitamin A', 'Vitamin B', 'Vitamin C', 'Vitamin K']),
  mc('Which of the following describes the photoelectric effect?'),
  mc('In the photo-electric effect, what is ejected?'),
  mc('Which option correctly states the voltage ripple for a single-phase full-wave generator?', ['100%', '14%', '4%', '<1%']),
  mc('What was marked by a significant decrease in exposure?'),
  mc('How many carpal bones are in the wrist?', ['6', '7', '8', '9']),
  mc('Which of the following is the correct label for the left side of a patient?'),
  mc('What kV is used for a barium study?', ['100-125 kVp', '60-70 kVp', '80 kVp', '40 kVp']),
  mc('The line focus principle states that:'),
  mc('Which blood vessel is the major artery of the chest?', ['Aorta', 'Vena cava', 'Pulmonary vein', 'Jugular vein']),
  mc('What does the term "mA" mean?'),
  mc('Increasing SID will decrease which of the following in the image?'),
  mc('Which marker must be visible on every radiograph?', ['Patient name', 'Technologist initials', 'Lead right/left marker', 'Date']),
  mc('Which of the following is the best description of a digital image matrix?'),
  mc('What are the three cardinal principles of radiation protection?'),
  mc('Which CT scanner generation uses a fan beam?'),
  mc('What structure is shown entirely in the posteroanterior or anteroposterior projection of the large intestine?'),
  mc('Which anatomical structures are shown on the Lateral Projection of the rectum?'),
  mc('What should the image demonstrate regarding the pubic and ischial rami during male cystourethrography?'),
  mc('Which structures are demonstrated on the AP projection of the abdomen?')
];

test('drops picture / label / slide / notes questions', () => {
  for (const q of DROP) assert.ok(QF.reason(q), 'should drop: ' + q.question);
});
test('keeps conceptual questions', () => {
  for (const q of KEEP) assert.strictEqual(QF.reason(q), '', 'should keep: ' + q.question + ' (' + QF.reason(q) + ')');
});
test('soft reasons (the notes, textbook boilerplate) are only applied to new questions, not when cleaning saved decks', () => {
  const soft = [mc('What is the age threshold that defines geriatric patients in the notes?'), mc('What edition of Principles of Radiographic Imaging: An Art and a Science is referenced?')];
  for (const q of soft) { assert.ok(QF.reason(q), 'new questions drop it'); assert.strictEqual(QF.reason(q, true), '', 'saved decks keep it'); }
  assert.ok(QF.reason(DROP[0], true), 'hard reasons still apply when cleaning');
  const r = QF.split(soft.concat([DROP[0]]), true);
  assert.strictEqual(r.dropped.length, 1);
});
test('split() separates kept and dropped with reasons', () => {
  const r = QF.split([DROP[0], KEEP[0], DROP[1]]);
  assert.strictEqual(r.kept.length, 1);
  assert.strictEqual(r.dropped.length, 2);
  assert.ok(r.dropped.every(d => d.reason));
});
test('handles junk input', () => {
  assert.strictEqual(QF.reason(null), '');
  assert.strictEqual(QF.reason({}), '');
  assert.deepStrictEqual(QF.split(null), { kept: [], dropped: [] });
});

// The Worker has its own pasted copy of the filter (it is deployed as one file). Keep them identical.
test('worker/worker.js contains the exact same filter core', () => {
  const grab = (file) => {
    const s = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    const a = s.indexOf('// BEGIN QUESTION_FILTER_CORE'), b = s.indexOf('// END QUESTION_FILTER_CORE');
    assert.ok(a >= 0 && b > a, file + ' is missing the BEGIN/END markers');
    return s.slice(a, b);
  };
  assert.strictEqual(grab('worker/worker.js'), grab('question-filter.js'), 'run: node tools/sync-question-filter.js');
});
