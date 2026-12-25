import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  mountPackFromBuffer,
  packDigest,
  query,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';
import { attachVqfLexicalIndex } from '../dist/compression/vqf1/postings.js';

async function packOf(texts) {
  const built = await buildPack(
    texts.map((text, index) => ({ text, docId: `doc-${index + 1}` }))
  );
  const bytes = built instanceof Uint8Array ? built : built.bytes;
  const buf = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
  return mountPackFromBuffer(buf);
}

test('packDigest covers the VQF lexical index query prefers over legacy postings', async () => {
  const plain = await packOf([
    'alpha beta gamma refunds policy',
    'delta epsilon zeta',
  ]);
  const pack = attachVqfLexicalIndex(plain);
  assert.ok(pack.vqfLexicalIndex.length > 0);
  assert.notEqual(packDigest(pack), packDigest(plain));

  const { receipt } = queryWithReceipt(pack, 'refunds');
  assert.doesNotThrow(() => verifyReceipt(receipt, pack));

  // An index built for the same terms in the other block changes what
  // query returns, so it must also change the digest and break receipts
  // issued against the original index.
  const other = attachVqfLexicalIndex(
    await packOf(['delta epsilon zeta', 'alpha beta gamma refunds policy'])
  );
  const swapped = { ...pack, vqfLexicalIndex: other.vqfLexicalIndex };
  assert.notDeepEqual(
    query(swapped, 'refunds').map((hit) => hit.blockId),
    query(pack, 'refunds').map((hit) => hit.blockId)
  );
  assert.notEqual(packDigest(swapped), packDigest(pack));
  assert.throws(() => verifyReceipt(receipt, swapped), /pack digest mismatch/);

  const mutated = {
    ...pack,
    vqfLexicalIndex: Uint8Array.from(pack.vqfLexicalIndex),
  };
  mutated.vqfLexicalIndex[mutated.vqfLexicalIndex.length - 1] ^= 0xff;
  assert.notEqual(packDigest(mutated), packDigest(pack));
});
