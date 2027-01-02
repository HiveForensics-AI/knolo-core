import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  buildPack,
  mountPack,
  mountPackFromBuffer,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';

function rehash(receipt) {
  const { replayHash, verified, ...partial } = receipt;
  void replayHash;
  const nextHash = `sha256-${createHash('sha256').update(JSON.stringify(partial)).digest('hex')}`;
  return { ...partial, replayHash: nextHash, verified };
}

test('verifyReceipt rejects NaN/fractional/-0 span offsets, empty manifestDigest mismatch, and sparse hits while valid receipts still pass', async () => {
  const built = await buildPack([{ text: 'alpha beta gamma', docId: 'doc-1' }]);
  const bytes = built instanceof Uint8Array ? built : built.bytes;
  const buf = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
  const pack = mountPackFromBuffer(buf);
  const { receipt } = queryWithReceipt(pack, 'alpha');

  // Normal receipt still passes.
  assert.doesNotThrow(() => verifyReceipt(receipt, pack));

  // NaN span start/end previously bypassed numeric comparisons and slice(NaN, NaN) === ''.
  const nanSpan = structuredClone(receipt);
  nanSpan.hits[0].spans[0] = {
    ...nanSpan.hits[0].spans[0],
    start: Number.NaN,
    end: Number.NaN,
    text: '',
  };
  assert.throws(() => verifyReceipt(rehash(nanSpan), pack), /span mismatch/);

  // Fractional span offsets must be rejected.
  const fracSpan = structuredClone(receipt);
  fracSpan.hits[0].spans[0] = {
    ...fracSpan.hits[0].spans[0],
    start: 0.5,
    end: 5.5,
    text: 'alpha',
  };
  assert.throws(() => verifyReceipt(rehash(fracSpan), pack), /span mismatch/);

  // -0 blockId must be rejected.
  const negZeroBlock = structuredClone(receipt);
  negZeroBlock.hits[0].blockId = -0;
  assert.throws(() => verifyReceipt(negZeroBlock, pack), /invalid block/);

  // Empty string manifestDigest must fail when pack.meta.manifestDigest is set.
  const emptyManifest = structuredClone(receipt);
  emptyManifest.manifestDigest = '';
  assert.throws(
    () => verifyReceipt(rehash(emptyManifest), pack),
    /manifest digest mismatch/
  );

  // Sparse hits array must be rejected.
  const sparseHits = structuredClone(receipt);
  const arr = [];
  arr.length = 1;
  sparseHits.hits = arr;
  assert.throws(() => verifyReceipt(sparseHits, pack), /sparse/);

  // Inherited version must be rejected.
  const inherited = Object.create(receipt);
  assert.throws(
    () => verifyReceipt(inherited, pack),
    /Unsupported receipt version/
  );
});

// Rebuilds a JSON value with the keys of every object in the given order.
function reorder(value, compare) {
  if (Array.isArray(value)) return value.map((item) => reorder(item, compare));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => compare(a, b))
      .map(([key, item]) => [key, reorder(item, compare)])
  );
}

const byName = (a, b) => (a < b ? -1 : 1);
const orders = {
  'PostgreSQL jsonb': (a, b) => a.length - b.length || byName(a, b),
  'sorted keys': byName,
  'reversed keys': (a, b) => byName(b, a),
};

test('verifyReceipt accepts a receipt that was stored with another key order', async () => {
  const docs = [
    { id: 'valve.md', namespace: 'ops', text: 'The valve opens at noon.' },
    { id: 'pump.md', text: 'The pump valve runs at night.' },
  ];
  const semantic = {
    enabled: true,
    modelId: 'model',
    embeddings: [new Float32Array([1, 0]), new Float32Array([0, 1])],
  };
  const query = {
    enabled: true,
    force: true,
    queryEmbedding: new Float32Array([1, 0]),
  };
  const cases = [
    [{ format: 3 }, 'valve', {}],
    [{ format: 4 }, 'valve', { namespace: 'ops', topK: 1 }],
    [{ format: 4, semantic }, 'valve', { semantic: query }],
    [{}, 'nothing', {}],
  ];
  for (const [buildOptions, question, options] of cases) {
    const pack = await mountPack({ src: await buildPack(docs, buildOptions) });
    const { receipt } = queryWithReceipt(pack, question, options);
    const stored = JSON.parse(JSON.stringify(receipt));
    for (const [name, compare] of Object.entries(orders)) {
      const loaded = reorder(stored, compare);
      assert.notEqual(JSON.stringify(loaded), JSON.stringify(stored), name);
      assert.doesNotThrow(() => verifyReceipt(loaded, pack), name);
    }
  }
});

test('verifyReceipt rejects a changed receipt in every key order', async () => {
  const pack = await mountPack({
    src: await buildPack([
      { id: 'valve.md', text: 'The valve opens at noon.' },
      { id: 'pump.md', text: 'The pump valve runs at night.' },
    ]),
  });
  const { receipt } = queryWithReceipt(pack, 'valve');
  const changes = {
    'changed score': (copy) => (copy.hits[0].score += 1),
    'changed plan': (copy) => (copy.plan.options.topK += 1),
    'swapped hits': (copy) => copy.hits.reverse(),
    'removed hit': (copy) => copy.hits.pop(),
    'removed field': (copy) => delete copy.plan.options.topK,
    'added receipt field': (copy) => (copy.note = 'x'),
    'added hit field': (copy) => (copy.hits[0].note = 'x'),
    'added span field': (copy) => (copy.hits[0].spans[0].note = 'x'),
    'added plan field': (copy) => (copy.plan.note = 'x'),
    'added __proto__ field': (copy) =>
      Object.defineProperty(copy, '__proto__', { value: {}, enumerable: true }),
  };
  for (const [name, change] of Object.entries(changes)) {
    const copy = JSON.parse(JSON.stringify(receipt));
    change(copy);
    for (const compare of [() => 0, ...Object.values(orders)]) {
      assert.throws(
        () => verifyReceipt(reorder(copy, compare), pack),
        /Receipt replay hash mismatch/,
        name
      );
    }
  }
});
