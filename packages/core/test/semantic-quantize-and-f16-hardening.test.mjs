import assert from 'node:assert/strict';
import test from 'node:test';

import { decodeScaleF16, quantizeEmbeddingInt8L2Norm } from '../dist/index.js';

test('quantizeEmbeddingInt8L2Norm rejects sparse arrays and decodeScaleF16 rejects -0', () => {
  const sparse = [1, , 2];
  assert.throws(() => quantizeEmbeddingInt8L2Norm(sparse), /sparse holes/i);
  assert.throws(() => decodeScaleF16(-0), RangeError);
});
