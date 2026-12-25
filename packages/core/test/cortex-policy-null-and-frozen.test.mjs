import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CORTEX_DEFAULT_POLICY,
  CORTEX_LIMITS,
  CortexError,
  resolveCortexPolicy,
  validateCortexPolicy,
} from '../dist/cortex/index.js';

test('resolveCortexPolicy fails closed on explicit null policy fields instead of applying defaults', () => {
  for (const field of [
    'maxRounds',
    'maxCandidatesPerRound',
    'maxEvidenceInAnswer',
    'requireCitations',
    'allowSemanticRerank',
    'allowAbstain',
  ]) {
    assert.throws(
      () => resolveCortexPolicy({ [field]: null }),
      (err) =>
        err instanceof CortexError &&
        err.code === 'CORTEX_POLICY_INVALID' &&
        err.path === field
    );
  }

  // Explicit undefined still falls back to default
  const withUndefined = resolveCortexPolicy({
    maxRounds: undefined,
    allowAbstain: undefined,
  });
  assert.deepEqual(withUndefined, CORTEX_DEFAULT_POLICY);
});

test('resolveCortexPolicy and validateCortexPolicy reject non-record built-in objects and freeze exported defaults', () => {
  for (const bad of [
    new Date(),
    /abc/,
    new Map(),
    new Set(),
    new Uint8Array([1]),
  ]) {
    assert.throws(
      () => resolveCortexPolicy(bad),
      (err) =>
        err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
    assert.throws(
      () => validateCortexPolicy(bad),
      (err) =>
        err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
  }

  assert.equal(Object.isFrozen(CORTEX_LIMITS), true);
  assert.equal(Object.isFrozen(CORTEX_DEFAULT_POLICY), true);
});
