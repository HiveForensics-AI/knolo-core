import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyCortexAnswer } from '../dist/cortex/verify.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

test('verifyCortexAnswer rejects prototype-stripped exotic built-ins and invalid retriever', async () => {
  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();

  for (const badInput of [
    null,
    [],
    strippedError,
    argsObj,
    new Date(),
    new Map(),
    Promise.resolve(1),
    Object.create(new Date()),
  ]) {
    const res = await verifyCortexAnswer(badInput);
    assert.equal(res.ok, false);
    assert.equal(res.code, 'CORTEX_TRACE_INVALID');
  }

  const badRetriever = await verifyCortexAnswer({
    image: new Uint8Array(8),
    question: 'hello',
    result: {},
    retriever: 'not-a-fn',
  });
  assert.equal(badRetriever.ok, false);
  assert.equal(badRetriever.code, 'CORTEX_POLICY_INVALID');
});

test('verifyCortexAnswer rejects detached image buffers and invalid/detached/non-finite queryEmbedding', async () => {
  const detachedBuf = detachArrayBuffer(new ArrayBuffer(16));
  const resDetachedAb = await verifyCortexAnswer({
    image: detachedBuf,
    question: 'hello',
    result: {},
  });
  assert.equal(resDetachedAb.ok, false);
  assert.equal(resDetachedAb.code, 'CORTEX_IMAGE_INVALID');

  const backing = new ArrayBuffer(16);
  const detachedView = new Uint8Array(backing);
  detachArrayBuffer(backing);
  const resDetachedView = await verifyCortexAnswer({
    image: detachedView,
    question: 'hello',
    result: {},
  });
  assert.equal(resDetachedView.ok, false);
  assert.equal(resDetachedView.code, 'CORTEX_IMAGE_INVALID');

  const embBacking = new ArrayBuffer(16);
  const detachedEmb = new Float32Array(embBacking);
  detachArrayBuffer(embBacking);

  for (const badEmb of [
    detachedEmb,
    new Uint8Array(8),
    new Float64Array([1, 2]),
    new Float32Array([1, Number.NaN]),
    new Float32Array([1, Number.POSITIVE_INFINITY]),
    [1, 2],
    { [Symbol.toStringTag]: 'Float32Array', length: 2 },
  ]) {
    const res = await verifyCortexAnswer({
      image: new Uint8Array(8),
      question: 'hello',
      result: {},
      queryEmbedding: badEmb,
    });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'CORTEX_TRACE_INVALID');
  }
});
