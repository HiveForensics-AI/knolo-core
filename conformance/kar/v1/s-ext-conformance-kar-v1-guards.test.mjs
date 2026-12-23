import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertKarVectors,
  runKarConformance,
  validateKarExpected,
} from './run.mjs';

test('runKarConformance verifies all 12 KAR v1 vectors against expected.json', () => {
  const { accepted, payload } = runKarConformance({ accept: false });
  assert.equal(accepted, false);
  assert.equal(payload.vectors.length, 12);
});

test('validateKarExpected and assertKarVectors fail closed on malformed, duplicate, missing, or passing tamper vectors', () => {
  assert.throws(() => validateKarExpected(null), TypeError);
  assert.throws(() => validateKarExpected({ format: 'bad', vectors: [] }), /unexpected kar conformance format/);
  assert.throws(() => validateKarExpected({ format: 'kar-conformance-v1', vectors: [] }), /non-empty vectors/);
  assert.throws(
    () => validateKarExpected(JSON.parse('{"format":"kar-conformance-v1","__proto__":{"x":1},"vectors":[{"id":"support"}]}')),
    /__proto__/,
  );
  assert.throws(
    () => validateKarExpected({ format: 'kar-conformance-v1', vectors: [{ id: 'support' }, { id: 'support' }] }),
    /duplicate kar vector id/,
  );
  assert.throws(
    () => validateKarExpected({ format: 'kar-conformance-v1', vectors: [{ id: 'support' }] }),
    /missing required kar vector id/,
  );

  const valid = runKarConformance({ accept: false }).payload.vectors;
  const badTamper = valid.map((v) => (v.id === 'tamper-rejection' ? { ...v, verifyOk: true } : v));
  assert.throws(() => assertKarVectors(badTamper), /tamper-rejection did not fail closed/);
});
