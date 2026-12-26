import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  mountPack,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';

test('verifyReceipt snapshots receipt once, blocks toJSON spoofing, and rejects exotic built-ins', async () => {
  const bytes = await buildPack(
    [
      {
        id: 'd1',
        text: 'refunds are processed within thirty days',
        heading: 'Policy',
        namespace: 'default',
      },
    ],
    { deterministic: true }
  );
  const pack = await mountPack({ src: bytes });
  const { receipt } = queryWithReceipt(pack, 'refunds');
  verifyReceipt(receipt, pack);

  // 1. toJSON spoofing on a hit/span must be rejected
  const realHit = receipt.hits[0];
  const spoofedReceipt = {
    ...receipt,
    hits: [
      {
        ...realHit,
        score: 999,
        toJSON() {
          return realHit;
        },
      },
    ],
  };
  assert.throws(
    () => verifyReceipt(spoofedReceipt, pack),
    /replay hash mismatch/i
  );

  // 2. Getter TOCTOU on hit.blockId / hit.spans must not allow check vs hash divergence
  let spanReads = 0;
  const toctouHit = { ...realHit };
  Object.defineProperty(toctouHit, 'spans', {
    enumerable: true,
    get() {
      spanReads += 1;
      return spanReads === 1
        ? realHit.spans
        : [{ blockId: 0, start: 0, end: 0, text: 'forged' }];
    },
  });
  verifyReceipt({ ...receipt, hits: [toctouHit] }, pack);
  assert.equal(spanReads, 1);

  // 3. Prototype-stripped exotic Date as receipt must be rejected
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  Object.assign(strippedDate, receipt);
  assert.throws(
    () => verifyReceipt(strippedDate, pack),
    /Unsupported receipt version/i
  );
});
