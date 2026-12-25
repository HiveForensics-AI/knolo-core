import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import {
  askCortex,
  CortexError,
  createCortexSession,
  runCortexRetrievalRound,
} from '../dist/cortex/index.js';

async function makeSession(policy = {}) {
  const bytes = await buildPack([{ id: 'doc-1', text: 'Knolo cortex evidence retrieval.' }]);
  return createCortexSession({ image: bytes, policy });
}

test('runCortexRetrievalRound validates input object, query, round, and queryEmbedding policy', async () => {
  const session = await makeSession({ allowSemanticRerank: false });

  await assert.rejects(
    () => runCortexRetrievalRound(session, null),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );
  await assert.rejects(
    () => runCortexRetrievalRound(session, []),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );
  await assert.rejects(
    () => runCortexRetrievalRound(session, { query: 123 }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );

  for (const round of [0, -1, 1.5, NaN, Infinity, '1', null]) {
    await assert.rejects(
      () => runCortexRetrievalRound(session, { query: 'knolo', round }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
  }

  await assert.rejects(
    () =>
      runCortexRetrievalRound(session, {
        query: 'knolo',
        queryEmbedding: new Float32Array([1, 0]),
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );

  const semSession = await makeSession({ allowSemanticRerank: true });
  for (const queryEmbedding of [null, false, 0, '', [1, 0]]) {
    await assert.rejects(
      () => runCortexRetrievalRound(semSession, { query: 'knolo', queryEmbedding }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
  }

  const ok = await runCortexRetrievalRound(session, { query: 'knolo', round: 2 });
  assert.equal(ok.round, 2);
  assert.equal(ok.lexicalHitIds.length, 1);
});

test('askCortex validates input object, own properties, and malformed queryEmbedding', async () => {
  const session = await makeSession({ allowSemanticRerank: false });

  await assert.rejects(
    () => askCortex(session, null),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );
  await assert.rejects(
    () => askCortex(session, []),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );
  for (const queryEmbedding of [null, false, 0, '', [1, 0]]) {
    await assert.rejects(
      () => askCortex(session, { question: 'knolo', mode: 'find_relevant', queryEmbedding }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
  }

  const inherited = Object.create({
    mode: 'invalid_mode',
    queryEmbedding: new Float32Array([1]),
  });
  inherited.question = 'knolo';
  inherited.mode = 'find_relevant';
  const trace = await askCortex(session, inherited);
  assert.equal(trace.answer.status, 'ANSWERED');
});

test('askCortex explains a session that is a Promise or something else', async () => {
  const unawaited = makeSession();
  for (const mode of ['find_relevant', 'evidence_answer', 'prove_or_abstain']) {
    await assert.rejects(
      () => askCortex(unawaited, { question: 'knolo', mode }),
      (err) =>
        err instanceof CortexError &&
        err.code === 'CORTEX_POLICY_INVALID' &&
        err.path === 'session' &&
        /await createCortexSession/.test(err.message)
    );
  }
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  for (const session of [undefined, null, 'session', {}, { policy: {} }, proxy]) {
    await assert.rejects(
      () => askCortex(session, { question: 'knolo' }),
      (err) =>
        err instanceof CortexError &&
        err.path === 'session' &&
        /must come from createCortexSession/.test(err.message)
    );
  }
  // A copy of a session with another model is still a session.
  const trace = await askCortex(
    { ...(await unawaited), model: undefined },
    { question: 'knolo', mode: 'find_relevant' }
  );
  assert.equal(trace.selectedEvidence.length, 1);
});

test('createCortexSession reports a missing input', async () => {
  for (const input of [undefined, null, 'image.knolo']) {
    await assert.rejects(
      () => createCortexSession(input),
      (err) =>
        err instanceof CortexError &&
        err.code === 'CORTEX_POLICY_INVALID' &&
        err.path === 'input'
    );
  }
});
