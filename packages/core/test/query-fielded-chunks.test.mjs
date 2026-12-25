import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  mountPack,
  query,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';

const options = { queryExpansion: { enabled: false } };

async function mount(docs, format = 4) {
  const src = await buildPack(docs, { format, graph: { enabled: false } });
  return mountPack({ src });
}

test('V4 counts distinct normalized field terms even outside the body lexicon', async () => {
  const pack = await mount([
    { id: 'guide', namespace: 'help', heading: 'Café CAFE 배송', text: 'Order details' },
    { id: 'menu', namespace: 'shop', heading: 'Cafe', text: 'Daily specials' },
  ]);
  assert.equal(pack.lexicon.has('cafe'), false);
  const scoped = { ...options, namespace: 'help' };
  const { hits, receipt } = queryWithReceipt(pack, 'CAFE café missing', scoped);
  assert.deepEqual(hits.map((hit) => hit.source), ['guide']);
  // One of two unique terms matched only in the heading.
  assert.equal(hits[0].score, 0.1);
  verifyReceipt(receipt, pack);
  assert.equal(query(pack, '배송', options)[0].score, 0.2);
  assert.deepEqual(query(pack, '"café"', scoped), []);
});

test('V4 keeps body frequency and proximity when headings repeat body terms', async () => {
  const docs = [
    { id: 'guide', heading: 'beta alpha alpha', text: 'alpha one two three beta' },
  ];
  const legacy = await mount(docs, 3);
  const fielded = await mount(docs);
  const [body] = query(legacy, 'alpha beta', options);
  const [hit] = query(fielded, 'alpha beta', options);
  // Both terms have body postings. Only the full field coverage bonus is new.
  assert.equal(hit.score, body.score * 1.2 + 0.2);
});

test('V4 uses all field positions for terms indexed in another block', async () => {
  const pack = await mount([
    { id: 'vocabulary', text: 'alpha beta' },
    { id: 'far', heading: 'alpha one two beta', text: 'Travel guide' },
    { id: 'adjacent', heading: 'alpha beta', text: 'Travel guide' },
    { id: 'near', heading: 'alpha one two beta alpha', text: 'Travel guide' },
    { id: 'repeat', heading: 'alpha beta one two alpha', text: 'Travel guide' },
  ]);
  const score = (source) => query(pack, 'beta alpha', { ...options, source })[0].score;
  // The last alpha in "near" is the closest one to beta. Both repeated
  // headings have the same frequency and minimum span.
  assert.equal(score('near'), score('repeat'));
  assert.ok(score('near') > score('adjacent'));
  assert.ok(score('adjacent') > score('far'));
});

test('a namespace filter leaves out names that only look alike when folded', async () => {
  const names = 'ビザ ピザ ป่า ป้า 🇰🇷 🇯🇵 C# C+ cafe café'.split(' ');
  for (const format of [3, 4]) {
    const pack = await mount(
      names.map((namespace, i) => ({ namespace, text: `fee table ${i}` })),
      format
    );
    const found = (namespace, opts = {}) =>
      query(pack, 'fee', { topK: 20, ...opts, namespace })
        .map((hit) => hit.namespace)
        .sort();
    for (const name of names) {
      assert.deepEqual(found(name), [name]);
      assert.deepEqual(found(name.normalize('NFD')), [name]);
    }
    assert.deepEqual(found('🇺🇸'), []);
    // Phrases and lists of names keep the same scope.
    const phrase = { requirePhrases: ['fee table'] };
    assert.deepEqual(found('ビザ', phrase), ['ビザ']);
    assert.deepEqual(found(['ビザ', 'ピザ', 'C#']), ['C#', 'ビザ', 'ピザ']);
    const { receipt } = queryWithReceipt(pack, 'fee', { namespace: 'ビザ' });
    assert.equal(receipt.hits.length, 1);
    verifyReceipt(receipt, pack);
  }
});

test('a namespace filter still ignores case, width, accents and punctuation', async () => {
  const pack = await mount([
    { namespace: 'Docs', text: 'fee table' },
    { namespace: 'docs', text: 'fee table for the docs' },
    { namespace: 'Crème brûlée', text: 'fee table for the kitchen' },
    { text: 'fee table without a namespace' },
  ]);
  const found = (namespace) =>
    query(pack, 'fee', { ...options, namespace }).map((hit) => hit.namespace);
  for (const name of ['docs', 'DOCS', 'ｄｏｃｓ']) {
    assert.deepEqual(found(name).sort(), ['Docs', 'docs']);
  }
  // No namespace has these exact names, so the folded form decides.
  assert.deepEqual(found('creme brulee'), ['Crème brûlée']);
  assert.deepEqual(found('creme/brulee'), ['Crème brûlée']);
  assert.deepEqual(found('kitchen'), []);
});

test('query() reads and copies the namespace option once', async () => {
  const pack = await mount([
    { namespace: 'ビザ', text: 'fee table' },
    { namespace: 'ピザ', text: 'fee table for the kitchen' },
  ]);
  // Each read gives another value, as a getter on a shared object can do.
  const later = ['ピザ', 'other', undefined, 7];
  let reads = 0;
  const changing = {
    ...options,
    get namespace() {
      reads += 1;
      return reads === 1 ? 'ビザ' : later[(reads - 2) % later.length];
    },
  };
  assert.deepEqual(
    query(pack, 'fee', changing).map((hit) => hit.namespace),
    ['ビザ']
  );
  assert.equal(reads, 1);

  let items = 0;
  const list = Object.defineProperty([], 0, {
    enumerable: true,
    get: () => (items++ === 0 ? 'ビザ' : 'ピザ'),
  });
  assert.deepEqual(
    query(pack, 'fee', { ...options, namespace: list }).map(
      (hit) => hit.namespace
    ),
    ['ビザ']
  );
  assert.equal(items, 1);

  // The value that was read is still checked.
  assert.throws(
    () => query(pack, 'fee', { namespace: 7 }),
    /namespace must be a string/
  );
});
