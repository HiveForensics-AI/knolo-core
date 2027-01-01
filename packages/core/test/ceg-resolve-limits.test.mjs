import assert from 'node:assert/strict';
import test from 'node:test';
import { CEG_LIMITS, resolveLimits } from '../dist/experimental/kar/authoring/constants.js';

test('resolveLimits preserves defaults for explicit undefined overrides and ignores inherited fields', () => {
  const withUndefined = resolveLimits({ maxConcepts: undefined, maxDepth: 10 });
  assert.equal(withUndefined.maxConcepts, CEG_LIMITS.maxConcepts);
  assert.equal(withUndefined.maxDepth, 10);

  const inherited = Object.create({ maxConcepts: 1, maxRelations: 2 });
  assert.deepEqual(resolveLimits(inherited), CEG_LIMITS);
});

test('resolveLimits rejects non-object overrides and non-positive or non-integer limits', () => {
  for (const bad of [null, [], '10', 42, true]) {
    assert.throws(() => resolveLimits(bad), /object/i);
  }
  for (const bad of [0, -0, -1, 1.5, NaN, Infinity, '10', null]) {
    assert.throws(() => resolveLimits({ maxConcepts: bad }), /maxConcepts/);
  }
});
