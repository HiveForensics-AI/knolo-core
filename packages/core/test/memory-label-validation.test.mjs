import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesMemoryLabels, validateMemoryLabels } from '../dist/index.js';

test('validateMemoryLabels and matchesMemoryLabels reject non-array inputs and sparse arrays with inherited hole values', () => {
  for (const bad of [42, true, {}, new Set(['alpha'])]) {
    assert.throws(
      () => validateMemoryLabels(bad),
      /Memory labels must be a string or an array of strings/
    );
    assert.throws(
      () => matchesMemoryLabels(['alpha'], bad),
      /Memory labels must be a string or an array of strings/
    );
  }

  const sparse = ['alpha'];
  sparse.length = 2;
  assert.throws(
    () => validateMemoryLabels(sparse),
    /Memory labels must be strings/
  );

  const localArrProto = Object.create(Array.prototype);
  localArrProto[1] = 'injected';
  const sparseWithProtoHole = Object.setPrototypeOf(['alpha'], localArrProto);
  sparseWithProtoHole.length = 2;
  assert.throws(
    () => validateMemoryLabels(sparseWithProtoHole),
    /Memory labels must be strings/
  );
  assert.throws(
    () => matchesMemoryLabels(['injected'], sparseWithProtoHole),
    /Memory labels must be strings/
  );

  const { proxy: revokedLabels, revoke: revokeLabels } = Proxy.revocable(
    [],
    {}
  );
  revokeLabels();
  assert.throws(
    () => validateMemoryLabels(revokedLabels),
    /Memory labels must be a string or an array of strings/
  );

  // Real empty array (length +0) remains valid, while a Proxy reporting -0 length is rejected.
  assert.deepEqual(validateMemoryLabels([]), []);
  const negZeroLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => validateMemoryLabels(negZeroLen),
    /Memory labels must be a string or an array of strings/
  );
});
