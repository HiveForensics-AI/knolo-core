import assert from 'node:assert/strict';
import test from 'node:test';
import { knsDistance, knsSignature } from '../dist/quality/signature.js';

test('knsDistance rejects -0 in either signature tuple and preserves valid distances', () => {
  const validA = knsSignature('alpha');
  const validB = knsSignature('beta');
  assert.equal(knsDistance(validA, validA), 0);
  const d = knsDistance(validA, validB);
  assert.ok(d > 0 && d <= 0.5);

  for (let i = 0; i < 3; i += 1) {
    const negA = [0, 0, 0];
    negA[i] = -0;
    assert.throws(() => knsDistance(negA, [0, 0, 0]), RangeError);
    const negB = [0, 0, 0];
    negB[i] = -0;
    assert.throws(() => knsDistance([0, 0, 0], negB), RangeError);
  }
});
