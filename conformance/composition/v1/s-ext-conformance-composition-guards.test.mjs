import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertCompositionVectors,
  runCompositionConformance,
  validateCompositionExpected,
} from './run.mjs';

test('runCompositionConformance verifies all 16 composition vectors against expected.json', async () => {
  const result = await runCompositionConformance({ accept: false });
  assert.equal(result.accepted, false);
  assert.equal(result.vectors.length, 16);
});

test('validateCompositionExpected and assertCompositionVectors fail closed on malformed/missing/duplicate/proto inputs', () => {
  assert.throws(() => validateCompositionExpected(null), TypeError);
  assert.throws(() => validateCompositionExpected({ format: 'wrong', vectors: [] }), /unexpected composition conformance format/);
  assert.throws(() => validateCompositionExpected({ format: 'composition-conformance-v1', vectors: [] }), /non-empty vectors/);
  assert.throws(
    () => validateCompositionExpected(JSON.parse('{"format":"composition-conformance-v1","__proto__":{"polluted":true},"vectors":[{"id":"two-image"}]}')),
    /__proto__/,
  );
  assert.throws(
    () => validateCompositionExpected({ format: 'composition-conformance-v1', vectors: [{ id: 'two-image' }, { id: 'two-image' }] }),
    /duplicate vector id/,
  );
  assert.throws(
    () => validateCompositionExpected({ format: 'composition-conformance-v1', vectors: [{ id: 'two-image' }] }),
    /missing required vector id/,
  );

  assert.throws(() => assertCompositionVectors([]), /expected 16/);
  const broken = Array.from({ length: 16 }, (_, i) => ({ id: `fake-${i}`, ok: true }));
  assert.throws(() => assertCompositionVectors(broken), /missing required vector/);
});
