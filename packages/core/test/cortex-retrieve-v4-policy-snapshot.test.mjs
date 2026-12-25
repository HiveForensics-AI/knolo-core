import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, createKnowledgeImageV5 } from '../dist/index.js';
import { CortexError } from '../dist/cortex/errors.js';
import { CORTEX_DEFAULT_POLICY } from '../dist/cortex/policy.js';
import { mountCortexImage, retrieveHits } from '../dist/cortex/retrieve.js';

const encoder = new TextEncoder();

async function makeV4Mounted() {
  const bytes = await buildPack([
    { id: 'doc-1', text: 'Valve inspection one passed cleanly.' },
    { id: 'doc-2', text: 'Valve inspection two passed cleanly.' },
    { id: 'doc-3', text: 'Valve inspection three passed cleanly.' },
  ]);
  return mountCortexImage(bytes);
}

function makeV5Mounted() {
  const image = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Valve inspection one passed.'),
        meta: { source: 'a.md' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('Valve inspection two passed.'),
        meta: { source: 'b.md' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('Valve inspection three passed.'),
        meta: { source: 'c.md' },
      },
    ],
  });
  return mountCortexImage(image.bytes);
}

test('retrieveHits ignores inherited allowSemanticRerank and rejects non-boolean own values in V4 retrieval', async () => {
  const mounted = await makeV4Mounted();
  const embedding = new Float32Array([1, 0]);
  const baseline = await retrieveHits(
    mounted,
    {
      ...CORTEX_DEFAULT_POLICY,
      maxCandidatesPerRound: 10,
      allowSemanticRerank: false,
    },
    'valve inspection',
    undefined,
    embedding
  );

  const inheritedPolicy = Object.assign(
    Object.create({ allowSemanticRerank: true }),
    {
      maxCandidatesPerRound: 10,
    }
  );
  const inheritedResult = await retrieveHits(
    mounted,
    inheritedPolicy,
    'valve inspection',
    undefined,
    embedding
  );
  assert.equal(inheritedResult.receipt.kind, 'v4-receipt');
  assert.equal(inheritedResult.receipt.replayHash, baseline.receipt.replayHash);

  for (const badValue of ['false', 1, null, {}]) {
    await assert.rejects(
      () =>
        retrieveHits(
          mounted,
          { ...CORTEX_DEFAULT_POLICY, allowSemanticRerank: badValue },
          'valve inspection',
          undefined,
          embedding
        ),
      (err) =>
        err instanceof CortexError &&
        err.code === 'CORTEX_POLICY_INVALID' &&
        err.path === 'allowSemanticRerank'
    );
  }
});

test('retrieveHits snapshots allowSemanticRerank and maxCandidatesPerRound once to prevent TOCTOU bypasses', async () => {
  const v4Mounted = await makeV4Mounted();
  const v5Mounted = makeV5Mounted();
  const embedding = new Float32Array([1, 0]);
  const baseline = await retrieveHits(
    v4Mounted,
    {
      ...CORTEX_DEFAULT_POLICY,
      maxCandidatesPerRound: 10,
      allowSemanticRerank: false,
    },
    'valve inspection',
    undefined,
    embedding
  );

  let semanticReads = 0;
  const toctouSemanticPolicy = {
    maxCandidatesPerRound: 10,
  };
  Object.defineProperty(toctouSemanticPolicy, 'allowSemanticRerank', {
    enumerable: true,
    get() {
      semanticReads += 1;
      return semanticReads === 1 ? false : true;
    },
  });
  const v4SemanticRes = await retrieveHits(
    v4Mounted,
    toctouSemanticPolicy,
    'valve inspection',
    undefined,
    embedding
  );
  assert.equal(semanticReads, 1);
  assert.equal(v4SemanticRes.receipt.kind, 'v4-receipt');
  assert.equal(v4SemanticRes.receipt.replayHash, baseline.receipt.replayHash);

  for (const [label, targetMounted, retriever] of [
    ['v4', v4Mounted, undefined],
    ['v5', v5Mounted, undefined],
    [
      'host',
      v4Mounted,
      async () => ({
        hits: [
          { id: 'block:0', score: 3 },
          { id: 'block:1', score: 2 },
          { id: 'block:2', score: 1 },
        ],
      }),
    ],
  ]) {
    let limitReads = 0;
    const toctouLimitPolicy = {
      allowSemanticRerank: false,
    };
    Object.defineProperty(toctouLimitPolicy, 'maxCandidatesPerRound', {
      enumerable: true,
      get() {
        limitReads += 1;
        return limitReads === 1 ? 1 : 3;
      },
    });
    const res = await retrieveHits(
      targetMounted,
      toctouLimitPolicy,
      'valve inspection',
      retriever
    );
    assert.equal(
      limitReads,
      1,
      `${label}: maxCandidatesPerRound should be read once`
    );
    assert.equal(
      res.hits.length,
      1,
      `${label}: snapshotted limit should cap hits at 1`
    );
  }
});
