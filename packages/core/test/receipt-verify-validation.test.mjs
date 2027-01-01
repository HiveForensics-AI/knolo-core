import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  buildPack,
  mountPackFromBuffer,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';

function rehash(receipt) {
  const { replayHash, verified, ...partial } = receipt;
  void replayHash;
  const nextHash = `sha256-${createHash('sha256').update(JSON.stringify(partial)).digest('hex')}`;
  return { ...partial, replayHash: nextHash, verified };
}

test('verifyReceipt rejects NaN/fractional/-0 span offsets, empty manifestDigest mismatch, and sparse hits while valid receipts still pass', async () => {
  const built = await buildPack([{ text: 'alpha beta gamma', docId: 'doc-1' }]);
  const bytes = built instanceof Uint8Array ? built : built.bytes;
  const buf = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
  const pack = mountPackFromBuffer(buf);
  const { receipt } = queryWithReceipt(pack, 'alpha');

  // Normal receipt still passes.
  assert.doesNotThrow(() => verifyReceipt(receipt, pack));

  // NaN span start/end previously bypassed numeric comparisons and slice(NaN, NaN) === ''.
  const nanSpan = structuredClone(receipt);
  nanSpan.hits[0].spans[0] = {
    ...nanSpan.hits[0].spans[0],
    start: Number.NaN,
    end: Number.NaN,
    text: '',
  };
  assert.throws(() => verifyReceipt(rehash(nanSpan), pack), /span mismatch/);

  // Fractional span offsets must be rejected.
  const fracSpan = structuredClone(receipt);
  fracSpan.hits[0].spans[0] = {
    ...fracSpan.hits[0].spans[0],
    start: 0.5,
    end: 5.5,
    text: 'alpha',
  };
  assert.throws(() => verifyReceipt(rehash(fracSpan), pack), /span mismatch/);

  // -0 blockId must be rejected.
  const negZeroBlock = structuredClone(receipt);
  negZeroBlock.hits[0].blockId = -0;
  assert.throws(() => verifyReceipt(negZeroBlock, pack), /invalid block/);

  // Empty string manifestDigest must fail when pack.meta.manifestDigest is set.
  const emptyManifest = structuredClone(receipt);
  emptyManifest.manifestDigest = '';
  assert.throws(
    () => verifyReceipt(rehash(emptyManifest), pack),
    /manifest digest mismatch/
  );

  // Sparse hits array must be rejected.
  const sparseHits = structuredClone(receipt);
  const arr = [];
  arr.length = 1;
  sparseHits.hits = arr;
  assert.throws(() => verifyReceipt(sparseHits, pack), /sparse/);

  // Inherited version must be rejected.
  const inherited = Object.create(receipt);
  assert.throws(
    () => verifyReceipt(inherited, pack),
    /Unsupported receipt version/
  );
});
