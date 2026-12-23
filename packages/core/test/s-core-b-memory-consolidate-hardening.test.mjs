import assert from 'node:assert/strict';
import test from 'node:test';
import { consolidateMemories } from '../dist/memory/consolidate.js';

function sampleMemory() {
  return {
    id: 'mem-1',
    kind: 'fact',
    labels: ['core'],
    namespace: 'app',
    text: 'hello',
    ts: 100,
    importance: 0.8,
    confidence: 0.9,
  };
}

test('consolidateMemories rejects exotic built-in options, -0 numeric bounds, and huge sparse filter/memory arrays', () => {
  const mem = sampleMemory();

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();

  for (const badOpts of [
    null,
    [],
    strippedError,
    argsObj,
    new Date(),
    new Map(),
    Object.create(new Date()),
    Promise.resolve(1),
  ]) {
    assert.throws(() => consolidateMemories([mem], badOpts));
  }

  // Inherited plain-object options are ignored rather than applied.
  const inheritedDocs = consolidateMemories(
    [mem],
    Object.create({ minImportance: 0.99, kind: 'other' })
  );
  assert.equal(inheritedDocs.length, 1);

  for (const negZeroOpts of [
    { minImportance: -0 },
    { minConfidence: -0 },
    { minAgeMs: -0 },
    { maxAgeMs: -0 },
    { now: -0 },
  ]) {
    assert.throws(() => consolidateMemories([mem], negZeroOpts));
  }

  // Huge sparse arrays fail closed immediately.
  assert.throws(() => consolidateMemories(new Array(10_000_000)));
  assert.throws(() => consolidateMemories([mem], { kind: new Array(10_000_000) }));
  assert.throws(() =>
    consolidateMemories([mem], { namespace: new Array(10_000_000) })
  );

  // Exotic built-in memory entry rejected.
  assert.throws(() => consolidateMemories([strippedError]));
});

test('consolidateMemories snapshots filter arrays once and detects mid-loop mutation', () => {
  const mem = sampleMemory();
  let reads = 0;
  const kindArr = ['fact'];
  Object.defineProperty(kindArr, 0, {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 'fact' : 'other';
    },
  });
  const docs = consolidateMemories([mem], { kind: kindArr, now: 200 });
  assert.equal(reads, 1);
  assert.equal(docs.length, 1);

  const mutating = ['fact'];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    get() {
      mutating.push('extra');
      return 'fact';
    },
  });
  assert.throws(() => consolidateMemories([mem], { kind: mutating, now: 200 }));
});
