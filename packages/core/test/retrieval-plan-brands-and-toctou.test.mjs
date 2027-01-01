import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createRetrievalPlan } from '../dist/index.js';

function baseInput() {
  return {
    version: 'retrieval-v4.0',
    normalize: 'unicode-nfkd-diacritic-fold-v1',
    scope: { namespace: ['docs'] },
    generate: ['lexical-postings'],
    constrain: ['namespace'],
    expand: { enabled: false, graph: false },
    rescore: ['bm25l'],
    semantic: { enabled: false, grounded: true },
    diversify: 'stable-id-mmr-v1',
    options: { topK: 5 },
  };
}

test('createRetrievalPlan rejects prototype-stripped built-ins, arguments, cross-realm Errors, and own Symbol.toStringTag spoofing', () => {
  const strippedMap = Object.setPrototypeOf(new Map(), null);
  const strippedSet = Object.setPrototypeOf(new Set(), null);
  const strippedDate = Object.setPrototypeOf(new Date(), null);
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  const crossRealmError = vm.runInNewContext('new Error("x")');
  const argsObj = (function () {
    return arguments;
  })();
  const taggedObj = { [Symbol.toStringTag]: 'Object', topK: 5 };

  for (const exotic of [
    strippedMap,
    strippedSet,
    strippedDate,
    strippedError,
    crossRealmError,
    argsObj,
    taggedObj,
  ]) {
    assert.throws(
      () => createRetrievalPlan({ ...baseInput(), options: exotic }),
      TypeError
    );
    const rootExotic = Object.assign(exotic, baseInput());
    assert.throws(() => createRetrievalPlan(rootExotic), TypeError);
  }
});

test('createRetrievalPlan reads toJSON getter at most once, detects array length mutation, and caps nesting depth', () => {
  // Enumerable own toJSON data/getter returning a string must be read only once.
  let rootToJsonReads = 0;
  const inputWithToJson = { ...baseInput() };
  Object.defineProperty(inputWithToJson, 'toJSON', {
    enumerable: true,
    get() {
      rootToJsonReads += 1;
      return rootToJsonReads === 1 ? 'plain-value' : () => ({ forged: true });
    },
  });
  const plan = createRetrievalPlan(inputWithToJson);
  assert.equal(rootToJsonReads, 1);
  assert.equal(plan.toJSON, 'plain-value');

  // Non-enumerable own toJSON function getter must still be rejected in a single read.
  let nestedToJsonReads = 0;
  const nestedWithFn = { topK: 5 };
  Object.defineProperty(nestedWithFn, 'toJSON', {
    enumerable: false,
    get() {
      nestedToJsonReads += 1;
      return () => ({ forged: true });
    },
  });
  assert.throws(
    () => createRetrievalPlan({ ...baseInput(), options: nestedWithFn }),
    TypeError
  );
  assert.equal(nestedToJsonReads, 1);

  // Mid-loop array length mutation must fail cleanly with TypeError.
  const mutating = ['a', 'b'];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    get() {
      mutating.push('c');
      return 'a';
    },
  });
  assert.throws(
    () => createRetrievalPlan({ ...baseInput(), generate: mutating }),
    /mutated during canonicalization/i
  );

  // Deeply nested plan options must fail with TypeError instead of stack overflow RangeError.
  let deep = { leaf: 1 };
  for (let i = 0; i < 80; i += 1) {
    deep = { child: deep };
  }
  assert.throws(
    () => createRetrievalPlan({ ...baseInput(), options: deep }),
    /maximum nesting depth/i
  );
});
