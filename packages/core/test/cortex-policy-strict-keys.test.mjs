import assert from 'node:assert/strict';
import test from 'node:test';
import { CortexError } from '../dist/cortex/errors.js';
import {
  CORTEX_DEFAULT_POLICY,
  resolveCortexPolicy,
  validateCortexPolicy,
} from '../dist/cortex/policy.js';

const isPolicyInvalid = (err) =>
  err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID';

test('resolveCortexPolicy and validateCortexPolicy reject unknown policy fields and additional built-in non-records', () => {
  for (const bad of [
    { requireCitation: false },
    { allowAbstention: false },
    { ...CORTEX_DEFAULT_POLICY, extra: 1 },
  ]) {
    assert.throws(() => resolveCortexPolicy(bad), isPolicyInvalid);
    assert.throws(() => validateCortexPolicy(bad), isPolicyInvalid);
  }

  for (const nonRecord of [
    new URL('https://example.com'),
    new URLSearchParams('maxRounds=2'),
    Object(1n),
    Object(Symbol('policy')),
  ]) {
    assert.throws(() => resolveCortexPolicy(nonRecord), isPolicyInvalid);
    assert.throws(() => validateCortexPolicy(nonRecord), isPolicyInvalid);
  }

  assert.deepEqual(
    resolveCortexPolicy(Object.create({ maxRounds: 8, allowAbstain: false })),
    CORTEX_DEFAULT_POLICY
  );
  assert.deepEqual(validateCortexPolicy(CORTEX_DEFAULT_POLICY), CORTEX_DEFAULT_POLICY);
});
