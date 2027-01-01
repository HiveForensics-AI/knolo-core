import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  askCortex,
  createCortexDossier,
  createCortexSession,
  resolveCortexPolicy,
  verifyCortexAnswer,
  verifyCortexDossier,
} from '../dist/cortex/index.js';

const encoder = new TextEncoder();
const image = createKnowledgeImageV5({
  actor: 'cortex',
  sequence: 1,
  objects: [
    ['refunds.md', 'Refunds arrive on the card within five days.'],
    ['card.md', 'A lost card can be blocked at any time.'],
    ['parking.md', 'The office is closed on Sunday.'],
  ].map(([source, text]) => ({
    kind: 'chunk',
    bytes: encoder.encode(text),
    meta: { source },
  })),
}).bytes;
const partial = { allowPartialMatch: true };

const ask = async (question, policy) => {
  const session = await createCortexSession({ image, policy });
  return askCortex(session, { question, mode: 'find_relevant' });
};
const sources = (trace) => trace.selectedEvidence.map((item) => item.source);
const verify = (trace) =>
  verifyCortexAnswer({
    image,
    question: trace.question,
    result: JSON.parse(JSON.stringify(trace)),
  });

test('a V5 session with allowPartialMatch finds evidence for a whole question', async () => {
  const question = 'When do refunds reach my card?';
  const strict = await ask(question);
  assert.equal(strict.answer.status, 'INSUFFICIENT_EVIDENCE');
  assert.deepEqual(sources(strict), []);

  // The chunk with two of the words comes before the chunk with one of them.
  const trace = await ask(question, partial);
  assert.equal(trace.answer.status, 'ANSWERED');
  assert.deepEqual(sources(trace), ['refunds.md', 'card.md']);
  assert.equal(trace.policy.allowPartialMatch, true);
  assert.equal((await verify(trace)).ok, true);
  assert.equal(verifyCortexDossier(createCortexDossier(trace), trace).ok, true);

  // The recorded option decides which query the verifier replays.
  const { allowPartialMatch: _removed, ...policy } = trace.policy;
  assert.equal((await verify({ ...trace, policy })).ok, false);
});

test('words that only phrase a question select nothing, and part of a word still counts', async () => {
  assert.deepEqual(sources(await ask('Where is the garage?', partial)), []);
  // No chunk has the whole word "refund", so the round runs SEARCH as before.
  const trace = await ask('refund', partial);
  assert.deepEqual(sources(trace), ['refunds.md']);
  assert.deepEqual(trace.rounds, (await ask('refund')).rounds);
  assert.equal((await verify(trace)).ok, true);
  // A question of such words only looks for them.
  assert.deepEqual(sources(await ask('Is it closed?', partial)), [
    'parking.md',
  ]);
  assert.equal((await ask('on the', partial)).selectedEvidence.length, 2);
});

test('a very long question looks for its first 64 words only', async () => {
  const other = Array.from({ length: 63 }, (_, index) => `word${index}x`);
  const found = await ask([...other, 'refunds'].join(' '), partial);
  assert.deepEqual(sources(found), ['refunds.md']);
  assert.equal((await verify(found)).ok, true);
  const cut = await ask([...other, 'other', 'refunds'].join(' '), partial);
  assert.deepEqual(sources(cut), []);
});

test('allowPartialMatch is recorded only when it is on', async () => {
  assert.deepEqual(
    await ask('refunds card', { allowPartialMatch: false }),
    await ask('refunds card')
  );
  assert.equal(
    Object.hasOwn(resolveCortexPolicy(), 'allowPartialMatch'),
    false
  );
  for (const value of ['yes', 1, null]) {
    assert.throws(() => resolveCortexPolicy({ allowPartialMatch: value }), {
      code: 'CORTEX_POLICY_INVALID',
      path: 'allowPartialMatch',
    });
  }
  const trace = await ask('refunds card', partial);
  for (const value of ['yes', false, null]) {
    const edited = { ...trace.policy, allowPartialMatch: value };
    assert.equal(
      (await verify({ ...trace, policy: edited })).code,
      'CORTEX_TRACE_INVALID'
    );
  }
  const schema = JSON.parse(
    readFileSync(
      new URL(
        '../../../schemas/experimental/cortex/cortex-trace-v1.schema.json',
        import.meta.url
      ),
      'utf8'
    )
  );
  assert.deepEqual(schema.properties.policy.properties.allowPartialMatch, {
    const: true,
  });
});
