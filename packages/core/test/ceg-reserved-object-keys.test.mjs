import assert from 'node:assert/strict';
import test from 'node:test';
import { isReservedObjectKey } from '../dist/experimental/kar/authoring/diagnostics.js';
import {
  mergeProducerFragments,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

test('isReservedObjectKey rejects Object.prototype property names so parseCegSource fails closed instead of corrupting mergeProducerFragments', () => {
  for (const key of [
    '__proto__',
    'prototype',
    'constructor',
    'toString',
    'valueOf',
    'hasOwnProperty',
    'isPrototypeOf',
  ]) {
    assert.equal(isReservedObjectKey(key), true, `expected ${key} to be reserved`);
  }
  assert.equal(isReservedObjectKey('customer'), false);
  assert.equal(isReservedObjectKey('policy'), false);

  const parsed = parseCegSource(
    JSON.stringify({
      format: 'ceg-source-1',
      concepts: { toString: {} },
      evidence: { valueOf: { source: 'a.md' } },
      relations: [],
      bindings: [
        { concept: 'toString', evidence: 'valueOf', requirements: ['r1'] },
      ],
      requirements: ['r1'],
    })
  );
  assert.equal(parsed.ok, false);
  assert.equal(
    parsed.diagnostics.some((d) => d.severity === 'error'),
    true
  );

  // Valid source with non-reserved keys still parses and merges cleanly.
  const ok = parseCegSource(
    JSON.stringify({
      format: 'ceg-source-1',
      concepts: { customer: {} },
      evidence: { doc1: { source: 'a.md' } },
      relations: [],
      bindings: [
        { concept: 'customer', evidence: 'doc1', requirements: ['r1'] },
      ],
      requirements: ['r1'],
    })
  );
  assert.equal(ok.ok, true);
  const merged = mergeProducerFragments([ok.source]);
  assert.deepEqual(merged.diagnostics, []);
  assert.ok(merged.source.concepts.customer);
});
