import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  mountPack,
  query,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';
import { createLegacyLexicalPostingsReader } from '../dist/compression/vqf1/lexical_postings.js';
import {
  attachVqfLexicalIndex,
  createVqfLexicalPostingsReader,
} from '../dist/compression/vqf1/postings.js';

const docs = [
  {
    id: 'guide',
    namespace: 'help',
    heading: 'Install',
    text: 'driver update driver',
  },
  { id: 'news', namespace: 'help', text: 'driver update news' },
  { id: 'store', namespace: 'shop', text: 'driver update sale' },
  { id: 'misc', text: 'driver driver' },
];

async function mount(format = 4) {
  const src = await buildPack(docs, { format, graph: { enabled: false } });
  return mountPack({ src });
}

const noExpansion = { queryExpansion: { enabled: false } };
const scope = { namespace: 'HELP', source: ['guide', 'store'] };

test('field search skips excluded texts using block metadata, even for heading-only terms', async () => {
  const pack = await mount();
  const reads = [];
  pack.chunks = pack.chunks.toReversed().map((chunk) => ({
    ...chunk,
    // Filtering uses the block tables, not chunk order or these optional fields.
    docId: 'guide',
    namespace: 'help',
    get fieldedText() {
      reads.push(chunk.id);
      return chunk.fieldedText;
    },
  }));
  const [hit] = query(pack, 'install', { ...scope, ...noExpansion });
  assert.equal(hit.source, 'guide');
  assert.deepEqual(reads, [hit.blockId]);
  reads.length = 0;
  assert.deepEqual(query(pack, 'driver', { namespace: 'absent' }), []);
  assert.deepEqual(reads, []);
});

for (const vqf of [false, true]) {
  test(`scoped ${vqf ? 'VQF' : 'V4'} reads copy only the selected positions and keep corpus scores`, async () => {
    const base = await mount();
    const pack = vqf ? attachVqfLexicalIndex(base) : base;
    const reader = vqf
      ? createVqfLexicalPostingsReader(pack.vqfLexicalIndex)
      : createLegacyLexicalPostingsReader(pack.postings);
    const all = query(pack, 'driver', noExpansion);
    reader.resetQueryStats();
    const { hits, receipt } = queryWithReceipt(pack, 'driver', {
      ...noExpansion,
      ...scope,
    });
    const stats = reader.stats();
    assert.deepEqual(
      hits.map((h) => h.source),
      ['guide']
    );
    assert.equal(hits[0].score, all.find((h) => h.source === 'guide').score);
    assert.equal(stats.documentsVisited, 4);
    assert.equal(stats.positionsCopied, 2);
    verifyReceipt(receipt, pack);
    // A new scope on the same reader must see its own positions.
    assert.deepEqual(
      query(pack, 'driver', { source: 'misc' }).map((h) => h.source),
      ['misc']
    );
    assert.deepEqual(query(pack, 'driver', noExpansion), all);
  });
}

test('a scoped query can rescue a phrase after all free terms fall outside the filter', async () => {
  const opts = { ...scope, requirePhrases: ['driver update'] };
  const pack = await mount();
  const reader = createLegacyLexicalPostingsReader(pack.postings);
  reader.resetQueryStats();
  const { hits, receipt } = queryWithReceipt(pack, 'news', opts);
  assert.deepEqual(
    hits.map((h) => h.source),
    ['guide']
  );
  // Two driver positions and one update, all from the rescued guide.
  assert.equal(reader.stats().positionsCopied, 3);
  verifyReceipt(receipt, pack);
});

test('changing block metadata between searches changes field eligibility', async () => {
  const pack = await mount();
  const [hit] = query(pack, 'install', scope);
  assert.equal(hit.source, 'guide');
  pack.namespaces[hit.blockId] = 'shop';
  assert.deepEqual(query(pack, 'install', scope), []);
  assert.equal(
    query(pack, 'install', { namespace: 'shop' })[0].source,
    'guide'
  );
});
