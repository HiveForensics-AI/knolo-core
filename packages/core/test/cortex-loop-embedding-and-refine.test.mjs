import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildPack } from '../dist/index.js';
import {
  askCortex,
  CortexError,
  createCortexSession,
  runCortexRetrievalRound,
} from '../dist/cortex/index.js';

function makeArgumentsObject() {
  return (function () {
    return arguments;
  })();
}

function stripProto(value) {
  Object.setPrototypeOf(value, Object.prototype);
  return value;
}

async function makeSession(options = {}) {
  const bytes = await buildPack([
    { id: 'doc-1', text: 'Knolo cortex alpha evidence retrieval.' },
    { id: 'doc-2', text: 'Knolo cortex beta followup evidence.' },
  ]);
  return createCortexSession({ image: bytes, ...options });
}

test('cortex loop accepts cross-realm Float32Array, rejects spoofed/detached Float32Array, and snapshots embeddings before async rounds', async () => {
  const bytes = await buildPack(
    [
      {
        id: 'doc-1',
        text: 'Knolo cortex alpha evidence about billing invoices.',
      },
      {
        id: 'doc-2',
        text: 'Knolo cortex alpha evidence about shipping routes.',
      },
    ],
    {
      semantic: {
        enabled: true,
        modelId: 'test-model',
        dims: 2,
        embeddings: [new Float32Array([1, 0]), new Float32Array([0, 1])],
      },
    }
  );

  const session = await createCortexSession({
    image: bytes,
    policy: { allowSemanticRerank: true, maxRounds: 2 },
    model: {
      async planQuestion() {
        await Promise.resolve();
        return { subquestions: ['knolo cortex alpha'] };
      },
      async selectEvidence({ hits }) {
        return { selectedIds: hits.map((h) => h.id), reason: 'ok' };
      },
      async synthesizeAnswer({ evidence }) {
        return {
          text: 'Answer',
          claims: [{ text: 'Answer', evidenceIds: [evidence[0].id] }],
          citations: [
            { evidenceId: evidence[0].id, quote: evidence[0].excerpt },
          ],
          gaps: [],
        };
      },
    },
  });

  // Cross-realm Float32Array must be accepted via intrinsic %TypedArray% slots.
  const crossRealm = vm.runInNewContext('new Float32Array([1, 0])');
  const round = await runCortexRetrievalRound(session, {
    query: 'knolo cortex alpha',
    queryEmbedding: crossRealm,
  });
  assert.equal(round.lexicalHitIds.length, 2);
  const firstIdForVec10 = round.lexicalHitIds[0];

  const roundOther = await runCortexRetrievalRound(session, {
    query: 'knolo cortex alpha',
    queryEmbedding: new Float32Array([0, 1]),
  });
  assert.notEqual(roundOther.lexicalHitIds[0], firstIdForVec10);

  // Mutating the caller's Float32Array while planQuestion is pending must not alter the snapshotted embedding.
  const liveEmbedding = new Float32Array([1, 0]);
  const promise = askCortex(session, {
    question: 'knolo cortex alpha',
    mode: 'evidence_answer',
    queryEmbedding: liveEmbedding,
  });
  liveEmbedding[0] = 0;
  liveEmbedding[1] = 1;
  const trace = await promise;
  assert.equal(trace.rounds[0].lexicalHitIds[0], firstIdForVec10);

  // Spoofed Float32Array prototype object must fail closed.
  const spoofed = Object.create(Float32Array.prototype);
  await assert.rejects(
    () =>
      runCortexRetrievalRound(session, {
        query: 'knolo',
        queryEmbedding: spoofed,
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );

  // Detached Float32Array must fail closed.
  const backing = new ArrayBuffer(8);
  const detached = new Float32Array(backing);
  structuredClone(backing, { transfer: [backing] });
  await assert.rejects(
    () =>
      runCortexRetrievalRound(session, {
        query: 'knolo',
        queryEmbedding: detached,
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );
});

test('cortex loop rejects exotic built-in input objects without instanceof Error', async () => {
  const session = await makeSession({ policy: { allowSemanticRerank: false } });
  const rejectedPromise = Promise.reject(new Error('ignored'));
  rejectedPromise.catch(() => {});

  const exotics = [
    new Date(),
    new Map(),
    new Set(),
    /abc/,
    new Error('boom'),
    vm.runInNewContext('new Error("cross")'),
    rejectedPromise,
    new Uint8Array([1]),
    makeArgumentsObject(),
    stripProto(new Map()),
    stripProto(new Error('stripped')),
    stripProto(vm.runInNewContext('new Error("stripped-cross")')),
    Object.defineProperty(
      { question: 'knolo', query: 'knolo' },
      Symbol.toStringTag,
      {
        value: 'Spoofed',
        configurable: true,
      }
    ),
  ];

  for (const exotic of exotics) {
    await assert.rejects(
      () => askCortex(session, exotic),
      (err) =>
        err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
    await assert.rejects(
      () => runCortexRetrievalRound(session, exotic),
      (err) =>
        err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
  }
});

test('askCortex snapshots refineQuery output once and rejects inherited or exotic refineQuery results', async () => {
  let queryReads = 0;
  const session = await makeSession({
    policy: { maxRounds: 2 },
    model: {
      async refineQuery() {
        return {
          get query() {
            queryReads += 1;
            if (queryReads === 1) return 'beta';
            throw new Error('refineQuery.query must only be read once');
          },
        };
      },
      async selectEvidence({ hits }) {
        return { selectedIds: hits.map((h) => h.id), reason: 'ok' };
      },
      async synthesizeAnswer({ evidence }) {
        return {
          text: 'Synthesized',
          claims: [{ text: 'Synthesized', evidenceIds: [evidence[0].id] }],
          citations: [
            { evidenceId: evidence[0].id, quote: evidence[0].excerpt },
          ],
          gaps: [],
        };
      },
    },
  });

  const trace = await askCortex(session, {
    question: 'alpha',
    mode: 'evidence_answer',
  });
  assert.equal(queryReads, 1);
  assert.equal(trace.rounds.length, 2);

  // Prototype-inherited refineQuery.query must fail closed.
  const inheritedSession = await makeSession({
    policy: { maxRounds: 2 },
    model: {
      async refineQuery() {
        return Object.create({ query: 'beta' });
      },
      async selectEvidence({ hits }) {
        return { selectedIds: hits.map((h) => h.id), reason: 'ok' };
      },
      async synthesizeAnswer({ evidence }) {
        return {
          text: 'Synthesized',
          claims: [{ text: 'Synthesized', evidenceIds: [evidence[0].id] }],
          citations: [
            { evidenceId: evidence[0].id, quote: evidence[0].excerpt },
          ],
          gaps: [],
        };
      },
    },
  });

  await assert.rejects(
    () =>
      askCortex(inheritedSession, {
        question: 'alpha',
        mode: 'evidence_answer',
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_MODEL_UNBOUND'
  );
});
