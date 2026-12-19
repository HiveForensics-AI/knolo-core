import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { compareRuns } from './compare.mjs';

const { baseline, candidate } = JSON.parse(
  await readFile(new URL('./fixture.json', import.meta.url), 'utf8')
);

test('compares reordered predictions by stable ID and reports paired counts', () => {
  assert.deepEqual(compareRuns(baseline, candidate), {
    decision: 'paired',
    scores: {
      baseline: { correct: 3, total: 4 },
      candidate: { correct: 4, total: 4 },
    },
    paired: { both: 3, candidateOnly: 1, baselineOnly: 0, neither: 0 },
  });
});

test('withholds the difference when the candidate omits the hard row', () => {
  assert.deepEqual(
    compareRuns(baseline, {
      ...candidate,
      examples: candidate.examples.slice(1),
    }),
    {
      decision: 'withheld',
      reason: 'different sample',
      missing: ['r4'],
      extra: [],
      scores: {
        baseline: { correct: 3, total: 4 },
        candidate: { correct: 3, total: 3 },
      },
    }
  );
});

for (const field of ['revision', 'split', 'metric', 'evaluator']) {
  test('withholds a comparison with different ' + field, () => {
    assert.deepEqual(
      compareRuns(baseline, { ...candidate, [field]: 'different' }),
      {
        decision: 'withheld',
        reason: 'incompatible contract',
        field,
      }
    );
  });
}

test('rejects duplicate IDs in either run', () => {
  const repeated = (run) => ({
    ...run,
    examples: [...run.examples, run.examples[0]],
  });
  assert.equal(
    compareRuns(repeated(baseline), candidate).reason,
    'duplicate baseline ID'
  );
  assert.equal(
    compareRuns(baseline, repeated(candidate)).reason,
    'duplicate candidate ID'
  );
});

test('rejects different labels even when IDs match', () => {
  const [first, ...rest] = candidate.examples;
  assert.deepEqual(
    compareRuns(baseline, {
      ...candidate,
      examples: [{ ...first, label: 1 }, ...rest],
    }),
    { decision: 'withheld', reason: 'label mismatch', id: first.id }
  );
});

test('reports both missing and extra IDs without silently intersecting', () => {
  const [first, ...rest] = candidate.examples;
  const result = compareRuns(baseline, {
    ...candidate,
    examples: [{ ...first, id: 'r5' }, ...rest],
  });
  assert.deepEqual(result.missing, ['r4']);
  assert.deepEqual(result.extra, ['r5']);
  assert.equal(result.decision, 'withheld');
});

test('withholds empty runs and unsupported metrics', () => {
  assert.equal(
    compareRuns(baseline, { ...candidate, examples: [] }).reason,
    'empty evaluation'
  );
  assert.equal(
    compareRuns({ ...baseline, metric: 'f1' }, { ...candidate, metric: 'f1' })
      .reason,
    'unsupported metric'
  );
});
