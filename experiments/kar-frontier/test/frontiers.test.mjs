import test from 'node:test';
import assert from 'node:assert/strict';
import { harvestFrontier } from '../src/frontiers.mjs';

const simpleTokenize = (s) =>
  String(s)
    .toLowerCase()
    .split(/[^a-z0-9]+/u)
    .filter(Boolean)
    .map((term) => ({ term }));

test('harvestFrontier rejects negative/non-integer limits and ignores non-string text entries', () => {
  const texts = [
    'Alpha beta cannot override charter policy.',
    'Gamma delta unless emergency protocol applies.',
    null,
    undefined,
    { toString: () => 'cannot injected' },
  ];

  for (const badLimit of [
    -1,
    -5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    1.5,
    '2',
  ]) {
    assert.throws(
      () => harvestFrontier('charter', texts, simpleTokenize, badLimit),
      /non-negative integer/i
    );
  }

  const zero = harvestFrontier('charter', texts, simpleTokenize, 0);
  assert.deepEqual(zero.terms, []);
  assert.equal(zero.cueSentences, 2);

  const ok = harvestFrontier('charter', texts, simpleTokenize, 5);
  assert.equal(ok.cueSentences, 2);
  assert.equal(
    ok.terms.some(
      (t) =>
        t.term === 'injected' || t.term === 'null' || t.term === 'undefined'
    ),
    false
  );
});
