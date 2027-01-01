import assert from 'node:assert/strict';
import test from 'node:test';
import {
  askCortex,
  cortexTraceRoot,
  createCortexSession,
  verifyCortexAnswer,
} from '../dist/cortex/index.js';
import { mountCortexImage, retrieveHits } from '../dist/cortex/retrieve.js';
import { sealCortexTrace } from '../dist/cortex/roots.js';
import { buildPack } from '../dist/index.js';

const texts = [
  'Travel rule for team 3.',
  'Hotel rule for team 3.',
  'Refund rule for team 3, region 8.',
  'Meal rule for region 8.',
  'Phone rule for region 8.',
  'Taxi rule for team 3.',
  'Welcome to the handbook.',
  'Office hours are nine to five.',
  'The canteen opens at noon.',
];
// Rule 2 is the best match for the words and for the vector.
const image = await buildPack(
  texts.map((text, i) => ({ id: `rule-${i}`, text })),
  {
    semantic: {
      enabled: true,
      modelId: 'test',
      embeddings: texts.map(
        (_, i) => new Float32Array([1, i === 2 ? 0 : i + 1])
      ),
      quantization: { type: 'int8_l2norm', perVectorScale: true },
    },
  }
);
const question = 'refund team 3 region 8';
const queryEmbedding = new Float32Array([1, 0]);
// Six rules match, and a round looks at three of them.
const session = await createCortexSession({
  image,
  policy: { allowSemanticRerank: true, maxCandidatesPerRound: 3 },
});
const trace = await askCortex(session, {
  question,
  queryEmbedding,
  mode: 'find_relevant',
});
const verify = (result) =>
  verifyCortexAnswer({ image, question, queryEmbedding, result });

test('a semantic Cortex round selects the evidence that was reranked', async () => {
  assert.deepEqual(
    trace.selectedEvidence.map((item) => item.source),
    ['rule-2', 'rule-3', 'rule-4']
  );
  const verified = await verify(trace);
  assert.equal(verified.ok, true, verified.message);
});

test('a semantic Cortex trace of core 6.2.7 still verifies', async () => {
  const evidence = (id, sourceDigest) => ({
    id: `block:${id}`,
    score: 1.970333,
    excerpt: texts[id],
    sourceDigest,
    source: `rule-${id}`,
  });
  // Written by core 6.2.7. The best rule is missing from it.
  const stored = {
    ...trace,
    rounds: [
      {
        ...trace.rounds[0],
        lexicalHitIds: ['block:0', 'block:5', 'block:1'],
        selectedIds: ['block:0', 'block:1', 'block:5'],
        queryReceipt: {
          ...trace.rounds[0].queryReceipt,
          replayHash:
            'sha256-ef9d9f4fb77d4524963f1582ae20454cb004d52218070bb18afbe3445e590faf',
        },
      },
    ],
    selectedEvidence: [
      evidence(
        0,
        'sha256-11906a528ccb951c5418ca8c96b69b5733a6a99e7486db08a49b6a0da4fa8901'
      ),
      evidence(
        1,
        'sha256-2a3ce30e0a6439f0a3f2ab8bacea000ec6ed8944c0019494e6d8f458d7385007'
      ),
      evidence(
        5,
        'sha256-2cd59c34f93b866a19edf46c7b2f21cc34103d7d674844ab755d9eaa962c3abd'
      ),
    ],
    receipt: {
      traceRoot:
        'sha256-095b08741aae391b50b0321c6ac94735a6c5f7b20d233acbf4df923b65579342',
      answerRoot:
        'sha256-09d170e1ff1451328b8d86e19f2755ca64849f60842daae7c10991b02046fd5e',
      evidenceRoot:
        'sha256-0352bba82768338f5dba9a686b030a944cb72dd6deb440b38e5339aad931f0fa',
    },
  };
  const verified = await verify(stored);
  assert.equal(verified.ok, true, verified.message);

  // The hits of one version with the receipt of the other do not replay.
  const mixed = structuredClone(stored);
  mixed.rounds[0].queryReceipt = trace.rounds[0].queryReceipt;
  mixed.receipt.traceRoot = cortexTraceRoot({
    ...mixed,
    selectedIds: mixed.selectedEvidence.map((item) => item.id),
    answerRoot: mixed.receipt.answerRoot,
    evidenceRoot: mixed.receipt.evidenceRoot,
  });
  const refused = await verify(mixed);
  assert.equal(refused.ok, false);
  assert.equal(refused.code, 'CORTEX_RECEIPT_MISMATCH');
});

test('all rounds of a semantic Cortex trace need the same hit order', async () => {
  const twoRounds = await askCortex(
    await createCortexSession({
      image,
      policy: { ...session.policy, requireCitations: false },
      model: {
        planQuestion: () => ({ subquestions: [question, 'rule team 3'] }),
        synthesizeAnswer: () => ({ text: 'Yes.', claims: [], citations: [] }),
      },
    }),
    { question, queryEmbedding, mode: 'evidence_answer' }
  );
  assert.equal(twoRounds.rounds.length, 2);
  assert.equal((await verify(twoRounds)).ok, true);

  const mounted = mountCortexImage(image);
  const withEarlierRounds = async (earlierRounds) => {
    const { receipt: _receipt, ...copy } = structuredClone(twoRounds);
    const evidence = new Map();
    for (const round of copy.rounds) {
      const current = await retrieveHits(
        mounted,
        copy.policy,
        round.query,
        undefined,
        queryEmbedding
      );
      const used = earlierRounds.includes(round.round)
        ? current.earlier()
        : current;
      round.lexicalHitIds = used.hits.map((hit) => hit.id);
      round.selectedIds = [...round.lexicalHitIds];
      round.queryReceipt = used.receipt;
      for (const hit of used.hits) {
        if (!evidence.has(hit.id)) evidence.set(hit.id, hit);
      }
    }
    copy.selectedEvidence = [...evidence.values()];
    return sealCortexTrace(copy);
  };
  for (const rounds of [[], [1, 2]]) {
    const verified = await verify(await withEarlierRounds(rounds));
    assert.equal(verified.ok, true, `${rounds}: ${verified.message}`);
  }
  for (const rounds of [[1], [2]]) {
    const mixed = await verify(await withEarlierRounds(rounds));
    assert.equal(mixed.code, 'CORTEX_RECEIPT_MISMATCH', `${rounds}`);
  }
});
