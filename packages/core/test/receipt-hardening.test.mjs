import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  buildPack,
  mountPackFromBuffer,
  packDigest,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';

async function makePack(blocks) {
  const built = await buildPack(blocks);
  const bytes = built instanceof Uint8Array ? built : built.bytes;
  const buf = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
  return mountPackFromBuffer(buf);
}

function rehash(receipt) {
  const { replayHash, verified, ...partial } = receipt;
  void replayHash;
  const nextHash = `sha256-${createHash('sha256').update(JSON.stringify(partial)).digest('hex')}`;
  return { ...partial, replayHash: nextHash, verified };
}

test('queryWithReceipt produces verifiable evidence spans for case-expanding Unicode blocks', async () => {
  const pack = await makePack([
    { text: 'İİİİİİİİİİ alpha', docId: 'doc-turkish-i' },
  ]);
  const { receipt } = queryWithReceipt(pack, 'alpha');
  assert.equal(receipt.hits.length, 1);
  assert.equal(receipt.hits[0].spans[0].start, 11);
  assert.equal(receipt.hits[0].spans[0].end, 16);
  assert.equal(receipt.hits[0].spans[0].text, 'alpha');
  assert.doesNotThrow(() => verifyReceipt(receipt, pack));
  assert.doesNotThrow(() => verifyReceipt(JSON.parse(JSON.stringify(receipt)), pack));
});

test('verifyReceipt snapshots receipt once to block getter TOCTOU and toJSON() replayHash forgery', async () => {
  const pack = await makePack([{ text: 'alpha beta gamma', docId: 'doc-1' }]);
  const { receipt } = queryWithReceipt(pack, 'alpha');

  // Forged replayHash for a different span text via getter TOCTOU.
  const forged = structuredClone(receipt);
  forged.hits[0].spans[0].text = 'FORGED EVIDENCE';
  const forgedHash = rehash(forged).replayHash;

  let textReads = 0;
  const toctouReceipt = structuredClone(receipt);
  toctouReceipt.replayHash = forgedHash;
  Object.defineProperty(toctouReceipt.hits[0].spans[0], 'text', {
    enumerable: true,
    get() {
      textReads += 1;
      return textReads <= 2 ? 'alpha' : 'FORGED EVIDENCE';
    },
  });
  assert.throws(() => verifyReceipt(toctouReceipt, pack), /replay hash mismatch/i);
  assert.equal(textReads, 1);

  // Forged replayHash via toJSON() method on span must be rejected.
  const toJsonReceipt = structuredClone(receipt);
  toJsonReceipt.replayHash = forgedHash;
  toJsonReceipt.hits[0].spans[0].toJSON = () => ({
    ...toJsonReceipt.hits[0].spans[0],
    text: 'FORGED EVIDENCE',
  });
  assert.throws(() => verifyReceipt(toJsonReceipt, pack), /non-JSON/i);
});

test('verifyReceipt enforces manifestDigest presence, span.blockId, engine, decision, answerability, reasons, and pack integrity', async () => {
  const pack = await makePack([{ text: 'alpha beta gamma', docId: 'doc-1' }]);
  const { receipt } = queryWithReceipt(pack, 'alpha');

  // Omitting manifestDigest when pack.meta.manifestDigest is present must fail.
  const missingManifest = structuredClone(receipt);
  delete missingManifest.manifestDigest;
  assert.throws(() => verifyReceipt(rehash(missingManifest), pack), /manifest digest mismatch/i);

  // Mismatched span.blockId must fail.
  const badSpanBlock = structuredClone(receipt);
  badSpanBlock.hits[0].spans[0].blockId = 999999;
  assert.throws(() => verifyReceipt(rehash(badSpanBlock), pack), /span mismatch/i);

  // Forged engine must fail.
  const badEngine = structuredClone(receipt);
  badEngine.engine = 'evil-engine';
  assert.throws(() => verifyReceipt(rehash(badEngine), pack), /engine mismatch/i);

  // Forged decision must fail.
  const badDecision = structuredClone(receipt);
  badDecision.decision = 'forged-decision';
  assert.throws(() => verifyReceipt(rehash(badDecision), pack), /decision/i);

  // Out-of-range answerability must fail.
  const badAnswerability = structuredClone(receipt);
  badAnswerability.answerability = 2;
  assert.throws(() => verifyReceipt(rehash(badAnswerability), pack), /answerability/i);

  // Non-string reasons must fail.
  const badReasons = structuredClone(receipt);
  badReasons.reasons = [123];
  assert.throws(() => verifyReceipt(rehash(badReasons), pack), /reasons/i);

  // Detached postings in pack must fail closed in packDigest.
  const buf = new ArrayBuffer(16);
  const detachedPostings = new Uint32Array(buf);
  structuredClone(buf, { transfer: [buf] });
  assert.throws(
    () => packDigest({ ...pack, postings: detachedPostings }),
    /detached buffer/i
  );
});

test('queryWithReceipt validates options and policy fields', async () => {
  const pack = await makePack([{ text: 'alpha beta gamma', docId: 'doc-1' }]);

  assert.throws(() => queryWithReceipt(pack, 'alpha', null), /options/i);
  assert.throws(() => queryWithReceipt(pack, 'alpha', { policy: null }), /policy/i);
  assert.throws(
    () => queryWithReceipt(pack, 'alpha', { policy: { minAnswerability: Number.NaN } }),
    /minAnswerability/i
  );
  assert.throws(
    () => queryWithReceipt(pack, 'alpha', { policy: { minAnswerability: 1.5 } }),
    /minAnswerability/i
  );
  assert.throws(
    () => queryWithReceipt(pack, 'zzz', { policy: { onEmpty: 'forged' } }),
    /onEmpty/i
  );
});
