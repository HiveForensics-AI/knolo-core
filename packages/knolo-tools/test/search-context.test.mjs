import assert from 'node:assert/strict';
import test from 'node:test';
import { packSearchContext } from '../dist/index.js';

function search(...mounts) {
  const receipts = mounts.map((texts, i) => ({
    imageId: 'pack-' + i,
    receiptId: 'qr_' + String(i).padStart(24, '0'),
    stateRoot: 'state-' + i,
    planRoot: 'plan',
    resultRoot: 'result-' + i,
    match: texts.length ? 'all' : 'none',
  }));
  const hits = mounts.flatMap((texts, i) =>
    texts.map((excerpt, j) => ({
      ...receipts[i],
      objectId: 'object-' + j,
      kind: 'chunk',
      start: 0,
      end: Buffer.byteLength(excerpt),
      excerpt,
    }))
  );
  return { version: 1, hits, receipts };
}

function encode(result, indices) {
  return JSON.stringify(
    indices.map((hit) => {
      const { imageId, excerpt } = result.hits[hit];
      return { hit, imageId, excerpt };
    })
  );
}
const size = (result, indices) => Buffer.byteLength(encode(result, indices));

test('reserve whole excerpts across images before improving rank and filling spare space', () => {
  const result = search(['longer', 'x', 'z'], ['y', 'q'], []);
  const bytes = size(result, [1, 3]);
  const packed = packSearchContext(result, bytes);
  assert.equal(packed.json, encode(result, [1, 3]));
  assert.deepEqual(packed.coverage, [
    { imageId: 'pack-0', available: 3, included: 1 },
    { imageId: 'pack-1', available: 2, included: 1 },
    { imageId: 'pack-2', available: 0, included: 0 },
  ]);
  assert.equal(packSearchContext(result, bytes - 1).json, encode(result, [0]));
  assert.equal(
    packSearchContext(result, size(result, [0, 3])).json,
    encode(result, [0, 3])
  );
  assert.equal(
    packSearchContext(result, size(result, [0, 1, 3, 4])).json,
    encode(result, [0, 1, 3, 4])
  );
});

test('match exhaustive maximum image coverage at every byte boundary', () => {
  const result = search(['line\n"1"', '🚚'], ['🚚', 'A\\B'], ['\t', '汉字']);
  const copy = structuredClone(result);
  const ids = result.hits.map((_, i) => i);
  const subsets = Array.from({ length: 1 << ids.length }, (_, mask) => {
    const selected = ids.filter((i) => mask & (1 << i));
    return {
      bytes: size(result, selected),
      count: new Set(selected.map((i) => result.hits[i].imageId)).size,
    };
  });
  const limit = size(result, ids);
  for (let bytes = 2; bytes <= limit; bytes++) {
    const out = packSearchContext(result, bytes);
    const items = JSON.parse(out.json);
    assert.equal(out.byteLength, Buffer.byteLength(out.json));
    assert.ok(out.byteLength <= bytes);
    assert.equal(
      out.json,
      encode(
        result,
        items.map((e) => e.hit)
      )
    );
    assert.equal(
      new Set(items.map((e) => e.imageId)).size,
      Math.max(...subsets.filter((s) => s.bytes <= bytes).map((s) => s.count))
    );
  }
  assert.equal(packSearchContext(result, limit).json, encode(result, ids));
  assert.deepEqual(result, copy);
});

test('count multi-digit indices, keep distinct sources and break ties in receipt order', () => {
  const input = search(Array(10).fill('x'.repeat(120)), ['same'], ['same']);
  const one = size(input, [10]);
  assert.equal(packSearchContext(input, one - 1).json, '[]');
  assert.equal(packSearchContext(input, one).json, encode(input, [10]));
  assert.equal(
    packSearchContext(input, size(input, [10, 11])).json,
    encode(input, [10, 11])
  );
  assert.equal(packSearchContext(search(), 2).json, '[]');
});

test('reject impossible budgets and mixed search results', () => {
  const input = search(['text']);
  for (const bytes of [
    -1,
    0,
    1,
    2.5,
    NaN,
    Infinity,
    '100',
    Number.MAX_SAFE_INTEGER + 1,
  ])
    assert.throws(() => packSearchContext(input, bytes), RangeError);
  for (const key of [
    'receiptId',
    'planRoot',
    'resultRoot',
    'stateRoot',
    'match',
    'imageId',
  ]) {
    const wrong = structuredClone(input);
    wrong.hits[0][key] = 'other';
    assert.throws(() => packSearchContext(wrong, 100), TypeError);
  }
  input.receipts.push(input.receipts[0]);
  assert.throws(() => packSearchContext(input, 100), TypeError);
});

test('report unreadable search result fields with the search result error', () => {
  const error = { name: 'TypeError', message: 'Expected a Knolo search result.' };
  const fail = () => {
    throw new Error('unreadable field');
  };
  for (const field of ['version', 'hits', 'receipts']) {
    const result = Object.defineProperty(search(), field, { get: fail });
    assert.throws(() => packSearchContext(result, 100), error);
  }
  for (const field of ['hits', 'receipts']) {
    const { proxy, revoke } = Proxy.revocable([], {});
    revoke();
    assert.throws(() => packSearchContext({ ...search(), [field]: proxy }, 100), error);
  }
});

test('use the same arrays for validation and packing', () => {
  const result = search(['text']);
  const expected = packSearchContext(result, 100);
  for (const field of ['hits', 'receipts']) {
    const value = result[field];
    let reads = 0;
    Object.defineProperty(result, field, {
      get() {
        reads++;
        return reads === 1 ? value : [];
      },
    });
  }
  assert.deepEqual(packSearchContext(result, 100), expected);
});
