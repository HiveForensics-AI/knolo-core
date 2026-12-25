import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import { askCortex, createCortexSession } from '../dist/cortex/index.js';

const LIMIT = 500;

async function reasonsFor(reason) {
  const image = await buildPack([
    { id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' },
    { id: 'beta', text: 'Beta inspection of the pump failed on Tuesday.' },
  ]);
  const session = await createCortexSession({
    image,
    model: {
      selectEvidence({ hits }) {
        return {
          selectedIds: hits.slice(0, 1).map((hit) => hit.id),
          reason,
          rejected: hits.slice(1).map((hit) => ({ id: hit.id, reason })),
        };
      },
      synthesizeAnswer({ evidence }) {
        return {
          text: 'The valve inspection passed.',
          claims: [],
          citations: [{ evidenceId: evidence[0].id }],
          gaps: [{ subquestion: 'pump', reason }],
        };
      },
    },
  });
  const trace = await askCortex(session, {
    question: 'valve inspection',
    mode: 'evidence_answer',
  });
  return [
    trace.rounds[0].reason,
    trace.rounds[0].rejected[0].reason,
    trace.answer.gaps[0].reason,
  ];
}

test('a reason cut at the limit never splits a surrogate pair', async () => {
  // The emoji occupies units 499 and 500, so a plain slice(0, 500) keeps only its high half.
  for (const input of [
    'x'.repeat(LIMIT - 1) + '\u{1F600}tail',
    // Two astral characters in a row across the limit.
    'x'.repeat(LIMIT - 1) + '\u{1F600}\u{1F600}',
  ]) {
    for (const reason of await reasonsFor(input)) {
      assert.equal(reason, 'x'.repeat(LIMIT - 1));
      assert.equal(reason.isWellFormed(), true);
    }
  }
});

test('reasons that fit or cut cleanly are unchanged', async () => {
  for (const [input, expected] of [
    ['short reason', 'short reason'],
    ['', ''],
    ['x'.repeat(LIMIT), 'x'.repeat(LIMIT)],
    // Exactly 500 units, ending with a complete surrogate pair.
    ['x'.repeat(LIMIT - 2) + '\u{1F600}', 'x'.repeat(LIMIT - 2) + '\u{1F600}'],
    ['x'.repeat(LIMIT + 50), 'x'.repeat(LIMIT)],
    [
      'x'.repeat(LIMIT - 2) + '\u{1F600}tail',
      'x'.repeat(LIMIT - 2) + '\u{1F600}',
    ],
    // A lone high surrogate the model already sent is not ours to repair.
    ['x'.repeat(LIMIT - 1) + '\ud83dtail', 'x'.repeat(LIMIT - 1) + '\ud83d'],
    // So is a lone low surrogate at the cut.
    ['x'.repeat(LIMIT - 1) + '\ude00tail', 'x'.repeat(LIMIT - 1) + '\ude00'],
  ]) {
    for (const reason of await reasonsFor(input))
      assert.equal(reason, expected);
  }
});
