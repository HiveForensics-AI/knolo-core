import assert from 'node:assert/strict';
import test from 'node:test';
import { diversifyAndDedupe } from '../dist/quality/diversify.js';
import { jaccard5 } from '../dist/quality/similarity.js';

const uncached = (a, b) => jaccard5(a.text, b.text);

test('default diversification reuses each text within one call only', (t) => {
  const hits = ['summer rain', 'winter wind', 'open ocean', 'summer rain']
    .map((text, blockId) => ({ text, blockId, score: 1 }));
  const normalize = t.mock.method(String.prototype, 'normalize');
  const first = diversifyAndDedupe(hits, { k: 3 });
  const afterFirst = normalize.mock.callCount();
  const second = diversifyAndDedupe(hits, { k: 3 });
  const afterSecond = normalize.mock.callCount();
  normalize.mock.restore();

  assert.deepEqual(first.map((h) => h.blockId), [0, 1, 2]);
  assert.deepEqual(second, first);
  assert.equal(afterFirst, 3);
  assert.equal(afterSecond, 6);
});

test('cached similarity selects the same hits as direct Jaccard comparisons', () => {
  const hits = [
    'Café noir', 'cafe noir', 'cafe noir!', 'cafe blanc', '白', '', '',
    'A', 'a', 'sea 🌊 wind', 'wind and rain', 'wind and snow',
  ].map((text, blockId) => ({ text, blockId, score: 1 - (blockId % 3) / 10 }));
  for (const k of [1, 5, hits.length]) {
    for (const simThreshold of [0.25, 0.92, 1]) {
      const opts = { k, simThreshold };
      assert.deepEqual(
        diversifyAndDedupe(hits, opts),
        diversifyAndDedupe(hits, { ...opts, sim: uncached })
      );
    }
  }
});

test('a text larger than the cache budget still participates in deduplication', () => {
  const large = Array.from({ length: 14_000 }, (_, i) =>
    i.toString(36).padStart(4, '0')).join('|');
  const hits = [large, large, 'other'].map((text, blockId) => ({ text, blockId, score: 1 }));
  assert.deepEqual(diversifyAndDedupe(hits, { k: 2 }).map((h) => h.blockId), [0, 2]);
});

test('a supplied similarity function still decides which hits to keep', () => {
  const hits = [0, 1].map((blockId) => ({ text: 'same', blockId, score: 1 }));
  assert.deepEqual(diversifyAndDedupe(hits, { k: 2, sim: () => 0 }), hits);
});
