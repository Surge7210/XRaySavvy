// Copies the filter core from question-filter.js into worker/worker.js (the Worker is pasted into Cloudflare as one file).
// Usage: node tools/sync-question-filter.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const A = '// BEGIN QUESTION_FILTER_CORE', B = '// END QUESTION_FILTER_CORE';
const src = fs.readFileSync(path.join(root, 'question-filter.js'), 'utf8');
const core = src.slice(src.indexOf(A), src.indexOf(B));
const wp = path.join(root, 'worker/worker.js');
let w = fs.readFileSync(wp, 'utf8');
if (w.includes(A)) {
  w = w.slice(0, w.indexOf(A)) + core + w.slice(w.indexOf(B));
} else {
  const at = w.indexOf('function corsHeaders');
  w = w.slice(0, at) + core + B + '\n\n' + w.slice(at);
}
fs.writeFileSync(wp, w);
console.log('worker/worker.js filter core synced');
