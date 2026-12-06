// Fake (non-student) test data for screenshots
exports.TEXT = `Radiation protection basics\n\nThe SI unit of absorbed dose is the gray (Gy). The sievert (Sv) measures equivalent and effective dose.\nALARA stands for As Low As Reasonably Achievable. The three cardinal principles of protection are time, distance and shielding.\nIf the source-to-image distance (SID) is doubled, beam intensity falls to one fourth (inverse square law).\nIncreasing kVp while adjusting mAs to keep exposure the same decreases image contrast.\nThe rectification constant for a single-phase x-ray unit is 1.0 and for a three-phase 12-pulse unit is 1.41.\nTube rating charts show which combinations of mA, kVp and time are safe.\n`.repeat(6);
const mc = (q, ch, a, e) => ({ type: 'mc', question: q, choices: ch, answerIndex: a, answer: ch[a], explanation: e || '', sourceHint: 'Page 1' });
exports.QUESTIONS = [
  // Deliberately WRONG: the AI marked "Sievert" as the SI unit of absorbed dose (it is the gray). The review/edit demo fixes this.
  mc('What is the SI unit of absorbed dose?', ['Sievert (Sv)', 'Gray (Gy)', 'Becquerel (Bq)', 'Coulomb per kilogram'], 0, 'Absorbed dose is energy deposited per kilogram of tissue.'),
  { type: 'short', question: 'What does ALARA stand for?', choices: [], answerIndex: -1, answer: 'As Low As Reasonably Achievable', explanation: 'Keep exposure as low as reasonably achievable.', sourceHint: 'Page 1' },
  mc('Which three cardinal principles reduce occupational exposure?', ['Time, distance, shielding', 'kVp, mAs, SID', 'Grid, filter, collimator', 'Dose, rate, energy'], 0, 'Less time, more distance and shielding all lower dose.'),
  mc('If the SID is doubled, the beam intensity becomes:', ['Twice as strong', 'Half as strong', 'One-fourth as strong', 'Unchanged'], 2, 'Inverse square law: 1/2^2 = 1/4.'),
  mc('Increasing kVp while keeping exposure the same will mainly:', ['Increase image contrast', 'Decrease image contrast', 'Increase spatial resolution', 'Increase motion blur'], 1, ''),
  mc('What is the rectification constant for a single-phase unit?', ['1.0', '1.35', '1.41', '1.45'], 0, ''),
  mc('What is the rectification constant for a three-phase, 12-pulse unit?', ['1.0', '1.35', '1.41', '1.45'], 2, ''),
  { type: 'short', question: 'What do tube rating charts show?', choices: [], answerIndex: -1, answer: 'Safe technique combinations', explanation: '', sourceHint: 'Page 1' },
  mc('The sievert measures which quantity?', ['Equivalent dose', 'Exposure', 'Activity', 'Kerma'], 0, ''),
  mc('Which factor most affects radiographic contrast?', ['kVp', 'mA', 'Time', 'Focal spot'], 0, ''),
  mc('Which is an example of shielding?', ['Lead apron', 'Longer SID', 'Shorter time', 'Higher kVp'], 0, ''),
  mc('Which unit expresses radioactivity?', ['Becquerel', 'Gray', 'Sievert', 'Roentgen'], 0, '')
];
