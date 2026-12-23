import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertCoverageVectors,
  runKarCoverageConformance,
  validateCoverageExpected,
} from './run.mjs';

test('runKarCoverageConformance verifies all 12 coverage vectors against expected.json', () => {
  const { accepted, payload } = runKarCoverageConformance({ accept: false });
  assert.equal(accepted, false);
  assert.equal(payload.vectors.length, 12);
});

test('validateCoverageExpected and assertCoverageVectors fail closed on malformed, missing, duplicate, and passing tamper vectors', () => {
  assert.throws(() => validateCoverageExpected(null), TypeError);
  assert.throws(() => validateCoverageExpected({ format: 'bad', vectors: [] }), /unexpected coverage conformance format/);
  assert.throws(() => validateCoverageExpected({ format: 'kar-coverage-conformance-v1', vectors: [] }), /non-empty vectors/);
  assert.throws(
    () => validateCoverageExpected(JSON.parse('{"format":"kar-coverage-conformance-v1","__proto__":{"a":1},"vectors":[{"id":"balanced-met"}]}')),
    /__proto__/,
  );
  assert.throws(
    () => validateCoverageExpected({ format: 'kar-coverage-conformance-v1', vectors: [{ id: 'balanced-met' }, { id: 'balanced-met' }] }),
    /duplicate coverage vector id/,
  );
  assert.throws(
    () => validateCoverageExpected({ format: 'kar-coverage-conformance-v1', vectors: [{ id: 'balanced-met' }] }),
    /missing required coverage vector id/,
  );

  const valid = runKarCoverageConformance({ accept: false }).payload.vectors;
  const tampered = valid.map((v) => (v.id === 'kar-root-tamper' ? { ...v, verifyOk: true } : v));
  assert.throws(() => assertCoverageVectors(tampered), /kar-root-tamper did not fail closed/);
});
