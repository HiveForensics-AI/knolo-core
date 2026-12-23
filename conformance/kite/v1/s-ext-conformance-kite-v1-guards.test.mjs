import test from 'node:test';
import assert from 'node:assert/strict';
import { runKiteConformance, validateKiteExpected } from './run.mjs';

test('runKiteConformance verifies all 5 KITE vectors including warranted tamper check', async () => {
  const { accepted, actual } = await runKiteConformance({ accept: false });
  assert.equal(accepted, false);
  assert.equal(actual.cases.length, 5);
});

test('validateKiteExpected rejects non-plain objects, own __proto__, bad format, and missing/duplicate cases', () => {
  assert.throws(() => validateKiteExpected(null), TypeError);
  assert.throws(() => validateKiteExpected({ format: 'bad', cases: [] }), /unexpected kite conformance format/);
  assert.throws(() => validateKiteExpected({ format: 'kite-conformance-v1', cases: [] }), /non-empty cases/);
  assert.throws(
    () => validateKiteExpected(JSON.parse('{"format":"kite-conformance-v1","__proto__":{"a":1},"cases":[{"id":"undetermined"}]}')),
    /__proto__/,
  );
  assert.throws(
    () => validateKiteExpected({ format: 'kite-conformance-v1', cases: [{ id: 'undetermined' }, { id: 'undetermined' }] }),
    /duplicate kite case id/,
  );
  assert.throws(
    () => validateKiteExpected({ format: 'kite-conformance-v1', cases: [{ id: 'undetermined' }] }),
    /missing required kite case id/,
  );
});
