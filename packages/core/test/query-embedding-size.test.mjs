import assert from 'node:assert/strict';
import test from 'node:test';
import {
  askCortex,
  cortexTraceRoot,
  createCortexSession,
  verifyCortexAnswer,
} from '../dist/cortex/index.js';
import {
  buildPack,
  createPackFingerprint,
  mountPack,
  query,
  queryWithReceipt,
} from '../dist/index.js';

const docs = [
  { id: 'a', text: 'Cancel within thirty days.' },
  { id: 'b', text: 'Cancel within ten days.' },
];
const bytes = await buildPack(docs, {
  semantic: {
    enabled: true,
    modelId: 'small-model',
    embeddings: [new Float32Array([1, 0]), new Float32Array([0, 1])],
  },
});
const pack = await mountPack({ src: bytes });

const right = new Float32Array([0, 1]);
const wrong = [
  [
    new Float32Array([0, 1, 0]),
    'has 3 values, but the vectors of this pack have 2. Use the model that made them: "small-model".',
  ],
  [new Float32Array([NaN, 1]), 'must contain only finite numbers.'],
];
const options = (queryEmbedding, more) => ({
  semantic: { enabled: true, force: true, queryEmbedding, ...more },
});

test('a query embedding that does not fit the pack is refused', () => {
  const [best] = query(pack, 'cancel days', options(right));
  assert.equal(best.source, 'b');
  for (const [embedding, problem] of wrong) {
    assert.throws(() => query(pack, 'cancel days', options(embedding)), {
      message: `query(...): semantic.queryEmbedding ${problem}`,
    });
    assert.throws(() =>
      queryWithReceipt(pack, 'cancel days', options(embedding))
    );
    // Without the rerank the embedding is not used.
    const lexical = query(pack, 'cancel days', {
      semantic: { enabled: false, queryEmbedding: embedding },
    });
    assert.equal(lexical.length, 2);
  }
});

test('a model id is shown only when it is plain text', () => {
  const [embedding] = wrong[0];
  for (const modelId of [
    'a\u009bb',
    '\u202e',
    'a\nb',
    'x'.repeat(101),
    undefined,
  ]) {
    const other = { ...pack, semantic: { ...pack.semantic, modelId } };
    assert.throws(() => query(other, 'cancel days', options(embedding)), {
      message: /have 2\. Use the model that made them\.$/,
    });
  }
});

test('Cortex refuses it too', async () => {
  const session = await createCortexSession({
    image: bytes,
    policy: { allowSemanticRerank: true },
  });
  const ask = (queryEmbedding) =>
    askCortex(session, {
      question: 'cancel days',
      mode: 'find_relevant',
      queryEmbedding,
    });
  assert.equal((await ask(right)).selectedEvidence.length, 2);
  for (const [embedding, problem] of wrong) {
    await assert.rejects(ask(embedding), {
      code: 'CORTEX_POLICY_INVALID',
      path: 'queryEmbedding',
      message: `queryEmbedding ${problem}`,
    });
  }
});

// Core 6.2.7 ranks by words alone when the embedding does not fit. This makes
// the trace that it stored for 'cancel days' and the embedding [0, 1, 0].
async function storedTrace() {
  const session = await createCortexSession({
    image: bytes,
    policy: { allowSemanticRerank: true },
  });
  const trace = await askCortex(session, {
    question: 'cancel days',
    mode: 'find_relevant',
  });
  trace.rounds[0].queryReceipt.replayHash =
    'sha256-9d6898e506ad070fca3de28a6f01b5441059cbf0a2d59f978cc6ced90597d187';
  trace.receipt.traceRoot = cortexTraceRoot({
    ...trace,
    selectedIds: trace.selectedEvidence.map((item) => item.id),
    answerRoot: trace.receipt.answerRoot,
    evidenceRoot: trace.receipt.evidenceRoot,
  });
  assert.equal(
    trace.receipt.traceRoot,
    'sha256-b5bb945f0e9f7e4d838b42283c1e02c72514bad59ab4add32f5c1d88f7c4d0b6'
  );
  return trace;
}

test('a stored trace that was made with such an embedding still verifies', async () => {
  const trace = await storedTrace();
  const verify = (queryEmbedding) =>
    verifyCortexAnswer({
      image: bytes,
      question: 'cancel days',
      result: trace,
      queryEmbedding,
    });
  assert.equal((await verify(new Float32Array([0, 1, 0]))).ok, true);
  for (const other of [right, new Float32Array([0, 1, 1])]) {
    assert.equal((await verify(other)).code, 'CORTEX_RECEIPT_MISMATCH');
  }
});

test('a sidecar is compared with its own vectors', () => {
  const sidecar = {
    version: 1,
    packFingerprint: createPackFingerprint(pack),
    modelId: 'large-model',
    dimension: 3,
    metric: 'cosine',
    createdAt: '2026-12-25T00:00:00Z',
    blocks: [
      { blockId: 0, vector: [1, 0, 0] },
      { blockId: 1, vector: [0, 1, 0] },
    ],
  };
  const search = (embedding, vectors = sidecar) =>
    query(
      pack,
      'cancel days',
      options(new Float32Array(embedding), {
        sidecar: vectors,
        blend: { enabled: false },
      })
    );
  assert.equal(search([0, 1, 0])[0].source, 'b');
  // Every hit had the semantic score 1 here, in the order of the pack.
  assert.throws(() => search([0, 1]), {
    message:
      'query(...): semantic.queryEmbedding has 2 values, but the vectors of the sidecar have 3. Use the model that made them: "large-model".',
  });
  assert.throws(() => search([0, NaN, 1]), {
    message:
      'query(...): semantic.queryEmbedding must contain only finite numbers.',
  });
  const { dimension, modelId, ...unnamed } = sidecar;
  assert.equal(search([0, 1, 0], unnamed)[0].source, 'b');
  assert.throws(() => search([0, 1], { ...unnamed, dimension }), {
    message: /of the sidecar have 3\. Use the model that made them\.$/,
  });
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => search([0, 1, 0], proxy), TypeError);
});
