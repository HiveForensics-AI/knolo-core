import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, mountPack, query, queryWithReceipt, verifyReceipt } from '../dist/index.js';
import { rankBM25L } from '../dist/rank.js';

test('bounded BM25L agrees with the full sort, including ties that arrive late', () => {
  const dfs = new Map([[0, 200], [1, 30]]);
  for (const tied of [true, false]) {
    // 257 is prime. This visits each block once, out of block-ID order.
    const entries = Array.from({ length: 257 }, (_, i) => {
      const id = (256 + 31 * i) % 257;
      return [id, { tf: new Map([[0, 1], [1, tied ? 1 : id % 11]]) }];
    });
    const candidates = new Map(entries);
    const full = rankBM25L(candidates, 4, entries.length, dfs);
    assert.equal(full.length, entries.length);
    if (tied) assert.equal(full[0].blockId, 0);
    for (const limit of [1, 2, 5, 50, 128, 129, 256, 257, 300]) {
      let calls = 0;
      const opts = { proximityBonus: () => { calls++; return 1; } };
      const ranked = rankBM25L(candidates, 4, entries.length, dfs, undefined, opts, limit);
      assert.deepEqual(ranked, full.slice(0, limit));
      assert.equal(calls, entries.length);
    }
  }
});

test('a rising run can end in an out-of-order batch and a tie at the cutoff', () => {
  const candidates = new Map();
  for (let i = 0; i < 40; i++) {
    candidates.set(i + 10, { tf: new Map([[0, 1]]), headingScore: i / 40 });
  }
  candidates.set(3, { tf: new Map([[0, 1]]), headingScore: 36 / 40 });
  candidates.set(2, { tf: new Map([[0, 1]]), headingScore: 39 / 40 });
  candidates.set(1, { tf: new Map([[0, 1]]), headingScore: 37 / 40 });
  candidates.set(0, { tf: new Map([[0, 1]]), headingScore: 38 / 40 });
  const args = [candidates, 1, candidates.size, new Map([[0, 21]])];
  const prefix = rankBM25L(...args, undefined, {}, 4);
  assert.deepEqual(prefix, rankBM25L(...args).slice(0, 4));
  assert.deepEqual(prefix.map((hit) => hit.blockId), [2, 49, 0, 48]);
});

async function mount(docs, extra = {}) {
  const src = await buildPack(docs, { format: 3, graph: { enabled: false }, ...extra });
  return mountPack({ src });
}

test('one hit can depend on the sixth expansion document and a new candidate', async () => {
  const pack = await mount([
    ...Array.from({ length: 5 }, (_, i) => ({ id: 'seed-' + i, text: 'river' })),
    { id: 'bridge', text: 'river zephyr' },
    { id: 'expanded', text: 'zephyr '.repeat(20) },
  ]);
  const options = (docs) => ({ topK: 1, queryExpansion: { docs, terms: 1, weight: 1 } });
  assert.equal(query(pack, 'river', options(5))[0].source, 'seed-0');
  const { hits, receipt } = queryWithReceipt(pack, 'river', options(6));
  assert.equal(hits[0].source, 'expanded');
  verifyReceipt(receipt, pack);
});

test('semantic topN can promote a block outside the diversification pool', async () => {
  const docs = Array.from({ length: 32 }, (_, i) => ({ id: 'd' + i, text: 'water line ' + i }));
  const embeddings = docs.map((_, i) => new Float32Array(i === 13 ? [1, 0] : [0, 1]));
  const pack = await mount(docs, { semantic: { enabled: true, modelId: 'local', embeddings } });
  const options = { topK: 1, queryExpansion: { enabled: false } };
  assert.equal(query(pack, 'water', options)[0].blockId, 0);
  const [hit] = query(pack, 'water', {
    ...options,
    semantic: {
      enabled: true, topN: 14, force: true, queryEmbedding: new Float32Array([1, 0]),
      blend: { enabled: false },
    },
  });
  assert.equal(hit.blockId, 13);
  assert.equal(hit.evidence.retrieval, 'hybrid');
});

test('the ranked pool still contains alternatives after near-duplicate removal', async () => {
  const pack = await mount([
    ...Array.from({ length: 9 }, (_, i) => ({ id: 'copy-' + i, text: 'river water' })),
    { id: 'last-in-pool', text: 'river delta' },
    ...Array.from({ length: 14 }, (_, i) => ({ id: 'other-' + i, text: 'river ice' })),
  ]);
  const hits = query(pack, 'river', { topK: 2, queryExpansion: { enabled: false } });
  assert.deepEqual(hits.map((h) => h.source), ['copy-0', 'last-in-pool']);
});
