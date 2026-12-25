import assert from 'node:assert/strict';
import test from 'node:test';
import {
  askCortex,
  cortexTraceRoot,
  createCortexSession,
  verifyCortexAnswer,
} from '../dist/cortex/index.js';
import { isReplayHashOfEarlierCore } from '../dist/cortex/replay_compat.js';
import { buildPack, mountPack, queryWithReceipt } from '../dist/index.js';

const image = await buildPack([
  { id: 'a', text: 'The node.js support ends in May.' },
  { id: 'b', text: "We don't refund gift cards." },
  { id: 'c', text: 'The U.S. office opens at 9.' },
]);
const session = await createCortexSession({ image });

// Replay hashes that the published @knolo/core 6.2.7 wrote for this pack.
const stored = [
  [
    '"node.js" support',
    'sha256-6015fa967d25127c3f7c775285aebb073099910af4edc70464f3bf84b31af7b9',
  ],
  [
    'new "don\'t refund" rule',
    'sha256-92ad731deabf4a64f89303bdd3fd5f957b9a02e5a5d600045fe5a4c80a824408',
  ],
  [
    '"U.S. office"',
    'sha256-e11785397c688e2cfa474ea3e7f906b841ee75dafce7a078d9edc6532faa6a9a',
  ],
  [
    '"gift cards"',
    'sha256-27ea22cd6533b40c57efd7f878e7b743d03aa5fefc1e22b23ace3b12d730be17',
  ],
];

// Give the trace a consistent root, so only the replayed receipt can reject it.
async function verifyWithReplayHash(question, replayHash) {
  const trace = structuredClone(
    await askCortex(session, { question, mode: 'find_relevant' })
  );
  assert.equal(trace.selectedEvidence.length, 1, question);
  trace.rounds[0].queryReceipt.replayHash = replayHash;
  trace.receipt.traceRoot = cortexTraceRoot({
    ...trace,
    selectedIds: trace.selectedEvidence.map((item) => item.id),
    answerRoot: trace.receipt.answerRoot,
    evidenceRoot: trace.receipt.evidenceRoot,
  });
  return verifyCortexAnswer({ image, question, result: trace });
}

test('a V4 trace of core 6.2.7 with a quoted word such as "node.js" still verifies', async () => {
  for (const [question, replayHash] of stored) {
    const verified = await verifyWithReplayHash(question, replayHash);
    assert.equal(verified.ok, true, question);
  }
});

test('the replay hash of another question is refused', async () => {
  for (const [index, [question]] of stored.entries()) {
    const [, other] = stored[(index + 1) % stored.length];
    const verified = await verifyWithReplayHash(question, other);
    assert.equal(verified.code, 'CORTEX_RECEIPT_MISMATCH', question);
  }
});

test('the hash of an earlier core commits the hits and the plan', async () => {
  const pack = await mountPack({ src: image });
  const [query, replayHash] = stored[0];
  const receipt = (options) =>
    queryWithReceipt(pack, query, {
      topK: 80,
      queryExpansion: { enabled: false },
      semantic: { enabled: false },
      ...options,
    }).receipt;
  const fresh = receipt();
  assert.equal(isReplayHashOfEarlierCore(replayHash, fresh, query), true);
  for (const changed of [
    receipt({ topK: 79 }),
    { ...fresh, hits: [] },
    { ...fresh, packDigest: `sha256-${'0'.repeat(64)}` },
  ]) {
    assert.equal(isReplayHashOfEarlierCore(replayHash, changed, query), false);
  }
});
