// Run with:  node --test tests/
// Quiz wording, multiple-choice distractors and the built-in projection flashcard decks (proj-tools.js), against the site's real data.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const T = require('../proj-tools.js');

const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const data = JSON.parse(/<script id="data" type="application\/json">\s*(\[[\s\S]*?\])\s*<\/script>/.exec(indexHtml)[1]);
const routine = data.filter(p => !T.isNonRoutine(p));

test('question wording: no doubled body parts ("PA Chest Abdomen", "AP Pelvis Hip")', () => {
  const t = (ext, proj) => T.projectionTitle(data.find(p => p.extremity === ext && p.projection === proj), data);
  assert.equal(t('Hand', 'PA'), 'PA Hand');
  assert.equal(t('Abdomen', 'PA Chest'), 'PA Chest');
  assert.equal(t('Hip', 'AP Pelvis'), 'AP Pelvis');
  assert.equal(t('Ribs', 'PA Chest'), 'PA Chest');
  assert.equal(t('Knee', 'AP Oblique (Medial Rotation)'), 'AP Oblique Knee (Medial Rotation)');
  assert.equal(t('Chest (Portable)', 'AP'), 'AP Chest (Portable)');
  assert.equal(t('Esophagus (Barium Swallow)', 'Lateral Swallow (Right Lateral)'), 'Lateral Swallow (Right Lateral)');
  for (const p of data) {
    const title = T.projectionTitle(p, data);
    assert.ok(!/Chest Abdomen|Pelvis Hip|Chest Ribs|Chest Chest|Swallow Esophagus/.test(title), title);
    assert.ok(title.startsWith(p.projection.split(/\s[(\u2014]/)[0].split(' ')[0]), title);   // keeps the projection's own wording
  }
});

test('MC distractors: 2 real CR locations, clearly different from the answer and from each other', () => {
  const real = new Set(data.map(p => T.norm(p.crLocation)));
  for (const p of routine) {
    for (let i = 0; i < 25; i++) {
      const w = T.pickDistractors(p, routine, 2, undefined, data);
      assert.equal(w.length, 2, p.extremity + ' | ' + p.projection);
      for (const v of w) {
        assert.ok(real.has(T.norm(v)), 'real CR location: ' + v);
        assert.ok(!T.tooSimilar(v, p.crLocation), v + ' too like ' + p.crLocation);
      }
      assert.ok(!T.tooSimilar(w[0], w[1]), w[0] + ' too like ' + w[1]);
    }
  }
});

test('MC distractors still work when the quiz pool is tiny (one body part)', () => {
  const pool = routine.filter(p => p.extremity === 'Hand');
  const hand = pool[0];
  const w = T.pickDistractors(hand, pool, 2, undefined, data);
  assert.equal(w.length, 2);
  assert.ok(w.every(v => !T.tooSimilar(v, hand.crLocation)));
});

test('similarity: near-duplicates are caught, different locations are not', () => {
  assert.ok(T.tooSimilar('Entering on the MSP at the level of T7', 'Entering on the 2 inches lateral to MSP at the level of T7'));
  assert.ok(T.tooSimilar('3rd MCP joint', '3rd mcp joint.'));
  assert.ok(T.tooSimilar('3rd MCP joint', '2nd MCP joint'));   // one word apart: never shown together
  assert.ok(!T.tooSimilar('Midcarpal area', 'Base of the third metatarsal'));
});

test('built-in decks: Upper Extremity, Lower Extremity, Fluoro come straight from the data', () => {
  const decks = T.buildProjectionDecks(data);
  assert.deepEqual(decks.map(d => d.title), ['Upper Extremity', 'Lower Extremity', 'Fluoro']);
  assert.deepEqual(decks.map(d => d.cards.length), [29, 28, 12]);
  const byFront = new Map();
  for (const d of decks) {
    const fronts = new Set();
    for (const c of d.cards) {
      assert.ok(/ Central Ray$/.test(c[0]), c[0]);
      assert.ok(!fronts.has(c[0]), 'unique front in ' + d.title + ': ' + c[0]);
      fronts.add(c[0]);
      assert.ok(c[1] && !/non-routine|trauma/i.test(c[0]));
      byFront.set(c[0], c[1]);
    }
    assert.equal(d.enabled, undefined);   // flashcards.js enables them
  }
  assert.equal(byFront.get('PA Hand Central Ray'), '3rd MCP joint');
  assert.equal(byFront.get('Lateral Hand Central Ray'), '2nd MCP joint');
  // every back is a real CR location from the data
  const real = new Set(data.map(p => p.crLocation));
  for (const d of decks) for (const c of d.cards) assert.ok(real.has(c[1]), c[1]);
  // the Fluoro deck matches the Fluoro filter's groups on the Projections tab
  const groups = /const FLUORO_GROUP_ORDER = \[([\s\S]*?)\];/.exec(indexHtml)[1].match(/'([^']+)'/g).map(x => x.slice(1, -1));
  const want = data.filter(p => groups.includes(p.extremity) && !T.isNonRoutine(p)).length;
  assert.equal(decks[2].cards.length, want);
});

test('quiz settings: routine-only (flag kept), 3 choices, GI Terminology stays disabled', () => {
  assert.ok(/const SHOW_NON_ROUTINE_PROMPT = false;/.test(indexHtml));
  assert.ok(/const MC_CHOICES = 3;/.test(indexHtml));
  assert.ok(/id="nr-prompt"/.test(indexHtml), 'prompt markup kept so the flag can bring it back');
  const fc = fs.readFileSync(path.join(__dirname, '..', 'flashcards.js'), 'utf8');
  assert.ok(/id: 'gi-terms'[\s\S]{0,120}enabled: false/.test(fc));
  assert.ok(!/class="fc-subject fc-shared-h">Decks Made by Students<\/h3>';\s*\n\s*if/.test(fc), 'heading only inside the shared-decks branch');
});
