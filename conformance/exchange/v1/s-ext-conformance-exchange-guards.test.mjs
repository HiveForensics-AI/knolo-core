import test from 'node:test';
import assert from 'node:assert/strict';
import { runExchangeConformance, validateExchangeExpected } from './run.mjs';

test('runExchangeConformance is repeatable across multiple invocations without module-level state bleed', async () => {
  const first = await runExchangeConformance();
  const second = await runExchangeConformance();
  assert.equal(first.length, 13);
  assert.deepEqual(first, second);
});

test('validateExchangeExpected rejects non-plain objects, own __proto__, empty/sparse/duplicate/blank cases', () => {
  assert.throws(() => validateExchangeExpected(null), TypeError);
  assert.throws(() => validateExchangeExpected([]), TypeError);
  const stripped = new Error('x');
  Object.setPrototypeOf(stripped, null);
  assert.throws(() => validateExchangeExpected(stripped), TypeError);
  assert.throws(() => validateExchangeExpected(JSON.parse('{"__proto__":{"a":1},"cases":["valid-offer"]}')), /__proto__/);
  assert.throws(() => validateExchangeExpected({ cases: [] }), /non-empty cases/);
  assert.throws(() => validateExchangeExpected({ cases: ['valid-offer', 'valid-offer'] }), /duplicate/);
  assert.throws(() => validateExchangeExpected({ cases: ['   '] }), /non-empty string/);
  const sparse = new Array(2);
  sparse[0] = 'valid-offer';
  assert.throws(() => validateExchangeExpected({ cases: sparse }), /sparse/);
  assert.throws(() => validateExchangeExpected(Object.create({ cases: ['valid-offer'] })), TypeError);
});
