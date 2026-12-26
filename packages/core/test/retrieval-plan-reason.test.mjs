import assert from 'node:assert/strict';
import test from 'node:test';
import { createRetrievalPlan } from '../dist/index.js';

function basePlan() {
  return {
    version: 'retrieval-v4.0',
    normalize: 'v1',
    scope: { namespace: ['docs'] },
    generate: ['bm25'],
    constrain: [],
    expand: { enabled: false, graph: false },
    rescore: [],
    semantic: { enabled: false, grounded: false },
    diversify: 'none',
    options: { topK: 5 },
  };
}

test('createRetrievalPlan names the offending nested path while keeping TypeError', () => {
  assert.throws(
    () =>
      createRetrievalPlan({
        ...basePlan(),
        options: { weights: [1, Number.POSITIVE_INFINITY] },
      }),
    (err) =>
      err instanceof TypeError &&
      /Retrieval plan contains non-finite number\. plan\.options\.weights\[1\] must be a finite number\./.test(
        err.message
      )
  );

  assert.throws(
    () =>
      createRetrievalPlan({
        ...basePlan(),
        options: { big: 10n },
      }),
    (err) =>
      err instanceof TypeError &&
      /Retrieval plan contains unsupported bigint value\. plan\.options\.big cannot be bigint\./.test(
        err.message
      )
  );

  const sparse = new Array(2);
  sparse[0] = 'docs';
  assert.throws(
    () =>
      createRetrievalPlan({
        ...basePlan(),
        scope: { namespace: sparse },
      }),
    (err) =>
      err instanceof TypeError &&
      /Retrieval plan contains sparse array\. plan\.scope\.namespace\[1\] must not be a sparse hole\./.test(
        err.message
      )
  );

  assert.throws(
    () =>
      createRetrievalPlan({
        ...basePlan(),
        options: { when: new Date() },
      }),
    (err) =>
      err instanceof TypeError &&
      /Retrieval plan contains non-plain object\. plan\.options\.when must be a plain object\./.test(
        err.message
      )
  );

  assert.throws(
    () =>
      createRetrievalPlan({
        ...basePlan(),
        options: { spoof: { toJSON: () => ({ ok: true }) } },
      }),
    (err) =>
      err instanceof TypeError &&
      /Retrieval plan contains non-plain object\. plan\.options\.spoof\.toJSON must not be a function\./.test(
        err.message
      )
  );

  const cyclic = { nested: {} };
  cyclic.nested.loop = cyclic.nested;
  assert.throws(
    () =>
      createRetrievalPlan({
        ...basePlan(),
        options: cyclic,
      }),
    (err) =>
      err instanceof TypeError &&
      /Retrieval plan contains circular reference\. plan\.options\.nested\.loop is circular\./.test(
        err.message
      )
  );

  const mutating = ['a', 'b'];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    get() {
      mutating.push('c');
      return 'a';
    },
  });
  assert.throws(
    () =>
      createRetrievalPlan({
        ...basePlan(),
        generate: mutating,
      }),
    (err) =>
      err instanceof TypeError &&
      /Retrieval plan array mutated during canonicalization\. plan\.generate length changed\./.test(
        err.message
      )
  );

  // Depth limit reports the deep path
  let deep = { leaf: 1 };
  for (let i = 0; i < 66; i += 1) {
    deep = { next: deep };
  }
  assert.throws(
    () =>
      createRetrievalPlan({
        ...basePlan(),
        options: deep,
      }),
    (err) =>
      err instanceof TypeError &&
      /Retrieval plan exceeds maximum nesting depth\. plan\.options\.next/.test(
        err.message
      )
  );
});
