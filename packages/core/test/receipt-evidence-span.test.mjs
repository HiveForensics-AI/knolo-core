import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  mountPackFromBuffer,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';

async function packOf(text) {
  const built = await buildPack([{ text, docId: 'doc-1' }]);
  const bytes = built instanceof Uint8Array ? built : built.bytes;
  const buf = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
  return mountPackFromBuffer(buf);
}

test('receipt evidence span offsets point at the matched term in the original block', async () => {
  // 'İ'.toLocaleLowerCase() is two code units, so searching a lowercased
  // copy used to shift the span and return 'efunds ' as the evidence.
  const pack = await packOf('İstanbul refunds are processed quickly');
  const { receipt } = queryWithReceipt(pack, 'refunds');
  assert.equal(receipt.hits.length, 1);
  const [span] = receipt.hits[0].spans;
  assert.equal(span.text, 'refunds');
  assert.equal(pack.blocks[0].slice(span.start, span.end), 'refunds');
  assert.doesNotThrow(() => verifyReceipt(receipt, pack));
});

test('receipt evidence span finds terms the tokenizer folds', async () => {
  // The index folds 'café' to 'cafe'; the span used to fall back to the
  // whole block because 'cafe' never appears literally in the text.
  for (const text of [
    'The café refunds desk is open',
    'The cafe\u0301 refunds desk is open',
  ]) {
    const pack = await packOf(text);
    const { receipt } = queryWithReceipt(pack, 'cafe');
    assert.equal(receipt.hits.length, 1);
    const [span] = receipt.hits[0].spans;
    assert.equal(span.text, text.slice(span.start, span.end));
    assert.ok(span.text.startsWith('caf'));
    assert.ok(span.end - span.start < text.length);
    assert.doesNotThrow(() => verifyReceipt(receipt, pack));
  }
});

test('receipt evidence span uses a later query term when the first is absent', async () => {
  const pack = await packOf('refunds policy details here');
  const { receipt } = queryWithReceipt(pack, 'nonexistentterm refunds');
  assert.equal(receipt.hits.length, 1);
  const [span] = receipt.hits[0].spans;
  assert.equal(span.text, 'refunds');
  assert.equal(span.start, 0);
  assert.doesNotThrow(() => verifyReceipt(receipt, pack));
});
