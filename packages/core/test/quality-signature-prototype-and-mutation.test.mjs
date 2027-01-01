import assert from 'node:assert/strict';
import test from 'node:test';
import { knsDistance } from '../dist/quality/signature.js';

test('knsDistance checks own index before reading so sparse prototype getters never run or bypass validation', () => {
  let protoGetterCalls = 0;
  class SparseTuple extends Array {}
  Object.defineProperty(SparseTuple.prototype, '0', {
    configurable: true,
    get() {
      protoGetterCalls += 1;
      Object.defineProperty(this, '0', { value: 0, enumerable: true, configurable: true });
      return 0;
    },
  });

  const sparse = new SparseTuple(3);
  sparse[1] = 0;
  sparse[2] = 0;

  assert.throws(() => knsDistance(sparse, [0, 0, 0]), RangeError);
  assert.throws(() => knsDistance([0, 0, 0], sparse), RangeError);
  assert.equal(protoGetterCalls, 0);
});

test('knsDistance rejects mid-loop tuple length mutation', () => {
  const mutatingA = [0, 0, 0];
  Object.defineProperty(mutatingA, '0', {
    enumerable: true,
    configurable: true,
    get() {
      mutatingA.length = 10;
      return 0;
    },
  });
  assert.throws(() => knsDistance(mutatingA, [0, 0, 0]), TypeError);

  const mutatingB = [0, 0, 0];
  Object.defineProperty(mutatingB, '2', {
    enumerable: true,
    configurable: true,
    get() {
      mutatingB.length = 1;
      return 0;
    },
  });
  assert.throws(() => knsDistance([0, 0, 0], mutatingB), TypeError);
});
