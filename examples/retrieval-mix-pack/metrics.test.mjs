import assert from 'node:assert/strict';
import test from 'node:test';
import { rates } from './metrics.mjs';

function ledger(
  exact = { hits: 1, queries: 1 },
  paraphrase = { hits: 0, queries: 3 }
) {
  return [
    '# Report',
    '```json',
    JSON.stringify({ index: 'Sample', exact, paraphrase }),
    '```',
  ].join('\n');
}

test('an unbalanced sample requires a denominator for each group', () => {
  assert.deepEqual(rates(ledger(), 'Sample'), {
    index: 'Sample',
    exact: 1,
    paraphrase: 0,
    observed: 0.25,
    standardized: 0.5,
  });
});

test('varying the target share leaves the observed rate alone', () => {
  for (const share of [0, 0.2, 0.7, 1]) {
    const result = rates(ledger(), 'Sample', share);
    assert.equal(result.observed, 0.25);
    assert.equal(result.standardized, share);
  }
});

test('a valid ledger for the other index cannot answer the question', () => {
  assert.throws(() => rates(ledger(), 'Other'), /Wrong ledger/);
});

test('refuse absent or ambiguous data blocks', () => {
  for (const body of ['# Report', ledger() + '\n' + ledger()]) {
    assert.throws(() => rates(body, 'Sample'), /Expected one ledger/);
  }
});

test('never impute zero for a missing or invalid denominator', () => {
  for (const broken of [
    null,
    {},
    { hits: 0, queries: 0 },
    { hits: 1, queries: 0.5 },
    { hits: -1, queries: 10 },
    { hits: 11, queries: 10 },
    { hits: 1.5, queries: 10 },
  ]) {
    assert.throws(
      () => rates(ledger(broken), 'Sample'),
      /Invalid group counts/
    );
    assert.throws(
      () => rates(ledger(undefined, broken), 'Sample'),
      /Invalid group counts/
    );
  }
});

test('reject invalid fractions and implicit conversion of strings', () => {
  for (const share of [-1, 1.2, Infinity, NaN, '0.5']) {
    assert.throws(
      () => rates(ledger(), 'Sample', share),
      /Invalid workload share/
    );
  }
});
