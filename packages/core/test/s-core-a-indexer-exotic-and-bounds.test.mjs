import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIndex } from '../dist/indexer.js';

test('buildIndex rejects prototype-stripped Errors, tag-spoofed Errors, arguments, exotic built-ins, and revoked proxies', () => {
  const fields = { id: 0, text: 'alpha beta' };
  const strippedError = Object.assign(Object.setPrototypeOf(new Error('x'), null), fields);
  const tagSpoofedError = Object.defineProperty(
    Object.assign(Object.setPrototypeOf(new Error('x'), null), fields),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return Object.assign(arguments, fields);
  })();
  const strippedMap = Object.assign(Object.setPrototypeOf(new Map(), null), fields);
  const strippedWeakRef = Object.assign(Object.setPrototypeOf(new WeakRef({}), null), fields);
  const revokedBlock = Proxy.revocable({ ...fields }, {});
  revokedBlock.revoke();

  for (const bad of [
    strippedError,
    tagSpoofedError,
    argsObj,
    strippedMap,
    strippedWeakRef,
    revokedBlock.proxy,
    new Date(),
    Object.create(fields),
  ]) {
    assert.throws(() => buildIndex([bad]), TypeError);
  }

  const revokedArr = Proxy.revocable([fields], {});
  revokedArr.revoke();
  assert.throws(() => buildIndex(revokedArr.proxy), TypeError);
});

test('buildIndex aborts on mid-indexing blocks length mutation and sparse local-prototype holes', () => {
  const mutBlocks = [
    { id: 0, text: 'first' },
    { id: 1, text: 'second' },
  ];
  Object.defineProperty(mutBlocks[0], 'text', {
    enumerable: true,
    get() {
      mutBlocks.length = 1;
      return 'first';
    },
  });
  assert.throws(() => buildIndex(mutBlocks), /mutated/i);

  const localProto = Object.create(Array.prototype);
  localProto[1] = { id: 1, text: 'leaked' };
  const sparse = Object.setPrototypeOf([{ id: 0, text: 'ok' }, ,], localProto);
  assert.throws(() => buildIndex(sparse), /dense/i);

  // Normal indexing continues to work cleanly.
  const idx = buildIndex([
    { id: 0, text: 'knolo core' },
    { id: 1, text: 'core index' },
  ]);
  assert.equal(idx.lexicon.length, 3);
  assert.ok(idx.postings.length > 0);
});
