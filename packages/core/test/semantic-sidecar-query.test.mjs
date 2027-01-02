import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  createPackFingerprint,
  mountPack,
  query,
  queryWithPlan,
  queryWithReceipt,
  serializeSidecar,
  validateSidecarForPack,
} from '../dist/index.js';

const docs = [
  { id: 'rivers', text: 'alpha beta alpha beta alpha beta river stone' },
  { id: 'solar', text: 'alpha beta solar wind' },
];

async function fixture(documents = docs) {
  const pack = await mountPack({ src: await buildPack(documents) });
  const sidecar = {
    version: 1,
    packFingerprint: createPackFingerprint(pack),
    modelId: 'catalog-v1',
    dimension: 2,
    metric: 'cosine',
    createdAt: '2026-12-21T00:00:00Z',
    blocks: pack.docIds.map((id, blockId) => ({
      blockId,
      vector: id === 'solar' ? [0, 1] : [1, 0],
    })),
  };
  return { pack, sidecar };
}

function options(semantic) {
  return {
    topK: 1,
    queryExpansion: { enabled: false },
    semantic: {
      enabled: true,
      force: true,
      blend: { enabled: false },
      queryEmbedding: new Float32Array([0, 1]),
      ...semantic,
    },
  };
}

test('reordering documents requires a new sidecar before ranking or issuing a receipt', async () => {
  const { sidecar } = await fixture();
  const { pack, sidecar: rebuilt } = await fixture([...docs].reverse());
  const mismatch = /Semantic sidecar pack fingerprint mismatch/;
  assert.throws(
    () => validateSidecarForPack({ pack, sidecar, modelId: sidecar.modelId }),
    mismatch
  );
  for (const run of [query, queryWithPlan, queryWithReceipt]) {
    assert.throws(
      () => run(pack, 'alpha beta', options({ sidecar })),
      mismatch
    );
  }
  const { hits, receipt } = queryWithReceipt(
    pack,
    'alpha beta',
    options({ sidecar: rebuilt })
  );
  assert.equal(hits[0].source, 'solar');
  assert.equal(hits[0].evidence.modelId, rebuilt.modelId);
  assert.equal(receipt.hits[0].source, 'solar');
  assert.equal(receipt.hits[0].semanticScore, 1);
});

test('serialized sidecars check the same model and pack, including UTF-8 data URIs', async () => {
  const { pack, sidecar } = await fixture();
  sidecar.modelId = 'catalog-模型';
  const provider = { type: 'ollama', modelId: sidecar.modelId };
  const json = serializeSidecar(sidecar);
  const other = await fixture([...docs].reverse());
  for (const sidecarPath of [
    json,
    'data:application/json,' + encodeURIComponent(json),
    'data:application/json;base64,' + Buffer.from(json).toString('base64'),
  ]) {
    const opts = options({ sidecarPath, provider });
    assert.equal(query(pack, 'alpha beta', opts)[0].source, 'solar');
    assert.equal(
      query(pack, 'alpha beta', options({ sidecarPath }))[0].evidence.modelId,
      sidecar.modelId
    );
    assert.throws(
      () => query(other.pack, 'alpha beta', opts),
      /pack fingerprint mismatch/
    );
    assert.throws(
      () =>
        query(
          pack,
          'alpha beta',
          options({
            sidecarPath,
            provider: { ...provider, modelId: 'catalog-v2' },
          })
        ),
      /Semantic model mismatch/
    );
  }
});

test('a reused sidecar still checks query dimensions, provider and pack changes', async () => {
  const { pack, sidecar } = await fixture();
  const run = (overrides = {}) =>
    query(pack, 'alpha beta', options({ sidecar, ...overrides }));
  assert.equal(run()[0].evidence.retrieval, 'hybrid');
  assert.throws(
    () => run({ queryEmbedding: new Float32Array([0, 1, 0]) }),
    /dimension mismatch.*2.*3/
  );
  assert.throws(
    () => run({ provider: { type: 'ollama', modelId: 'catalog-v2' } }),
    /Semantic model mismatch/
  );
  pack.blocks[0] = pack.blocks[0].replace('river', 'delta');
  assert.throws(() => run(), /pack fingerprint mismatch/);
  pack.blocks[0] = docs[0].text;
  assert.equal(run()[0].source, 'solar');
  pack.docIds[1] = 'lunar';
  assert.throws(() => run(), /pack fingerprint mismatch/);
});

test('an unused sidecar leaves disabled, confidence-gated and empty searches alone', async () => {
  const { pack, sidecar } = await fixture();
  sidecar.packFingerprint = 'outdated';
  for (const gate of [
    { enabled: false },
    { force: false, minLexConfidence: 0 },
  ]) {
    const hits = query(pack, 'alpha beta', options({ sidecar, ...gate }));
    assert.equal(hits[0].evidence.retrieval, 'lexical');
    assert.equal(hits[0].source, 'rivers');
  }
  assert.deepEqual(query(pack, 'unmatched', options({ sidecar })), []);
});
