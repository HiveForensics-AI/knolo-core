import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEV_COUNT,
  HOLDOUT_COUNT,
  generateDevelopment,
  generateHoldout,
  generateNegative,
} from '../src/corpus.mjs';

const tokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('corpus generators reject non-function tokenizers and malformed tokenizer outputs', () => {
  for (const fn of [generateDevelopment, generateHoldout, generateNegative]) {
    assert.throws(() => fn(null), TypeError);
    assert.throws(() => fn(() => 'bad'), TypeError);
    assert.throws(() => fn(() => [{ term: 42 }]), TypeError);
  }
});

test('generateDevelopment and generateHoldout succeed with token-boundary phrase checks', () => {
  const dev = generateDevelopment(tokenize);
  assert.equal(dev.length, DEV_COUNT);
  const holdout = generateHoldout(tokenize);
  assert.equal(holdout.length, HOLDOUT_COUNT);
});
