import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HOLDOUT_COUNT,
  generateHoldout,
  generateNegative,
} from '../src/holdout.mjs';

const tokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('kar-semantics holdout generators reject invalid tokenizers and produce exact holdout count', () => {
  for (const fn of [generateHoldout, generateNegative]) {
    assert.throws(() => fn(null), TypeError);
    assert.throws(() => fn(() => 'not-array'), TypeError);
    assert.throws(() => fn(() => [{ term: 99 }]), TypeError);
  }
  const holdout = generateHoldout(tokenize);
  assert.equal(holdout.length, HOLDOUT_COUNT);
});
