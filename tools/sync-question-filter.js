// Copies the shared cores into worker/worker.js (the Worker is pasted into Cloudflare as one file):
//   QUESTION_FILTER_CORE from question-filter.js, MULTI_ANSWER_CORE from multi-answer.js.
// Usage: node tools/sync-question-filter.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const wp = path.join(root, 'worker/worker.js');
let w = fs.readFileSync(wp, 'utf8');
function sync(name, file, insertBefore) {
  const A = '// BEGIN ' + name, B = '// END ' + name;
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  const core = src.slice(src.indexOf(A), src.indexOf(B));
  if (w.includes(A)) {
    w = w.slice(0, w.indexOf(A)) + core + w.slice(w.indexOf(B));
  } else {
    const at = w.indexOf(insertBefore);
    w = w.slice(0, at) + core + B + '\n\n' + w.slice(at);
  }
  console.log('worker/worker.js ' + name + ' synced');
}
sync('QUESTION_FILTER_CORE', 'question-filter.js', 'function corsHeaders');
sync('MULTI_ANSWER_CORE', 'multi-answer.js', '// BEGIN GRADED_EXAM_CORE');
fs.writeFileSync(wp, w);
