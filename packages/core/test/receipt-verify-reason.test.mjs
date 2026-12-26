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
