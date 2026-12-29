import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  mountPack,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';

async function spanFor(text, query) {
  const pack = await mountPack({ src: await buildPack([{ id: 'doc', text }]) });
  const { receipt } = queryWithReceipt(pack, query);
  verifyReceipt(receipt, pack);
  assert.equal(receipt.hits.length, 1);
  return receipt.hits[0].spans[0];
}

test('receipt spans quote the matched term after length-changing letters', async () => {
  const text = 'İstanbul İzmir office approved the budget.';
  const span = await spanFor(text, 'budget');
  assert.equal(span.text, 'budget');
  assert.equal(span.start, text.indexOf('budget'));
  assert.equal(span.end, span.start + 'budget'.length);

  const second = 'Kayıt: İADE talebi ONAYLANDI, refund approved.';
  const refund = await spanFor(second, 'refund');
  assert.equal(refund.text, 'refund');
  assert.equal(refund.start, second.indexOf('refund'));
});

test('receipt spans keep the original casing and ASCII offsets', async () => {
  const span = await spanFor('The Budget was approved.', 'budget');
  assert.deepEqual(
    { start: span.start, end: span.end, text: span.text },
    { start: 4, end: 10, text: 'Budget' }
  );
  const dotted = await spanFor('Final INVOICE issued.', 'invoice');
  assert.equal(dotted.text, 'INVOICE');
});
