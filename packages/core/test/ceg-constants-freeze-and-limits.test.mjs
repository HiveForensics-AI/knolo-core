import assert from 'node:assert/strict';
import test from 'node:test';
import { CEG_LIMITS, resolveLimits } from '../dist/experimental/kar/authoring/constants.js';

test('CEG_LIMITS is frozen at runtime so callers cannot mutate shared authoring defaults', () => {
  assert.equal(Object.isFrozen(CEG_LIMITS), true);
  const originalMaxConcepts = CEG_LIMITS.maxConcepts;
  assert.throws(() => {
    CEG_LIMITS.maxConcepts = 1;
  }, TypeError);
  assert.equal(CEG_LIMITS.maxConcepts, originalMaxConcepts);
  assert.equal(resolveLimits().maxConcepts, originalMaxConcepts);
});

test('resolveLimits rejects built-in non-record objects while preserving plain and null-prototype overrides', () => {
  const builtIns = [
    new Date(),
    /abc/,
    new Map([['maxConcepts', 1]]),
    new Set([1]),
    new WeakMap(),
    new WeakSet(),
    new Error('boom'),
    Promise.resolve(),
    new ArrayBuffer(8),
    new Uint8Array(4),
    new DataView(new ArrayBuffer(8)),
    new Number(5),
    new String('5'),
    new Boolean(true),
  ];
  for (const bad of builtIns) {
    assert.throws(
      () => resolveLimits(bad),
      /CEG limits override must be an object\./,
      `expected rejection for ${Object.prototype.toString.call(bad)}`,
    );
  }

  const nullProto = Object.assign(Object.create(null), { maxDepth: 12 });
  const resolved = resolveLimits(nullProto);
  assert.equal(resolved.maxDepth, 12);
  assert.equal(resolved.maxConcepts, CEG_LIMITS.maxConcepts);
});
