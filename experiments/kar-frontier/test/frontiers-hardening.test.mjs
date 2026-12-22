import assert from 'node:assert/strict';
import test from 'node:test';
import { harvestFrontier, morphologicalFrontier } from '../src/frontiers.mjs';

const tok = (s) => String(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((term) => ({ term }));

test('frontiers validate arguments and harvest deterministic cue terms', () => {
  assert.throws(() => morphologicalFrontier('refund', null), TypeError);
  assert.throws(() => harvestFrontier('refund', ['cannot waive fee.'], null), TypeError);
  assert.throws(() => harvestFrontier('refund', 'not-array', tok), TypeError);
  assert.throws(() => harvestFrontier('refund', ['cannot waive fee.'], tok, -1), RangeError);

  const h = harvestFrontier('refund', ['This policy cannot override sovereign arbitration.'], tok, 2);
  assert.equal(h.cueSentences, 1);
  assert.ok(h.terms.length <= 2);
});
