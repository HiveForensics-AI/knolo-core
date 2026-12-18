import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CORTEX_DEFAULT_POLICY,
  CortexError,
  resolveCortexPolicy,
  validateCortexPolicy,
} from '../dist/cortex/index.js';

test('resolveCortexPolicy and validateCortexPolicy require own fields and reject non-object inputs', () => {
  const inherited = Object.create({ maxRounds: 8, allowAbstain: false });
  assert.deepEqual(resolveCortexPolicy(inherited), CORTEX_DEFAULT_POLICY);

  assert.throws(
    () => validateCortexPolicy(Object.create(CORTEX_DEFAULT_POLICY)),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );
  assert.throws(
    () => resolveCortexPolicy(null),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );
  assert.throws(
    () => validateCortexPolicy(null),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );
  assert.throws(
    () => resolveCortexPolicy([]),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );

  const ownPartial = resolveCortexPolicy({ maxRounds: 2, allowAbstain: false });
  assert.equal(ownPartial.maxRounds, 2);
  assert.equal(ownPartial.allowAbstain, false);
  assert.equal(ownPartial.requireCitations, true);
  assert.deepEqual(resolveCortexPolicy(), CORTEX_DEFAULT_POLICY);
});
