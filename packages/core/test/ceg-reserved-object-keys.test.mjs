import assert from 'node:assert/strict';
import test from 'node:test';
import { isReservedObjectKey } from '../dist/experimental/kar/authoring/diagnostics.js';
import {
  mergeProducerFragments,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

test('isReservedObjectKey rejects prototype-mutation keys while allowing own Object.prototype-named identifiers', () => {
  for (const key of ['__proto__', 'prototype', 'constructor']) {
    assert.equal(
      isReservedObjectKey(key),
      true,
      `expected ${key} to be reserved`
    );
    const parsed = parseCegSource(
      JSON.stringify({
        format: 'ceg-source-1',
        concepts: { [key]: {} },
        evidence: {},
        relations: [],
        bindings: [],
        requirements: [],
      })
    );
    assert.equal(parsed.ok, false, `expected parseCegSource to reject ${key}`);
    assert.equal(
      parsed.diagnostics.some((d) => d.severity === 'error'),
      true
    );
  }

  for (const key of [
    'toString',
    'valueOf',
    'hasOwnProperty',
    'toLocaleString',
    'customer',
    'policy',
  ]) {
    assert.equal(
      isReservedObjectKey(key),
      false,
      `expected ${key} to be allowed as an own key`
    );
  }
});

test('mergeProducerFragments ignores inherited Object.prototype entries and preserves own prototype-named keys', () => {
  const parsed = parseCegSource(
    JSON.stringify({
      format: 'ceg-source-1',
      concepts: {
        toString: {},
        hasOwnProperty: { label: 'Own' },
      },
      evidence: {
        valueOf: { source: 'a.md' },
        toLocaleString: { source: 'b.md' },
      },
      relations: [],
      bindings: [
        { concept: 'toString', evidence: 'valueOf', requirements: ['r1'] },
      ],
      requirements: ['r1'],
    })
  );
  assert.equal(parsed.ok, true, JSON.stringify(parsed.diagnostics));

  const merged = mergeProducerFragments([parsed.source]);
  assert.deepEqual(merged.diagnostics, []);
  assert.equal(
    Object.prototype.hasOwnProperty.call(merged.source.concepts, 'toString'),
    true
  );
  assert.deepEqual(merged.source.concepts.toString, {});
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      merged.source.concepts,
      'hasOwnProperty'
    ),
    true
  );
  assert.deepEqual(merged.source.concepts.hasOwnProperty, { label: 'Own' });
  assert.equal(
    Object.prototype.hasOwnProperty.call(merged.source.evidence, 'valueOf'),
    true
  );
  assert.deepEqual(merged.source.evidence.valueOf, { source: 'a.md' });
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      merged.source.evidence,
      'toLocaleString'
    ),
    true
  );
  assert.deepEqual(merged.source.evidence.toLocaleString, { source: 'b.md' });

  // Real duplicates across fragments are still reported.
  const conflicted = mergeProducerFragments([
    {
      concepts: { toString: { label: 'First' } },
      evidence: { valueOf: { source: 'a.md' } },
    },
    {
      concepts: { toString: { label: 'Second' } },
      evidence: { valueOf: { source: 'b.md' } },
    },
  ]);
  assert.deepEqual(
    conflicted.diagnostics.map((d) => `${d.code}:${d.path}`),
    [
      'CEG_DUPLICATE_EVIDENCE:evidence.valueOf',
      'CEG_PRODUCER_CONCEPT_DIVERGENCE:concepts.toString',
    ]
  );
  assert.deepEqual(conflicted.source.concepts.toString, { label: 'First' });
});
