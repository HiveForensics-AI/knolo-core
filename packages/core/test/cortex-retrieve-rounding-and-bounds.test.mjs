import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { CortexError } from '../dist/cortex/errors.js';
import { CORTEX_DEFAULT_POLICY } from '../dist/cortex/policy.js';
import {
  mountCortexImage,
  normalizeCortexQuery,
  retrieveHits,
  roundScore,
} from '../dist/cortex/retrieve.js';

function makeMounted() {
  const image = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Cortex retrieval test content'),
        meta: { source: 'doc.md' },
      },
    ],
  });
  return mountCortexImage(image.bytes);
}

test('roundScore keeps large finite scores finite instead of overflowing to Infinity', () => {
  assert.equal(roundScore(1e305), 1e305);
  assert.equal(roundScore(-1e305), -1e305);
  assert.equal(Number.isFinite(roundScore(Number.MAX_VALUE)), true);
  assert.equal(roundScore(1e15), 1e15);
  assert.equal(roundScore(1.2345678), 1.234568);
  assert.equal(Object.is(roundScore(-1e-9), 0), true);
  assert.equal(roundScore(Infinity), 0);
  assert.equal(roundScore(NaN), 0);
});

test('normalizeCortexQuery and retrieveHits throw typed CortexError for non-string queries, invalid policy limits, and bad mounted/retriever inputs', async () => {
  for (const badQuery of [null, undefined, 123, {}]) {
    assert.throws(
      () => normalizeCortexQuery(badQuery),
      (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID' && err.path === 'query',
    );
  }

  const mounted = makeMounted();
  const objId = [...mounted.ids][0];

  await assert.rejects(
    () => retrieveHits(null, CORTEX_DEFAULT_POLICY, 'test', undefined),
    (err) => err instanceof CortexError && err.code === 'CORTEX_IMAGE_INVALID',
  );

  for (const badPolicy of [
    null,
    { ...CORTEX_DEFAULT_POLICY, maxCandidatesPerRound: NaN },
    { ...CORTEX_DEFAULT_POLICY, maxCandidatesPerRound: 0 },
    { ...CORTEX_DEFAULT_POLICY, maxCandidatesPerRound: 999 },
    Object.create({ maxCandidatesPerRound: 5 }),
  ]) {
    await assert.rejects(
      () => retrieveHits(mounted, badPolicy, 'test', async () => ({ hits: [{ id: objId, score: 1 }] })),
      (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID',
    );
  }

  await assert.rejects(
    () => retrieveHits(mounted, CORTEX_DEFAULT_POLICY, 'test', 'not-a-function'),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID' && err.path === 'retriever',
  );

  const res = await retrieveHits(mounted, CORTEX_DEFAULT_POLICY, 'test', async () => ({
    hits: [{ id: objId, score: 1e305 }],
  }));
  assert.equal(res.hits[0].score, 1e305);
  assert.equal(Number.isFinite(res.hits[0].score), true);
});
