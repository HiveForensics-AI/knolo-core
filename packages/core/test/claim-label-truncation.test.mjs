import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeNodeId,
  normalizeClaimLabel,
} from '../dist/graph/claim_graph.js';

test('normalizeClaimLabel returns empty string for non-positive or non-finite maxLen except Infinity', () => {
  assert.equal(normalizeClaimLabel('hello world', 0), '');
  assert.equal(normalizeClaimLabel('hello world', -0), '');
  assert.equal(normalizeClaimLabel('hello world', -3), '');
  assert.equal(normalizeClaimLabel('hello world', Number.NaN), '');
  assert.equal(normalizeClaimLabel('hello world', -Infinity), '');
  assert.equal(
    normalizeClaimLabel('  Hello   World  ', Infinity),
    'hello world'
  );
});

test('normalizeClaimLabel trims trailing space exposed by truncation so it remains idempotent', () => {
  const truncated = normalizeClaimLabel('hello world', 6);
  assert.equal(truncated, 'hello');
  assert.equal(normalizeClaimLabel(truncated, 6), truncated);

  const longLabel = `${'a'.repeat(199)} b`;
  const normalized = normalizeClaimLabel(longLabel);
  assert.equal(normalized, 'a'.repeat(199));
  assert.equal(normalizeClaimLabel(normalized), normalized);
  assert.equal(computeNodeId(longLabel), computeNodeId(normalized));
});

test('normalizeClaimLabel does not split UTF-16 surrogate pairs at truncation boundary', () => {
  const astral = '\u{10428}'; // DESERET SMALL LETTER LONG I (invariant under NFKD/lowercase, 2 UTF-16 code units)
  assert.equal(normalizeClaimLabel(`a${astral}b`, 2), 'a');
  assert.equal(normalizeClaimLabel(astral, 1), '');
  assert.equal(normalizeClaimLabel(`hi ${astral}`, 4), 'hi');
  assert.equal(normalizeClaimLabel(`a${astral}b`, 3), `a${astral}`);
});
