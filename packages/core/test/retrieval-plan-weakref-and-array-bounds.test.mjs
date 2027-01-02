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

test('createRetrievalPlan rejects prototype-stripped WeakRef and FinalizationRegistry (same-realm and cross-realm)', () => {
  const strippedWeakRef = Object.setPrototypeOf(
    new WeakRef({}),
    Object.prototype
  );
  const crossWeakRef = vm.runInNewContext(
    'Object.setPrototypeOf(new WeakRef({}), Object.prototype)'
  );
  const strippedReg = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    Object.prototype
  );
  const crossReg = vm.runInNewContext(
    'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
  );

  for (const exotic of [strippedWeakRef, crossWeakRef, strippedReg, crossReg]) {
    assert.throws(
      () => createRetrievalPlan({ ...baseInput(), options: exotic }),
      TypeError
    );
    const rootExotic = Object.assign(exotic, baseInput());
    assert.throws(() => createRetrievalPlan(rootExotic), TypeError);
  }
});

test('createRetrievalPlan immediately rejects shrinking arrays and invalid proxy array lengths', () => {
  // Shrinking during index 0 read must fail immediately with mutation error (not sparse error or late check).
  let secondRead = 0;
  const shrinking = ['a', 'b'];
  Object.defineProperty(shrinking, 0, {
    enumerable: true,
    get() {
      shrinking.length = 1;
      return 'a';
    },
  });
  Object.defineProperty(shrinking, 1, {
    enumerable: true,
    get() {
      secondRead += 1;
      return 'b';
    },
  });
  assert.throws(
    () => createRetrievalPlan({ ...baseInput(), generate: shrinking }),
    /mutated during canonicalization/i
  );
  assert.equal(secondRead, 0);

  // Invalid proxy array lengths (-1, -0, NaN, Infinity, non-integer) must throw TypeError (not RangeError).
  for (const badLen of [-1, -0, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const badProxy = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => createRetrievalPlan({ ...baseInput(), generate: badProxy }),
      TypeError
    );
  }
});
