import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { consolidateMemories } from '../dist/index.js';

test('consolidateMemories rejects exotic built-ins as options and rejects -0 numeric thresholds', () => {
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  assert.throws(
    () => consolidateMemories([], strippedDate),
    /options must be an object/i
  );

  const crossRealmMap = vm.runInNewContext('new Map()');
  assert.throws(
    () => consolidateMemories([], crossRealmMap),
    /options must be an object/i
  );

  assert.throws(
    () => consolidateMemories([], { minImportance: -0 }),
    /minImportance/i
  );
  assert.throws(
    () => consolidateMemories([], { minConfidence: -0 }),
    /minConfidence/i
  );
  assert.throws(() => consolidateMemories([], { minAgeMs: -0 }), /minAgeMs/i);
  assert.throws(() => consolidateMemories([], { maxAgeMs: -0 }), /maxAgeMs/i);

  assert.deepEqual(
    consolidateMemories([], {
      minImportance: 0,
      minConfidence: 0,
      minAgeMs: 0,
      maxAgeMs: 0,
    }),
    []
  );
});
