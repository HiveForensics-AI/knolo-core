import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  askCortex,
  cortexTraceRoot,
  createCortexSession,
  verifyCortexAnswer,
} from '../dist/cortex/index.js';
import { replayHashBeforeSortedPlans } from '../dist/cortex/replay_compat.js';
import {
  buildPack,
  mountPack,
  query,
  queryWithReceipt,
} from '../dist/index.js';

const vectors = new URL('../../../conformance/cortex/v1/', import.meta.url);
const stored = JSON.parse(
  readFileSync(new URL('trace-core-6.2.6.json', vectors), 'utf8')
);
const image = new Uint8Array(Buffer.from(stored.image, 'base64'));
const { trace } = stored;

// Give the trace a consistent root, so only the replayed receipt can reject it.
function withReplayHash(source, replayHash) {
  const result = structuredClone(source);
  result.rounds[0].queryReceipt.replayHash = replayHash;
  return withTraceRoot(result);
}

function withTraceRoot(result) {
  result.receipt.traceRoot = cortexTraceRoot({
    ...result,
    selectedIds: result.selectedEvidence.map((item) => item.id),
    answerRoot: result.receipt.answerRoot,
    evidenceRoot: result.receipt.evidenceRoot,
  });
  return result;
}

test('a V4 trace written by core 6.2.6 still verifies', async () => {
  const verified = await verifyCortexAnswer({
    image,
    question: trace.question,
    result: trace,
  });
  assert.deepEqual(verified, { ok: true, ...trace.receipt });
});

function writtenBy(version) {
  const file = new URL(
    `fixtures/cortex-trace-core-${version}.json`,
    import.meta.url
  );
  const { image, trace } = JSON.parse(readFileSync(file, 'utf8'));
  return { image: new Uint8Array(Buffer.from(image, 'base64')), trace };
}

for (const version of ['6.2.7', '6.2.8']) {
  test(`a V4 trace written by core ${version} still verifies`, async () => {
    const { image, trace } = writtenBy(version);
    const verified = await verifyCortexAnswer({
      image,
      question: trace.question,
      result: trace,
    });
    assert.deepEqual(verified, { ok: true, ...trace.receipt });
  });
}

test('the rounds of a V4 trace must all replay in the order of one core', async () => {
  const { image, trace } = writtenBy('6.2.8');
  const session = await createCortexSession({
    image,
    policy: trace.policy,
    model: {
      planQuestion: () => ({
        subquestions: trace.rounds.map((round) => round.query),
      }),
    },
  });
  const current = await askCortex(session, {
    question: trace.question,
    mode: trace.mode,
  });
  assert.equal(current.rounds.length, 2);
  for (const [first, second] of [
    [current, trace],
    [trace, current],
  ]) {
    const result = structuredClone(first);
    result.rounds[1] = structuredClone(second.rounds[1]);
    const verified = await verifyCortexAnswer({
      image,
      question: trace.question,
      result: withTraceRoot(result),
    });
    assert.deepEqual(verified, {
      ok: false,
      code: 'CORTEX_RECEIPT_MISMATCH',
      message: 'Retrieval round 2 does not replay.',
    });
  }
});

test('sentences with a final period rank as in core 6.2.7', async () => {
  const pack = await mountPack({
    src: await buildPack([
      { id: 'a', text: 'Legal starts the refund request by email.' },
      {
        id: 'b',
        text: 'The on-call engineer reviews the refund review for each order.',
      },
      { id: 'c', text: 'The team lead checks the refund before noon.' },
      {
        id: 'd',
        text: 'The on-call engineer checks the refund request on Monday.',
      },
    ]),
  });
  // Cortex asks without expansion.
  const hits = query(pack, 'refund review', {
    topK: 2,
    queryExpansion: { enabled: false },
  });
  assert.deepEqual(
    hits.map((hit) => hit.source),
    ['b', 'a']
  );
});

test('a V4 replay hash passes only in the two released forms', async () => {
  const session = await createCortexSession({ image });
  const current = await askCortex(session, {
    question: trace.question,
    mode: 'find_relevant',
  });
  const older = trace.rounds[0].queryReceipt.replayHash;
  assert.notEqual(current.rounds[0].queryReceipt.replayHash, older);
  assert.deepEqual(withReplayHash(current, older).receipt, trace.receipt);

  // The older hash of another question must not pass for this one.
  const pack = await mountPack({ src: image });
  const { receipt } = queryWithReceipt(pack, 'pump inspection', {
    topK: current.policy.maxCandidatesPerRound,
    queryExpansion: { enabled: false },
    semantic: { enabled: false },
  });
  for (const forged of [
    replayHashBeforeSortedPlans(receipt),
    receipt.replayHash,
    `sha256-${'0'.repeat(64)}`,
  ]) {
    const verified = await verifyCortexAnswer({
      image,
      question: current.question,
      result: withReplayHash(current, forged),
    });
    assert.equal(verified.ok, false);
    assert.equal(verified.code, 'CORTEX_RECEIPT_MISMATCH');
  }
});

test('a plan field that 6.2.6 did not write has no older hash', async () => {
  const pack = await mountPack({ src: image });
  const { receipt } = queryWithReceipt(pack, 'pump inspection');
  assert.match(replayHashBeforeSortedPlans(receipt), /^sha256-[0-9a-f]{64}$/);
  const options = { ...receipt.plan.options, added: true };
  assert.equal(
    replayHashBeforeSortedPlans({
      ...receipt,
      plan: { ...receipt.plan, options },
    }),
    undefined
  );
});

test('Cortex conformance vectors stay locked', () => {
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('run.mjs', vectors))],
    { encoding: 'utf8' }
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
});
