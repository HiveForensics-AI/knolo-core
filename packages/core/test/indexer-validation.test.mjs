import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIndex } from '../dist/indexer.js';

test('buildIndex rejects block IDs that collide with the 0 sentinel or truncate in Uint32 postings', () => {
  for (const badId of [
    -1,
    -0,
    1.5,
    Number.NaN,
    Infinity,
    2 ** 32 - 1,
    2 ** 53,
    '1',
  ]) {
    assert.throws(
      () => buildIndex([{ id: badId, text: 'alpha' }]),
      RangeError,
      `expected RangeError for block id ${String(badId)}`
    );
  }
});

test('buildIndex rejects duplicate block IDs instead of silently merging blocks', () => {
  assert.throws(
    () =>
      buildIndex([
        { id: 0, text: 'alpha' },
        { id: 0, text: 'beta' },
      ]),
    /Duplicate block ID: 0\./
  );
});

test('buildIndex rejects non-array, sparse, and malformed blocks with clean errors', () => {
  assert.throws(() => buildIndex(null), TypeError);
  assert.throws(() => buildIndex('blocks'), TypeError);
  const sparse = new Array(2);
  sparse[1] = { id: 1, text: 'beta' };
  assert.throws(() => buildIndex(sparse), TypeError);
  assert.throws(() => buildIndex([null]), TypeError);
  assert.throws(() => buildIndex([{ id: 0, text: 42 }]), TypeError);
  assert.throws(() => buildIndex([{ text: 'alpha' }]), TypeError);
  const inherited = Object.create({ id: 0, text: 'alpha' });
  assert.throws(() => buildIndex([inherited]), TypeError);
});

test('buildIndex still encodes valid blocks exactly as before', () => {
  const { lexicon, postings } = buildIndex([{ id: 0, text: 'alpha' }]);
  assert.deepEqual(lexicon, [['alpha', 1]]);
  assert.deepEqual(Array.from(postings), [1, 1, 1, 0, 0]);
});
