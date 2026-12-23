import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  buildPack,
  mountPackFromBuffer,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';

async function makePack() {
  const built = await buildPack([{ text: 'alpha beta gamma', docId: 'doc-1' }]);
  const bytes = built instanceof Uint8Array ? built : built.bytes;
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return mountPackFromBuffer(buf);
}

test('verifyReceipt snapshots receipt once against getter TOCTOU, blocks toJSON spoofing, and rejects exotic built-ins', async () => {
  const pack = await makePack();
  const { receipt } = queryWithReceipt(pack, 'alpha');

  // Single-read getter protection
  let decisionReads = 0;
  const getterReceipt = { ...receipt };
  Object.defineProperty(getterReceipt, 'decision', {
    enumerable: true,
    get() {
      decisionReads += 1;
      return decisionReads === 1 ? receipt.decision : 'abstain';
    },
  });
  verifyReceipt(getterReceipt, pack);
  assert.equal(decisionReads, 1);

  // toJSON spoofing on top-level and nested hit rejected
  const topToJson = { ...receipt, toJSON: () => receipt };
  assert.throws(() => verifyReceipt(topToJson, pack), /toJSON/i);

  const nestedToJson = {
    ...receipt,
    hits: [
      {
        ...receipt.hits[0],
        toJSON() {
          return receipt.hits[0];
        },
      },
    ],
  };
  assert.throws(() => verifyReceipt(nestedToJson, pack), /toJSON/i);

  // Exotic built-ins rejected (#2041)
  const strippedError = Object.assign(new Error('x'), receipt);
  Object.setPrototypeOf(strippedError, null);
  const tagSpoofedError = Object.assign(new Error('x'), receipt);
  Object.setPrototypeOf(tagSpoofedError, null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  const argsObj = Object.assign((function () { return arguments; })(), receipt);
  const weakRefObj = Object.assign(new WeakRef({}), receipt);
  Object.setPrototypeOf(weakRefObj, null);

  for (const exotic of [strippedError, tagSpoofedError, argsObj, weakRefObj]) {
    assert.throws(() => verifyReceipt(exotic, pack), /Unsupported receipt version/i);
  }

  // Mid-loop hits length mutation rejected
  const mutHits = [receipt.hits[0], receipt.hits[0]];
  Object.defineProperty(mutHits, 0, {
    enumerable: true,
    get() {
      mutHits.length = 1;
      return receipt.hits[0];
    },
  });
  assert.throws(() => verifyReceipt({ ...receipt, hits: mutHits }, pack), /mutated/i);

  // Cross-realm plain receipt accepted
  const crossReceipt = vm.runInNewContext(`(${JSON.stringify(receipt)})`);
  assert.doesNotThrow(() => verifyReceipt(crossReceipt, pack));
});

test('queryWithReceipt validates plain options and policy bounds (minAnswerability, onEmpty)', async () => {
  const pack = await makePack();

  const strippedOpts = Object.assign(new Error('x'), {});
  Object.setPrototypeOf(strippedOpts, null);
  for (const badOpts of [null, [], strippedOpts, new Date()]) {
    assert.throws(() => queryWithReceipt(pack, 'alpha', badOpts), TypeError);
  }

  for (const badThreshold of [Number.NaN, Infinity, -0, -0.1, 1.5, '0.5']) {
    assert.throws(
      () => queryWithReceipt(pack, 'alpha', { policy: { minAnswerability: badThreshold } }),
      RangeError,
    );
  }

  for (const badEmpty of ['invalid', 123, null]) {
    assert.throws(
      () => queryWithReceipt(pack, 'alpha', { policy: { onEmpty: badEmpty } }),
      TypeError,
    );
  }
});
