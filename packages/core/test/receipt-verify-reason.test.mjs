import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  mountPackFromBuffer,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';

async function makeFixture() {
  const built = await buildPack([{ text: 'alpha beta gamma', docId: 'doc-1' }]);
  const bytes = built instanceof Uint8Array ? built : built.bytes;
  const buf = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
  const pack = mountPackFromBuffer(buf);
  const { receipt } = queryWithReceipt(pack, 'alpha');
  return { pack, receipt };
}

test('verifyReceipt names which hit index, span index, or field failed verification', async () => {
  const { pack, receipt } = await makeFixture();

  assert.throws(
    () => verifyReceipt(null, pack),
    /Unsupported receipt version\. receipt must be an object\./
  );
  assert.throws(
    () => verifyReceipt({ ...receipt, version: 'receipt-v2' }, pack),
    /Unsupported receipt version\. version must be "receipt-v1"\./
  );

  const sparseHits = structuredClone(receipt);
  sparseHits.hits = new Array(1);
  assert.throws(
    () => verifyReceipt(sparseHits, pack),
    /Receipt hits must not be sparse\. hits\[0\] must not be a sparse hole\./
  );

  const nonObjectHit = structuredClone(receipt);
  nonObjectHit.hits[0] = 'bad';
  assert.throws(
    () => verifyReceipt(nonObjectHit, pack),
    /Receipt hit must be an object\. hits\[0\] must be an object\./
  );

  const sparseSpan = structuredClone(receipt);
  sparseSpan.hits[0].spans = new Array(1);
  assert.throws(
    () => verifyReceipt(sparseSpan, pack),
    /Receipt evidence span mismatch for block 0\. hits\[0\]\.spans\[0\] must not be a sparse hole\./
  );

  const nonObjectSpan = structuredClone(receipt);
  nonObjectSpan.hits[0].spans[0] = null;
  assert.throws(
    () => verifyReceipt(nonObjectSpan, pack),
    /Receipt evidence span mismatch for block 0\. hits\[0\]\.spans\[0\] must be an object\./
  );

  const badStart = structuredClone(receipt);
  badStart.hits[0].spans[0].start = -1;
  assert.throws(
    () => verifyReceipt(badStart, pack),
    /Receipt evidence span mismatch for block 0\. hits\[0\]\.spans\[0\]\.start must be a non-negative safe integer\./
  );

  const badEnd = structuredClone(receipt);
  badEnd.hits[0].spans[0].end = Number.NaN;
  assert.throws(
    () => verifyReceipt(badEnd, pack),
    /Receipt evidence span mismatch for block 0\. hits\[0\]\.spans\[0\]\.end must be a non-negative safe integer\./
  );

  const invertedRange = structuredClone(receipt);
  invertedRange.hits[0].spans[0].start = 5;
  invertedRange.hits[0].spans[0].end = 2;
  assert.throws(
    () => verifyReceipt(invertedRange, pack),
    /Receipt evidence span mismatch for block 0\. hits\[0\]\.spans\[0\]\.end \(2\) is less than start \(5\)\./
  );

  const outOfBounds = structuredClone(receipt);
  outOfBounds.hits[0].spans[0].end = 999;
  assert.throws(
    () => verifyReceipt(outOfBounds, pack),
    /Receipt evidence span mismatch for block 0\. hits\[0\]\.spans\[0\]\.end \(999\) exceeds block length/
  );

  const badSpanText = structuredClone(receipt);
  badSpanText.hits[0].spans[0].text = 123;
  assert.throws(
    () => verifyReceipt(badSpanText, pack),
    /Receipt evidence span mismatch for block 0\. hits\[0\]\.spans\[0\]\.text must be a string\./
  );

  const mismatchedText = structuredClone(receipt);
  mismatchedText.hits[0].spans[0].text = 'wrong';
  assert.throws(
    () => verifyReceipt(mismatchedText, pack),
    /Receipt evidence span mismatch for block 0\. hits\[0\]\.spans\[0\]\.text does not match the block slice\./
  );
});

test('verifyReceipt fails closed on revoked proxies, throwing getters, and -0 array lengths', async () => {
  const { pack, receipt } = await makeFixture();
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();
  const revokedArr = Proxy.revocable([], {});
  revokedArr.revoke();

  assert.throws(
    () => verifyReceipt(revokedObj.proxy, pack),
    /Unsupported receipt version\. receipt must be an object\./
  );
  assert.throws(
    () => verifyReceipt({ ...receipt, hits: revokedArr.proxy }, pack),
    /Receipt hits must be an array\./
  );
  const negZeroHits = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => verifyReceipt({ ...receipt, hits: negZeroHits }, pack),
    /Receipt hits must be an array\./
  );

  const revokedHit = structuredClone(receipt);
  revokedHit.hits[0] = revokedObj.proxy;
  assert.throws(
    () => verifyReceipt(revokedHit, pack),
    /Receipt hit must be an object\. hits\[0\] must be an object\./
  );

  const revokedSpans = structuredClone(receipt);
  revokedSpans.hits[0].spans = revokedArr.proxy;
  assert.throws(
    () => verifyReceipt(revokedSpans, pack),
    /Receipt spans must be an array for block 0\./
  );

  const revokedSpan = structuredClone(receipt);
  revokedSpan.hits[0].spans[0] = revokedObj.proxy;
  assert.throws(
    () => verifyReceipt(revokedSpan, pack),
    /Receipt evidence span mismatch for block 0\. hits\[0\]\.spans\[0\] must be an object\./
  );

  const throwingStart = structuredClone(receipt);
  throwingStart.hits[0].spans[0] = {
    get start() {
      throw new TypeError('start-boom');
    },
    end: 5,
    text: 'alpha',
  };
  assert.throws(
    () => verifyReceipt(throwingStart, pack),
    /Receipt evidence span mismatch for block 0\. hits\[0\]\.spans\[0\]\.start must be a non-negative safe integer\./
  );

  const throwingReplay = {
    ...receipt,
    get extra() {
      throw new TypeError('replay-boom');
    },
  };
  assert.throws(
    () => verifyReceipt(throwingReplay, pack),
    /Receipt replay hash mismatch\./
  );
});

test('verifyReceipt safely formats symbols, null-proto objects, revoked proxies, and throwing toString in error messages', async () => {
  const { pack, receipt } = await makeFixture();
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();
  const throwingToString = {
    toString() {
      throw new TypeError('toString-boom');
    },
  };

  for (const badDigest of [
    Symbol('bad-digest'),
    Object.create(null),
    revokedObj.proxy,
    throwingToString,
  ]) {
    assert.throws(
      () => verifyReceipt({ ...receipt, packDigest: badDigest }, pack),
      /Receipt pack digest mismatch: expected /
    );
  }

  for (const badBlockId of [
    Symbol('bad-block'),
    Object.create(null),
    revokedObj.proxy,
    throwingToString,
  ]) {
    const mutated = structuredClone(receipt);
    mutated.hits[0].blockId = badBlockId;
    assert.throws(
      () => verifyReceipt(mutated, pack),
      /Receipt references invalid block /
    );
  }
});
